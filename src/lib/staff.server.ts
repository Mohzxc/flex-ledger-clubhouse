import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { usernameToEmail } from "./usernames";

export type StaffResult = { ok: true } | { ok: false; error: string };

interface NewAccount {
  username: string;
  fullName: string;
  password: string;
  role: "admin" | "staff";
}

async function audit(
  actor: { id: string; name: string },
  action: string,
  targetId: string,
  details: Record<string, string | boolean>,
): Promise<void> {
  const { error } = await supabaseAdmin.from("audit_logs").insert({
    actor_id: actor.id,
    actor_name: actor.name,
    action,
    target_table: "profiles",
    target_id: targetId,
    details,
  });
  if (error) console.error("audit insert failed", error.message);
}

async function actorOf(userId: string): Promise<{ id: string; name: string }> {
  const { data } = await supabaseAdmin
    .from("profiles")
    .select("full_name")
    .eq("id", userId)
    .maybeSingle();
  return { id: userId, name: data?.full_name ?? "Administrator" };
}

async function createAccount(account: NewAccount): Promise<{ id: string } | { error: string }> {
  const { data: taken } = await supabaseAdmin
    .from("profiles")
    .select("id")
    .eq("username", account.username)
    .maybeSingle();
  if (taken) return { error: "That username is already in use" };

  const created = await supabaseAdmin.auth.admin.createUser({
    email: usernameToEmail(account.username),
    password: account.password,
    email_confirm: true,
    user_metadata: { username: account.username },
  });
  if (created.error || !created.data.user) {
    console.error("createUser failed", created.error?.message);
    return { error: created.error?.message ?? "The account could not be created" };
  }
  const id = created.data.user.id;

  const profile = await supabaseAdmin
    .from("profiles")
    .insert({ id, username: account.username, full_name: account.fullName });
  const role = profile.error
    ? null
    : await supabaseAdmin.from("user_roles").insert({ user_id: id, role: account.role });
  if (profile.error || role?.error) {
    console.error("profile setup failed", profile.error?.message ?? role?.error?.message);
    await supabaseAdmin.auth.admin.deleteUser(id);
    return { error: "The account could not be created" };
  }
  return { id };
}

/** Creates the very first Administrator. Refuses once any Administrator exists. */
export async function createFirstAdmin(input: Omit<NewAccount, "role">): Promise<StaffResult> {
  const { count, error } = await supabaseAdmin
    .from("user_roles")
    .select("id", { count: "exact", head: true })
    .eq("role", "admin");
  if (error) return { ok: false, error: "Setup is unavailable right now" };
  if ((count ?? 0) > 0) return { ok: false, error: "An Administrator already exists" };

  const result = await createAccount({ ...input, role: "admin" });
  if ("error" in result) return { ok: false, error: result.error };
  await audit({ id: result.id, name: input.fullName }, "staff.created", result.id, {
    username: input.username,
    role: "admin",
    first_administrator: true,
  });
  return { ok: true };
}

export async function createStaffAccount(actorId: string, input: NewAccount): Promise<StaffResult> {
  const result = await createAccount(input);
  if ("error" in result) return { ok: false, error: result.error };
  await audit(await actorOf(actorId), "staff.created", result.id, {
    username: input.username,
    role: input.role,
  });
  return { ok: true };
}

export async function setStaffActive(
  actorId: string,
  userId: string,
  active: boolean,
): Promise<StaffResult> {
  if (actorId === userId) return { ok: false, error: "You cannot deactivate your own account" };
  const { data, error } = await supabaseAdmin
    .from("profiles")
    .update({ active })
    .eq("id", userId)
    .select("username")
    .maybeSingle();
  if (error || !data) return { ok: false, error: "Account not found" };
  const ban = await supabaseAdmin.auth.admin.updateUserById(userId, {
    ban_duration: active ? "none" : "876000h",
  });
  if (ban.error) console.error("ban update failed", ban.error.message);
  await audit(
    await actorOf(actorId),
    active ? "staff.reactivated" : "staff.deactivated",
    userId,
    { username: data.username },
  );
  return { ok: true };
}

export async function resetStaffPassword(
  actorId: string,
  userId: string,
  password: string,
): Promise<StaffResult> {
  const { data } = await supabaseAdmin
    .from("profiles")
    .select("username")
    .eq("id", userId)
    .maybeSingle();
  if (!data) return { ok: false, error: "Account not found" };
  const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, { password });
  if (error) {
    console.error("password reset failed", error.message);
    return { ok: false, error: "The password could not be changed" };
  }
  await audit(await actorOf(actorId), "staff.password_reset", userId, { username: data.username });
  return { ok: true };
}
