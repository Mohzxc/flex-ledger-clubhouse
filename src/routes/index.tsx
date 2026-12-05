import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, ScanLine, ShieldCheck, Wallet } from "lucide-react";

import { Button } from "@/components/ui/button";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/")({
  head: () =>
    pageHead(
      "Gym Management System",
      "Check members in, take subscription payments and see revenue and attendance reports.",
    ),
  component: Index,
});

const FEATURES = [
  { icon: ScanLine, title: "Check-in", text: "Scan a member card and see granted or denied at once." },
  { icon: Wallet, title: "Payments", text: "Record cash or card, renew the membership, print a receipt." },
  { icon: ShieldCheck, title: "Oversight", text: "Revenue, attendance and a full audit trail for the owner." },
];

function Index() {
  return (
    <main className="flex min-h-screen flex-col bg-sidebar text-sidebar-foreground">
      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-6 py-16">
        <p className="font-display text-xl font-bold uppercase tracking-widest text-sidebar-primary">
          GMS
        </p>
        <h1 className="mt-4 max-w-3xl text-6xl font-bold uppercase leading-[0.95] sm:text-8xl">
          Gym Management System
        </h1>
        <p className="mt-6 max-w-xl text-lg text-sidebar-foreground/75">
          One place for the front desk and the owner: member access, subscription payments,
          freezes, reports and audit.
        </p>
        <div className="mt-8">
          <Button asChild size="lg">
            <Link to="/auth">
              Sign in <ArrowRight />
            </Link>
          </Button>
        </div>
        <ul className="mt-16 grid gap-4 sm:grid-cols-3">
          {FEATURES.map((f) => (
            <li key={f.title} className="rounded-lg border border-sidebar-border bg-sidebar-accent p-5">
              <f.icon className="size-6 text-sidebar-primary" aria-hidden="true" />
              <h2 className="mt-3 text-2xl font-bold uppercase">{f.title}</h2>
              <p className="mt-1 text-sm text-sidebar-foreground/75">{f.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
