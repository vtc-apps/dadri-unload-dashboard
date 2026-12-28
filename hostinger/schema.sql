-- VTC Dadri – database schema for the Hostinger VPS (PostgreSQL + PostgREST)
-- Run once on a fresh database by init.sh, which passes these psql variables:
--   :auth_pw      password for the PostgREST login role
--   :jwt_secret   secret used to sign login tokens (same as PGRST_JWT_SECRET)
--   :admin_hash   bcrypt hash of the admin password
-- No secrets are stored in this file.

create extension if not exists pgcrypto;

-- ---------- API roles (same names as Supabase, so the app code is unchanged) ----------
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create role authenticator noinherit login password :'auth_pw';
grant anon, authenticated, service_role to authenticator;

alter database dadri set app.jwt_secret = :'jwt_secret';

-- ---------- auth: users, token signing, auth.jwt() ----------
create schema auth;
grant usage on schema auth to anon, authenticated, service_role;

create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  encrypted_password text not null,
  created_at timestamptz not null default now(),
  last_sign_in_at timestamptz
);

-- Claims of the current request (PostgREST puts the verified token here)
create function auth.jwt() returns jsonb
language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;

create function auth.b64url(data bytea) returns text
language sql immutable as $$
  select translate(rtrim(replace(encode(data, 'base64'), E'\n', ''), '='), '+/', '-_')
$$;

create function auth.sign(payload jsonb) returns text
language sql stable set search_path = public, pg_catalog as $$
  with p as (
    select auth.b64url(convert_to('{"alg":"HS256","typ":"JWT"}', 'utf8')) || '.' ||
           auth.b64url(convert_to(payload::text, 'utf8')) as body
  )
  select body || '.' || auth.b64url(hmac(body, current_setting('app.jwt_secret'), 'sha256')) from p
$$;

-- ---------- admins ----------
create table public.admin_users (
  email text primary key,
  created_at timestamptz not null default now()
);
alter table public.admin_users enable row level security;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.admin_users
    where lower(email) = lower((select auth.jwt() ->> 'email'))
  );
$$;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

create policy "admins read admin list" on public.admin_users
  for select to authenticated using ((select public.is_admin()));

-- Login: returns a signed token valid for 7 days
create function public.login(email text, password text) returns json
language plpgsql security definer set search_path = '' as $$
declare u auth.users; exp bigint;
begin
  select * into u from auth.users where lower(auth.users.email) = lower(login.email);
  if u.id is null or u.encrypted_password <> public.crypt(login.password, u.encrypted_password) then
    raise exception 'Invalid login credentials' using errcode = '28P01';
  end if;
  exp := extract(epoch from now() + interval '7 days')::bigint;
  update auth.users set last_sign_in_at = now() where id = u.id;
  return json_build_object(
    'access_token', auth.sign(jsonb_build_object('role', 'authenticated', 'aud', 'authenticated',
                                                 'sub', u.id, 'email', u.email, 'exp', exp)),
    'expires_at', exp,
    'user', json_build_object('id', u.id, 'email', u.email));
end;
$$;
revoke execute on function public.login(text, text) from public;
grant execute on function public.login(text, text) to anon, authenticated;

-- ---------- truck operations ----------
create table public.truck_operations (
  id uuid primary key default gen_random_uuid(),
  op_date date not null default ((now() at time zone 'Asia/Kolkata')::date),
  operation_type text not null default 'unloading' check (operation_type in ('unloading','loading')),
  truck_no text not null,
  depot text not null,
  cases integer not null default 0 check (cases >= 0),
  start_time timestamptz,
  end_time timestamptz,
  manpower integer check (manpower is null or manpower >= 0),
  status text not null default 'pending' check (status in ('pending','running','completed')),
  remarks text,
  created_by text default (auth.jwt() ->> 'email'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  contractor_name text,
  dock_no smallint check (dock_no between 1 and 10)
);
create index truck_operations_op_date_idx on public.truck_operations (op_date);
-- A dock can hold only one truck until that truck is completed
create unique index truck_operations_dock_in_use_uidx
  on public.truck_operations (dock_no) where dock_no is not null and status <> 'completed';

create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end;
$$;
create trigger truck_operations_updated_at before update on public.truck_operations
  for each row execute function public.set_updated_at();

alter table public.truck_operations enable row level security;
create policy "public read" on public.truck_operations
  for select to anon, authenticated using (true);
create policy "admins insert" on public.truck_operations
  for insert to authenticated with check ((select public.is_admin()));
create policy "admins update" on public.truck_operations
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
-- No delete policy: records cannot be deleted from the app.

-- ---------- grants ----------
grant usage on schema public to anon, authenticated, service_role;
grant select on public.truck_operations to anon, authenticated;
grant insert, update on public.truck_operations to authenticated;
grant select on public.admin_users to authenticated;
grant all on public.truck_operations, public.admin_users to service_role;

-- ---------- first admin ----------
insert into auth.users (email, encrypted_password) values ('admin@vtcdadri.in', :'admin_hash');
insert into public.admin_users (email) values ('admin@vtcdadri.in');

-- ---------- one-time copy from Supabase (used only during the move) ----------
-- Inserts new rows and updates rows that changed at the source. Never deletes.
create schema sync;
create function sync.merge_rows(src json) returns int
language plpgsql as $$
declare r public.truck_operations; n int := 0;
begin
  for r in select * from json_populate_recordset(null::public.truck_operations, src) loop
    begin
      insert into public.truck_operations values (r.*)
      on conflict (id) do update set
        op_date = excluded.op_date, operation_type = excluded.operation_type, truck_no = excluded.truck_no,
        depot = excluded.depot, cases = excluded.cases, start_time = excluded.start_time, end_time = excluded.end_time,
        manpower = excluded.manpower, status = excluded.status, remarks = excluded.remarks,
        contractor_name = excluded.contractor_name, dock_no = excluded.dock_no
      where public.truck_operations.updated_at < excluded.updated_at;
      n := n + 1;
    exception when others then
      raise warning 'skipped % (%): %', r.truck_no, r.id, sqlerrm;
    end;
  end loop;
  return n;
end;
$$;
