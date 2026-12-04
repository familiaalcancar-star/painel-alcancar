-- =====================================================================
-- Painel Família Alcançar — esquema do banco (Supabase / Postgres)
-- Rodar inteiro no Supabase: SQL Editor → New query → colar → Run.
-- Todas as permissões ficam aqui (Row Level Security), não só na tela.
-- =====================================================================

-- ---------- Tabelas ----------

-- Configuração pública (conexões, cultos, áreas, endereço, redes).
-- Linha única com id = 'geral'. Não guardar dados de pessoas aqui.
create table if not exists config (
  id text primary key,
  d jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now()
);

-- Configuração só para quem está logado (ex.: WhatsApp do administrador).
create table if not exists config_privada (
  id text primary key,
  d jsonb not null default '{}'::jsonb
);

-- Pessoas aprovadas. Uma linha por conta (auth.users).
create table if not exists pessoas (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  nome text not null default '',
  apelido text not null default '',
  whatsapp text not null default '',
  conexao text,
  papel text not null default 'leitura'
    check (papel in ('admin','lider','auxiliar','organizacao','leitura')),
  gestao boolean not null default false,
  ministro boolean not null default false,
  avisos boolean not null default false,
  escala boolean not null default false,   -- extra "Escala": preenche Direção/Super Kids de qualquer conexão
  criado_em timestamptz not null default now()
);

-- Pedidos de cadastro ainda não aprovados (a própria pessoa preenche).
create table if not exists cadastros (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  nome text not null,
  apelido text not null default '',
  whatsapp text not null,
  conexao text not null,
  papel text not null check (papel in ('lider','auxiliar','organizacao')),
  em timestamptz not null default now()
);

-- Lista antiga de pessoas (do painel no Claude), só para o admin associar.
create table if not exists pessoas_referencia (
  id_antigo text primary key,
  d jsonb not null
);

-- Último acesso de cada conta (substitui a coleção "membros").
create table if not exists acessos (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  visto timestamptz not null default now()
);

-- Lista de conexões de uma escala: "conexoes[]" ou, nos registros antigos, "conexao".
create or replace function conexoes_de(d jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(d->'conexoes') = 'array' and jsonb_array_length(d->'conexoes') > 0
              then d->'conexoes'
              when d->>'conexao' is not null then to_jsonb(array[d->>'conexao'])
              else '[]'::jsonb end
$$;

-- Escalas: um registro por data + culto + área. "d" guarda o documento
-- completo (data, culto, area, conexao, conexoes[], funcoes[], obs).
create table if not exists escalas (
  id text primary key,                      -- ex.: 2026-10-04_manha_direcao
  d jsonb not null,
  data text generated always as (d->>'data') stored,
  culto text generated always as (d->>'culto') stored,
  area text generated always as (d->>'area') stored,
  conexoes jsonb generated always as (conexoes_de(d)) stored,
  autor uuid references auth.users(id) on delete set null,
  atualizado_por uuid references auth.users(id) on delete set null,
  atualizado_em timestamptz not null default now()
);
create index if not exists escalas_data_idx on escalas (data);

create table if not exists avisos (
  id text primary key,
  d jsonb not null,
  autor uuid references auth.users(id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table if not exists eventos (
  id text primary key,
  d jsonb not null,
  data text generated always as (d->>'data') stored,
  autor uuid references auth.users(id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists eventos_data_idx on eventos (data);

-- Marcas do check-in (em tempo real entre aparelhos).
create table if not exists checkin_marcas (
  data text not null,
  culto text not null,
  chave text not null,
  ci boolean not null default false,
  ret boolean not null default false,
  dev boolean not null default false,
  nome text not null default '',
  escalado text not null default '',
  area text not null default '',
  funcao text not null default '',
  por uuid references auth.users(id) on delete set null,
  em timestamptz not null default now(),
  primary key (data, culto, chave)
);

-- Histórico: quem criou/editou/excluiu o quê.
create table if not exists historico (
  id bigint generated always as identity primary key,
  acao text not null,
  tipo text not null,
  resumo text not null default '',
  antes jsonb,
  depois jsonb,
  por uuid default auth.uid(),
  por_nome text not null default '',
  em timestamptz not null default now()
);
create index if not exists historico_em_idx on historico (em desc);

-- ---------- Funções de permissão ----------
-- "security definer" para lerem a tabela pessoas sem cair na própria RLS.

create or replace function minha_pessoa() returns pessoas
language sql stable security definer set search_path = public as $$
  select * from pessoas where id = auth.uid()
$$;

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select papel = 'admin' from pessoas where id = auth.uid()), false)
$$;

create or replace function eh_equipe() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select papel in ('lider','auxiliar','organizacao') from pessoas where id = auth.uid()), false)
$$;

-- Conexão da pessoa, só se ela for Líder / Auxiliar / Organização.
create or replace function minha_conexao() returns text
language sql stable security definer set search_path = public as $$
  select conexao from pessoas
   where id = auth.uid() and papel in ('lider','auxiliar','organizacao')
$$;

create or replace function tem_gestao() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select papel = 'admin' or gestao from pessoas where id = auth.uid()), false)
$$;

create or replace function tem_avisos() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select papel = 'admin' or avisos from pessoas where id = auth.uid()), false)
$$;

-- Extra "Escala": preenche Direção do culto e Super Kids de qualquer conexão.
create or replace function tem_escala() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select escala from pessoas where id = auth.uid()), false)
$$;

-- Louvor: extra "Ministro" ou equipe das conexões Flechas, Forasteiros, Heróis.
create or replace function pode_louvor() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select ministro
      or (papel in ('lider','auxiliar','organizacao') and conexao in ('flechas','forasteiros','herois'))
    from pessoas where id = auth.uid()), false)
$$;

-- A área é "por conexão" (Direção do culto, Super Kids)? Lê da config.
create or replace function area_por_conexao(a text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select (x->>'porConexao')::boolean
      from config c, jsonb_array_elements(c.d->'areas') x
     where c.id = 'geral' and x->>'id' = a limit 1), false)
$$;

create or replace function pode_editar_escala(a text, cons jsonb) returns boolean
language sql stable security definer set search_path = public as $$
  select is_admin()
      or (a = 'louvor' and pode_louvor())
      or (area_por_conexao(a) and tem_escala())
      or (area_por_conexao(a) and minha_conexao() is not null and cons ? minha_conexao())
$$;

-- ---------- Travas extras (gatilhos) ----------

-- Quem não é admin não muda data, culto, área nem conexões de uma escala.
create or replace function escalas_guarda() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and not is_admin() then
    if (new.d->>'data') is distinct from (old.d->>'data')
       or (new.d->>'culto') is distinct from (old.d->>'culto')
       or (new.d->>'area') is distinct from (old.d->>'area')
       or conexoes_de(new.d) is distinct from conexoes_de(old.d) then
      raise exception 'Data, culto, área e conexão ficam travados para quem não é administrador.';
    end if;
    new.autor := old.autor;
  end if;
  if tg_op = 'INSERT' then new.autor := coalesce(new.autor, auth.uid()); end if;
  new.atualizado_por := auth.uid();
  new.atualizado_em := now();
  return new;
end $$;
drop trigger if exists escalas_guarda on escalas;
create trigger escalas_guarda before insert or update on escalas
  for each row execute function escalas_guarda();

-- Avisos/eventos: o autor é sempre quem criou; não dá para "trocar" o dono.
create or replace function autoria_guarda() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    -- Sem usuário logado = script de importação: mantém autor e data originais.
    if auth.uid() is not null then
      if not is_admin() or new.autor is null then new.autor := auth.uid(); end if;
      new.criado_em := now();
    end if;
  else
    new.autor := old.autor;
    new.criado_em := old.criado_em;
  end if;
  new.atualizado_em := now();
  return new;
end $$;
drop trigger if exists avisos_autoria on avisos;
create trigger avisos_autoria before insert or update on avisos
  for each row execute function autoria_guarda();
drop trigger if exists eventos_autoria on eventos;
create trigger eventos_autoria before insert or update on eventos
  for each row execute function autoria_guarda();

-- Check-in: grava quem marcou e quando.
create or replace function checkin_guarda() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.por := auth.uid(); new.em := now(); return new;
end $$;
drop trigger if exists checkin_guarda on checkin_marcas;
create trigger checkin_guarda before insert or update on checkin_marcas
  for each row execute function checkin_guarda();

-- Histórico: "por" é sempre a própria conta (ninguém registra em nome de outro).
create or replace function historico_guarda() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.por := auth.uid();
  new.em := now();
  -- Mostra só o apelido; sem apelido, só o primeiro nome.
  new.por_nome := coalesce((select coalesce(nullif(apelido,''), split_part(trim(nome),' ',1)) from pessoas where id = auth.uid()),
                           (select coalesce(nullif(apelido,''), split_part(trim(nome),' ',1)) from cadastros where id = auth.uid()), '');
  return new;
end $$;
drop trigger if exists historico_guarda on historico;
create trigger historico_guarda before insert on historico
  for each row execute function historico_guarda();

-- ---------- Row Level Security ----------

alter table config            enable row level security;
alter table config_privada    enable row level security;
alter table pessoas           enable row level security;
alter table cadastros         enable row level security;
alter table pessoas_referencia enable row level security;
alter table acessos           enable row level security;
alter table escalas           enable row level security;
alter table avisos            enable row level security;
alter table eventos           enable row level security;
alter table checkin_marcas    enable row level security;
alter table historico         enable row level security;

-- config: todos leem (inclusive sem login); só admin altera.
drop policy if exists config_ler on config;
create policy config_ler on config for select using (true);
drop policy if exists config_admin on config;
create policy config_admin on config for all to authenticated using (is_admin()) with check (is_admin());

-- config_privada: quem está logado lê; só admin altera.
drop policy if exists cfgp_ler on config_privada;
create policy cfgp_ler on config_privada for select to authenticated using (true);
drop policy if exists cfgp_admin on config_privada;
create policy cfgp_admin on config_privada for all to authenticated using (is_admin()) with check (is_admin());

-- pessoas: cada um lê a própria linha; admin lê e altera todas.
drop policy if exists pessoas_ler on pessoas;
create policy pessoas_ler on pessoas for select to authenticated using (id = auth.uid() or is_admin());
drop policy if exists pessoas_admin on pessoas;
create policy pessoas_admin on pessoas for all to authenticated using (is_admin()) with check (is_admin());

-- Nomes (sem WhatsApp) para mostrar autores, para quem está logado.
drop view if exists pessoas_nomes;
create or replace function pessoas_nomes() returns table (id uuid, nome text, apelido text)
language sql stable security definer set search_path = public as $$
  select id, nome, apelido from pessoas where auth.uid() is not null
$$;

-- cadastros: a pessoa cria/edita/apaga o próprio pedido; admin vê e apaga todos.
drop policy if exists cad_ler on cadastros;
create policy cad_ler on cadastros for select to authenticated using (id = auth.uid() or is_admin());
drop policy if exists cad_criar on cadastros;
create policy cad_criar on cadastros for insert to authenticated
  with check (id = auth.uid() and not exists (select 1 from pessoas where id = auth.uid() and papel <> 'leitura'));
drop policy if exists cad_editar on cadastros;
create policy cad_editar on cadastros for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
drop policy if exists cad_apagar on cadastros;
create policy cad_apagar on cadastros for delete to authenticated using (id = auth.uid() or is_admin());

-- pessoas_referencia: só admin.
drop policy if exists ref_admin on pessoas_referencia;
create policy ref_admin on pessoas_referencia for all to authenticated using (is_admin()) with check (is_admin());

-- acessos: cada um grava o próprio; admin lê todos.
drop policy if exists acessos_ler on acessos;
create policy acessos_ler on acessos for select to authenticated using (id = auth.uid() or is_admin());
drop policy if exists acessos_gravar on acessos;
create policy acessos_gravar on acessos for insert to authenticated with check (id = auth.uid());
drop policy if exists acessos_atualizar on acessos;
create policy acessos_atualizar on acessos for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
drop policy if exists acessos_apagar on acessos;
create policy acessos_apagar on acessos for delete to authenticated using (id = auth.uid() or is_admin());

-- escalas: todos leem; criar = admin (ou Louvor para quem pode);
-- editar = regra pode_editar_escala; excluir = admin.
drop policy if exists esc_ler on escalas;
create policy esc_ler on escalas for select using (true);
drop policy if exists esc_criar on escalas;
create policy esc_criar on escalas for insert to authenticated
  with check (is_admin() or (d->>'area' = 'louvor' and pode_louvor()));
drop policy if exists esc_editar on escalas;
create policy esc_editar on escalas for update to authenticated
  using (pode_editar_escala(area, conexoes))
  with check (pode_editar_escala(d->>'area', conexoes_de(d)));
drop policy if exists esc_apagar on escalas;
create policy esc_apagar on escalas for delete to authenticated using (is_admin());

-- avisos e eventos: todos leem; criar = admin ou extra Avisos/Eventos;
-- editar/excluir = admin, ou o próprio autor com o extra.
drop policy if exists av_ler on avisos;
create policy av_ler on avisos for select using (true);
drop policy if exists av_criar on avisos;
create policy av_criar on avisos for insert to authenticated with check (tem_avisos());
drop policy if exists av_editar on avisos;
create policy av_editar on avisos for update to authenticated
  using (is_admin() or (tem_avisos() and autor = auth.uid())) with check (tem_avisos());
drop policy if exists av_apagar on avisos;
create policy av_apagar on avisos for delete to authenticated
  using (is_admin() or (tem_avisos() and autor = auth.uid()));

drop policy if exists ev_ler on eventos;
create policy ev_ler on eventos for select using (true);
drop policy if exists ev_criar on eventos;
create policy ev_criar on eventos for insert to authenticated with check (tem_avisos());
drop policy if exists ev_editar on eventos;
create policy ev_editar on eventos for update to authenticated
  using (is_admin() or (tem_avisos() and autor = auth.uid())) with check (tem_avisos());
drop policy if exists ev_apagar on eventos;
create policy ev_apagar on eventos for delete to authenticated
  using (is_admin() or (tem_avisos() and autor = auth.uid()));

-- check-in: só Gestão e admin.
drop policy if exists ck_gestao on checkin_marcas;
create policy ck_gestao on checkin_marcas for all to authenticated using (tem_gestao()) with check (tem_gestao());

-- histórico: quem está logado registra o que fez; só admin lê.
drop policy if exists hist_gravar on historico;
create policy hist_gravar on historico for insert to authenticated with check (true);
drop policy if exists hist_ler on historico;
create policy hist_ler on historico for select to authenticated using (is_admin());

-- ---------- Bate-papo ----------
-- Só pessoas aprovadas (com linha em "pessoas", de qualquer função) leem e escrevem.
-- Cada um apaga as próprias mensagens; admin apaga qualquer uma.
create table if not exists chat (
  id uuid primary key default gen_random_uuid(),
  texto text not null check (char_length(texto) between 1 and 1000),
  por uuid default auth.uid() references auth.users(id) on delete set null,
  em timestamptz not null default now()
);
create index if not exists chat_em_idx on chat (em desc);
alter table chat enable row level security;

create or replace function chat_guarda() returns trigger
language plpgsql security definer set search_path = public as $$
begin new.por := auth.uid(); new.em := now(); return new; end $$;
drop trigger if exists chat_guarda on chat;
create trigger chat_guarda before insert on chat for each row execute function chat_guarda();

drop policy if exists chat_ler on chat;
create policy chat_ler on chat for select to authenticated
  using (exists (select 1 from pessoas where id = auth.uid()));
drop policy if exists chat_enviar on chat;
create policy chat_enviar on chat for insert to authenticated
  with check (exists (select 1 from pessoas where id = auth.uid()));
drop policy if exists chat_apagar on chat;
create policy chat_apagar on chat for delete to authenticated
  using (por = auth.uid() or is_admin());

-- ---------- Tempo real ----------
do $$
declare t text;
begin
  foreach t in array array['config','escalas','avisos','eventos','checkin_marcas','cadastros','pessoas','chat'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = t) then
      execute format('alter publication supabase_realtime add table %I', t);
    end if;
  end loop;
end $$;

-- ---------- Storage (imagens de avisos, eventos e redes) ----------
insert into storage.buckets (id, name, public)
  values ('imagens', 'imagens', true)
  on conflict (id) do nothing;

drop policy if exists img_ler on storage.objects;
create policy img_ler on storage.objects for select using (bucket_id = 'imagens');
drop policy if exists img_enviar on storage.objects;
create policy img_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'imagens' and tem_avisos());
drop policy if exists img_alterar on storage.objects;
create policy img_alterar on storage.objects for update to authenticated
  using (bucket_id = 'imagens' and (is_admin() or owner_id = auth.uid()::text));
drop policy if exists img_apagar on storage.objects;
create policy img_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'imagens' and (is_admin() or owner_id = auth.uid()::text));

-- ---------- Quem pode chamar as funções ----------
-- Funções de gatilho não precisam ser chamadas por ninguém (o gatilho dispara sozinho).
-- As de permissão só são usadas por quem está logado.
do $$
declare f text;
begin
  foreach f in array array['escalas_guarda()','autoria_guarda()','checkin_guarda()','historico_guarda()','chat_guarda()'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['minha_pessoa()','is_admin()','eh_equipe()','minha_conexao()','tem_gestao()','tem_avisos()','tem_escala()',
                           'pode_louvor()','area_por_conexao(text)','pode_editar_escala(text, jsonb)','pessoas_nomes()'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  -- Função do próprio Supabase ("Enable automatic RLS"), se existir.
  if exists (select 1 from pg_proc where proname = 'rls_auto_enable' and pronamespace = 'public'::regnamespace) then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;

-- ---------- Aprovação automática de quem vem do painel antigo ----------
create or replace function cadastro_auto() returns trigger
language plpgsql security definer set search_path = public as $$
declare r pessoas_referencia; w text := right(regexp_replace(new.whatsapp, '\D', '', 'g'), 11);
begin
  if length(w) < 10 or exists (select 1 from pessoas where id = new.id) then return new; end if;
  select * into r from pessoas_referencia
   where right(regexp_replace(coalesce(d->>'whatsapp',''), '\D', '', 'g'), 11) = w
     and coalesce(d->>'papel','') in ('lider','auxiliar','organizacao','leitura')
     and d->>'usado_por' is null
   limit 1;
  if not found then return new; end if;
  insert into pessoas (id, email, nome, apelido, whatsapp, conexao, papel, gestao, ministro, avisos, escala)
  values (new.id, new.email, new.nome, coalesce(nullif(new.apelido,''), r.d->>'apelido', ''), new.whatsapp,
          r.d->>'conexao', r.d->>'papel',
          coalesce((r.d->>'gestao')::boolean,false), coalesce((r.d->>'ministro')::boolean,false),
          coalesce((r.d->>'avisos')::boolean,false), coalesce((r.d->>'escala')::boolean,false));
  update pessoas_referencia set d = d || jsonb_build_object('usado_por', new.id) where id_antigo = r.id_antigo;
  insert into historico (acao, tipo, resumo, por, por_nome)
    values ('criou', 'config', 'Aprovado automaticamente (painel antigo): '||coalesce(nullif(new.apelido,''), split_part(trim(new.nome),' ',1)), new.id, 'Sistema');
  return new;
end $$;
drop trigger if exists cadastro_auto on cadastros;
create trigger cadastro_auto after insert on cadastros for each row execute function cadastro_auto();
revoke execute on function cadastro_auto() from public, anon, authenticated;

-- Status explícito e extra Banco (somente consulta).
-- Mantém as aprovações existentes. Novas linhas exigem aprovação explícita.
alter table public.pessoas add column if not exists status text not null default 'aprovado' check (status in ('pendente','aprovado','removido'));
alter table public.pessoas alter column status set default 'pendente';
alter table public.pessoas add column if not exists banco boolean not null default false;
-- Novos cadastros sempre aguardam a decisão de um administrador.
drop trigger if exists cadastro_auto on public.cadastros;

create or replace function minha_pessoa() returns pessoas
language sql stable security definer set search_path = public as $$
  select * from pessoas where id = auth.uid() and status = 'aprovado' and not banco
$$;

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select papel = 'admin' from pessoas where id = auth.uid() and status = 'aprovado' and not banco), false)
$$;

create or replace function eh_equipe() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select papel in ('lider','auxiliar','organizacao') from pessoas where id = auth.uid() and status = 'aprovado' and not banco), false)
$$;

create or replace function minha_conexao() returns text
language sql stable security definer set search_path = public as $$
  select conexao from pessoas
   where id = auth.uid() and status = 'aprovado' and not banco and papel in ('lider','auxiliar','organizacao')
$$;

create or replace function tem_gestao() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select papel = 'admin' or gestao from pessoas where id = auth.uid() and status = 'aprovado' and not banco), false)
$$;

create or replace function tem_avisos() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select papel = 'admin' or avisos from pessoas where id = auth.uid() and status = 'aprovado' and not banco), false)
$$;

create or replace function tem_escala() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select escala from pessoas where id = auth.uid() and status = 'aprovado' and not banco), false)
$$;

create or replace function pode_louvor() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select ministro
      or (papel in ('lider','auxiliar','organizacao') and conexao in ('flechas','forasteiros','herois'))
    from pessoas where id = auth.uid() and status = 'aprovado' and not banco), false)
$$;

-- SECURITY INVOKER: consulta apenas a linha que a própria pessoa já pode ler.
create or replace function public.sessao_pode_escrever() returns boolean
language sql stable security invoker set search_path = '' as $$
  select auth.uid() is not null and not exists (
    select 1 from public.pessoas p where p.id = auth.uid()
      and (p.banco or p.status <> 'aprovado')
  )
$$;
revoke all on function public.sessao_pode_escrever() from public;
grant execute on function public.sessao_pode_escrever() to authenticated;

-- Políticas restritivas são combinadas com as permissões anteriores (AND).
-- Não concedem nenhum acesso novo e cobrem escrita direta pela API.
do $$
declare t text;
begin
  foreach t in array array['config','config_privada','pessoas','cadastros','pessoas_referencia','acessos','escalas','avisos','eventos','checkin_marcas','historico','chat'] loop
    execute format('drop policy if exists status_banco_inserir on public.%I', t);
    execute format('create policy status_banco_inserir on public.%I as restrictive for insert to authenticated with check (public.sessao_pode_escrever())', t);
    execute format('drop policy if exists status_banco_editar on public.%I', t);
    execute format('create policy status_banco_editar on public.%I as restrictive for update to authenticated using (public.sessao_pode_escrever()) with check (public.sessao_pode_escrever())', t);
    execute format('drop policy if exists status_banco_apagar on public.%I', t);
    execute format('create policy status_banco_apagar on public.%I as restrictive for delete to authenticated using (public.sessao_pode_escrever())', t);
  end loop;
end $$;

drop policy if exists chat_ler on public.chat;
create policy chat_ler on public.chat for select to authenticated
  using (exists (select 1 from public.pessoas where id = auth.uid() and status = 'aprovado'));
drop policy if exists chat_enviar on public.chat;
create policy chat_enviar on public.chat for insert to authenticated
  with check (exists (select 1 from public.pessoas where id = auth.uid() and status = 'aprovado' and not banco));

drop policy if exists status_banco_inserir on storage.objects;
create policy status_banco_inserir on storage.objects as restrictive for insert to authenticated
  with check (bucket_id <> 'imagens' or public.sessao_pode_escrever());
drop policy if exists status_banco_editar on storage.objects;
create policy status_banco_editar on storage.objects as restrictive for update to authenticated
  using (bucket_id <> 'imagens' or public.sessao_pode_escrever())
  with check (bucket_id <> 'imagens' or public.sessao_pode_escrever());
drop policy if exists status_banco_apagar on storage.objects;
create policy status_banco_apagar on storage.objects as restrictive for delete to authenticated
  using (bucket_id <> 'imagens' or public.sessao_pode_escrever());

-- Aprovação automática de quem vem do painel antigo, religada em 28/10/2026 a pedido do Augusto
-- (já entra com status 'aprovado'). Vale para Bethany, Raquel e Sheila (lista em pessoas_referencia).
create or replace function cadastro_auto() returns trigger
language plpgsql security definer set search_path = public as $$
declare r pessoas_referencia; w text := right(regexp_replace(new.whatsapp, '\D', '', 'g'), 11);
begin
  if length(w) < 10 or exists (select 1 from pessoas where id = new.id) then return new; end if;
  select * into r from pessoas_referencia
   where right(regexp_replace(coalesce(d->>'whatsapp',''), '\D', '', 'g'), 11) = w
     and coalesce(d->>'papel','') in ('lider','auxiliar','organizacao','leitura')
     and d->>'usado_por' is null
   limit 1;
  if not found then return new; end if;
  insert into pessoas (id, email, nome, apelido, whatsapp, conexao, papel, gestao, ministro, avisos, escala, status, banco)
  values (new.id, new.email, new.nome, coalesce(nullif(new.apelido,''), r.d->>'apelido', ''), new.whatsapp,
          r.d->>'conexao', r.d->>'papel',
          coalesce((r.d->>'gestao')::boolean,false), coalesce((r.d->>'ministro')::boolean,false),
          coalesce((r.d->>'avisos')::boolean,false), coalesce((r.d->>'escala')::boolean,false), 'aprovado', false);
  update pessoas_referencia set d = d || jsonb_build_object('usado_por', new.id) where id_antigo = r.id_antigo;
  insert into historico (acao, tipo, resumo, por, por_nome)
    values ('criou', 'config', 'Aprovado automaticamente (painel antigo): '||coalesce(nullif(new.apelido,''), split_part(trim(new.nome),' ',1)), new.id, 'Sistema');
  return new;
end $$;
create or replace trigger cadastro_auto after insert on cadastros for each row execute function cadastro_auto();
revoke execute on function cadastro_auto() from public, anon, authenticated;

-- ---------- Convites por e-mail (28/10/2026) ----------
create table if not exists convites (
  email text primary key check (email = lower(trim(email)) and email like '%_@_%'),
  nome text not null default '',
  papel text not null default 'lider' check (papel in ('admin','lider','auxiliar','organizacao','leitura')),
  conexao text,
  gestao boolean not null default false,
  ministro boolean not null default false,
  avisos boolean not null default false,
  escala boolean not null default false,
  banco boolean not null default false,
  criado_por uuid default auth.uid(),
  em timestamptz not null default now()
);
alter table convites enable row level security;
grant select, insert, update, delete on convites to authenticated;
revoke all on convites from anon;
drop policy if exists convites_admin on convites;
create policy convites_admin on convites for all to authenticated using (is_admin()) with check (is_admin());
-- Mesmas travas de Banco/Pendente das outras tabelas.
drop policy if exists status_banco_inserir on convites;
create policy status_banco_inserir on convites as restrictive for insert to authenticated with check (public.sessao_pode_escrever());
drop policy if exists status_banco_editar on convites;
create policy status_banco_editar on convites as restrictive for update to authenticated using (public.sessao_pode_escrever()) with check (public.sessao_pode_escrever());
drop policy if exists status_banco_apagar on convites;
create policy status_banco_apagar on convites as restrictive for delete to authenticated using (public.sessao_pode_escrever());

-- Aprovação automática no cadastro: 1º convite pelo e-mail do login; 2º lista do painel antigo pelo WhatsApp.
create or replace function cadastro_auto() returns trigger
language plpgsql security definer set search_path = public as $$
declare r pessoas_referencia; c convites; w text := right(regexp_replace(new.whatsapp, '\D', '', 'g'), 11);
  email_login text := (select lower(trim(u.email)) from auth.users u where u.id = new.id);
begin
  if exists (select 1 from pessoas where id = new.id) then return new; end if;
  select * into c from convites cv where cv.email = email_login;
  if found then
    insert into pessoas (id, email, nome, apelido, whatsapp, conexao, papel, gestao, ministro, avisos, escala, banco, status)
    values (new.id, email_login, new.nome, coalesce(new.apelido,''), new.whatsapp, coalesce(c.conexao, new.conexao), c.papel,
            c.gestao, c.ministro, c.avisos, c.escala, c.banco, 'aprovado');
    delete from convites cv where cv.email = email_login;
    insert into historico (acao, tipo, resumo, por, por_nome)
      values ('criou', 'config', 'Aprovado pelo convite por e-mail: '||coalesce(nullif(new.apelido,''), split_part(trim(new.nome),' ',1)), new.id, 'Sistema');
    return new;
  end if;
  if length(w) < 10 then return new; end if;
  select * into r from pessoas_referencia
   where right(regexp_replace(coalesce(d->>'whatsapp',''), '\D', '', 'g'), 11) = w
     and coalesce(d->>'papel','') in ('lider','auxiliar','organizacao','leitura')
     and d->>'usado_por' is null
   limit 1;
  if not found then return new; end if;
  insert into pessoas (id, email, nome, apelido, whatsapp, conexao, papel, gestao, ministro, avisos, escala, status, banco)
  values (new.id, coalesce(email_login, new.email), new.nome, coalesce(nullif(new.apelido,''), r.d->>'apelido', ''), new.whatsapp,
          r.d->>'conexao', r.d->>'papel',
          coalesce((r.d->>'gestao')::boolean,false), coalesce((r.d->>'ministro')::boolean,false),
          coalesce((r.d->>'avisos')::boolean,false), coalesce((r.d->>'escala')::boolean,false), 'aprovado', false);
  update pessoas_referencia set d = d || jsonb_build_object('usado_por', new.id) where id_antigo = r.id_antigo;
  insert into historico (acao, tipo, resumo, por, por_nome)
    values ('criou', 'config', 'Aprovado automaticamente (painel antigo): '||coalesce(nullif(new.apelido,''), split_part(trim(new.nome),' ',1)), new.id, 'Sistema');
  return new;
end $$;
create or replace trigger cadastro_auto after insert on cadastros for each row execute function cadastro_auto();
revoke execute on function cadastro_auto() from public, anon, authenticated;

-- ---------- Bate-papo só a partir da aprovação (28/10/2026) ----------
alter table public.pessoas add column if not exists aprovado_em timestamptz;
update public.pessoas set aprovado_em = coalesce(aprovado_em, criado_em) where status = 'aprovado';

-- Data da aprovação: marcada pelo banco quando o status vira "aprovado" (o site não consegue mudar).
create or replace function public.pessoas_aprovado_em() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'aprovado' then
    if tg_op = 'INSERT' or old.status is distinct from 'aprovado' then new.aprovado_em := now();
    else new.aprovado_em := old.aprovado_em; end if;
  else
    new.aprovado_em := null;
  end if;
  return new;
end $$;
drop trigger if exists pessoas_aprovado_em on public.pessoas;
create trigger pessoas_aprovado_em before insert or update on public.pessoas
  for each row execute function public.pessoas_aprovado_em();
revoke execute on function public.pessoas_aprovado_em() from public, anon, authenticated;

drop policy if exists chat_ler on public.chat;
create policy chat_ler on public.chat for select to authenticated
  using (exists (select 1 from public.pessoas p where p.id = auth.uid() and p.status = 'aprovado'
                   and (p.papel = 'admin' or chat.em >= p.aprovado_em)));

-- ---------- Notificações no celular (28/10/2026) ----------

do $$ begin create extension if not exists pg_net; exception when others then raise notice 'pg_net indisponível: %', sqlerrm; end $$;

-- Aparelhos que tocaram em "Ativar notificações".
create table if not exists public.push_inscricoes (
  endpoint text primary key,
  usuario uuid not null references auth.users(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  aparelho text not null default '',
  em timestamptz not null default now()
);
alter table public.push_inscricoes enable row level security;
revoke all on public.push_inscricoes from anon, authenticated;

-- Fila de avisos (só o banco e a Edge Function leem).
create table if not exists public.notificacoes (
  id bigserial primary key,
  tipo text not null,
  titulo text not null,
  corpo text not null default '',
  url text not null default '/',
  para uuid[] not null,
  em timestamptz not null default now(),
  enviada_em timestamptz,
  resultado jsonb
);
alter table public.notificacoes enable row level security;
revoke all on public.notificacoes from anon, authenticated;

-- Chaves do envio (geradas pela própria Edge Function na primeira vez).
create table if not exists public.push_chaves (
  id int primary key default 1 check (id = 1),
  publica text not null,
  privada text not null
);
alter table public.push_chaves enable row level security;
revoke all on public.push_chaves from anon, authenticated;

-- Importação em andamento: enquanto existir, as escalas gravadas não geram um aviso cada.
create table if not exists public.notif_importando (
  usuario uuid primary key references auth.users(id) on delete cascade,
  ate timestamptz not null
);
alter table public.notif_importando enable row level security;
revoke all on public.notif_importando from anon, authenticated;

-- Inscrever / cancelar este aparelho (a pessoa logada).
create or replace function public.push_inscrever(p_endpoint text, p_p256dh text, p_auth text, p_aparelho text default '')
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'login necessário'; end if;
  insert into push_inscricoes (endpoint, usuario, p256dh, auth, aparelho)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth, left(coalesce(p_aparelho,''), 160))
  on conflict (endpoint) do update set usuario = excluded.usuario, p256dh = excluded.p256dh,
    auth = excluded.auth, aparelho = excluded.aparelho, em = now();
end $$;
create or replace function public.push_cancelar(p_endpoint text)
returns void language sql security definer set search_path = public as $$
  delete from push_inscricoes where endpoint = p_endpoint and usuario = auth.uid();
$$;
revoke execute on function public.push_inscrever(text,text,text,text) from public, anon;
revoke execute on function public.push_cancelar(text) from public, anon;
grant execute on function public.push_inscrever(text,text,text,text) to authenticated;
grant execute on function public.push_cancelar(text) to authenticated;

-- Grava o aviso e chama a Edge Function. Nunca impede a gravação original.
create or replace function public.notificar(p_tipo text, p_titulo text, p_corpo text, p_url text, p_para uuid[])
returns void language plpgsql security definer set search_path = public as $$
declare v_para uuid[]; v_id bigint;
begin
  select array_agg(distinct u) into v_para from unnest(p_para) u
   where u is not null and u is distinct from auth.uid()
     and exists (select 1 from push_inscricoes i where i.usuario = u);
  if v_para is null then return; end if;
  insert into notificacoes (tipo, titulo, corpo, url, para)
  values (p_tipo, left(p_titulo, 120), left(coalesce(p_corpo,''), 240), coalesce(p_url,'/'), v_para)
  returning id into v_id;
  perform net.http_post(
    url := 'https://znuxdxwnunagvkjekmgc.supabase.co/functions/v1/notificar',
    body := jsonb_build_object('id', v_id),
    headers := '{"Content-Type":"application/json"}'::jsonb);
exception when others then
  raise warning 'notificar: %', sqlerrm;
end $$;
revoke execute on function public.notificar(text,text,text,text,uuid[]) from public, anon, authenticated;

create or replace function public.notif_nome(u uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select coalesce(nullif(apelido,''), split_part(trim(nome),' ',1)) from pessoas where id = u),
                  (select coalesce(nullif(apelido,''), split_part(trim(nome),' ',1)) from cadastros where id = u), 'Alguém')
$$;
revoke execute on function public.notif_nome(uuid) from public, anon, authenticated;

create or replace function public.notif_admins() returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(id), '{}') from pessoas where papel = 'admin' and status = 'aprovado'
$$;
revoke execute on function public.notif_admins() from public, anon, authenticated;

-- 1) Cadastro novo → administradores (roda depois do cadastro_auto).
create or replace function public.notif_cadastro() returns trigger
language plpgsql security definer set search_path = public as $$
declare auto boolean := exists (select 1 from pessoas where id = new.id and status = 'aprovado');
  con text := coalesce((select x->>'nome' from config c, jsonb_array_elements(c.d->'conexoes') x
                          where c.id = 'geral' and x->>'id' = new.conexao limit 1), new.conexao);
begin
  perform notificar('cadastro', '🔔 Novo cadastro',
    trim(new.nome)||' · '||initcap(case new.papel when 'organizacao' then 'organização' else new.papel end)||' · '||coalesce(con,'')
      ||case when auto then ' (aprovado automaticamente)' else '. Toque para revisar.' end,
    '/#ajustes', notif_admins());
  return new;
end $$;
drop trigger if exists notif_cadastro on public.cadastros;
create trigger notif_cadastro after insert on public.cadastros for each row execute function public.notif_cadastro();
revoke execute on function public.notif_cadastro() from public, anon, authenticated;

-- 2) Bate-papo → todos os aprovados, menos quem enviou.
create or replace function public.notif_chat() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform notificar('chat', '💬 '||notif_nome(new.por), new.texto, '/#chat',
    (select coalesce(array_agg(id), '{}') from pessoas where status = 'aprovado'));
  return new;
end $$;
drop trigger if exists notif_chat on public.chat;
create trigger notif_chat after insert on public.chat for each row execute function public.notif_chat();
revoke execute on function public.notif_chat() from public, anon, authenticated;

-- 3) Escala adicionada ou alterada (cultos de hoje em diante).
create or replace function public.notif_escala() returns trigger
language plpgsql security definer set search_path = public as $$
declare cfg jsonb := (select d from config where id = 'geral');
  area_nome text; culto_nome text; para uuid[]; dia text;
begin
  if auth.uid() is null then return new; end if;
  if new.data < to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM-DD') then return new; end if;
  if tg_op = 'UPDATE' and (old.d - 'atualizadoEm' - 'atualizadoPor') = (new.d - 'atualizadoEm' - 'atualizadoPor') then return new; end if;
  if exists (select 1 from notif_importando where usuario = auth.uid() and ate > now()) then return new; end if;
  area_nome := coalesce((select x->>'nome' from jsonb_array_elements(cfg->'areas') x where x->>'id' = new.area limit 1), new.area);
  culto_nome := coalesce((select x->>'nome' from jsonb_array_elements(cfg->'cultos') x where x->>'id' = new.culto limit 1), new.culto);
  dia := to_char(new.data::date, 'DD/MM');
  select coalesce(array_agg(p.id), '{}') into para from pessoas p
   where p.status = 'aprovado' and (
         p.papel = 'admin'
      or (p.conexao is not null and new.conexoes ? p.conexao)
      or (p.escala and area_por_conexao(new.area))
      or (new.area = 'louvor' and (p.ministro or p.conexao in ('flechas','forasteiros','herois'))));
  perform notificar('escala',
    case when tg_op = 'INSERT' then '📋 Escala adicionada' else '📋 Escala alterada' end,
    area_nome||' · '||culto_nome||' de '||dia||' — por '||notif_nome(auth.uid()),
    '/#escala', para);
  return new;
end $$;
drop trigger if exists notif_escala on public.escalas;
create trigger notif_escala after insert or update on public.escalas for each row execute function public.notif_escala();
revoke execute on function public.notif_escala() from public, anon, authenticated;

-- 4) Importação de arquivo: um aviso só, com o resumo, para todos os aprovados.
create or replace function public.notif_importacao_inicio() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then return; end if;
  insert into notif_importando (usuario, ate) values (auth.uid(), now() + interval '10 minutes')
  on conflict (usuario) do update set ate = excluded.ate;
end $$;
create or replace function public.notif_importacao_fim(p_qtd int, p_meses text default '') returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from notif_importando where usuario = auth.uid();
  if not is_admin() or coalesce(p_qtd,0) < 1 then return; end if;
  perform notificar('importacao', '📋 Escala atualizada',
    p_qtd||' escala'||case when p_qtd > 1 then 's' else '' end||' importada'||case when p_qtd > 1 then 's' else '' end
      ||case when coalesce(p_meses,'') <> '' then ' ('||left(p_meses,60)||')' else '' end||' por '||notif_nome(auth.uid())||'. Confira a sua.',
    '/#escala', (select coalesce(array_agg(id), '{}') from pessoas where status = 'aprovado'));
end $$;
revoke execute on function public.notif_importacao_inicio() from public, anon;
revoke execute on function public.notif_importacao_fim(int,text) from public, anon;
grant execute on function public.notif_importacao_inicio() to authenticated;
grant execute on function public.notif_importacao_fim(int,text) to authenticated;

-- ---------- Escala pública sem nomes (28/10/2026) ----------
create or replace function public.ve_equipes() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from pessoas where id = auth.uid() and status = 'aprovado')
$$;
grant execute on function public.ve_equipes() to anon, authenticated;

drop policy if exists esc_ler on public.escalas;
create policy esc_ler on public.escalas for select to authenticated using (public.ve_equipes());

-- Versão pública: o documento sem "funcoes" (nomes), com "qtd" = quantas pessoas estão escaladas.
create or replace function public.escalas_publicas(p_de text, p_ate text)
returns table (id text, d jsonb)
language sql stable security definer set search_path = public as $$
  select e.id,
         (e.d - 'funcoes' - 'atualizadoPor') || jsonb_build_object('qtd',
           (select count(*) from jsonb_array_elements(case when jsonb_typeof(e.d->'funcoes') = 'array' then e.d->'funcoes' else '[]' end) f,
                   jsonb_array_elements_text(case when jsonb_typeof(f->'pessoas') = 'array' then f->'pessoas' else '[]' end) p
             where trim(p) <> ''))
    from escalas e
   where e.data between p_de and p_ate
   order by e.data
   limit 2000
$$;
revoke execute on function public.escalas_publicas(text, text) from public;
grant execute on function public.escalas_publicas(text, text) to anon, authenticated;

-- ---------- Check-in feito por quem está escalado (02/11/2026) ----------

create or replace function public.norm_nome(t text) returns text
language sql immutable set search_path = '' as $$
  select trim(regexp_replace(lower(translate(coalesce(t, ''),
    'ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ',
    'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn')), '[^a-z0-9]+', ' ', 'g'))
$$;

create or replace function public.nome_bate(escrito text, apelido text, nome text) returns boolean
language sql immutable set search_path = public as $$
  select norm_nome(escrito) <> '' and (
       norm_nome(escrito) = norm_nome(apelido)
    or norm_nome(escrito) = norm_nome(nome)
    or string_to_array(norm_nome(escrito), ' ') <@ string_to_array(norm_nome(nome), ' '))
$$;

create or replace function public.checkin_escalado(p_data text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
      from pessoas p
      join escalas e on e.area = 'staff' and e.data = p_data
      cross join lateral jsonb_array_elements(case when jsonb_typeof(e.d->'funcoes') = 'array' then e.d->'funcoes' else '[]' end) f
      cross join lateral jsonb_array_elements_text(case when jsonb_typeof(f->'pessoas') = 'array' then f->'pessoas' else '[]' end) n
     where p.id = auth.uid() and p.status = 'aprovado' and not p.banco
       and norm_nome(f->>'nome') = 'check in'
       and p_data between to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM-DD')
                      and to_char((now() at time zone 'America/Sao_Paulo') + interval '6 days', 'YYYY-MM-DD')
       and nome_bate(n, p.apelido, p.nome))
$$;
revoke execute on function public.checkin_escalado(text) from public, anon;
grant execute on function public.checkin_escalado(text) to authenticated;

drop policy if exists ck_escalado on public.checkin_marcas;
create policy ck_escalado on public.checkin_marcas for all to authenticated
  using (public.checkin_escalado(data)) with check (public.checkin_escalado(data));

-- ---------- Check-in por escalado: nome e sobrenome; edita todas as áreas do dia (02/11/2026) ----------

create or replace function public.nome_bate(escrito text, apelido text, nome text) returns boolean
language sql immutable set search_path = public as $$
  select coalesce(array_length(string_to_array(nullif(norm_nome(escrito), ''), ' '), 1), 0) >= 2
     and string_to_array(norm_nome(escrito), ' ') <@ string_to_array(norm_nome(nome), ' ')
$$;

create or replace function public.checkin_escalado(p_data text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
      from pessoas p
      join escalas e on e.area = 'staff' and e.data = p_data
      cross join lateral jsonb_array_elements(case when jsonb_typeof(e.d->'funcoes') = 'array' then e.d->'funcoes' else '[]' end) f
      cross join lateral jsonb_array_elements_text(case when jsonb_typeof(f->'pessoas') = 'array' then f->'pessoas' else '[]' end) n
     where p.id = auth.uid() and p.status = 'aprovado' and not p.banco
       and p.papel in ('admin','lider','auxiliar','organizacao')
       and norm_nome(f->>'nome') = 'check in'
       and p_data between to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM-DD')
                      and to_char((now() at time zone 'America/Sao_Paulo') + interval '6 days', 'YYYY-MM-DD')
       and nome_bate(n, p.apelido, p.nome))
$$;

-- Mesma regra de antes + quem está escalado no Check-in daquela data.
create or replace function public.pode_editar_escala(a text, cons jsonb, p_data text) returns boolean
language sql stable security definer set search_path = public as $$
  select pode_editar_escala(a, cons) or checkin_escalado(p_data)
$$;
revoke execute on function public.pode_editar_escala(text, jsonb, text) from public, anon;
grant execute on function public.pode_editar_escala(text, jsonb, text) to authenticated;

drop policy if exists esc_editar on public.escalas;
create policy esc_editar on public.escalas for update to authenticated
  using (public.pode_editar_escala(area, conexoes, data))
  with check (public.pode_editar_escala(d->>'area', conexoes_de(d), d->>'data'));

-- Criar: escalado no Check-in pode criar a escala de uma área sem conexão (Mídia, Staff, Ministração, Louvor) daquela data.
drop policy if exists esc_criar on public.escalas;
create policy esc_criar on public.escalas for insert to authenticated
  with check (is_admin()
    or (d->>'area' = 'louvor' and pode_louvor())
    or (public.checkin_escalado(d->>'data') and not area_por_conexao(d->>'area') and conexoes_de(d) = '[]'::jsonb));

-- ---------- Mídia: pessoas fixas em todos os cultos (08/11/2026) ----------
update public.config set d = d || '{"midiaFixos":["Pedro Morais","Augusto"]}'::jsonb
 where id = 'geral' and not (d ? 'midiaFixos');

create or replace function public.escalas_midia_fixos() returns trigger
language plpgsql security definer set search_path = public as $$
declare fixos jsonb; fn text; f jsonb; lista jsonb; nome text; i int; achou boolean := false; novas jsonb := '[]'::jsonb;
begin
  if coalesce(new.d->>'area', '') <> 'midia' then return new; end if;
  fixos := coalesce((select d->'midiaFixos' from config where id = 'geral'), '["Pedro Morais","Augusto"]'::jsonb);
  if jsonb_typeof(fixos) <> 'array' or jsonb_array_length(fixos) = 0 then return new; end if;
  fn := coalesce((select x->'funcoes'->0->>'nome' from config c, jsonb_array_elements(c.d->'areas') x
                   where c.id = 'geral' and x->>'id' = 'midia' limit 1), 'Mídia');
  for f in select * from jsonb_array_elements(case when jsonb_typeof(new.d->'funcoes') = 'array' then new.d->'funcoes' else '[]' end) loop
    if not achou and f->>'nome' = fn then
      achou := true;
      lista := case when jsonb_typeof(f->'pessoas') = 'array' then f->'pessoas' else '[]' end;
      for nome in select jsonb_array_elements_text(fixos) loop
        if not exists (select 1 from jsonb_array_elements_text(lista) p where norm_nome(p) = norm_nome(nome)) then
          lista := lista || to_jsonb(nome);
        end if;
      end loop;
      f := jsonb_set(f, '{pessoas}', lista);
    end if;
    novas := novas || f;
  end loop;
  if not achou then novas := novas || jsonb_build_object('nome', fn, 'pessoas', fixos); end if;
  new.d := jsonb_set(new.d, '{funcoes}', novas);
  return new;
end $$;
revoke execute on function public.escalas_midia_fixos() from public, anon, authenticated;
create or replace trigger escalas_midia_fixos before insert or update on public.escalas
  for each row execute function public.escalas_midia_fixos();

-- ---------- Checklist da Mídia (08/11/2026) ----------
-- ---------- 1) Extra Mídia ----------
alter table public.pessoas add column if not exists midia boolean not null default false;
alter table public.convites add column if not exists midia boolean not null default false;

create or replace function public.tem_midia() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select papel = 'admin' or midia from pessoas where id = auth.uid() and status = 'aprovado' and not banco), false)
$$;
grant execute on function public.tem_midia() to authenticated;

create or replace function public.hoje_sp() returns text
language sql stable set search_path = '' as $$
  select to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM-DD')
$$;

-- Convite por e-mail também leva o extra Mídia.
create or replace function cadastro_auto() returns trigger
language plpgsql security definer set search_path = public as $$
declare r pessoas_referencia; c convites; w text := right(regexp_replace(new.whatsapp, '\D', '', 'g'), 11);
  email_login text := (select lower(trim(u.email)) from auth.users u where u.id = new.id);
begin
  if exists (select 1 from pessoas where id = new.id) then return new; end if;
  select * into c from convites cv where cv.email = email_login;
  if found then
    insert into pessoas (id, email, nome, apelido, whatsapp, conexao, papel, gestao, ministro, avisos, escala, banco, midia, status)
    values (new.id, email_login, new.nome, coalesce(new.apelido,''), new.whatsapp, coalesce(c.conexao, new.conexao), c.papel,
            c.gestao, c.ministro, c.avisos, c.escala, c.banco, c.midia, 'aprovado');
    delete from convites cv where cv.email = email_login;
    insert into historico (acao, tipo, resumo, por, por_nome)
      values ('criou', 'config', 'Aprovado pelo convite por e-mail: '||coalesce(nullif(new.apelido,''), split_part(trim(new.nome),' ',1)), new.id, 'Sistema');
    return new;
  end if;
  if length(w) < 10 then return new; end if;
  select * into r from pessoas_referencia
   where right(regexp_replace(coalesce(d->>'whatsapp',''), '\D', '', 'g'), 11) = w
     and coalesce(d->>'papel','') in ('lider','auxiliar','organizacao','leitura')
     and d->>'usado_por' is null
   limit 1;
  if not found then return new; end if;
  insert into pessoas (id, email, nome, apelido, whatsapp, conexao, papel, gestao, ministro, avisos, escala, status, banco)
  values (new.id, coalesce(email_login, new.email), new.nome, coalesce(nullif(new.apelido,''), r.d->>'apelido', ''), new.whatsapp,
          r.d->>'conexao', r.d->>'papel',
          coalesce((r.d->>'gestao')::boolean,false), coalesce((r.d->>'ministro')::boolean,false),
          coalesce((r.d->>'avisos')::boolean,false), coalesce((r.d->>'escala')::boolean,false), 'aprovado', false);
  update pessoas_referencia set d = d || jsonb_build_object('usado_por', new.id) where id_antigo = r.id_antigo;
  insert into historico (acao, tipo, resumo, por, por_nome)
    values ('criou', 'config', 'Aprovado automaticamente (painel antigo): '||coalesce(nullif(new.apelido,''), split_part(trim(new.nome),' ',1)), new.id, 'Sistema');
  return new;
end $$;
revoke execute on function cadastro_auto() from public, anon, authenticated;

-- ---------- 2) Funções da Mídia na escala ----------
update public.config c set d = jsonb_set(c.d, '{areas}', (
    select jsonb_agg(case when x->>'id' = 'midia' then x || jsonb_build_object('funcoes', '[
      {"nome":"Projeção","vagas":1},{"nome":"Transmissão","vagas":1},{"nome":"Câmera","vagas":1},{"nome":"Storymaker","vagas":1},
      {"nome":"Apoio 1","vagas":1},{"nome":"Apoio 2","vagas":1}]'::jsonb) else x end order by ord)
    from jsonb_array_elements(c.d->'areas') with ordinality t(x, ord)))
  || '{"midiaFixos":{"Apoio 1":"Pedro Morais","Apoio 2":"Augusto Cantuaria"}}'::jsonb
 where c.id = 'geral';

-- Nome escrito na escala é a pessoa fixa? (igual, ou só o primeiro nome dela)
create or replace function public.midia_eh_fixo(n text, fixo text) returns boolean
language sql immutable set search_path = public as $$
  select norm_nome(n) <> '' and (norm_nome(n) = norm_nome(fixo) or norm_nome(n) = split_part(norm_nome(fixo), ' ', 1))
$$;

-- Escala antiga (lista única de nomes) → funções: fixos nos Apoios; os demais, em ordem, em Projeção, Transmissão e Câmera.
create or replace function public.midia_distribuir(lista jsonb, fixos jsonb) returns jsonb
language plpgsql immutable set search_path = public as $$
declare n text; resto text[] := '{}'; a1 jsonb := '[]'; a2 jsonb := '[]'; f1 text := fixos->>'Apoio 1'; f2 text := fixos->>'Apoio 2';
  proj jsonb := '[]'; trans jsonb := '[]'; cam jsonb := '[]';
begin
  for n in select jsonb_array_elements_text(coalesce(lista, '[]')) loop
    if trim(n) = '' then continue; end if;
    if f1 is not null and midia_eh_fixo(n, f1) and jsonb_array_length(a1) = 0 then a1 := jsonb_build_array(f1);
    elsif f2 is not null and midia_eh_fixo(n, f2) and jsonb_array_length(a2) = 0 then a2 := jsonb_build_array(f2);
    else resto := resto || n; end if;
  end loop;
  if array_length(resto, 1) >= 1 then proj := jsonb_build_array(resto[1]); end if;
  if array_length(resto, 1) >= 2 then trans := jsonb_build_array(resto[2]); end if;
  if array_length(resto, 1) >= 3 then cam := to_jsonb(resto[3:]); end if;
  return jsonb_build_array(
    jsonb_build_object('nome','Projeção','pessoas',proj), jsonb_build_object('nome','Transmissão','pessoas',trans),
    jsonb_build_object('nome','Câmera','pessoas',cam), jsonb_build_object('nome','Apoio 1','pessoas',a1),
    jsonb_build_object('nome','Apoio 2','pessoas',a2));
end $$;

-- Gatilho da Mídia (substitui o de 08/11 que só acrescentava nomes):
-- converte escala antiga, garante as 6 funções (Storymaker desde 12/11/2026) e preenche Apoio 1/2 com o padrão quando estiverem vazios.
create or replace function public.escalas_midia_fixos() returns trigger
language plpgsql security definer set search_path = public as $$
declare fixos jsonb; funcs jsonb; todos jsonb := '[]'; f jsonb; k text; nomes text[] := array['Projeção','Transmissão','Câmera','Storymaker','Apoio 1','Apoio 2'];
  saida jsonb := '[]'; g jsonb; extra jsonb := '[]';
begin
  if coalesce(new.d->>'area', '') <> 'midia' then return new; end if;
  fixos := (select d->'midiaFixos' from config where id = 'geral');
  if fixos is null or jsonb_typeof(fixos) <> 'object' then fixos := '{"Apoio 1":"Pedro Morais","Apoio 2":"Augusto Cantuaria"}'; end if;
  funcs := case when jsonb_typeof(new.d->'funcoes') = 'array' then new.d->'funcoes' else '[]' end;
  -- Formato antigo: uma função "Mídia" com todos os nomes.
  if exists (select 1 from jsonb_array_elements(funcs) x where norm_nome(x->>'nome') = 'midia') then
    for f in select * from jsonb_array_elements(funcs) loop todos := todos || coalesce(f->'pessoas', '[]'); end loop;
    funcs := midia_distribuir(todos, fixos);
  end if;
  -- As 6 funções, na ordem; outras funções que vierem (inesperadas) ficam no fim.
  foreach k in array nomes loop
    g := (select x from jsonb_array_elements(funcs) x where norm_nome(x->>'nome') = norm_nome(k) limit 1);
    if g is null then g := jsonb_build_object('nome', k, 'pessoas', '[]'::jsonb); end if;
    g := jsonb_set(g, '{nome}', to_jsonb(k));
    if fixos ? k and (jsonb_typeof(g->'pessoas') <> 'array' or not exists (select 1 from jsonb_array_elements_text(g->'pessoas') p where trim(p) <> '')) then
      g := jsonb_set(g, '{pessoas}', jsonb_build_array(fixos->>k));
    end if;
    saida := saida || g;
  end loop;
  select coalesce(jsonb_agg(x), '[]') into extra from jsonb_array_elements(funcs) x where not (norm_nome(x->>'nome') = any (array(select norm_nome(u) from unnest(nomes) u)));
  new.d := jsonb_set(new.d, '{funcoes}', saida || extra);
  return new;
end $$;
revoke execute on function public.escalas_midia_fixos() from public, anon, authenticated;
create or replace trigger escalas_midia_fixos before insert or update on public.escalas
  for each row execute function public.escalas_midia_fixos();

-- ---------- 3) Itens do checklist ----------
create table if not exists public.checklist_itens (
  id uuid primary key default gen_random_uuid(),
  funcao text not null,
  bloco text not null,
  ordem numeric not null,
  texto text not null check (char_length(texto) between 1 and 300),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
alter table public.checklist_itens enable row level security;
grant select, insert, update on public.checklist_itens to authenticated;
revoke all on public.checklist_itens from anon;
drop policy if exists ckl_itens_ler on public.checklist_itens;
create policy ckl_itens_ler on public.checklist_itens for select to authenticated using (public.tem_midia());
drop policy if exists ckl_itens_admin on public.checklist_itens;
create policy ckl_itens_admin on public.checklist_itens for all to authenticated using (is_admin()) with check (is_admin());
drop policy if exists status_banco_inserir on public.checklist_itens;
create policy status_banco_inserir on public.checklist_itens as restrictive for insert to authenticated with check (public.sessao_pode_escrever());
drop policy if exists status_banco_editar on public.checklist_itens;
create policy status_banco_editar on public.checklist_itens as restrictive for update to authenticated using (public.sessao_pode_escrever()) with check (public.sessao_pode_escrever());

insert into public.checklist_itens (funcao, bloco, ordem, texto)
select 'Projeção', b, o, t from (values
  ('Bloco 1 – Backgrounds', 10, 'Wallpaper (tela de descanso)'),
  ('Bloco 1 – Backgrounds', 20, 'Fundo da letra das músicas'),
  ('Bloco 1 – Backgrounds', 30, 'QR Code do Tempo de Generosidade'),
  ('Bloco 1 – Backgrounds', 40, 'Wallpaper da Bíblia'),
  ('Bloco 2 – Cronômetro', 50, 'Conferir se está no horário correto'),
  ('Bloco 3 – Vídeos (testar áudio e vídeo)', 60, 'Missão e Visão'),
  ('Bloco 3 – Vídeos (testar áudio e vídeo)', 70, 'Missão de Deus'),
  ('Bloco 3 – Vídeos (testar áudio e vídeo)', 80, 'Tempo de Generosidade'),
  ('Bloco 3 – Vídeos (testar áudio e vídeo)', 90, 'Mídias da ministração (se houver)'),
  ('Bloco 4 – Louvor', 100, 'Adicionar os louvores do dia'),
  ('Bloco 4 – Louvor', 110, 'Conferir a letra de cada música junto com o ministro de louvor'),
  ('Bloco 5 – Abertura', 120, 'Verificar o versículo de abertura do culto'),
  ('Bloco 6 – Ministração', 130, 'Conferir os slides (enquadramento, escrita, referências e imagens)'),
  ('Bloco 7 – Momento de Conexão (antes de iniciar o culto)', 140, 'Música ambiente tocando'),
  ('Bloco 7 – Momento de Conexão (antes de iniciar o culto)', 150, 'Cronômetro na tela')
) v(b, o, t)
where not exists (select 1 from public.checklist_itens where funcao = 'Projeção');

-- ---------- 4) Marcações ----------
create table if not exists public.checklist_marcas (
  data text not null,
  culto text not null,
  item uuid not null references public.checklist_itens(id),
  funcao text not null default '',
  texto text not null default '',
  por uuid default auth.uid(),
  por_nome text not null default '',
  em timestamptz not null default now(),
  primary key (data, culto, item)
);
alter table public.checklist_marcas enable row level security;
grant select, insert, delete on public.checklist_marcas to authenticated;
revoke all on public.checklist_marcas from anon;

-- Nome escrito na escala é esta pessoa? (apelido igual, nome completo igual, ou nome e sobrenome contidos no nome completo)
create or replace function public.midia_nome_bate(escrito text, apelido text, nome text) returns boolean
language sql immutable set search_path = public as $$
  select norm_nome(escrito) <> '' and (
       (norm_nome(apelido) <> '' and norm_nome(escrito) = norm_nome(apelido))
    or norm_nome(escrito) = norm_nome(nome)
    or nome_bate(escrito, apelido, nome))
$$;

-- A pessoa logada está escalada na Mídia neste culto, nesta função?
create or replace function public.midia_escalado(p_data text, p_culto text, p_funcao text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from pessoas p
      join escalas e on e.area = 'midia' and e.data = p_data and e.culto = p_culto
      cross join lateral jsonb_array_elements(case when jsonb_typeof(e.d->'funcoes') = 'array' then e.d->'funcoes' else '[]' end) f
      cross join lateral jsonb_array_elements_text(case when jsonb_typeof(f->'pessoas') = 'array' then f->'pessoas' else '[]' end) n
     where p.id = auth.uid() and p.status = 'aprovado' and not p.banco and (p.midia or p.papel = 'admin')
       and norm_nome(f->>'nome') = norm_nome(p_funcao)
       and midia_nome_bate(n, p.apelido, p.nome))
$$;
grant execute on function public.midia_escalado(text, text, text) to authenticated;

create or replace function public.checklist_marca_guarda() returns trigger
language plpgsql security definer set search_path = public as $$
declare i checklist_itens;
begin
  select * into i from checklist_itens where id = new.item;
  new.funcao := coalesce(i.funcao, ''); new.texto := coalesce(i.texto, '');
  new.por := auth.uid(); new.por_nome := notif_nome(auth.uid()); new.em := now();
  return new;
end $$;
revoke execute on function public.checklist_marca_guarda() from public, anon, authenticated;
drop trigger if exists checklist_marca_guarda on public.checklist_marcas;
create trigger checklist_marca_guarda before insert on public.checklist_marcas
  for each row execute function public.checklist_marca_guarda();

-- Histórico: quem marcou / desmarcou e quando.
create or replace function public.checklist_marca_log() returns trigger
language plpgsql security definer set search_path = public as $$
declare r checklist_marcas;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  insert into historico (acao, tipo, resumo, por, por_nome)
  values (case when tg_op = 'DELETE' then 'excluiu' else 'criou' end, 'checklist',
    'Checklist da Mídia '||to_char(r.data::date, 'DD/MM')||' · '||r.culto||' · '||r.funcao||': '
      ||case when tg_op = 'DELETE' then 'desmarcou' else 'marcou' end||' "'||r.texto||'"'
      ||case when tg_op = 'DELETE' and r.por is distinct from auth.uid() then ' (marcado por '||r.por_nome||')' else '' end,
    auth.uid(), notif_nome(auth.uid()));
  return null;
end $$;
revoke execute on function public.checklist_marca_log() from public, anon, authenticated;
drop trigger if exists checklist_marca_log on public.checklist_marcas;
create trigger checklist_marca_log after insert or delete on public.checklist_marcas
  for each row execute function public.checklist_marca_log();

drop policy if exists ckl_marcas_ler on public.checklist_marcas;
create policy ckl_marcas_ler on public.checklist_marcas for select to authenticated using (public.tem_midia());
drop policy if exists ckl_marcas_marcar on public.checklist_marcas;
create policy ckl_marcas_marcar on public.checklist_marcas for insert to authenticated
  with check (is_admin() or (public.tem_midia() and data = public.hoje_sp()
    and public.midia_escalado(data, culto, (select i.funcao from checklist_itens i where i.id = item and i.ativo))));
drop policy if exists ckl_marcas_desmarcar on public.checklist_marcas;
create policy ckl_marcas_desmarcar on public.checklist_marcas for delete to authenticated
  using (is_admin()); -- 08/11: desmarcar é só do administrador
drop policy if exists status_banco_inserir on public.checklist_marcas;
create policy status_banco_inserir on public.checklist_marcas as restrictive for insert to authenticated with check (public.sessao_pode_escrever());
drop policy if exists status_banco_apagar on public.checklist_marcas;
create policy status_banco_apagar on public.checklist_marcas as restrictive for delete to authenticated using (public.sessao_pode_escrever());

-- Tempo real (marcações aparecem em todos os aparelhos).
do $$ begin
  begin alter publication supabase_realtime add table public.checklist_marcas; exception when others then null; end;
  begin alter publication supabase_realtime add table public.checklist_itens; exception when others then null; end;
end $$;

-- ---------- Conversão das escalas de Mídia já cadastradas (mantém todos os nomes) ----------
update public.escalas set d = d where area = 'midia';

-- ---------- Checklist único "Apoio" (Apoio 1 e Apoio 2) (08/11/2026) ----------
create or replace function public.midia_escalado(p_data text, p_culto text, p_funcao text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from pessoas p
      join escalas e on e.area = 'midia' and e.data = p_data and e.culto = p_culto
      cross join lateral jsonb_array_elements(case when jsonb_typeof(e.d->'funcoes') = 'array' then e.d->'funcoes' else '[]' end) f
      cross join lateral jsonb_array_elements_text(case when jsonb_typeof(f->'pessoas') = 'array' then f->'pessoas' else '[]' end) n
     where p.id = auth.uid() and p.status = 'aprovado' and not p.banco and (p.midia or p.papel = 'admin')
       and (norm_nome(f->>'nome') = norm_nome(p_funcao)
            or (norm_nome(p_funcao) = norm_nome('Apoio')
                and norm_nome(f->>'nome') in (norm_nome('Apoio 1'), norm_nome('Apoio 2'))))
       and midia_nome_bate(n, p.apelido, p.nome))
$$;

insert into public.checklist_itens (funcao, bloco, ordem, texto)
select 'Apoio', b, o, t from (values
  ('Bloco 1 – Luzes da plataforma', 10, 'Luz amarela direcionada à plataforma'),
  ('Bloco 1 – Luzes da plataforma', 20, 'Canhão branco direcionado à plataforma'),
  ('Bloco 2 – Luzes da mídia', 30, 'Teto – esquerda'),
  ('Bloco 2 – Luzes da mídia', 40, 'Teto – direita'),
  ('Bloco 3 – Intercessão', 50, 'Luzes azuis da intercessão')
) v(b, o, t)
where not exists (select 1 from public.checklist_itens where funcao = 'Apoio');

-- ---------- Cadastro com campos obrigatórios e novas funções (08/11/2026) ----------
alter table public.pessoas drop constraint if exists pessoas_papel_check;
alter table public.pessoas add constraint pessoas_papel_check
  check (papel in ('admin','lider','auxiliar','organizacao','leitura','midia','louvor','coro'));
alter table public.convites drop constraint if exists convites_papel_check;
alter table public.convites add constraint convites_papel_check
  check (papel in ('admin','lider','auxiliar','organizacao','leitura','midia','louvor','coro'));
alter table public.cadastros drop constraint if exists cadastros_papel_check;
alter table public.cadastros add constraint cadastros_papel_check
  check (papel in ('lider','auxiliar','organizacao','leitura','midia','louvor','coro'));

-- Validação do cadastro (vale para cadastros novos e alterados; os antigos ficam como estão).
create or replace function public.cadastros_valida() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.nome := trim(coalesce(new.nome, '')); new.email := lower(trim(coalesce(new.email, ''))); new.whatsapp := trim(coalesce(new.whatsapp, ''));
  if new.nome = '' then raise exception 'Preencha o nome completo.' using errcode = '23514'; end if;
  if new.email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Informe um e-mail válido.' using errcode = '23514'; end if;
  if length(regexp_replace(new.whatsapp, '\D', '', 'g')) < 10 then raise exception 'Informe o WhatsApp com DDD.' using errcode = '23514'; end if;
  if not exists (select 1 from config c, jsonb_array_elements(c.d->'conexoes') x where c.id = 'geral' and x->>'id' = new.conexao) then
    raise exception 'Escolha a conexão.' using errcode = '23514'; end if;
  if new.papel is null then raise exception 'Escolha a função na igreja.' using errcode = '23514'; end if;
  return new;
end $$;
revoke execute on function public.cadastros_valida() from public, anon, authenticated;
create or replace trigger cadastros_valida before insert or update on public.cadastros
  for each row execute function public.cadastros_valida();

-- Função Mídia liga o extra Mídia (na aprovação, no convite ou em qualquer alteração).
create or replace function public.pessoas_papel_midia() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.papel = 'midia' then new.midia := true; end if;
  return new;
end $$;
revoke execute on function public.pessoas_papel_midia() from public, anon, authenticated;
create or replace trigger pessoas_papel_midia before insert or update on public.pessoas
  for each row execute function public.pessoas_papel_midia();

-- ---------- Checklist: destaque e orações inicial/final (08/11/2026) ----------
alter table public.checklist_itens add column if not exists destaque boolean not null default false;

insert into public.checklist_itens (funcao, bloco, ordem, texto, destaque)
select f, b, o, t, true
  from (values ('Projeção'), ('Transmissão'), ('Câmera'), ('Apoio')) fs(f)
  cross join (values ('Início', 0, 'Oração inicial'), ('Encerramento', 1000, 'Oração final')) it(b, o, t)
 where not exists (select 1 from public.checklist_itens x where x.funcao = fs.f and x.texto = it.t);

-- ---------- Check-in e Checklist amarrados (09/11/2026) ----------

create or replace function public.checkin_escalado(p_data text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
      from pessoas p
      join escalas e on e.area = 'staff' and e.data = p_data
      cross join lateral jsonb_array_elements(case when jsonb_typeof(e.d->'funcoes') = 'array' then e.d->'funcoes' else '[]' end) f
      cross join lateral jsonb_array_elements_text(case when jsonb_typeof(f->'pessoas') = 'array' then f->'pessoas' else '[]' end) n
     where p.id = auth.uid() and p.status = 'aprovado' and not p.banco
       and p.papel in ('admin','lider','auxiliar','organizacao')
       and norm_nome(f->>'nome') in (norm_nome('Check-in'), norm_nome('Gestão de culto'))
       and p_data between to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM-DD')
                      and to_char((now() at time zone 'America/Sao_Paulo') + interval '6 days', 'YYYY-MM-DD')
       and nome_bate(n, p.apelido, p.nome))
$$;

create or replace function public.eh_organizacao() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from pessoas where id = auth.uid() and status = 'aprovado' and not banco and papel = 'organizacao')
$$;
grant execute on function public.eh_organizacao() to authenticated;

drop policy if exists ck_organizacao on public.checkin_marcas;
create policy ck_organizacao on public.checkin_marcas for all to authenticated
  using (public.eh_organizacao()) with check (public.eh_organizacao());

create or replace function public.fez_checkin(p_data text, p_culto text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from checkin_marcas cm join pessoas p on p.id = auth.uid()
     where cm.data = p_data and cm.culto = p_culto and cm.ci
       and midia_nome_bate(coalesce(nullif(cm.nome,''), cm.escalado), p.apelido, p.nome))
$$;
revoke execute on function public.fez_checkin(text, text) from public, anon;
grant execute on function public.fez_checkin(text, text) to authenticated;

drop policy if exists ckl_marcas_marcar on public.checklist_marcas;
create policy ckl_marcas_marcar on public.checklist_marcas for insert to authenticated
  with check (is_admin() or (public.tem_midia() and data = public.hoje_sp()
    and public.midia_escalado(data, culto, (select i.funcao from checklist_itens i where i.id = item and i.ativo))
    and public.fez_checkin(data, culto)));

-- ---------- Check-in: retirada e devolução de itens (09/11/2026) ----------
alter table public.checkin_marcas add column if not exists itens jsonb not null default '[]'::jsonb;

-- Quem acessa a aba Check-in (mesma regra das políticas de checkin_marcas): admin/Gestão, Organização,
-- ou escalado no Staff (Check-in / Gestão de culto) em algum culto de hoje até daqui a 6 dias.
create or replace function public.acessa_checkin() returns boolean
language sql stable security definer set search_path = public as $$
  select tem_gestao() or eh_organizacao() or exists (
    select 1 from generate_series(0, 6) g
     where checkin_escalado(to_char((now() at time zone 'America/Sao_Paulo')::date + g, 'YYYY-MM-DD')))
$$;
grant execute on function public.acessa_checkin() to authenticated;

create table if not exists public.checkin_itens (
  nome text primary key check (char_length(trim(nome)) between 1 and 60),
  estoque int check (estoque is null or estoque >= 0),
  ativo boolean not null default true,
  ordem int not null default 100,
  criado_em timestamptz not null default now()
);
alter table public.checkin_itens enable row level security;
grant select, insert, update on public.checkin_itens to authenticated;
revoke all on public.checkin_itens from anon;
drop policy if exists cki_ler on public.checkin_itens;
create policy cki_ler on public.checkin_itens for select to authenticated using (public.acessa_checkin());
drop policy if exists cki_incluir on public.checkin_itens;
create policy cki_incluir on public.checkin_itens for insert to authenticated with check (public.tem_gestao());
drop policy if exists cki_editar on public.checkin_itens;
create policy cki_editar on public.checkin_itens for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists status_banco_inserir on public.checkin_itens;
create policy status_banco_inserir on public.checkin_itens as restrictive for insert to authenticated with check (public.sessao_pode_escrever());
drop policy if exists status_banco_editar on public.checkin_itens;
create policy status_banco_editar on public.checkin_itens as restrictive for update to authenticated using (public.sessao_pode_escrever()) with check (public.sessao_pode_escrever());

insert into public.checkin_itens (nome, estoque, ordem) values
  ('Crachá', null, 10), ('Colete', null, 20), ('Rádio', 6, 30), ('Bastão de luz', null, 40), ('Guarda-chuva', null, 50)
on conflict (nome) do nothing;

update public.config set d = d || '{"checkinPadrao":[{"area":"*","funcao":"*","itens":["Crachá"]},{"area":"direcao","funcao":"Estacionamento","itens":["Crachá","Colete"]}]}'::jsonb
 where id = 'geral' and not (d ? 'checkinPadrao');

do $$ begin
  begin alter publication supabase_realtime add table public.checkin_itens; exception when others then null; end;
end $$;

-- ---------- Checklist do Apoio: mochila após a Oração final (09/11/2026) ----------
insert into public.checklist_itens (funcao, bloco, ordem, texto)
select 'Apoio', 'Após a oração final', o, t from (values (1010, 'Conferir mochila: iPhone, carregador, microfones e notebook'), (1020, 'Entregar mochila')) v(o, t)
where not exists (select 1 from public.checklist_itens where funcao = 'Apoio' and texto = v.t);

-- ---------- Trocar escalado pelo check-in (09/11/2026) ----------
create or replace function public.trocar_escalado(p_escala_id text, p_funcao_atual text, p_nome_atual text, p_nome_novo text default null, p_funcao_nova text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e escalas; fs jsonb; novo text; fn_nova text; i int; achou boolean := false; idx_nova int;
begin
  select * into e from escalas where id = p_escala_id;
  if not found then raise exception 'Escala não encontrada.'; end if;
  if not (is_admin() or tem_gestao() or eh_organizacao() or checkin_escalado(e.data)) then
    raise exception 'Sem permissão para alterar esta escala.';
  end if;
  if e.data < hoje_sp() or e.data > to_char((now() at time zone 'America/Sao_Paulo') + interval '6 days', 'YYYY-MM-DD') then
    raise exception 'Só dá para trocar pelo check-in escalas desta semana.';
  end if;
  novo := nullif(trim(coalesce(p_nome_novo, p_nome_atual)), '');
  fn_nova := coalesce(nullif(trim(p_funcao_nova), ''), p_funcao_atual);
  if novo is null then raise exception 'Informe o nome.'; end if;
  fs := coalesce(e.d->'funcoes', '[]'::jsonb);
  -- tira a pessoa da função atual (primeira ocorrência)
  for i in 0 .. jsonb_array_length(fs) - 1 loop
    if fs->i->>'nome' = p_funcao_atual then
      if (fs->i->'pessoas') ? p_nome_atual then
        fs := jsonb_set(fs, array[i::text, 'pessoas'],
          coalesce((select jsonb_agg(x) from jsonb_array_elements_text(fs->i->'pessoas') with ordinality t(x, o)
                     where not (x = p_nome_atual and o = (select min(o2) from jsonb_array_elements_text(fs->i->'pessoas') with ordinality t2(x2, o2) where x2 = p_nome_atual))), '[]'::jsonb));
        achou := true;
      end if;
      exit;
    end if;
  end loop;
  if not achou then raise exception 'Pessoa não encontrada nessa função.'; end if;
  -- coloca na função nova (cria a função na escala se ainda não existir)
  idx_nova := null;
  for i in 0 .. jsonb_array_length(fs) - 1 loop
    if fs->i->>'nome' = fn_nova then idx_nova := i; exit; end if;
  end loop;
  if idx_nova is null then
    fs := fs || jsonb_build_array(jsonb_build_object('nome', fn_nova, 'pessoas', jsonb_build_array(novo)));
  else
    fs := jsonb_set(fs, array[idx_nova::text, 'pessoas'], coalesce(fs->idx_nova->'pessoas', '[]'::jsonb) || to_jsonb(novo));
  end if;
  update escalas set d = jsonb_set(d, '{funcoes}', fs) where id = p_escala_id;
  insert into historico (acao, tipo, resumo, antes, depois)
  values ('editou', 'escala',
    'Check-in: '||p_nome_atual||' ('||p_funcao_atual||') → '||novo||' ('||fn_nova||') · '||e.data||' '||e.culto||' · '||e.area,
    jsonb_build_object('nome', p_nome_atual, 'funcao', p_funcao_atual),
    jsonb_build_object('nome', novo, 'funcao', fn_nova));
  return fs;
end $$;
grant execute on function public.trocar_escalado(text, text, text, text, text) to authenticated;

-- ---------- Checklist da Mídia: itens de porcentagem (10/11/2026) ----------
alter table public.checklist_itens add column if not exists tipo text not null default 'check';
do $$ begin
  alter table public.checklist_itens add constraint checklist_itens_tipo_check check (tipo in ('check','percentual'));
exception when duplicate_object then null; end $$;
alter table public.checklist_marcas add column if not exists valor int;
do $$ begin
  alter table public.checklist_marcas add constraint checklist_marcas_valor_check check (valor >= 0 and valor <= 100);
exception when duplicate_object then null; end $$;

-- Item de porcentagem exige o valor; item de caixinha não guarda valor.
create or replace function public.checklist_valor_guarda() returns trigger
language plpgsql security definer set search_path = public as $$
declare t text := (select tipo from checklist_itens where id = new.item);
begin
  if t = 'percentual' and new.valor is null then raise exception 'Informe a porcentagem da bateria (0 a 100).'; end if;
  if coalesce(t,'check') <> 'percentual' then new.valor := null; end if;
  return new;
end $$;
revoke execute on function public.checklist_valor_guarda() from public, anon, authenticated;
drop trigger if exists checklist_valor_guarda on public.checklist_marcas;
create trigger checklist_valor_guarda before insert or update on public.checklist_marcas
  for each row execute function public.checklist_valor_guarda();

-- Histórico com o valor (ex.: marcou "Bateria ao retirar (%)" = 85%).
create or replace function public.checklist_marca_log() returns trigger
language plpgsql security definer set search_path = public as $$
declare r checklist_marcas;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  insert into historico (acao, tipo, resumo, por, por_nome)
  values (case when tg_op = 'DELETE' then 'excluiu' else 'criou' end, 'checklist',
    'Checklist da Mídia '||to_char(r.data::date, 'DD/MM')||' · '||r.culto||' · '||r.funcao||': '
      ||case when tg_op = 'DELETE' then 'desmarcou' else 'marcou' end||' "'||r.texto||'"'
      ||case when r.valor is not null then ' = '||r.valor||'%' else '' end
      ||case when tg_op = 'DELETE' and r.por is distinct from auth.uid() then ' (marcado por '||r.por_nome||')' else '' end,
    auth.uid(), notif_nome(auth.uid()));
  return null;
end $$;

-- Itens de bateria do iPhone (Câmera).
insert into public.checklist_itens (funcao, bloco, ordem, texto, tipo)
select 'Câmera', 'Bloco 1 – iPhone', o, t, 'percentual' from (values (20, 'Bateria ao retirar (%)'), (25, 'Bateria ao devolver (%)')) v(o, t)
where not exists (select 1 from public.checklist_itens where funcao = 'Câmera' and texto = v.t);

-- ---------- Checklist do Apoio: Anotar os avisos (10/11/2026) ----------
insert into public.checklist_itens (funcao, bloco, ordem, texto, tipo)
select 'Apoio', 'Bloco 4 – Avisos', 60, 'Anotar os avisos', 'check'
where not exists (select 1 from public.checklist_itens where funcao = 'Apoio' and texto = 'Anotar os avisos');

-- ---------- Checklist da Projeção: Holyrics (10/11/2026) ----------
insert into public.checklist_itens (funcao, bloco, ordem, texto, tipo)
select 'Projeção', 'Bloco 8 – Holyrics', 160, 'Verificar os avisos pós-culto', 'check'
where not exists (select 1 from public.checklist_itens where funcao = 'Projeção' and texto = 'Verificar os avisos pós-culto');

-- ---------- Função Voluntário (10/11/2026) ----------
alter table public.pessoas drop constraint if exists pessoas_papel_check;
alter table public.pessoas add constraint pessoas_papel_check
  check (papel in ('admin','lider','auxiliar','organizacao','leitura','midia','louvor','coro','voluntario'));
alter table public.convites drop constraint if exists convites_papel_check;
alter table public.convites add constraint convites_papel_check
  check (papel in ('admin','lider','auxiliar','organizacao','leitura','midia','louvor','coro','voluntario'));
alter table public.cadastros drop constraint if exists cadastros_papel_check;
alter table public.cadastros add constraint cadastros_papel_check
  check (papel in ('lider','auxiliar','organizacao','leitura','midia','louvor','coro','voluntario'));

-- ---------- Mídia: função Storymaker (12/11/2026) ----------
-- Mídia passa a ter 6 funções: Projeção, Transmissão, Câmera, Storymaker, Apoio 1, Apoio 2.
-- (Aplicado no banco pelo Claude do chat; migração "midia_fixos_storymaker". Pode rodar de novo sem problema.)

-- 1) Config: Storymaker (1 vaga) logo depois de Câmera.
update public.config c set d = jsonb_set(c.d, '{areas}', (
    select jsonb_agg(case when x->>'id' = 'midia' and not (x->'funcoes' @> '[{"nome":"Storymaker"}]') then
      x || jsonb_build_object('funcoes', (
        select jsonb_agg(f order by o) from (
          select f, o::numeric as o from jsonb_array_elements(x->'funcoes') with ordinality t(f, o)
          union all
          select '{"nome":"Storymaker","vagas":1}'::jsonb,
                 coalesce((select o from jsonb_array_elements(x->'funcoes') with ordinality t(f, o) where f->>'nome' = 'Câmera'), 0) + 0.5
        ) u))
      else x end order by ord)
    from jsonb_array_elements(c.d->'areas') with ordinality t(x, ord)))
 where c.id = 'geral';

-- 2) Gatilho da Mídia: a lista "nomes" inclui Storymaker depois de Câmera
--    (ver escalas_midia_fixos() no schema.sql — array['Projeção','Transmissão','Câmera','Storymaker','Apoio 1','Apoio 2']).

-- 3) Escalas de Mídia já gravadas: função Storymaker vazia logo depois de Câmera.
update public.escalas e set d = jsonb_set(e.d, '{funcoes}', (
    select jsonb_agg(f order by o) from (
      select f, o::numeric as o from jsonb_array_elements(e.d->'funcoes') with ordinality t(f, o)
      union all
      select '{"nome":"Storymaker","pessoas":[]}'::jsonb,
             coalesce((select o from jsonb_array_elements(e.d->'funcoes') with ordinality t(f, o) where f->>'nome' = 'Câmera'), 0) + 0.5
    ) u))
 where e.area = 'midia' and jsonb_typeof(e.d->'funcoes') = 'array'
   and not (e.d->'funcoes' @> '[{"nome":"Storymaker"}]');

-- 4) Checklist: itens do iPhone/celular/microfone copiados da Câmera para o Storymaker;
--    na Câmera ficam ativos só "Oração inicial" e "Oração final" até definirmos o checklist da câmera.
insert into public.checklist_itens (funcao, bloco, ordem, texto, ativo, destaque, tipo)
select 'Storymaker', bloco, ordem, texto, true, destaque, tipo
  from public.checklist_itens c
 where c.funcao = 'Câmera'
   and not exists (select 1 from public.checklist_itens s where s.funcao = 'Storymaker' and s.texto = c.texto);
update public.checklist_itens set ativo = false
 where funcao = 'Câmera' and texto not in ('Oração inicial', 'Oração final') and ativo;

-- ---------- Check-in do Storymaker: iPhone e Microfone de lapela (12/11/2026) ----------
-- Itens novos no estoque do check-in: 1 iPhone e 2 microfones de lapela.
insert into public.checkin_itens (nome, estoque, ativo, ordem) values
  ('iPhone', 1, true, 60), ('Microfone de lapela', 2, true, 70)
on conflict (nome) do update set ativo = true, estoque = excluded.estoque;
-- Regra padrão: quem está escalado no Storymaker retira Crachá, iPhone e Microfone de lapela.
update public.config c set d = jsonb_set(c.d, '{checkinPadrao}',
    coalesce((select jsonb_agg(r) from jsonb_array_elements(c.d->'checkinPadrao') r
               where not (r->>'area' = 'midia' and r->>'funcao' = 'Storymaker')), '[]'::jsonb)
    || '[{"area":"midia","funcao":"Storymaker","itens":["Crachá","iPhone","Microfone de lapela"]}]'::jsonb)
 where c.id = 'geral';

-- ---------- Contas duplicadas (12/11/2026) ----------
-- Quem entra com outra conta (ex.: iCloud com senha e depois Google/Gmail) vira um usuário novo e cai no cadastro de novo.
-- 1) conta_do_whatsapp: no cadastro, avisa se o WhatsApp já está em outra conta (mostra só o e-mail mascarado e como entra).
create or replace function public.conta_do_whatsapp(p_whats text)
returns table(email text, provedor text)
language plpgsql stable security definer set search_path = public, auth as $$
declare w text := right(regexp_replace(coalesce(p_whats,''), '\D', '', 'g'), 11);
begin
  if auth.uid() is null or length(w) < 10 then return; end if;
  return query
  select regexp_replace(u.email, '^(.{2})[^@]*(@.*)$', '\1•••\2')::text,
         (case when u.raw_app_meta_data->'providers' ? 'google' and not (u.raw_app_meta_data->'providers' ? 'email') then 'google'
              when u.raw_app_meta_data->'providers' ? 'google' then 'ambos' else 'email' end)::text
    from (select id, whatsapp, 1 as pri from pessoas where status in ('aprovado','pendente')
          union all select id, whatsapp, 2 from cadastros) x
    join auth.users u on u.id = x.id
   where x.id <> auth.uid() and right(regexp_replace(x.whatsapp, '\D', '', 'g'), 11) = w
   order by x.pri, u.last_sign_in_at desc nulls last
   limit 1;
end $$;
revoke execute on function public.conta_do_whatsapp(text) from public, anon;
grant execute on function public.conta_do_whatsapp(text) to authenticated;

-- 2) transferir_pessoa (só admin): passa nome, WhatsApp, função, conexão e extras da conta antiga para a nova
--    (que já entrou no painel). A nova fica aprovada; a antiga fica "removido". O histórico continua.
create or replace function public.transferir_pessoa(p_de uuid, p_para uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v pessoas;
begin
  if not is_admin() then raise exception 'só administradores'; end if;
  if p_de = p_para then raise exception 'contas iguais'; end if;
  select * into v from pessoas where id = p_de;
  if v.id is null then raise exception 'conta antiga sem cadastro'; end if;
  if not exists (select 1 from auth.users where id = p_para) then raise exception 'conta nova não existe'; end if;
  insert into pessoas (id, email, nome, apelido, whatsapp, conexao, papel, gestao, ministro, avisos, escala, midia, banco, status, aprovado_em)
  values (p_para, (select email from auth.users where id = p_para), v.nome, v.apelido, v.whatsapp, v.conexao, v.papel,
          v.gestao, v.ministro, v.avisos, v.escala, v.midia, v.banco, 'aprovado', now())
  on conflict (id) do update set nome = excluded.nome, apelido = excluded.apelido, whatsapp = excluded.whatsapp,
    conexao = excluded.conexao, papel = excluded.papel, gestao = excluded.gestao, ministro = excluded.ministro,
    avisos = excluded.avisos, escala = excluded.escala, midia = excluded.midia, banco = excluded.banco,
    status = 'aprovado', aprovado_em = now();
  delete from cadastros where id = p_para;
  update pessoas set status = 'removido' where id = p_de;
end $$;
revoke execute on function public.transferir_pessoa(uuid, uuid) from public, anon;
grant execute on function public.transferir_pessoa(uuid, uuid) to authenticated;

-- ---------- Check-in: itens padrão do Super Kids (13/11/2026) ----------
-- Regra da área Super Kids valendo para todas as funções (funcao "*"): Crachá, Avental, Pulseiras, Canetas.
-- Prioridade no painel: área + função > área + "*" > "*" + função > "*" + "*". As outras regras continuam.
update public.config set d = jsonb_set(d, '{checkinPadrao}', (
  select jsonb_agg(r) from (
    select r from jsonb_array_elements(coalesce(d->'checkinPadrao','[]'::jsonb)) r
     where not (r->>'funcao' = '*' and r->>'area' = (select x->>'id' from jsonb_array_elements(d->'areas') x where x->>'nome' ilike '%kids%' limit 1))
    union all
    select jsonb_build_object('area', (select x->>'id' from jsonb_array_elements(d->'areas') x where x->>'nome' ilike '%kids%' limit 1),
                              'funcao', '*', 'itens', '["Crachá","Avental","Pulseiras","Canetas"]'::jsonb)
  ) s)) where id = 'geral';

-- ---------- Quem marcou: checklist (confirmação do escalado) e check-in (check-in, entregue, devolvido) (13/11/2026) ----------

-- 1) Checklist: o admin pode marcar antes; quando o escalado também confere, o nome dele aparece junto.
alter table public.checklist_marcas add column if not exists confirmado_por uuid;
alter table public.checklist_marcas add column if not exists confirmado_nome text;
alter table public.checklist_marcas add column if not exists confirmado_em timestamptz;

create or replace function public.checklist_confirmar(p_data text, p_culto text, p_item uuid)
returns void language plpgsql security definer set search_path = public as $$
declare m checklist_marcas; fn text := (select funcao from checklist_itens where id = p_item and ativo);
begin
  if auth.uid() is null or not sessao_pode_escrever() then raise exception 'sem permissão'; end if;
  if not (tem_midia() and p_data = hoje_sp() and midia_escalado(p_data, p_culto, fn) and fez_checkin(p_data, p_culto)) then
    raise exception 'Só quem está escalado nesta função, no dia do culto e com check-in, confirma.'; end if;
  select * into m from checklist_marcas where data = p_data and culto = p_culto and item = p_item;
  if m.item is null then raise exception 'Item ainda não marcado.'; end if;
  if m.por = auth.uid() or m.confirmado_por is not null then return; end if;
  update checklist_marcas set confirmado_por = auth.uid(), confirmado_nome = notif_nome(auth.uid()), confirmado_em = now()
   where data = p_data and culto = p_culto and item = p_item;
  insert into historico (acao, tipo, resumo, por, por_nome)
  values ('editou', 'checklist', 'Checklist da Mídia '||to_char(p_data::date, 'DD/MM')||' · '||p_culto||' · '||m.funcao||': confirmou "'||m.texto||'" (marcado por '||m.por_nome||')',
          auth.uid(), notif_nome(auth.uid()));
end $$;
revoke execute on function public.checklist_confirmar(text, text, uuid) from public, anon;
grant execute on function public.checklist_confirmar(text, text, uuid) to authenticated;

-- 2) Check-in: quem marcou o check-in e quem marcou "Entregue"/"Devolvido" de cada item (com a hora).
--    Gravado pelo banco (não dá para escrever em nome de outro).
alter table public.checkin_marcas add column if not exists ci_nome text;
alter table public.checkin_marcas add column if not exists ci_em timestamptz;

create or replace function public.checkin_guarda() returns trigger
language plpgsql security definer set search_path = public as $$
declare quem text := notif_nome(auth.uid()); agora text := to_char(now(), 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
  novos jsonb := '[]'; it jsonb; ant jsonb;
begin
  new.por := auth.uid(); new.em := now();
  -- Check-in
  if not new.ci then new.ci_nome := null; new.ci_em := null;
  elsif tg_op = 'INSERT' or not old.ci then new.ci_nome := quem; new.ci_em := now();
  else new.ci_nome := old.ci_nome; new.ci_em := old.ci_em; end if;
  -- Itens: carimba quando "ret" (entregue) ou "dev" (devolvido) mudam; senão mantém o que já estava.
  for it in select * from jsonb_array_elements(case when jsonb_typeof(new.itens) = 'array' then new.itens else '[]' end) loop
    ant := case when tg_op = 'UPDATE' and jsonb_typeof(old.itens) = 'array'
                then (select x from jsonb_array_elements(old.itens) x where x->>'nome' = it->>'nome' limit 1) end;
    it := it - 'ret_nome' - 'ret_em' - 'dev_nome' - 'dev_em';
    if coalesce((it->>'ret')::int, 0) > 0 then
      if ant is not null and coalesce((ant->>'ret')::int, 0) = coalesce((it->>'ret')::int, 0) and ant ? 'ret_nome'
        then it := it || jsonb_build_object('ret_nome', ant->'ret_nome', 'ret_em', ant->'ret_em');
        else it := it || jsonb_build_object('ret_nome', quem, 'ret_em', agora); end if;
    end if;
    if coalesce((it->>'dev')::int, 0) > 0 then
      if ant is not null and coalesce((ant->>'dev')::int, 0) = coalesce((it->>'dev')::int, 0) and ant ? 'dev_nome'
        then it := it || jsonb_build_object('dev_nome', ant->'dev_nome', 'dev_em', ant->'dev_em');
        else it := it || jsonb_build_object('dev_nome', quem, 'dev_em', agora); end if;
    end if;
    novos := novos || it;
  end loop;
  new.itens := novos;
  return new;
end $$;

-- ---------- Culto extra com nome e horário próprios (14/11/2026) ----------
-- Campos opcionais na escala (d.cultoNome, d.hora): o painel mostra "Congresso de Homens "Desperta" · 20h"
-- no lugar de "Culto da noite · 18h30" em todas as telas. Sem os campos, vale o culto padrão.
-- Não precisa de mudança de tabela (ficam dentro de d). Dados do Congresso de Homens (18 a 21/11/2026):
update public.escalas set d = d || jsonb_build_object('cultoNome', 'Congresso de Homens "Desperta"', 'hora', '20h')
 where data between '2026-11-18' and '2026-11-21' and culto = 'noite' and d->>'obs' ilike 'Congresso de Homens%';

-- ---------- Lista de presença de eventos com vários dias (16/11/2026) ----------
-- Ex.: Congresso (18 a 21/11). Uma linha por pessoa; "dias" guarda as noites em que ela veio: {"2026-11-18": true, ...}.
-- Quem marca: os mesmos que acessam a aba Check-in (admin, Gestão, Organização, escalados no check-in).
create table if not exists public.presencas (
  lista text not null,
  id text not null,
  nome text not null check (char_length(trim(nome)) between 1 and 120),
  dias jsonb not null default '{}'::jsonb,
  por uuid,
  por_nome text,
  em timestamptz not null default now(),
  criado_em timestamptz not null default now(),
  primary key (lista, id)
);
alter table public.presencas enable row level security;
revoke all on public.presencas from anon;
grant select, insert, update, delete on public.presencas to authenticated;
drop policy if exists presencas_checkin on public.presencas;
create policy presencas_checkin on public.presencas for all to authenticated
  using (is_admin() or acessa_checkin()) with check (is_admin() or acessa_checkin());
drop policy if exists status_banco_inserir on public.presencas;
create policy status_banco_inserir on public.presencas as restrictive for insert to authenticated with check (public.sessao_pode_escrever());
drop policy if exists status_banco_editar on public.presencas;
create policy status_banco_editar on public.presencas as restrictive for update to authenticated using (public.sessao_pode_escrever()) with check (public.sessao_pode_escrever());
drop policy if exists status_banco_apagar on public.presencas;
create policy status_banco_apagar on public.presencas as restrictive for delete to authenticated using (public.sessao_pode_escrever());

-- Quem mexeu por último (gravado pelo banco).
create or replace function public.presencas_guarda() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.por := auth.uid(); new.por_nome := notif_nome(auth.uid()); new.em := now();
  if tg_op = 'UPDATE' then new.criado_em := old.criado_em; end if;
  return new;
end $$;
revoke execute on function public.presencas_guarda() from public, anon, authenticated;
drop trigger if exists presencas_guarda on public.presencas;
create trigger presencas_guarda before insert or update on public.presencas
  for each row execute function public.presencas_guarda();

do $$ begin
  begin alter publication supabase_realtime add table public.presencas; exception when others then null; end;
end $$;

-- ---------- Extra "Desperta" e presença com hora (16/11/2026) ----------
-- Quem tem o extra Desperta usa a lista de presença (aba Check-in): adiciona, renomeia e remove pessoas e marca presença.
-- Presença marcada não pode ser desmarcada (só administrador). Cada marcação guarda a hora e quem marcou:
--   dias = {"2026-11-18": {"em": "2026-11-18T23:05:10Z", "por": "Lima"}, ...}
alter table public.pessoas add column if not exists desperta boolean not null default false;

create or replace function public.tem_desperta() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select papel = 'admin' or desperta from pessoas where id = auth.uid() and status = 'aprovado' and not banco), false)
$$;
revoke execute on function public.tem_desperta() from public, anon;
grant execute on function public.tem_desperta() to authenticated;

alter policy presencas_checkin on public.presencas
  using (is_admin() or acessa_checkin() or tem_desperta()) with check (is_admin() or acessa_checkin() or tem_desperta());

create or replace function public.presencas_guarda() returns trigger
language plpgsql security definer set search_path = public as $$
declare quem text := notif_nome(auth.uid()); k text; novos jsonb := '{}'::jsonb;
  agora text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
  velhos jsonb := case when tg_op = 'UPDATE' and jsonb_typeof(old.dias) = 'object' then old.dias else '{}'::jsonb end;
begin
  new.por := auth.uid(); new.por_nome := quem; new.em := now();
  if tg_op = 'UPDATE' then new.criado_em := old.criado_em; end if;
  if jsonb_typeof(new.dias) <> 'object' then new.dias := '{}'::jsonb; end if;
  -- Desmarcar presença: só administrador.
  if not is_admin() and exists (select 1 from jsonb_object_keys(velhos) v where not (new.dias ? v)) then
    raise exception 'Presença já marcada não pode ser desmarcada (só um administrador).';
  end if;
  -- Hora e quem marcou: o banco carimba as novas; as antigas continuam como estavam.
  for k in select jsonb_object_keys(new.dias) loop
    if velhos ? k then novos := novos || jsonb_build_object(k, velhos->k);
    else novos := novos || jsonb_build_object(k, jsonb_build_object('em', agora, 'por', quem)); end if;
  end loop;
  new.dias := novos;
  return new;
end $$;

-- ---------- Checklist no culto especial (ex.: Congresso) libera com o check-in da entrada (16/11/2026) ----------
-- Culto com nome próprio na escala (d.cultoNome): o checklist da Mídia só libera depois que a pessoa
-- recebeu presença na lista de presença daquele dia (feita na entrada). Nos outros cultos, continua
-- valendo o check-in dos voluntários (checkin_marcas).
create or replace function public.fez_checkin(p_data text, p_culto text) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from escalas e where e.data = p_data and e.culto = p_culto and coalesce(e.d->>'cultoNome', '') <> '')
    then exists (
      select 1 from presencas pr join pessoas p on p.id = auth.uid()
       where jsonb_typeof(pr.dias) = 'object' and pr.dias ? p_data
         and midia_nome_bate(pr.nome, p.apelido, p.nome))
    else exists (
      select 1 from checkin_marcas cm join pessoas p on p.id = auth.uid()
       where cm.data = p_data and cm.culto = p_culto and cm.ci
         and midia_nome_bate(coalesce(nullif(cm.nome,''), cm.escalado), p.apelido, p.nome))
  end
$$;
revoke execute on function public.fez_checkin(text, text) from public, anon;
grant execute on function public.fez_checkin(text, text) to authenticated;

-- ---------- Check-in de PARTICIPANTES de eventos (16/11/2026; aplicado pelo Claude do chat: migrações
-- "checkin_participantes_evento" e "checkin_participantes_dia") ----------
-- Ex.: Congresso de Homens 18 a 21/11. Lista de nomes por evento + presença por dia.

update eventos set d = d || '{"checkinParticipantes": true, "dias": ["2026-11-18","2026-11-19","2026-11-20","2026-11-21"]}'::jsonb
 where id = 'ev-2026-11-18-desperta';

create table if not exists public.evento_participantes (
  id uuid primary key default gen_random_uuid(),
  evento text not null references public.eventos(id) on delete cascade,
  nome text not null check (length(trim(nome)) between 2 and 120),
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now()
);
create unique index if not exists evento_participantes_nome_uniq on public.evento_participantes (evento, norm_nome(nome));

create table if not exists public.evento_presencas (
  participante uuid not null references public.evento_participantes(id) on delete cascade,
  dia text not null,
  por uuid default auth.uid(),
  em timestamptz not null default now(),
  primary key (participante, dia)
);

-- Quem pode usar: admin, extra Gestão, Organização, ou escalado no Check-in/Gestão de culto em algum dia do evento.
create or replace function public.pode_checkin_evento(p_evento text)
returns boolean language sql stable security definer set search_path = public as $$
  select is_admin() or tem_gestao() or eh_organizacao()
      or exists (select 1 from eventos e, jsonb_array_elements_text(coalesce(e.d->'dias', jsonb_build_array(e.data))) dia
                  where e.id = p_evento and checkin_escalado(dia))
$$;
revoke execute on function public.pode_checkin_evento(text) from public, anon;
grant execute on function public.pode_checkin_evento(text) to authenticated;

alter table public.evento_participantes enable row level security;
alter table public.evento_presencas enable row level security;
grant select, insert, update, delete on public.evento_participantes, public.evento_presencas to authenticated;
revoke all on public.evento_participantes, public.evento_presencas from anon;

drop policy if exists evp_tudo on public.evento_participantes;
create policy evp_tudo on public.evento_participantes for all to authenticated
  using (pode_checkin_evento(evento)) with check (pode_checkin_evento(evento));

drop policy if exists evpres_ler on public.evento_presencas;
create policy evpres_ler on public.evento_presencas for select to authenticated
  using (pode_checkin_evento((select evento from evento_participantes p where p.id = participante)));
-- Marcar: só no próprio dia (admin, qualquer dia).
drop policy if exists evpres_marcar on public.evento_presencas;
create policy evpres_marcar on public.evento_presencas for insert to authenticated
  with check (is_admin() or (pode_checkin_evento((select evento from evento_participantes p where p.id = participante)) and dia = hoje_sp()));
drop policy if exists evpres_desmarcar on public.evento_presencas;
create policy evpres_desmarcar on public.evento_presencas for delete to authenticated
  using (is_admin() or (pode_checkin_evento((select evento from evento_participantes p where p.id = participante)) and dia = hoje_sp()));

-- Gatilho: grava quem marcou/criou.
create or replace function public.evento_quem() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'evento_presencas' then new.por := auth.uid(); new.em := now();
  else new.criado_por := coalesce(auth.uid(), new.criado_por); new.nome := trim(regexp_replace(new.nome, '\s+', ' ', 'g')); end if;
  return new;
end $$;
drop trigger if exists evento_quem on public.evento_presencas;
create trigger evento_quem before insert on public.evento_presencas for each row execute function public.evento_quem();
drop trigger if exists evento_quem on public.evento_participantes;
create trigger evento_quem before insert or update on public.evento_participantes for each row execute function public.evento_quem();
revoke execute on function public.evento_quem() from public, anon, authenticated;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and tablename='evento_presencas') then
    alter publication supabase_realtime add table public.evento_presencas; end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and tablename='evento_participantes') then
    alter publication supabase_realtime add table public.evento_participantes; end if;
end $$;

-- ---------- SORTEIO dos participantes com check-in no dia (16/11/2026; aplicado pelo Claude do chat: migração "sorteio_evento") ----------
-- Ex.: Congresso "Desperta".
create table if not exists public.sorteios (
  id uuid primary key default gen_random_uuid(),
  evento text not null references public.eventos(id) on delete cascade,
  dia text not null,
  participante uuid not null references public.evento_participantes(id) on delete cascade,
  nome text not null,
  premio text not null default '',
  status text not null default 'sorteado' check (status in ('sorteado','ganhador','retirado','ausente','liberado')),
  rodada int not null,
  elegiveis int not null,
  por uuid default auth.uid(),
  em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists sorteios_evento_idx on public.sorteios (evento, em desc);
alter table public.sorteios enable row level security;
grant select on public.sorteios to authenticated;
revoke all on public.sorteios from anon;

-- Quem conduz o sorteio: admin, Gestão ou Organização.
create or replace function public.pode_sortear() returns boolean
language sql stable security definer set search_path = public as $$
  select is_admin() or tem_gestao() or eh_organizacao()
$$;
revoke execute on function public.pode_sortear() from public, anon;
grant execute on function public.pode_sortear() to authenticated;

drop policy if exists sorteios_ler on public.sorteios;
create policy sorteios_ler on public.sorteios for select to authenticated
  using (pode_sortear() or pode_checkin_evento(evento));

-- Lista de quem pode ser sorteado no dia: fez check-in no dia e ainda não ganhou/retirou prêmio
-- (em nenhum dia do evento), nem está com sorteio pendente, nem foi marcado ausente neste mesmo dia.
create or replace function public.sorteio_elegiveis(p_evento text, p_dia text)
returns table(id uuid, nome text) language sql stable security definer set search_path = public as $$
  select p.id, p.nome
    from evento_participantes p
    join evento_presencas pr on pr.participante = p.id and pr.dia = p_dia
   where p.evento = p_evento
     and (pode_sortear() or pode_checkin_evento(p_evento))
     and not exists (select 1 from sorteios s where s.participante = p.id
                      and (s.status in ('sorteado','ganhador','retirado') or (s.status = 'ausente' and s.dia = p_dia)))
   order by p.nome
$$;
revoke execute on function public.sorteio_elegiveis(text,text) from public, anon;
grant execute on function public.sorteio_elegiveis(text,text) to authenticated;

-- Sorteia 1 nome. Aleatoriedade: gen_random_uuid() (gerador criptográfico do Postgres), sem peso nem regra.
create or replace function public.sortear(p_evento text, p_dia text, p_premio text default '')
returns public.sorteios language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid; v_nome text; v_total int; v_rodada int; r sorteios;
begin
  if not pode_sortear() then raise exception 'Sem permissão para sortear.'; end if;
  perform pg_advisory_xact_lock(hashtext('sorteio:'||p_evento));
  if exists (select 1 from sorteios where evento = p_evento and status = 'sorteado') then
    raise exception 'Confirme (ganhador / retirou / ausente) o sorteado atual antes de sortear de novo.';
  end if;
  select count(*) into v_total from sorteio_elegiveis(p_evento, p_dia);
  if v_total = 0 then raise exception 'Ninguém disponível para sortear neste dia.'; end if;
  select e.id, e.nome into v_id, v_nome from sorteio_elegiveis(p_evento, p_dia) e order by gen_random_uuid() limit 1;
  select coalesce(max(rodada), 0) + 1 into v_rodada from sorteios where evento = p_evento;
  insert into sorteios (evento, dia, participante, nome, premio, rodada, elegiveis, por)
  values (p_evento, p_dia, v_id, v_nome, coalesce(trim(p_premio), ''), v_rodada, v_total, auth.uid())
  returning * into r;
  return r;
end $$;
revoke execute on function public.sortear(text,text,text) from public, anon;
grant execute on function public.sortear(text,text,text) to authenticated;

-- Marca o resultado: 'ganhador', 'retirado' (bloqueiam nos próximos dias), 'ausente' (volta a valer em outro dia).
create or replace function public.sorteio_marcar(p_id uuid, p_status text)
returns public.sorteios language plpgsql security definer set search_path = public as $$
declare r sorteios;
begin
  if not pode_sortear() then raise exception 'Sem permissão.'; end if;
  if p_status not in ('ganhador','retirado','ausente') then raise exception 'Status inválido.'; end if;
  update sorteios set status = p_status, atualizado_em = now() where id = p_id returning * into r;
  if r.id is null then raise exception 'Sorteio não encontrado.'; end if;
  return r;
end $$;
revoke execute on function public.sorteio_marcar(uuid,text) from public, anon;
grant execute on function public.sorteio_marcar(uuid,text) to authenticated;

-- Botão "Incluir todos de volta": libera todos os sorteados (mantém o histórico com status 'liberado').
create or replace function public.sorteio_reincluir_todos(p_evento text)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not pode_sortear() then raise exception 'Sem permissão.'; end if;
  update sorteios set status = 'liberado', atualizado_em = now()
   where evento = p_evento and status in ('sorteado','ganhador','retirado','ausente');
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.sorteio_reincluir_todos(text) from public, anon;
grant execute on function public.sorteio_reincluir_todos(text) to authenticated;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and tablename='sorteios') then
    alter publication supabase_realtime add table public.sorteios; end if;
end $$;

-- ---------- Participantes: uma lista só (16/11/2026) ----------
-- A tela do site (aba Check-in › Participantes) passa a usar evento_participantes / evento_presencas,
-- as mesmas tabelas do sorteio. A tabela "presencas" (lista feita antes, vazia) fica sem uso.
-- Regras pedidas: extra Desperta também usa a lista; presença marcada só o administrador desmarca;
-- cada presença guarda a hora e quem marcou; checklist da Mídia no culto especial libera com a presença.

create or replace function public.pode_checkin_evento(p_evento text)
returns boolean language sql stable security definer set search_path = public as $$
  select is_admin() or tem_gestao() or eh_organizacao() or tem_desperta()
      or exists (select 1 from eventos e, jsonb_array_elements_text(coalesce(e.d->'dias', jsonb_build_array(e.data))) dia
                  where e.id = p_evento and checkin_escalado(dia))
$$;

alter policy evpres_desmarcar on public.evento_presencas using (is_admin());

alter table public.evento_presencas add column if not exists por_nome text;
create or replace function public.evento_quem() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'evento_presencas' then new.por := auth.uid(); new.por_nome := notif_nome(auth.uid()); new.em := now();
  else new.criado_por := coalesce(auth.uid(), new.criado_por); new.nome := trim(regexp_replace(new.nome, '\s+', ' ', 'g')); end if;
  return new;
end $$;

create or replace function public.fez_checkin(p_data text, p_culto text) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from escalas e where e.data = p_data and e.culto = p_culto and coalesce(e.d->>'cultoNome', '') <> '')
    then exists (
      select 1 from evento_presencas pr join evento_participantes ep on ep.id = pr.participante join pessoas p on p.id = auth.uid()
       where pr.dia = p_data and midia_nome_bate(ep.nome, p.apelido, p.nome))
    else exists (
      select 1 from checkin_marcas cm join pessoas p on p.id = auth.uid()
       where cm.data = p_data and cm.culto = p_culto and cm.ci
         and midia_nome_bate(coalesce(nullif(cm.nome,''), cm.escalado), p.apelido, p.nome))
  end
$$;

-- ---------- Sorteio: extra "Sorteador" e link da TELA sem login (17/11/2026; aplicado pelo Claude do chat: migração
-- "sorteio_link_tela_e_sorteador"; o trecho do cadastro_auto no fim foi acrescentado depois) ----------

-- 1) Extra "Sorteador": pode conduzir o sorteio (além de admin, Gestão e Organização).
alter table public.pessoas add column if not exists sorteador boolean not null default false;
alter table public.convites add column if not exists sorteador boolean not null default false;

create or replace function public.pode_sortear() returns boolean
language sql stable security definer set search_path = public as $$
  select is_admin() or tem_gestao() or eh_organizacao()
      or exists (select 1 from pessoas where id = auth.uid() and status = 'aprovado' and not banco and sorteador)
$$;

-- 2) Link secreto só da TELA do telão (sem login): mostra a animação e o sorteado, nada mais.
create table if not exists public.sorteio_telas (
  evento text primary key references public.eventos(id) on delete cascade,
  token text not null unique default (replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','')),
  criado_em timestamptz not null default now()
);
alter table public.sorteio_telas enable row level security;
revoke all on public.sorteio_telas from anon;
grant select on public.sorteio_telas to authenticated;
drop policy if exists sorteio_telas_ler on public.sorteio_telas;
create policy sorteio_telas_ler on public.sorteio_telas for select to authenticated using (pode_sortear());

-- Gera (ou troca) o link da tela. Trocar invalida o link antigo.
create or replace function public.sorteio_link_tela(p_evento text, p_trocar boolean default false)
returns text language plpgsql security definer set search_path = public as $$
declare t text;
begin
  if not pode_sortear() then raise exception 'Sem permissão.'; end if;
  if p_trocar then delete from sorteio_telas where evento = p_evento; end if;
  insert into sorteio_telas (evento) values (p_evento) on conflict (evento) do nothing;
  select token into t from sorteio_telas where evento = p_evento;
  return t;
end $$;
revoke execute on function public.sorteio_link_tela(text, boolean) from public, anon;
grant execute on function public.sorteio_link_tela(text, boolean) to authenticated;

-- Estado da tela pelo código (pode ser chamado SEM login). Devolve só o necessário para projetar.
create or replace function public.sorteio_tela(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_evento text; v_titulo text; v_dia text := hoje_sp(); ult sorteios; nomes jsonb;
begin
  select st.evento, coalesce(e.d->>'titulo', '') into v_evento, v_titulo
    from sorteio_telas st join eventos e on e.id = st.evento where st.token = p_token;
  if v_evento is null then return jsonb_build_object('ok', false); end if;
  select * into ult from sorteios where evento = v_evento order by em desc limit 1;
  select coalesce(jsonb_agg(p.nome order by p.nome), '[]'::jsonb) into nomes
    from evento_participantes p join evento_presencas pr on pr.participante = p.id and pr.dia = v_dia
   where p.evento = v_evento
     and not exists (select 1 from sorteios s where s.participante = p.id
                      and (s.status in ('sorteado','ganhador','retirado') or (s.status = 'ausente' and s.dia = v_dia)));
  return jsonb_build_object('ok', true, 'evento', v_evento, 'titulo', v_titulo, 'dia', v_dia,
    'concorrendo', jsonb_array_length(nomes), 'nomes', nomes,
    'ultimo', case when ult.id is null then null else jsonb_build_object(
      'id', ult.id, 'nome', ult.nome, 'premio', ult.premio, 'status', ult.status, 'rodada', ult.rodada, 'em', ult.em) end);
end $$;
revoke execute on function public.sorteio_tela(text) from public;
grant execute on function public.sorteio_tela(text) to anon, authenticated;

-- 3) Convite por e-mail também leva o extra Sorteador.
-- Convite por e-mail também leva os extras Mídia e Sorteador.
create or replace function public.cadastro_auto() returns trigger
language plpgsql security definer set search_path = public as $$
declare r pessoas_referencia; c convites; w text := right(regexp_replace(new.whatsapp, '\D', '', 'g'), 11);
  email_login text := (select lower(trim(u.email)) from auth.users u where u.id = new.id);
begin
  if exists (select 1 from pessoas where id = new.id) then return new; end if;
  select * into c from convites cv where cv.email = email_login;
  if found then
    insert into pessoas (id, email, nome, apelido, whatsapp, conexao, papel, gestao, ministro, avisos, escala, banco, midia, sorteador, status)
    values (new.id, email_login, new.nome, coalesce(new.apelido,''), new.whatsapp, coalesce(c.conexao, new.conexao), c.papel,
            c.gestao, c.ministro, c.avisos, c.escala, c.banco, c.midia, coalesce(c.sorteador, false), 'aprovado');
    delete from convites cv where cv.email = email_login;
    insert into historico (acao, tipo, resumo, por, por_nome)
      values ('criou', 'config', 'Aprovado pelo convite por e-mail: '||coalesce(nullif(new.apelido,''), split_part(trim(new.nome),' ',1)), new.id, 'Sistema');
    return new;
  end if;
  if length(w) < 10 then return new; end if;
  select * into r from pessoas_referencia
   where right(regexp_replace(coalesce(d->>'whatsapp',''), '\D', '', 'g'), 11) = w
     and coalesce(d->>'papel','') in ('lider','auxiliar','organizacao','leitura')
     and d->>'usado_por' is null
   limit 1;
  if not found then return new; end if;
  insert into pessoas (id, email, nome, apelido, whatsapp, conexao, papel, gestao, ministro, avisos, escala, status, banco)
  values (new.id, coalesce(email_login, new.email), new.nome, coalesce(nullif(new.apelido,''), r.d->>'apelido', ''), new.whatsapp,
          r.d->>'conexao', r.d->>'papel',
          coalesce((r.d->>'gestao')::boolean,false), coalesce((r.d->>'ministro')::boolean,false),
          coalesce((r.d->>'avisos')::boolean,false), coalesce((r.d->>'escala')::boolean,false), 'aprovado', false);
  update pessoas_referencia set d = d || jsonb_build_object('usado_por', new.id) where id_antigo = r.id_antigo;
  insert into historico (acao, tipo, resumo, por, por_nome)
    values ('criou', 'config', 'Aprovado automaticamente (painel antigo): '||coalesce(nullif(new.apelido,''), split_part(trim(new.nome),' ',1)), new.id, 'Sistema');
  return new;
end $$;

-- ---------- Sorteio: prêmio atual (digitado no controle, mostrado na faixa do telão) (17/11/2026) ----------
create table if not exists public.sorteio_estado (
  evento text primary key references public.eventos(id) on delete cascade,
  premio text not null default '',
  por uuid,
  em timestamptz not null default now()
);
alter table public.sorteio_estado enable row level security;
revoke all on public.sorteio_estado from anon, authenticated;

-- Quem conduz o sorteio define o prêmio (vazio = sem prêmio).
create or replace function public.sorteio_definir_premio(p_evento text, p_premio text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not pode_sortear() then raise exception 'Sem permissão.'; end if;
  insert into sorteio_estado (evento, premio, por, em) values (p_evento, left(coalesce(trim(p_premio), ''), 120), auth.uid(), now())
  on conflict (evento) do update set premio = excluded.premio, por = excluded.por, em = excluded.em;
end $$;
revoke execute on function public.sorteio_definir_premio(text, text) from public, anon;
grant execute on function public.sorteio_definir_premio(text, text) to authenticated;

-- Prêmio atual (telão logado e controle).
create or replace function public.sorteio_premio(p_evento text)
returns text language sql stable security definer set search_path = public as $$
  select case when pode_sortear() or pode_checkin_evento(p_evento)
    then coalesce((select premio from sorteio_estado where evento = p_evento), '') end
$$;
revoke execute on function public.sorteio_premio(text) from public, anon;
grant execute on function public.sorteio_premio(text) to authenticated;

-- Telão pelo link (sem login): devolve também o prêmio atual.
create or replace function public.sorteio_tela(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_evento text; v_titulo text; v_dia text := hoje_sp(); ult sorteios; nomes jsonb;
begin
  select st.evento, coalesce(e.d->>'titulo', '') into v_evento, v_titulo
    from sorteio_telas st join eventos e on e.id = st.evento where st.token = p_token;
  if v_evento is null then return jsonb_build_object('ok', false); end if;
  select * into ult from sorteios where evento = v_evento order by em desc limit 1;
  select coalesce(jsonb_agg(p.nome order by p.nome), '[]'::jsonb) into nomes
    from evento_participantes p join evento_presencas pr on pr.participante = p.id and pr.dia = v_dia
   where p.evento = v_evento
     and not exists (select 1 from sorteios s where s.participante = p.id
                      and (s.status in ('sorteado','ganhador','retirado') or (s.status = 'ausente' and s.dia = v_dia)));
  return jsonb_build_object('ok', true, 'evento', v_evento, 'titulo', v_titulo, 'dia', v_dia,
    'concorrendo', jsonb_array_length(nomes), 'nomes', nomes,
    'premio', coalesce((select premio from sorteio_estado where evento = v_evento), ''),
    'ultimo', case when ult.id is null then null else jsonb_build_object(
      'id', ult.id, 'nome', ult.nome, 'premio', ult.premio, 'status', ult.status, 'rodada', ult.rodada, 'em', ult.em) end);
end $$;
revoke execute on function public.sorteio_tela(text) from public;
grant execute on function public.sorteio_tela(text) to anon, authenticated;

-- ---------- Sorteio: remover um registro e limpar tudo (17/11/2026; aplicado pelo Claude do chat: migração "sorteio_remover_e_limpar") ----------
-- Remove UM registro do sorteio (a pessoa volta a concorrer).
create or replace function public.sorteio_remover(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r sorteios;
begin
  if not pode_sortear() then raise exception 'Sem permissão.'; end if;
  delete from sorteios where id = p_id returning * into r;
  if r.id is null then raise exception 'Registro não encontrado.'; end if;
  insert into historico (acao, tipo, resumo)
  values ('excluiu', 'sorteio', 'Sorteio: removido do registro '||r.nome||' (rodada '||r.rodada||', '||r.dia||', '||r.status||')');
end $$;
revoke execute on function public.sorteio_remover(uuid) from public, anon;
grant execute on function public.sorteio_remover(uuid) to authenticated;

-- Limpa TODO o registro de sorteios do evento (todos voltam a concorrer; rodadas recomeçam do 1).
create or replace function public.sorteio_limpar_tudo(p_evento text)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not pode_sortear() then raise exception 'Sem permissão.'; end if;
  delete from sorteios where evento = p_evento;
  get diagnostics n = row_count;
  insert into historico (acao, tipo, resumo)
  values ('excluiu', 'sorteio', 'Sorteio: registro limpo ('||n||' sorteio(s) apagado(s))');
  return n;
end $$;
revoke execute on function public.sorteio_limpar_tudo(text) from public, anon;
grant execute on function public.sorteio_limpar_tudo(text) to authenticated;

-- ---------- Auto check-in por QR Code (17/11/2026; aplicado pelo Claude do chat: migração "autocheckin_qr") ----------
-- Página pública checkin/?e=<evento>: a pessoa busca o próprio nome (nome e sobrenome) e confirma.
-- 1 check-in por celular por dia; a presença fica com por_nome = 'QR Code (auto check-in)'.
create table if not exists public.evento_autocheckin (
  evento text not null, dia text not null, aparelho text not null,
  participante uuid not null references evento_participantes(id) on delete cascade,
  em timestamptz not null default now(),
  primary key (evento, dia, aparelho)
);
alter table public.evento_autocheckin enable row level security;
drop policy if exists autocheckin_admin_le on public.evento_autocheckin;
create policy autocheckin_admin_le on public.evento_autocheckin for select to authenticated using (is_admin());

-- presença via QR: mantém o rótulo quando não há usuário logado
create or replace function public.evento_quem() returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  if tg_table_name = 'evento_presencas' then
    if auth.uid() is not null then new.por := auth.uid(); new.por_nome := notif_nome(auth.uid());
    else new.por := null; new.por_nome := coalesce(new.por_nome, 'Sistema'); end if;
    new.em := now();
  else new.criado_por := coalesce(auth.uid(), new.criado_por); new.nome := trim(regexp_replace(new.nome, '\s+', ' ', 'g')); end if;
  return new;
end $function$;

create or replace function public.autocheckin_hoje(p_evento text) returns text
language sql stable security definer set search_path to 'public' as $$
  select to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM-DD')
   where exists (select 1 from eventos e where e.id = p_evento
                   and coalesce(e.d->>'autoCheckin','false') = 'true'
                   and (e.d->'dias') ? to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM-DD'));
$$;

-- informações públicas da página do QR
create or replace function public.autocheckin_info(p_evento text) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('titulo', e.d->>'titulo', 'img', e.d->>'img', 'hoje', autocheckin_hoje(p_evento),
                            'aberto', autocheckin_hoje(p_evento) is not null)
    from eventos e where e.id = p_evento;
$$;

-- busca pelo nome e sobrenome (mín. 2 palavras), devolve no máx. 3 nomes
create or replace function public.autocheckin_buscar(p_evento text, p_nome text) returns table(id uuid, nome text, ja_presente boolean)
language plpgsql stable security definer set search_path to 'public' as $$
declare v_dia text := autocheckin_hoje(p_evento);
begin
  if v_dia is null then raise exception 'O check-in pelo QR Code só funciona nos dias do evento.'; end if;
  return query
    select p.id, p.nome, exists (select 1 from evento_presencas pr where pr.participante = p.id and pr.dia = v_dia)
      from evento_participantes p
     where p.evento = p_evento and nome_bate(p_nome, null, p.nome)
     order by p.nome limit 3;
end $$;

-- confirma: 1 check-in por celular por dia
create or replace function public.autocheckin_confirmar(p_evento text, p_participante uuid, p_aparelho text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare v_dia text := autocheckin_hoje(p_evento); v_nome text; v_usado uuid;
begin
  if v_dia is null then raise exception 'O check-in pelo QR Code só funciona nos dias do evento.'; end if;
  if coalesce(length(p_aparelho),0) < 16 then raise exception 'Aparelho inválido.'; end if;
  select nome into v_nome from evento_participantes where id = p_participante and evento = p_evento;
  if v_nome is null then raise exception 'Participante não encontrado.'; end if;
  select participante into v_usado from evento_autocheckin where evento = p_evento and dia = v_dia and aparelho = p_aparelho;
  if v_usado is not null and v_usado <> p_participante then
    raise exception 'Este celular já fez o check-in de outra pessoa hoje. Procure a equipe de Check-in.';
  end if;
  if exists (select 1 from evento_presencas where participante = p_participante and dia = v_dia) then
    return jsonb_build_object('ok', true, 'nome', v_nome, 'ja', true, 'dia', v_dia);
  end if;
  insert into evento_autocheckin (evento, dia, aparelho, participante) values (p_evento, v_dia, p_aparelho, p_participante)
    on conflict do nothing;
  insert into evento_presencas (participante, dia, por_nome) values (p_participante, v_dia, 'QR Code (auto check-in)');
  return jsonb_build_object('ok', true, 'nome', v_nome, 'ja', false, 'dia', v_dia);
end $$;

revoke all on function public.autocheckin_buscar(text,text), public.autocheckin_confirmar(text,uuid,text), public.autocheckin_info(text), public.autocheckin_hoje(text) from public;
grant execute on function public.autocheckin_buscar(text,text), public.autocheckin_confirmar(text,uuid,text), public.autocheckin_info(text) to anon, authenticated;

update eventos set d = d || '{"autoCheckin": true}' where id = 'ev-2026-11-18-desperta';

-- ---------- Auto check-in: horário (abre/fecha) e modo teste (17/11/2026; funções alteradas pelo Claude do chat) ----------
-- Aberto só nos dias do evento (d.dias), entre d.autoCheckinAbre e d.autoCheckinFecha (padrão 19:30–22:00).
-- Modo teste: d.autoCheckinTesteAte (data/hora) libera antes disso. Para fechar o teste: update eventos set d = d - 'autoCheckinTesteAte' where id = '…';
create or replace function public.autocheckin_hoje(p_evento text) returns text
language sql stable security definer set search_path to 'public' as $function$
  select to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM-DD')
    from eventos e
   where e.id = p_evento
     and coalesce(e.d->>'autoCheckin','false') = 'true'
     and (
       -- modo teste: liberado até o horário indicado
       (e.d ? 'autoCheckinTesteAte' and now() < (e.d->>'autoCheckinTesteAte')::timestamptz)
       or (
         (e.d->'dias') ? to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM-DD')
         and (now() at time zone 'America/Sao_Paulo')::time
             between coalesce(e.d->>'autoCheckinAbre','19:30')::time and coalesce(e.d->>'autoCheckinFecha','22:00')::time
       )
     );
$function$;

create or replace function public.autocheckin_info(p_evento text) returns jsonb
language sql stable security definer set search_path to 'public' as $function$
  select jsonb_build_object('titulo', e.d->>'titulo', 'img', e.d->>'img', 'hoje', autocheckin_hoje(p_evento),
                            'aberto', autocheckin_hoje(p_evento) is not null,
                            'abre', coalesce(e.d->>'autoCheckinAbre','19:30'), 'fecha', coalesce(e.d->>'autoCheckinFecha','22:00'))
    from eventos e where e.id = p_evento;
$function$;

-- 16/11/2026: teste encerrado (o Congresso usa só 18 a 21/11, 19:30–22:00).
update public.eventos set d = (d - 'autoCheckinTesteAte') || '{"autoCheckinAbre":"19:30","autoCheckinFecha":"22:00"}'::jsonb where id = 'ev-2026-11-18-desperta';

-- ---------- Sorteio dos 4 check-ins (17/11/2026; aplicado pelo Claude do chat: migração "sorteio_4_checkins") ----------
alter table sorteios add column if not exists tipo text not null default 'dia';
alter table sorteio_estado add column if not exists modo text not null default 'dia';
alter table sorteio_estado alter column premio set default '';

-- quem fez check-in em TODOS os dias do evento
create or replace function public.sorteio_elegiveis_4dias(p_evento text)
returns table(id uuid, nome text) language sql stable security definer set search_path to 'public' as $$
  select p.id, p.nome
    from evento_participantes p
   where p.evento = p_evento
     and (pode_sortear() or pode_checkin_evento(p_evento))
     and (select count(distinct pr.dia) from evento_presencas pr
           where pr.participante = p.id
             and pr.dia in (select jsonb_array_elements_text(e.d->'dias') from eventos e where e.id = p_evento))
         = (select jsonb_array_length(e.d->'dias') from eventos e where e.id = p_evento)
     and not exists (select 1 from sorteios s where s.participante = p.id and s.tipo = '4dias'
                      and s.status in ('sorteado','ganhador','retirado','ausente'))
   order by p.nome
$$;

-- sorteio do dia ignora o resultado do sorteio dos 4 check-ins (são independentes)
create or replace function public.sorteio_elegiveis(p_evento text, p_dia text)
returns table(id uuid, nome text) language sql stable security definer set search_path to 'public' as $$
  select p.id, p.nome
    from evento_participantes p
    join evento_presencas pr on pr.participante = p.id and pr.dia = p_dia
   where p.evento = p_evento
     and (pode_sortear() or pode_checkin_evento(p_evento))
     and not exists (select 1 from sorteios s where s.participante = p.id and s.tipo = 'dia'
                      and (s.status in ('sorteado','ganhador','retirado') or (s.status = 'ausente' and s.dia = p_dia)))
   order by p.nome
$$;

drop function if exists public.sortear(text, text, text);
create or replace function public.sortear(p_evento text, p_dia text, p_premio text default '', p_tipo text default 'dia')
returns sorteios language plpgsql security definer set search_path to 'public' as $function$
declare v_id uuid; v_nome text; v_total int; v_rodada int; r sorteios; v_tipo text := coalesce(nullif(p_tipo,''),'dia');
begin
  if not pode_sortear() then raise exception 'Sem permissão para sortear.'; end if;
  if v_tipo not in ('dia','4dias') then raise exception 'Tipo de sorteio inválido.'; end if;
  perform pg_advisory_xact_lock(hashtext('sorteio:'||p_evento));
  if exists (select 1 from sorteios where evento = p_evento and status = 'sorteado') then
    raise exception 'Confirme (ganhador / retirou / ausente) o sorteado atual antes de sortear de novo.';
  end if;
  if v_tipo = '4dias' then
    select count(*) into v_total from sorteio_elegiveis_4dias(p_evento);
    if v_total = 0 then raise exception 'Ninguém fez check-in em todos os dias (ou todos já foram sorteados).'; end if;
    select e.id, e.nome into v_id, v_nome from sorteio_elegiveis_4dias(p_evento) e order by gen_random_uuid() limit 1;
  else
    select count(*) into v_total from sorteio_elegiveis(p_evento, p_dia);
    if v_total = 0 then raise exception 'Ninguém disponível para sortear neste dia.'; end if;
    select e.id, e.nome into v_id, v_nome from sorteio_elegiveis(p_evento, p_dia) e order by gen_random_uuid() limit 1;
  end if;
  select coalesce(max(rodada), 0) + 1 into v_rodada from sorteios where evento = p_evento;
  insert into sorteios (evento, dia, participante, nome, premio, rodada, elegiveis, por, tipo)
  values (p_evento, p_dia, v_id, v_nome, coalesce(trim(p_premio), ''), v_rodada, v_total, auth.uid(), v_tipo)
  returning * into r;
  return r;
end $function$;

-- modo que o telão mostra: 'dia' ou '4dias'
create or replace function public.sorteio_definir_modo(p_evento text, p_modo text)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not pode_sortear() then raise exception 'Sem permissão.'; end if;
  if p_modo not in ('dia','4dias') then raise exception 'Modo inválido.'; end if;
  insert into sorteio_estado (evento, premio, modo, por, em) values (p_evento, '', p_modo, auth.uid(), now())
  on conflict (evento) do update set modo = excluded.modo, por = excluded.por, em = excluded.em;
end $$;

create or replace function public.sorteio_modo(p_evento text) returns text
language sql stable security definer set search_path to 'public' as $$
  select case when pode_sortear() or pode_checkin_evento(p_evento)
    then coalesce((select modo from sorteio_estado where evento = p_evento), 'dia') end
$$;

create or replace function public.sorteio_tela(p_token text) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $function$
declare v_evento text; v_titulo text; v_dia text := hoje_sp(); ult sorteios; nomes jsonb; v_modo text;
begin
  select st.evento, coalesce(e.d->>'titulo', '') into v_evento, v_titulo
    from sorteio_telas st join eventos e on e.id = st.evento where st.token = p_token;
  if v_evento is null then return jsonb_build_object('ok', false); end if;
  v_modo := coalesce((select modo from sorteio_estado where evento = v_evento), 'dia');
  select * into ult from sorteios where evento = v_evento order by em desc limit 1;
  if v_modo = '4dias' then
    select coalesce(jsonb_agg(p.nome order by p.nome), '[]'::jsonb) into nomes
      from evento_participantes p
     where p.evento = v_evento
       and (select count(distinct pr.dia) from evento_presencas pr where pr.participante = p.id
             and pr.dia in (select jsonb_array_elements_text(e.d->'dias') from eventos e where e.id = v_evento))
           = (select jsonb_array_length(e.d->'dias') from eventos e where e.id = v_evento)
       and not exists (select 1 from sorteios s where s.participante = p.id and s.tipo = '4dias'
                        and s.status in ('sorteado','ganhador','retirado','ausente'));
  else
    select coalesce(jsonb_agg(p.nome order by p.nome), '[]'::jsonb) into nomes
      from evento_participantes p join evento_presencas pr on pr.participante = p.id and pr.dia = v_dia
     where p.evento = v_evento
       and not exists (select 1 from sorteios s where s.participante = p.id and s.tipo = 'dia'
                        and (s.status in ('sorteado','ganhador','retirado') or (s.status = 'ausente' and s.dia = v_dia)));
  end if;
  return jsonb_build_object('ok', true, 'evento', v_evento, 'titulo', v_titulo, 'dia', v_dia, 'modo', v_modo,
    'concorrendo', jsonb_array_length(nomes), 'nomes', nomes,
    'premio', coalesce((select premio from sorteio_estado where evento = v_evento), ''),
    'ultimo', case when ult.id is null then null else jsonb_build_object(
      'id', ult.id, 'nome', ult.nome, 'premio', ult.premio, 'status', ult.status, 'rodada', ult.rodada, 'em', ult.em, 'tipo', ult.tipo) end);
end $function$;

grant execute on function public.sorteio_elegiveis_4dias(text), public.sortear(text,text,text,text), public.sorteio_definir_modo(text,text), public.sorteio_modo(text) to authenticated;

-- ---------- Checklist: uma só pergunta ao banco (23/11/2026; aplicado pelo Claude do chat: migração "checklist_meu_status") ----------
-- "Neste culto, quais checklists eu posso marcar e por quê?" → {admin, funcoes, hoje, checkin, pode_marcar}
create or replace function public.checklist_meu_status(p_data text, p_culto text) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  with eu as (select * from pessoas where id = auth.uid() and status = 'aprovado' and not banco),
  fns as (
    select distinct case when norm_nome(f->>'nome') in (norm_nome('Apoio 1'), norm_nome('Apoio 2')) then 'Apoio' else f->>'nome' end fn
      from eu p
      join escalas e on e.area = 'midia' and e.data = p_data and e.culto = p_culto
      cross join lateral jsonb_array_elements(case when jsonb_typeof(e.d->'funcoes') = 'array' then e.d->'funcoes' else '[]' end) f
      cross join lateral jsonb_array_elements_text(case when jsonb_typeof(f->'pessoas') = 'array' then f->'pessoas' else '[]' end) n
     where midia_nome_bate(n, p.apelido, p.nome))
  select jsonb_build_object(
    'admin', coalesce((select papel = 'admin' from eu), false),
    'funcoes', coalesce((select jsonb_agg(fn) from fns), '[]'::jsonb),
    'hoje', p_data = hoje_sp(),
    'checkin', fez_checkin(p_data, p_culto),
    'pode_marcar', coalesce((select papel = 'admin' from eu), false)
                   or (p_data = hoje_sp() and exists (select 1 from fns) and fez_checkin(p_data, p_culto)))
$$;
grant execute on function public.checklist_meu_status(text, text) to authenticated;

-- ---------- Checklist também para a Staff (Gestão de culto e Checagem) (23/11/2026; aplicado pelo Claude do chat:
-- migração "checklist_staff_gestao_checagem") ----------
alter table checklist_itens add column if not exists area text not null default 'midia';

-- escalado na função do item (Mídia ou Staff), naquele culto
create or replace function public.checklist_escalado(p_data text, p_culto text, p_item uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from checklist_itens i
      join pessoas p on p.id = auth.uid() and p.status = 'aprovado' and not p.banco
      join escalas e on e.area = i.area and e.data = p_data and e.culto = p_culto
      cross join lateral jsonb_array_elements(case when jsonb_typeof(e.d->'funcoes') = 'array' then e.d->'funcoes' else '[]' end) f
      cross join lateral jsonb_array_elements_text(case when jsonb_typeof(f->'pessoas') = 'array' then f->'pessoas' else '[]' end) n
     where i.id = p_item and i.ativo
       and (norm_nome(f->>'nome') = norm_nome(i.funcao)
            or (norm_nome(i.funcao) = norm_nome('Apoio') and norm_nome(f->>'nome') in (norm_nome('Apoio 1'), norm_nome('Apoio 2'))))
       and midia_nome_bate(n, p.apelido, p.nome))
$$;

-- quem vê os checklists: admin, Mídia, Gestão, ou quem está escalado na Mídia/Staff de hoje até 7 dias
create or replace function public.ve_checklist() returns boolean
language sql stable security definer set search_path to 'public' as $$
  select tem_midia()
      or coalesce((select gestao from pessoas where id = auth.uid() and status = 'aprovado' and not banco), false)
      or exists (
        select 1 from pessoas p
          join escalas e on e.area in ('midia','staff') and e.data between hoje_sp() and to_char(hoje_sp()::date + 7, 'YYYY-MM-DD')
          cross join lateral jsonb_array_elements(case when jsonb_typeof(e.d->'funcoes') = 'array' then e.d->'funcoes' else '[]' end) f
          cross join lateral jsonb_array_elements_text(case when jsonb_typeof(f->'pessoas') = 'array' then f->'pessoas' else '[]' end) n
         where p.id = auth.uid() and p.status = 'aprovado' and not p.banco and midia_nome_bate(n, p.apelido, p.nome))
$$;

drop policy if exists ckl_itens_ler on checklist_itens;
create policy ckl_itens_ler on checklist_itens for select to authenticated using (ve_checklist());
drop policy if exists ckl_marcas_ler on checklist_marcas;
create policy ckl_marcas_ler on checklist_marcas for select to authenticated using (ve_checklist());
drop policy if exists ckl_marcas_marcar on checklist_marcas;
create policy ckl_marcas_marcar on checklist_marcas for insert to authenticated
  with check (is_admin() or (data = hoje_sp() and checklist_escalado(data, culto, item) and fez_checkin(data, culto)));

create or replace function public.checklist_confirmar(p_data text, p_culto text, p_item uuid) returns void
language plpgsql security definer set search_path to 'public' as $function$
declare m checklist_marcas;
begin
  if auth.uid() is null or not sessao_pode_escrever() then raise exception 'sem permissão'; end if;
  if not (p_data = hoje_sp() and checklist_escalado(p_data, p_culto, p_item) and fez_checkin(p_data, p_culto)) then
    raise exception 'Só quem está escalado nesta função, no dia do culto e com check-in, confirma.'; end if;
  select * into m from checklist_marcas where data = p_data and culto = p_culto and item = p_item;
  if m.item is null then raise exception 'Item ainda não marcado.'; end if;
  if m.por = auth.uid() or m.confirmado_por is not null then return; end if;
  update checklist_marcas set confirmado_por = auth.uid(), confirmado_nome = notif_nome(auth.uid()), confirmado_em = now()
   where data = p_data and culto = p_culto and item = p_item;
  insert into historico (acao, tipo, resumo, por, por_nome)
  values ('editou', 'checklist', 'Checklist '||to_char(p_data::date, 'DD/MM')||' · '||p_culto||' · '||m.funcao||': confirmou "'||m.texto||'" (marcado por '||m.por_nome||')',
          auth.uid(), notif_nome(auth.uid()));
end $function$;

-- status: agora inclui as funções da Staff (Gestão de culto, Checagem...)
create or replace function public.checklist_meu_status(p_data text, p_culto text) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  with eu as (select * from pessoas where id = auth.uid() and status = 'aprovado' and not banco),
  fns as (
    select distinct e.area, case when norm_nome(f->>'nome') in (norm_nome('Apoio 1'), norm_nome('Apoio 2')) then 'Apoio' else f->>'nome' end fn
      from eu p
      join escalas e on e.area in ('midia','staff') and e.data = p_data and e.culto = p_culto
      cross join lateral jsonb_array_elements(case when jsonb_typeof(e.d->'funcoes') = 'array' then e.d->'funcoes' else '[]' end) f
      cross join lateral jsonb_array_elements_text(case when jsonb_typeof(f->'pessoas') = 'array' then f->'pessoas' else '[]' end) n
     where midia_nome_bate(n, p.apelido, p.nome)
       and exists (select 1 from checklist_itens i where i.ativo and i.area = e.area
                     and norm_nome(i.funcao) = norm_nome(case when norm_nome(f->>'nome') in (norm_nome('Apoio 1'), norm_nome('Apoio 2')) then 'Apoio' else f->>'nome' end)))
  select jsonb_build_object(
    'admin', coalesce((select papel = 'admin' from eu), false),
    'funcoes', coalesce((select jsonb_agg(fn) from fns), '[]'::jsonb),
    'detalhe', coalesce((select jsonb_agg(jsonb_build_object('area', area, 'funcao', fn)) from fns), '[]'::jsonb),
    'hoje', p_data = hoje_sp(),
    'checkin', fez_checkin(p_data, p_culto),
    'pode_marcar', coalesce((select papel = 'admin' from eu), false)
                   or (p_data = hoje_sp() and exists (select 1 from fns) and fez_checkin(p_data, p_culto)))
$$;
grant execute on function public.checklist_escalado(text,text,uuid), public.ve_checklist() to authenticated;

-- ---------- Checklist da Gestão de culto (Staff) + item do tipo 'texto' (observação) (23/11/2026; aplicado pelo Claude do chat:
-- migração "checklist_gestao_itens_obs_v2"). Checagem conta como Gestão de culto (checklist compartilhado). ----------
alter table checklist_itens drop constraint if exists checklist_itens_tipo_check;
alter table checklist_itens add constraint checklist_itens_tipo_check check (tipo in ('check','percentual','texto'));
alter table checklist_marcas add column if not exists obs text;

create or replace function public.checklist_valor_guarda() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
declare t text := (select tipo from checklist_itens where id = new.item);
begin
  if t = 'percentual' and new.valor is null then raise exception 'Informe a porcentagem da bateria (0 a 100).'; end if;
  if coalesce(t,'check') <> 'percentual' then new.valor := null; end if;
  if t = 'texto' then
    new.obs := nullif(left(trim(coalesce(new.obs, '')), 1000), '');
    if new.obs is null then raise exception 'Escreva a observação antes de salvar.'; end if;
  else new.obs := null; end if;
  return new;
end $function$;

create or replace function public.checklist_escalado(p_data text, p_culto text, p_item uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from checklist_itens i
      join pessoas p on p.id = auth.uid() and p.status = 'aprovado' and not p.banco
      join escalas e on e.area = i.area and e.data = p_data and e.culto = p_culto
      cross join lateral jsonb_array_elements(case when jsonb_typeof(e.d->'funcoes') = 'array' then e.d->'funcoes' else '[]' end) f
      cross join lateral jsonb_array_elements_text(case when jsonb_typeof(f->'pessoas') = 'array' then f->'pessoas' else '[]' end) n
     where i.id = p_item and i.ativo
       and (norm_nome(f->>'nome') = norm_nome(i.funcao)
            or (norm_nome(i.funcao) = norm_nome('Apoio') and norm_nome(f->>'nome') in (norm_nome('Apoio 1'), norm_nome('Apoio 2')))
            or (norm_nome(i.funcao) = norm_nome('Gestão de culto') and norm_nome(f->>'nome') = norm_nome('Checagem')))
       and midia_nome_bate(n, p.apelido, p.nome))
$$;

create or replace function public.checklist_meu_status(p_data text, p_culto text) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  with eu as (select * from pessoas where id = auth.uid() and status = 'aprovado' and not banco),
  esc as (
    select distinct e.area,
      case when norm_nome(f->>'nome') in (norm_nome('Apoio 1'), norm_nome('Apoio 2')) then 'Apoio'
           when norm_nome(f->>'nome') = norm_nome('Checagem') then 'Gestão de culto'
           else f->>'nome' end fn
      from eu p
      join escalas e on e.area in ('midia','staff') and e.data = p_data and e.culto = p_culto
      cross join lateral jsonb_array_elements(case when jsonb_typeof(e.d->'funcoes') = 'array' then e.d->'funcoes' else '[]' end) f
      cross join lateral jsonb_array_elements_text(case when jsonb_typeof(f->'pessoas') = 'array' then f->'pessoas' else '[]' end) n
     where midia_nome_bate(n, p.apelido, p.nome)),
  fns as (select * from esc where exists (select 1 from checklist_itens i where i.ativo and i.area = esc.area and norm_nome(i.funcao) = norm_nome(esc.fn)))
  select jsonb_build_object(
    'admin', coalesce((select papel = 'admin' from eu), false),
    'funcoes', coalesce((select jsonb_agg(distinct fn) from fns), '[]'::jsonb),
    'detalhe', coalesce((select jsonb_agg(jsonb_build_object('area', area, 'funcao', fn)) from fns), '[]'::jsonb),
    'hoje', p_data = hoje_sp(),
    'checkin', fez_checkin(p_data, p_culto),
    'pode_marcar', coalesce((select papel = 'admin' from eu), false)
                   or (p_data = hoje_sp() and exists (select 1 from fns) and fez_checkin(p_data, p_culto)))
$$;

-- 9 itens da Gestão de culto (o último é uma observação de texto, opcional)
insert into checklist_itens (funcao, area, bloco, ordem, texto, tipo, ativo, destaque)
select * from (values
 ('Gestão de culto','staff','Check-in das equipes',1,'Conferir check-in da Direção do culto','check',true,false),
 ('Gestão de culto','staff','Check-in das equipes',2,'Conferir check-in do Super Kids','check',true,false),
 ('Gestão de culto','staff','Check-in das equipes',3,'Conferir check-in da Mídia','check',true,false),
 ('Gestão de culto','staff','Check-in das equipes',4,'Conferir crachá da Intercessão','check',true,false),
 ('Gestão de culto','staff','Conteúdo do culto',5,'Conferir vídeo Missão de Deus','check',true,false),
 ('Gestão de culto','staff','Conteúdo do culto',6,'Conferir vídeo Tempo de Generosidade','check',true,false),
 ('Gestão de culto','staff','Conteúdo do culto',7,'Conferir slides da ministração','check',true,false),
 ('Gestão de culto','staff','Conteúdo do culto',8,'Conferir avisos do pós-culto','check',true,false),
 ('Gestão de culto','staff','Observações',9,'Observações do culto (se precisar relatar algo)','texto',true,false)
) v(funcao, area, bloco, ordem, texto, tipo, ativo, destaque)
where not exists (select 1 from checklist_itens i where i.area = 'staff' and i.funcao = v.funcao and i.texto = v.texto);

-- ===== 2026-11-24-meu-perfil-salvar.sql =====
-- ---------- Meu perfil: a própria pessoa completa nome, apelido e WhatsApp (24/11/2026; migração "meu_perfil_salvar",
-- copiada do banco em 04/12/2026) ----------
create or replace function public.meu_perfil_salvar(p_nome text, p_apelido text, p_whatsapp text) returns pessoas
language plpgsql security definer set search_path to 'public' as $$
declare r pessoas; n text := trim(regexp_replace(coalesce(p_nome,''), '\s+', ' ', 'g'));
  a text := left(trim(coalesce(p_apelido,'')), 40); w text := left(trim(coalesce(p_whatsapp,'')), 30);
begin
  if auth.uid() is null or not sessao_pode_escrever() then raise exception 'Entre na sua conta para salvar.'; end if;
  if length(n) < 3 or position(' ' in n) = 0 then raise exception 'Preencha o nome completo (nome e sobrenome).'; end if;
  if length(regexp_replace(w, '\D', '', 'g')) < 10 then raise exception 'Informe o WhatsApp com DDD.'; end if;
  update pessoas set nome = left(n, 120), apelido = a, whatsapp = w where id = auth.uid() returning * into r;
  if r.id is null then
    update cadastros set nome = left(n, 120), apelido = a, whatsapp = w where id = auth.uid();
    if not found then raise exception 'Cadastro não encontrado. Faça o cadastro primeiro.'; end if;
    select * into r from pessoas where id = auth.uid();
  end if;
  insert into historico (acao, tipo, resumo, por, por_nome)
  values ('editou', 'config', 'Atualizou o próprio perfil: '||coalesce(nullif(a,''), split_part(n,' ',1)), auth.uid(), coalesce(nullif(a,''), split_part(n,' ',1)));
  return r;
end $$;
revoke all on function public.meu_perfil_salvar(text,text,text) from public;
grant execute on function public.meu_perfil_salvar(text,text,text) to authenticated;

-- ===== 2026-11-29-temporizador-estrutura.sql =====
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

-- ===== 2026-11-29-temporizador.sql =====
-- Temporizador de palco (porte do "Temporizador_Alcancar v1.0" do Drive da igreja: holyrics/Ferramentas).
-- Aplicado no Supabase em 29/11/2026 (migrações "temporizador" e "temporizador_permissao_time").
--
-- Estrutura (já criada):
--   temporizador(id 'principal', st jsonb, ancora timestamptz, revision int, ids text[], token text, atualizado_por, atualizado_em)
--     st = {stages[3]{name,minutes}, index, title, remaining, running, message, mode off|strip|full, service}
--     Restante = st.remaining - (agora - ancora) quando running (mesma conta do servidor.py original).
--   Funções: temporizador_estado(), temporizador_comando(acao, dados, revision, id), temporizador_link(trocar),
--            temporizador_tela(token) [sem login], temporizador_json/restante (internas).
--   Regras iguais ao original: ajuste só -60/+60/+300 s; etapa/reinício carrega pausado e limpa aviso;
--   título 1..60; aviso até 180; 3 etapas de 1..300 min; revisão e id de comando contra conflito/duplicidade.
--
-- Permissão (29/11): admin, extra "Time" ou escalado HOJE na Staff em "Gestão de culto".

alter table pessoas  add column if not exists "time" boolean not null default false;
alter table convites add column if not exists "time" boolean not null default false;

do $$ declare f text := pg_get_functiondef('public.cadastro_auto'::regproc); begin
  if position('"time"' in f) = 0 then
    f := replace(f, 'midia, sorteador, status)', 'midia, sorteador, "time", status)');
    f := replace(f, 'coalesce(c.sorteador, false), ''aprovado'')', 'coalesce(c.sorteador, false), coalesce(c."time", false), ''aprovado'')');
    execute f;
  end if;
end $$;

create or replace function public.pode_temporizador() returns boolean
language sql stable security definer set search_path to 'public' as $$
  select coalesce((select papel = 'admin' or "time" from pessoas where id = auth.uid() and status = 'aprovado' and not banco), false)
      or exists (
        select 1 from pessoas p
          join escalas e on e.area = 'staff' and e.data = hoje_sp()
          cross join lateral jsonb_array_elements(case when jsonb_typeof(e.d->'funcoes') = 'array' then e.d->'funcoes' else '[]' end) f
          cross join lateral jsonb_array_elements_text(case when jsonb_typeof(f->'pessoas') = 'array' then f->'pessoas' else '[]' end) n
         where p.id = auth.uid() and p.status = 'aprovado' and not p.banco
           and norm_nome(f->>'nome') = norm_nome('Gestão de culto') and midia_nome_bate(n, p.apelido, p.nome))
$$;

revoke execute on function public.temporizador_comando(text,jsonb,integer,text), public.temporizador_estado(), public.temporizador_link(boolean) from public, anon;
grant execute on function public.temporizador_comando(text,jsonb,integer,text), public.temporizador_estado(), public.temporizador_link(boolean), public.pode_temporizador() to authenticated;
grant execute on function public.temporizador_tela(text) to anon, authenticated;

-- ===== 2026-11-30-conexoes.sql =====
-- Aba "Conexões": cartão de cada conexão (logo, dia, horário, local, endereço e até 2 contatos).
-- Todos veem (inclusive sem login). Edita: administrador ou o LÍDER da própria conexão.
create table if not exists conexoes_info (
  conexao text primary key,                       -- id da conexão em config.conexoes (ex.: 'betel')
  logo text not null default '',
  dia text not null default '',
  horario text not null default '',
  local text not null default '',                 -- ex.: "Na casa da família Silva" / "Nos lares"
  endereco text not null default '',
  contatos jsonb not null default '[]',           -- até 2: [{nome, whatsapp}]
  atualizado_por uuid, atualizado_por_nome text, atualizado_em timestamptz not null default now()
);
alter table conexoes_info enable row level security;

create or replace function public.pode_editar_conexao(p_conexao text) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select is_admin() or exists (select 1 from pessoas where id = auth.uid() and status = 'aprovado' and not banco
                                 and papel = 'lider' and conexao = p_conexao)
$$;
grant execute on function public.pode_editar_conexao(text) to anon, authenticated;

drop policy if exists conexoes_ler on conexoes_info;
create policy conexoes_ler on conexoes_info for select to anon, authenticated using (true);
drop policy if exists conexoes_criar on conexoes_info;
create policy conexoes_criar on conexoes_info for insert to authenticated with check (pode_editar_conexao(conexao) and sessao_pode_escrever());
drop policy if exists conexoes_editar on conexoes_info;
create policy conexoes_editar on conexoes_info for update to authenticated using (pode_editar_conexao(conexao)) with check (pode_editar_conexao(conexao) and sessao_pode_escrever());
drop policy if exists conexoes_apagar on conexoes_info;
create policy conexoes_apagar on conexoes_info for delete to authenticated using (is_admin());
grant select on conexoes_info to anon, authenticated;
grant insert, update, delete on conexoes_info to authenticated;

-- valida e carimba quem alterou
create or replace function public.conexoes_info_guarda() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare c jsonb := '[]'; x jsonb;
begin
  if not exists (select 1 from config g, jsonb_array_elements(g.d->'conexoes') k where g.id = 'geral' and k->>'id' = new.conexao) then
    raise exception 'Conexão inválida.'; end if;
  new.dia := left(trim(new.dia), 40); new.horario := left(trim(new.horario), 40); new.local := left(trim(new.local), 120);
  new.endereco := left(trim(new.endereco), 200); new.logo := left(trim(new.logo), 500);
  if jsonb_typeof(new.contatos) <> 'array' then new.contatos := '[]'; end if;
  for x in select * from jsonb_array_elements(new.contatos) limit 2 loop
    if trim(coalesce(x->>'nome','')) <> '' or trim(coalesce(x->>'whatsapp','')) <> '' then
      c := c || jsonb_build_array(jsonb_build_object('nome', left(trim(coalesce(x->>'nome','')), 60), 'whatsapp', left(trim(coalesce(x->>'whatsapp','')), 30)));
    end if;
  end loop;
  new.contatos := c;
  new.atualizado_por := auth.uid(); new.atualizado_por_nome := notif_nome(auth.uid()); new.atualizado_em := now();
  return new;
end $$;
drop trigger if exists conexoes_info_guarda on conexoes_info;
create trigger conexoes_info_guarda before insert or update on conexoes_info for each row execute function conexoes_info_guarda();

-- logo: o líder/admin envia para imagens/conexoes/<id>/...
drop policy if exists img_conexao_enviar on storage.objects;
create policy img_conexao_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'imagens' and (storage.foldername(name))[1] = 'conexoes' and pode_editar_conexao((storage.foldername(name))[2]));

-- ---------- Quadro da Mídia (estilo Trello) com lembretes e notificações (04/12/2026; migração "quadro_midia") ----------
-- Só quem tem o cargo extra "Mídia Agenda" (pessoas.midia_agenda) e os administradores leem e escrevem.

-- 1) Cargo novo (também no convite por e-mail)
alter table public.pessoas  add column if not exists midia_agenda boolean not null default false;
alter table public.convites add column if not exists midia_agenda boolean not null default false;

do $$ declare f text := pg_get_functiondef('public.cadastro_auto'::regproc); begin
  if position('midia_agenda' in f) = 0 then
    f := replace(f, 'sorteador, "time", status)', 'sorteador, "time", midia_agenda, status)');
    f := replace(f, 'coalesce(c."time", false), ''aprovado'')', 'coalesce(c."time", false), coalesce(c.midia_agenda, false), ''aprovado'')');
    if position('midia_agenda' in f) = 0 then raise exception 'cadastro_auto: não achei onde incluir midia_agenda'; end if;
    execute f;
  end if;
end $$;

create or replace function public.pode_midia_agenda() returns boolean
language sql stable security definer set search_path to 'public' as $$
  select coalesce((select papel = 'admin' or midia_agenda from pessoas where id = auth.uid() and status = 'aprovado' and not banco), false)
$$;
revoke all on function public.pode_midia_agenda() from public;
grant execute on function public.pode_midia_agenda() to authenticated;

-- 2) Tabelas
create table if not exists public.midia_listas (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 60),
  ordem double precision not null default 0,
  criado_em timestamptz not null default now()
);
create table if not exists public.midia_cartoes (
  id uuid primary key default gen_random_uuid(),
  lista_id uuid not null references public.midia_listas(id) on delete restrict,
  titulo text not null check (length(trim(titulo)) between 1 and 200),
  descricao text not null default '' check (length(descricao) <= 5000),
  ordem double precision not null default 0,
  prazo timestamptz,
  lembrete timestamptz,
  responsaveis uuid[] not null default '{}',
  etiquetas text[] not null default '{}',
  checklist jsonb not null default '[]' check (jsonb_typeof(checklist) = 'array'),
  concluido boolean not null default false,
  arquivado boolean not null default false,
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  lembrete_enviado boolean not null default false
);
create index if not exists midia_cartoes_lista_idx on public.midia_cartoes (lista_id, ordem);
create index if not exists midia_cartoes_lembrete_idx on public.midia_cartoes (lembrete) where not lembrete_enviado;
create table if not exists public.midia_comentarios (
  id uuid primary key default gen_random_uuid(),
  cartao_id uuid not null references public.midia_cartoes(id) on delete cascade,
  texto text not null check (length(trim(texto)) between 1 and 2000),
  por uuid default auth.uid(),
  por_nome text not null default '',
  em timestamptz not null default now()
);
create index if not exists midia_comentarios_cartao_idx on public.midia_comentarios (cartao_id, em);

insert into public.midia_listas (nome, ordem)
select v.nome, v.ordem from (values ('A fazer', 10::double precision), ('Fazendo', 20), ('Feito', 30)) v(nome, ordem)
where not exists (select 1 from public.midia_listas);

-- 3) Permissões (RLS): só pode_midia_agenda(). Colunas: criar qualquer um com o cargo; renomear, reordenar e apagar (vazia) só admin.
alter table public.midia_listas      enable row level security;
alter table public.midia_cartoes     enable row level security;
alter table public.midia_comentarios enable row level security;
revoke all on public.midia_listas, public.midia_cartoes, public.midia_comentarios from anon;
grant select, insert, update, delete on public.midia_listas, public.midia_cartoes, public.midia_comentarios to authenticated;

drop policy if exists mlistas_ler on public.midia_listas;
create policy mlistas_ler on public.midia_listas for select to authenticated using (pode_midia_agenda());
drop policy if exists mlistas_criar on public.midia_listas;
create policy mlistas_criar on public.midia_listas for insert to authenticated with check (pode_midia_agenda() and sessao_pode_escrever());
drop policy if exists mlistas_editar on public.midia_listas;
create policy mlistas_editar on public.midia_listas for update to authenticated using (is_admin()) with check (is_admin() and sessao_pode_escrever());
drop policy if exists mlistas_apagar on public.midia_listas;
create policy mlistas_apagar on public.midia_listas for delete to authenticated
  using (is_admin() and not exists (select 1 from public.midia_cartoes c where c.lista_id = midia_listas.id));

drop policy if exists mcartoes_ler on public.midia_cartoes;
create policy mcartoes_ler on public.midia_cartoes for select to authenticated using (pode_midia_agenda());
drop policy if exists mcartoes_criar on public.midia_cartoes;
create policy mcartoes_criar on public.midia_cartoes for insert to authenticated with check (pode_midia_agenda() and sessao_pode_escrever());
drop policy if exists mcartoes_editar on public.midia_cartoes;
create policy mcartoes_editar on public.midia_cartoes for update to authenticated using (pode_midia_agenda()) with check (pode_midia_agenda() and sessao_pode_escrever());
drop policy if exists mcartoes_apagar on public.midia_cartoes;
create policy mcartoes_apagar on public.midia_cartoes for delete to authenticated using (pode_midia_agenda() and sessao_pode_escrever());

drop policy if exists mcom_ler on public.midia_comentarios;
create policy mcom_ler on public.midia_comentarios for select to authenticated using (pode_midia_agenda());
drop policy if exists mcom_criar on public.midia_comentarios;
create policy mcom_criar on public.midia_comentarios for insert to authenticated with check (pode_midia_agenda() and sessao_pode_escrever());
drop policy if exists mcom_apagar on public.midia_comentarios;
create policy mcom_apagar on public.midia_comentarios for delete to authenticated using (pode_midia_agenda() and (por = auth.uid() or is_admin()));

-- Quem pode ser responsável: quem tem o cargo Mídia Agenda e os administradores (só nome e apelido).
create or replace function public.midia_agenda_pessoas() returns table (id uuid, nome text, apelido text)
language sql stable security definer set search_path to 'public' as $$
  select p.id, p.nome, coalesce(p.apelido, '') from pessoas p
   where pode_midia_agenda() and p.status = 'aprovado' and not p.banco and (p.midia_agenda or p.papel = 'admin')
   order by norm_nome(coalesce(nullif(p.apelido, ''), p.nome))
$$;
revoke all on function public.midia_agenda_pessoas() from public;
grant execute on function public.midia_agenda_pessoas() to authenticated;

-- 4) Gatilhos: carimbos, lembrete, histórico e aviso de responsável
create or replace function public.midia_cartao_guarda() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  new.titulo := left(trim(new.titulo), 200);
  new.etiquetas := coalesce((select array_agg(distinct left(trim(e), 30)) from unnest(new.etiquetas) e where trim(e) <> ''), '{}');
  new.responsaveis := coalesce((select array_agg(distinct r) from unnest(new.responsaveis) r where r is not null), '{}');
  if tg_op = 'INSERT' then
    new.criado_por := coalesce(auth.uid(), new.criado_por); new.criado_em := now(); new.lembrete_enviado := false;
  else
    new.criado_por := old.criado_por; new.criado_em := old.criado_em;
    if new.lembrete is distinct from old.lembrete then new.lembrete_enviado := false; end if;
  end if;
  new.atualizado_em := now();
  return new;
end $$;
drop trigger if exists midia_cartao_guarda on public.midia_cartoes;
create trigger midia_cartao_guarda before insert or update on public.midia_cartoes for each row execute function midia_cartao_guarda();

create or replace function public.midia_cartao_depois() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare novos uuid[]; t text := coalesce(new.titulo, old.titulo);
begin
  if tg_op = 'DELETE' then
    insert into historico (acao, tipo, resumo, antes) values ('excluiu', 'quadro', 'Quadro da Mídia: apagou "'||t||'"', to_jsonb(old));
    return old;
  end if;
  if tg_op = 'INSERT' then
    insert into historico (acao, tipo, resumo, depois) values ('criou', 'quadro',
      'Quadro da Mídia: criou "'||t||'" em '||coalesce((select nome from midia_listas where id = new.lista_id), '?'), to_jsonb(new));
    novos := new.responsaveis;
  else
    if new.lista_id is distinct from old.lista_id then
      insert into historico (acao, tipo, resumo) values ('editou', 'quadro', 'Quadro da Mídia: moveu "'||t||'" de '
        ||coalesce((select nome from midia_listas where id = old.lista_id), '?')||' para '||coalesce((select nome from midia_listas where id = new.lista_id), '?'));
    end if;
    if new.concluido and not old.concluido then
      insert into historico (acao, tipo, resumo) values ('editou', 'quadro', 'Quadro da Mídia: concluiu "'||t||'"');
    end if;
    select coalesce(array_agg(r), '{}') into novos from unnest(new.responsaveis) r where not (r = any(old.responsaveis));
  end if;
  if cardinality(novos) > 0 then
    perform notificar('quadro', '📌 Você foi adicionado em: '||t,
      coalesce('Prazo: '||to_char(new.prazo at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI'), 'Quadro da Mídia'),
      '/#quadro/'||new.id, novos);
  end if;
  return new;
end $$;
drop trigger if exists midia_cartao_depois on public.midia_cartoes;
create trigger midia_cartao_depois after insert or update or delete on public.midia_cartoes for each row execute function midia_cartao_depois();

create or replace function public.midia_comentario_guarda() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  new.por := auth.uid(); new.em := now(); new.texto := left(trim(new.texto), 2000);
  new.por_nome := coalesce(notif_nome(auth.uid()), '');
  return new;
end $$;
drop trigger if exists midia_comentario_guarda on public.midia_comentarios;
create trigger midia_comentario_guarda before insert on public.midia_comentarios for each row execute function midia_comentario_guarda();

-- 5) Lembretes (a cada 5 minutos) e resumo dos prazos (todo dia às 8h de Brasília)
create or replace function public.midia_lembretes() returns int
language plpgsql security definer set search_path to 'public' as $$
declare c record; n int := 0;
begin
  for c in select * from midia_cartoes
            where lembrete is not null and lembrete <= now() and not lembrete_enviado and not concluido and not arquivado
            for update skip locked loop
    perform notificar('quadro', '⏰ Lembrete: '||c.titulo,
      coalesce('Prazo: '||to_char(c.prazo at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI'), 'Quadro da Mídia'),
      '/#quadro/'||c.id,
      case when cardinality(c.responsaveis) > 0 then c.responsaveis else array[c.criado_por] end);
    update midia_cartoes set lembrete_enviado = true where id = c.id;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.midia_resumo_prazos() returns int
language plpgsql security definer set search_path to 'public' as $$
declare r record; n int := 0; hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  for r in
    select u,
           count(*) filter (where (c.prazo at time zone 'America/Sao_Paulo')::date = hoje) as hoje_n,
           count(*) filter (where c.prazo < now() and (c.prazo at time zone 'America/Sao_Paulo')::date < hoje) as atras_n,
           string_agg(c.titulo, ' · ' order by c.prazo) as titulos
      from midia_cartoes c cross join lateral unnest(c.responsaveis) u
     where not c.concluido and not c.arquivado and c.prazo is not null
       and (c.prazo at time zone 'America/Sao_Paulo')::date <= hoje
     group by u
  loop
    perform notificar('quadro', '📌 Quadro da Mídia: '
        ||concat_ws(' · ', case when r.hoje_n > 0 then r.hoje_n||' vence'||case when r.hoje_n > 1 then 'm' else '' end||' hoje' end,
                           case when r.atras_n > 0 then r.atras_n||' atrasado'||case when r.atras_n > 1 then 's' else '' end end),
      r.titulos, '/#quadro', array[r.u]);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.midia_lembretes(), public.midia_resumo_prazos() from public, anon, authenticated;

-- Tempo real entre aparelhos
do $$ begin
  begin alter publication supabase_realtime add table public.midia_listas; exception when others then null; end;
  begin alter publication supabase_realtime add table public.midia_cartoes; exception when others then null; end;
  begin alter publication supabase_realtime add table public.midia_comentarios; exception when others then null; end;
end $$;

-- Agendamentos (pg_cron). No teste local não existe: só avisa.
do $$ begin
  create extension if not exists pg_cron;
  perform cron.unschedule(jobid) from cron.job where jobname in ('midia-lembretes', 'midia-resumo-prazos');
  perform cron.schedule('midia-lembretes', '*/5 * * * *', 'select public.midia_lembretes()');
  perform cron.schedule('midia-resumo-prazos', '0 11 * * *', 'select public.midia_resumo_prazos()'); -- 11h UTC = 8h em Brasília
exception when others then raise notice 'pg_cron indisponível: %', sqlerrm;
end $$;
