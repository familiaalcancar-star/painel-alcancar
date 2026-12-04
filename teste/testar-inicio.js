/* Parte 3 — Início: card "Próximo culto" (ou evento, se vier antes) + slogan. Uso: node teste/testar-inicio.js */
const base = require('./base-teste');
(async () => {
  // Para testar o card do culto, tira os eventos entre hoje e o próximo domingo (o teste de evento antes do culto vem depois).
  const hj = new Date().toLocaleDateString('en-CA');
  const t = await base('inicio', 8133, D => { const px = (() => { const d = new Date(); for (let i = 0; i < 14; i++) { if (d.getDay() === 0) break; d.setDate(d.getDate()+1); } return d.toLocaleDateString('en-CA'); })();
    D.eventos = D.eventos.filter(e => !(e.data >= hj && e.data < px)); }); const { conferir } = t;
  const prox = (() => { const d = new Date(); for (let i = 0; i < 14; i++) { if (d.getDay() === 0) break; d.setDate(d.getDate()+1); } return d.toLocaleDateString('en-CA'); })();
  const longo = new Date(prox+'T12:00:00').toLocaleDateString('pt-BR', {weekday:'long', day:'numeric', month:'long'}).replace(/^./, c => c.toUpperCase());

  console.log('Líder Betel (não admin)');
  let p = await t.abrir('betel');
  conferir(!(await p.$('.mini-grid')) && !/Em seguida/.test(await p.textContent('#view')), 'sem o bloco grande da escala ("Em seguida")');
  conferir(!(await p.$('.hero details.area')), 'sem as áreas da escala no topo');
  conferir(/Próximo culto/.test(await p.textContent('.hero.prox .when')), 'card "Próximo culto"');
  conferir((await p.textContent('.hero.prox h2')).trim() === longo, 'data por extenso: ' + longo);
  conferir(/☀️ 9h30 · 🌙 18h30/.test(await p.textContent('.prox-hora')), 'horários ☀️ 9h30 · 🌙 18h30');
  conferir(/maps/.test(await p.getAttribute('.prox-bts a', 'href')) && /Como chegar/.test(await p.textContent('.prox-bts a')), 'botão Como chegar');
  conferir(await p.$('.slogan') && /Refaça sua história/.test(await p.textContent('.slogan h2')) && /Você é nosso convidado\. Vem e vê!/.test(await p.textContent('.slogan p')), 'slogan "Refaça sua história"');
  conferir(await p.$eval('.slogan h2', h => /Bricolage/.test(getComputedStyle(h).fontFamily) && parseFloat(getComputedStyle(h).fontSize) >= 34), 'slogan com a fonte dos títulos, grande');
  conferir(await p.$eval('.slogan .s1', s => getComputedStyle(s).color === 'rgb(30, 136, 229)') && await p.$eval('.slogan .s3', s => getComputedStyle(s).color === 'rgb(61, 170, 53)'), 'cores da logo');
  const txt = await p.textContent('#view');
  conferir(['Eventos', 'Redes sociais', 'Onde estamos'].every(s => txt.includes(s)), 'resto da Início continua (Eventos, Redes, Onde estamos)');
  conferir(txt.indexOf('Refaça') < txt.indexOf('Eventos'), 'slogan logo abaixo do card');
  await t.foto(p, 'celular');
  await p.click('[data-ver-escala]'); await p.waitForSelector('.card.dia');
  conferir(await p.evaluate(() => location.hash) === '#escala' && await p.$('#dia-'+prox+'.aberto'), '"Ver escala ›" abre a Escala no dia');
  conferir(!p.erros.length, 'sem erros na página ' + p.erros.join(' | '));
  await p.context().close();

  console.log('Evento antes do próximo culto');
  const amanha = (() => { const d = new Date(); d.setDate(d.getDate()+1); return d.toLocaleDateString('en-CA'); })();
  const ev = [{id:'ev-antes', d:{titulo:'Noite de Louvor', data:amanha, hora:'19h30', local:'Praça Central'}}];
  p = await t.abrir('betel', '', {storage:{mockEventosExtra:JSON.stringify(ev)}});
  if (amanha < prox) {
    conferir(/Próximo evento/.test(await p.textContent('.hero.prox .when')) && /Noite de Louvor/.test(await p.textContent('.hero.prox')), 'mostra o evento quando vem antes do culto');
    conferir(/Pra%C3%A7a%20Central|Praça Central/.test(decodeURIComponent(await p.getAttribute('.prox-bts a', 'href'))), 'Como chegar vai para o local do evento');
    await p.click('.prox-bts [data-abrir="ev|ev-antes"]'); await p.waitForTimeout(300);
    conferir(await p.$('#dlg[open]') && /Noite de Louvor/.test(await p.textContent('#dlg')), '"Ver evento" abre o evento');
  } else console.log('  (hoje é sábado ou domingo: teste de evento antes do culto pulado)');
  conferir(!p.erros.length, 'sem erros na página ' + p.erros.join(' | '));
  await p.context().close();

  console.log('Admin: aviso de cadastros continua no topo; Gestão: botões do dia');
  p = await t.abrir('admin');
  conferir(await p.$eval('#view', v => { const a = v.querySelector('.card.pend'), b = v.querySelector('.hero.prox'); return !!a && !!b && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); }), 'aviso de cadastros acima do card');
  await p.context().close();
  p = await t.abrir('gestao');
  conferir(await p.$('.hero.prox [data-dia-ficha]') && await p.$('.hero.prox [data-dia-csv]'), 'Check-in do dia e Planilha do dia continuam');
  await p.context().close();
  p = await t.abrir(null);
  conferir(await p.$('.hero.prox') && await p.$('.slogan') && !(await p.$('[data-dia-csv]')), 'visitante vê card e slogan');
  conferir(!p.erros.length, 'sem erros na página ' + p.erros.join(' | '));
  await p.context().close();
  await t.fim();
})().catch(e => { console.error(e); process.exit(2); });
