import { describe, it, expect, vi, beforeEach } from "vitest";

// ---------- Module mocks (hoisted) ----------

const mockSubscriptionsRetrieve = vi.fn();
const mockSubscriptionsUpdate = vi.fn();

vi.mock("@/lib/auth", () => ({
  auth: {
    api: { getSession: vi.fn() },
  },
}));

vi.mock("next/headers", () => ({
  headers: vi.fn().mockResolvedValue(new Headers()),
}));

vi.mock("@/lib/cached-session", () => ({
  getCachedSession: vi.fn(),
  getCachedMembership: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    subscription: { findUnique: vi.fn(), update: vi.fn() },
    subscriptionPlan: { upsert: vi.fn() },
    appSetting: { upsert: vi.fn() },
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}));

vi.mock("@/lib/stripe-config", () => ({
  getStripeConfig: vi.fn(),
  getStripeClient: vi.fn(),
}));

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getCachedMembership } from "@/lib/cached-session";
import { getStripeClient, getStripeConfig } from "@/lib/stripe-config";
import { POST } from "@/app/api/protected/subscription/upgrade/route";

const mockGetSession = vi.mocked(auth.api.getSession);
const mockFindMember = vi.mocked(getCachedMembership);
const mockFindSubscription = vi.mocked(db.subscription.findUnique);
const mockUpdateSubscription = vi.mocked(db.subscription.update);
const mockUpsertPlan = vi.mocked(db.subscriptionPlan.upsert);
const mockUpsertSetting = vi.mocked(db.appSetting.upsert);
const mockGetStripeConfig = vi.mocked(getStripeConfig);
const mockGetStripeClient = vi.mocked(getStripeClient);

function makeRequest(body: Record<string, unknown>) {
  return new Request("http://localhost/api/protected/subscription/upgrade", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function setupAuth(userId = "user-1", orgId = "org-1") {
  mockGetSession.mockResolvedValue({
    user: { id: userId, email: "user@example.com" },
  } as any);
  // The owner: changing the plan is theirs to do (canManageBilling).
  mockFindMember.mockResolvedValue({ organizationId: orgId, role: "owner" } as any);
}

function setupStripe() {
  mockGetStripeConfig.mockResolvedValue({
    secretKey: "sk_test",
    webhookSecret: "whsec_test",
    starterPriceId: "price_starter", smallPriceId: "price_small", teamPriceId: "price_team", largePriceId: "price_large",
    extraUserPriceId: "price_extra", smsPriceId: "price_sms",
  });
  mockGetStripeClient.mockResolvedValue({
    subscriptions: {
      retrieve: mockSubscriptionsRetrieve,
      update: mockSubscriptionsUpdate,
    },
  } as any);
}

function setupActiveSubscription() {
  mockFindSubscription.mockResolvedValue({
    stripeSubscriptionId: "sub_123",
    status: "active",
    organizationId: "org-1",
    plan: { name: "WRMS Pro", stripePriceId: "price_pro" },
  } as any);
}

function setupStripeResponses() {
  mockSubscriptionsRetrieve.mockResolvedValue({
    id: "sub_123",
    items: {
      data: [{ id: "si_item_1", price: { id: "price_pro" } }],
    },
  });
  mockSubscriptionsUpdate.mockResolvedValue({
    id: "sub_123",
    items: {
      data: [
        {
          id: "si_item_1",
          price: { id: "price_large" },
          current_period_start: 1700000000,
          current_period_end: 1731536000,
        },
      ],
    },
  });
}

beforeEach(() => {
  vi.resetAllMocks();

  // withTenant opens a transaction and declares the tenant inside it. The
  // implementations go after resetAllMocks, not before: reset clears them.
  vi.mocked(db.$executeRaw).mockResolvedValue(1 as never);
  vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) =>
    fn(db)) as never);
});

describe("POST /api/protected/subscription/upgrade", () => {
  it("returns 401 when not authenticated", async () => {
    mockGetSession.mockResolvedValue(null);
    const res = await POST(makeRequest({ plan: "enterprise" }));
    expect(res.status).toBe(401);
    const data = await res.json();
    expect(data.error).toBe("Unauthorized");
  });

  it("returns 400 when user has no organization", async () => {
    mockGetSession.mockResolvedValue({
      user: { id: "user-1" },
    } as any);
    mockFindMember.mockResolvedValue(null);

    const res = await POST(makeRequest({ plan: "enterprise" }));
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe("No organization found");
  });

  it("returns 400 for invalid plan (not the large tier)", async () => {
    setupAuth();
    const res = await POST(makeRequest({ plan: "pro" }));
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe("Can only upgrade to the large plan");
  });

  it("accepts the legacy 'enterprise' spelling of the large tier", async () => {
    // Kept working on purpose: nothing in this repository calls the endpoint,
    // so any caller is outside it and a straight rename would break them.
    setupAuth();
    const res = await POST(makeRequest({ plan: "enterprise" }));
    const data = await res.json();
    // Asserting on the message, not the status: without a subscription set up
    // this request fails later anyway, and a bare `not.toBe(400)` would pass
    // or fail for reasons that have nothing to do with the plan name.
    expect(data.error).not.toBe("Can only upgrade to the large plan");
  });

  it("returns 400 when no subscription exists", async () => {
    setupAuth();
    mockFindSubscription.mockResolvedValue(null);

    const res = await POST(makeRequest({ plan: "enterprise" }));
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe("No active subscription found");
  });

  it("returns 400 when subscription is not active", async () => {
    setupAuth();
    mockFindSubscription.mockResolvedValue({
      stripeSubscriptionId: "sub_123",
      status: "canceled",
    } as any);

    const res = await POST(makeRequest({ plan: "enterprise" }));
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe("Subscription is not active");
  });

  it("returns 500 when large plan price ID is not configured", async () => {
    setupAuth();
    setupActiveSubscription();
    // The billing period comes from the live subscription, so it is read first.
    setupStripe();
    setupStripeResponses();
    mockGetStripeConfig.mockResolvedValue({
      secretKey: "sk_test",
      webhookSecret: "whsec_test",
      starterPriceId: "price_starter", smallPriceId: "price_small", teamPriceId: "price_team", largePriceId: "",
      extraUserPriceId: "", smsPriceId: "",
    });

    const res = await POST(makeRequest({ plan: "large" }));
    expect(res.status).toBe(500);
    const data = await res.json();
    expect(data.error).toBe("Large plan price ID not configured");
  });

  it("returns 400 when stripe subscription has no items", async () => {
    setupAuth();
    setupActiveSubscription();
    setupStripe();
    mockSubscriptionsRetrieve.mockResolvedValue({
      id: "sub_123",
      items: { data: [] },
    });

    const res = await POST(makeRequest({ plan: "enterprise" }));
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe("No subscription item found");
  });

  it("upgrades to the Large plan with proration, recorded under a name that grants it", async () => {
    setupAuth("user-1", "org-1");
    setupActiveSubscription();
    setupStripe();
    setupStripeResponses();
    mockUpsertPlan.mockResolvedValue({ id: "plan-ent" } as any);
    mockUpdateSubscription.mockResolvedValue({} as any);
    mockUpsertSetting.mockResolvedValue({} as any);

    const res = await POST(makeRequest({ plan: "enterprise", prorationDate: 1700000000 }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);

    // Verify Stripe was called with correct proration and proration_date
    expect(mockSubscriptionsRetrieve).toHaveBeenCalledWith("sub_123");
    expect(mockSubscriptionsUpdate).toHaveBeenCalledWith("sub_123", {
      items: [{ id: "si_item_1", price: "price_large" }],
      proration_behavior: "always_invoice",
      proration_date: 1700000000,
      metadata: { plan: "large", organizationId: "org-1" },
    });

    // The plan record is named "Large" with the locked price. Features are read
    // from this name: the "Enterprise" record this used to create matched no
    // plan, so the upgrade was charged and the free plan given.
    const planData = { name: "Large", price: 250, interval: "month", maxMembers: 15 };
    expect(mockUpsertPlan).toHaveBeenCalledWith({
      where: { stripePriceId: "price_large" },
      create: { ...planData, stripePriceId: "price_large" },
      update: planData,
    });

    // Verify DB subscription update
    expect(mockUpdateSubscription).toHaveBeenCalledWith({
      where: { organizationId: "org-1" },
      data: {
        planId: "plan-ent",
        status: "active",
        currentPeriodStart: new Date(1700000000 * 1000),
        currentPeriodEnd: new Date(1731536000 * 1000),
        cancelAtPeriodEnd: false,
      },
    });

    // Verify license plan updated
    expect(mockUpsertSetting).toHaveBeenCalledWith({
      where: {
        organizationId_key: {
          organizationId: "org-1",
          key: "license.plan",
        },
      },
      create: {
        organizationId: "org-1",
        key: "license.plan",
        value: "large",
        userId: "user-1",
      },
      update: { value: "large" },
    });
  });

  it("does not echo an internal Stripe failure to the caller", async () => {
    // This used to assert the opposite -- that Stripe's own message was
    // returned verbatim. A StripeInvalidRequestError reads "No such price:
    // price_1Qxyz for account acct_1H2j3k", which names internal identifiers
    // and means nothing to the person who clicked Upgrade.
    setupAuth();
    setupActiveSubscription();
    setupStripe();
    mockSubscriptionsRetrieve.mockRejectedValue(
      new Error("No such price: price_1Qxyz for account acct_1H2j3k"),
    );

    const res = await POST(makeRequest({ plan: "enterprise" }));
    expect(res.status).toBe(500);
    const data = await res.json();
    expect(data.error).toBe("Upgrade failed");
    expect(JSON.stringify(data)).not.toContain("acct_1H2j3k");
    // The reference is what ties the person reporting it to the logged cause.
    expect(data.reference).toMatch(/^WR-[A-Z2-9]{6}$/);
  });

  it("does show a card decline, which Stripe writes for the payer", async () => {
    // The other half of the rule. Replacing this with "Upgrade failed" strands
    // someone who only needed to be told to use a different card.
    setupAuth();
    setupActiveSubscription();
    setupStripe();
    mockSubscriptionsRetrieve.mockResolvedValue({
      id: "sub_123",
      items: { data: [{ id: "si_item_1" }] },
    });
    const declined = Object.assign(new Error("Your card was declined."), {
      type: "StripeCardError",
      code: "card_declined",
    });
    mockSubscriptionsUpdate.mockRejectedValue(declined);

    const res = await POST(makeRequest({ plan: "enterprise" }));
    const data = await res.json();
    expect(data.error).toBe("Your card was declined.");
    // A refused card is the caller's to fix, so it answers 400, not 500.
    expect(res.status).toBe(400);
    expect(data.reference).toBeUndefined();
  });

  it("redacts a Stripe failure that is not a card error", async () => {
    setupAuth();
    setupActiveSubscription();
    setupStripe();
    mockSubscriptionsRetrieve.mockResolvedValue({
      id: "sub_123",
      items: { data: [{ id: "si_item_1" }] },
    });
    mockSubscriptionsUpdate.mockRejectedValue(
      Object.assign(new Error("Invalid API Key provided: sk_live_***"), {
        type: "StripeAuthenticationError",
      }),
    );

    const res = await POST(makeRequest({ plan: "enterprise" }));
    const data = await res.json();
    expect(res.status).toBe(500);
    expect(data.error).toBe("Upgrade failed");
    expect(JSON.stringify(data)).not.toContain("sk_live");
  });

  it("handles subscription with past_due status", async () => {
    setupAuth();
    mockFindSubscription.mockResolvedValue({
      stripeSubscriptionId: "sub_123",
      status: "past_due",
    } as any);

    const res = await POST(makeRequest({ plan: "enterprise" }));
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe("Subscription is not active");
  });

  it("handles subscription without stripeSubscriptionId", async () => {
    setupAuth();
    mockFindSubscription.mockResolvedValue({
      stripeSubscriptionId: null,
      status: "active",
    } as any);

    const res = await POST(makeRequest({ plan: "enterprise" }));
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe("No active subscription found");
  });
});
