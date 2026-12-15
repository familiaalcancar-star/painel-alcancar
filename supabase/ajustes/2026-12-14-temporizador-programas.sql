-- Temporizador (14/12/2026): de 1 a 12 etapas e programações salvas por nome (Manhã, Noite, eventos); ação 'programa' carrega uma delas.
create or replace function public.temporizador_comando(p_acao text, p_dados jsonb, p_revision integer, p_id text)
 returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare t temporizador; s jsonb; idx int; tx text; md text; amt int; e jsonb; clean jsonb := '[]'; nm text; mi int; sv text; at text;
  agora double precision := extract(epoch from clock_timestamp());
begin
  if not pode_temporizador() then raise exception 'Sem permissão para o temporizador.'; end if;
  if p_id is null or length(p_id) not between 1 and 100 then raise exception 'Comando sem identificador válido.'; end if;
  select * into t from temporizador where id = 'principal' for update;
  if p_id = any(t.ids) then return temporizador_json(t); end if;
  if p_revision is distinct from t.revision then raise exception 'Outro operador alterou o painel. Confira os dados e tente novamente.'; end if;
  s := t.st || jsonb_build_object('remaining', temporizador_restante(t));
  p_dados := coalesce(p_dados, '{}');
  if p_acao = 'run' then
    if jsonb_typeof(p_dados->'value') <> 'boolean' then raise exception 'Estado inválido.'; end if;
    s := s || jsonb_build_object('running', (p_dados->>'value')::boolean);
    -- etapa "até o horário": ao iniciar, acerta pelo relógio
    if (p_dados->>'value')::boolean and s ? 'alvo' then s := s || jsonb_build_object('remaining', (s->>'alvo')::double precision - agora); end if;
  elsif p_acao = 'adjust' then
    amt := (p_dados->>'seconds')::int;
    if amt is null or amt not in (-60, 60, 300) then raise exception 'Ajuste inválido.'; end if;
    s := s || jsonb_build_object('remaining', (s->>'remaining')::double precision + amt);
    if s ? 'alvo' then s := s || jsonb_build_object('alvo', (s->>'alvo')::double precision + amt); end if;
  elsif p_acao = 'set' then
    amt := (p_dados->>'seconds')::int;
    if amt is null or amt not between 0 and 36000 then raise exception 'Use um tempo de 0 a 600 minutos.'; end if;
    s := (s - 'alvo') || jsonb_build_object('remaining', amt);
  elsif p_acao = 'ate' then
    at := p_dados->>'hora';
    if at is null or at !~ '^([01]\d|2[0-3]):[0-5]\d$' then raise exception 'Horário inválido.'; end if;
    s := s || jsonb_build_object('alvo', extract(epoch from (((clock_timestamp() at time zone 'America/Sao_Paulo')::date + at::time) at time zone 'America/Sao_Paulo')));
    s := s || jsonb_build_object('remaining', (s->>'alvo')::double precision - agora);
  elsif p_acao in ('select', 'reset') then
    idx := case when p_acao = 'select' then (p_dados->>'index')::int else (s->>'index')::int end;
    if idx is null or idx < 0 or idx >= jsonb_array_length(s->'stages') then raise exception 'Etapa inválida.'; end if;
    at := s->'stages'->idx->>'ate';
    s := (s - 'alvo') || jsonb_build_object('index', idx, 'title', s->'stages'->idx->>'name', 'remaining', coalesce((s->'stages'->idx->>'minutes')::int, 0) * 60,
                                 'running', false, 'message', '', 'mode', 'off');
    -- Horário da etapa só vale se estiver a no máximo 6 h (para frente ou para trás) de agora:
    -- evita que a programação da noite (ex.: até 22:10) dispare 13 h de contagem no culto da manhã.
    if at ~ '^([01]\d|2[0-3]):[0-5]\d$'
       and abs(extract(epoch from (((clock_timestamp() at time zone 'America/Sao_Paulo')::date + at::time) at time zone 'America/Sao_Paulo')) - agora) <= 21600 then
      s := s || jsonb_build_object('alvo', extract(epoch from (((clock_timestamp() at time zone 'America/Sao_Paulo')::date + at::time) at time zone 'America/Sao_Paulo')));
      s := s || jsonb_build_object('remaining', (s->>'alvo')::double precision - agora);
    end if;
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
    if jsonb_typeof(p_dados->'stages') <> 'array' or jsonb_array_length(p_dados->'stages') not between 1 and 12 then raise exception 'Use de 1 a 12 etapas.'; end if;
    for e in select * from jsonb_array_elements(p_dados->'stages') loop
      nm := trim(coalesce(e->>'name', ''));
      mi := case when jsonb_typeof(e->'minutes') = 'number' and (e->>'minutes') ~ '^\d+$' then (e->>'minutes')::int end;
      at := nullif(trim(coalesce(e->>'ate', '')), '');
      if at is not null and at !~ '^([01]\d|2[0-3]):[0-5]\d$' then raise exception 'Horário inválido em “%”.', nm; end if;
      if length(nm) not between 1 and 60 or (at is null and (mi is null or mi not between 1 and 300)) then raise exception 'Cada etapa precisa de nome e de minutos (1 a 300) ou de um horário.'; end if;
      clean := clean || jsonb_build_array(jsonb_build_object('name', nm, 'minutes', coalesce(mi, 0)) || case when at is null then '{}'::jsonb else jsonb_build_object('ate', at) end);
    end loop;
    sv := trim(coalesce(p_dados->>'service', ''));
    if length(sv) not between 1 and 40 then raise exception 'Dê um nome à programação (até 40 letras).'; end if;
    s := s || jsonb_build_object('stages', clean, 'service', sv, 'programas', coalesce(s->'programas', '{}'::jsonb) || jsonb_build_object(sv, clean));
    if (s->>'index')::int >= jsonb_array_length(clean) then s := s || jsonb_build_object('index', 0); end if;
  elsif p_acao = 'programa' then
    sv := p_dados->>'service';
    if sv is null or not coalesce(s->'programas', '{}'::jsonb) ? sv then raise exception 'Programação não encontrada.'; end if;
    s := (s - 'alvo') || jsonb_build_object('service', sv, 'stages', s->'programas'->sv, 'index', 0, 'title', s->'programas'->sv->0->>'name',
           'remaining', coalesce((s->'programas'->sv->0->>'minutes')::int, 0) * 60, 'running', false, 'message', '', 'mode', 'off');
    at := s->'stages'->0->>'ate';
    if at ~ '^([01]\d|2[0-3]):[0-5]\d$'
       and abs(extract(epoch from (((clock_timestamp() at time zone 'America/Sao_Paulo')::date + at::time) at time zone 'America/Sao_Paulo')) - agora) <= 21600 then
      s := s || jsonb_build_object('alvo', extract(epoch from (((clock_timestamp() at time zone 'America/Sao_Paulo')::date + at::time) at time zone 'America/Sao_Paulo')));
      s := s || jsonb_build_object('remaining', (s->>'alvo')::double precision - agora);
    end if;
  else
    raise exception 'Comando desconhecido.';
  end if;
  update temporizador set st = s, ancora = clock_timestamp(), revision = revision + 1,
         ids = (array_append(ids, p_id))[greatest(1, array_length(ids,1) - 48):],
         atualizado_por = auth.uid(), atualizado_em = now()
   where id = 'principal' returning * into t;
  return temporizador_json(t);
end $function$;
