import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { NativeSelect, PageHeader, RouteError, RouteNotFound } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AUDIT_ACTIONS, auditSummary } from "@/lib/audit-labels";
import { formatDateTime } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { auditQuery, staffQuery, type AuditFilters } from "@/lib/queries";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f-]{36}$/i;
type Search = { action?: string; actor?: string; from?: string; to?: string };

const filtersOf = (s: Search): AuditFilters => ({
  action: s.action ?? "",
  actor: s.actor ?? "",
  from: s.from ?? "",
  to: s.to ?? "",
});

export const Route = createFileRoute("/_authenticated/_admin/audit")({
  validateSearch: (s: Record<string, unknown>): Search => {
    const action = s["action"];
    const actor = s["actor"];
    const from = s["from"];
    const to = s["to"];
    return {
      ...(typeof action === "string" && action in AUDIT_ACTIONS ? { action } : {}),
      ...(typeof actor === "string" && UUID.test(actor) ? { actor } : {}),
      ...(typeof from === "string" && DATE.test(from) ? { from } : {}),
      ...(typeof to === "string" && DATE.test(to) ? { to } : {}),
    };
  },
  loaderDeps: ({ search }) => filtersOf(search),
  loader: ({ context, deps }) =>
    Promise.all([
      context.queryClient.ensureQueryData(auditQuery(deps)),
      context.queryClient.ensureQueryData(staffQuery),
    ]),
  head: () => pageHead("Audit log", "A permanent record of changes made in the system."),
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: AuditPage,
});

function AuditPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const filters = filtersOf(search);
  const { data: rows } = useSuspenseQuery(auditQuery(filters));
  const { data: staff } = useSuspenseQuery(staffQuery);

  const set = (key: keyof Search, value: string) => {
    const next: Search = { ...search };
    delete next[key];
    if (value) next[key] = value;
    void navigate({ to: ".", search: next, replace: true });
  };

  return (
    <>
      <PageHeader title="Audit log" description="Every change is recorded here and can never be edited or deleted." />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="space-y-1">
          <Label htmlFor="auditAction">Action</Label>
          <NativeSelect id="auditAction" value={filters.action} onChange={(e) => set("action", e.target.value)}>
            <option value="">All actions</option>
            {Object.entries(AUDIT_ACTIONS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1">
          <Label htmlFor="auditActor">Done by</Label>
          <NativeSelect id="auditActor" value={filters.actor} onChange={(e) => set("actor", e.target.value)}>
            <option value="">Everyone</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.fullName}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1">
          <Label htmlFor="auditFrom">From</Label>
          <Input id="auditFrom" type="date" className="bg-card" value={filters.from} onChange={(e) => set("from", e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="auditTo">To</Label>
          <Input id="auditTo" type="date" className="bg-card" value={filters.to} onChange={(e) => set("to", e.target.value)} />
        </div>
        <div className="flex items-end">
          <Button variant="outline" onClick={() => void navigate({ to: ".", search: {}, replace: true })}>
            Clear filters
          </Button>
        </div>
      </div>

      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>When</TableHead>
              <TableHead>Done by</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>Details</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="text-center text-muted-foreground">
                  No entries match these filters.
                </TableCell>
              </TableRow>
            ) : (
              rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="whitespace-nowrap align-top">{formatDateTime(r.createdAt)}</TableCell>
                  <TableCell className="whitespace-nowrap align-top">{r.actorName}</TableCell>
                  <TableCell className="whitespace-nowrap align-top font-medium">
                    {AUDIT_ACTIONS[r.action] ?? r.action}
                  </TableCell>
                  <TableCell className="max-w-md whitespace-normal break-words text-xs text-muted-foreground">
                    {auditSummary(r.details)}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
      {rows.length === 300 ? (
        <p className="mt-2 text-xs text-muted-foreground">Showing the latest 300 entries — narrow the filters to see older ones.</p>
      ) : null}
    </>
  );
}
