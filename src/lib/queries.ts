import { queryOptions } from "@tanstack/react-query";
import { notFound } from "@tanstack/react-router";

import { supabase } from "@/integrations/supabase/client";
import type { Json, Tables } from "@/integrations/supabase/types";
import { addDays, gymDayStart, type DenialReason, type SubscriptionState } from "./membership";

export interface MemberRow {
  id: string;
  memberCode: string;
  fullName: string;
  contactNumber: string;
  registeredAt: string;
  archivedAt: string | null;
  planName: string | null;
  subscription: SubscriptionState | null;
}

function toMember(r: Tables<"member_overview">): MemberRow {
  return {
    id: r.id ?? "",
    memberCode: r.member_code ?? "",
    fullName: r.full_name ?? "",
    contactNumber: r.contact_number ?? "",
    registeredAt: r.registered_at ?? "",
    archivedAt: r.archived_at,
    planName: r.plan_name,
    subscription: r.expiration_date
      ? {
          expirationDate: r.expiration_date,
          frozenAt: r.frozen_at,
          frozenDaysRemaining: r.frozen_days_remaining,
        }
      : null,
  };
}

function obj(value: Json | null): Record<string, Json | undefined> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value : {};
}
function num(value: Json | undefined): number {
  return typeof value === "number" ? value : Number(value ?? 0) || 0;
}
function str(value: Json | undefined): string | null {
  return typeof value === "string" ? value : null;
}
function list(value: Json | undefined): Record<string, Json | undefined>[] {
  return Array.isArray(value) ? value.map((v) => obj(v)) : [];
}

export const adminExistsQuery = queryOptions({
  queryKey: ["admin-exists"],
  queryFn: async () => {
    const { data, error } = await supabase.rpc("admin_exists");
    if (error) throw error;
    return data;
  },
});

export const membersQuery = (search: string, archived: boolean) =>
  queryOptions({
    queryKey: ["members", { search, archived }],
    queryFn: async () => {
      let query = supabase.from("member_overview").select("*").order("full_name").limit(200);
      query = archived ? query.not("archived_at", "is", null) : query.is("archived_at", null);
      const term = search.replace(/[^\p{L}\p{N} +-]/gu, "").trim();
      if (term) {
        query = query.or(
          `full_name.ilike.%${term}%,member_code.ilike.%${term}%,contact_number.ilike.%${term}%`,
        );
      }
      const { data, error } = await query;
      if (error) throw error;
      return data.map(toMember);
    },
  });

export const expiringMembersQuery = (today: string, until: string) =>
  queryOptions({
    queryKey: ["members", "expiring", today],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("member_overview")
        .select("*")
        .is("archived_at", null)
        .is("frozen_at", null)
        .gte("expiration_date", today)
        .lte("expiration_date", until)
        .order("expiration_date");
      if (error) throw error;
      return data.map(toMember);
    },
  });

export const memberQuery = (id: string) =>
  queryOptions({
    queryKey: ["member", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("member_overview")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      if (!data) throw notFound();
      return toMember(data);
    },
  });

export interface PaymentRow {
  id: string;
  receiptNo: string;
  memberId: string;
  memberName: string;
  memberCode: string;
  planName: string;
  staffName: string;
  amount: number;
  method: "cash" | "card";
  note: string | null;
  daysAdded: number;
  previousExpiration: string | null;
  newExpiration: string;
  createdAt: string;
  voidedAt: string | null;
  voidReason: string | null;
}

const PAYMENT_SELECT =
  "*, plan:membership_plans(name), staff:profiles!payments_staff_id_fkey(full_name), member:members(full_name, member_code)" as const;

type PaymentJoined = Tables<"payments"> & {
  plan: { name: string } | null;
  staff: { full_name: string } | null;
  member: { full_name: string; member_code: string } | null;
};

function toPayment(r: PaymentJoined): PaymentRow {
  return {
    id: r.id,
    receiptNo: r.receipt_no,
    memberId: r.member_id,
    memberName: r.member?.full_name ?? "",
    memberCode: r.member?.member_code ?? "",
    planName: r.plan?.name ?? "",
    staffName: r.staff?.full_name ?? "",
    amount: Number(r.amount),
    method: r.method,
    note: r.note,
    daysAdded: r.days_added,
    previousExpiration: r.previous_expiration,
    newExpiration: r.new_expiration,
    createdAt: r.created_at,
    voidedAt: r.voided_at,
    voidReason: r.void_reason,
  };
}

export const memberPaymentsQuery = (memberId: string) =>
  queryOptions({
    queryKey: ["payments", "member", memberId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("payments")
        .select(PAYMENT_SELECT)
        .eq("member_id", memberId)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return (data as unknown as PaymentJoined[]).map(toPayment);
    },
  });

export const paymentQuery = (id: string) =>
  queryOptions({
    queryKey: ["payment", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("payments")
        .select(PAYMENT_SELECT)
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      if (!data) throw notFound();
      return toPayment(data as unknown as PaymentJoined);
    },
  });

/** Payments made between two gym-local dates (inclusive). */
export const paymentsInRangeQuery = (from: string, to: string) =>
  queryOptions({
    queryKey: ["payments", "range", from, to],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("payments")
        .select(PAYMENT_SELECT)
        .gte("created_at", gymDayStart(from))
        .lt("created_at", gymDayStart(addDays(to, 1)))
        .order("created_at", { ascending: false })
        .limit(1000);
      if (error) throw error;
      return (data as unknown as PaymentJoined[]).map(toPayment);
    },
  });

export interface EntryRow {
  id: string;
  scannedCode: string;
  scannedAt: string;
  granted: boolean;
  reason: DenialReason | null;
  warning: boolean;
  memberId: string | null;
  memberName: string | null;
}

type EntryJoined = Tables<"entry_logs"> & { member: { full_name: string } | null };

function toEntry(r: EntryJoined): EntryRow {
  return {
    id: r.id,
    scannedCode: r.scanned_code,
    scannedAt: r.scanned_at,
    granted: r.result === "granted",
    reason: r.reason as DenialReason | null,
    warning: r.expiration_warning,
    memberId: r.member_id,
    memberName: r.member?.full_name ?? null,
  };
}

export const recentEntriesQuery = (memberId?: string) =>
  queryOptions({
    queryKey: ["entries", memberId ?? "all"],
    queryFn: async () => {
      let query = supabase
        .from("entry_logs")
        .select("*, member:members(full_name)")
        .order("scanned_at", { ascending: false })
        .limit(20);
      if (memberId) query = query.eq("member_id", memberId);
      const { data, error } = await query;
      if (error) throw error;
      return (data as unknown as EntryJoined[]).map(toEntry);
    },
  });

export interface PlanRow {
  id: string;
  name: string;
  durationDays: number;
  price: number;
  active: boolean;
}

export const plansQuery = queryOptions({
  queryKey: ["plans"],
  queryFn: async (): Promise<PlanRow[]> => {
    const { data, error } = await supabase
      .from("membership_plans")
      .select("*")
      .order("duration_days");
    if (error) throw error;
    return data.map((p) => ({
      id: p.id,
      name: p.name,
      durationDays: p.duration_days,
      price: Number(p.price),
      active: p.active,
    }));
  },
});

export interface DashboardStats {
  total: number;
  active: number;
  expiring: number;
  expired: number;
  frozen: number;
  none: number;
  checkinsToday: number;
  deniedToday: number;
  revenueToday: number | null;
  revenueMonth: number | null;
}

export const dashboardStatsQuery = queryOptions({
  queryKey: ["dashboard-stats"],
  queryFn: async (): Promise<DashboardStats> => {
    const { data, error } = await supabase.rpc("dashboard_stats");
    if (error) throw error;
    const o = obj(data);
    return {
      total: num(o["total"]),
      active: num(o["active"]),
      expiring: num(o["expiring"]),
      expired: num(o["expired"]),
      frozen: num(o["frozen"]),
      none: num(o["none"]),
      checkinsToday: num(o["checkins_today"]),
      deniedToday: num(o["denied_today"]),
      revenueToday: o["revenue_today"] === undefined ? null : num(o["revenue_today"]),
      revenueMonth: o["revenue_month"] === undefined ? null : num(o["revenue_month"]),
    };
  },
});

export interface ReportDay {
  day: string;
  revenue: number;
  payments: number;
  visits: number;
  denied: number;
}
export interface ReportGroup {
  label: string;
  revenue: number;
  payments: number;
}
export interface Report {
  revenue: number;
  payments: number;
  voidedCount: number;
  voidedAmount: number;
  visits: number;
  denied: number;
  uniqueVisitors: number;
  byDay: ReportDay[];
  byPlan: ReportGroup[];
  byMethod: ReportGroup[];
  byStaff: ReportGroup[];
}

export const reportQuery = (from: string, to: string) =>
  queryOptions({
    queryKey: ["report", from, to],
    queryFn: async (): Promise<Report> => {
      const { data, error } = await supabase.rpc("report_summary", { _from: from, _to: to });
      if (error) throw error;
      const o = obj(data);
      const group = (key: string): ReportGroup[] =>
        list(o[key]).map((g) => ({
          label: str(g["label"]) ?? "",
          revenue: num(g["revenue"]),
          payments: num(g["payments"]),
        }));
      return {
        revenue: num(o["revenue"]),
        payments: num(o["payments"]),
        voidedCount: num(o["voided_count"]),
        voidedAmount: num(o["voided_amount"]),
        visits: num(o["visits"]),
        denied: num(o["denied"]),
        uniqueVisitors: num(o["unique_visitors"]),
        byDay: list(o["by_day"]).map((d) => ({
          day: str(d["day"]) ?? "",
          revenue: num(d["revenue"]),
          payments: num(d["payments"]),
          visits: num(d["visits"]),
          denied: num(d["denied"]),
        })),
        byPlan: group("by_plan"),
        byMethod: group("by_method"),
        byStaff: group("by_staff"),
      };
    },
  });

export interface AuditFilters {
  action: string;
  actor: string;
  from: string;
  to: string;
}
export interface AuditRow {
  id: number;
  createdAt: string;
  actorName: string;
  action: string;
  targetTable: string;
  targetId: string | null;
  details: Json;
}

export const auditQuery = (f: AuditFilters) =>
  queryOptions({
    queryKey: ["audit", f],
    queryFn: async (): Promise<AuditRow[]> => {
      let query = supabase
        .from("audit_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(300);
      if (f.action) query = query.eq("action", f.action);
      if (f.actor) query = query.eq("actor_id", f.actor);
      if (f.from) query = query.gte("created_at", gymDayStart(f.from));
      if (f.to) query = query.lt("created_at", gymDayStart(addDays(f.to, 1)));
      const { data, error } = await query;
      if (error) throw error;
      return data.map((r) => ({
        id: r.id,
        createdAt: r.created_at,
        actorName: r.actor_name,
        action: r.action,
        targetTable: r.target_table,
        targetId: r.target_id,
        details: r.details,
      }));
    },
  });

export interface StaffRow {
  id: string;
  username: string;
  fullName: string;
  active: boolean;
  role: "admin" | "staff";
}

export const staffQuery = queryOptions({
  queryKey: ["staff"],
  queryFn: async (): Promise<StaffRow[]> => {
    const [profiles, roles] = await Promise.all([
      supabase.from("profiles").select("*").order("full_name"),
      supabase.from("user_roles").select("user_id, role"),
    ]);
    if (profiles.error) throw profiles.error;
    if (roles.error) throw roles.error;
    const admins = new Set(roles.data.filter((r) => r.role === "admin").map((r) => r.user_id));
    return profiles.data.map((p) => ({
      id: p.id,
      username: p.username,
      fullName: p.full_name,
      active: p.active,
      role: admins.has(p.id) ? "admin" : "staff",
    }));
  },
});

const BACKUP_TABLES = [
  "profiles",
  "user_roles",
  "members",
  "membership_plans",
  "subscriptions",
  "payments",
  "entry_logs",
  "audit_logs",
] as const;

/** Reads every table in full (Administrator only) for the downloadable backup. */
export async function fetchBackup(): Promise<Record<string, unknown[]>> {
  const backup: Record<string, unknown[]> = {};
  for (const table of BACKUP_TABLES) {
    const rows: unknown[] = [];
    for (let start = 0; ; start += 1000) {
      const { data, error } = await supabase
        .from(table)
        .select("*")
        .order(table === "user_roles" ? "user_id" : "id")
        .range(start, start + 999);
      if (error) throw error;
      rows.push(...data);
      if (data.length < 1000) break;
    }
    backup[table] = rows;
  }
  return backup;
}
