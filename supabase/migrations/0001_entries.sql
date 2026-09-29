-- Encrypted journal entries. The server only ever stores ciphertext; the
-- plaintext and the keys never leave users' devices.

create table public.entries (
  id                uuid primary key,              -- generated on the client, so entries can be created offline
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  ciphertext        text not null,                 -- "v1.<base64(nonce || xchacha20poly1305 ciphertext)>"
  deleted           boolean not null default false,  -- tombstone so deletes sync to other devices
  created_at        timestamptz not null,          -- client time the entry was created
  updated_at        timestamptz not null,          -- client edit time: the last-write-wins clock
  server_updated_at timestamptz not null default clock_timestamp()  -- set by the server: the pull cursor
);

create index entries_user_sync_idx on public.entries (user_id, server_updated_at);

alter table public.entries enable row level security;

create policy "Users read their own entries"
  on public.entries for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users insert their own entries"
  on public.entries for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users update their own entries"
  on public.entries for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- No delete policy: clients delete by writing a tombstone.

-- Last write wins, enforced on the server: an update carrying an older (or equal)
-- updated_at is skipped, so a device that was offline for a while can't overwrite newer edits.
create function public.entries_before_write()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' then
    if new.updated_at <= old.updated_at then
      return null;  -- skip this row, keep the newer version
    end if;
    new.user_id := old.user_id;
    new.created_at := old.created_at;
  end if;
  new.server_updated_at := clock_timestamp();
  return new;
end;
$$;

create trigger entries_before_write
  before insert or update on public.entries
  for each row execute function public.entries_before_write();
