import { describe, expect, it } from "vitest";

import {
  canFreeze,
  decideAccess,
  freeze,
  memberStatus,
  newExpiration,
  paymentProblem,
  unfreeze,
  type SubscriptionState,
} from "@/lib/membership";

const TODAY = "2026-12-05";
const sub = (expirationDate: string): SubscriptionState => ({
  expirationDate,
  frozenAt: null,
  frozenDaysRemaining: null,
});

describe("expiration date", () => {
  it("is today plus the package duration for a first payment", () => {
    expect(newExpiration(null, 30, TODAY)).toBe("2027-01-04");
  });
  it("starts again from today when the old subscription has expired", () => {
    expect(newExpiration(sub("2026-11-01"), 30, TODAY)).toBe("2027-01-04");
  });
  it("extends from the current expiration date when renewing early", () => {
    expect(newExpiration(sub("2026-12-15"), 30, TODAY)).toBe("2027-01-14");
  });
});

describe("entry validation", () => {
  it("grants an active member", () => {
    expect(decideAccess({ archived: false, subscription: sub("2026-12-25") }, TODAY)).toMatchObject({
      granted: true,
      warning: false,
    });
  });
  it("denies an expired member until a new payment is logged", () => {
    const expired = sub("2026-12-04");
    expect(decideAccess({ archived: false, subscription: expired }, TODAY)).toMatchObject({
      granted: false,
      reason: "expired",
    });
    const renewed = sub(newExpiration(expired, 30, TODAY));
    expect(decideAccess({ archived: false, subscription: renewed }, TODAY).granted).toBe(true);
  });
  it("denies unknown, archived, unsubscribed and frozen members with the reason", () => {
    expect(decideAccess(null, TODAY).reason).toBe("not_found");
    expect(decideAccess({ archived: true, subscription: sub("2026-12-25") }, TODAY).reason).toBe("archived");
    expect(decideAccess({ archived: false, subscription: null }, TODAY).reason).toBe("no_subscription");
    const frozen = freeze(sub("2026-12-25"), TODAY);
    expect(decideAccess({ archived: false, subscription: frozen }, TODAY).reason).toBe("frozen");
  });
});

describe("expiring account flag", () => {
  it("warns when 3 or fewer days remain", () => {
    expect(decideAccess({ archived: false, subscription: sub("2026-12-08") }, TODAY).warning).toBe(true);
    expect(decideAccess({ archived: false, subscription: sub("2026-12-05") }, TODAY).warning).toBe(true);
    expect(memberStatus(sub("2026-12-08"), TODAY)).toBe("expiring");
  });
  it("does not warn when 4 days remain", () => {
    expect(decideAccess({ archived: false, subscription: sub("2026-12-09") }, TODAY).warning).toBe(false);
    expect(memberStatus(sub("2026-12-09"), TODAY)).toBe("active");
  });
});

describe("membership freeze", () => {
  it("stores the remaining days and shows Frozen", () => {
    const frozen = freeze(sub("2026-12-25"), TODAY);
    expect(frozen.frozenDaysRemaining).toBe(20);
    expect(memberStatus(frozen, TODAY)).toBe("frozen");
  });
  it("is only allowed for an active membership with days remaining", () => {
    expect(canFreeze(sub("2026-12-06"), TODAY)).toBe(true);
    expect(canFreeze(sub("2026-12-05"), TODAY)).toBe(false);
    expect(canFreeze(sub("2026-11-01"), TODAY)).toBe(false);
    expect(canFreeze(null, TODAY)).toBe(false);
    expect(canFreeze(freeze(sub("2026-12-25"), TODAY), TODAY)).toBe(false);
  });
  it("gives the stored days back from the day of unfreezing", () => {
    const frozen = freeze(sub("2026-12-25"), TODAY);
    const later = "2027-02-01";
    const resumed = unfreeze(frozen, later);
    expect(resumed.expirationDate).toBe("2027-02-21");
    expect(memberStatus(resumed, later)).toBe("active");
  });
});

describe("payment amount", () => {
  it("must be greater than zero", () => {
    expect(paymentProblem(0, 500, "")).not.toBeNull();
    expect(paymentProblem(-5, 500, "discount")).not.toBeNull();
  });
  it("needs a note only when it differs from the plan price", () => {
    expect(paymentProblem(500, 500, "")).toBeNull();
    expect(paymentProblem(450, 500, "")).not.toBeNull();
    expect(paymentProblem(450, 500, "Student discount")).toBeNull();
  });
});
