
revoke all on public.profiles, public.user_roles, public.members, public.membership_plans,
  public.subscriptions, public.payments, public.entry_logs, public.audit_logs, public.member_overview
  from anon, authenticated;

grant select on public.profiles, public.user_roles, public.members, public.membership_plans,
  public.subscriptions, public.payments, public.entry_logs, public.audit_logs, public.member_overview
  to authenticated;

grant insert (full_name, contact_number) on public.members to authenticated;
grant update (full_name, contact_number) on public.members to authenticated;
grant insert (name, duration_days, price) on public.membership_plans to authenticated;
grant update (name, duration_days, price, active) on public.membership_plans to authenticated;

revoke all on sequence public.receipt_seq from anon, authenticated;
revoke all on sequence public.member_code_seq from anon;
