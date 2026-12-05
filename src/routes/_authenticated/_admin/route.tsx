import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

// Administrator-only screens. The database enforces the same rule on the data itself.
export const Route = createFileRoute("/_authenticated/_admin")({
  beforeLoad: ({ context }) => {
    if (!context.me.isAdmin) throw redirect({ to: "/check-in" });
  },
  component: () => <Outlet />,
});
