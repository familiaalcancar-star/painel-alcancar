-- Quadro da Mídia: só o cargo "Mídia Agenda" (e admin) lê e escreve; histórico; aviso ao responsável; lembretes.
select set_config('request.jwt.claim.sub','',false);
update pessoas set midia_agenda = true where id in ('00000000-0000-0000-0000-0000000000d0','00000000-0000-0000-0000-0000000000d1');
insert into push_inscricoes(endpoint,usuario,p256dh,auth) values ('e-d0','00000000-0000-0000-0000-0000000000d0','x','x'),('e-d1','00000000-0000-0000-0000-0000000000d1','x','x'),('e-0a','00000000-0000-0000-0000-00000000000a','x','x');
select ok('Três colunas padrão: A fazer, Fazendo, Feito', (select string_agg(nome, ',' order by ordem) from midia_listas) = 'A fazer,Fazendo,Feito');
select t('Mídia Agenda vê as colunas','d0','select * from midia_listas','ok');
select t('Sem o cargo NÃO vê as colunas','b1','select * from midia_listas','bloq');
select t('Visitante NÃO vê','anon','select * from midia_cartoes','bloq');
select t('Mídia Agenda cria cartão','d0',$q$insert into midia_cartoes(lista_id,titulo) select id,'Arte do Natal' from midia_listas where nome='A fazer'$q$,'ok');
select t('Sem o cargo NÃO cria cartão','b1',$q$insert into midia_cartoes(lista_id,titulo) select id,'X' from midia_listas where nome='A fazer'$q$,'bloq');
select t('Mídia Agenda cria coluna','d0',$q$insert into midia_listas(nome,ordem) values ('Revisão',40)$q$,'ok');
select t('Mídia Agenda NÃO renomeia coluna (só admin)','d0',$q$update midia_listas set nome='Y' where nome='Fazendo'$q$,'bloq');
select t('Admin renomeia coluna','0a',$q$update midia_listas set nome='Em andamento' where nome='Fazendo'$q$,'ok');
update midia_listas set nome='Em andamento' where nome='Fazendo'; insert into midia_listas(nome,ordem) values ('Revisão',40);
select t('Quem pode ser responsável: Mídia Agenda e admins','d0','select 1/(count(*) = 3)::int from midia_agenda_pessoas()','ok');
select t('Sem o cargo NÃO lista responsáveis','b1','select 1/(count(*) > 0)::int from midia_agenda_pessoas()','bloq');

-- Cartão real (fora do t) criado pelo Avisador com o Avisador2 como responsável
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000d0',false);
delete from net.chamadas;
insert into midia_cartoes(id,lista_id,titulo,responsaveis,prazo,lembrete) select '00000000-0000-0000-0000-00000000ca01', id, ' Vídeo da Cantata ',
  array['00000000-0000-0000-0000-0000000000d1'::uuid], now() - interval '1 day', now() - interval '1 minute' from midia_listas where nome='A fazer';
select ok('Cartão guarda quem criou e o título sem espaços', (select criado_por = '00000000-0000-0000-0000-0000000000d0' and titulo = 'Vídeo da Cantata' from midia_cartoes where id='00000000-0000-0000-0000-00000000ca01'));
select ok('Histórico: criou cartão', exists (select 1 from historico where tipo='quadro' and resumo like 'Quadro da Mídia: criou "Vídeo da Cantata"%'));
select ok('Responsável recebe "📌 Você foi adicionado em"', exists (select 1 from notificacoes where tipo='quadro' and titulo='📌 Você foi adicionado em: Vídeo da Cantata' and para = array['00000000-0000-0000-0000-0000000000d1'::uuid] and url='/#quadro/00000000-0000-0000-0000-00000000ca01'));
update midia_cartoes set responsaveis = responsaveis || '00000000-0000-0000-0000-00000000000a'::uuid where id='00000000-0000-0000-0000-00000000ca01';
select ok('Só o novo responsável é avisado', (select count(*) from notificacoes where tipo='quadro' and titulo like '📌 Você foi%') = 2
  and exists (select 1 from notificacoes where titulo like '📌 Você foi%' and para = array['00000000-0000-0000-0000-00000000000a'::uuid]));
update midia_cartoes set lista_id = (select id from midia_listas where nome='Em andamento') where id='00000000-0000-0000-0000-00000000ca01';
select ok('Histórico: moveu cartão', exists (select 1 from historico where resumo = 'Quadro da Mídia: moveu "Vídeo da Cantata" de A fazer para Em andamento'));
select set_config('request.jwt.claim.sub','',false);
select ok('Lembrete: 1 cartão na hora', midia_lembretes() = 1);
select ok('Lembrete: envia para os responsáveis e marca como enviado', (select lembrete_enviado from midia_cartoes where id='00000000-0000-0000-0000-00000000ca01')
  and exists (select 1 from notificacoes where titulo='⏰ Lembrete: Vídeo da Cantata' and para @> array['00000000-0000-0000-0000-0000000000d1'::uuid]));
select ok('Lembrete não sai duas vezes', midia_lembretes() = 0);
update midia_cartoes set lembrete = now() - interval '30 seconds' where id='00000000-0000-0000-0000-00000000ca01';
select ok('Mudou o lembrete: volta a ser enviado', not (select lembrete_enviado from midia_cartoes where id='00000000-0000-0000-0000-00000000ca01') and midia_lembretes() = 1);
select ok('Resumo das 8h: um aviso por responsável', midia_resumo_prazos() = 2);
select ok('Resumo das 8h: avisa os atrasados', exists (select 1 from notificacoes where titulo = '📌 Quadro da Mídia: 1 atrasado' and para = array['00000000-0000-0000-0000-0000000000d1'::uuid]));
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000d1',false);
update midia_cartoes set concluido = true where id='00000000-0000-0000-0000-00000000ca01';
select ok('Histórico: concluiu cartão', exists (select 1 from historico where resumo = 'Quadro da Mídia: concluiu "Vídeo da Cantata"'));
insert into midia_comentarios(cartao_id,texto) values ('00000000-0000-0000-0000-00000000ca01','Já está na pasta');
select ok('Comentário guarda quem escreveu', (select por = '00000000-0000-0000-0000-0000000000d1' and por_nome = 'Avisador2' from midia_comentarios limit 1));
select set_config('request.jwt.claim.sub','',false);
select ok('Concluído não recebe lembrete', (select count(*) from (select midia_lembretes()) x) = 1 and not exists (select 1 from midia_cartoes where id='00000000-0000-0000-0000-00000000ca01' and not lembrete_enviado and lembrete <= now() and not concluido));
select t('Outra pessoa NÃO apaga o comentário de alguém','d0','delete from midia_comentarios','bloq');
select t('Quem escreveu apaga o próprio comentário','d1','delete from midia_comentarios','ok');
select t('Admin NÃO apaga coluna com cartões','0a',$q$delete from midia_listas where nome='Em andamento'$q$,'bloq');
select t('Admin apaga coluna vazia','0a',$q$delete from midia_listas where nome='Revisão'$q$,'ok');
select t('Mídia Agenda apaga cartão','d0',$q$delete from midia_cartoes where id='00000000-0000-0000-0000-00000000ca01'$q$,'ok');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000d0',false);
delete from midia_cartoes where id='00000000-0000-0000-0000-00000000ca01';
select ok('Histórico: apagou cartão (comentários vão junto)', exists (select 1 from historico where resumo = 'Quadro da Mídia: apagou "Vídeo da Cantata"') and not exists (select 1 from midia_comentarios));
select set_config('request.jwt.claim.sub','',false);
-- Convite por e-mail leva o cargo Mídia Agenda
insert into auth.users values ('00000000-0000-0000-0000-0000000000ab','agenda@x') on conflict do nothing;
insert into convites(email,papel,midia_agenda) values ('agenda@x','leitura',true);
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000ab',false);
insert into cadastros(id,nome,email,apelido,whatsapp,conexao,papel) values ('00000000-0000-0000-0000-0000000000ab','Agenda Teste','agenda@x.com','','11900001111','betel','lider');
select set_config('request.jwt.claim.sub','',false);
select ok('Convite por e-mail aprova já com o cargo Mídia Agenda', (select midia_agenda and status='aprovado' from pessoas where id='00000000-0000-0000-0000-0000000000ab'));
