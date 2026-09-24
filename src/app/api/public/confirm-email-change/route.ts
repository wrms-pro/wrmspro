import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import crypto from "crypto";
import { rateLimit } from "@/lib/rate-limit";
import { appUrl } from "@/lib/app-url";
import { escapeHtml } from "@/lib/escape-html";

export async function GET(request: NextRequest) {
  // A guess at a token that changes the address on an account.
  const limited = await rateLimit(request, { limit: 5, windowMs: 60_000 });
  if (limited) return limited;

  try {
    const token = request.nextUrl.searchParams.get("token");
    const uid = request.nextUrl.searchParams.get("uid");

    if (!token || !uid) {
      return NextResponse.redirect(
        appUrl("/settings/account?error=invalid-token"),
      );
    }

    // Look up the verification record by userId
    const verification = await db.verification.findUnique({
      where: { identifier: `email-change:${uid}` },
    });

    if (!verification) {
      return NextResponse.redirect(
        appUrl("/settings/account?error=invalid-token"),
      );
    }

    // Check expiration first
    if (new Date() > verification.expiresAt) {
      await db.verification.delete({
        where: { id: verification.id },
      });
      return NextResponse.redirect(
        appUrl("/settings/account?error=token-expired"),
      );
    }

    // Parse stored data
    let stored: { tokenHash: string; email: string };
    try {
      stored = JSON.parse(verification.value);
    } catch {
      await db.verification.delete({
        where: { id: verification.id },
      });
      return NextResponse.redirect(
        appUrl("/settings/account?error=invalid-token"),
      );
    }

    // Hash the provided token and compare using timing-safe comparison
    const providedHash = crypto
      .createHash("sha256")
      .update(token)
      .digest("hex");

    const storedHashBuffer = Buffer.from(stored.tokenHash, "hex");
    const providedHashBuffer = Buffer.from(providedHash, "hex");

    if (
      storedHashBuffer.length !== providedHashBuffer.length ||
      !crypto.timingSafeEqual(storedHashBuffer, providedHashBuffer)
    ) {
      return NextResponse.redirect(
        appUrl("/settings/account?error=invalid-token"),
      );
    }

    // Ensure the new email isn't already taken
    const existing = await db.user.findFirst({
      where: { email: stored.email, NOT: { id: uid } },
    });

    if (existing) {
      await db.verification.delete({
        where: { id: verification.id },
      });
      return NextResponse.redirect(
        appUrl("/settings/account?error=email-taken"),
      );
    }

    const previous = await db.user.findUnique({
      where: { id: uid },
      select: { email: true, name: true },
    });

    // Update the user's email and mark as verified. Every existing session
    // ends with it: whoever was signed in under the old address signs in
    // again under the new one.
    await db.$transaction([
      db.session.deleteMany({ where: { userId: uid } }),
      db.user.update({
        where: { id: uid },
        data: {
          email: stored.email,
          emailVerified: true,
        },
      }),
      db.verification.delete({
        where: { id: verification.id },
      }),
    ]);

    try {
      const membership = await db.organizationMember.findFirst({
        where: { userId: uid },
        select: { organizationId: true },
      });
      if (membership) {
        const { logAudit } = await import("@/lib/audit");
        await logAudit(
          { userId: uid, organizationId: membership.organizationId },
          {
            action: "auth.emailChanged",
            message: `User changed email to ${stored.email}`,
            ip: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("cf-connecting-ip") || null,
          }
        );
      }
    } catch {
      // best-effort logging
    }

    // Tell the address that just lost the account. If the change was not the
    // owner's doing, this is the one message that reaches them.
    if (previous?.email && previous.email !== stored.email) {
      try {
        const { sendMail, getFromAddress } = await import("@/lib/email");
        await sendMail({
          from: await getFromAddress(),
          to: previous.email,
          subject: "Your WRMS Pro email address was changed",
          html: `
            <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
              <h2>Email address changed</h2>
              <p>Hi${previous.name ? ` ${escapeHtml(previous.name)}` : ""},</p>
              <p>The email address on your WRMS Pro account was changed to <strong>${escapeHtml(stored.email)}</strong>.</p>
              <p>If you did not make this change, contact your workshop administrator or WRMS Pro support straight away.</p>
            </div>
          `,
        });
      } catch {
        // Best effort: the change itself has already been confirmed.
      }
    }

    return NextResponse.redirect(
      appUrl("/auth/sign-in?emailChanged=true"),
    );
  } catch {
    return NextResponse.redirect(
      appUrl("/settings/account?error=unexpected"),
    );
  }
}
