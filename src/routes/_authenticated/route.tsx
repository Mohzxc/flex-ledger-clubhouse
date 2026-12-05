import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import {
  BarChart3,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  ScanLine,
  ScrollText,
  UserCog,
  Users,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { IDLE_MINUTES, useIdleSignOut } from "@/hooks/use-idle-sign-out";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated")({
  // The session lives in the browser; a server-side gate would bounce signed-in users.
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
    const [profile, roles] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", data.user.id).maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", data.user.id),
    ]);
    const roleList = roles.data ?? [];
    if (!profile.data || !profile.data.active || roleList.length === 0) {
      await supabase.auth.signOut();
      throw redirect({ to: "/auth" });
    }
    return {
      me: {
        id: data.user.id,
        username: profile.data.username,
        fullName: profile.data.full_name,
        isAdmin: roleList.some((r) => r.role === "admin"),
      },
    };
  },
  component: AppLayout,
});

const STAFF_NAV = [
  { to: "/check-in", label: "Check-in", icon: ScanLine },
  { to: "/members", label: "Members", icon: Users },
] as const;

const ADMIN_NAV = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/reports", label: "Reports", icon: BarChart3 },
  { to: "/audit", label: "Audit log", icon: ScrollText },
  { to: "/staff", label: "Staff", icon: UserCog },
  { to: "/plans", label: "Plans", icon: ClipboardList },
] as const;

function AppLayout() {
  const { me } = Route.useRouteContext();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const signOut = async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    await navigate({ to: "/auth", replace: true });
  };

  useIdleSignOut(() => {
    toast.info(`Signed out after ${IDLE_MINUTES} minutes without activity`);
    void signOut();
  });

  const nav = me.isAdmin ? [...ADMIN_NAV, ...STAFF_NAV] : STAFF_NAV;

  return (
    <div className="min-h-screen md:grid md:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="bg-sidebar text-sidebar-foreground print:hidden md:sticky md:top-0 md:flex md:h-screen md:flex-col">
        <div className="flex items-center justify-between gap-3 px-4 py-3 md:block md:px-5 md:py-6">
          <p className="font-display text-2xl font-bold uppercase tracking-widest text-sidebar-primary">
            GMS
          </p>
          <p className="truncate text-sm text-sidebar-foreground/70 md:mt-1">
            {me.fullName} · {me.isAdmin ? "Administrator" : "Staff"}
          </p>
        </div>
        <nav
          aria-label="Main"
          className="flex gap-1 overflow-x-auto px-2 pb-2 md:flex-1 md:flex-col md:overflow-visible md:px-3"
        >
          {nav.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              activeProps={{
                className: "bg-sidebar-primary text-sidebar-primary-foreground hover:bg-sidebar-primary hover:text-sidebar-primary-foreground",
              }}
            >
              <item.icon className="size-4" aria-hidden="true" />
              {item.label}
            </Link>
          ))}
          <Button
            variant="ghost"
            className="shrink-0 justify-start gap-2 px-3 text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground md:mt-auto md:mb-3"
            onClick={() => void signOut()}
          >
            <LogOut className="size-4" aria-hidden="true" />
            Sign out
          </Button>
        </nav>
      </aside>
      <main className="min-w-0 px-4 py-6 md:px-8 md:py-8">
        <div className="mx-auto max-w-6xl">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
