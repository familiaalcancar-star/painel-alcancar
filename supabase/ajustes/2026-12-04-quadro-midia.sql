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
