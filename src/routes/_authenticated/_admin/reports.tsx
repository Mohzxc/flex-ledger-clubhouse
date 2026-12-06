import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Download } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { PageHeader, RouteError, RouteNotFound, StatCard } from "@/components/common";
import { AttendanceChart, RevenueChart } from "@/components/report-charts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { downloadCsv, formatDateTime, formatMoney } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { addDays, daysBetween, gymToday } from "@/lib/membership";
import { paymentsInRangeQuery, reportQuery, type ReportGroup } from "@/lib/queries";
import { cn } from "@/lib/utils";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function resolveRange(search: { from?: string; to?: string }) {
  const today = gymToday();
  const to = search.to ?? today;
  const from = search.from ?? addDays(to, -29);
  // Keep the range valid and no longer than a year.
  if (from > to || daysBetween(from, to) > 366) return { from: addDays(to, -29), to };
  return { from, to };
}

export const Route = createFileRoute("/_authenticated/_admin/reports")({
  validateSearch: (s: Record<string, unknown>): { from?: string; to?: string } => {
    const from = s["from"];
    const to = s["to"];
    return {
      ...(typeof from === "string" && DATE.test(from) ? { from } : {}),
      ...(typeof to === "string" && DATE.test(to) ? { to } : {}),
    };
  },
  loaderDeps: ({ search }) => resolveRange(search),
  loader: ({ context, deps }) =>
    Promise.all([
      context.queryClient.ensureQueryData(reportQuery(deps.from, deps.to)),
      context.queryClient.ensureQueryData(paymentsInRangeQuery(deps.from, deps.to)),
    ]),
  head: () => pageHead("Reports", "Revenue and attendance for a chosen period."),
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: ReportsPage,
});

function ReportsPage() {
  const navigate = Route.useNavigate();
  const { from, to } = resolveRange(Route.useSearch());
  const { data: report } = useSuspenseQuery(reportQuery(from, to));
  const { data: payments } = useSuspenseQuery(paymentsInRangeQuery(from, to));
  const [start, setStart] = useState(from);
  const [end, setEnd] = useState(to);

  const apply = (e: FormEvent) => {
    e.preventDefault();
    if (start > end) return void toast.error("The start date must be before the end date");
    if (daysBetween(start, end) > 366) return void toast.error("Choose a period of one year or less");
    void navigate({ to: ".", search: { from: start, to: end } });
  };

  const exportSummary = () =>
    downloadCsv(`gms-daily-${from}-to-${to}.csv`, [
      ["Date", "Revenue (EGP)", "Payments", "Entries", "Denied"],
      ...report.byDay.map((d) => [d.day, d.revenue, d.payments, d.visits, d.denied]),
      ["Total", report.revenue, report.payments, report.visits, report.denied],
    ]);
  const exportPayments = () =>
    downloadCsv(`gms-payments-${from}-to-${to}.csv`, [
      ["Receipt", "Date", "Member ID", "Member", "Plan", "Amount (EGP)", "Method", "Staff", "Status", "Note"],
      ...payments.map((p) => [
        p.receiptNo,
        formatDateTime(p.createdAt),
        p.memberCode,
        p.memberName,
        p.planName,
        p.amount,
        p.method,
        p.staffName,
        p.voidedAt ? `Voided: ${p.voidReason ?? ""}` : "Valid",
        p.note ?? "",
      ]),
    ]);

  return (
    <>
      <PageHeader title="Reports" description="Revenue and attendance for the period you choose.">
        <Button variant="outline" onClick={exportSummary}>
          <Download /> Export daily summary
        </Button>
        <Button variant="outline" onClick={exportPayments}>
          <Download /> Export payments
        </Button>
      </PageHeader>

      <form onSubmit={apply} className="mb-6 flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="from">Start date</Label>
          <Input id="from" type="date" className="bg-card" required value={start} onChange={(e) => setStart(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="to">End date</Label>
          <Input id="to" type="date" className="bg-card" required value={end} onChange={(e) => setEnd(e.target.value)} />
        </div>
        <Button type="submit">Show report</Button>
      </form>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Total revenue" value={formatMoney(report.revenue)} hint={`${report.payments} payments`} />
        <StatCard label="Voided" value={formatMoney(report.voidedAmount)} hint={`${report.voidedCount} payments, not counted`} />
        <StatCard label="Entries" value={report.visits} hint={`${report.uniqueVisitors} different members`} tone="success" />
        <StatCard label="Denied entries" value={report.denied} tone="destructive" />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <section className="rounded-lg border bg-card p-4">
          <h2 className="mb-3 text-2xl font-bold uppercase">Revenue by day</h2>
          <RevenueChart days={report.byDay} />
        </section>
        <section className="rounded-lg border bg-card p-4">
          <h2 className="mb-3 text-2xl font-bold uppercase">Attendance by day</h2>
          <AttendanceChart days={report.byDay} />
        </section>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <GroupTable title="By plan" rows={report.byPlan} />
        <GroupTable title="By payment method" rows={report.byMethod} />
        <GroupTable title="By staff member" rows={report.byStaff} />
      </div>

      <h2 className="mt-8 mb-2 text-2xl font-bold uppercase">Payments</h2>
      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Receipt</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Member</TableHead>
              <TableHead>Plan</TableHead>
              <TableHead>Method</TableHead>
              <TableHead>Staff</TableHead>
              <TableHead className="text-right">Amount</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {payments.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-muted-foreground">
                  No payments in this period.
                </TableCell>
              </TableRow>
            ) : (
              payments.map((p) => (
                <TableRow key={p.id} className={cn(p.voidedAt && "text-muted-foreground")}>
                  <TableCell>{p.receiptNo}</TableCell>
                  <TableCell className="whitespace-nowrap">{formatDateTime(p.createdAt)}</TableCell>
                  <TableCell>{p.memberName}</TableCell>
                  <TableCell>{p.planName}</TableCell>
                  <TableCell className="capitalize">{p.method}</TableCell>
                  <TableCell>{p.staffName}</TableCell>
                  <TableCell className={cn("text-right whitespace-nowrap", p.voidedAt && "line-through")}>
                    {formatMoney(p.amount)}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </>
  );
}

function GroupTable({ title, rows }: { title: string; rows: ReportGroup[] }) {
  return (
    <section className="rounded-lg border bg-card p-4">
      <h2 className="mb-2 text-2xl font-bold uppercase">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No payments.</p>
      ) : (
        <ul className="divide-y text-sm">
          {rows.map((r) => (
            <li key={r.label} className="flex justify-between gap-3 py-2">
              <span className="capitalize">
                {r.label} <span className="text-muted-foreground">× {r.payments}</span>
              </span>
              <span className="font-semibold">{formatMoney(r.revenue)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
