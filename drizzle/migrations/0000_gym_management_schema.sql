
create type public.app_role as enum ('admin', 'staff');
create type public.payment_method as enum ('cash', 'card');

create or replace function public.gym_today()
returns date language sql stable set search_path = public
as $$ select (now() at time zone 'Africa/Cairo')::date $$;

-- ---------- profiles & roles ----------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9._-]{3,30}$'),
  full_name text not null check (length(trim(full_name)) between 1 and 100),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
grant select on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.user_roles where user_id = _user_id and role = _role) $$;

create or replace function public.is_staff(_user_id uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    join public.user_roles r on r.user_id = p.id
    where p.id = _user_id and p.active
  )
$$;

create or replace function public.is_admin(_user_id uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    join public.user_roles r on r.user_id = p.id
    where p.id = _user_id and p.active and r.role = 'admin'
  )
$$;

create or replace function public.admin_exists()
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.user_roles where role = 'admin') $$;

create policy "Staff can read profiles" on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_staff(auth.uid()));
create policy "Own roles or admin can read roles" on public.user_roles for select to authenticated
  using (user_id = auth.uid() or public.is_admin(auth.uid()));

-- ---------- members ----------
create sequence public.member_code_seq start 1;
create table public.members (
  id uuid primary key default gen_random_uuid(),
  member_code text not null unique default ('GM-' || lpad(nextval('public.member_code_seq')::text, 6, '0')),
  full_name text not null check (length(trim(full_name)) between 2 and 100),
  contact_number text not null check (contact_number ~ '^[0-9+ ()-]{6,20}$'),
  registered_at timestamptz not null default now(),
  registered_by uuid references public.profiles(id) default auth.uid(),
  archived_at timestamptz
);
create index members_registered_by_idx on public.members (registered_by);
create index members_full_name_idx on public.members (lower(full_name));
grant select on public.members to authenticated;
grant insert (full_name, contact_number) on public.members to authenticated;
grant update (full_name, contact_number) on public.members to authenticated;
grant usage, select on sequence public.member_code_seq to authenticated;
grant all on public.members to service_role;
alter table public.members enable row level security;
create policy "Staff can read members" on public.members for select to authenticated using (public.is_staff(auth.uid()));
create policy "Staff can register members" on public.members for insert to authenticated with check (public.is_staff(auth.uid()));
create policy "Staff can edit members" on public.members for update to authenticated
  using (public.is_staff(auth.uid())) with check (public.is_staff(auth.uid()));

-- ---------- plans ----------
create table public.membership_plans (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 60),
  duration_days integer not null check (duration_days between 1 and 3650),
  price numeric(10,2) not null check (price > 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
grant select, insert, update on public.membership_plans to authenticated;
grant all on public.membership_plans to service_role;
alter table public.membership_plans enable row level security;
create policy "Staff can read plans" on public.membership_plans for select to authenticated using (public.is_staff(auth.uid()));
create policy "Admins can add plans" on public.membership_plans for insert to authenticated with check (public.is_admin(auth.uid()));
create policy "Admins can edit plans" on public.membership_plans for update to authenticated
  using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

-- ---------- subscriptions ----------
create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null unique references public.members(id) on delete restrict,
  plan_id uuid not null references public.membership_plans(id) on delete restrict,
  start_date date not null,
  expiration_date date not null,
  frozen_at timestamptz,
  frozen_days_remaining integer check (frozen_days_remaining is null or frozen_days_remaining >= 0),
  updated_at timestamptz not null default now(),
  check ((frozen_at is null) = (frozen_days_remaining is null))
);
create index subscriptions_plan_id_idx on public.subscriptions (plan_id);
create index subscriptions_expiration_idx on public.subscriptions (expiration_date);
grant select on public.subscriptions to authenticated;
grant all on public.subscriptions to service_role;
alter table public.subscriptions enable row level security;
create policy "Staff can read subscriptions" on public.subscriptions for select to authenticated using (public.is_staff(auth.uid()));

-- ---------- payments ----------
create sequence public.receipt_seq start 1;
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  receipt_no text not null unique default ('RC-' || lpad(nextval('public.receipt_seq')::text, 6, '0')),
  member_id uuid not null references public.members(id) on delete restrict,
  subscription_id uuid not null references public.subscriptions(id) on delete restrict,
  plan_id uuid not null references public.membership_plans(id) on delete restrict,
  staff_id uuid not null references public.profiles(id) on delete restrict,
  amount numeric(10,2) not null check (amount > 0),
  method public.payment_method not null,
  note text,
  days_added integer not null,
  previous_expiration date,
  new_expiration date not null,
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid references public.profiles(id),
  void_reason text
);
create index payments_member_id_idx on public.payments (member_id);
create index payments_subscription_id_idx on public.payments (subscription_id);
create index payments_plan_id_idx on public.payments (plan_id);
create index payments_staff_id_idx on public.payments (staff_id);
create index payments_created_at_idx on public.payments (created_at);
grant select on public.payments to authenticated;
grant all on public.payments to service_role;
alter table public.payments enable row level security;
create policy "Staff can read payments" on public.payments for select to authenticated using (public.is_staff(auth.uid()));

-- ---------- entry logs ----------
create table public.entry_logs (
  id uuid primary key default gen_random_uuid(),
  member_id uuid references public.members(id) on delete restrict,
  scanned_code text not null,
  scanned_at timestamptz not null default now(),
  result text not null check (result in ('granted', 'denied')),
  reason text check (reason in ('not_found', 'archived', 'no_subscription', 'frozen', 'expired')),
  expiration_warning boolean not null default false,
  days_remaining integer,
  staff_id uuid references public.profiles(id)
);
create index entry_logs_member_id_idx on public.entry_logs (member_id);
create index entry_logs_scanned_at_idx on public.entry_logs (scanned_at);
create index entry_logs_code_time_idx on public.entry_logs (scanned_code, scanned_at desc);
create index entry_logs_staff_id_idx on public.entry_logs (staff_id);
grant select on public.entry_logs to authenticated;
grant all on public.entry_logs to service_role;
alter table public.entry_logs enable row level security;
create policy "Staff can read entry logs" on public.entry_logs for select to authenticated using (public.is_staff(auth.uid()));

-- ---------- audit logs ----------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid,
  actor_name text not null default 'System',
  action text not null,
  target_table text not null,
  target_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_created_at_idx on public.audit_logs (created_at desc);
create index audit_logs_actor_idx on public.audit_logs (actor_id);
create index audit_logs_action_idx on public.audit_logs (action);
grant select on public.audit_logs to authenticated;
grant select, insert on public.audit_logs to service_role;
alter table public.audit_logs enable row level security;
create policy "Admins can read audit logs" on public.audit_logs for select to authenticated using (public.is_admin(auth.uid()));

create or replace function public.audit_logs_immutable()
returns trigger language plpgsql set search_path = public
as $$ begin raise exception 'Audit log entries cannot be changed or deleted'; end $$;
create trigger audit_logs_no_change before update or delete on public.audit_logs
  for each row execute function public.audit_logs_immutable();

-- ---------- overview view ----------
create view public.member_overview with (security_invoker = true) as
select m.id, m.member_code, m.full_name, m.contact_number, m.registered_at, m.archived_at,
       s.plan_id, p.name as plan_name, s.start_date, s.expiration_date, s.frozen_at, s.frozen_days_remaining
from public.members m
left join public.subscriptions s on s.member_id = m.id
left join public.membership_plans p on p.id = s.plan_id;
grant select on public.member_overview to authenticated;
grant select on public.member_overview to service_role;

-- ---------- seed data (before audit triggers) ----------
insert into public.membership_plans (id, name, duration_days, price) values
  ('10000000-0000-0000-0000-000000000001', '1 Month', 30, 500),
  ('10000000-0000-0000-0000-000000000002', '3 Months', 90, 1300),
  ('10000000-0000-0000-0000-000000000003', '6 Months', 180, 2400),
  ('10000000-0000-0000-0000-000000000004', '12 Months', 365, 4200);

insert into public.members (id, full_name, contact_number) values
  ('20000000-0000-0000-0000-000000000001', 'Omar Khaled', '+20 100 555 0101'),
  ('20000000-0000-0000-0000-000000000002', 'Nour El-Din Mostafa', '+20 101 555 0102'),
  ('20000000-0000-0000-0000-000000000003', 'Salma Hassan', '+20 102 555 0103'),
  ('20000000-0000-0000-0000-000000000004', 'Karim Adel', '+20 106 555 0104'),
  ('20000000-0000-0000-0000-000000000005', 'Mariam Fathy', '+20 109 555 0105'),
  ('20000000-0000-0000-0000-000000000006', 'Youssef Tarek', '+20 110 555 0106'),
  ('20000000-0000-0000-0000-000000000007', 'Laila Samir', '+20 111 555 0107'),
  ('20000000-0000-0000-0000-000000000008', 'Mahmoud Reda', '+20 112 555 0108');

insert into public.subscriptions (member_id, plan_id, start_date, expiration_date, frozen_at, frozen_days_remaining) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', public.gym_today() - 30, public.gym_today() + 60, null, null),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', public.gym_today() - 28, public.gym_today() + 2, null, null),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', public.gym_today() - 40, public.gym_today() - 10, null, null),
  ('20000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000003', public.gym_today() - 50, public.gym_today() + 130, now() - interval '5 days', 135),
  ('20000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000004', public.gym_today() - 100, public.gym_today() + 265, null, null),
  ('20000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000001', public.gym_today() - 30, public.gym_today(), null, null),
  ('20000000-0000-0000-0000-000000000007', '10000000-0000-0000-0000-000000000002', public.gym_today() - 5, public.gym_today() + 85, null, null);

-- ---------- audit triggers ----------
create or replace function public.audit_row_change()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  v_action text;
  v_actor uuid := auth.uid();
  v_name text;
  v_details jsonb;
begin
  if TG_TABLE_NAME = 'members' then
    if TG_OP = 'INSERT' then v_action := 'member.registered';
    elsif NEW.archived_at is not null and OLD.archived_at is null then v_action := 'member.archived';
    elsif NEW.archived_at is null and OLD.archived_at is not null then v_action := 'member.restored';
    else v_action := 'member.updated';
    end if;
  elsif TG_TABLE_NAME = 'membership_plans' then
    if TG_OP = 'INSERT' then v_action := 'plan.created'; else v_action := 'plan.updated'; end if;
  elsif TG_TABLE_NAME = 'payments' then
    if TG_OP = 'INSERT' then v_action := 'payment.recorded';
    elsif NEW.voided_at is not null and OLD.voided_at is null then v_action := 'payment.voided';
    else v_action := 'payment.updated';
    end if;
  elsif TG_TABLE_NAME = 'subscriptions' then
    if TG_OP = 'INSERT' then v_action := 'subscription.started';
    elsif NEW.frozen_at is not null and OLD.frozen_at is null then v_action := 'subscription.frozen';
    elsif NEW.frozen_at is null and OLD.frozen_at is not null then v_action := 'subscription.unfrozen';
    else v_action := 'subscription.updated';
    end if;
  else
    v_action := TG_TABLE_NAME || '.' || lower(TG_OP);
  end if;

  select full_name into v_name from public.profiles where id = v_actor;
  if TG_OP = 'INSERT' then
    v_details := jsonb_build_object('new', to_jsonb(NEW));
  else
    v_details := jsonb_build_object('old', to_jsonb(OLD), 'new', to_jsonb(NEW));
  end if;

  insert into public.audit_logs (actor_id, actor_name, action, target_table, target_id, details)
  values (v_actor, coalesce(v_name, 'System'), v_action, TG_TABLE_NAME, NEW.id::text, v_details);
  return NEW;
end $$;

create trigger members_audit after insert or update on public.members for each row execute function public.audit_row_change();
create trigger plans_audit after insert or update on public.membership_plans for each row execute function public.audit_row_change();
create trigger payments_audit after insert or update on public.payments for each row execute function public.audit_row_change();
create trigger subscriptions_audit after insert or update on public.subscriptions for each row execute function public.audit_row_change();

-- ---------- business actions ----------
create or replace function public.check_in(_code text)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(trim(coalesce(_code, '')));
  v_today date := public.gym_today();
  m public.members%rowtype;
  s public.subscriptions%rowtype;
  v_last public.entry_logs%rowtype;
  v_member_found boolean := false;
  v_result text := 'denied';
  v_reason text;
  v_days integer;
  v_warn boolean := false;
  v_dup boolean := false;
  v_exp date;
begin
  if not public.is_staff(v_uid) then raise exception 'Not authorized' using errcode = '42501'; end if;
  if v_code = '' or length(v_code) > 40 then raise exception 'Enter a Member ID'; end if;

  select * into m from public.members where member_code = v_code;
  v_member_found := found;
  if not v_member_found then
    v_reason := 'not_found';
  elsif m.archived_at is not null then
    v_reason := 'archived';
  else
    select * into s from public.subscriptions where member_id = m.id;
    if not found then
      v_reason := 'no_subscription';
    elsif s.frozen_at is not null then
      v_reason := 'frozen';
      v_days := s.frozen_days_remaining;
    else
      v_exp := s.expiration_date;
      v_days := s.expiration_date - v_today;
      if v_days < 0 then
        v_reason := 'expired';
      else
        v_result := 'granted';
        v_warn := v_days <= 3;
      end if;
    end if;
  end if;

  select * into v_last from public.entry_logs where scanned_code = v_code order by scanned_at desc limit 1;
  if found and v_last.scanned_at > now() - interval '1 minute'
     and v_last.result = v_result and v_last.reason is not distinct from v_reason then
    v_dup := true;
  else
    insert into public.entry_logs (member_id, scanned_code, result, reason, expiration_warning, days_remaining, staff_id)
    values (case when v_member_found then m.id end, v_code, v_result, v_reason, v_warn, v_days, v_uid);
  end if;

  return jsonb_build_object(
    'result', v_result,
    'reason', v_reason,
    'duplicate', v_dup,
    'code', v_code,
    'member_id', case when v_member_found then m.id end,
    'member_name', case when v_member_found then m.full_name end,
    'expiration_date', v_exp,
    'days_remaining', v_days,
    'warning', v_warn
  );
end $$;

create or replace function public.record_payment(_member_id uuid, _plan_id uuid, _amount numeric, _method public.payment_method, _note text default null)
returns uuid language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := public.gym_today();
  m public.members%rowtype;
  p public.membership_plans%rowtype;
  s public.subscriptions%rowtype;
  v_has boolean;
  v_base date;
  v_prev date;
  v_new date;
  v_sub uuid;
  v_pay uuid;
  v_note text := nullif(trim(coalesce(_note, '')), '');
begin
  if not public.is_staff(v_uid) then raise exception 'Not authorized' using errcode = '42501'; end if;
  select * into m from public.members where id = _member_id for update;
  if not found then raise exception 'Member not found'; end if;
  if m.archived_at is not null then raise exception 'This member is archived'; end if;
  select * into p from public.membership_plans where id = _plan_id;
  if not found or not p.active then raise exception 'This plan is not available'; end if;
  if _amount is null or _amount <= 0 then raise exception 'Amount must be greater than zero'; end if;
  if _amount <> p.price and v_note is null then
    raise exception 'A note is required when the amount differs from the plan price';
  end if;
  if v_note is not null and length(v_note) > 300 then raise exception 'Note is too long'; end if;

  select * into s from public.subscriptions where member_id = _member_id for update;
  v_has := found;
  if v_has and s.frozen_at is not null then
    raise exception 'Membership is frozen. Unfreeze it before taking a payment.';
  end if;

  if v_has and s.expiration_date >= v_today then
    v_base := s.expiration_date;
  else
    v_base := v_today;
  end if;
  if v_has then v_prev := s.expiration_date; end if;
  v_new := v_base + p.duration_days;

  if v_has then
    update public.subscriptions
      set plan_id = p.id,
          expiration_date = v_new,
          start_date = case when s.expiration_date >= v_today then s.start_date else v_today end,
          updated_at = now()
      where id = s.id;
    v_sub := s.id;
  else
    insert into public.subscriptions (member_id, plan_id, start_date, expiration_date)
    values (_member_id, p.id, v_today, v_new) returning id into v_sub;
  end if;

  insert into public.payments (member_id, subscription_id, plan_id, staff_id, amount, method, note, days_added, previous_expiration, new_expiration)
  values (_member_id, v_sub, p.id, v_uid, _amount, _method, v_note, p.duration_days, v_prev, v_new)
  returning id into v_pay;
  return v_pay;
end $$;

create or replace function public.freeze_member(_member_id uuid)
returns void language plpgsql security definer set search_path = public
as $$
declare
  v_today date := public.gym_today();
  s public.subscriptions%rowtype;
begin
  if not public.is_staff(auth.uid()) then raise exception 'Not authorized' using errcode = '42501'; end if;
  select * into s from public.subscriptions where member_id = _member_id for update;
  if not found then raise exception 'This member has no subscription'; end if;
  if s.frozen_at is not null then raise exception 'Membership is already frozen'; end if;
  if s.expiration_date - v_today <= 0 then raise exception 'Only an active membership with days remaining can be frozen'; end if;
  update public.subscriptions
    set frozen_at = now(), frozen_days_remaining = s.expiration_date - v_today, updated_at = now()
    where id = s.id;
end $$;

create or replace function public.unfreeze_member(_member_id uuid)
returns void language plpgsql security definer set search_path = public
as $$
declare
  v_today date := public.gym_today();
  s public.subscriptions%rowtype;
begin
  if not public.is_staff(auth.uid()) then raise exception 'Not authorized' using errcode = '42501'; end if;
  select * into s from public.subscriptions where member_id = _member_id for update;
  if not found then raise exception 'This member has no subscription'; end if;
  if s.frozen_at is null then raise exception 'Membership is not frozen'; end if;
  update public.subscriptions
    set expiration_date = v_today + s.frozen_days_remaining, frozen_at = null, frozen_days_remaining = null, updated_at = now()
    where id = s.id;
end $$;

create or replace function public.void_payment(_payment_id uuid, _reason text)
returns void language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  pay public.payments%rowtype;
  s public.subscriptions%rowtype;
  v_reason text := nullif(trim(coalesce(_reason, '')), '');
  v_shift integer;
  v_paid_on date;
begin
  if not public.is_admin(v_uid) then raise exception 'Not authorized' using errcode = '42501'; end if;
  if v_reason is null then raise exception 'A reason is required to void a payment'; end if;
  if length(v_reason) > 300 then raise exception 'Reason is too long'; end if;
  select * into pay from public.payments where id = _payment_id for update;
  if not found then raise exception 'Payment not found'; end if;
  if pay.voided_at is not null then raise exception 'This payment is already voided'; end if;

  v_paid_on := (pay.created_at at time zone 'Africa/Cairo')::date;
  v_shift := pay.days_added;
  if pay.previous_expiration is null or pay.previous_expiration < v_paid_on then
    v_shift := v_shift + 1;
  end if;

  select * into s from public.subscriptions where id = pay.subscription_id for update;
  if s.frozen_at is not null then
    update public.subscriptions
      set frozen_days_remaining = greatest(0, s.frozen_days_remaining - v_shift), updated_at = now()
      where id = s.id;
  else
    update public.subscriptions
      set expiration_date = s.expiration_date - v_shift, updated_at = now()
      where id = s.id;
  end if;

  update public.payments set voided_at = now(), voided_by = v_uid, void_reason = v_reason where id = pay.id;
end $$;

create or replace function public.set_member_archived(_member_id uuid, _archived boolean)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_admin(auth.uid()) then raise exception 'Not authorized' using errcode = '42501'; end if;
  update public.members
    set archived_at = case when _archived then coalesce(archived_at, now()) else null end
    where id = _member_id;
  if not found then raise exception 'Member not found'; end if;
end $$;

create or replace function public.dashboard_stats()
returns jsonb language plpgsql stable security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := public.gym_today();
  v_admin boolean := public.is_admin(v_uid);
  v jsonb;
begin
  if not public.is_staff(v_uid) then raise exception 'Not authorized' using errcode = '42501'; end if;
  select jsonb_build_object(
    'total', count(*),
    'none', count(*) filter (where s.id is null),
    'frozen', count(*) filter (where s.frozen_at is not null),
    'expired', count(*) filter (where s.id is not null and s.frozen_at is null and s.expiration_date < v_today),
    'expiring', count(*) filter (where s.id is not null and s.frozen_at is null and s.expiration_date >= v_today and s.expiration_date - v_today <= 3),
    'active', count(*) filter (where s.id is not null and s.frozen_at is null and s.expiration_date - v_today > 3)
  ) into v
  from public.members m left join public.subscriptions s on s.member_id = m.id
  where m.archived_at is null;

  v := v || jsonb_build_object(
    'checkins_today', (select count(*) from public.entry_logs where result = 'granted' and (scanned_at at time zone 'Africa/Cairo')::date = v_today),
    'denied_today', (select count(*) from public.entry_logs where result = 'denied' and (scanned_at at time zone 'Africa/Cairo')::date = v_today)
  );
  if v_admin then
    v := v || jsonb_build_object(
      'revenue_today', (select coalesce(sum(amount), 0) from public.payments where voided_at is null and (created_at at time zone 'Africa/Cairo')::date = v_today),
      'revenue_month', (select coalesce(sum(amount), 0) from public.payments where voided_at is null and date_trunc('month', created_at at time zone 'Africa/Cairo')::date = date_trunc('month', v_today)::date)
    );
  end if;
  return v;
end $$;

create or replace function public.report_summary(_from date, _to date)
returns jsonb language plpgsql stable security definer set search_path = public
as $$
declare
  v jsonb;
begin
  if not public.is_admin(auth.uid()) then raise exception 'Not authorized' using errcode = '42501'; end if;
  if _from is null or _to is null or _from > _to then raise exception 'Choose a valid date range'; end if;
  if _to - _from > 366 then raise exception 'The date range cannot be longer than one year'; end if;

  with pay as (
    select p.*, (p.created_at at time zone 'Africa/Cairo')::date as d
    from public.payments p
    where (p.created_at at time zone 'Africa/Cairo')::date between _from and _to
  ),
  ent as (
    select e.*, (e.scanned_at at time zone 'Africa/Cairo')::date as d
    from public.entry_logs e
    where (e.scanned_at at time zone 'Africa/Cairo')::date between _from and _to
  ),
  days as (
    select g::date as d from generate_series(_from::timestamp, _to::timestamp, interval '1 day') g
  )
  select jsonb_build_object(
    'revenue', (select coalesce(sum(amount), 0) from pay where voided_at is null),
    'payments', (select count(*) from pay where voided_at is null),
    'voided_count', (select count(*) from pay where voided_at is not null),
    'voided_amount', (select coalesce(sum(amount), 0) from pay where voided_at is not null),
    'visits', (select count(*) from ent where result = 'granted'),
    'denied', (select count(*) from ent where result = 'denied'),
    'unique_visitors', (select count(distinct member_id) from ent where result = 'granted'),
    'by_day', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'day', days.d,
        'revenue', (select coalesce(sum(amount), 0) from pay where voided_at is null and pay.d = days.d),
        'payments', (select count(*) from pay where voided_at is null and pay.d = days.d),
        'visits', (select count(*) from ent where result = 'granted' and ent.d = days.d),
        'denied', (select count(*) from ent where result = 'denied' and ent.d = days.d)
      ) order by days.d), '[]'::jsonb) from days
    ),
    'by_plan', (
      select coalesce(jsonb_agg(x order by x->>'label'), '[]'::jsonb) from (
        select jsonb_build_object('label', pl.name, 'revenue', sum(pay.amount), 'payments', count(*)) as x
        from pay join public.membership_plans pl on pl.id = pay.plan_id
        where pay.voided_at is null group by pl.name
      ) t
    ),
    'by_method', (
      select coalesce(jsonb_agg(x order by x->>'label'), '[]'::jsonb) from (
        select jsonb_build_object('label', pay.method::text, 'revenue', sum(pay.amount), 'payments', count(*)) as x
        from pay where pay.voided_at is null group by pay.method
      ) t
    ),
    'by_staff', (
      select coalesce(jsonb_agg(x order by x->>'label'), '[]'::jsonb) from (
        select jsonb_build_object('label', pr.full_name, 'revenue', sum(pay.amount), 'payments', count(*)) as x
        from pay join public.profiles pr on pr.id = pay.staff_id
        where pay.voided_at is null group by pr.full_name
      ) t
    )
  ) into v;
  return v;
end $$;

-- ---------- function privileges ----------
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
revoke execute on function public.is_staff(uuid) from public, anon;
revoke execute on function public.is_admin(uuid) from public, anon;
revoke execute on function public.check_in(text) from public, anon;
revoke execute on function public.record_payment(uuid, uuid, numeric, public.payment_method, text) from public, anon;
revoke execute on function public.freeze_member(uuid) from public, anon;
revoke execute on function public.unfreeze_member(uuid) from public, anon;
revoke execute on function public.void_payment(uuid, text) from public, anon;
revoke execute on function public.set_member_archived(uuid, boolean) from public, anon;
revoke execute on function public.dashboard_stats() from public, anon;
revoke execute on function public.report_summary(date, date) from public, anon;
revoke execute on function public.audit_row_change() from public, anon, authenticated;
revoke execute on function public.audit_logs_immutable() from public, anon, authenticated;

grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;
grant execute on function public.is_staff(uuid) to authenticated, service_role;
grant execute on function public.is_admin(uuid) to authenticated, service_role;
grant execute on function public.check_in(text) to authenticated;
grant execute on function public.record_payment(uuid, uuid, numeric, public.payment_method, text) to authenticated;
grant execute on function public.freeze_member(uuid) to authenticated;
grant execute on function public.unfreeze_member(uuid) to authenticated;
grant execute on function public.void_payment(uuid, text) to authenticated;
grant execute on function public.set_member_archived(uuid, boolean) to authenticated;
grant execute on function public.dashboard_stats() to authenticated;
grant execute on function public.report_summary(date, date) to authenticated;
grant execute on function public.admin_exists() to anon, authenticated, service_role;
grant execute on function public.gym_today() to anon, authenticated, service_role;
