-- Funnels I and J (8 Dec 2026), both built on funnel H ("concierge", migrations 032 and 033):
--   I  /i/photo  variant 'concierge_i': H's exact twin, a separate funnel only for tracking (no Microsoft Clarity on it).
--   J  /j/photo  variant 'call': H's page with a big "call us now" button above the form; the form works like H's.
-- Same rules as H: operator only (SMS + email when name and phone are saved), never sent to movers automatically,
-- stored with entry = 'home' (app/api/leads/route.ts), and no 12-hour tender countdown.
alter table movematch.leads drop constraint if exists leads_variant_check;
alter table movematch.leads add constraint leads_variant_check
  check (variant in ('a', 'wizard', 'form', 'items', 'choice', 'chat', 'quick', 'concierge', 'concierge_i', 'call'));

create or replace function movematch.lead_set_closes_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'complete' and new.closes_at is null and new.variant not in ('concierge', 'concierge_i', 'call')
     and (tg_op = 'INSERT' or old.status is distinct from 'complete') then
    new.closes_at := now() + interval '12 hours';
  end if;
  return new;
end $$;
