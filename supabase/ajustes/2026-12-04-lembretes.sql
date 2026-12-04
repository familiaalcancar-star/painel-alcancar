-- ---------- Lembretes automáticos (04/12/2026) ----------
-- 1) Quem serve: 2 dias antes e 1 dia antes, por volta do meio-dia (nome na escala ou conexão escalada na Direção/Super Kids).
-- 2) Todos (com ou sem cadastro, até quem só instalou o app): 24 horas antes de cada evento e de cada dia de culto.

-- Aparelhos sem login também podem receber (usuario vazio = só os avisos gerais).
alter table public.push_inscricoes alter column usuario drop not null;
alter table public.notificacoes add column if not exists todos boolean not null default false;
alter table public.notificacoes alter column para set default '{}';

create or replace function public.push_inscrever_publico(p_endpoint text, p_p256dh text, p_auth text, p_aparelho text default '')
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(p_endpoint,'') !~ '^https://' or length(p_endpoint) > 1000 then raise exception 'endereço inválido'; end if;
  insert into push_inscricoes (endpoint, usuario, p256dh, auth, aparelho)
  values (p_endpoint, auth.uid(), left(p_p256dh, 200), left(p_auth, 100), left(coalesce(p_aparelho,''), 160))
  on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, aparelho = excluded.aparelho, em = now(),
    usuario = coalesce(excluded.usuario, push_inscricoes.usuario);
end $$;
revoke execute on function public.push_inscrever_publico(text,text,text,text) from public;
grant execute on function public.push_inscrever_publico(text,text,text,text) to anon, authenticated;

-- Ao sair da conta: o aparelho continua recebendo os avisos gerais, mas não os da pessoa.
create or replace function public.push_cancelar(p_endpoint text)
returns void language sql security definer set search_path = public as $$
  update push_inscricoes set usuario = null where endpoint = p_endpoint and usuario = auth.uid();
$$;

-- Aviso para todos os aparelhos inscritos.
create or replace function public.notificar_todos(p_tipo text, p_titulo text, p_corpo text, p_url text)
returns void language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  insert into notificacoes (tipo, titulo, corpo, url, para, todos)
  values (p_tipo, left(p_titulo, 120), left(coalesce(p_corpo,''), 240), coalesce(p_url,'/'), '{}', true)
  returning id into v_id;
  perform net.http_post(url := 'https://znuxdxwnunagvkjekmgc.supabase.co/functions/v1/notificar',
    body := jsonb_build_object('id', v_id), headers := '{"Content-Type":"application/json"}'::jsonb);
exception when others then raise warning 'notificar_todos: %', sqlerrm;
end $$;
revoke execute on function public.notificar_todos(text,text,text,text) from public, anon, authenticated;

-- Cada lembrete sai uma vez só.
create table if not exists public.lembretes_enviados (chave text primary key, em timestamptz not null default now());
alter table public.lembretes_enviados enable row level security;
revoke all on public.lembretes_enviados from anon, authenticated;

-- "19:30", "19h30", "20h", "9h" → horário; vazio → null.
create or replace function public.ler_hora(t text) returns time language sql immutable as $$
  select case when m is null then null else make_time(least(m[1]::int, 23), coalesce(nullif(m[2],'')::int, 0), 0) end
  from (select regexp_match(coalesce(t,''), '(\d{1,2})\s*(?:[:h]\s*(\d{2})?)') m) x
$$;

-- Rótulos da configuração.
create or replace function public.cfg_culto(p_id text) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select c from config, jsonb_array_elements(d->'cultos') c where id = 'geral' and c->>'id' = p_id), jsonb_build_object('id', p_id, 'nome', p_id, 'hora', ''))
$$;
create or replace function public.cfg_area(p_id text) returns text language sql stable security definer set search_path = public as $$
  select coalesce((select a->>'nome' from config, jsonb_array_elements(d->'areas') a where id = 'geral' and a->>'id' = p_id), p_id)
$$;
revoke execute on function public.cfg_culto(text) from public, anon, authenticated;
revoke execute on function public.cfg_area(text) from public, anon, authenticated;

-- 1) Quem serve: roda todo dia ao meio-dia (horário de Brasília).
create or replace function public.lembretes_escala() returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0; v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  for r in
    with alvo as (select (v_hoje + k)::text dia, k from generate_series(1, 2) k),
    itens as (
      select p.id pessoa, a.k, e.data, e.culto, e.area, f->>'nome' funcao, e.d->>'cultoNome' cn, e.d->>'hora' hora
        from alvo a join escalas e on e.data = a.dia
        cross join lateral jsonb_array_elements(case when jsonb_typeof(e.d->'funcoes') = 'array' then e.d->'funcoes' else '[]' end) f
        cross join lateral jsonb_array_elements_text(case when jsonb_typeof(f->'pessoas') = 'array' then f->'pessoas' else '[]' end) nm
        join pessoas p on p.status = 'aprovado' and not coalesce(p.banco, false) and midia_nome_bate(nm, p.apelido, p.nome)
      union
      select p.id, a.k, e.data, e.culto, e.area, null, e.d->>'cultoNome', e.d->>'hora'
        from alvo a join escalas e on e.data = a.dia and e.area in ('direcao', 'superkids')
        join pessoas p on p.status = 'aprovado' and not coalesce(p.banco, false) and coalesce(p.conexao, '') <> ''
         and jsonb_typeof(e.d->'conexoes') = 'array' and e.d->'conexoes' ? p.conexao),
    linhas as (
      select i.pessoa, i.k, i.data, i.culto,
             (case when cfg_culto(i.culto)->>'nome' ~* 'noite' then '🌙 ' else '☀️ ' end)
             || coalesce(nullif(i.cn, ''), cfg_culto(i.culto)->>'nome') || ' ' || coalesce(nullif(i.hora, ''), cfg_culto(i.culto)->>'hora') rot,
             cfg_area(i.area) || coalesce(' (' || string_agg(distinct i.funcao, ', ') || ')', ' (sua conexão)') txt
        from itens i group by i.pessoa, i.k, i.data, i.culto, i.cn, i.hora, i.area),
    por_culto as (
      select pessoa, k, data, culto, rot || ': ' || string_agg(txt, ' · ' order by txt) linha from linhas group by pessoa, k, data, culto, rot)
    select pessoa, k, data, string_agg(linha, ' | ' order by culto) corpo from por_culto group by pessoa, k, data
  loop
    if exists (select 1 from push_inscricoes where usuario = r.pessoa)
       and not exists (select 1 from lembretes_enviados where chave = 'esc:'||r.pessoa||':'||r.data||':'||r.k) then
      insert into lembretes_enviados (chave) values ('esc:'||r.pessoa||':'||r.data||':'||r.k);
      perform notificar('lembrete',
        case when r.k = 1 then '📅 Amanhã você serve — ' else '📅 Você serve em 2 dias — ' end
          || (array['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'])[extract(dow from r.data::date)::int + 1] || ' ' || to_char(r.data::date, 'DD/MM'),
        r.corpo, '/#escala', array[r.pessoa]);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
revoke execute on function public.lembretes_escala() from public, anon, authenticated;

-- 2) Para todos: 24 horas antes de cada evento e de cada dia de culto. Roda a cada 10 minutos.
-- Sem horário: avisa ao meio-dia da véspera. Se a hora do aviso já passou há mais de 2 horas (ex.: evento criado em cima), não avisa.
create or replace function public.lembretes_24h() returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0; v_agora timestamp := now() at time zone 'America/Sao_Paulo'; v_hoje date := v_agora::date;
  v_quando timestamp; v_cultos text; v_ini time; v_dias jsonb;
begin
  -- Eventos (pelo primeiro dia)
  for r in select id, d, data::date dia, ler_hora(d->>'hora') h from eventos where data between v_hoje::text and (v_hoje + 2)::text loop
    v_quando := case when r.h is null then (r.dia - 1) + time '12:00' else (r.dia + r.h) - interval '24 hours' end;
    if v_agora >= v_quando and v_agora < v_quando + interval '2 hours'
       and not exists (select 1 from lembretes_enviados where chave = 'ev:'||r.id||':'||r.dia) then
      insert into lembretes_enviados (chave) values ('ev:'||r.id||':'||r.dia);
      perform notificar_todos('evento', '📣 Amanhã: ' || coalesce(r.d->>'titulo', 'Evento'),
        concat_ws(' · ', nullif(r.d->>'hora', ''), nullif(r.d->>'local', '')), '/#agenda');
      n := n + 1;
    end if;
  end loop;
  -- Dias de culto (domingos da configuração e cultos extras da escala)
  select coalesce(d->'diasCulto', '[0]') into v_dias from config where id = 'geral';
  for r in
    select dia from (
      select (v_hoje + k) dia from generate_series(0, 2) k where v_dias @> to_jsonb(extract(dow from v_hoje + k)::int)
      union select data::date from escalas where data between v_hoje::text and (v_hoje + 2)::text) x
  loop
    with c as (
      select cc->>'id' id, cc->>'nome' nome, cc->>'hora' hora, false esp from config, jsonb_array_elements(d->'cultos') cc
       where id = 'geral' and v_dias @> to_jsonb(extract(dow from r.dia)::int)
      union
      (select distinct on (e.culto) e.culto, coalesce(nullif(e.d->>'cultoNome',''), cfg_culto(e.culto)->>'nome'), coalesce(nullif(e.d->>'hora',''), cfg_culto(e.culto)->>'hora'), coalesce(e.d->>'cultoNome','') <> ''
        from escalas e where e.data = r.dia::text order by e.culto, coalesce(e.d->>'cultoNome','') desc)),
    u as (select distinct on (id) * from c order by id, esp desc)
    select string_agg((case when cfg_culto(id)->>'nome' ~* 'noite' then '🌙 ' else '☀️ ' end) || nome || ' ' || hora, ' · ' order by ler_hora(hora)),
           min(ler_hora(hora)) into v_cultos, v_ini from u
     where not (esp and exists (select 1 from eventos ev where ev.data = r.dia::text));  -- culto especial com evento no mesmo dia: o evento já avisa
    continue when v_cultos is null or v_ini is null;
    v_quando := (r.dia + v_ini) - interval '24 hours';
    if v_agora >= v_quando and v_agora < v_quando + interval '2 hours'
       and not exists (select 1 from lembretes_enviados where chave = 'culto:'||r.dia) then
      insert into lembretes_enviados (chave) values ('culto:'||r.dia);
      perform notificar_todos('culto', '⛪ Amanhã tem culto na Família Alcançar', v_cultos || ' · Vem e vê!', '/');
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
revoke execute on function public.lembretes_24h() from public, anon, authenticated;

do $$ begin
  perform cron.unschedule(jobid) from cron.job where jobname in ('lembretes-escala', 'lembretes-24h');
  perform cron.schedule('lembretes-escala', '0 15 * * *', 'select public.lembretes_escala()');   -- 15h UTC = 12h em Brasília
  perform cron.schedule('lembretes-24h', '*/10 * * * *', 'select public.lembretes_24h()');
end $$;
