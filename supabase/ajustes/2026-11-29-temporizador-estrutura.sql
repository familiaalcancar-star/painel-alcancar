-- ---------- Temporizador de palco: tabela e funções (29/11/2026; migração "temporizador", copiada do banco em 04/12/2026).
-- A permissão (extra "Time") está em 2026-11-29-temporizador.sql, que vem logo depois. ----------
create table if not exists public.temporizador (
  id text primary key default 'principal',
  st jsonb not null,
  ancora timestamptz not null default now(),   -- momento em que st.remaining foi calculado
  revision int not null default 0,
  ids text[] not null default '{}',             -- últimos comandos aplicados (evita aplicar duas vezes)
  token text not null default encode(gen_random_bytes(24), 'hex'),
  atualizado_por uuid, atualizado_em timestamptz default now()
);
alter table public.temporizador enable row level security;  -- acesso só pelas funções abaixo

insert into public.temporizador (id, st) values ('principal', '{"stages":[{"name":"Momento Conexão","minutes":15},{"name":"Início do culto","minutes":40},{"name":"Ministração","minutes":60}],"index":0,"title":"Momento Conexão","remaining":900,"running":false,"message":"","mode":"off","service":"Manhã · 09h30"}')
on conflict (id) do nothing;

create or replace function public.pode_temporizador() returns boolean
language sql stable security definer set search_path to 'public' as $$
  select is_admin() or tem_midia()
      or coalesce((select gestao from pessoas where id = auth.uid() and status = 'aprovado' and not banco), false)
$$;

create or replace function public.temporizador_restante(t temporizador) returns double precision
language sql stable as $$
  select (t.st->>'remaining')::double precision
       - case when (t.st->>'running')::boolean then extract(epoch from (clock_timestamp() - t.ancora)) else 0 end
$$;

create or replace function public.temporizador_json(t temporizador) returns jsonb
language sql stable as $$
  select t.st || jsonb_build_object('remaining', temporizador_restante(t), 'revision', t.revision,
                                    'agora', round(extract(epoch from clock_timestamp()) * 1000))
$$;

create or replace function public.temporizador_estado() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare t temporizador;
begin
  if not pode_temporizador() then raise exception 'Sem permissão para o temporizador.'; end if;
  select * into t from temporizador where id = 'principal';
  return temporizador_json(t);
end $$;

create or replace function public.temporizador_tela(p_token text) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare t temporizador;
begin
  select * into t from temporizador where id = 'principal' and token = p_token and length(coalesce(p_token,'')) >= 20;
  if t.id is null then return jsonb_build_object('ok', false); end if;
  return temporizador_json(t) - 'stages' - 'service' || jsonb_build_object('ok', true);
end $$;

create or replace function public.temporizador_link(p_trocar boolean default false) returns text
language plpgsql security definer set search_path to 'public' as $$
declare k text;
begin
  if not pode_temporizador() then raise exception 'Sem permissão para o temporizador.'; end if;
  if p_trocar then update temporizador set token = encode(gen_random_bytes(24), 'hex') where id = 'principal'; end if;
  select token into k from temporizador where id = 'principal';
  return k;
end $$;

create or replace function public.temporizador_comando(p_acao text, p_dados jsonb, p_revision int, p_id text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare t temporizador; s jsonb; idx int; tx text; md text; amt int; e jsonb; clean jsonb := '[]'; nm text; mi int; sv text;
begin
  if not pode_temporizador() then raise exception 'Sem permissão para o temporizador.'; end if;
  if p_id is null or length(p_id) not between 1 and 100 then raise exception 'Comando sem identificador válido.'; end if;
  select * into t from temporizador where id = 'principal' for update;
  if p_id = any(t.ids) then return temporizador_json(t); end if;
  if p_revision is distinct from t.revision then raise exception 'Outro operador alterou o painel. Confira os dados e tente novamente.'; end if;
  -- congela o tempo atual (como o servidor original: remaining = restante agora; âncora = agora)
  s := t.st || jsonb_build_object('remaining', temporizador_restante(t));
  p_dados := coalesce(p_dados, '{}');
  if p_acao = 'run' then
    if jsonb_typeof(p_dados->'value') <> 'boolean' then raise exception 'Estado inválido.'; end if;
    s := s || jsonb_build_object('running', (p_dados->>'value')::boolean);
  elsif p_acao = 'adjust' then
    amt := (p_dados->>'seconds')::int;
    if amt is null or amt not in (-60, 60, 300) then raise exception 'Ajuste inválido.'; end if;
    s := s || jsonb_build_object('remaining', (s->>'remaining')::double precision + amt);
  elsif p_acao in ('select', 'reset') then
    idx := case when p_acao = 'select' then (p_dados->>'index')::int else (s->>'index')::int end;
    if idx is null or idx < 0 or idx >= jsonb_array_length(s->'stages') then raise exception 'Etapa inválida.'; end if;
    s := s || jsonb_build_object('index', idx, 'title', s->'stages'->idx->>'name', 'remaining', ((s->'stages'->idx->>'minutes')::int) * 60,
                                 'running', false, 'message', '', 'mode', 'off');
  elsif p_acao = 'title' then
    tx := trim(coalesce(p_dados->>'text', ''));
    if length(tx) not between 1 and 60 then raise exception 'Use um título de 1 a 60 caracteres.'; end if;
    s := s || jsonb_build_object('title', tx);
  elsif p_acao = 'message' then
    tx := coalesce(p_dados->>'text', ''); md := p_dados->>'mode';
    if length(tx) > 180 or md is null or md not in ('off','strip','full') then raise exception 'Aviso inválido.'; end if;
    if md <> 'off' and trim(tx) = '' then raise exception 'Escreva o aviso antes de exibir.'; end if;
    s := s || jsonb_build_object('message', trim(tx), 'mode', md);
  elsif p_acao = 'settings' then
    if jsonb_typeof(p_dados->'stages') <> 'array' or jsonb_array_length(p_dados->'stages') <> 3 then raise exception 'Informe as três etapas.'; end if;
    for e in select * from jsonb_array_elements(p_dados->'stages') loop
      nm := trim(coalesce(e->>'name', ''));
      mi := case when jsonb_typeof(e->'minutes') = 'number' and (e->>'minutes') ~ '^\d+$' then (e->>'minutes')::int end;
      if length(nm) not between 1 and 60 or mi is null or mi not between 1 and 300 then raise exception 'Cada etapa precisa de nome e duração de 1 a 300 minutos.'; end if;
      clean := clean || jsonb_build_array(jsonb_build_object('name', nm, 'minutes', mi));
    end loop;
    sv := p_dados->>'service';
    if sv is null or sv not in ('Manhã · 09h30','Noite · 18h30','Evento') then raise exception 'Culto inválido.'; end if;
    s := s || jsonb_build_object('stages', clean, 'service', sv);
  else
    raise exception 'Comando desconhecido.';
  end if;
  update temporizador set st = s, ancora = clock_timestamp(), revision = revision + 1,
         ids = (array_append(ids, p_id))[greatest(1, array_length(ids,1) - 48):],
         atualizado_por = auth.uid(), atualizado_em = now()
   where id = 'principal' returning * into t;
  return temporizador_json(t);
end $$;

revoke all on function public.temporizador_estado(), public.temporizador_link(boolean), public.temporizador_comando(text,jsonb,int,text), public.temporizador_tela(text), public.pode_temporizador() from public;
grant execute on function public.temporizador_estado(), public.temporizador_link(boolean), public.temporizador_comando(text,jsonb,int,text), public.pode_temporizador() to authenticated;
grant execute on function public.temporizador_tela(text) to anon, authenticated;
