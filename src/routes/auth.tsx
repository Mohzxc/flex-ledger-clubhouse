import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { RouteError } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { pageHead } from "@/lib/head";
import { adminExistsQuery } from "@/lib/queries";
import { setupFirstAdmin } from "@/lib/staff.functions";
import { normalizeUsername, USERNAME_PATTERN, usernameToEmail } from "@/lib/usernames";

export const Route = createFileRoute("/auth")({
  // The session lives in the browser, so this page cannot be decided on the server.
  ssr: false,
  head: () => pageHead("Sign in", "Sign in to the Gym Management System."),
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (data.user) throw redirect({ to: "/dashboard" });
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(adminExistsQuery),
  errorComponent: RouteError,
  notFoundComponent: () => null,
  component: AuthPage,
});

function AuthPage() {
  const { data: adminExists } = useSuspenseQuery(adminExistsQuery);
  return (
    <main className="flex min-h-screen items-center justify-center bg-sidebar px-4 py-10">
      <div className="w-full max-w-sm rounded-lg bg-card p-6 shadow-lg">
        <p className="font-display text-lg font-bold uppercase tracking-widest text-muted-foreground">
          GMS
        </p>
        {adminExists ? <SignInForm /> : <SetupForm />}
      </div>
    </main>
  );
}

async function signIn(username: string, password: string): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({
    email: usernameToEmail(username),
    password,
  });
  if (error) throw new Error("Wrong username or password, or the account is deactivated");
}

function SignInForm() {
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const login = useMutation({
    mutationFn: () => signIn(username, password),
    onSuccess: () => navigate({ to: "/dashboard" }),
    onError: (e) => toast.error(e.message),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    login.mutate();
  };

  return (
    <form onSubmit={submit} className="mt-2 space-y-4">
      <h1 className="text-4xl font-bold uppercase">Sign in</h1>
      <div className="space-y-2">
        <Label htmlFor="username">Username</Label>
        <Input
          id="username"
          autoComplete="username"
          autoCapitalize="none"
          autoFocus
          required
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>
      <Button type="submit" className="w-full" disabled={login.isPending}>
        {login.isPending ? "Signing in…" : "Sign in"}
      </Button>
      <p className="text-xs text-muted-foreground">
        Forgot your password? Ask the Administrator to set a new one.
      </p>
    </form>
  );
}

function SetupForm() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const setup = useServerFn(setupFirstAdmin);
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");

  const create = useMutation({
    mutationFn: async () => {
      const name = normalizeUsername(username);
      if (!USERNAME_PATTERN.test(name)) {
        throw new Error("Username: 3-30 letters, numbers, dots, dashes or underscores");
      }
      if (password.length < 8) throw new Error("Use a password of at least 8 characters");
      if (password !== confirm) throw new Error("The two passwords don't match");
      const result = await setup({ data: { username: name, fullName, password } });
      if (!result.ok) throw new Error(result.error);
      await signIn(name, password);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: adminExistsQuery.queryKey });
      toast.success("Administrator account created");
      await navigate({ to: "/dashboard" });
    },
    onError: (e) => toast.error(e.message),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate();
  };

  return (
    <form onSubmit={submit} className="mt-2 space-y-4">
      <h1 className="text-4xl font-bold uppercase">First-time setup</h1>
      <p className="text-sm text-muted-foreground">
        Create the Administrator (gym owner) account. This screen appears only once.
      </p>
      <div className="space-y-2">
        <Label htmlFor="fullName">Full name</Label>
        <Input id="fullName" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="newUsername">Username</Label>
        <Input
          id="newUsername"
          autoCapitalize="none"
          autoComplete="username"
          required
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="newPassword">Password</Label>
        <Input
          id="newPassword"
          type="password"
          autoComplete="new-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="confirmPassword">Confirm password</Label>
        <Input
          id="confirmPassword"
          type="password"
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
      </div>
      <Button type="submit" className="w-full" disabled={create.isPending}>
        {create.isPending ? "Creating…" : "Create Administrator"}
      </Button>
    </form>
  );
}
