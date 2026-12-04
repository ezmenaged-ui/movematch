-- Funnel H ("concierge", /h/photo, 4 Dec 2026): G's quick steps (from → to → rooms → name and phone), worded as
-- "we are not a moving company: one person from MoveMatch calls you and gets the prices from all our movers for you".
-- Its leads go to the operator only (SMS + email the moment name and phone are saved), never to movers.
-- They are stored with entry = 'home' (app/api/leads/route.ts), so real movers don't see them in their panel (migration 023);
-- the operator can still send one to movers by hand from /admin.
alter table movematch.leads drop constraint if exists leads_variant_check;
alter table movematch.leads add constraint leads_variant_check
  check (variant in ('a', 'wizard', 'form', 'items', 'choice', 'chat', 'quick', 'concierge'));
