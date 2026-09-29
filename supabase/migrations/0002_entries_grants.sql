-- New Supabase projects don't expose tables to the API roles by default.
-- Signed-in users get read/insert/update (RLS still limits them to their own rows).
-- Anonymous visitors get nothing. There's no delete grant: deletes are tombstones.
grant select, insert, update on table public.entries to authenticated;
