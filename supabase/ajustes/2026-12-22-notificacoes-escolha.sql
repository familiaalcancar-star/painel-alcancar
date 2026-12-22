-- Notificações (22/12/2026): cada aparelho escolhe o que recebe (servir, cultos, eventos)
-- e quem serve é avisado 5 dias, 2 dias e 1 dia antes (12h) e 2 horas antes do culto.
alter table public.push_inscricoes add column if not exists prefs jsonb not null default '{"servir":true,"cultos":true,"eventos":true}';

create or replace function public.push_prefs(p_endpoint text, p_prefs jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if jsonb_typeof(p_prefs) <> 'object' then raise exception 'preferências inválidas'; end if;
  update push_inscricoes set prefs = jsonb_build_object(
      'servir', coalesce((p_prefs->>'servir')::boolean, true),
      'cultos', coalesce((p_prefs->>'cultos')::boolean, true),
      'eventos', coalesce((p_prefs->>'eventos')::boolean, true))
   where endpoint = p_endpoint;
end $$;
revoke execute on function public.push_prefs(text, jsonb) from public;
grant execute on function public.push_prefs(text, jsonb) to anon, authenticated;

create or replace function public.push_prefs_ler(p_endpoint text)
returns jsonb language sql security definer set search_path = public as $$
  select prefs from push_inscricoes where endpoint = p_endpoint
$$;
revoke execute on function public.push_prefs_ler(text) from public;
grant execute on function public.push_prefs_ler(text) to anon, authenticated;

-- 5, 2 e 1 dia antes (ao meio-dia)
do $$ declare f text; begin
  select pg_get_functiondef('public.lembretes_escala()'::regprocedure) into f;
  f := replace(f, 'generate_series(1, 2) k', 'unnest(array[1, 2, 5]) k');
  f := replace(f, $a$else '📅 Você serve em 2 dias — ' end$a$, $a$else '📅 Você serve em ' || r.k || ' dias — ' end$a$);
  if position('array[1, 2, 5]' in f) = 0 then raise exception 'trecho não encontrado'; end if;
  execute f;
end $$;

-- 2 horas antes do culto (roda junto com lembretes_24h, a cada 10 min)
create or replace function public.lembretes_escala_horas() returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0; v_agora timestamp := now() at time zone 'America/Sao_Paulo'; v_hoje text := (now() at time zone 'America/Sao_Paulo')::date::text;
begin
  for r in
    with itens as (
      select p.id pessoa, e.culto, e.area, f->>'nome' funcao, coalesce(nullif(e.d->>'cultoNome',''), cfg_culto(e.culto)->>'nome') cn,
             coalesce(nullif(e.d->>'hora',''), cfg_culto(e.culto)->>'hora') hora
        from escalas e
        cross join lateral jsonb_array_elements(case when jsonb_typeof(e.d->'funcoes') = 'array' then e.d->'funcoes' else '[]' end) f
        cross join lateral jsonb_array_elements_text(case when jsonb_typeof(f->'pessoas') = 'array' then f->'pessoas' else '[]' end) nm
        join pessoas p on p.status = 'aprovado' and not coalesce(p.banco, false) and midia_nome_bate(nm, p.apelido, p.nome)
       where e.data = v_hoje
      union
      select p.id, e.culto, e.area, null, coalesce(nullif(e.d->>'cultoNome',''), cfg_culto(e.culto)->>'nome'), coalesce(nullif(e.d->>'hora',''), cfg_culto(e.culto)->>'hora')
        from escalas e join pessoas p on p.status = 'aprovado' and not coalesce(p.banco, false) and coalesce(p.conexao, '') <> ''
         and jsonb_typeof(e.d->'conexoes') = 'array' and e.d->'conexoes' ? p.conexao
       where e.data = v_hoje and e.area in ('direcao', 'superkids'))
    select pessoa, culto, min(cn) cn, min(hora) hora,
           string_agg(distinct cfg_area(area) || coalesce(' (' || funcao || ')', ''), ' · ') corpo
      from itens group by pessoa, culto
  loop
    continue when ler_hora(r.hora) is null;
    if v_agora >= (v_hoje::date + ler_hora(r.hora)) - interval '2 hours' and v_agora < (v_hoje::date + ler_hora(r.hora)) - interval '1 hour'
       and exists (select 1 from push_inscricoes where usuario = r.pessoa)
       and not exists (select 1 from lembretes_enviados where chave = 'esc2h:'||r.pessoa||':'||v_hoje||':'||r.culto) then
      insert into lembretes_enviados (chave) values ('esc2h:'||r.pessoa||':'||v_hoje||':'||r.culto);
      perform notificar('lembrete', '⏰ Daqui a 2 horas você serve — ' || r.cn || ' ' || r.hora, r.corpo || ' · Chegue com antecedência para o check-in.', '/#checkin', array[r.pessoa]);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
revoke execute on function public.lembretes_escala_horas() from public, anon, authenticated;

do $$ begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'lembretes-escala-horas';
  perform cron.schedule('lembretes-escala-horas', '*/10 * * * *', 'select public.lembretes_escala_horas()');
end $$;
