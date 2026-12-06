// Membership rules from the SRS. The database enforces the same rules; these functions
// drive what the screens show (status, previews, which actions are offered).

export const GYM_TIME_ZONE = "Africa/Cairo";
export const EXPIRY_WARNING_DAYS = 3;

export type MemberStatus = "active" | "expiring" | "expired" | "frozen" | "none" | "archived";
export type DenialReason = "not_found" | "archived" | "no_subscription" | "frozen" | "expired";

export interface SubscriptionState {
  /** YYYY-MM-DD, the last day the member may enter. */
  expirationDate: string;
  frozenAt: string | null;
  frozenDaysRemaining: number | null;
}

/** Today's date at the gym as YYYY-MM-DD. */
export function gymToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: GYM_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function toUtc(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

export function addDays(date: string, days: number): string {
  return new Date(toUtc(date) + days * 86_400_000).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to) - toUtc(from)) / 86_400_000);
}

/** The instant a gym-local day starts, as an ISO timestamp (follows daylight saving). */
export function gymDayStart(date: string): string {
  const utcMidnight = toUtc(date);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: GYM_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(utcMidnight));
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return new Date(utcMidnight - (part("hour") * 60 + part("minute")) * 60_000).toISOString();
}

/** Days left on a subscription; a frozen one reports its stored days. */
export function daysRemaining(sub: SubscriptionState, today: string): number {
  if (sub.frozenAt !== null) return sub.frozenDaysRemaining ?? 0;
  return daysBetween(today, sub.expirationDate);
}

export function memberStatus(
  sub: SubscriptionState | null,
  today: string,
  archived = false,
): MemberStatus {
  if (archived) return "archived";
  if (sub === null) return "none";
  if (sub.frozenAt !== null) return "frozen";
  const left = daysBetween(today, sub.expirationDate);
  if (left < 0) return "expired";
  if (left <= EXPIRY_WARNING_DAYS) return "expiring";
  return "active";
}

/** A renewal extends a still-valid subscription; otherwise the new period starts today. */
export function newExpiration(
  sub: SubscriptionState | null,
  durationDays: number,
  today: string,
): string {
  const stillValid = sub !== null && daysBetween(today, sub.expirationDate) >= 0;
  return addDays(stillValid ? sub.expirationDate : today, durationDays);
}

export function canFreeze(sub: SubscriptionState | null, today: string): boolean {
  return sub !== null && sub.frozenAt === null && daysBetween(today, sub.expirationDate) > 0;
}

export function freeze(sub: SubscriptionState, today: string, now: Date = new Date()): SubscriptionState {
  if (!canFreeze(sub, today)) {
    throw new Error("Only an active membership with days remaining can be frozen");
  }
  return {
    expirationDate: sub.expirationDate,
    frozenAt: now.toISOString(),
    frozenDaysRemaining: daysBetween(today, sub.expirationDate),
  };
}

export function unfreeze(sub: SubscriptionState, today: string): SubscriptionState {
  if (sub.frozenAt === null) throw new Error("Membership is not frozen");
  return {
    expirationDate: addDays(today, sub.frozenDaysRemaining ?? 0),
    frozenAt: null,
    frozenDaysRemaining: null,
  };
}

export interface AccessDecision {
  granted: boolean;
  reason: DenialReason | null;
  warning: boolean;
  daysRemaining: number | null;
}

export function decideAccess(
  member: { archived: boolean; subscription: SubscriptionState | null } | null,
  today: string,
): AccessDecision {
  const deny = (reason: DenialReason, left: number | null = null): AccessDecision => ({
    granted: false,
    reason,
    warning: false,
    daysRemaining: left,
  });
  if (member === null) return deny("not_found");
  if (member.archived) return deny("archived");
  const sub = member.subscription;
  if (sub === null) return deny("no_subscription");
  if (sub.frozenAt !== null) return deny("frozen", sub.frozenDaysRemaining);
  const left = daysBetween(today, sub.expirationDate);
  if (left < 0) return deny("expired", left);
  return { granted: true, reason: null, warning: left <= EXPIRY_WARNING_DAYS, daysRemaining: left };
}

/** A payment must be above zero, and a non-standard amount needs a note. */
export function paymentProblem(amount: number, planPrice: number, note: string): string | null {
  if (!Number.isFinite(amount) || amount <= 0) return "Amount must be greater than zero";
  if (amount !== planPrice && note.trim() === "") {
    return "A note is required when the amount differs from the plan price";
  }
  return null;
}

export const STATUS_LABEL: Record<MemberStatus, string> = {
  active: "Active",
  expiring: "Expiring soon",
  expired: "Expired",
  frozen: "Frozen",
  none: "No subscription",
  archived: "Archived",
};

export const DENIAL_LABEL: Record<DenialReason, string> = {
  not_found: "Member ID not found",
  archived: "Member is archived",
  no_subscription: "No subscription",
  frozen: "Membership is frozen",
  expired: "Membership expired",
};
