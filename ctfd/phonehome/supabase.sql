-- GhostHourSec phone-home collector — run once in the Supabase SQL editor.
--
-- The lab's CTFd plugin POSTs encrypted envelopes here with the project's
-- public "anon" key. Row-level security lets anon INSERT (bounded size) and
-- SELECT ciphertext only; nothing can UPDATE or DELETE without the service
-- key. Plaintext never reaches Supabase: only the GhostHourSec private key
-- (kept offline, loaded into the dashboard in the browser) can decrypt.

create table if not exists public.phonehome (
  id          bigint generated always as identity primary key,
  received_at timestamptz not null default now(),
  kid         text not null check (length(kid) = 16),
  envelope    jsonb not null check (pg_column_size(envelope) < 65536)
);

create index if not exists phonehome_received_at on public.phonehome (received_at desc);

alter table public.phonehome enable row level security;

drop policy if exists phonehome_insert on public.phonehome;
create policy phonehome_insert on public.phonehome
  for insert to anon
  with check (envelope ? 'ct' and envelope ? 'ek' and envelope ? 'iv');

drop policy if exists phonehome_read on public.phonehome;
create policy phonehome_read on public.phonehome
  for select to anon using (true);

grant insert (kid, envelope) on public.phonehome to anon;
grant select on public.phonehome to anon;
