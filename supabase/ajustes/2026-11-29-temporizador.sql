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
