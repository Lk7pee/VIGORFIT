begin;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to supabase_auth_admin;

create table private.vigor_signup_policy (
  id boolean primary key default true check (id),
  owner_email text not null check (owner_email = lower(btrim(owner_email)))
);

alter table private.vigor_signup_policy enable row level security;
revoke all on private.vigor_signup_policy from public, anon, authenticated, supabase_auth_admin;

insert into private.vigor_signup_policy(id, owner_email)
values (true, 'gualbertofilipe13@gmail.com')
on conflict (id) do update set owner_email = excluded.owner_email;

create or replace function public.vigor_before_user_created(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  candidate_email text := lower(nullif(btrim(event #>> '{user,email}'), ''));
  owner_email text;
  user_count bigint;
  owner_exists boolean;
begin
  perform pg_catalog.pg_advisory_xact_lock(4182736100812026);

  select policy.owner_email into owner_email
  from private.vigor_signup_policy as policy where policy.id;

  if candidate_email is null or owner_email is null then
    return jsonb_build_object('error', jsonb_build_object(
      'http_code', 403, 'message', 'O cadastro do Vigor Fit não está configurado.'
    ));
  end if;

  select count(*) into user_count from auth.users;
  select exists (
    select 1 from auth.users as existing
    where lower(existing.email) = owner_email
  ) into owner_exists;

  if user_count >= 2 then
    return jsonb_build_object('error', jsonb_build_object(
      'http_code', 403, 'message', 'O Vigor Fit já possui duas contas.'
    ));
  end if;

  if candidate_email = owner_email or owner_exists then
    return '{}'::jsonb;
  end if;

  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403, 'message', 'A conta proprietária precisa ser criada primeiro.'
  ));
end;
$$;

revoke all on function public.vigor_before_user_created(jsonb) from public, anon, authenticated;
grant execute on function public.vigor_before_user_created(jsonb) to supabase_auth_admin;

commit;
