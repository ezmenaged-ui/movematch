-- Funnel H (concierge): no 12-hour tender countdown. The operator collects the prices by phone and logs them in /admin over
-- however long it takes; with a countdown, mm_submit_bid refused prices after 12 hours and the client saw a clock running out.
-- Sending an H lead to movers from /admin still starts the usual 12 hours (mm_admin_send_to_movers sets closes_at).
create or replace function movematch.lead_set_closes_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'complete' and new.closes_at is null and new.variant is distinct from 'concierge'
     and (tg_op = 'INSERT' or old.status is distinct from 'complete') then
    new.closes_at := now() + interval '12 hours';
  end if;
  return new;
end $$;

update movematch.leads set closes_at = null where variant = 'concierge' and admin_sent_at is null;
