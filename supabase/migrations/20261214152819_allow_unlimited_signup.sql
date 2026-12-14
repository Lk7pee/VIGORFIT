create or replace function public.vigor_before_user_created(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
begin
  return '{}'::jsonb;
end;
$function$;

revoke all on function public.vigor_before_user_created(jsonb) from public, anon, authenticated;
grant execute on function public.vigor_before_user_created(jsonb) to supabase_auth_admin;
