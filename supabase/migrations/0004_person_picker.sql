-- 首頁選人登入：未登入也能看到暱稱，但只有密碼正確才拿得到登入用的 Email

create table private.login_failures (
  user_id uuid not null references auth.users (id) on delete cascade,
  failed_at timestamptz not null default now()
);
create index on private.login_failures (user_id, failed_at);
alter table private.login_failures enable row level security;

create function public.login_people()
returns table (id uuid, display_name text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.display_name from public.profiles p order by p.created_at, p.id
$$;

-- status：ok、wrong 或 locked。15 分鐘內錯 10 次就暫停，避免被大量嘗試密碼。
create function public.login_email(p_id uuid, p_password text)
returns table (status text, email text)
language plpgsql volatile security definer set search_path = '' as $$
declare found_email text;
begin
  -- 同一個帳號一次只處理一個嘗試，同時送出大量請求也躲不過次數限制
  perform pg_advisory_xact_lock(hashtextextended('login:' || p_id::text, 0));
  delete from private.login_failures f where f.failed_at < now() - interval '15 minutes';
  if (select count(*) from private.login_failures f where f.user_id = p_id) >= 10 then
    return query select 'locked'::text, null::text;
    return;
  end if;
  select u.email::text into found_email from auth.users u
  where u.id = p_id and char_length(p_password) between 1 and 200
    and u.encrypted_password = extensions.crypt(p_password, u.encrypted_password);
  if found_email is null then
    insert into private.login_failures (user_id) select u.id from auth.users u where u.id = p_id;
    return query select 'wrong'::text, null::text;
    return;
  end if;
  delete from private.login_failures f where f.user_id = p_id;
  return query select 'ok'::text, found_email;
end $$;

revoke all on private.login_failures from public, anon, authenticated;
revoke all on function public.login_people(), public.login_email(uuid, text) from public, anon, authenticated;
grant execute on function public.login_people(), public.login_email(uuid, text) to anon, authenticated;
