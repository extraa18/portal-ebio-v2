-- =============================================================================
-- Portal E-BIO v2 — Row Level Security (RLS), Triggers & Storage Policies
-- =============================================================================
-- STATUS: APPROVED AT REVIEW GATE (Tahap 1A) — Applied via `npm run db:rls` after `npm run db:migrate`.
--
-- Security design principles (following Supabase & PostgreSQL best practices):
-- 1. Every table in `public` has RLS enabled (`ENABLE ROW LEVEL SECURITY`).
-- 2. Never rely on `user_metadata` for authorization; verify authenticated user
--    identity by joining `auth.users` against `public.admins (active = true)`.
-- 3. Never use deprecated `auth.role()`; target Postgres roles explicitly via
--    `TO anon` / `TO authenticated`.
-- 4. Wrap auth/helper function calls in `(select ...)` for per-statement caching
--    (initPlan optimization).
-- 5. Keep helper functions in an unexposed `private` schema with `SET search_path = ''`.
-- 6. Every `UPDATE` policy specifies both `USING` and `WITH CHECK` and is paired
--    with a matching `SELECT` policy.
-- 7. Tables containing PII (`tickets`, `loans`, `settings`, `links`, `link_clicks`)
--    deny direct `anon` access via PostgREST. Public pages read only safe column
--    projections through server-side Next.js handlers/RSC.
-- =============================================================================

-- 1. Unexposed private schema for security helpers & triggers
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- Helper: returns true if the signed-in Supabase Auth user is an active whitelisted admin/operator
create or replace function private.is_admin()
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users u
    join public.admins a on lower(a.email) = lower(u.email)
    where u.id = (select auth.uid())
      and a.active = true
  );
$$;

-- Helper: returns true if the signed-in user has the elevated `admin` role (settings & whitelist)
create or replace function private.is_super_admin()
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users u
    join public.admins a on lower(a.email) = lower(u.email)
    where u.id = (select auth.uid())
      and a.active = true
      and a.role = 'admin'
  );
$$;

revoke all on function private.is_admin() from public, anon;
revoke all on function private.is_super_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;
grant execute on function private.is_super_admin() to authenticated;

-- Helper: automatically refresh `updated_at` on row updates
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Helper: prevent mutating `tickets.public_token` except inside the dedicated super-admin rotation transaction (F-15)
create or replace function private.guard_ticket_public_token_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.public_token is distinct from old.public_token then
    if coalesce(current_setting('ebio.allow_public_token_rotate', true), '') <> 'on' then
      raise exception 'public_token tidak dapat diubah secara langsung; gunakan fungsi rotasi admin.'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

-- =============================================================================
-- 2. Enable RLS on all public tables (defense in depth)
-- =============================================================================

alter table public.admins enable row level security;
alter table public.settings enable row level security;
alter table public.ticket_counters enable row level security;
alter table public.tickets enable row level security;
alter table public.ticket_events enable row level security;
alter table public.telegram_notifications enable row level security;
alter table public.links enable row level security;
alter table public.link_clicks enable row level security;
alter table public.link_daily_stats enable row level security;
alter table public.inventory_items enable row level security;
alter table public.loans enable row level security;
alter table public.loan_items enable row level security;
alter table public.rate_limits enable row level security;

-- Explicit least-privilege table grants (Supabase Data API separates SQL GRANTs from RLS)
revoke all on all tables in schema public from anon;
revoke all on all tables in schema public from authenticated;

-- Public catalog read (filtered by RLS `active = true`)
grant select on public.inventory_items to anon;

-- Authenticated admin grants (every row still enforced by RLS `private.is_admin()` / `is_super_admin()`)
grant select, insert, update, delete on public.admins to authenticated;
grant select, insert, update, delete on public.settings to authenticated;
grant select, update, delete on public.tickets to authenticated;
grant select, insert on public.ticket_events to authenticated;
grant select on public.telegram_notifications to authenticated;
grant select, insert, update, delete on public.links to authenticated;
grant select on public.link_clicks to authenticated;
grant select on public.link_daily_stats to authenticated;
grant select, insert, update, delete on public.inventory_items to authenticated;
grant select, update, delete on public.loans to authenticated;
grant select on public.loan_items to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- =============================================================================
-- 3. Table Policies
-- =============================================================================

-- 3.1 admins (anon: DENY; operator: SELECT; super admin: full CRUD)
drop policy if exists "admins_select_authenticated" on public.admins;
create policy "admins_select_authenticated"
  on public.admins for select
  to authenticated
  using ((select private.is_admin()));

drop policy if exists "admins_insert_super_admin" on public.admins;
create policy "admins_insert_super_admin"
  on public.admins for insert
  to authenticated
  with check ((select private.is_super_admin()));

drop policy if exists "admins_update_super_admin" on public.admins;
create policy "admins_update_super_admin"
  on public.admins for update
  to authenticated
  using ((select private.is_super_admin()))
  with check ((select private.is_super_admin()));

drop policy if exists "admins_delete_super_admin" on public.admins;
create policy "admins_delete_super_admin"
  on public.admins for delete
  to authenticated
  using ((select private.is_super_admin()));

-- 3.2 settings (anon: DENY — public keys served via Next.js server; operator: SELECT; super admin: write)
drop policy if exists "settings_select_admin" on public.settings;
create policy "settings_select_admin"
  on public.settings for select
  to authenticated
  using ((select private.is_admin()));

drop policy if exists "settings_insert_super_admin" on public.settings;
create policy "settings_insert_super_admin"
  on public.settings for insert
  to authenticated
  with check ((select private.is_super_admin()));

drop policy if exists "settings_update_super_admin" on public.settings;
create policy "settings_update_super_admin"
  on public.settings for update
  to authenticated
  using ((select private.is_super_admin()))
  with check ((select private.is_super_admin()));

drop policy if exists "settings_delete_super_admin" on public.settings;
create policy "settings_delete_super_admin"
  on public.settings for delete
  to authenticated
  using ((select private.is_super_admin()));

-- 3.3 ticket_counters (server/Drizzle transactional access only — DENY anon & authenticated)
-- Intentionally no permissive policies for anon/authenticated.

-- 3.4 tickets (anon: DENY — /lacak/[code] reads sanitized projection server-side; admin: SELECT/UPDATE; super admin: DELETE)
drop policy if exists "tickets_select_admin" on public.tickets;
create policy "tickets_select_admin"
  on public.tickets for select
  to authenticated
  using ((select private.is_admin()));

drop policy if exists "tickets_update_admin" on public.tickets;
create policy "tickets_update_admin"
  on public.tickets for update
  to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

drop policy if exists "tickets_delete_super_admin" on public.tickets;
create policy "tickets_delete_super_admin"
  on public.tickets for delete
  to authenticated
  using ((select private.is_super_admin()));

-- 3.5 ticket_events (anon: DENY — public timeline reads is_public=true server-side; admin: SELECT/INSERT)
drop policy if exists "ticket_events_select_admin" on public.ticket_events;
create policy "ticket_events_select_admin"
  on public.ticket_events for select
  to authenticated
  using ((select private.is_admin()));

drop policy if exists "ticket_events_insert_admin" on public.ticket_events;
create policy "ticket_events_insert_admin"
  on public.ticket_events for insert
  to authenticated
  with check ((select private.is_admin()));

-- 3.6 telegram_notifications (anon: DENY; admin: SELECT for monitoring; mutations server-only)
drop policy if exists "telegram_notifications_select_admin" on public.telegram_notifications;
create policy "telegram_notifications_select_admin"
  on public.telegram_notifications for select
  to authenticated
  using ((select private.is_admin()));

-- 3.7 links (anon: DENY — redirects & public creation handled server-side to protect creator_ip_hash; admin: full CRUD)
drop policy if exists "links_select_admin" on public.links;
create policy "links_select_admin"
  on public.links for select
  to authenticated
  using ((select private.is_admin()));

drop policy if exists "links_insert_admin" on public.links;
create policy "links_insert_admin"
  on public.links for insert
  to authenticated
  with check ((select private.is_admin()));

drop policy if exists "links_update_admin" on public.links;
create policy "links_update_admin"
  on public.links for update
  to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

drop policy if exists "links_delete_admin" on public.links;
create policy "links_delete_admin"
  on public.links for delete
  to authenticated
  using ((select private.is_admin()));

-- 3.8 link_clicks & link_daily_stats (anon: DENY; admin: SELECT)
drop policy if exists "link_clicks_select_admin" on public.link_clicks;
create policy "link_clicks_select_admin"
  on public.link_clicks for select
  to authenticated
  using ((select private.is_admin()));

drop policy if exists "link_daily_stats_select_admin" on public.link_daily_stats;
create policy "link_daily_stats_select_admin"
  on public.link_daily_stats for select
  to authenticated
  using ((select private.is_admin()));

-- 3.9 inventory_items (public catalog read for active items; admin: full CRUD)
drop policy if exists "inventory_items_select_public_active" on public.inventory_items;
create policy "inventory_items_select_public_active"
  on public.inventory_items for select
  to anon, authenticated
  using (active = true);

drop policy if exists "inventory_items_select_admin_all" on public.inventory_items;
create policy "inventory_items_select_admin_all"
  on public.inventory_items for select
  to authenticated
  using ((select private.is_admin()));

drop policy if exists "inventory_items_insert_admin" on public.inventory_items;
create policy "inventory_items_insert_admin"
  on public.inventory_items for insert
  to authenticated
  with check ((select private.is_admin()));

drop policy if exists "inventory_items_update_admin" on public.inventory_items;
create policy "inventory_items_update_admin"
  on public.inventory_items for update
  to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

drop policy if exists "inventory_items_delete_admin" on public.inventory_items;
create policy "inventory_items_delete_admin"
  on public.inventory_items for delete
  to authenticated
  using ((select private.is_admin()));

-- 3.10 loans & loan_items (anon: DENY — public availability & sanitized history read server-side; admin: SELECT/UPDATE)
drop policy if exists "loans_select_admin" on public.loans;
create policy "loans_select_admin"
  on public.loans for select
  to authenticated
  using ((select private.is_admin()));

drop policy if exists "loans_update_admin" on public.loans;
create policy "loans_update_admin"
  on public.loans for update
  to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

drop policy if exists "loans_delete_super_admin" on public.loans;
create policy "loans_delete_super_admin"
  on public.loans for delete
  to authenticated
  using ((select private.is_super_admin()));

drop policy if exists "loan_items_select_admin" on public.loan_items;
create policy "loan_items_select_admin"
  on public.loan_items for select
  to authenticated
  using ((select private.is_admin()));

-- 3.11 rate_limits (server-only — DENY anon & authenticated)
-- Intentionally no permissive policies for anon/authenticated.

-- =============================================================================
-- 4. Automatic `updated_at` Triggers
-- =============================================================================

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'admins',
    'settings',
    'ticket_counters',
    'tickets',
    'telegram_notifications',
    'links',
    'inventory_items',
    'loans'
  ] loop
    execute format('drop trigger if exists set_updated_at on public.%I;', tbl);
    execute format(
      'create trigger set_updated_at before update on public.%I
       for each row execute function private.set_updated_at();',
      tbl
    );
  end loop;
end $$;

drop trigger if exists guard_ticket_public_token_change on public.tickets;
create trigger guard_ticket_public_token_change
  before update on public.tickets
  for each row
  execute function private.guard_ticket_public_token_change();

-- =============================================================================
-- 5. Supabase Storage Buckets & Policies
-- =============================================================================

-- Bucket 1: `inventory-catalog` (public = true — equipment catalog thumbnails)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'inventory-catalog',
  'inventory-catalog',
  true,
  2097152, -- 2 MB max
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- Bucket 2: `inventory-proofs` (public = false — STRICTLY PRIVATE return proofs)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'inventory-proofs',
  'inventory-proofs',
  false,
  3145728, -- 3 MB server-side cap (browser compresses before upload)
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- Policies for `inventory-catalog` (public read; admin INSERT/SELECT/UPDATE/DELETE for upsert)
drop policy if exists "inventory_catalog_public_read" on storage.objects;
create policy "inventory_catalog_public_read"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'inventory-catalog');

drop policy if exists "inventory_catalog_admin_insert" on storage.objects;
create policy "inventory_catalog_admin_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'inventory-catalog'
    and (select private.is_admin())
  );

drop policy if exists "inventory_catalog_admin_update" on storage.objects;
create policy "inventory_catalog_admin_update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'inventory-catalog'
    and (select private.is_admin())
  )
  with check (
    bucket_id = 'inventory-catalog'
    and (select private.is_admin())
  );

drop policy if exists "inventory_catalog_admin_delete" on storage.objects;
create policy "inventory_catalog_admin_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'inventory-catalog'
    and (select private.is_admin())
  );

-- Policies for `inventory-proofs` (STRICTLY PRIVATE: no anon access at all;
-- uploads & retention deletes run via validated server routes with service_role;
-- admins may also read via signed URLs generated server-side)
drop policy if exists "inventory_proofs_admin_select" on storage.objects;
create policy "inventory_proofs_admin_select"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'inventory-proofs'
    and (select private.is_admin())
  );

drop policy if exists "inventory_proofs_admin_delete" on storage.objects;
create policy "inventory_proofs_admin_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'inventory-proofs'
    and (select private.is_admin())
  );
