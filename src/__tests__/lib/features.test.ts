import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db", () => ({
  db: {
    subscription: { findUnique: vi.fn() },
    appSetting: { findMany: vi.fn() },
    // getFeatures reads inside a tenant transaction now.
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}));

import { db } from "@/lib/db";
import { getFeatures, PLAN_FEATURES } from "@/lib/features";

const mockFindUnique = vi.mocked(db.subscription.findUnique);
const mockFindMany = vi.mocked(db.appSetting.findMany);

beforeEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();

  // After resetAllMocks, not before: reset clears implementations.
  vi.mocked(db.$executeRaw).mockResolvedValue(1 as never);
  vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) =>
    fn(db)) as never);
});

describe("getFeatures — cloud mode", () => {
  beforeEach(() => {
    vi.stubEnv("WRMS_MODE", "cloud");
  });

  it("returns free features when no subscription exists", async () => {
    mockFindUnique.mockResolvedValue(null);
    const features = await getFeatures("org-1");
    expect(features).toEqual(PLAN_FEATURES.free);
  });

  it("returns free features when subscription status is canceled", async () => {
    mockFindUnique.mockResolvedValue({
      status: "canceled",
      plan: { name: "WRMS Pro" },
      currentPeriodEnd: null,
    } as any);
    const features = await getFeatures("org-1");
    expect(features).toEqual(PLAN_FEATURES.free);
  });

  it("returns starter features for plan named 'WRMS Starter'", async () => {
    mockFindUnique.mockResolvedValue({
      status: "active",
      plan: { name: "WRMS Starter" },
      currentPeriodEnd: new Date(Date.now() + 86400000),
      extraUsers: 0,
    } as any);
    const features = await getFeatures("org-1");
    expect(features).toEqual(PLAN_FEATURES.starter);
  });

  it("returns starter features for plan named 'Starter'", async () => {
    mockFindUnique.mockResolvedValue({
      status: "active",
      plan: { name: "Starter" },
      currentPeriodEnd: new Date(Date.now() + 86400000),
      extraUsers: 0,
    } as any);
    const features = await getFeatures("org-1");
    expect(features).toEqual(PLAN_FEATURES.starter);
  });

  it("returns large features for plan named 'Large'", async () => {
    mockFindUnique.mockResolvedValue({
      status: "active",
      plan: { name: "Large" },
      currentPeriodEnd: new Date(Date.now() + 86400000),
      extraUsers: 0,
    } as any);
    const features = await getFeatures("org-1");
    expect(features).toEqual(PLAN_FEATURES.large);
  });

  it("returns starter features for trialing subscription", async () => {
    mockFindUnique.mockResolvedValue({
      status: "trialing",
      plan: { name: "WRMS Starter" },
      currentPeriodEnd: new Date(Date.now() + 86400000),
      extraUsers: 0,
    } as any);
    const features = await getFeatures("org-1");
    expect(features).toEqual(PLAN_FEATURES.starter);
  });

  it("returns free features when past_due", async () => {
    mockFindUnique.mockResolvedValue({
      status: "past_due",
      plan: { name: "WRMS Starter" },
      currentPeriodEnd: null,
      extraUsers: 0,
    } as any);
    const features = await getFeatures("org-1");
    expect(features).toEqual(PLAN_FEATURES.free);
  });

  it("returns free features when period ended and grace period elapsed", async () => {
    const fourDaysAgo = new Date(Date.now() - 4 * 24 * 60 * 60 * 1000);
    mockFindUnique.mockResolvedValue({
      status: "active",
      plan: { name: "WRMS Starter" },
      currentPeriodEnd: fourDaysAgo,
      extraUsers: 0,
    } as any);
    const features = await getFeatures("org-1");
    expect(features).toEqual(PLAN_FEATURES.free);
  });

  it("returns starter features within grace period after period end", async () => {
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    mockFindUnique.mockResolvedValue({
      status: "active",
      plan: { name: "WRMS Starter" },
      currentPeriodEnd: oneHourAgo,
      extraUsers: 0,
    } as any);
    const features = await getFeatures("org-1");
    expect(features).toEqual(PLAN_FEATURES.starter);
  });

  it("returns free features for unknown plan name", async () => {
    mockFindUnique.mockResolvedValue({
      status: "active",
      plan: { name: "Unknown Plan" },
      currentPeriodEnd: new Date(Date.now() + 86400000),
    } as any);
    const features = await getFeatures("org-1");
    expect(features).toEqual(PLAN_FEATURES.free);
  });
});

describe("getFeatures — self-hosted mode", () => {
  beforeEach(() => {
    vi.stubEnv("WRMS_MODE", "self-hosted");
  });

  it("unlocks all features except branding when no license", async () => {
    mockFindMany.mockResolvedValue([]);
    const features = await getFeatures("org-1");
    expect(features.smtp).toBe(true);
    expect(features.api).toBe(true);
    expect(features.payments).toBe(true);
    expect(features.brandingRemoved).toBe(false);
    expect(features.customPlatformName).toBe(false);
  });

  it("unlocks branding when license is valid and not expired", async () => {
    const future = new Date(Date.now() + 86400000).toISOString();
    mockFindMany.mockResolvedValue([
      { key: "license.valid", value: "true" },
      { key: "license.expiresAt", value: future },
    ] as any);
    const features = await getFeatures("org-1");
    expect(features.brandingRemoved).toBe(true);
    expect(features.customPlatformName).toBe(true);
  });

  it("does not unlock branding when license is expired", async () => {
    const past = new Date(Date.now() - 86400000).toISOString();
    mockFindMany.mockResolvedValue([
      { key: "license.valid", value: "true" },
      { key: "license.expiresAt", value: past },
    ] as any);
    const features = await getFeatures("org-1");
    expect(features.brandingRemoved).toBe(false);
  });

  it("does not unlock branding when license.valid is false", async () => {
    mockFindMany.mockResolvedValue([
      { key: "license.valid", value: "false" },
    ] as any);
    const features = await getFeatures("org-1");
    expect(features.brandingRemoved).toBe(false);
  });
});
