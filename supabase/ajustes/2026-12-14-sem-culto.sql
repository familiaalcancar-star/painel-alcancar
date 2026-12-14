-- Cultos cancelados (14/12/2026): config.semCulto = ["AAAA-MM-DD_culto", ...]. O app esconde esses cultos e o lembrete de 24 h não avisa.
-- 20/12/2026: sem culto pela manhã (só a Cantata de Natal à noite). As escalas da manhã desse dia foram apagadas.
update config set d = d || jsonb_build_object('semCulto', coalesce(d->'semCulto','[]'::jsonb) || '["2026-12-20_manha"]'::jsonb)
 where id = 'geral' and not coalesce(d->'semCulto','[]'::jsonb) ? '2026-12-20_manha';
delete from escalas where data = '2026-12-20' and culto = 'manha';
-- lembretes_24h: na lista de cultos do dia, ignora os que estão em config.semCulto
-- (aplicado com replace no corpo da função: "... and not coalesce(d->'semCulto','[]') ? (r.dia::text || '_' || (cc->>'id'))").
