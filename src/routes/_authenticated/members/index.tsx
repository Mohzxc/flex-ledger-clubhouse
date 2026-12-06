import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { UserPlus } from "lucide-react";
import { useEffect, useState } from "react";

import { PageHeader, RouteError, RouteNotFound, StatusBadge } from "@/components/common";
import { MemberFormDialog } from "@/components/member-form-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { daysLabel, formatDate } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { daysRemaining, gymToday, memberStatus } from "@/lib/membership";
import { membersQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/members/")({
  validateSearch: (s: Record<string, unknown>): { q?: string; archived?: boolean } => {
    const q = s["q"];
    const archived = s["archived"];
    return {
      ...(typeof q === "string" && q.trim() ? { q: q.slice(0, 60) } : {}),
      ...(archived === true || archived === "true" ? { archived: true } : {}),
    };
  },
  loaderDeps: ({ search }) => ({ q: search.q ?? "", archived: search.archived ?? false }),
  loader: ({ context, deps }) =>
    context.queryClient.ensureQueryData(membersQuery(deps.q, deps.archived)),
  head: () => pageHead("Members", "Search, register and manage gym members."),
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: MembersPage,
});

function MembersPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { me } = Route.useRouteContext();
  const archived = search.archived ?? false;
  const { data: members } = useSuspenseQuery(membersQuery(search.q ?? "", archived));
  const [text, setText] = useState(search.q ?? "");
  const today = gymToday();

  // The search box updates the page address shortly after typing stops.
  useEffect(() => {
    if (text.trim() === (search.q ?? "")) return;
    const timer = setTimeout(() => {
      void navigate({
        to: ".",
        replace: true,
        search: { ...(text.trim() ? { q: text.trim() } : {}), ...(archived ? { archived: true } : {}) },
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [text, search.q, archived, navigate]);

  return (
    <>
      <PageHeader title="Members" description={archived ? "Archived members" : "Everyone registered at the gym."}>
        <MemberFormDialog
          trigger={
            <Button>
              <UserPlus /> Register member
            </Button>
          }
          onSaved={(id) => void navigate({ to: "/members/$memberId", params: { memberId: id } })}
        />
      </PageHeader>

      <div className="mb-4 flex flex-wrap gap-2">
        <Input
          aria-label="Search members"
          placeholder="Search by name, Member ID or phone"
          className="max-w-sm bg-card"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        {me.isAdmin ? (
          <Button asChild variant="outline">
            <Link to="/members" search={archived ? {} : { archived: true }}>
              {archived ? "Show current members" : "Show archived"}
            </Link>
          </Button>
        ) : null}
      </div>

      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Member</TableHead>
              <TableHead>Member ID</TableHead>
              <TableHead>Plan</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Expires</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-muted-foreground">
                  No members match.
                </TableCell>
              </TableRow>
            ) : (
              members.map((m) => {
                const status = memberStatus(m.subscription, today, m.archivedAt !== null);
                return (
                  <TableRow key={m.id}>
                    <TableCell>
                      <Link to="/members/$memberId" params={{ memberId: m.id }} className="font-medium underline-offset-4 hover:underline">
                        {m.fullName}
                      </Link>
                      <div className="text-xs text-muted-foreground">{m.contactNumber}</div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{m.memberCode}</TableCell>
                    <TableCell>{m.planName ?? "—"}</TableCell>
                    <TableCell>
                      <StatusBadge status={status} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {m.subscription === null
                        ? "—"
                        : m.subscription.frozenAt !== null
                          ? `${daysLabel(daysRemaining(m.subscription, today))} saved`
                          : formatDate(m.subscription.expirationDate)}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
