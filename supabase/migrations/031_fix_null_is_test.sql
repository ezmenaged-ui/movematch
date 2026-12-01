-- Fix (1 Dec 2026): every real lead from a live funnel failed to save.
-- In mark_test_lead (migration 023) the last test was `new.entry = 'qa'`. For a live funnel entry is null, so that
-- comparison is null, and `false or … or null` is null: is_test became null and the insert broke the not-null rule
-- (error 23502). Test leads (QA name, owner's phone, /qa) and homepage leads (entry = 'home') were unaffected,
-- which is why QA runs never showed it. Each part is now coalesced, so the result is always true or false.
create or replace function movematch.mark_test_lead() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.is_test := coalesce(new.is_test, false)
    or coalesce(new.name, '') ~* '^\s*QA\M'
    or lower(trim(coalesce(new.utm_source, ''))) = 'qa'
    or regexp_replace(coalesce(new.phone, ''), '\D', '', 'g') in ('0546677361', '972546677361')
    or coalesce(new.entry, '') = 'qa';
  return new;
end $$;
