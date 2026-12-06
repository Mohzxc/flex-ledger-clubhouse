import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { errorMessage, NativeSelect, PageHeader, RouteError, RouteNotFound } from "@/components/common";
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
import { pageHead } from "@/lib/head";
import { staffQuery, type StaffRow } from "@/lib/queries";
import { changeStaffPassword, createStaff, updateStaffActive } from "@/lib/staff.functions";
import { normalizeUsername, USERNAME_PATTERN } from "@/lib/usernames";

export const Route = createFileRoute("/_authenticated/_admin/staff")({
  loader: ({ context }) => context.queryClient.ensureQueryData(staffQuery),
  head: () => pageHead("Staff accounts", "Create and manage sign-in accounts for the team."),
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: StaffPage,
});

type Result = { ok: true } | { ok: false; error: string };
const unwrap = (r: Result) => {
  if (!r.ok) throw new Error(r.error);
};

function StaffPage() {
  const { me } = Route.useRouteContext();
  const queryClient = useQueryClient();
  const { data: staff } = useSuspenseQuery(staffQuery);
  const setActive = useServerFn(updateStaffActive);

  const toggle = useMutation({
    mutationFn: async (s: StaffRow) => unwrap(await setActive({ data: { userId: s.id, active: !s.active } })),
    onSuccess: async (_d, s) => {
      await queryClient.invalidateQueries();
      toast.success(s.active ? "Account deactivated" : "Account reactivated");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <>
      <PageHeader title="Staff accounts" description="Who can sign in, and with which role.">
        <NewStaffDialog />
      </PageHeader>
      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Username</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Status</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {staff.map((s) => (
              <TableRow key={s.id}>
                <TableCell className="font-medium">{s.fullName}</TableCell>
                <TableCell>{s.username}</TableCell>
                <TableCell>{s.role === "admin" ? "Administrator" : "Staff"}</TableCell>
                <TableCell>
                  <Badge variant={s.active ? "secondary" : "outline"}>{s.active ? "Active" : "Deactivated"}</Badge>
                </TableCell>
                <TableCell className="space-x-2 text-right whitespace-nowrap">
                  <PasswordDialog account={s} />
                  {s.id !== me.id ? (
                    <Button variant="outline" size="sm" onClick={() => toggle.mutate(s)} disabled={toggle.isPending}>
                      {s.active ? "Deactivate" : "Reactivate"}
                    </Button>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}

function NewStaffDialog() {
  const queryClient = useQueryClient();
  const create = useServerFn(createStaff);
  const [open, setOpen] = useState(false);
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"admin" | "staff">("staff");

  const save = useMutation({
    mutationFn: async () => {
      const name = normalizeUsername(username);
      if (!USERNAME_PATTERN.test(name)) throw new Error("Username: 3-30 letters, numbers, dots, dashes or underscores");
      if (password.length < 8) throw new Error("Use a password of at least 8 characters");
      unwrap(await create({ data: { username: name, fullName, password, role } }));
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      toast.success("Account created");
      setOpen(false);
      setFullName("");
      setUsername("");
      setPassword("");
      setRole("staff");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <UserPlus /> Add account
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Add account</DialogTitle>
            <DialogDescription>Give the username and password to the new team member.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="staffName">Full name</Label>
            <Input id="staffName" required maxLength={100} value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="staffUsername">Username</Label>
              <Input id="staffUsername" required autoCapitalize="none" autoComplete="off" value={username} onChange={(e) => setUsername(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="staffRole">Role</Label>
              <NativeSelect id="staffRole" value={role} onChange={(e) => setRole(e.target.value === "admin" ? "admin" : "staff")}>
                <option value="staff">Staff (Receptionist)</option>
                <option value="admin">Administrator</option>
              </NativeSelect>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="staffPassword">Password</Label>
            <Input id="staffPassword" type="password" required autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={save.isPending}>
              Create account
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PasswordDialog({ account }: { account: StaffRow }) {
  const change = useServerFn(changeStaffPassword);
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");

  const save = useMutation({
    mutationFn: async () => {
      if (password.length < 8) throw new Error("Use a password of at least 8 characters");
      unwrap(await change({ data: { userId: account.id, password } }));
    },
    onSuccess: () => {
      toast.success("Password changed");
      setOpen(false);
      setPassword("");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Set password
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Set a new password</DialogTitle>
            <DialogDescription>
              For {account.fullName} ({account.username}).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="resetPassword">New password</Label>
            <Input id="resetPassword" type="password" required autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={save.isPending}>
              Save password
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
