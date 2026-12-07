import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { PageHeader, RouteError, RouteNotFound, StatCard } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { daysLabel, formatDate, formatDateTime } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { DENIAL_LABEL, type DenialReason } from "@/lib/membership";
import { dashboardStatsQuery, recentEntriesQuery } from "@/lib/queries";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/check-in")({
  head: () => pageHead("Check-in", "Scan or type a Member ID to validate entry."),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(recentEntriesQuery()),
      context.queryClient.ensureQueryData(dashboardStatsQuery),
    ]),
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: CheckInPage,
});

interface ScanResult {
  granted: boolean;
  reason: DenialReason | null;
  duplicate: boolean;
  code: string;
  memberId: string | null;
  memberName: string | null;
  expirationDate: string | null;
  daysRemaining: number | null;
  warning: boolean;
}

function parseScan(data: Json): ScanResult {
  const o = data !== null && typeof data === "object" && !Array.isArray(data) ? data : {};
  const text = (k: string) => (typeof o[k] === "string" ? (o[k] as string) : null);
  return {
    granted: o["result"] === "granted",
    reason: text("reason") as DenialReason | null,
    duplicate: o["duplicate"] === true,
    code: text("code") ?? "",
    memberId: text("member_id"),
    memberName: text("member_name"),
    expirationDate: text("expiration_date"),
    daysRemaining: typeof o["days_remaining"] === "number" ? o["days_remaining"] : null,
    warning: o["warning"] === true,
  };
}

function CheckInPage() {
  const queryClient = useQueryClient();
  const { data: entries } = useSuspenseQuery(recentEntriesQuery());
  const { data: stats } = useSuspenseQuery(dashboardStatsQuery);
  const [code, setCode] = useState("");
  const [result, setResult] = useState<ScanResult | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const scan = useMutation({
    mutationFn: async (value: string) => {
      const { data, error } = await supabase.rpc("check_in", { _code: value });
      if (error) throw new Error(error.message);
      return parseScan(data);
    },
    onSuccess: (r) => {
      setResult(r);
      void queryClient.invalidateQueries({ queryKey: ["entries"] });
      void queryClient.invalidateQueries({ queryKey: dashboardStatsQuery.queryKey });
    },
    onError: (e) => toast.error(e.message),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const value = code.trim();
    // Clear at once so the next card can be scanned while this one is still being checked.
    setCode("");
    input.current?.focus();
    if (value) scan.mutate(value);
  };

  return (
    <>
      <PageHeader title="Check-in" description="Scan the member card or type the Member ID, then press Enter." />
      <form onSubmit={submit} className="flex gap-2">
        <Input
          ref={input}
          aria-label="Member ID"
          placeholder="GM-000123"
          autoFocus
          autoComplete="off"
          autoCapitalize="characters"
          className="h-16 font-display text-3xl font-bold uppercase md:text-3xl"
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        <Button type="submit" className="h-16 px-8 text-lg">
          Check
        </Button>
      </form>

      <div aria-live="assertive" className="mt-4">
        {result ? <ResultPanel result={result} /> : null}
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 sm:max-w-md">
        <StatCard label="Entries today" value={stats.checkinsToday} tone="success" />
        <StatCard label="Denied today" value={stats.deniedToday} tone="destructive" />
      </div>

      <h2 className="mt-8 mb-2 text-2xl font-bold uppercase">Recent scans</h2>
      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Time</TableHead>
              <TableHead>Member</TableHead>
              <TableHead>Result</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {entries.length === 0 ? (
              <TableRow>
                <TableCell colSpan={3} className="text-center text-muted-foreground">
                  No scans yet.
                </TableCell>
              </TableRow>
            ) : (
              entries.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="whitespace-nowrap">{formatDateTime(e.scannedAt)}</TableCell>
                  <TableCell>
                    {e.memberId ? (
                      <Link to="/members/$memberId" params={{ memberId: e.memberId }} className="font-medium underline-offset-4 hover:underline">
                        {e.memberName}
                      </Link>
                    ) : (
                      <span className="text-muted-foreground">Unknown</span>
                    )}{" "}
                    <span className="text-muted-foreground">{e.scannedCode}</span>
                  </TableCell>
                  <TableCell className={cn("font-medium", e.granted ? "text-success" : "text-destructive")}>
                    {e.granted ? "Granted" : `Denied — ${e.reason ? DENIAL_LABEL[e.reason] : ""}`}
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

function ResultPanel({ result }: { result: ScanResult }) {
  const Icon = result.granted ? CheckCircle2 : XCircle;
  return (
    <div
      data-testid="scan-result"
      className={cn(
        "rounded-lg p-6",
        result.granted ? "bg-success text-success-foreground" : "bg-destructive text-destructive-foreground",
      )}
    >
      <div className="flex items-center gap-4">
        <Icon className="size-14 shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <p className="font-display text-5xl font-bold uppercase leading-none">
            {result.granted ? "Access Granted" : "Access Denied"}
          </p>
          <p className="mt-2 text-lg">
            {result.memberName ?? "Unknown card"} · {result.code}
          </p>
          {!result.granted && result.reason ? (
            <p className="text-lg font-semibold">{DENIAL_LABEL[result.reason]}</p>
          ) : null}
          {result.granted && result.expirationDate ? (
            <p>Valid until {formatDate(result.expirationDate)}</p>
          ) : null}
          {result.duplicate ? <p className="text-sm opacity-90">Already scanned a moment ago — not logged again.</p> : null}
        </div>
      </div>
      {result.warning && result.daysRemaining !== null ? (
        <div role="alert" className="mt-4 flex items-center gap-2 rounded-md bg-warning px-4 py-3 font-semibold text-warning-foreground">
          <AlertTriangle className="size-5 shrink-0" aria-hidden="true" />
          {result.daysRemaining === 0
            ? "Membership expires today — offer a renewal."
            : `Only ${daysLabel(result.daysRemaining)} left — offer a renewal.`}
        </div>
      ) : null}
      {result.memberId ? (
        <Button asChild variant="secondary" className="mt-4">
          <Link to="/members/$memberId" params={{ memberId: result.memberId }}>
            Open member profile
          </Link>
        </Button>
      ) : null}
    </div>
  );
}
