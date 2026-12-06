import type { Json } from "@/integrations/supabase/types";

export const AUDIT_ACTIONS: Record<string, string> = {
  "member.registered": "Member registered",
  "member.updated": "Member details changed",
  "member.archived": "Member archived",
  "member.restored": "Member restored",
  "payment.recorded": "Payment recorded",
  "payment.voided": "Payment voided",
  "subscription.started": "Subscription started",
  "subscription.updated": "Subscription changed",
  "subscription.frozen": "Membership frozen",
  "subscription.unfrozen": "Membership unfrozen",
  "plan.created": "Plan created",
  "plan.updated": "Plan changed",
  "staff.created": "Staff account created",
  "staff.deactivated": "Staff account deactivated",
  "staff.reactivated": "Staff account reactivated",
  "staff.password_reset": "Staff password reset",
};

const HIDDEN = new Set(["id", "updated_at", "created_at", "registered_at", "registered_by"]);

function record(value: Json | undefined): Record<string, Json | undefined> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value : null;
}

function show(value: Json | undefined): string {
  if (value === null || value === undefined) return "none";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

/** One line describing what an audit entry changed. */
export function auditSummary(details: Json): string {
  const root = record(details);
  if (!root) return "";
  const next = record(root["new"]);
  const prev = record(root["old"]);
  if (next && prev) {
    return Object.keys(next)
      .filter((k) => !HIDDEN.has(k) && show(next[k]) !== show(prev[k]))
      .map((k) => `${k}: ${show(prev[k])} → ${show(next[k])}`)
      .join("; ");
  }
  const source = next ?? root;
  return Object.keys(source)
    .filter((k) => !HIDDEN.has(k) && source[k] !== null && !k.endsWith("_id"))
    .map((k) => `${k}: ${show(source[k])}`)
    .join("; ");
}
