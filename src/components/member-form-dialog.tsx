import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";

import { errorMessage } from "@/components/common";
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
import { supabase } from "@/integrations/supabase/client";

interface Props {
  trigger: ReactNode;
  /** Present when editing an existing member. */
  member?: { id: string; fullName: string; contactNumber: string };
  onSaved?: (id: string) => void;
}

export function MemberFormDialog({ trigger, member, onSaved }: Props) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [fullName, setFullName] = useState(member?.fullName ?? "");
  const [contact, setContact] = useState(member?.contactNumber ?? "");

  const save = useMutation({
    mutationFn: async () => {
      const values = { full_name: fullName.trim(), contact_number: contact.trim() };
      if (values.full_name.length < 2) throw new Error("Enter the member's full name");
      if (!/^[0-9+ ()-]{6,20}$/.test(values.contact_number)) {
        throw new Error("Enter a valid contact number (digits, spaces, + or -)");
      }
      if (member) {
        const { error } = await supabase.from("members").update(values).eq("id", member.id);
        if (error) throw error;
        return member.id;
      }
      const { data, error } = await supabase.from("members").insert(values).select("id").single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: async (id) => {
      await queryClient.invalidateQueries();
      toast.success(member ? "Member updated" : "Member registered");
      setOpen(false);
      if (!member) {
        setFullName("");
        setContact("");
      }
      onSaved?.(id);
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
            <DialogTitle>{member ? "Edit member" : "Register new member"}</DialogTitle>
            <DialogDescription>
              {member
                ? "Update the member's name or contact number."
                : "The Member ID is created automatically."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="memberName">Full name</Label>
            <Input id="memberName" required maxLength={100} value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="memberContact">Contact number</Label>
            <Input id="memberContact" required inputMode="tel" maxLength={20} value={contact} onChange={(e) => setContact(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={save.isPending}>
              {member ? "Save changes" : "Register member"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
