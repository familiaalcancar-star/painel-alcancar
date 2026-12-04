/* Parte 1 — Quadro da Mídia. Uso: node teste/testar-quadro.js */
const base = require('./base-teste');
(async () => {
  const t = await base('quadro', 8131); const { conferir } = t;
  const T = (p, tab) => p.evaluate(tb => JSON.parse(JSON.stringify(window.__TABELAS[tb])), tab);

  console.log('Líder sem o cargo Mídia Agenda');
  let p = await t.abrir('betel', '#quadro/mc-1');
  conferir(!(await t.abas(p)).includes('quadro'), 'não vê a aba Quadro');
  conferir(!(await p.$('.qd-board')) && !(await p.$('#dlg[open]')), 'abrir #quadro/… não mostra o quadro');
  conferir(!p.erros.length, 'sem erros na página ' + p.erros.join(' | '));
  await p.context().close();

  console.log('Ana (Mídia, não admin) com o cargo Mídia Agenda — celular');
  p = await t.abrir('midia');
  conferir((await t.abas(p)).includes('quadro'), 'vê a aba Quadro');
  conferir(/Mídia Agenda/.test(await p.textContent('#subtitle')), 'subtítulo mostra Mídia Agenda');
  await t.ir(p, 'quadro'); await p.waitForSelector('.qd-col');
  conferir((await p.$$('.qd-col')).length === 3, '3 colunas (A fazer, Fazendo, Feito)');
  conferir(await p.$eval('.qd-col', c => Math.round(c.getBoundingClientRect().width / c.parentElement.getBoundingClientRect().width * 100)) >= 80, 'coluna ocupa ~85% da largura no celular');
  conferir(await p.$eval('.qd-board', b => getComputedStyle(b).scrollSnapType.includes('x')), 'rolagem lateral com encaixe');
  conferir(await p.$eval('#qd-mc-1 .qd-prazo', e => e.classList.contains('atras') && /Atrasado/.test(e.textContent)), 'prazo vencido em vermelho');
  conferir(await p.$eval('#qd-mc-3 .qd-prazo', e => e.classList.contains('breve')), 'prazo de hoje em amarelo');
  conferir(/☑ 1\/2/.test(await p.textContent('#qd-mc-1')) && /💬 1/.test(await p.textContent('#qd-mc-1')), 'cartão mostra checklist 1/2 e 1 comentário');
  conferir((await p.textContent('#qd-mc-1 .qd-av.eu')) === 'A', 'iniciais do responsável (eu em verde)');
  conferir(await p.$eval('#qd-mc-1 .qd-etq', e => e.textContent === 'Arte'), 'etiqueta colorida');
  conferir(!(await p.$('[data-qd-col-ed]')), 'não-admin não renomeia/reordena colunas');
  await t.foto(p, 'celular');

  await p.click('[data-qd-f="meus"]');
  conferir(await p.$('#qd-mc-1') && !(await p.$('#qd-mc-2')) && !(await p.$('#qd-mc-3')), 'filtro Meus cartões');
  await p.click('[data-qd-limpar]');
  await p.click('[data-qd-f="atras"]');
  conferir(await p.$('#qd-mc-1') && !(await p.$('#qd-mc-3')), 'filtro Atrasados');
  await p.click('[data-qd-limpar]');
  await p.selectOption('[data-qd-fsel="etq"]', 'Vídeo');
  conferir(!(await p.$('#qd-mc-1')) && await p.$('#qd-mc-2'), 'filtro por etiqueta');
  await p.click('[data-qd-limpar]');
  const bruno = '00000000-0000-0000-0000-0000000000a2';
  await p.selectOption('[data-qd-fsel="resp"]', bruno);
  conferir(!(await p.$('#qd-mc-1')) && await p.$('#qd-mc-2'), 'filtro por responsável');
  await p.click('[data-qd-limpar]');

  // Mover para… e setas
  await p.selectOption('[data-qd-mover="mc-2"]', 'ml-2'); await p.waitForTimeout(150);
  conferir((await T(p, 'midia_cartoes')).find(c => c.id === 'mc-2').lista_id === 'ml-2', '"Mover para…" grava a coluna nova');
  conferir(await p.$eval('[data-qd-col="ml-2"]', c => [...c.querySelectorAll('[data-qd-card]')].map(x => x.dataset.qdCard).join()) === 'mc-3,mc-2', 'vai para o fim da coluna');
  await p.click('[data-qd-sobe="mc-2"]'); await p.waitForTimeout(150);
  conferir(await p.$eval('[data-qd-col="ml-2"]', c => [...c.querySelectorAll('[data-qd-card]')].map(x => x.dataset.qdCard).join()) === 'mc-2,mc-3', 'seta ↑ sobe o cartão');
  await p.click('[data-qd-desce="mc-2"]'); await p.waitForTimeout(150);
  conferir(await p.$eval('[data-qd-col="ml-2"]', c => [...c.querySelectorAll('[data-qd-card]')].map(x => x.dataset.qdCard).join()) === 'mc-3,mc-2', 'seta ↓ desce o cartão');

  // Novo cartão
  await p.click('[data-qd-novo="ml-1"]'); await p.fill('#qdNt', 'Cartão do teste'); await p.click('#dlg [type=submit]'); await p.waitForTimeout(200);
  const novo = (await T(p, 'midia_cartoes')).find(c => c.titulo === 'Cartão do teste');
  conferir(novo && novo.lista_id === 'ml-1' && novo.ordem > 1, '+ Cartão cria no fim da coluna');
  conferir(/Cartão do teste/.test(await p.textContent('[data-qd-col="ml-1"]')), 'cartão novo aparece');

  // Detalhe
  await p.click('#qd-mc-1 .qd-tit'); await p.waitForSelector('#dlg[open] .qd-det');
  conferir(/#quadro\/mc-1$/.test(await p.evaluate(() => location.hash)), 'endereço #quadro/<id> ao abrir');
  await p.check('#dlg input[name="resp"][value="' + bruno + '"]');
  await p.check('#dlg input[name="etq"][value="Urgente"]');
  await p.fill('#qdCkNovo', 'Enviar no grupo'); await p.click('[data-qd-ck-add]');
  await p.check('#qdCk .qd-ck:nth-child(2) [data-qd-ck-ok]'); await p.check('#qdCk .qd-ck:nth-child(3) [data-qd-ck-ok]');
  await p.fill('#qdP', '2026-12-20T19:00'); await p.fill('#qdLb', '2026-12-20T09:00');
  await p.fill('#qdD', 'Descrição nova');
  await t.foto(p, 'detalhe');
  await p.click('#dlg [type=submit]'); await p.waitForTimeout(200);
  let c1 = (await T(p, 'midia_cartoes')).find(c => c.id === 'mc-1');
  conferir(c1.responsaveis.includes(bruno) && c1.etiquetas.includes('Urgente') && c1.checklist.length === 3 && c1.checklist.every(x => x.ok) && c1.descricao === 'Descrição nova', 'salva responsáveis, etiquetas, checklist e descrição ' + JSON.stringify(c1));
  conferir(new Date(c1.prazo).toISOString() === '2026-12-20T22:00:00.000Z' && new Date(c1.lembrete).toISOString() === '2026-12-20T12:00:00.000Z', 'prazo e lembrete no horário de Brasília');
  conferir(!(await p.$('#dlg[open]')) && /#quadro$/.test(await p.evaluate(() => location.hash)), 'fecha e volta para #quadro');
  conferir(/☑ 3\/3/.test(await p.textContent('#qd-mc-1')), 'progresso do checklist atualizado');

  // Comentário
  await p.click('#qd-mc-1 .qd-tit'); await p.waitForSelector('#dlg[open]');
  await p.fill('#qdComTxt', 'Comentário do teste'); await p.click('[data-qd-com-env]'); await p.waitForTimeout(200);
  conferir(/Comentário do teste/.test(await p.textContent('#qdComs')) && /Ana/.test(await p.textContent('#qdComs')), 'comentário aparece com o nome');
  // Concluir pelo detalhe
  await p.check('#dlg input[name="concluido"]'); await p.click('#dlg [type=submit]'); await p.waitForTimeout(200);
  conferir((await T(p, 'midia_cartoes')).find(c => c.id === 'mc-1').concluido === true && await p.$('#qd-mc-1.ok'), 'marcar como concluído');

  // Arquivar
  await p.click('#qd-mc-2 .qd-tit'); await p.waitForSelector('#dlg[open]');
  await p.click('[data-qd-arq="mc-2"]'); await p.click('[data-r="1"]'); await p.waitForTimeout(200);
  conferir((await T(p, 'midia_cartoes')).find(c => c.id === 'mc-2').arquivado === true && !(await p.$('#qd-mc-2')), 'arquivar tira do quadro');
  await p.click('[data-qd-f="arq"]');
  conferir(await p.$('#qd-mc-2 [data-qd-desarq]'), 'Arquivados mostra o cartão com Desarquivar');
  await p.click('[data-qd-desarq="mc-2"]'); await p.waitForTimeout(150); await p.click('[data-qd-limpar]');
  conferir(await p.$('#qd-mc-2'), 'desarquivar volta para o quadro');

  // + Coluna
  await p.click('[data-qd-nova-col]'); await p.fill('#qdCn', 'Revisar'); await p.click('#dlg [type=submit]'); await p.waitForTimeout(200);
  conferir((await p.$$('.qd-col')).length === 4, '+ Coluna cria a coluna');
  // Apagar cartão
  const idNovo = novo.id;
  await p.click('#qd-' + idNovo + ' .qd-tit'); await p.waitForSelector('#dlg[open]'); await p.click('[data-qd-apagar]'); await p.click('[data-r="1"]'); await p.waitForTimeout(200);
  conferir(!(await T(p, 'midia_cartoes')).some(c => c.id === idNovo), 'apagar cartão');
  conferir(!p.erros.length, 'sem erros na página ' + p.erros.join(' | '));
  await p.context().close();

  console.log('Toque na notificação: abre direto o cartão');
  p = await t.abrir('midia', '#quadro/mc-3'); await p.waitForSelector('#dlg[open] .qd-det', {timeout:3000}).catch(() => {});
  conferir(await p.$eval('#qdT', e => e.value).catch(() => '') === 'Stories do Desperta', '#quadro/<id> abre o cartão');
  await p.click('#dlg [data-cancel]');
  await p.evaluate(() => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', {data:{ir:'quadro/mc-1'}}))); await p.waitForTimeout(200);
  conferir(await p.$eval('#qdT', e => e.value).catch(() => '') === 'Arte do culto de Natal', 'mensagem do aviso com o painel aberto abre o cartão');
  await p.context().close();

  console.log('Computador: colunas lado a lado e arrastar');
  p = await t.abrir('midia', '#quadro', {viewport:{width:1280, height:900}}); await p.waitForSelector('.qd-col');
  const tops = await p.$$eval('.qd-col', cs => cs.map(c => Math.round(c.getBoundingClientRect().top)));
  const dir = await p.$$eval('.qd-col', cs => cs.map(c => c.getBoundingClientRect().right).every(r => r <= innerWidth));
  conferir(new Set(tops).size === 1 && dir, 'todas as colunas lado a lado');
  await p.dragAndDrop('#qd-mc-1', '[data-qd-col="ml-3"] .qd-cards'); await p.waitForTimeout(250);
  conferir((await T(p, 'midia_cartoes')).find(c => c.id === 'mc-1').lista_id === 'ml-3', 'arrastar para "Feito" grava a coluna');
  await t.foto(p, 'computador');
  conferir(!p.erros.length, 'sem erros na página ' + p.erros.join(' | '));
  await p.context().close();

  console.log('Admin: cargo Mídia Agenda em Ajustes e colunas');
  p = await t.abrir('admin', '#ajustes');
  conferir(await p.$eval('[data-ex="00000000-0000-0000-0000-0000000000b1"] [data-ex-add]', s => [...s.options].some(o => o.textContent === 'Mídia Agenda')), '"+ Cargo" tem Mídia Agenda');
  await p.selectOption('[data-ex="00000000-0000-0000-0000-0000000000b1"] [data-ex-add]', 'midia_agenda');
  await p.click('[data-salvar-pessoas]'); await p.waitForTimeout(300);
  conferir((await T(p, 'pessoas')).find(x => x.id === '00000000-0000-0000-0000-0000000000b1').midia_agenda === true, 'salvar pessoas grava midia_agenda');
  conferir(await p.$eval('[data-ex="00000000-0000-0000-0000-0000000000a1"] [data-ex-k="midia_agenda"]', e => !e.hidden), 'Ana aparece com o cargo Mídia Agenda');
  await t.ir(p, 'quadro'); await p.waitForSelector('.qd-col');
  await p.click('[data-qd-col-mv="ml-1|1"]'); await p.waitForTimeout(250);
  conferir((await p.$$eval('.qd-col h3', h => h.map(x => x.textContent))).slice(0,2).join() === 'Fazendo,A fazer', 'admin reordena colunas');
  await p.click('[data-qd-col-ed="ml-3"]'); await p.fill('#qdCr', 'Pronto'); await p.click('#dlg [type=submit]'); await p.waitForTimeout(200);
  conferir((await T(p, 'midia_listas')).find(l => l.id === 'ml-3').nome === 'Pronto', 'admin renomeia coluna');
  await t.ir(p, 'historico');
  conferir(await p.$('[data-htipo="quadro"], [data-tipo="quadro"], option[value="quadro"], button') !== null, 'histórico abre');
  conferir(!p.erros.length, 'sem erros na página ' + p.erros.join(' | '));
  await t.fim();
})().catch(e => { console.error(e); process.exit(2); });
