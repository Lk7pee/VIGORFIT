begin;

create table public.vigor_snapshots (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  revision bigint not null check (revision between 1 and 9007199254740991),
  payload jsonb not null check (
    jsonb_typeof(payload) = 'object'
    and payload ? 'data'
    and coalesce(jsonb_typeof(payload -> 'photos') = 'object', false)
    and pg_column_size(payload) <= 16777216
    and (
      payload->'data' = 'null'::jsonb
      or (
        coalesce(payload #>> '{data,version}' = '1', false)
        and coalesce(payload #>> '{data,profile,consent}' = 'true', false)
        and coalesce(payload #>> '{data,profile,demo}', 'false') = 'false'
      )
    )
  ),
  updated_at timestamptz not null default now()
);

alter table public.vigor_snapshots enable row level security;
revoke all on public.vigor_snapshots from public, anon, authenticated;
grant select, insert, update, delete on public.vigor_snapshots to authenticated;

create policy "vigor snapshot select own" on public.vigor_snapshots for select to authenticated
using ((select auth.uid()) = user_id);
create policy "vigor snapshot insert own" on public.vigor_snapshots for insert to authenticated
with check ((select auth.uid()) = user_id);
create policy "vigor snapshot update own" on public.vigor_snapshots for update to authenticated
using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "vigor snapshot delete own" on public.vigor_snapshots for delete to authenticated
using ((select auth.uid()) = user_id);

-- A null snapshot is recorded as a new revision so an offline device cannot resurrect it silently.
create function public.vigor_write_snapshot(expected_actor uuid, expected_revision bigint, next_payload jsonb)
returns bigint language plpgsql security invoker
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  saved_revision bigint;
begin
  if actor is null or actor is distinct from expected_actor then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if expected_revision = 0 then
    insert into public.vigor_snapshots(user_id, revision, payload)
    values (actor, 1, next_payload)
    on conflict (user_id) do nothing
    returning revision into saved_revision;
  else
    update public.vigor_snapshots
    set revision = revision + 1, payload = next_payload, updated_at = now()
    where user_id = actor and revision = expected_revision
    returning revision into saved_revision;
  end if;
  return saved_revision;
end
$$;

revoke all on function public.vigor_write_snapshot(uuid, bigint, jsonb) from public, anon, authenticated;
grant execute on function public.vigor_write_snapshot(uuid, bigint, jsonb) to authenticated;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('vigor-photos', 'vigor-photos', false, 2097152, array['image/jpeg', 'image/png', 'image/webp']);

create policy "vigor photos read own" on storage.objects for select to authenticated
using (bucket_id = 'vigor-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "vigor photos add own" on storage.objects for insert to authenticated
with check (bucket_id = 'vigor-photos'
  and cardinality(storage.foldername(name)) = 1
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and storage.filename(name) ~ '^[0-9a-f-]{36}[.]image$');
create policy "vigor photos remove own" on storage.objects for delete to authenticated
using (bucket_id = 'vigor-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

commit;
