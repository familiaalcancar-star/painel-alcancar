/* Parte 2 — Escala agrupada por dia + filtro. Uso: node teste/testar-escala-dia.js
   Hoje no teste = data real do computador; os dados de dezembro/2026 vêm de dados-exportados/. */
const base = require('./base-teste');
(async () => {
  const t = await base('escala-dia', 8132); const { conferir } = t;
  const prox = (() => { const d = new Date(); for (let i = 0; i < 14; i++) { if (d.getDay() === 0) break; d.setDate(d.getDate()+1); } return d.toLocaleDateString('en-CA'); })();

  console.log('Líder Betel (não admin) — celular');
  let p = await t.abrir('betel', '#escala');
  await p.waitForSelector('.card.dia');
  conferir(!(await p.$('table.esc')), 'não mostra mais a tabela grande');
  conferir((await p.$$('.card.dia')).length >= 4, 'um card por dia ('+(await p.$$('.card.dia')).length+')');
  conferir(await p.$('#dia-'+prox+'.aberto'), 'abre no próximo domingo ('+prox+')');
  conferir(/^Dom · \d\d\/\d\d$/.test((await p.textContent('#dia-'+prox+' .dia-t')).trim()), 'título "Dom · dd/mm"');
  const res = await p.textContent('#dia-2026-12-27 .dia-res');
  conferir(/Direção:/.test(res) && /Super Kids:/.test(res) && /☀️/.test(res) && /🌙/.test(res), 'fechado: resumo de Direção e Super Kids com ☀️ e 🌙');
  conferir(await p.$('#dia-2026-12-20 .dia-obs') && /Cantata de Natal/.test(await p.textContent('#dia-2026-12-20 .dia-h')), 'observação especial vira etiqueta no dia (Cantata de Natal)');
  const abas = await p.$$eval('#dia-'+prox+' .dia-aba', b => b.map(x => x.textContent.trim()));
  conferir(abas.length === 2 && /☀️ Manhã 9h30/.test(abas[0]) && /🌙 Noite 18h30/.test(abas[1]), 'abas ☀️ Manhã 9h30 e 🌙 Noite 18h30 ' + abas.join(' | '));
  const ordem = await p.$$eval('#dia-'+prox+' .dia-area .an', a => a.map(x => x.textContent));
  conferir(ordem[0] === 'Direção do culto' && ordem[ordem.length-1] === 'Louvor', 'áreas na ordem (Louvor por último)');
  await p.click('#dia-'+prox+' .dia-aba.noite');
  conferir(await p.$eval('#dia-'+prox+' .dia-aba.noite', b => b.getAttribute('aria-selected') === 'true' && getComputedStyle(b).backgroundColor === 'rgb(30, 136, 229)'), 'aba Noite selecionada em azul');
  await t.foto(p, 'celular');
  await p.click('#dia-'+prox+' [data-det="'+prox+'|noite|direcao"]');
  conferir(await p.$('[data-voltar]') && /Direção do culto/.test(await p.textContent('#view')), 'tocar na área abre o detalhe');
  await p.click('[data-voltar]'); await p.waitForSelector('.card.dia');
  conferir(await p.$eval('#dia-'+prox+' .dia-aba.noite', b => b.getAttribute('aria-selected') === 'true'), 'volta com o mesmo dia e culto abertos');
  await p.click('#dia-2026-12-27 .dia-h');
  conferir(await p.$('#dia-2026-12-27.aberto') && !(await p.$('#dia-'+prox+'.aberto')), 'abre outro dia (um por vez)');
  await p.reload(); await p.waitForSelector('.card.dia');
  conferir(await p.$('#dia-2026-12-27.aberto'), 'lembra o dia aberto depois de recarregar');
  conferir(!(await p.$('.dia-ck')), 'sem botões de check-in para quem não tem Gestão');
  conferir(await p.$('[data-exp="csv"]') && await p.$('[data-per="xlsx"]') && await p.$('[data-per="pdf"]'), 'exportar (planilha, Excel, PDF) continua');
  conferir(await p.$('[data-mes="1"]') && await p.$('[data-mes="-1"]'), 'navegação por mês continua');

  // Filtro por conexão
  await p.click('[data-ef-abrir]'); await p.waitForSelector('[data-ef-form]');
  conferir(await p.$eval('#efDe', i => i.value) === '2026-12-01' && await p.$eval('#efAte', i => i.value) === '2026-12-31', 'período padrão = mês mostrado');
  await p.selectOption('#efC', 'herois'); await p.click('[data-ef-form] [type=submit]'); await p.waitForSelector('.ef-resumo'); await p.waitForFunction(() => !/Filtrando/.test(document.querySelector('#view').textContent));
  let dias = await p.$$eval('.card.dia', cs => cs.map(c => c.id));
  conferir(dias.join() === 'dia-2026-12-13,dia-2026-12-20', 'conexão Heróis: só os dias em que serve ' + dias.join());
  conferir(await p.$('#dia-2026-12-13.aberto'), 'abre o primeiro dia encontrado');
  conferir(await p.$$eval('#dia-2026-12-13 .dia-area.hl .an', a => a.map(x => x.textContent).join()) === 'Super Kids', 'destaca a área (Super Kids)');
  conferir(await p.$('#dia-2026-12-20 .hl-t') !== null, 'destaca a área também no card fechado');
  await t.foto(p, 'filtro-conexao');
  await p.click('[data-mes="1"]'); await p.waitForTimeout(400); await p.waitForFunction(() => !/Filtrando/.test(document.querySelector('#view').textContent));
  conferir(/01\/01 a 31\/01\/2027/.test(await p.textContent('.ef-resumo')), 'mudar de mês leva o filtro para o novo mês');
  await p.click('[data-mes="-1"]'); await p.waitForTimeout(400);
  await p.click('.ef-bar [data-ef-limpar]'); await p.waitForTimeout(150);
  conferir(!(await p.$('.ef-resumo')) && (await p.$$('.card.dia')).length >= 4, 'Limpar filtro volta ao mês inteiro');

  // Filtro por pessoa (sugestões de nomes)
  await p.click('[data-ef-abrir]'); await p.check('[data-ef-form] input[value="pessoa"]');
  conferir(await p.$('#efQ[list="dlPessoas"]') && await p.$('#dlPessoas option'), 'campo de nome com sugestões');
  await p.fill('#efQ', 'Yara'); await p.click('[data-ef-form] [type=submit]'); await p.waitForSelector('.ef-resumo'); await p.waitForFunction(() => !/Filtrando/.test(document.querySelector('#view').textContent));
  dias = await p.$$eval('.card.dia', cs => cs.map(c => c.id));
  conferir(dias.length >= 1 && dias.includes('dia-2026-12-13'), 'pessoa: dias em que Yara serve ' + dias.join());
  conferir(await p.$('#dia-2026-12-13 .dia-aba.noite.hl') && await p.$eval('#dia-2026-12-13 .dia-aba.noite', b => b.getAttribute('aria-selected') === 'true'), 'abre no culto em que a pessoa serve (noite)');
  await p.click('[data-ef-abrir]'); await p.fill('#efDe', '2026-12-01'); await p.fill('#efAte', '2027-06-01'); await p.click('[data-ef-form] [type=submit]');
  conferir(/até 4 meses/.test(await p.textContent('[data-ef-form]')), 'avisa o limite de 4 meses');
  conferir(!p.erros.length, 'sem erros na página ' + p.erros.join(' | '));
  await p.context().close();

  console.log('Gestão (não admin): botões de check-in por culto');
  p = await t.abrir('gestao', '#escala', {storage:{escDiaAberto:'2026-12-20'}}); await p.waitForSelector('.card.dia.aberto');
  conferir(await p.$('#dia-2026-12-20.aberto'), 'abre o dia guardado');
  conferir(await p.$('#dia-2026-12-20 [data-ck-pdf="2026-12-20|manha"]') && await p.$('#dia-2026-12-20 [data-ck-xls="2026-12-20|manha"]'), 'check-in PDF e Excel no culto aberto');
  const dl = p.waitForEvent('download', {timeout:8000}).catch(() => null);
  await p.click('#dia-2026-12-20 [data-ck-xls="2026-12-20|manha"]');
  conferir(!!(await dl), 'baixa o Excel do check-in');
  conferir(!p.erros.length, 'sem erros na página ' + p.erros.join(' | '));
  await p.context().close();

  console.log('Visitante (sem login)');
  p = await t.abrir(null, '#escala'); await p.waitForSelector('.card.dia');
  conferir(await p.$('.card.dia.aberto .dia-area.fechada') && !(await p.$('.dia-area[data-det]')), 'visitante vê o dia sem abrir detalhes');
  await p.click('[data-ef-abrir]');
  conferir(!(await p.$('[data-ef-form] input[value="pessoa"]')), 'visitante não filtra por pessoa');
  conferir(!p.erros.length, 'sem erros na página ' + p.erros.join(' | '));
  await p.context().close();
  await t.fim();
})().catch(e => { console.error(e); process.exit(2); });
