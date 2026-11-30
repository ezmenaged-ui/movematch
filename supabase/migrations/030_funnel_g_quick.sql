-- Funnel G ("quick", /g/photo): addresses on the landing page → date → video → name and phone last.
-- The lead is created on the last step with every detail, so it is stored with its own variant.
alter table movematch.leads drop constraint if exists leads_variant_check;
alter table movematch.leads add constraint leads_variant_check
  check (variant in ('a', 'wizard', 'form', 'items', 'choice', 'chat', 'quick'));
