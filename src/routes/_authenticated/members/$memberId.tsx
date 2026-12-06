import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { AlertTriangle, ArrowLeft } from "lucide-react";
import { toast } from "sonner";

import { errorMessage, PageHeader, RouteError, RouteNotFound, StatusBadge } from "@/components/common";
import { MemberFormDialog } from "@/components/member-form-dialog";
import { PaymentDialog } from "@/components/payment-dialog";
import { ReasonDialog } from "@/components/reason-dialog";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { daysLabel, formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { canFreeze, daysRemaining, DENIAL_LABEL, gymToday, memberStatus } from "@/lib/membership";
import { memberPaymentsQuery, memberQuery, recentEntriesQuery } from "@/lib/queries";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/members/$memberId")({
  loader: ({ context, params }) => {
    if (!/^[0-9a-f-]{36}$/i.test(params.memberId)) throw notFound();
    return Promise.all([
      context.queryClient.ensureQueryData(memberQuery(params.memberId)),
      context.queryClient.ensureQueryData(memberPaymentsQuery(params.memberId)),
      context.queryClient.ensureQueryData(recentEntriesQuery(params.memberId)),
    ]);
  },
  head: () => pageHead("Member profile", "Membership status, payments and visits for one member."),
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: MemberPage,
});

function MemberPage() {
  const { memberId } = Route.useParams();
  const { me } = Route.useRouteContext();
  const queryClient = useQueryClient();
  const { data: member } = useSuspenseQuery(memberQuery(memberId));
  const { data: payments } = useSuspenseQuery(memberPaymentsQuery(memberId));
  const { data: visits } = useSuspenseQuery(recentEntriesQuery(memberId));

  const today = gymToday();
  const archived = member.archivedAt !== null;
  const sub = member.subscription;
  const status = memberStatus(sub, today, archived);
  const left = sub ? daysRemaining(sub, today) : null;

  const action = useMutation({
    mutationFn: async (run: () => PromiseLike<{ error: { message: string } | null }>) => {
      const { error } = await run();
      if (error) throw new Error(error.message);
    },
    onSuccess: () => queryClient.invalidateQueries(),
    onError: (e) => toast.error(errorMessage(e)),
  });

  const freeze = () =>
    action.mutate(() => supabase.rpc("freeze_member", { _member_id: memberId }), {
      onSuccess: () => toast.success("Membership frozen — remaining days are saved"),
    });
  const unfreeze = () =>
    action.mutate(() => supabase.rpc("unfreeze_member", { _member_id: memberId }), {
      onSuccess: () => toast.success("Membership unfrozen — the countdown has resumed"),
    });
  const setArchived = (value: boolean) =>
    action.mutate(() => supabase.rpc("set_member_archived", { _member_id: memberId, _archived: value }), {
      onSuccess: () => toast.success(value ? "Member archived" : "Member restored"),
    });
  const voidPayment = (paymentId: string, reason: string) =>
    action.mutateAsync(() => supabase.rpc("void_payment", { _payment_id: paymentId, _reason: reason })).then(() => {
      toast.success("Payment voided");
    });

  return (
    <>
      <Link to="/members" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground print:hidden">
        <ArrowLeft className="size-4" aria-hidden="true" /> Members
      </Link>
      <PageHeader title={member.fullName} description={`${member.memberCode} · ${member.contactNumber}`}>
        {!archived ? (
          <>
            {sub?.frozenAt ? (
              <Button variant="outline" onClick={unfreeze} disabled={action.isPending}>
                Unfreeze
              </Button>
            ) : (
              <>
                <PaymentDialog member={member} />
                {canFreeze(sub, today) ? (
                  <Button variant="outline" onClick={freeze} disabled={action.isPending}>
                    Freeze
                  </Button>
                ) : null}
              </>
            )}
            <MemberFormDialog trigger={<Button variant="outline">Edit</Button>} member={member} />
          </>
        ) : null}
        {me.isAdmin ? (
          <Button variant="outline" onClick={() => setArchived(!archived)} disabled={action.isPending}>
            {archived ? "Restore member" : "Archive member"}
          </Button>
        ) : null}
      </PageHeader>

      {status === "expiring" && left !== null ? (
        <div role="alert" className="mb-4 flex items-center gap-2 rounded-lg bg-warning px-4 py-3 font-semibold text-warning-foreground">
          <AlertTriangle className="size-5 shrink-0" aria-hidden="true" />
          {left === 0 ? "Membership expires today." : `Membership expires in ${daysLabel(left)}.`} Offer a renewal.
        </div>
      ) : null}

      <dl className="grid gap-3 sm:grid-cols-4">
        <Fact label="Status">
          <StatusBadge status={status} className="text-sm" />
        </Fact>
        <Fact label="Plan">{member.planName ?? "—"}</Fact>
        <Fact label={sub?.frozenAt ? "Frozen since" : "Expiration date"}>
          <span data-testid="expiration">
            {sub === null ? "—" : sub.frozenAt ? formatDateTime(sub.frozenAt) : formatDate(sub.expirationDate)}
          </span>
        </Fact>
        <Fact label={sub?.frozenAt ? "Days saved" : "Days remaining"}>
          <span data-testid="days-remaining">{left === null ? "—" : Math.max(left, 0)}</span>
        </Fact>
      </dl>
      <p className="mt-2 text-xs text-muted-foreground">Registered {formatDateTime(member.registeredAt)}</p>

      <h2 className="mt-8 mb-2 text-2xl font-bold uppercase">Payments</h2>
      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Receipt</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Plan</TableHead>
              <TableHead>Amount</TableHead>
              <TableHead>Method</TableHead>
              <TableHead>Taken by</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {payments.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-muted-foreground">
                  No payments yet.
                </TableCell>
              </TableRow>
            ) : (
              payments.map((p) => (
                <TableRow key={p.id} className={cn(p.voidedAt && "text-muted-foreground")}>
                  <TableCell>
                    <Link to="/payments/$paymentId" params={{ paymentId: p.id }} className="font-medium underline-offset-4 hover:underline">
                      {p.receiptNo}
                    </Link>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{formatDateTime(p.createdAt)}</TableCell>
                  <TableCell>{p.planName}</TableCell>
                  <TableCell className={cn("whitespace-nowrap", p.voidedAt && "line-through")}>{formatMoney(p.amount)}</TableCell>
                  <TableCell className="capitalize">{p.method}</TableCell>
                  <TableCell>{p.staffName}</TableCell>
                  <TableCell className="text-right">
                    {p.voidedAt ? (
                      <span title={p.voidReason ?? ""}>Voided</span>
                    ) : me.isAdmin ? (
                      <ReasonDialog
                        trigger={
                          <Button variant="ghost" size="sm" className="text-destructive">
                            Void
                          </Button>
                        }
                        title={`Void ${p.receiptNo}?`}
                        description={`This cancels the payment of ${formatMoney(p.amount)} and takes back the ${daysLabel(p.daysAdded)} it added. The record is kept.`}
                        confirmLabel="Void payment"
                        onConfirm={(reason) => voidPayment(p.id, reason)}
                      />
                    ) : null}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <h2 className="mt-8 mb-2 text-2xl font-bold uppercase">Recent visits</h2>
      <div className="rounded-lg border bg-card">
        <Table>
          <TableBody>
            {visits.length === 0 ? (
              <TableRow>
                <TableCell className="text-center text-muted-foreground">No visits yet.</TableCell>
              </TableRow>
            ) : (
              visits.map((v) => (
                <TableRow key={v.id}>
                  <TableCell className="whitespace-nowrap">{formatDateTime(v.scannedAt)}</TableCell>
                  <TableCell className={cn("font-medium", v.granted ? "text-success" : "text-destructive")}>
                    {v.granted ? "Granted" : `Denied — ${v.reason ? DENIAL_LABEL[v.reason] : ""}`}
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

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <dt className="text-sm font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-lg font-semibold">{children}</dd>
    </div>
  );
}
