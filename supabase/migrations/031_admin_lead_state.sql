-- Admin lead tabs (4 Dec 2026): every lead is open, not relevant or closed, and can be erased from the admin.
-- admin_state: null = open, 'irrelevant', 'closed'. It replaces the old "handled" mark (kept in sync for old code).
-- Erase is a soft delete: deleted_at hides the lead from every admin list; the row stays, so links and analytics keep working.
alter table movematch.leads add column if not exists admin_state text check (admin_state in ('irrelevant', 'closed'));
alter table movematch.leads add column if not exists deleted_at timestamptz;
update movematch.leads set admin_state = 'closed' where handled and admin_state is null;

create or replace function public.mm_admin_list(p_secret text, p_limit integer default 500)
returns setof jsonb language plpgsql security definer set search_path to '' as $$
begin
  if not exists (select 1 from movematch.settings where key='admin_secret' and value=p_secret) then
    raise exception 'forbidden';
  end if;
  return query select to_jsonb(l) - 'edit_token' from movematch.leads l where l.deleted_at is null order by created_at desc limit p_limit;
end $$;

create or replace function public.mm_admin_set_state(p_secret text, p_id uuid, p_state text)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if not exists (select 1 from movematch.settings where key='admin_secret' and value=p_secret) then
    raise exception 'forbidden';
  end if;
  update movematch.leads set admin_state = nullif(p_state, 'open'), handled = (nullif(p_state, 'open') is not null), updated_at = now() where id = p_id;
end $$;

create or replace function public.mm_admin_erase(p_secret text, p_id uuid)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if not exists (select 1 from movematch.settings where key='admin_secret' and value=p_secret) then
    raise exception 'forbidden';
  end if;
  update movematch.leads set deleted_at = now(), updated_at = now() where id = p_id;
end $$;

-- Same access as the other admin RPCs: the server calls them with the anon key; the admin secret is the guard.
revoke all on function public.mm_admin_set_state(text, uuid, text) from public;
revoke all on function public.mm_admin_erase(text, uuid) from public;
grant execute on function public.mm_admin_set_state(text, uuid, text) to anon, service_role;
grant execute on function public.mm_admin_erase(text, uuid) to anon, service_role;
