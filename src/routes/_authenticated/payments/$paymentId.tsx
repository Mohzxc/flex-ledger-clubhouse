import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { Printer } from "lucide-react";

import { RouteError, RouteNotFound } from "@/components/common";
import { Button } from "@/components/ui/button";
import { daysLabel, formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { paymentQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/payments/$paymentId")({
  loader: ({ context, params }) => {
    if (!/^[0-9a-f-]{36}$/i.test(params.paymentId)) throw notFound();
    return context.queryClient.ensureQueryData(paymentQuery(params.paymentId));
  },
  head: () => pageHead("Receipt", "Payment receipt."),
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: ReceiptPage,
});

function ReceiptPage() {
  const { paymentId } = Route.useParams();
  const { data: p } = useSuspenseQuery(paymentQuery(paymentId));

  const rows: [string, string][] = [
    ["Member", `${p.memberName} (${p.memberCode})`],
    ["Plan", `${p.planName} — ${daysLabel(p.daysAdded)}`],
    ["Payment method", p.method === "cash" ? "Cash" : "Card"],
    ["Received by", p.staffName],
    ["Previous expiration", formatDate(p.previousExpiration)],
    ["New expiration date", formatDate(p.newExpiration)],
  ];
  if (p.note) rows.push(["Note", p.note]);

  return (
    <div className="mx-auto max-w-md">
      <div className="rounded-lg border bg-card p-6" data-testid="receipt">
        <p className="font-display text-xl font-bold uppercase tracking-widest">GMS · Receipt</p>
        <div className="mt-1 flex justify-between text-sm text-muted-foreground">
          <span>{p.receiptNo}</span>
          <span>{formatDateTime(p.createdAt)}</span>
        </div>
        {p.voidedAt ? (
          <p className="mt-4 rounded-md bg-destructive px-3 py-2 font-semibold text-destructive-foreground">
            VOIDED {formatDateTime(p.voidedAt)} — {p.voidReason}
          </p>
        ) : null}
        <dl className="mt-4 divide-y">
          {rows.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 py-2 text-sm">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="text-right font-medium">{value}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-4 flex items-baseline justify-between border-t-2 border-foreground pt-3">
          <span className="font-display text-xl font-bold uppercase">Amount paid</span>
          <span className="font-display text-4xl font-bold">{formatMoney(p.amount)}</span>
        </div>
      </div>
      <div className="mt-4 flex gap-2 print:hidden">
        <Button onClick={() => window.print()}>
          <Printer /> Print receipt
        </Button>
        <Button asChild variant="outline">
          <Link to="/members/$memberId" params={{ memberId: p.memberId }}>
            Back to member
          </Link>
        </Button>
      </div>
    </div>
  );
}
