import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  createFirstAdmin,
  createStaffAccount,
  resetStaffPassword,
  setStaffActive,
} from "./staff.server";
import { USERNAME_PATTERN } from "./usernames";

const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(USERNAME_PATTERN, "Use 3-30 letters, numbers, dots, dashes or underscores");
const fullName = z.string().trim().min(2).max(100);
const password = z.string().min(8, "Use at least 8 characters").max(72);

const accountSchema = z.object({ username, fullName, password });

/** Public by design: works only while the system has no Administrator at all. */
export const setupFirstAdmin = createServerFn({ method: "POST" })
  .inputValidator((d) => accountSchema.parse(d))
  .handler(async ({ data }) => createFirstAdmin(data));

async function requireAdmin(context: {
  supabase: { rpc: (fn: "is_admin", args: { _user_id: string }) => PromiseLike<{ data: boolean | null }> };
  userId: string;
}): Promise<void> {
  const { data } = await context.supabase.rpc("is_admin", { _user_id: context.userId });
  if (data !== true) throw new Error("Not authorized");
}

export const createStaff = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => accountSchema.extend({ role: z.enum(["admin", "staff"]) }).parse(d))
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    return createStaffAccount(context.userId, data);
  });

export const updateStaffActive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ userId: z.string().uuid(), active: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    return setStaffActive(context.userId, data.userId, data.active);
  });

export const changeStaffPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ userId: z.string().uuid(), password }).parse(d))
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    return resetStaffPassword(context.userId, data.userId, data.password);
  });
