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
