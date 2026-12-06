import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Download } from "lucide-react";
import { toast } from "sonner";

import { errorMessage, PageHeader, RouteError, RouteNotFound, StatCard } from "@/components/common";
import { AttendanceChart, RevenueChart } from "@/components/report-charts";
import { Button } from "@/components/ui/button";
import { daysLabel, downloadFile, formatDate, formatMoney } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { addDays, daysBetween, EXPIRY_WARNING_DAYS, gymToday } from "@/lib/membership";
import { dashboardStatsQuery, expiringMembersQuery, fetchBackup, reportQuery } from "@/lib/queries";

const range = () => {
  const today = gymToday();
  return { today, from: addDays(today, -13), until: addDays(today, EXPIRY_WARNING_DAYS) };
};

export const Route = createFileRoute("/_authenticated/_admin/dashboard")({
  loader: ({ context }) => {
    const { today, from, until } = range();
    return Promise.all([
      context.queryClient.ensureQueryData(dashboardStatsQuery),
      context.queryClient.ensureQueryData(reportQuery(from, today)),
      context.queryClient.ensureQueryData(expiringMembersQuery(today, until)),
    ]);
  },
  head: () => pageHead("Dashboard", "Revenue, attendance and membership overview."),
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: DashboardPage,
});

function DashboardPage() {
  const { today, from, until } = range();
  const { data: stats } = useSuspenseQuery(dashboardStatsQuery);
  const { data: report } = useSuspenseQuery(reportQuery(from, today));
  const { data: expiring } = useSuspenseQuery(expiringMembersQuery(today, until));

  const backup = useMutation({
    mutationFn: fetchBackup,
    onSuccess: (data) => {
      downloadFile(`gms-backup-${today}.json`, JSON.stringify(data, null, 2), "application/json");
      toast.success("Backup downloaded");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <>
      <PageHeader title="Dashboard" description={`Today, ${formatDate(today)}`}>
        <Button variant="outline" onClick={() => backup.mutate()} disabled={backup.isPending}>
          <Download /> Download full backup
        </Button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Revenue today" value={formatMoney(stats.revenueToday ?? 0)} />
        <StatCard label="Revenue this month" value={formatMoney(stats.revenueMonth ?? 0)} />
        <StatCard label="Entries today" value={stats.checkinsToday} hint={`${stats.deniedToday} denied`} />
        <StatCard label="Members" value={stats.total} />
        <StatCard label="Active" value={stats.active + stats.expiring} tone="success" />
        <StatCard label="Expiring in 3 days" value={stats.expiring} />
        <StatCard label="Expired" value={stats.expired} tone="destructive" />
        <StatCard label="Frozen" value={stats.frozen} hint={`${stats.none} without a subscription`} />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <section className="rounded-lg border bg-card p-4">
          <h2 className="mb-3 text-2xl font-bold uppercase">Revenue, last 14 days</h2>
          <RevenueChart days={report.byDay} />
        </section>
        <section className="rounded-lg border bg-card p-4">
          <h2 className="mb-3 text-2xl font-bold uppercase">Attendance, last 14 days</h2>
          <AttendanceChart days={report.byDay} />
        </section>
      </div>

      <section className="mt-6 rounded-lg border bg-card p-4">
        <h2 className="mb-3 text-2xl font-bold uppercase">Expiring soon</h2>
        {expiring.length === 0 ? (
          <p className="text-sm text-muted-foreground">No memberships expire in the next 3 days.</p>
        ) : (
          <ul className="divide-y">
            {expiring.map((m) => {
              const left = m.subscription ? daysBetween(today, m.subscription.expirationDate) : 0;
              return (
                <li key={m.id} className="flex items-center justify-between gap-3 py-2">
                  <Link to="/members/$memberId" params={{ memberId: m.id }} className="min-w-0 truncate font-medium underline-offset-4 hover:underline">
                    {m.fullName} <span className="font-normal text-muted-foreground">{m.memberCode}</span>
                  </Link>
                  <span className="shrink-0 rounded-md bg-warning px-2 py-0.5 text-sm font-semibold text-warning-foreground">
                    {left === 0 ? "Today" : daysLabel(left)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
