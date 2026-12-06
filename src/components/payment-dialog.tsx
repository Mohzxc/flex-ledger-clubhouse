import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { errorMessage, NativeSelect } from "@/components/common";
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
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { formatDate, formatMoney } from "@/lib/format";
import { gymToday, newExpiration, paymentProblem } from "@/lib/membership";
import { plansQuery, type MemberRow } from "@/lib/queries";

export function PaymentDialog({ member }: { member: MemberRow }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const { data: plans = [] } = useQuery({ ...plansQuery, enabled: open });
  const active = plans.filter((p) => p.active);
  const [planId, setPlanId] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<"cash" | "card">("cash");
  const [note, setNote] = useState("");

  const plan = active.find((p) => p.id === planId) ?? active[0];
  const amountValue = amount === "" ? (plan?.price ?? 0) : Number(amount);
  const preview = plan ? newExpiration(member.subscription, plan.durationDays, gymToday()) : null;

  const pay = useMutation({
    mutationFn: async () => {
      if (!plan) throw new Error("Choose a plan");
      const problem = paymentProblem(amountValue, plan.price, note);
      if (problem) throw new Error(problem);
      const { data, error } = await supabase.rpc("record_payment", {
        _member_id: member.id,
        _plan_id: plan.id,
        _amount: amountValue,
        _method: method,
        ...(note.trim() ? { _note: note.trim() } : {}),
      });
      if (error) throw error;
      return data;
    },
    onSuccess: async (paymentId) => {
      await queryClient.invalidateQueries();
      toast.success("Payment recorded");
      setOpen(false);
      await navigate({ to: "/payments/$paymentId", params: { paymentId } });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    pay.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>Take payment</Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Take payment</DialogTitle>
            <DialogDescription>
              {member.fullName} · {member.memberCode}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="payPlan">Plan</Label>
            <NativeSelect
              id="payPlan"
              value={plan?.id ?? ""}
              onChange={(e) => {
                setPlanId(e.target.value);
                setAmount("");
              }}
            >
              {active.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {p.durationDays} days — {formatMoney(p.price)}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="payAmount">Amount (EGP)</Label>
              <Input
                id="payAmount"
                type="number"
                min="0.01"
                step="0.01"
                required
                value={amount === "" ? String(plan?.price ?? "") : amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="payMethod">Payment method</Label>
              <NativeSelect
                id="payMethod"
                value={method}
                onChange={(e) => setMethod(e.target.value === "card" ? "card" : "cash")}
              >
                <option value="cash">Cash</option>
                <option value="card">Card</option>
              </NativeSelect>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="payNote">
              Note {plan && amountValue !== plan.price ? "(required — amount differs from plan price)" : "(optional)"}
            </Label>
            <Textarea id="payNote" maxLength={300} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          {preview ? (
            <p className="rounded-md bg-accent px-3 py-2 text-sm">
              New expiration date: <strong>{formatDate(preview)}</strong>
            </p>
          ) : null}
          <DialogFooter>
            <Button type="submit" disabled={pay.isPending || !plan}>
              Confirm payment
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
