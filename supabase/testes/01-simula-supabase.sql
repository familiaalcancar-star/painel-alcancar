-- Funções de papel padrão do Supabase (anon / authenticated):
create extension if not exists pgcrypto; -- no Supabase já vem ligada (gen_random_bytes do temporizador)
do $$ begin if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; create role authenticated nologin; end if; end $$;
create schema auth; create table auth.users(id uuid primary key, email text, raw_app_meta_data jsonb not null default '{"providers":["email"]}', last_sign_in_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
grant usage on schema auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
create schema storage; create table storage.buckets(id text primary key, name text, public boolean);
create table storage.objects(id serial primary key, bucket_id text, name text, owner_id text);
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'),1)-1] $$; -- igual à do Supabase
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated; grant all on storage.objects to anon, authenticated; grant usage on all sequences in schema storage to authenticated;
create publication supabase_realtime;
-- pg_net de mentira: só anota as chamadas.
create schema net; create table net.chamadas(url text, body jsonb);
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000) returns bigint
language sql as $$ insert into net.chamadas values (url, body); select 1::bigint $$;
