import { createAuthClient } from "better-auth/react";
import { twoFactorClient } from "better-auth/plugins/two-factor";

export const authClient = createAuthClient({
  baseURL: process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, ''),
  basePath: "/api/public/auth",
  plugins: [
    twoFactorClient({
      onTwoFactorRedirect: () => {
        // Carry the deep link through the second factor. It used to be
        // dropped here, so a link into a specific job ended on the dashboard
        // for anyone with 2FA on.
        const redirect = new URLSearchParams(window.location.search).get("redirect");
        window.location.href = redirect
          ? `/auth/verify-2fa?redirect=${encodeURIComponent(redirect)}`
          : "/auth/verify-2fa";
      },
    }),
  ],
});

export const { signIn, signUp, signOut, useSession } = authClient;
