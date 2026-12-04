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
