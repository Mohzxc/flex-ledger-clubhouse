import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";

import { errorMessage, PageHeader, RouteError, RouteNotFound } from "@/components/common";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { formatMoney } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { plansQuery, type PlanRow } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/_admin/plans")({
  loader: ({ context }) => context.queryClient.ensureQueryData(plansQuery),
  head: () => pageHead("Membership plans", "The packages members can buy."),
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: PlansPage,
});

function PlansPage() {
  const queryClient = useQueryClient();
  const { data: plans } = useSuspenseQuery(plansQuery);

  const toggle = useMutation({
    mutationFn: async (p: PlanRow) => {
      const { error } = await supabase.from("membership_plans").update({ active: !p.active }).eq("id", p.id);
      if (error) throw error;
    },
    onSuccess: async (_d, p) => {
      await queryClient.invalidateQueries();
      toast.success(p.active ? "Plan retired" : "Plan offered again");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <>
      <PageHeader title="Membership plans" description="Retired plans stay on old receipts but can't be sold.">
        <PlanDialog
          trigger={
            <Button>
              <Plus /> Add plan
            </Button>
          }
        />
      </PageHeader>
      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Plan</TableHead>
              <TableHead>Duration</TableHead>
              <TableHead>Price</TableHead>
              <TableHead>Status</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {plans.map((p) => (
              <TableRow key={p.id}>
                <TableCell className="font-medium">{p.name}</TableCell>
                <TableCell>{p.durationDays} days</TableCell>
                <TableCell>{formatMoney(p.price)}</TableCell>
                <TableCell>
                  <Badge variant={p.active ? "secondary" : "outline"}>{p.active ? "On sale" : "Retired"}</Badge>
                </TableCell>
                <TableCell className="space-x-2 text-right whitespace-nowrap">
                  <PlanDialog
                    plan={p}
                    trigger={
                      <Button variant="outline" size="sm">
                        Edit
                      </Button>
                    }
                  />
                  <Button variant="outline" size="sm" onClick={() => toggle.mutate(p)} disabled={toggle.isPending}>
                    {p.active ? "Retire" : "Offer again"}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}

function PlanDialog({ plan, trigger }: { plan?: PlanRow; trigger: ReactNode }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(plan?.name ?? "");
  const [days, setDays] = useState(plan ? String(plan.durationDays) : "");
  const [price, setPrice] = useState(plan ? String(plan.price) : "");

  const save = useMutation({
    mutationFn: async () => {
      const values = { name: name.trim(), duration_days: Number(days), price: Number(price) };
      if (!values.name) throw new Error("Enter a plan name");
      if (!Number.isInteger(values.duration_days) || values.duration_days < 1 || values.duration_days > 3650) {
        throw new Error("Duration must be a whole number of days between 1 and 3650");
      }
      if (!(values.price > 0)) throw new Error("Price must be greater than zero");
      const { error } = plan
        ? await supabase.from("membership_plans").update(values).eq("id", plan.id)
        : await supabase.from("membership_plans").insert(values);
      if (error) throw error;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      toast.success(plan ? "Plan updated" : "Plan added");
      setOpen(false);
      if (!plan) {
        setName("");
        setDays("");
        setPrice("");
      }
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{plan ? "Edit plan" : "Add plan"}</DialogTitle>
            <DialogDescription>Changes apply to future payments only.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="planName">Plan name</Label>
            <Input id="planName" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="planDays">Duration (days)</Label>
              <Input id="planDays" type="number" min="1" max="3650" step="1" required value={days} onChange={(e) => setDays(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="planPrice">Price (EGP)</Label>
              <Input id="planPrice" type="number" min="0.01" step="0.01" required value={price} onChange={(e) => setPrice(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={save.isPending}>
              {plan ? "Save changes" : "Add plan"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
