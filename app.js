(() => {
/* Painel da Igreja Família Alcançar — versão 2.0 (Supabase).
   Mesma estrutura do painel feito no Claude (referencia/referencia-painel-atual.html);
   a camada de dados agora é o Supabase, e as permissões valem no banco (RLS). */
// Esconde o selo "Powered by Netlify" que o Netlify coloca por cima da página (cobria as abas).
// Qualquer elemento flutuante que não seja do painel, colocado direto no <body>, fica oculto.
(function(){
  const nosso = el => el.matches('.wrap, #tabs, #dlg, #chat, .toast, [role="dialog"], script, style, link, noscript');
  const esconder = () => [...document.body.children].forEach(el => {
    if (nosso(el)) return;
    const pos = getComputedStyle(el).position;
    if (/netlify/i.test(el.tagName + ' ' + el.id + ' ' + (typeof el.className === 'string' ? el.className : '')) || pos === 'fixed' || pos === 'sticky' || el.tagName === 'IFRAME')
      el.style.setProperty('display', 'none', 'important');
  });
  esconder(); new MutationObserver(esconder).observe(document.body, {childList:true});
})();
// Dia e hora atuais no topo (atualiza a cada 15 segundos).
(function(){
  const el = document.getElementById('relogio'); if (!el) return;
  const tic = () => { const d = new Date(); const t = d.toLocaleDateString('pt-BR', {weekday:'long', day:'2-digit', month:'2-digit'}) + ' · ' + d.toLocaleTimeString('pt-BR', {hour:'2-digit', minute:'2-digit'}); el.textContent = t.charAt(0).toUpperCase() + t.slice(1); };
  tic(); setInterval(tic, 15000);
  const b = document.createElement('button'); b.className = 'atualizar'; b.type = 'button'; b.textContent = '↻ Atualizar'; b.setAttribute('aria-label', 'Atualizar o painel');
  b.addEventListener('click', () => location.reload()); el.insertAdjacentElement('afterend', b);
})();
const sb = window.supabase.createClient(window.PAINEL.url, window.PAINEL.chave, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' }
});
const S = { pronto:false, sessao:undefined, uid:null, email:'', cfg:null, cfgLoaded:false, pessoas:{}, cadastros:{}, meuCad:null, membros:[], emails:{}, whatsAdm:'',
  prox:[], mesEsc:[], avisos:[], eventos:[], names:{}, tab:'inicio', filtro:'todas',
  mes: new Date().toISOString().slice(0,7) };
const TABS = [
  {id:'inicio', label:'Início', ic:'🏠'}, {id:'escala', label:'Escala', ic:'📋'}, {id:'minha', label:'Agenda', ic:'🗓️'}, {id:'avisos', label:'Avisos', ic:'📣'}, {id:'conexoes', label:'Conexões', ic:'🤝'},
  {id:'checkin', label:'Check-in', ic:'✅', gestao:true}, {id:'midia', label:'Checklist', ic:'🎬', midia:true}, {id:'quadro', label:'Quadro', ic:'📌', quadro:true}, {id:'historico', label:'Histórico', ic:'🕘', owner:true},
  {id:'ajustes', label:'Ajustes', ic:'⚙️', owner:true}, {id:'ajuda', label:'Ajuda', ic:'❓', hidden:true}];
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const slug = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'') || 'x';
const fmtDia = d => new Date(d+'T12:00:00').toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long'});
const fmtCurto = d => new Date(d+'T12:00:00').toLocaleDateString('pt-BR',{weekday:'short',day:'2-digit',month:'2-digit'});
const fmtQuando = iso => new Date(iso).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
const isoLocal = d => { const x=new Date(d); x.setMinutes(x.getMinutes()-x.getTimezoneOffset()); return x.toISOString().slice(0,10); };
const hoje = () => isoLocal(new Date());
const somaDias = (iso, n) => { const d=new Date(iso+'T12:00:00'); d.setDate(d.getDate()+n); return isoLocal(d); };
const primeiro = s => String(s||'').trim().split(/\s+/)[0] || '';
const nome = id => { const p = S.pessoas[id] || {}, c = (S.cadastros || {})[id] || {}, n = S.names[id] || {}; return p.apelido || n.apelido || c.apelido || primeiro(p.nome || n.nome || c.nome) || S.emails[id] || 'Alguém'; };
const nomeComp = id => { const p = S.pessoas[id] || {}, c = (S.cadastros || {})[id] || {}, x = S.names[id] || {}; const n = p.nome || c.nome || x.nome || S.emails[id] || 'Alguém', a = p.apelido || c.apelido || x.apelido; return a && a !== n ? n+' ('+a+')' : n; };
function confirmar(msg){ return new Promise(ok => {
  const o = document.createElement('div'); o.setAttribute('role','dialog'); o.setAttribute('aria-modal','true');
  o.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.72);display:flex;align-items:center;justify-content:center;padding:20px';
  o.innerHTML = '<div style="background:#161616;color:#f2f2f2;border:1px solid #333;border-radius:14px;max-width:420px;width:100%;padding:20px;font:15px/1.45 inherit"><p style="margin:0 0 18px;white-space:pre-line">'+esc(msg)+'</p><div style="display:flex;gap:10px;justify-content:flex-end"><button class="btn ghost" data-r="0">Cancelar</button><button class="btn danger" data-r="1">Confirmar</button></div></div>';
  o.addEventListener('click', e => { const b = e.target.closest('[data-r]'); if (!b && e.target !== o) return; e.stopPropagation(); o.remove(); ok(!!b && b.dataset.r === '1'); });
  // Com uma janela (dialog) aberta, a confirmação vai dentro dela para ficar por cima.
  (document.querySelector('dialog[open]') || document.body).appendChild(o); o.querySelector('[data-r="1"]').focus();
}); }
function toast(msg){ const t=document.createElement('div'); t.className='toast'; t.textContent=msg; document.body.appendChild(t); setTimeout(()=>t.remove(),3200); }

/* ---------- configuração ---------- */
const byNome = (a,b) => a.nome.localeCompare(b.nome,'pt-BR',{sensitivity:'base'});
const conexoes = () => ((S.cfg && S.cfg.conexoes) || []).slice().sort(byNome);
const cultos = () => (S.cfg && S.cfg.cultos) || [];
const ehLouvor = n => /^louvor$/i.test(String(n||'').trim());
const areas = () => { const l = (S.cfg && S.cfg.areas) || []; return [...l.filter(a => !ehLouvor(a.nome)), ...l.filter(a => ehLouvor(a.nome))]; };
const semLouvor = rows => rows.filter(r => !ehLouvor(r.area));
const diasCulto = () => (S.cfg && S.cfg.diasCulto) || [0];
const semCulto = () => (S.cfg && Array.isArray(S.cfg.semCulto) && S.cfg.semCulto) || [];
// Cultos que existem num dia (sem os cancelados): ex.: 20/12 só a noite.
// Culto "extra" (ex.: Tarde 14h) não entra nos domingos: só nos dias em que a escala tiver esse horário.
const cultosFixos = () => cultos().filter(c => !c.extra);
const cultosDoDia = d => { const l = listaCultos(d, d, todasEscalas()).map(c => c.culto); return l.length ? l : cultosFixos().map(c => c.id).filter(id => !semCulto().includes(d+'_'+id)); };
const conexaoNome = id => (conexoes().find(c=>c.id===id)||{}).nome || '';
const conexoesDe = x => !x ? [] : (x.conexoes && x.conexoes.length ? x.conexoes : (x.conexao ? [x.conexao] : []));
const conexoesTxt = x => conexoesDe(x).map(conexaoNome).filter(Boolean).join(' e ');
const cultoBase = id => cultos().find(c=>c.id===id) || {id, nome:id, hora:''};
// Culto com nome e/ou horário próprio naquele dia (ex.: congresso às 20h): vem da escala, nos campos d.cultoNome e d.hora.
// Sem data (ou sem esses campos), vale o culto padrão (Manhã 9h30 / Noite 18h30).
function cultoExtra(id, data, lista){
  if (!data) return null;
  let l = lista || []; try { l = l.concat(todasEscalas()).concat(MK.esc ? [doRow(MK.esc)] : [], S.minhaEsc || []); } catch(e){ return null; }
  const x = l.find(e => e && e.data === data && e.culto === id && (e.cultoNome || e.hora)); return x ? {nome:String(x.cultoNome||'').trim(), hora:String(x.hora||'').trim()} : null;
}
// nome/hora para mostrar; base = nome padrão (cor: noite = azul); titulo = "Culto da noite · 18h30" ou "Congresso de Homens · 20h".
function cultoInfo(id, data, lista){ const b = cultoBase(id), x = cultoExtra(id, data, lista);
  const nome = (x && x.nome) || b.nome, hora = (x && x.hora) || b.hora, especial = !!(x && x.nome);
  return {...b, nome, hora, base:b.nome, especial, noite:/noite/i.test(b.nome), titulo:(especial ? nome : 'Culto da '+String(nome).toLowerCase())+(hora ? ' · '+hora : '')}; }
const areaInfo = id => areas().find(a=>a.id===id) || {id, nome:id, porConexao:false, funcoes:[{nome:'Equipe',vagas:0}]};
// Funções. Mídia, Louvor, Coro e Membro (papel "leitura") só consultam; Mídia tem também o extra Mídia (Checklist).
// Voluntário: só consulta (como Membro) e vê quem serve; fica na lista de pessoas para escolher ao montar a escala.
const PAPEIS = {admin:'Administrador', lider:'Líder', auxiliar:'Auxiliar', organizacao:'Organização', midia:'Mídia', louvor:'Ministério de Louvor', coro:'Coro', voluntario:'Voluntário', leitura:'Membro'};
const PAPEIS_CADASTRO = ['lider','auxiliar','organizacao','midia','louvor','coro','voluntario','leitura'];
const STATUS = {pendente:'Pendente', aprovado:'Aprovado', removido:'Removido'};
const statusDe = id => S.pessoas[id] ? (S.pessoas[id].status || 'aprovado') : 'pendente';
const aprovado = id => !!S.pessoas[id] && statusDe(id) === 'aprovado';
const banco = () => !!(S.pessoas[S.uid]||{}).banco;
// Nomes de quem serve: só para quem entrou e foi aprovado. Visitantes veem só conexões e se a equipe está definida.
const veEquipes = () => !!S.uid && aprovado(S.uid);
const consultaRestrita = () => banco() || (!!S.pessoas[S.uid] && !aprovado(S.uid));
const podeExportar = () => !!S.uid && !consultaRestrita();
const pendentes = () => [...new Set([...Object.keys(S.cadastros||{}), ...Object.keys(S.pessoas||{})])].filter(id => statusDe(id) === 'pendente');
const ADM_WPP = () => (S.whatsAdm || '').replace(/\D/g,'');
const ehEquipe = p => !!p && ['lider','auxiliar','organizacao'].includes(p.papel);
const pessoaDe = id => aprovado(id) && !S.pessoas[id].banco ? S.pessoas[id] : null;
const isAdm = () => (pessoaDe(S.uid)||{}).papel === 'admin';
const minhas = () => { const p = pessoaDe(S.uid); return p && ehEquipe(p) && p.conexao ? [p.conexao] : []; };
const podeConexao = cid => isAdm() || minhas().includes(cid);
const LOUVOR_CON = ['flechas','forasteiros','herois'];
const semAcento = s => String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').trim().toLowerCase();
const podeLouvor = () => { const p = pessoaDe(S.uid); return ehEquipe(p) && LOUVOR_CON.includes(semAcento(conexaoNome(p.conexao))); };
const temGestao = () => isAdm() || !!(pessoaDe(S.uid)||{}).gestao;
const temMidia = () => isAdm() || !!(pessoaDe(S.uid)||{}).midia;
// Checklist: admin, extra Mídia ou quem está escalado(a) na Mídia de hoje até daqui a 7 dias.
const escaladoMidiaProx = () => { const p = aprovado(S.uid) && S.pessoas[S.uid]; if (!p) return false; const fim = somaDias(hoje(), 7);
  return (S.prox || []).some(x => (x.area === 'midia' || x.area === 'staff') && x.data >= hoje() && x.data <= fim && (x.funcoes || []).some(f => (f.pessoas || []).some(n => midiaNomeBate(n, p)))); };
// Quem vê a aba Checklist: o banco responde (ve_checklist: admin, Mídia, Gestão ou escalado na Mídia/Staff até 7 dias).
// Enquanto a resposta não chega, usa a mesma regra aqui na tela.
const veChecklist = () => isAdm() || S.veCk === true || (S.veCk == null && (temMidia() || escaladoMidiaProx())) || S.podeTemp === true;
async function carregarVeCk(){ if (!S.uid) { S.veCk = false; S.podeTemp = false; return; }
  // Temporizador de palco: admin, extra "Time" ou quem está na Gestão de culto de hoje (o banco decide).
  const [r, t] = await Promise.all([sb.rpc('ve_checklist'), sb.rpc('pode_temporizador')]); S.veCk = r.error ? null : r.data === true; S.podeTemp = !t.error && t.data === true; }
// Extra Desperta: só a lista de presença (aba Check-in), sem o check-in dos voluntários.
const temDesperta = () => isAdm() || !!(pessoaDe(S.uid)||{}).desperta;
// Extra Sorteador: conduz o sorteio (abre o controle pela aba Check-in).
const temSorteador = () => isAdm() || !!(pessoaDe(S.uid)||{}).sorteador;
// Quem está escalado no Staff, função Check-in, em algum culto de hoje até daqui a 6 dias, também faz o check-in (só desse dia).
// Ligação pelo nome escrito na escala: NOME E SOBRENOME (2 palavras ou mais), todas dentro do nome completo do cadastro.
// Só para quem é admin, líder, auxiliar ou organização (quem é só consulta não ganha). Mesma regra do banco (nome_bate).
const normNome = t => semAcento(t).replace(/[^a-z0-9]+/g, ' ').trim();
const nomeBate = (escrito, p) => { const e = normNome(escrito).split(' ').filter(Boolean); if (e.length < 2 || !p) return false;
  const ws = normNome(p.nome).split(' '); return e.every(w => ws.includes(w)); };
const datasCheckin = () => { const p = pessoaDe(S.uid); if (!p || !['admin','lider','auxiliar','organizacao'].includes(p.papel)) return [];
  const fim = somaDias(hoje(), 6);
  return [...new Set(S.prox.filter(x => x.area === 'staff' && x.data >= hoje() && x.data <= fim
    && (x.funcoes||[]).some(f => ['check in', 'gestao de culto'].includes(normNome(f.nome)) && (f.pessoas||[]).some(n => nomeBate(n, p)))).map(x => x.data))].sort(); };
// Organização (papel) usa o check-in como a Gestão (escolhe a data), mas sem baixar PDF/Excel. Mesma regra do banco (eh_organizacao).
const ehOrganizacao = () => (pessoaDe(S.uid)||{}).papel === 'organizacao';
const ckLivre = () => temGestao() || ehOrganizacao();
// Escalado no Staff como "Check-in" ou "Gestão de culto" na semana: data fixa no dia escalado.
const ckEscalado = () => !ckLivre() && datasCheckin().length > 0;
// A aba Check-in aparece SOMENTE para: admin, extra Gestão, papel Organização e os escalados acima.
const ckEquipe = () => ckLivre() || ckEscalado();
const veParticipantes = () => ckEquipe() || temDesperta();
const veCheckin = () => veParticipantes() || temSorteador();
const temMinistro = () => !!(pessoaDe(S.uid)||{}).ministro;
const temEscala = () => !!(pessoaDe(S.uid)||{}).escala;
// Quem está escalado no Check-in da data também edita os nomes de todas as áreas daquele dia (área por conexão: só se a escala já existe).
const podeArea = (a, x, d) => isAdm() || (!!(d || (x && x.data)) && datasCheckin().includes(d || x.data) && (!a.porConexao || !!x)) || (ehLouvor(a.nome) && (podeLouvor() || temMinistro())) || (a.porConexao && !!x && (temEscala() || conexoesDe(x).some(c => minhas().includes(c))));
const temAvisos = () => isAdm() || !!(pessoaDe(S.uid)||{}).avisos;
const papelTexto = () => { if (!S.uid) return 'Somente visualização'; if (statusDe(S.uid) === 'removido') return 'Acesso removido · Somente visualização'; if (banco() && aprovado(S.uid)) return 'Banco · Somente visualização'; if (isAdm()) return 'Administrador'; const p = pessoaDe(S.uid);
  if (ehEquipe(p)) return PAPEIS[p.papel]+' · Conexão '+conexaoNome(p.conexao);
  if (p && PAPEIS[p.papel]) return PAPEIS[p.papel]+(p.conexao ? ' · Conexão '+conexaoNome(p.conexao) : '');
  if (!p && (S.meuCad || S.pessoas[S.uid])) return 'Cadastro aguardando aprovação'; return 'Modo leitura'; };

/* ---------- banco (Supabase) ---------- */
const doRow = r => ({...(r.d||{}), id:r.id, ...(r.autor !== undefined ? {autor:r.autor} : {})});
const tirarMeta = o => { if (!o) return o; const {id, autor, ...r} = o; return r; };
const novoId = p => p+'-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7);
// "ref" imita o jeito antigo (db.doc('tabela/id')) para o resto do código continuar igual.
const ref = (tabela, id) => ({ tabela, id,
  async set(d){
    if (tabela === 'config') { const {pessoas, ...resto} = d; d = resto; }
    const corpo = tirarMeta(d);
    const up = await sb.from(tabela).update({d:corpo}).eq('id', id).select('id');
    if (up.error) throw up.error;
    if (up.data && up.data.length) return;
    const ins = await sb.from(tabela).insert({id, d:corpo});
    if (ins.error) throw ins.error;
  },
  async delete(){
    const r = await sb.from(tabela).delete().eq('id', id).select('id');
    if (r.error) throw r.error;
    if (!r.data || !r.data.length) throw {code:'42501'};
  }});
async function logar(acao, tipo, resumo, antes, depois){
  const limpa = o => { if (!o) return null; const {img, ...r} = o; return r; };
  try { const r = await sb.from('historico').insert({acao, tipo, resumo, antes:limpa(antes), depois:limpa(depois)}); if (r.error) console.warn('log', r.error); }
  catch(e){ console.warn('log', e); }
}
async function salvar(r, data, ctx){
  try { await r.set(data); await logar(ctx.acao, ctx.tipo, ctx.resumo, ctx.antes, data); return true; }
  catch(e){ falhaEscrita(e); return false; }
}
async function excluir(r, antes, tipo, resumo){
  try { await r.delete(); await logar('excluiu', tipo, resumo, antes, null); return true; }
  catch(e){ falhaEscrita(e); return false; }
}
function falhaEscrita(e){
  console.warn(e);
  const msg = String((e && (e.message || e.code)) || '');
  if (!S.uid) toast('Toque em Entrar para poder salvar.');
  else if (/^(Preencha|Informe|Escolha)/.test(msg)) toast(msg); // validação do cadastro feita no banco
  else if (/42501|row-level security|permission|travados/i.test(msg)) toast(/travados/.test(msg) ? 'Data, culto, área e conexão só podem ser trocados por um administrador.' : 'Sem permissão para salvar isso. Fale com um administrador.');
  else if (/Failed to fetch|NetworkError|network/i.test(msg)) toast('Sem internet no momento. Tente de novo em instantes.');
  else toast('Não foi possível salvar agora. Tente de novo em instantes.');
}
const semId = o => { const {id, ...r} = o; return r; };

/* ---------- carregamento ---------- */
async function carregarConfig(){
  const [c, p] = await Promise.all([sb.from('config').select('d').eq('id','geral').maybeSingle(),
    S.uid ? sb.from('config_privada').select('d').eq('id','geral').maybeSingle() : Promise.resolve({data:null})]);
  if (c.error) console.warn(c.error);
  S.cfg = c.data ? c.data.d : null; S.cfgLoaded = true;
  S.whatsAdm = (p.data && p.data.d && p.data.d.whatsAdm) || '';
  $('#churchName').textContent = (S.cfg && S.cfg.igreja) || 'Painel da Igreja';
}
async function carregarPessoas(){
  if (!S.uid) { S.pessoas = {}; S.cadastros = {}; S.meuCad = null; S.names = {}; S.membros = []; S.emails = {}; return; }
  const [p, c, n] = await Promise.all([sb.from('pessoas').select('*'), sb.from('cadastros').select('*'), sb.rpc('pessoas_nomes')]);
  S.pessoas = {}; (p.data||[]).forEach(x => S.pessoas[x.id] = x);
  S.cadastros = {}; (c.data||[]).forEach(x => S.cadastros[x.id] = x); S.meuCad = S.cadastros[S.uid] || null;
  S.names = {}; (n.data||[]).forEach(x => S.names[x.id] = x);
  if (isAdm()) { const cv = await sb.from('convites').select('*').order('em'); S.convites = cv.error ? null : (cv.data || []);
    const a = await sb.from('acessos').select('id,email'); S.membros = (a.data||[]).map(x => x.id); S.emails = {}; (a.data||[]).forEach(x => S.emails[x.id] = x.email); }
  else { S.membros = []; S.emails = {}; }
  if (S.email) S.emails[S.uid] = S.email;
}
const linhas = r => { if (r.error) console.warn(r.error); return (r.data||[]).map(doRow); };
const lerEscalas = (de, ate, lim) => veEquipes() ? sb.from('escalas').select('id,d').gte('data', de).lte('data', ate).order('data').limit(lim)
  : sb.rpc('escalas_publicas', {p_de:de, p_ate:ate});
async function carregarProx(){ S.prox = linhas(await lerEscalas(hoje(), '9999-12-31', 400)); }
async function carregarMes(){ const m = S.mes; const l = linhas(await lerEscalas(m+'-01', m+'-31', 400)); if (m === S.mes) S.mesEsc = l; }
async function carregarConexoesInfo(){ const r = await sb.from('conexoes_info').select('*'); S.conInfo = {}; (r.data || []).forEach(x => { S.conInfo[x.conexao] = x; }); }
async function carregarAvisos(){ S.avisos = linhas(await sb.from('avisos').select('id,d,autor').order('criado_em', {ascending:false}).limit(60)); }
async function carregarEventos(){ S.eventos = linhas(await sb.from('eventos').select('id,d,autor').order('data').limit(300)); }
function assinarMes(){ carregarMes().then(render); }
async function carregarPrivado(){ await Promise.all([carregarPessoas(), carregarConfig()]); await Promise.all([carregarChat(), carregarProx(), carregarMes(), carregarVeCk()]); await pushEstado(); if (!podeChat()) fecharChat(); renderWho(); renderTabs(); render(); }

// Tempo real: quando algo muda no banco, recarrega só aquela parte.
const RECARGA = {
  config: () => carregarConfig(), pessoas: async () => { await carregarPessoas(); fecharChat(); if ($('#dlg').open) $('#dlg').close(); }, cadastros: () => carregarPessoas(),
  escalas: () => Promise.all([carregarVeCk(), carregarProx(), carregarMes(), S.ckD ? ckCarregarDocs() : null, MK.data ? mkCarregarEscala() : null, MK.data ? mkCarregarStatus() : null]),
  avisos: () => carregarAvisos(), eventos: () => carregarEventos(), conexoes_info: () => carregarConexoesInfo(), checkin_itens: () => ckCarregarItens(), checkin_marcas: () => Promise.all([S.ckD ? ckCarregarMarcas() : null, MK.data ? mkCarregarStatus() : null]),
  checklist_marcas: () => MK.data ? mkCarregarMarcas() : null, checklist_itens: () => MK.itens ? mkCarregarItens() : null,
  evento_participantes: () => PR.lista ? prCarregar() : null,
  evento_presencas: () => Promise.all([PR.lista ? prCarregar() : null, MK.data ? mkCarregarStatus() : null]),
  midia_listas: () => QD.ok ? qdCarregar() : null, midia_cartoes: () => QD.ok ? qdCarregar() : null, midia_comentarios: () => QD.ok ? qdCarregar().then(qdComsAtualizar) : null,
  chat: () => carregarChat().then(chatAtualizado) };
const pendRecarga = {};
function agendarRecarga(tabela){
  if (!RECARGA[tabela]) return; clearTimeout(pendRecarga[tabela]);
  pendRecarga[tabela] = setTimeout(async () => { try { await RECARGA[tabela](); } catch(e){ console.warn(e); } renderTabs(); render(); }, 300);
}
let canal = null;
function assinarTempoReal(){
  if (canal) sb.removeChannel(canal);
  canal = sb.channel('painel').on('postgres_changes', {event:'*', schema:'public'}, p => agendarRecarga(p.table)).subscribe();
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.pronto) Object.keys(RECARGA).forEach(agendarRecarga); });

/* ---------- login ---------- */
function renderWho(){
  const w = $('#who'); if (!w) return;
  const n = podeChat() ? naoLidas() : 0;
  w.innerHTML = S.uid ? (podeChat() ? '<button class="chat-btn" data-chat>💬 Bate-papo'+(n ? '<span class="badge">'+(n > 99 ? '99+' : n)+'</span>' : '')+'</button>' : '')
      + '<span class="eu"><span>'+esc(nome(S.uid) === 'Alguém' ? S.email : nome(S.uid))+'</span><span class="eu-acoes">'+(PUSH.estado !== 'fora' ? '<button class="sino'+(PUSH.estado === 'ativo' ? ' on' : '')+'" data-sino aria-label="Notificações">'+(PUSH.estado === 'ativo' ? '🔔' : '🔕')+'</button>' : '')+'<button class="perfil-btn" data-perfil aria-label="Meu perfil">👤 Perfil'+(perfilFaltando().length ? '<span class="dot" aria-hidden="true"></span>' : '')+'</button><button class="sair" data-sair>Sair</button></span></span>'
    : (PUSH.estado !== 'fora' ? '<button class="sino'+(PUSH.estado === 'ativo' ? ' on' : '')+'" data-sino aria-label="Notificações">'+(PUSH.estado === 'ativo' ? '🔔' : '🔕')+'</button>' : '') + '<button class="entrar" data-entrar>Entrar</button>';
}
const urlVolta = () => location.origin + location.pathname;
const IC_G = '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.7 17.8 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.8-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.2 0-11.5-4.2-13.4-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>';
// Mensagens do Supabase em português.
function erroLogin(e){
  const m = String((e && (e.code || '')) + ' ' + (e && e.message || '')).toLowerCase();
  if (/invalid_credentials|invalid login/.test(m)) return 'E-mail ou senha incorretos.';
  if (/email_not_confirmed|not confirmed/.test(m)) return 'Falta confirmar o e-mail: toque no link que enviamos (veja também o spam).';
  if (/user_already_exists|already registered/.test(m)) return 'Já existe uma conta com esse e-mail. Use Entrar ou Esqueci minha senha.';
  if (/weak_password|password should|at least/.test(m)) return 'A senha precisa ter pelo menos 8 caracteres, misturando letras e números.';
  if (/same_password|different from the old/.test(m)) return 'A nova senha precisa ser diferente da anterior.';
  if (/rate|limit|seconds|too many/.test(m)) return 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.';
  if (/provider is not enabled|unsupported provider/.test(m)) return 'O login com Google ainda não foi ativado. Use e-mail e senha.';
  if (/signup.*disabled|signups not allowed/.test(m)) return 'A criação de contas está desligada no momento.';
  if (/fetch|network/.test(m)) return 'Sem internet no momento. Tente de novo em instantes.';
  return 'Não foi possível concluir agora. Tente de novo em instantes.';
}
function aviso(titulo, html){
  abrir('<form><h2>'+titulo+'</h2><div class="notice" style="margin:0">'+html+'</div><div class="end"><button type="button" class="btn ghost" data-cancel>Fechar</button><button type="submit" class="btn">Entendi</button></div></form>', async () => true);
}
// Como a pessoa entrou da última vez neste aparelho (para não criar uma segunda conta sem querer).
const mascaraEmail = e => String(e||'').replace(/^(.{2})[^@]*(@.*)$/, '$1•••$2');
const PROV_NOME = {google:'Continuar com Google', email:'e-mail e senha', ambos:'e-mail e senha ou Google'};
function ultimoLoginAviso(){ let u = null; try { u = JSON.parse(localStorage.getItem('ultimoLogin') || 'null'); } catch(e){}
  return u && u.email ? '<div class="notice ultimo-login">Da última vez, neste aparelho, você entrou com <b>'+esc(PROV_NOME[u.prov] || 'e-mail e senha')+'</b> ('+esc(u.email)+').</div>' : ''; }
function formLogin(email){
  abrir('<form id="loginForm"><h2>Entrar</h2><p class="meta" style="margin:0">Só quem vai preencher escalas, publicar avisos, fazer check-in ou usar o bate-papo precisa entrar. Para só consultar, não precisa.</p>'
    + ultimoLoginAviso()
    + '<label class="f" for="lE">E-mail</label><input class="inp" id="lE" name="email" type="email" required autocomplete="username" inputmode="email" placeholder="voce@exemplo.com" value="'+esc(email||'')+'">'
    + '<label class="f" for="lS">Senha</label><input class="inp" id="lS" name="senha" type="password" required autocomplete="current-password">'
    + '<div class="end"><button type="button" class="btn ghost" data-cancel>Cancelar</button><button type="submit" class="btn">Entrar</button></div>'
    + '<div class="login-links"><button type="button" class="link" data-criar-conta>Criar conta com e-mail e senha</button><button type="button" class="link" data-esqueci>Esqueci minha senha</button></div>'
    + '<div class="ou">ou</div><button type="button" class="btn-google" data-google>'+IC_G+'<span>Continuar com Google</span></button>'
    + '<p class="hint">Entre sempre do mesmo jeito: se você criou a conta com e-mail e senha (iCloud, Hotmail…), use e-mail e senha. O Google só serve para a conta do Google (Gmail). Cada jeito diferente vira outra conta e pede um cadastro novo.</p></form>',
  async fd => {
    const { error } = await sb.auth.signInWithPassword({ email: String(fd.get('email')||'').trim().toLowerCase(), password: String(fd.get('senha')||'') });
    if (error) { console.warn(error); toast(erroLogin(error)); return false; }
    return true;
  });
}
function formCriarConta(email){
  abrir('<form><h2>Criar conta</h2><p class="meta" style="margin:0">Serve para qualquer e-mail (iCloud, Hotmail, Gmail…). Depois, entre sempre com este mesmo e-mail e senha.</p>'
    + '<label class="f" for="cE">E-mail</label><input class="inp" id="cE" name="email" type="email" required autocomplete="username" inputmode="email" value="'+esc(email||'')+'">'
    + '<label class="f" for="cS">Crie uma senha</label><input class="inp" id="cS" name="senha" type="password" required minlength="8" autocomplete="new-password">'
    + '<label class="f" for="cS2">Repita a senha</label><input class="inp" id="cS2" name="senha2" type="password" required minlength="8" autocomplete="new-password"><p class="hint">Pelo menos 8 caracteres, misturando letras e números.</p>'
    + '<div class="end"><button type="button" class="btn ghost" data-cancel>Cancelar</button><button type="submit" class="btn">Criar conta</button></div>'
    + '<div class="login-links"><button type="button" class="link" data-voltar-login>Já tenho conta</button></div></form>',
  async fd => {
    const em = String(fd.get('email')||'').trim().toLowerCase(), s = String(fd.get('senha')||'');
    if (s !== String(fd.get('senha2')||'')) { toast('As duas senhas não estão iguais.'); return false; }
    if (s.length < 8) { toast('A senha precisa ter pelo menos 8 caracteres.'); return false; }
    const { data, error } = await sb.auth.signUp({ email: em, password: s, options: { emailRedirectTo: urlVolta() } });
    if (error) { console.warn(error); toast(erroLogin(error)); return false; }
    if (data && data.session) return true;
    if (data && data.user && Array.isArray(data.user.identities) && !data.user.identities.length) { toast(erroLogin({code:'user_already_exists'})); return false; }
    setTimeout(() => aviso('Confirme seu e-mail', 'Enviamos um e-mail para <b>'+esc(em)+'</b>. Toque no link dele para ativar a conta e depois entre com seu e-mail e senha.<br><br>Pode levar alguns minutos; confira também a caixa de spam.'), 0);
    return true;
  });
}
function formEsqueci(email){
  abrir('<form><h2>Esqueci minha senha</h2><p class="meta" style="margin:0">Digite o e-mail da sua conta. Vamos mandar um link para você criar uma senha nova.</p>'
    + '<label class="f" for="rE">E-mail</label><input class="inp" id="rE" name="email" type="email" required autocomplete="username" inputmode="email" value="'+esc(email||'')+'">'
    + '<p class="hint">Se você entra com o Google, não precisa de senha: use <b>Continuar com Google</b>.</p>'
    + '<div class="end"><button type="button" class="btn ghost" data-cancel>Cancelar</button><button type="submit" class="btn">Enviar link</button></div></form>',
  async fd => {
    const em = String(fd.get('email')||'').trim().toLowerCase();
    const { error } = await sb.auth.resetPasswordForEmail(em, { redirectTo: urlVolta() });
    if (error) { console.warn(error); toast(erroLogin(error)); return false; }
    setTimeout(() => aviso('Confira seu e-mail', 'Se existir uma conta com <b>'+esc(em)+'</b>, enviamos um link para criar uma senha nova. Abra o e-mail <b>neste mesmo aparelho</b> e toque no link.<br><br>Confira também a caixa de spam.'), 0);
    return true;
  });
}
function formNovaSenha(){
  abrir('<form><h2>Criar senha nova</h2>'
    + '<label class="f" for="nS">Senha nova</label><input class="inp" id="nS" name="senha" type="password" required minlength="8" autocomplete="new-password">'
    + '<label class="f" for="nS2">Repita a senha nova</label><input class="inp" id="nS2" name="senha2" type="password" required minlength="8" autocomplete="new-password"><p class="hint">Pelo menos 8 caracteres, misturando letras e números.</p>'
    + '<div class="end"><button type="button" class="btn ghost" data-cancel>Agora não</button><button type="submit" class="btn">Salvar senha</button></div></form>',
  async fd => {
    const s = String(fd.get('senha')||'');
    if (s !== String(fd.get('senha2')||'')) { toast('As duas senhas não estão iguais.'); return false; }
    if (s.length < 8) { toast('A senha precisa ter pelo menos 8 caracteres.'); return false; }
    const { error } = await sb.auth.updateUser({ password: s });
    if (error) { console.warn(error); toast(erroLogin(error)); return false; }
    toast('Senha nova salva. Você já está conectado.'); return true;
  }, body => body.querySelector('#nS').focus());
}
const emailDoForm = () => { const i = document.querySelector('#dlg input[type=email]'); return i ? i.value.trim() : ''; };
document.addEventListener('click', async e => {
  if (e.target.closest('[data-google]')) {
    const b = e.target.closest('[data-google]'); b.disabled = true;
    const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: urlVolta(), queryParams: { prompt: 'select_account' } } });
    if (error) { console.warn(error); toast(erroLogin(error)); b.disabled = false; }
  }
  if (e.target.closest('[data-criar-conta]')) formCriarConta(emailDoForm());
  if (e.target.closest('[data-esqueci]')) formEsqueci(emailDoForm());
  if (e.target.closest('[data-voltar-login]')) formLogin(emailDoForm());
});
// Erros que voltam no endereço depois do Google ou de um link de e-mail.
function erroNaUrl(){
  const q = new URLSearchParams(location.search), h = new URLSearchParams(location.hash.slice(1));
  const cod = q.get('error_code') || h.get('error_code') || q.get('error') || h.get('error');
  if (!cod) return;
  history.replaceState(null, '', location.pathname + '#' + S.tab);
  toast(/expired|otp/.test(cod) ? 'Esse link venceu ou já foi usado. Peça outro.' : /access_denied/.test(cod) ? 'O login foi cancelado.' : 'Não foi possível entrar. Tente de novo.');
}
document.addEventListener('click', async e => {
  if (e.target.closest('[data-entrar]')) formLogin();
  if (e.target.closest('[data-sair]') && await confirmar('Sair da sua conta neste aparelho?')) { await pushSair(); await sb.auth.signOut(); }
});
async function aplicarSessao(session){
  const uid = session ? session.user.id : null;
  if (uid === S.sessao) return;
  S.sessao = uid; S.uid = uid; S.email = session ? (session.user.email||'') : '';
  QD.ok = false; QD.cartoes = []; QD.coms = [];
  S.provedor = session ? ((session.user.app_metadata||{}).provider || 'email') : '';
  S.nomeConta = session ? ((session.user.user_metadata||{}).full_name || (session.user.user_metadata||{}).name || '') : '';
  if (uid) {
    try { const am = session.user.app_metadata || {}; localStorage.setItem('ultimoLogin', JSON.stringify({prov: am.provider === 'google' ? 'google' : 'email', email: mascaraEmail(S.email)})); } catch(e){}
    try { await sb.from('acessos').upsert({id:uid, email:S.email, visto:new Date().toISOString()}); } catch(e){}
    try { if (!localStorage.getItem('tutorialVisto')) { S.tab = 'ajuda'; localStorage.setItem('tutorialVisto', '1'); } } catch(e){}
  } else if (!TABS.some(t => t.id===S.tab && !t.owner && !t.gestao)) S.tab = 'inicio';
  histCache = null; MK.itens = null; MK.chave = null; MK.editar = false; S.minhaOk = null; S.minhaEsc = []; S.veCk = null;
  if (!uid) { fecharChat(); CHAT.msgs = []; }
  if (S.pronto) await carregarPrivado();
}

/* ---------- inicialização ---------- */
async function init(){
  const h = location.hash.slice(1) === 'agenda' ? 'avisos' : location.hash.slice(1); if (TABS.some(t=>t.id===h)) S.tab = h;
  if (/^quadro\//.test(h)) { S.tab = 'quadro'; QD.abrir = h.slice(7); }
  renderTabs(); renderWho();
  const { data } = await sb.auth.getSession();
  await aplicarSessao(data.session);
  sb.auth.onAuthStateChange((ev, session) => { setTimeout(() => aplicarSessao(session), 0); if (ev === 'PASSWORD_RECOVERY') setTimeout(formNovaSenha, 600); });
  erroNaUrl();
  try { await carregarConfig(); S.mes = proxCulto().slice(0,7);
    await carregarPessoas(); await Promise.all([carregarProx(), carregarMes(), carregarAvisos(), carregarEventos(), carregarVeCk(), carregarConexoesInfo()]); await carregarChat(); }
  catch(e){ console.warn(e); }
  await pushEstado();
  S.pronto = true;
  if (/access_token|type=/.test(location.hash)) history.replaceState(null, '', location.pathname + '#' + S.tab);
  renderWho(); renderTabs(); render();
  if (h === 'chat') irPara('chat');
  assinarTempoReal();
}

/* ---------- cultos ---------- */
function horaPassou(dataIso, hora){
  if (dataIso !== hoje() || !hora) return false;
  const m = String(hora).match(/(\d{1,2})(?:\s*[:h]\s*(\d{2}))?/); if (!m) return false;
  const fim = new Date(); fim.setHours(Number(m[1])+2, Number(m[2]||0), 0, 0);
  return new Date() > fim;
}
function listaCultos(ini, fim, escalas){
  const set = new Map();
  for (let d = ini; d <= fim; d = somaDias(d,1)) {
    if (diasCulto().includes(new Date(d+'T12:00:00').getDay())) cultosFixos().forEach(c => set.set(d+'_'+c.id, {data:d, culto:c.id}));
  }
  escalas.forEach(x => { if (x.data>=ini && x.data<=fim) set.set(x.data+'_'+x.culto, {data:x.data, culto:x.culto}); });
  semCulto().forEach(k => set.delete(k));   // cultos cancelados (ex.: "2026-12-20_manha"), em Ajustes → config.semCulto
  const ord = id => { const i = cultos().findIndex(c=>c.id===id); return i<0?99:i; };
  return [...set.values()].sort((a,b) => a.data===b.data ? ord(a.culto)-ord(b.culto) : a.data.localeCompare(b.data));
}
const escalaDe = (lista, data, culto, area) => lista.find(x => x.data===data && x.culto===culto && x.area===area);
const docId = (data, culto, area) => data+'_'+culto+'_'+area;

function blocoArea(lista, c, a){
  const x = escalaDe(lista, c.data, c.culto, a.id);
  const pode = podeArea(a, x, c.data);
  let resumo;
  if (a.porConexao) resumo = conexoesDe(x).length ? (conexoesDe(x).length>1?'Conexões ':'Conexão ')+esc(conexoesTxt(x)) : '<span class="pend">A definir</span>';
  else { const n = x ? (x.funcoes||[]).reduce((s,f)=>s+(f.pessoas||[]).length,0) : 0; resumo = n ? (a.funcoes.length===1 && n<=2 ? esc((x.funcoes[0].pessoas||[]).join(' e ')) : 'Ver equipe ('+n+')') : (x && x.obs ? esc(x.obs) : '<span class="pend">A definir</span>'); }
  if (!veEquipes()) {
    if (!a.porConexao) { const n = x ? (x.qtd || 0) : 0; resumo = n ? 'Equipe escalada' : (x && x.obs ? esc(x.obs) : '<span class="pend">A definir</span>'); }
    return '<div class="area fechada"><span><span class="an">'+esc(a.nome)+'</span><span class="ac">'+resumo+'</span></span></div>';
  }
  const fx = fnsArea(a, x, c.culto).map(f => {
    const salvo = x ? ((x.funcoes||[]).find(g=>g.nome===f.nome)||{}).pessoas || [] : [];
    const total = f.vagas ? Math.max(f.vagas, salvo.length) : salvo.length;
    if (!total) return '';
    const nomes = total ? Array.from({length:total}, (_,i) => salvo[i] ? esc(salvo[i]) : '<span class="pend">vaga aberta</span>').join(', ') : '<span class="pend">ninguém escalado</span>';
    return '<p class="fn"><b>'+esc(f.nome)+(f.vagas?' · '+f.vagas+(f.vagas>1?' pessoas':' pessoa'):'')+'</b>'+nomes+'</p>';
  }).join('') + (x && x.obs ? '<p class="fn"><b>Observação</b>'+esc(x.obs)+'</p>' : '')
    + (pode ? '<button class="link" data-esc="'+esc(docId(c.data,c.culto,a.id))+'" data-d="'+c.data+'" data-c="'+esc(c.culto)+'" data-a="'+esc(a.id)+'">'+(x?'Editar escala':'Preencher escala')+'</button>' : '');
  return '<details class="area"><summary><span><span class="an">'+esc(a.nome)+'</span><span class="ac">'+resumo+'</span></span><span class="chev" aria-hidden="true">›</span></summary><div class="fx">'+fx+'</div></details>';
}
const blocosCulto = (lista, c) => '<div class="areas">'+areas().map(a => blocoArea(lista, c, a)).join('')+'</div>';
const cultoTitulo = c => cultoInfo(c.culto, c.data).titulo;

/* ---------- MINHA AGENDA ---------- */
// O que a pessoa logada (aprovada) vai fazer: onde o nome dela está na escala (qualquer área e função),
// quando a conexão dela serve (Direção do culto, Super Kids) e, se for do Coro, quando o Coro serve no Louvor.
// O nome na escala é ligado ao cadastro pela mesma regra do check-in/checklist (apelido, nome completo ou nome e sobrenome).
const euPessoa = () => (aprovado(S.uid) ? S.pessoas[S.uid] : null);
function meusCompromissos(lista){
  const p = euPessoa(); if (!p) return [];
  const out = [], ordC = id => { const i = cultos().findIndex(c => c.id === id); return i < 0 ? 99 : i; }, ordA = id => areas().findIndex(a => a.id === id);
  lista.forEach(x => { const a = areaInfo(x.area); if (!a || !a.id) return; const coro = [];
    (x.funcoes||[]).forEach(f => (f.pessoas||[]).forEach(n => {
      if (midiaNomeBate(n, p)) out.push({x, a, tipo:'pessoa', txt:f.nome});
      else if (p.papel === 'coro' && normNome(n) === 'coro') coro.push(f.nome); }));
    if (coro.length) out.push({x, a, tipo:'coro', txt:'Coro ('+[...new Set(coro)].join(', ')+')'});
    if (a.porConexao && p.conexao && conexoesDe(x).includes(p.conexao)) out.push({x, a, tipo:'conexao', txt:'Sua conexão ('+conexaoNome(p.conexao)+') está escalada'});
  });
  return out.sort((u, v) => u.x.data.localeCompare(v.x.data) || ordC(u.x.culto) - ordC(v.x.culto) || ordA(u.x.area) - ordA(v.x.area));
}
// Contador da aba: compromissos de hoje até daqui a 7 dias.
const minhaSemana = () => { if (!veEquipes()) return 0; const fim = somaDias(hoje(), 7); return meusCompromissos(S.prox.filter(x => x.data >= hoje() && x.data <= fim)).length; };
function cardMeuProximo(){
  if (!veEquipes()) return ''; const c = meusCompromissos(S.prox.filter(x => x.data >= hoje() && x.data <= somaDias(hoje(), 14)))[0]; if (!c) return '';
  return '<button class="card meu-prox" data-go="minha"><span>📅 <b>Você serve '+esc(fmtCurto(c.x.data))+' · '+esc(cultoInfo(c.x.culto, c.x.data).nome)+'</b><br><small>'+esc(c.a.nome)+' · '+esc(c.txt)+'</small></span><span class="meta">Minha agenda ›</span></button>';
}
async function minhaCarregar(){ const m = S.minhaMes; const l = veEquipes() ? linhas(await lerEscalas(m+'-01', m+'-31', 2000)) : []; if (m === S.minhaMes) { S.minhaEsc = l; S.minhaOk = m; } }
// Eventos da igreja no mês: cada evento aparece em todos os dias em que acontece
// (d.dias, ex.: Congresso 18 a 21/11; senão de data até dataFim; senão só data).
function diasDoEvento(ev){
  if (Array.isArray(ev.dias) && ev.dias.length) return ev.dias.filter(Boolean);
  if (!ev.data) return [];
  const out = [ev.data]; if (ev.dataFim && ev.dataFim > ev.data) { let d = ev.data; for (let i = 0; i < 62 && d < ev.dataFim; i++) { d = somaDias(d, 1); out.push(d); } }
  return out;
}
const eventosDoMes = m => (S.eventos || []).flatMap(ev => diasDoEvento(ev).filter(d => d.slice(0,7) === m).map(d => ({data:d, ev})));
// Minutos do dia para ordenar ("20:00", "9h30", "18h30"); sem horário = começo do dia.
const minutosDe = h => { const r = String(h || '').match(/(\d{1,2})\s*(?:[:h]\s*(\d{2}))?/); return r ? Number(r[1]) * 60 + Number(r[2] || 0) : -1; };
// O culto da escala é desse evento? (culto com nome próprio, ex.: "Congresso", e o título do evento contém esse nome)
const cultoDoEvento = (c, ev) => { const ci = cultoInfo(c.x.culto, c.x.data); return ci.especial && normNome(ev.titulo || '').includes(normNome(ci.nome)); };
function linhaMinhaEvento(e, serve){
  const ev = e.ev, img = imgTag(ev.img, 'minha-ev-img');
  return '<button class="li minha-li minha-ev" data-abrir="ev|'+esc(ev.id)+'"><span class="minha-c ev">'+(img || '<span class="minha-pin" aria-hidden="true">📌</span>')+(ev.hora ? '<small>'+esc(ev.hora)+'</small>' : '')+'</span>'
    + '<span class="lt"><b>'+esc(ev.titulo)+'</b>'+([ev.hora, ev.local].filter(Boolean).length ? '<br><small>'+esc([ev.hora, ev.local].filter(Boolean).join(' · '))+'</small>' : '')+'</span><span class="la" aria-hidden="true">›</span></button>'
    + serve.map(c => '<button class="li minha-serve" data-det="'+esc(c.x.data)+'|'+esc(c.x.culto)+'|'+esc(c.a.id)+'" data-go-escala><span>🙋 Você serve: <b>'+esc(c.a.nome)+'</b> · '+esc(c.txt)+'</span><span class="la" aria-hidden="true">›</span></button>').join('');
}
function linhaMinhaEscala(c){
  const ci = cultoInfo(c.x.culto, c.x.data);
  // Na Agenda pessoal (c.tipo): destaque forte, com o selo de quem serve.
  const selo = c.tipo === 'pessoa' ? '🙋 Você serve' : c.tipo === 'conexao' ? '🏠 Sua conexão serve' : c.tipo === 'coro' ? '🎶 Coro' : '';
  return '<button class="li minha-li'+(selo ? ' minha-servir' : '')+'" data-det="'+esc(c.x.data)+'|'+esc(c.x.culto)+'|'+esc(c.a.id)+'" data-go-escala><span class="minha-c'+(ci.noite ? ' noite' : '')+'">'+(ci.noite ? '🌙' : '☀️')+' '+esc(ci.nome)+(ci.hora ? '<br><small>'+esc(ci.hora)+'</small>' : '')+'</span>'
    + '<span class="lt">'+(selo ? '<span class="selo-servir">'+selo+'</span>' : '')+'<b>'+esc(c.a.nome)+'</b><br><small>'+esc(c.txt)+'</small></span><span class="la" aria-hidden="true">›</span></button>';
}
function viewMinha(){
  if (!S.minhaMes) S.minhaMes = hoje().slice(0,7);
  if (S.minhaOk !== S.minhaMes) { minhaCarregar().then(() => { if (S.tab === 'minha') render(); }); }
  const rot = new Date(S.minhaMes+'-15T12:00:00').toLocaleDateString('pt-BR', {month:'long', year:'numeric'});
  let h = '<div class="bar"><h2 style="font-size:22px">Agenda</h2></div>'
    + '<div class="month"><button class="icon-btn" data-minha-mes="-1" aria-label="Mês anterior">‹</button><strong>'+esc(rot.charAt(0).toUpperCase()+rot.slice(1))+'</strong><button class="icon-btn" data-minha-mes="1" aria-label="Próximo mês">›</button></div>';
  h += cardBuscaEscala();
  if (!veEquipes()) h += '<div class="notice minha-entrar">'+(S.uid ? 'Depois que o seu cadastro for aprovado, aqui também aparece onde você serve na escala.' : 'Abaixo estão os eventos da igreja. Para ver também onde você serve na escala, toque em <b>Entrar</b>.')+'</div>';
  if (S.minhaOk !== S.minhaMes) return h + '<div class="empty">Carregando…</div>';
  const meus = veEquipes() ? meusCompromissos(S.minhaEsc || []) : [], evs = eventosDoMes(S.minhaMes);
  if (!meus.length && !evs.length) return h + '<div class="empty">Nenhum compromisso neste mês.'+(veEquipes() ? '<br><small>Aparece aqui quando houver evento da igreja, quando o seu nome (igual ao cadastro) estiver na escala ou quando a sua conexão servir.</small>' : '')+'</div>';
  const dias = [...new Set([...meus.map(c => c.x.data), ...evs.map(e => e.data)])].sort();
  return h + dias.map(d => {
    const evDia = evs.filter(e => e.data === d), usados = new Set();
    // Evento + "Você serve" logo abaixo, quando o culto da escala é do evento.
    const itens = evDia.map(e => { const serve = meus.filter(c => c.x.data === d && !usados.has(c) && cultoDoEvento(c, e.ev)); serve.forEach(c => usados.add(c));
        return {min: minutosDe(e.ev.hora), html: linhaMinhaEvento(e, serve)}; })
      .concat(meus.filter(c => c.x.data === d && !usados.has(c)).map(c => ({min: minutosDe(cultoInfo(c.x.culto, c.x.data).hora), html: linhaMinhaEscala(c)})))
      .sort((a, b) => a.min - b.min);
    const sirvo = meus.some(c => c.x.data === d);
    return '<section class="card lst minha-dia'+(sirvo ? ' com-servir' : ' so-evento')+(d < hoje() ? ' passou' : '')+(d === hoje() ? ' hoje' : '')+'"><h3>'+esc(fmtDia(d))+(d === hoje() ? ' <span class="tag">hoje</span>' : '')+(sirvo ? ' <span class="tag servir">🙋 você serve</span>' : '')+'</h3>'
      + itens.map(i => i.html).join('') + '</section>'; }).join('');
}
/* ---------- BUSCA NA ESCALA (aba Agenda): por pessoa ou por conexão, até 4 meses ---------- */
const BUSCA_MAX_DIAS = 122;
const BE = {aberto:false, tipo:'pessoa', q:'', con:'', de:'', ate:'', res:null, carregando:false, erro:''};
const palavras = t => normNome(t).split(' ').filter(Boolean);
function bePessoa(q){ const wq = palavras(q); if (!wq.length) return null;
  const c = Object.values(S.names||{}).find(n => normNome(n.nome) === normNome(q) || (n.apelido && normNome(n.apelido) === normNome(q)))
    || Object.values(S.names||{}).find(n => wq.length >= 2 && wq.every(w => palavras(n.nome).includes(w)));
  return c ? {nome:c.nome||'', apelido:c.apelido||''} : null; }
function cardBuscaEscala(){
  if (!BE.de) { BE.de = hoje(); BE.ate = somaDias(hoje(), 90); }
  const pessoaOk = veEquipes(); if (!pessoaOk) BE.tipo = 'conexao';
  let h = '<details class="card busca-esc"'+(BE.aberto ? ' open' : '')+' data-be-det><summary><b>🔍 Buscar na escala</b> <span class="meta">por '+(pessoaOk ? 'pessoa ou ' : '')+'conexão</span></summary>'
    + '<form data-be-form style="margin-top:10px">'
    + (pessoaOk ? '<div class="chips" role="radiogroup"><label class="chip"><input type="radio" name="tipo" value="pessoa"'+(BE.tipo==='pessoa'?' checked':'')+'> 👤 Pessoa</label><label class="chip"><input type="radio" name="tipo" value="conexao"'+(BE.tipo==='conexao'?' checked':'')+'> 🏠 Conexão</label></div>' : '')
    + (BE.tipo === 'pessoa'
      ? '<label class="f" for="beQ">Nome</label><input class="inp" id="beQ" name="q" list="dlPessoas" autocomplete="off" placeholder="Ex.: Dinho Buzzatto" value="'+esc(BE.q)+'">'+listaPessoasEscala()
      : '<label class="f" for="beC">Conexão</label><select class="inp" id="beC" name="con"><option value="">Escolha…</option>'+opts(conexoes(), BE.con)+'</select>')
    + '<div class="row"><div><label class="f" for="beDe">De</label><input class="inp" id="beDe" name="de" type="date" value="'+esc(BE.de)+'"></div><div><label class="f" for="beAte">Até</label><input class="inp" id="beAte" name="ate" type="date" value="'+esc(BE.ate)+'"></div></div>'
    + '<p class="hint">Período de até 4 meses.</p>'
    + '<div class="end">'+(BE.res ? '<button type="button" class="btn ghost" data-be-limpar>Limpar</button>' : '')+'<button type="submit" class="btn">Buscar</button></div></form>';
  if (BE.erro) h += '<div class="notice" style="margin-top:10px">'+esc(BE.erro)+'</div>';
  if (BE.carregando) h += '<div class="empty">Buscando…</div>';
  else if (BE.res) h += beResultado();
  return h + '</details>';
}
function beResultado(){
  const r = BE.res, tit = r.tipo === 'pessoa' ? '👤 '+r.rotulo : '🏠 Conexão '+r.rotulo;
  const per = fmtCurto(r.de)+' a '+fmtCurto(r.ate);
  if (!r.itens.length) return '<div class="empty">Nenhuma escala encontrada para <b>'+esc(r.rotulo)+'</b> de '+esc(per)+'.</div>';
  const dias = [...new Set(r.itens.map(c => c.x.data))];
  return '<p class="be-tit"><b>'+esc(tit)+'</b> · '+esc(per)+' · '+r.itens.length+' escala'+(r.itens.length===1?'':'s')+' em '+dias.length+' dia'+(dias.length===1?'':'s')+'</p>'
    + dias.map(d => '<section class="lst minha-dia be-dia'+(d < hoje() ? ' passou' : '')+'"><h3>'+esc(fmtDia(d))+'</h3>'+r.itens.filter(c => c.x.data === d).map(linhaMinhaEscala).join('')+'</section>').join('');
}
async function beBuscar(fd){
  BE.tipo = veEquipes() ? (fd.get('tipo') || BE.tipo) : 'conexao'; BE.q = String(fd.get('q') || BE.q || '').trim(); BE.con = String(fd.get('con') || BE.con || '');
  BE.de = String(fd.get('de') || hoje()); BE.ate = String(fd.get('ate') || somaDias(BE.de, 90)); BE.erro = ''; BE.res = null;
  if (BE.ate < BE.de) { BE.erro = 'A data "Até" precisa ser depois de "De".'; return render(); }
  const dias = Math.round((new Date(BE.ate+'T12:00:00') - new Date(BE.de+'T12:00:00')) / 864e5);
  if (dias > BE_MAX()) { BE.erro = 'Escolha um período de até 4 meses.'; return render(); }
  if (BE.tipo === 'pessoa' && palavras(BE.q).length === 0) { BE.erro = 'Digite o nome da pessoa.'; return render(); }
  if (BE.tipo === 'conexao' && !BE.con) { BE.erro = 'Escolha a conexão.'; return render(); }
  BE.carregando = true; render();
  const lista = linhas(await lerEscalas(BE.de, BE.ate, 2000)), out = [];
  const ordC = id => { const i = cultos().findIndex(c => c.id === id); return i < 0 ? 99 : i; }, ordA = id => areas().findIndex(a => a.id === id);
  if (BE.tipo === 'pessoa') {
    const wq = palavras(BE.q), pes = bePessoa(BE.q);
    const bate = n => { const wn = palavras(n); return wn.length && (wq.every(w => wn.includes(w)) || (pes && midiaNomeBate(n, pes))); };
    lista.forEach(x => { const a = areaInfo(x.area); (x.funcoes||[]).forEach(f => { if ((f.pessoas||[]).some(bate)) out.push({x, a, txt:f.nome}); }); });
    BE.res = {tipo:'pessoa', rotulo: pes ? (pes.nome || BE.q) : BE.q, de:BE.de, ate:BE.ate, itens:out};
  } else {
    lista.forEach(x => { const a = areaInfo(x.area); if (a.porConexao && conexoesDe(x).includes(BE.con)) out.push({x, a, txt: conexoesDe(x).length > 1 ? 'Junto com '+conexoesDe(x).filter(c => c !== BE.con).map(conexaoNome).join(' e ') : 'Conexão '+conexaoNome(BE.con)}); });
    BE.res = {tipo:'conexao', rotulo: conexaoNome(BE.con), de:BE.de, ate:BE.ate, itens:out};
  }
  BE.res.itens.sort((u, v) => u.x.data.localeCompare(v.x.data) || ordC(u.x.culto) - ordC(v.x.culto) || ordA(u.x.area) - ordA(v.x.area));
  BE.carregando = false; render();
}
const BE_MAX = () => BUSCA_MAX_DIAS;
document.addEventListener('toggle', e => { if (e.target.matches && e.target.matches('[data-be-det]')) BE.aberto = e.target.open; }, true);
document.addEventListener('submit', e => { const f = e.target.closest('[data-be-form]'); if (!f) return; e.preventDefault(); beBuscar(new FormData(f)); });
document.addEventListener('change', e => { const r = e.target.closest('[data-be-form] input[name=tipo]'); if (!r) return; BE.tipo = r.value; BE.res = null; BE.erro = ''; render(); });
document.addEventListener('change', e => { const i = e.target.closest('#beDe'); if (!i || !i.value) return; const a = document.getElementById('beAte'); if (a && (!a.value || a.value < i.value || a.value > somaDias(i.value, BUSCA_MAX_DIAS))) a.value = somaDias(i.value, 90); });
document.addEventListener('click', e => { if (!e.target.closest('[data-be-limpar]')) return; BE.res = null; BE.erro = ''; BE.q = ''; BE.con = ''; render(); });
document.addEventListener('click', e => { const b = e.target.closest('[data-minha-mes]'); if (!b) return; const d = new Date(S.minhaMes+'-15T12:00:00'); d.setMonth(d.getMonth() + Number(b.dataset.minhaMes)); S.minhaMes = isoLocal(d).slice(0,7); render(); });
// Tocar num compromisso abre o detalhe daquela escala (na aba Escala).
document.addEventListener('click', e => { const b = e.target.closest('[data-go-escala]'); if (!b) return; e.stopPropagation(); const [d, c, a] = b.dataset.det.split('|');
  S.tab = 'escala'; S.det = {data:d, culto:c, area:a}; history.replaceState(null, '', '#escala'); renderTabs(); render(); window.scrollTo(0,0); }, true);
/* ---------- navegação ---------- */
function renderTabs(){
  $('#tabs').innerHTML = TABS.filter(t=>!t.hidden && (!t.owner || isAdm()) && (!t.gestao || veCheckin()) && (!t.midia || veChecklist()) && (!t.quadro || podeQuadro()) && (!t.eu || veEquipes())).map(t =>
    '<button data-tab="'+t.id+'"'+(S.tab===t.id?' aria-current="page"':'')+'><span class="ic" aria-hidden="true">'+t.ic+'</span>'+t.label+(t.id==='ajustes' && isAdm() && pendentes().length ? '<span class="badge">'+pendentes().length+'</span>' : '')+(t.id==='minha' && minhaSemana() ? '<span class="badge">'+minhaSemana()+'</span>' : '')+'</button>').join('');
}
$('#tabs').addEventListener('click', e => { const b=e.target.closest('button[data-tab]'); if(!b) return; S.tab=b.dataset.tab; S.det=null; history.replaceState(null,'','#'+S.tab); renderTabs(); render(); window.scrollTo(0,0); });

function render(){
  if (!S.pronto) return;
  if (document.querySelector('#dlg[open]')) return;
  const abertos = [...document.querySelectorAll('details.area[open]')].map(d => d.dataset.k);
  $('#subtitle').textContent = papelTexto() + (!isAdm() && pessoaDe(S.uid) ? [pessoaDe(S.uid).gestao?' · Gestão':'', pessoaDe(S.uid).ministro?' · Ministro':'', pessoaDe(S.uid).avisos?' · Avisos/Eventos':'', pessoaDe(S.uid).escala?' · Escala':'', pessoaDe(S.uid).midia?' · Mídia':'', pessoaDe(S.uid).desperta?' · Desperta':''].join('') : '') + (pessoaDe(S.uid) && pessoaDe(S.uid).sorteador ? ' · Sorteador' : '') + (!isAdm() && pessoaDe(S.uid) && pessoaDe(S.uid).midia_agenda ? ' · Mídia Agenda' : '');
  renderWho();
  const v = $('#view');
  if (!S.cfgLoaded) { v.innerHTML='<div class="empty">Carregando o painel…</div>'; return; }
  const t = TABS.find(x => x.id === S.tab);
  if (!t || (t.owner && !isAdm()) || (t.gestao && !veCheckin()) || (t.midia && !veChecklist()) || (t.quadro && !podeQuadro()) || (t.eu && !veEquipes())) S.tab = 'inicio';
  if (!S.cfg && S.tab!=='ajustes') { v.innerHTML = isAdm() ? '<div class="empty">O painel ainda não está configurado.<br><br><button class="btn" data-go="ajustes">Configurar agora</button></div>' : '<div class="empty">Não foi possível carregar o painel agora. Confira a internet e tente de novo.</div>'; return; }
  const fns = {inicio:viewInicio, escala:viewEscala, checkin:viewCheckin, midia:viewMidia, quadro:viewQuadro, minha:viewMinha, avisos:viewAvisos, conexoes:viewConexoes, historico:viewHistorico, ajustes:viewAjustes, ajuda:viewAjuda};
  v.innerHTML = bannerPerfil() + bannerCadastro() + fns[S.tab]();
  let k = 0; document.querySelectorAll('details.area').forEach(d => { d.dataset.k = S.tab+(k++); if (abertos.includes(d.dataset.k)) d.open = true; });
  if (S.tab==='historico' && isAdm()) carregarHistorico();
}
document.addEventListener('change', e => { const sel = e.target.closest && e.target.closest('[data-p-papel]'); if (!sel || sel.value !== 'midia') return; const cx = document.querySelector('[data-p-midia="'+sel.dataset.pPapel+'"]'); if (cx) cx.checked = true; });
document.addEventListener('click', e => { const g = e.target.closest('[data-ir]'); if (!g) return; const [tab, alvo] = g.dataset.ir.split('|');
  S.tab = tab; history.replaceState(null,'','#'+tab); renderTabs(); render();
  requestAnimationFrame(() => { const el = document.getElementById(alvo); if (el) { el.scrollIntoView({behavior:'smooth', block:'start'}); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1800); } }); });
document.addEventListener('click', e => { const g=e.target.closest('[data-go]'); if(g){ S.tab=g.dataset.go; history.replaceState(null,'','#'+S.tab); renderTabs(); render(); window.scrollTo(0,0); }});

/* ---------- CONEXÕES: cartão de cada conexão (todos veem; edita o líder da própria conexão ou o admin) ---------- */
const CX = {aberta:null};
const cxInfo = id => (S.conInfo || {})[id] || {};
const podeEditarCx = id => !!S.uid && (isAdm() || (aprovado(S.uid) && (S.pessoas[S.uid]||{}).papel === 'lider' && (S.pessoas[S.uid]||{}).conexao === id));
const cxIniciais = n => String(n||'').split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0,2).toUpperCase();
const cxLogo = (c, cls) => { const l = cxInfo(c.id).logo; return l ? '<img class="'+cls+'" src="'+esc(l)+'" alt="Logo da conexão '+esc(c.nome)+'" loading="lazy">' : '<span class="'+cls+' cx-sem">'+esc(cxIniciais(c.nome))+'</span>'; };
function viewConexoes(){
  const lst = conexoes(); if (!lst.length) return '<div class="empty">Nenhuma conexão cadastrada.</div>';
  if (CX.aberta && lst.some(c => c.id === CX.aberta)) return viewConexao(lst.find(c => c.id === CX.aberta));
  return '<div class="bar"><h2 style="font-size:22px">Conexões</h2></div><p class="meta" style="margin:-4px 0 12px">Encontre uma conexão perto de você. Toque para ver dia, horário, endereço e contato.</p>'
    + '<div class="cx-grade">'+lst.map(c => { const i = cxInfo(c.id);
      return '<button class="cx-quad" data-cx="'+esc(c.id)+'">'+cxLogo(c, 'cx-logo')+'<b>'+esc(c.nome)+'</b>'+(i.dia || i.horario ? '<small>'+esc([i.dia, i.horario].filter(Boolean).join(' · '))+'</small>' : '')+'</button>'; }).join('')+'</div>';
}
function viewConexao(c){
  const i = cxInfo(c.id), cs = (i.contatos || []).filter(x => x && (x.nome || x.whatsapp));
  const temAlgo = i.dia || i.horario || i.local || i.endereco || cs.length;
  let h = '<button class="link" data-cx-voltar style="margin-bottom:10px">‹ Todas as conexões</button>'
    + '<div class="card cx-det"><div class="cx-topo">'+cxLogo(c, 'cx-logo grande')+'<div><span class="meta">Conexão</span><h2 style="margin:2px 0 0">'+esc(c.nome)+'</h2></div></div>';
  if (!temAlgo) h += '<div class="empty" style="margin-top:12px">As informações desta conexão ainda não foram preenchidas.</div>';
  if (i.dia || i.horario) h += '<div class="cx-linha"><span>🗓️</span><div><span class="meta">Quando</span><br><b>'+esc([i.dia, i.horario].filter(Boolean).join(' · '))+'</b></div></div>';
  if (i.local) h += '<div class="cx-linha"><span>🏠</span><div><span class="meta">Local</span><br><b>'+esc(i.local)+'</b></div></div>';
  if (i.endereco) h += '<div class="cx-linha"><span>📍</span><div><span class="meta">Endereço</span><br><b>'+esc(i.endereco)+'</b><br><a class="btn small" style="margin-top:8px" href="https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(i.endereco)+'" target="_blank" rel="noopener">Como chegar</a></div></div>';
  if (cs.length) h += '<div class="cx-linha"><span>💬</span><div style="flex:1"><span class="meta">Fale com a liderança</span>'+cs.map(x => '<div class="cx-cont"><b>'+esc(x.nome || 'Contato')+'</b>'+(String(x.whatsapp||'').replace(/\D/g,'').length >= 10 ? '<a class="btn small zap" href="'+esc(waUrl(x.whatsapp, 'Olá, '+(x.nome ? String(x.nome).split(' ')[0] : '')+'! Vi a conexão '+c.nome+' no app da Família Alcançar e gostaria de participar.'))+'" target="_blank" rel="noopener">WhatsApp</a>' : '')+'</div>').join('')+'</div></div>';
  if (i.atualizado_em && temAlgo) h += '<p class="meta" style="margin-top:12px">Atualizado em '+esc(new Date(i.atualizado_em).toLocaleDateString('pt-BR', {timeZone:'America/Sao_Paulo'}))+(i.atualizado_por_nome ? ' por '+esc(i.atualizado_por_nome) : '')+'</p>';
  if (podeEditarCx(c.id)) h += '<button class="btn" style="margin-top:14px;width:100%" data-cx-editar="'+esc(c.id)+'">✏️ Editar informações da conexão</button>';
  return h + '</div>';
}
function editarConexao(id){
  const c = conexoes().find(k => k.id === id); if (!c || !podeEditarCx(id)) return;
  const i = cxInfo(id), cs = (i.contatos || []).concat([{}, {}]).slice(0, 2);
  abrir('<form><h2>✏️ Conexão '+esc(c.nome)+'</h2>'
    + '<label class="f" for="cxLogo">Logo da conexão</label>'+(i.logo ? '<div style="margin-bottom:6px">'+cxLogo(c, 'cx-logo')+'</div>' : '')+'<input class="inp" id="cxLogo" name="logo" type="file" accept="image/*">'+(i.logo ? '<label class="hint" style="display:block"><input type="checkbox" name="semlogo"> Remover a logo atual</label>' : '')
    + '<div class="row"><div><label class="f" for="cxDia">Dia</label><input class="inp" id="cxDia" name="dia" maxlength="40" placeholder="Ex.: Toda quinta-feira" value="'+esc(i.dia||'')+'"></div>'
    + '<div><label class="f" for="cxHora">Horário</label><input class="inp" id="cxHora" name="horario" maxlength="40" placeholder="Ex.: 20h" value="'+esc(i.horario||'')+'"></div></div>'
    + '<label class="f" for="cxLocal">Local</label><input class="inp" id="cxLocal" name="local" maxlength="120" placeholder="Ex.: Casa da família Silva" value="'+esc(i.local||'')+'">'
    + '<label class="f" for="cxEnd">Endereço</label><input class="inp" id="cxEnd" name="endereco" maxlength="200" placeholder="Rua, número, bairro – Atibaia/SP" value="'+esc(i.endereco||'')+'">'
    + cs.map((x, k) => '<fieldset class="cx-fs"><legend>Contato '+(k+1)+(k ? ' (opcional)' : '')+'</legend><label class="f" for="cxN'+k+'">Nome</label><input class="inp" id="cxN'+k+'" name="n'+k+'" maxlength="60" value="'+esc(x.nome||'')+'">'
      + '<label class="f" for="cxW'+k+'">WhatsApp com DDD</label><input class="inp" id="cxW'+k+'" name="w'+k+'" type="tel" inputmode="tel" maxlength="30" placeholder="(11) 99999-9999" value="'+esc(x.whatsapp||'')+'"></fieldset>').join('')
    + '<p class="hint">Essas informações ficam visíveis para todos que abrirem o app, inclusive sem login.</p>'
    + '<div class="end"><button type="button" class="btn ghost" data-cancel>Cancelar</button><button type="submit" class="btn">Salvar</button></div></form>',
    async fd => {
      const contatos = [0, 1].map(k => ({nome: String(fd.get('n'+k)||'').trim(), whatsapp: String(fd.get('w'+k)||'').trim()})).filter(x => x.nome || x.whatsapp);
      if (contatos.some(x => x.whatsapp && x.whatsapp.replace(/\D/g,'').length < 10)) { toast('Informe o WhatsApp com DDD.'); return false; }
      let logo = fd.get('semlogo') ? '' : (i.logo || ''); const f = fd.get('logo');
      if (f && f.size) { try { const b = await arquivoParaImg(f); const caminho = 'conexoes/'+id+'/'+Date.now()+(b.type === 'image/webp' ? '.webp' : '.jpg');
          const up = await sb.storage.from('imagens').upload(caminho, b, {contentType:b.type, upsert:false}); if (up.error) throw up.error;
          logo = sb.storage.from('imagens').getPublicUrl(caminho).data.publicUrl; } catch(e){ console.warn(e); toast('Não consegui enviar a logo.'); return false; } }
      const r = await sb.from('conexoes_info').upsert({conexao:id, logo, dia:fd.get('dia'), horario:fd.get('horario'), local:fd.get('local'), endereco:fd.get('endereco'), contatos});
      if (r.error) { toast('Não foi possível salvar: '+String(r.error.message||'')); return false; }
      await logar('editou', 'config', 'Conexão '+c.nome+': informações atualizadas', null, null);
      await carregarConexoesInfo(); toast('Conexão atualizada.'); return true;
    });
}
document.addEventListener('click', e => {
  const q = e.target.closest('[data-cx]'); if (q) { CX.aberta = q.dataset.cx; render(); window.scrollTo(0,0); return; }
  if (e.target.closest('[data-cx-voltar]')) { CX.aberta = null; render(); return; }
  const ed = e.target.closest('[data-cx-editar]'); if (ed) editarConexao(ed.dataset.cxEditar);
});

/* ---------- INÍCIO ---------- */
const imgTag = (src, cls) => src && /^(data:image\/|https:\/\/|imagens\/)/.test(src) ? '<img class="'+cls+'" src="'+esc(src)+'" alt="" loading="lazy">' : '';
async function arquivoParaImg(file){
  const bmp = await createImageBitmap(file); const w = Math.min(1080, bmp.width), h = Math.round(bmp.height*w/bmp.width);
  const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(bmp, 0, 0, w, h);
  const tipo = c.toDataURL('image/webp').startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';
  let q = 0.78, b = await new Promise(ok => c.toBlob(ok, tipo, q));
  while (b.size > 250000 && q > 0.4) { q -= 0.1; b = await new Promise(ok => c.toBlob(ok, tipo, q)); }
  return b;
}
const campoImg = x => '<label class="f" for="fImg">Imagem (opcional)</label><input class="inp" id="fImg" name="img" type="file" accept="image/*">'+(x&&x.img?'<label class="hint" style="display:block"><input type="checkbox" name="semimg"> Remover a imagem atual</label>':'');
async function lerImg(fd, x){
  const f = fd.get('img'); if (fd.get('semimg')) return '';
  if (f && f.size) {
    try {
      const b = await arquivoParaImg(f); const caminho = S.uid+'/'+Date.now()+(b.type==='image/webp'?'.webp':'.jpg');
      const up = await sb.storage.from('imagens').upload(caminho, b, {contentType:b.type, upsert:false});
      if (up.error) throw up.error;
      return sb.storage.from('imagens').getPublicUrl(caminho).data.publicUrl;
    } catch(e){ console.warn(e); toast('Não consegui enviar essa imagem.'); }
  }
  return (x && x.img) || '';
}
const txtLongo = t => '<p class="clamp">'+linkify(t)+'</p>'+(String(t||'').length > 160 || String(t||'').split('\n').length > 4 ? '<button class="link lermais" data-lermais>Ler mais</button>' : '');
document.addEventListener('click', e => { const b = e.target.closest('[data-lermais]'); if (!b) return; const p = b.previousElementSibling; p.classList.toggle('aberto'); b.textContent = p.classList.contains('aberto') ? 'Ler menos' : 'Ler mais'; });
const urlOk = u => /^https?:\/\/\S+$/i.test(String(u||'').trim());
const btnLink = u => urlOk(u) ? '<a class="btn small insc" href="'+esc(u)+'" target="_blank" rel="noopener">Fazer inscrição ›</a>' : '';
const btnLinks = bs => { const l = (bs||[]).filter(b => b && urlOk(b.link)); return l.length ? '<div class="zaps">'+l.map(b => '<a class="btn small insc" href="'+esc(b.link)+'" target="_blank" rel="noopener">'+esc(b.rotulo||'Abrir')+' ›</a>').join('')+'</div>' : ''; };
const btnZap = cs => { const l = (cs||[]).filter(c => c && String(c.tel||'').replace(/\D/g,'').length >= 10); return l.length ? '<div class="zaps"><span class="meta">Fale com:</span>'+l.map(c => '<a class="btn small zap" href="https://wa.me/'+String(c.tel).replace(/\D/g,'')+'" target="_blank" rel="noopener">WhatsApp · '+esc(c.nome)+'</a>').join('')+'</div>' : ''; };
const linkify = t => esc(t).replace(/https?:\/\/[^\s<]+/g, m => '<a href="'+m+'" target="_blank" rel="noopener">'+m+'</a>');
const dataBR = d => d.split('-').reverse().join('/');
function celula(lista, c, a){
  const x = escalaDe(lista, c.data, c.culto, a.id);
  let txt;
  if (a.porConexao) txt = conexoesTxt(x);
  else { const ps = x ? (x.funcoes||[]).flatMap(f => f.pessoas||[]) : []; txt = ps.length ? (a.funcoes.length===1 && ps.length<=2 ? ps.join(' e ') : 'Equipe ('+ps.length+')') : ''; }
  if (!txt && x && x.obs) txt = x.obs;
  if (!veEquipes()) { if (!a.porConexao) txt = x && x.qtd ? 'Equipe escalada' : (x && x.obs) || ''; return '<td><span class="cell fechada'+(txt?'':' vazio')+'">'+(txt?esc(txt):'A definir')+'</span></td>'; }
  return '<td><button class="cell'+(txt?'':' vazio')+'" data-det="'+c.data+'|'+esc(c.culto)+'|'+esc(a.id)+'">'+(txt?esc(txt):'A definir')+'</button></td>';
}
function tabelaEscala(lista){
  return '<div class="tbl-wrap"><table class="esc"><thead><tr><th>Data</th>'+areas().map(a=>'<th>'+esc(a.nome)+'</th>').join('')+(temGestao()?'<th>Check-in PDF</th><th>Check-in Excel</th>':'')+'</tr></thead><tbody>'
    + lista.map(c => { const ci = cultoInfo(c.culto, c.data); return '<tr class="'+(ci.noite?'noite':'manha')+'"><th scope="row"><span class="dt">'+dataBR(c.data)+'</span><span class="ct" title="'+esc(ci.nome+(ci.hora?' · '+ci.hora:''))+'">'+esc(ci.nome)+(ci.hora?' · '+esc(ci.hora):'')+'</span></th>'+areas().map(a => celula(S.mesEsc, c, a)).join('')+(temGestao()?'<td><button class="cell dl" data-ck-pdf="'+c.data+'|'+esc(c.culto)+'">Baixar PDF</button></td><td><button class="cell dl" data-ck-xls="'+c.data+'|'+esc(c.culto)+'">Baixar Excel</button></td>':'')+'</tr>'; }).join('')
    + '</tbody></table></div><p class="hint">'+(veEquipes() ? 'Toque no nome para ver quem está escalado em cada função.' : 'Para ver quem vai servir, toque em <b>Entrar</b> (só para cadastrados aprovados).')+'</p>';
}
// Detalhe da escala: setas para o culto anterior/próximo da mesma área (inclui cultos extras), troca de área no topo
// e "Alterar" em cada nome ou vaga aberta (para quem pode editar essa escala).
async function detGarantir(d, forcar){
  const r = S.detRange; if (!forcar && r && d >= somaDias(r.de, 14) && d <= somaDias(r.ate, -14)) return;
  const de = somaDias(d, -60), ate = somaDias(d, 60); S.detRange = {de, ate};
  S.detEsc = linhas(await lerEscalas(de, ate, 2000));
}
function detVizinhos(){
  const {data, culto} = S.det, l = listaCultos(somaDias(data, -50), somaDias(data, 50), todasEscalas()), k = l.findIndex(c => c.data === data && c.culto === culto);
  return {ant: k > 0 ? l[k-1] : null, prox: k >= 0 && k < l.length-1 ? l[k+1] : null};
}
function viewDetalhe(){
  const {data, culto, area} = S.det; const a = areaInfo(area); const ci = cultoInfo(culto, data);
  { const r = S.detRange; if (!r || data < r.de || data > r.ate) detGarantir(data).then(() => render()); }
  const x = escalaDe(todasEscalas(), data, culto, area);
  const pode = podeArea(a, x, data) && veEquipes(), v = detVizinhos(), rot = c => fmtCurto(c.data)+' · '+cultoInfo(c.culto, c.data).nome;
  let h = '<button class="btn ghost small" data-voltar>‹ Voltar para a escala</button>'
    + '<div class="det-nav"><button class="icon-btn" data-det-mov="ant"'+(v.ant ? ' aria-label="Culto anterior: '+esc(rot(v.ant))+'"' : ' disabled')+'>‹</button>'
    + '<div class="det-quando"><b>'+esc(fmtDia(data))+'</b><small>'+esc(ci.titulo)+'</small></div>'
    + '<button class="icon-btn" data-det-mov="prox"'+(v.prox ? ' aria-label="Próximo culto: '+esc(rot(v.prox))+'"' : ' disabled')+'>›</button></div>'
    + '<div class="chips det-areas">'+areas().map(ar => '<button class="chip" data-det-area="'+esc(ar.id)+'" aria-pressed="'+(ar.id === area)+'">'+esc(ar.nome)+'</button>').join('')+'</div>'
    + '<h2 class="section-title" style="margin-top:6px">'+esc(a.nome)+'</h2>';
  if (!x) h += '<div class="notice">Sem escala neste culto.</div>';
  if (a.porConexao) h += '<p style="margin:10px 0 0"><span class="tag" style="margin:0;font-size:14px;padding:3px 12px">'+esc(conexoesTxt(x) || 'Conexão a definir')+'</span></p>';
  const alt = pode && (x || !a.porConexao);
  const botao = (fn, k) => alt ? ' <button type="button" class="link det-alt" data-det-alt="'+esc(fn)+'|'+k+'">Alterar</button>' : '';
  h += '<div style="margin-top:14px">' + fnsArea(a, x, culto).map(f => {
    const salvo = x ? ((x.funcoes||[]).find(g => g.nome===f.nome)||{}).pessoas || [] : [];
    const total = Math.max(f.vagas || (alt ? 1 : 0), salvo.length);
    const itens = total ? Array.from({length:total}, (_,i) => '<li>'+(salvo[i] ? esc(salvo[i]) : '<span class="pend">vaga aberta</span>')+botao(f.nome, i)+'</li>').join('') : '<li><span class="pend">ninguém escalado</span></li>';
    return '<section class="card fcard"><h3>'+esc(f.nome)+(f.vagas?' <span class="meta">· '+f.vagas+(f.vagas>1?' vagas':' vaga')+'</span>':'')+'</h3><ul>'+itens+'</ul></section>';
  }).join('') + '</div>' + (x && x.obs ? '<div class="notice">'+esc(x.obs)+'</div>' : '')
    + (pode ? '<button class="btn" data-esc="1" data-d="'+data+'" data-c="'+esc(culto)+'" data-a="'+esc(area)+'">'+(x?'Editar escala':'Preencher escala')+'</button>' : '')
    + (veEquipes() || pode ? '<div class="bar" style="margin-top:12px"><button class="btn ghost" data-convocacao="'+data+'" data-conv-area="'+esc(area)+'">📋 Copiar escala do dia (manhã e noite)</button></div>' : '')
    + listaPessoasEscala();
  return h;
}
function detFormAlterar(fn, k){
  const {data, culto, area} = S.det, a = areaInfo(area), x = escalaDe(todasEscalas(), data, culto, area);
  const atual = x ? ((((x.funcoes||[]).find(g => g.nome === fn)) || {}).pessoas || [])[k] || '' : '';
  abrir('<form><h2>'+(atual ? 'Alterar' : 'Preencher vaga')+'</h2><p class="meta" style="margin:0">'+esc(a.nome)+' · '+esc(fmtCurto(data))+' · '+esc(cultoInfo(culto, data).nome)+' · <b>'+esc(fn)+'</b></p>'
      + listaPessoasEscala() + '<label class="f" for="detN">Pessoa</label><input class="inp" id="detN" name="pessoa" list="dlPessoas" autocomplete="off" value="'+esc(atual)+'" placeholder="Busque pelo nome ou digite">'
      + '<p class="hint">Escolha da lista de pessoas cadastradas ou digite o nome.'+(atual ? ' Deixe vazio para tirar '+esc(atual)+' e deixar a vaga aberta.' : '')+'</p>'
      + '<div class="end"><button type="button" class="btn ghost" data-cancel>Cancelar</button><button type="submit" class="btn">Confirmar</button></div></form>',
    async fd => { const novo = String(fd.get('pessoa')||'').trim();
      if (novo === atual) { toast('Nada mudou.'); return false; }
      const msg = a.nome+' · '+dataBR(data).slice(0,5)+' '+cultoInfo(culto, data).nome.toLowerCase()+' · '+fn+':\n'+(atual || 'vaga aberta')+' → '+(novo || 'vaga aberta')+'?';
      $('#dlg').close(); if (!await confirmar(msg)) return false; await detAlterar(fn, k, novo, atual); return false; });
}
async function detAlterar(fn, k, novo, atual){
  const {data, culto, area} = S.det, a = areaInfo(area), x = escalaDe(todasEscalas(), data, culto, area);
  if (!podeArea(a, x, data) || (!x && a.porConexao)) { toast('Você não pode alterar esta escala.'); return; }
  const base = x ? JSON.parse(JSON.stringify(semId(x))) : {data, culto, area, conexoes:[], conexao:null, funcoes:a.funcoes.filter(f => noCulto(f, culto)).map(f => ({nome:f.nome, pessoas:[]})), obs:''};
  base.funcoes = base.funcoes || []; let g = base.funcoes.find(f => f.nome === fn); if (!g) base.funcoes.push(g = {nome:fn, pessoas:[]});
  g.pessoas = g.pessoas || []; if (novo) { if (k < g.pessoas.length) g.pessoas[k] = novo; else g.pessoas.push(novo); } else g.pessoas.splice(k, 1);
  base.atualizadoEm = new Date().toISOString();
  const resumo = a.nome+' · '+dataBR(data).slice(0,5)+' '+cultoInfo(culto, data).nome.toLowerCase()+' · '+fn+': '+(atual || 'vaga aberta')+' → '+(novo || 'vaga aberta');
  if (await salvar(ref('escalas', docId(data, culto, area)), base, {acao:x?'editou':'criou', tipo:'escala', resumo, antes:x?semId(x):null})) {
    toast('Escala atualizada.'); await Promise.all([RECARGA.escalas(), detGarantir(data, true)]); render(); }
}
document.addEventListener('click', async e => { const b = e.target.closest('button'); if (!b || !S.det) return;
  if (b.dataset.detMov) { const v = detVizinhos()[b.dataset.detMov]; if (!v) return; S.det = {...S.det, data:v.data, culto:v.culto}; await detGarantir(v.data); render(); window.scrollTo(0,0); }
  if (b.dataset.detArea) { S.det = {...S.det, area:b.dataset.detArea}; render(); }
  if (b.dataset.detAlt) { const p = b.dataset.detAlt.split('|'), k = Number(p.pop()); detFormAlterar(p.join('|'), k); }
});
// Convocação da Direção do culto (manhã e noite do domingo), com as tarefas e vagas da config e os nomes já escalados.
function textoConvocacao(data, area){
  area = area || 'direcao'; const a = areaInfo(area), dia = dataBR(data).slice(0,5);
  const doDia = cultosDoDia(data);
  const blocos = cultos().filter(cu => doDia.includes(cu.id)).map(cu => { const x = escalaDe(todasEscalas(), data, cu.id, area);
    const fns = fnsArea(a, x, cu.id); if (!fns.length) return '';
    const tarefas = fns.map(f => { const ps = ((x && (x.funcoes||[]).find(g => g.nome === f.nome)) || {}).pessoas || [];
      const n = Math.max(f.vagas || 1, ps.length); return f.nome+':\n'+Array.from({length:n}, (_, k) => (k+1)+'. '+(ps[k] || '')).join('\n'); });
    const ci = cultoInfo(cu.id, data);
    return (ci.noite ? '🌙' : '☀️')+' '+(ci.especial ? ci.nome.toUpperCase() : 'CULTO DA '+ci.nome.toUpperCase())+(ci.hora ? ' ('+String(ci.hora).replace(':','h')+')' : '')
      +(a.porConexao && conexoesTxt(x) ? '\nConexão: '+conexoesTxt(x) : '')+'\n'+tarefas.join('\n\n')+'\nObservação: '+((x && x.obs) || ''); }).filter(Boolean);
  if (area !== 'direcao') return [a.nome.toUpperCase()+' · '+dia, 'Escreva o nome na frente do número e mande de volta. 🙏', '', blocos.join('\n\n')].join('\n');
  return ['❤️ ATENÇÃO, VOLUNTÁRIOS!', 'Queridos, pedimos a todos que estarão servindo no culto que cheguem com 45 minutos de antecedência.',
    'Esse tempinho é muito importante para organizarmos tudo com tranquilidade, alinharmos os últimos detalhes e realizarmos o check-in.', '',
    'DIREÇÃO DO CULTO · '+dia, 'Nossa Conexão estará responsável na "Direção de culto" no domingo. Em qual tarefa deseja servir?', '',
    blocos.join('\n\n'), '', 'Contamos com a pontualidade e o comprometimento de todos!',
    'Que possamos servir com excelência, alegria e amor, fazendo tudo para a glória de Deus! 🙏❤️'].join('\n');
}
document.addEventListener('click', e => { const b = e.target.closest('[data-convocacao]'); if (!b) return; const t = textoConvocacao(b.dataset.convocacao || ($('#dlgBody form') && $('#dlgBody form').data.value), b.dataset.convArea || ($('#dlgBody form') && $('#dlgBody form').area.value));
  const mostrar = () => abrir('<form><h2>Escala do dia</h2><p class="hint">Copie o texto abaixo e cole no WhatsApp.</p><textarea class="inp" readonly style="min-height:320px">'+esc(t)+'</textarea><div class="end"><button type="button" class="btn ghost" data-cancel>Fechar</button></div></form>', async () => true);
  const noForm = b.closest('.colar-zap'); const mostrar2 = noForm ? () => { let ta = noForm.querySelector('.conv-txt'); if (!ta) { ta = document.createElement('textarea'); ta.className = 'inp conv-txt'; ta.readOnly = true; ta.style.minHeight = '220px'; ta.style.marginTop = '6px'; noForm.querySelector('.bar').after(ta); } ta.value = t; ta.select(); toast('Não consegui copiar: selecione o texto e copie.'); } : mostrar;
  (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('Escala da manhã e da noite copiada. Cole no WhatsApp.'), mostrar2); });
const botoesDia = d => podeExportar() ? '<div class="bar" style="margin:6px 0 12px">'+(temGestao()?'<button class="btn ghost small" data-dia-ficha="'+d+'">Check-in do dia</button>':'')+'<button class="btn ghost small" data-dia-csv="'+d+'">Planilha do dia</button></div>' : '';
const bannerCadastro = () => (!S.uid || S.tab==='inicio' || S.tab==='ajuda' || isAdm() || !S.cfg || S.pessoas[S.uid] || S.meuCad) ? '' : '<div class="notice"><b>É líder, auxiliar ou da organização da conexão?</b> Faça seu cadastro para poder preencher a escala da sua conexão.<div style="margin-top:8px"><button class="btn small" data-go="inicio">Fazer meu cadastro</button></div></div>';
/* ---------- MEU PERFIL ---------- */
// O que falta no cadastro de quem já está no painel (pessoa aprovada ou criada pelo convite).
function perfilFaltando(){
  const p = S.uid && S.pessoas[S.uid]; if (!p) return [];
  const f = [], n = String(p.nome||'').trim();
  if (!n || n.indexOf('@') >= 0) f.push('nome completo'); else if (n.split(/\s+/).length < 2) f.push('sobrenome');
  if (!String(p.apelido||'').trim()) f.push('apelido');
  if (String(p.whatsapp||'').replace(/\D/g,'').length < 10) f.push('WhatsApp');
  return f;
}
const listaE = a => a.length <= 1 ? (a[0]||'') : a.slice(0,-1).join(', ')+' e '+a[a.length-1];
const bannerPerfil = () => { const f = perfilFaltando(); return f.length ? '<div class="notice perfil-aviso"><b>👤 Complete seu cadastro</b><br>Falta preencher: '+esc(listaE(f))+'. Assim a equipe te encontra certinho nas escalas e no check-in.<div style="margin-top:8px"><button class="btn small" data-perfil>Completar agora</button></div></div>' : ''; };
function abrirPerfil(){
  const p = S.pessoas[S.uid] || {}, c = S.meuCad || {}, b = Object.keys(p).length ? p : c;
  const extras = [p.gestao&&'Gestão', p.ministro&&'Ministro', p.avisos&&'Avisos/Eventos', p.escala&&'Escala', p.midia&&'Mídia', p.sorteador&&'Sorteador', p.time&&'Time'].filter(Boolean);
  const st = p.status === 'aprovado' ? '✅ Aprovado' : (p.status ? p.status : (S.meuCad ? '⏳ Aguardando aprovação' : '—'));
  const nomeAtual = String(b.nome||'').indexOf('@') >= 0 ? '' : (b.nome||'');
  const f = perfilFaltando();
  abrir('<form><h2>👤 Meu perfil</h2>'
    + (f.length ? '<div class="notice" style="margin:0 0 12px">Falta preencher: <b>'+esc(listaE(f))+'</b>.</div>' : '')
    + '<label class="f" for="pfN">Nome completo</label><input class="inp" id="pfN" name="nome" required autocomplete="name" placeholder="Nome e sobrenome" value="'+esc(nomeAtual)+'">'
    + '<label class="f" for="pfA">Como gosta de ser chamado(a) (apelido)</label><input class="inp" id="pfA" name="apelido" autocomplete="nickname" placeholder="Ex.: Gu, Dinho, Madu" value="'+esc(b.apelido||'')+'">'
    + '<label class="f" for="pfW">WhatsApp com DDD</label><input class="inp" id="pfW" name="whatsapp" type="tel" inputmode="tel" required placeholder="(11) 99999-9999" value="'+esc(b.whatsapp||'')+'">'
    + '<div class="perfil-info"><div><span class="meta">E-mail de acesso</span><br>'+esc(S.email||p.email||'—')+'</div>'
    + '<div><span class="meta">Função</span><br>'+esc(PAPEIS[b.papel]||'—')+'</div>'
    + '<div><span class="meta">Conexão</span><br>'+esc(conexaoNome(b.conexao)||'—')+'</div>'
    + '<div><span class="meta">Cadastro</span><br>'+esc(st)+'</div>'
    + (extras.length ? '<div><span class="meta">Acessos extras</span><br>'+esc(extras.join(' · '))+'</div>' : '')+'</div>'
    + '<p class="hint">Função, conexão e acessos são definidos pelo administrador. Precisa mudar? Fale com ele.</p>'
    + '<div class="end"><button type="button" class="btn ghost" data-cancel>Fechar</button><button type="submit" class="btn">Salvar</button></div></form>',
    async fd => {
      const r = await sb.rpc('meu_perfil_salvar', {p_nome: fd.get('nome'), p_apelido: fd.get('apelido'), p_whatsapp: fd.get('whatsapp')});
      if (r.error) { toast(String(r.error.message||'Não foi possível salvar.').replace(/^.*?:\s*/, '')); return false; }
      toast('Perfil salvo. Obrigado!'); await carregarPessoas(); return true;
    });
}
document.addEventListener('click', e => { if (e.target.closest('[data-perfil]') && S.uid) { e.preventDefault(); abrirPerfil(); } });
const msgAprovacao = () => 'Olá! Acabei de fazer meu cadastro no painel da Família Alcançar: '+((S.meuCad||{}).nome||'')+' · '+(PAPEIS[(S.meuCad||{}).papel]||'')+' da conexão '+conexaoNome((S.meuCad||{}).conexao)+'. Pode aprovar, por favor?';
// Logo depois do cadastro: janela com o botão verde para avisar o administrador.
function avisarAdmin(){
  abrir('<form><h2>Falta só avisar o administrador</h2><p style="margin:0">Seu cadastro foi enviado. Para ser aprovado, toque no botão verde e envie a mensagem pronta pelo WhatsApp.</p>'
    + '<p class="hint">Até a aprovação, você só consegue ver o painel, como quem não entrou.</p>'
    + '<a class="btn big" style="background:#25D366;color:#fff" href="https://wa.me/'+ADM_WPP()+'?text='+encodeURIComponent(msgAprovacao())+'" target="_blank" rel="noopener" data-avisou>Avisar o administrador pelo WhatsApp</a>'
    + '<div class="end"><button type="button" class="btn ghost" data-cancel>Fechar</button></div></form>', async () => true);
}
document.addEventListener('click', e => { if (e.target.closest('[data-avisou]')) setTimeout(() => { const d = $('#dlg'); if (d.open) d.close(); }, 300); });
let CAD_PEND = null;
function contaExistente(dup, data){ CAD_PEND = data;
  abrir('<form><h2>Você já tem cadastro</h2><p style="margin:0">Esse WhatsApp já está cadastrado em outra conta: <b>'+esc(dup.email)+'</b>.</p>'
    + '<p class="meta">Para entrar nela, use <b>'+esc(PROV_NOME[dup.provedor] || 'e-mail e senha')+'</b> com esse e-mail. Assim você não precisa de outro cadastro nem de nova aprovação.</p>'
    + (dup.provedor !== 'google' ? '<p class="hint">Esqueceu a senha? Na tela Entrar, toque em <b>Esqueci minha senha</b>.</p>' : '')
    + '<button type="submit" class="btn big">Sair e entrar com a outra conta</button>'
    + '<div class="end"><button type="button" class="btn ghost" data-cancel>Voltar</button><button type="button" class="btn ghost" data-enviar-mesmo>Enviar cadastro mesmo assim</button></div></form>',
  async () => { await pushSair(); await sb.auth.signOut(); setTimeout(() => formLogin(), 300); return true; });
}
document.addEventListener('click', async e => {
  if (e.target.closest('[data-enviar-mesmo]')) { const d = $('#dlg'); if (d.open) d.close(); const data = CAD_PEND; CAD_PEND = null; if (data) setTimeout(() => enviarCadastro(data), 50); }
  if (e.target.closest('[data-sair-direto]')) { await pushSair(); await sb.auth.signOut(); setTimeout(() => formLogin(), 300); }
});
function cardCadastro(){
  if (S.uid && statusDe(S.uid) === 'removido') return '<div class="notice">Seu acesso foi removido. Você pode consultar as informações públicas. Para solicitar a reativação, fale com um administrador.</div>';
  if (S.uid && aprovado(S.uid)) return '';
  if (S.uid && S.pessoas[S.uid] && !S.meuCad) return '<div class="notice">Seu acesso está pendente. Aguarde a aprovação de um administrador.</div>';
  if (!S.uid || isAdm() || pessoaDe(S.uid) || !S.cfg) return '';
  if (S.meuCad) { const msg = msgAprovacao();
    return '<div class="notice">Cadastro enviado: '+esc(S.meuCad.nome||'')+' · '+esc(PAPEIS[S.meuCad.papel]||'')+' da conexão '+esc(conexaoNome(S.meuCad.conexao))+'. Agora é só aguardar a aprovação de um administrador. Para agilizar, avise pelo WhatsApp:<a class="btn" style="display:block;text-align:center;margin-top:12px;text-decoration:none;background:#25D366;color:#fff" href="https://wa.me/'+ADM_WPP()+'?text='+encodeURIComponent(msg)+'" target="_blank" rel="noopener">Avisar o administrador pelo WhatsApp</a></div>'; }
  // Todos os campos são obrigatórios (o banco também confere); o erro aparece embaixo do campo.
  const erro = k => '<p class="erro-campo" data-erro="'+k+'" hidden></p>', v = CAD_PEND || {}; // ao voltar do aviso de conta repetida, o que foi digitado continua
  return '<div class="notice conta-atual">Você entrou com <b>'+esc(S.email||'esta conta')+'</b>'+(S.provedor === 'google' ? ' (Google)' : ' (e-mail e senha)')+'.<br>Já fez cadastro antes com <b>outro e-mail ou outro jeito de entrar</b>? Não precisa fazer de novo: <button type="button" class="link" data-sair-direto>saia e entre com aquela conta</button>.</div>'
    + '<section class="card"><h3>Faça seu cadastro</h3><p class="meta" style="margin:4px 0 0">Depois da aprovação de um administrador, você vê quem está escalado em cada função. Líderes, auxiliares e organização também preenchem a escala da conexão.</p><form id="cadForm" novalidate>'
    + '<label class="f" for="kN">Nome completo</label><input class="inp" id="kN" name="nome" autocomplete="name" value="'+esc(v.nome||S.nomeConta||'')+'">'+erro('nome')
    + '<label class="f" for="kE">E-mail</label><input class="inp" id="kE" name="email" type="email" autocomplete="email" inputmode="email" value="'+esc(v.email||S.email||'')+'">'+erro('email')
    + '<label class="f" for="kA">Me chamar: (apelido, opcional)</label><input class="inp" id="kA" name="apelido" placeholder="Como você prefere ser chamado" value="'+esc(v.apelido||'')+'">'
    + '<label class="f" for="kW">WhatsApp (com DDD)</label><input class="inp" id="kW" name="whatsapp" type="tel" inputmode="tel" placeholder="(11) 99999-9999" value="'+esc(v.whatsapp||'')+'">'+erro('whatsapp')
    + '<label class="f" for="kC">Conexão</label><select class="inp" id="kC" name="conexao"><option value="">Escolha…</option>'+opts(conexoes(), v.conexao||'')+'</select>'+erro('conexao')
    + '<label class="f" for="kP">Função na igreja</label><select class="inp" id="kP" name="papel"><option value="">Escolha…</option>'+opts(PAPEIS_CADASTRO.map(id => ({id, nome:PAPEIS[id]})), v.papel||'')+'</select>'+erro('papel')
    + '<p class="hint">Escolha uma função. Depois de enviado, a conexão e a função só podem ser alteradas por um administrador.</p>'
    + '<div class="end"><button type="submit" class="btn">Enviar cadastro</button></div></form></section>';
}
/* ---------- notificações no celular (Web Push) ---------- */
const PUSH = { estado:'fora', salvo:null, fn: window.PAINEL.url + '/functions/v1/notificar' };
const ehIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const instalado = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
const pushSuporta = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const b64u8 = s => { const b = atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g,'+').replace(/_/g,'/')); return Uint8Array.from(b, c => c.charCodeAt(0)); };
async function swReg(){ try { return 'serviceWorker' in navigator ? await navigator.serviceWorker.register('sw.js') : null; } catch(e){ console.warn(e); return null; } }
async function salvarSub(sub){
  const chave = PUSH.pub ? 'pub' : S.uid; if (!sub || PUSH.salvo === chave) return;
  const j = sub.toJSON(); const args = {p_endpoint:j.endpoint, p_p256dh:j.keys.p256dh, p_auth:j.keys.auth, p_aparelho:navigator.userAgent};
  // Com conta aprovada: avisos da pessoa + gerais. Sem conta (ou aguardando aprovação): só os gerais (cultos e eventos).
  const r = await sb.rpc(PUSH.pub ? 'push_inscrever_publico' : 'push_inscrever', args);
  if (r && r.error) throw r.error; PUSH.salvo = chave;
}
async function pushEstado(){
  try {
    PUSH.pub = !(S.uid && aprovado(S.uid));
    if (!pushSuporta()) { PUSH.estado = ehIOS() && !instalado() ? 'ios' : 'sem'; return; }
    if (Notification.permission === 'denied') { PUSH.estado = 'bloqueado'; return; }
    const reg = await swReg(); const sub = reg && await reg.pushManager.getSubscription();
    if (sub && Notification.permission === 'granted') { PUSH.estado = 'ativo'; await salvarSub(sub); pushPrefsCarregar(); } else PUSH.estado = 'inativo';
  } catch(e){ console.warn(e); if (PUSH.estado === 'fora') PUSH.estado = 'inativo'; }
}
async function ativarPush(){
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { PUSH.estado = perm === 'denied' ? 'bloqueado' : 'inativo'; render(); toast('As notificações não foram permitidas.'); return; }
    const reg = await swReg(); await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) { const {chave} = await (await fetch(PUSH.fn)).json(); sub = await reg.pushManager.subscribe({userVisibleOnly:true, applicationServerKey:b64u8(chave)}); }
    PUSH.salvo = null; await salvarSub(sub); PUSH.estado = 'ativo'; await pushPrefsCarregar(); renderWho(); render();
    toast('Pronto! Este celular vai receber as notificações.');
    abrir('<form><h2>🔔 Notificações ativas</h2><p class="meta">Escolha o que este celular vai receber. Dá para mudar depois tocando no sino 🔔 lá em cima.</p>'+blocoPrefs()+'<div class="end"><button type="button" class="btn" data-cancel>Pronto</button></div></form>', async () => true);
  } catch(e){ console.warn(e); toast('Não consegui ativar agora. Tente de novo em instantes.'); }
}
// Ao sair da conta, este aparelho deixa de receber os avisos da pessoa, mas continua com os gerais (cultos e eventos).
async function pushSair(){
  try { const reg = pushSuporta() && await navigator.serviceWorker.getRegistration(); const sub = reg && await reg.pushManager.getSubscription();
    if (sub) await sb.rpc('push_cancelar', {p_endpoint:sub.endpoint}); } catch(e){ console.warn(e); }
  PUSH.salvo = null; PUSH.estado = 'fora';
  setTimeout(() => pushEstado().then(() => { renderWho(); render(); }), 1200);
}
// O que este aparelho quer receber (servir só aparece para quem tem cadastro aprovado).
function blocoPrefs(){
  const p = PUSH.prefs || {servir:true, cultos:true, eventos:true};
  const op = (k, ic, t, d) => '<label class="pref-op"><input type="checkbox" data-pref="'+k+'"'+(p[k] !== false ? ' checked' : '')+'><span><b>'+ic+' '+t+'</b><small>'+d+'</small></span></label>';
  return '<div class="prefs"><p class="meta" style="margin:10px 0 6px"><b>O que você quer receber?</b></p>'
    + (PUSH.pub ? '' : op('servir', '📅', 'Quando eu for servir', '5 dias, 2 dias e 1 dia antes (ao meio-dia) e 2 horas antes do culto'))
    + op('cultos', '⛪', 'Cultos', '24 horas antes de cada culto')
    + op('eventos', '📣', 'Eventos e conferências', '24 horas antes (ex.: CNI, Cantata, confraternizações)')
    + '</div>';
}
async function pushPrefsCarregar(){
  try { const reg = pushSuporta() && await navigator.serviceWorker.getRegistration(); const sub = reg && await reg.pushManager.getSubscription();
    if (!sub) return; const r = await sb.rpc('push_prefs_ler', {p_endpoint: sub.endpoint}); if (r && r.data) PUSH.prefs = r.data; } catch(e){}
}
document.addEventListener('change', async e => { const c = e.target.closest('[data-pref]'); if (!c) return;
  PUSH.prefs = {...(PUSH.prefs || {servir:true, cultos:true, eventos:true}), [c.dataset.pref]: c.checked};
  try { const reg = await navigator.serviceWorker.getRegistration(); const sub = reg && await reg.pushManager.getSubscription();
    if (!sub) return; const r = await sb.rpc('push_prefs', {p_endpoint: sub.endpoint, p_prefs: PUSH.prefs}); if (r && r.error) throw r.error; toast('Preferência salva.'); }
  catch(err){ console.warn(err); toast('Não consegui salvar agora.'); } });
function cardPush(sempre){
  const e = PUSH.estado;
  if (sempre && e === 'ativo') return '<div class="notice">🔔 Notificações <b>ativas</b> neste celular.</div>' + blocoPrefs();
  if (!['inativo','ios','bloqueado','sem'].includes(e)) return '';
  if (!sempre) { try { if (Number(localStorage.getItem('pushDepois:'+(S.uid||'pub')) || 0) > Date.now()) return ''; } catch(x){} }
  const quais = PUSH.pub ? 'cultos e eventos (24 horas antes)' : 'quando você for servir (5, 2 e 1 dia antes e 2 horas antes), cultos e eventos (24 horas antes), mensagem no bate-papo e mudança na escala'+(isAdm() ? ', além de cadastro novo' : '');
  const txt = e === 'ios' ? 'Para receber aviso de '+quais+' no iPhone: toque em <b>Compartilhar</b> (quadrado com seta ⬆️) → <b>Adicionar à Tela de Início</b>. Depois abra o painel pelo ícone novo e toque em <b>Ativar notificações</b>.'
    : e === 'sem' ? 'Este navegador não recebe notificações. No Android, abra o painel pelo <b>Chrome</b>; no iPhone, pelo <b>Safari</b> (e depois Adicionar à Tela de Início). Se abriu por um link do WhatsApp ou Instagram, toque em ⋮ → <b>Abrir no navegador</b>.'
    : e === 'bloqueado' ? 'As notificações estão bloqueadas neste aparelho. Toque no cadeado ao lado do endereço do site → <b>Notificações</b> → <b>Permitir</b> e recarregue a página.'
    : 'Receba aviso de '+quais+', mesmo com o painel fechado.';
  return '<section class="card push-card"><h3>🔔 Notificações neste celular</h3><p class="meta" style="margin:4px 0 10px">'+txt+'</p><div class="end">'
    + (sempre ? '' : '<button type="button" class="btn ghost" data-push-depois>Agora não</button>') + (e === 'inativo' ? '<button type="button" class="btn" data-push-ativar>Ativar notificações</button>' : '') + '</div></section>';
}
document.addEventListener('click', e => {
  if (e.target.closest('[data-push-ativar]')) { const d = $('#dlg'); if (d.open) d.close(); ativarPush(); }
  if (e.target.closest('[data-sino]')) abrir('<form><h2>🔔 Notificações</h2>'+(cardPush(true) || '<p>Este aparelho não recebe notificações.</p>')
    + (PUSH.estado === 'ativo' ? '<button type="button" class="btn big" data-push-teste>Enviar notificação de teste</button>' : '')
    + '<div class="end"><button type="button" class="btn ghost" data-cancel>Fechar</button></div></form>', async () => true);
  if (e.target.closest('[data-push-teste]')) navigator.serviceWorker.ready.then(r => r.showNotification('Família Alcançar', {body:'Teste: as notificações estão funcionando neste celular.', icon:'icone-192.png', badge:'icone-192.png'})).catch(x => toast('Não consegui mostrar o teste.'));
  if (e.target.closest('[data-push-depois]')) { try { localStorage.setItem('pushDepois:'+(S.uid||'pub'), String(Date.now() + 30*864e5)); } catch(x){} render(); }
});
// Toque na notificação com o painel aberto: vai para a aba certa (ou abre o bate-papo).
function irPara(h){
  if (h === 'agenda') h = 'avisos';
  if (h === 'chat') { if (podeChat()) abrirChat(); return; }
  if (/^quadro\//.test(h)) { QD.abrir = h.slice(7); h = 'quadro'; const d = $('#dlg'); if (d.open) d.close(); if (S.tab === 'quadro' && QD.ok) { qdAbrirPendente(); return; } }
  if (TABS.some(t => t.id === h)) { S.tab = h; S.det = null; history.replaceState(null, '', '#'+h); renderTabs(); render(); window.scrollTo(0,0); }
}
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.ir) irPara(String(e.data.ir)); });
document.addEventListener('submit', async e => {
  if (e.target.id !== 'cadForm') return; e.preventDefault();
  if (S.meuCad) { toast('Seu cadastro já foi enviado.'); return; }
  const fd = new FormData(e.target); const data = {nome:String(fd.get('nome')||'').trim(), email:String(fd.get('email')||'').trim().toLowerCase(), apelido:String(fd.get('apelido')||'').trim(), whatsapp:String(fd.get('whatsapp')||'').trim(), conexao:fd.get('conexao')||'', papel:fd.get('papel')||''};
  const erros = {
    nome: !data.nome ? 'Preencha o nome completo.' : data.nome.split(/\s+/).length < 2 ? 'Escreva nome e sobrenome.' : '',
    email: !data.email ? 'Preencha o e-mail.' : !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(data.email) ? 'E-mail inválido. Ex.: nome@gmail.com' : '',
    whatsapp: data.whatsapp.replace(/\D/g,'').length < 10 ? 'Informe o WhatsApp com DDD (ex.: 11 99999-9999).' : '',
    conexao: !conexoes().some(c => c.id === data.conexao) ? 'Escolha a sua conexão.' : '',
    papel: !PAPEIS_CADASTRO.includes(data.papel) ? 'Escolha a sua função na igreja.' : '' };
  Object.entries(erros).forEach(([k, m]) => { const el = e.target.querySelector('[data-erro="'+k+'"]'); if (el) { el.textContent = m; el.hidden = !m; } const inp = e.target.querySelector('[name="'+k+'"]'); if (inp) inp.classList.toggle('inp-erro', !!m); });
  const primeiroErro = Object.keys(erros).find(k => erros[k]);
  if (primeiroErro) { e.target.querySelector('[name="'+primeiroErro+'"]').focus(); toast('Falta preencher: confira os campos em vermelho.'); return; }
  const b = e.target.querySelector('[type=submit]'); b.disabled = true;
  let dup = null;
  try { const r = await sb.rpc('conta_do_whatsapp', {p_whats:data.whatsapp}); dup = !r.error && (r.data||[])[0]; } catch(x){}
  if (dup) { b.disabled = false; contaExistente(dup, data); return; }
  await enviarCadastro(data, b);
});
async function enviarCadastro(data, b){
  if (S.meuCad) { toast('Seu cadastro já foi enviado.'); return; }
  try {
    const r = await sb.from('cadastros').insert({id:S.uid, email:S.email, ...data}); if (r.error) throw r.error;
    await logar('criou','config','Pedido de cadastro: '+(PAPEIS[data.papel]||'')+' · '+conexaoNome(data.conexao), null, {nome:data.nome, papel:data.papel, conexao:data.conexao});
    await carregarPessoas(); renderTabs(); render();
    if (pessoaDe(S.uid)) toast('Cadastro aprovado: seu acesso já está liberado.'); else avisarAdmin();
  } catch(err){ falhaEscrita(err); if (b) b.disabled = false; }
}
/* ---------- INÍCIO: card "Próximo culto" (ou o próximo evento, se vier antes) + slogan ---------- */
const maiusc1 = t => String(t||'').charAt(0).toUpperCase() + String(t||'').slice(1);
const mapaDe = local => { const i = (S.cfg && S.cfg.info) || {}; const igreja = !local || /fam[ií]lia alcan|comunidade alcan/i.test(local);
  const q = igreja ? (i.endereco || 'Família Alcançar Atibaia') : local + ' Atibaia SP'; return 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(q); };
function proxEvento(){
  const fimEv = e => [e.dataFim, ...(e.dias || []), e.data].filter(Boolean).sort().pop();
  return S.eventos.filter(e => e.data && fimEv(e) >= hoje()).map(e => ({e, d: e.data >= hoje() ? e.data : hoje()}))
    .filter(x => !(x.d === hoje() && x.e.data === hoje() && horaPassou(x.d, x.e.hora)))
    .sort((a, b) => a.d.localeCompare(b.d) || String(a.e.hora||'').localeCompare(String(b.e.hora||'')))[0] || null;
}
// Linha do tempo da Início: dias de culto e eventos (evento no mesmo dia de culto entra no card do culto).
// Abre sempre no mais próximo; as setas ‹ › andam pelos seguintes (a posição não fica salva: ao entrar ou atualizar, volta ao primeiro).
const PX = {i:0};
function proxItens(lista){
  const dias = [...new Set(lista.map(c => c.data))].map(d => ({tipo:'culto', d}));
  const fimEv = e => [e.dataFim, ...(e.dias || []), e.data].filter(Boolean).sort().pop();
  const evs = S.eventos.filter(e => e.data && fimEv(e) >= hoje()).map(e => ({tipo:'ev', e, d: e.data >= hoje() ? e.data : hoje()}))
    .filter(x => !(x.d === hoje() && x.e.data === hoje() && horaPassou(x.d, x.e.hora)))
    .filter(x => !dias.some(c => c.d === x.d || (x.e.dias || []).includes(c.d) && c.d === x.d));
  return [...dias, ...evs].sort((a, b) => a.d.localeCompare(b.d) || (a.tipo === 'culto' ? -1 : 1) || String((a.e||{}).hora||'').localeCompare(String((b.e||{}).hora||'')));
}
const nrmT = t => semAcento(String(t||'')).replace(/[^a-z0-9]+/g, ' ').trim();
function cardProximo(lista){
  const itens = proxItens(lista);
  if (!itens.length) return '<div class="empty">Nenhum culto programado. Confira os dias de culto em Ajustes.</div>';
  PX.i = Math.max(0, Math.min(PX.i, itens.length - 1)); const it = itens[PX.i], p = it.d;
  const rot = PX.i === 0 ? (p === hoje() ? 'Hoje' : (it.tipo === 'ev' ? 'Próximo evento' : 'Próximo culto')) : (p === hoje() ? 'Hoje' : (it.tipo === 'ev' ? 'Evento' : 'Culto'));
  const nav = '<div class="prox-nav"><button class="icon-btn" data-px="-1" aria-label="Anterior"'+(PX.i ? '' : ' disabled')+'>‹</button>'
    + '<div class="when">'+rot+'<span class="prox-n">'+(PX.i+1)+' de '+itens.length+'</span></div>'
    + '<button class="icon-btn" data-px="1" aria-label="Seguinte"'+(PX.i < itens.length-1 ? '' : ' disabled')+'>›</button></div>';
  if (it.tipo === 'ev') { const e = it.e;
    return '<section class="hero prox" aria-label="'+rot+'">'+nav+'<h2>'+esc(maiusc1(fmtDia(p)))+'</h2>'
      + (e.hora ? '<div class="prox-hora">🕒 '+esc(e.hora)+'</div>' : '') + '<p class="prox-nome">'+esc(e.titulo || 'Evento')+'</p>' + (e.local ? '<p class="meta">📍 '+esc(e.local)+'</p>' : '')
      + '<div class="prox-bts"><a class="btn ghost" href="'+esc(mapaDe(e.local))+'" target="_blank" rel="noopener">📍 Como chegar</a><button class="btn" data-abrir="ev|'+esc(e.id)+'">Ver evento ›</button></div></section>'; }
  const cs = lista.filter(c => c.data === p);
  const horas = cs.map(c => { const ci = cultoInfo(c.culto, p); return (ci.noite ? '🌙 ' : '☀️ ') + (ci.especial ? ci.nome + ' ' : '') + (ci.hora || ''); }).join(' · ');
  // Títulos especiais (evento do dia e observações da escala), sem repetir o mesmo texto.
  const esp = []; [...S.eventos.filter(e => e.data === p || (e.dias || []).includes(p)).map(e => e.titulo),
    ...S.prox.filter(x => x.data === p && x.obs && String(x.obs).trim()).map(x => String(x.obs).trim())].filter(Boolean)
    .forEach(t => { const n = nrmT(t); if (!esp.some(o => { const m = nrmT(o); return m === n || n.startsWith(m) || m.startsWith(n); })) esp.push(t); });
  return '<section class="hero prox" aria-label="'+rot+'">'+nav+'<h2>'+esc(maiusc1(fmtDia(p)))+'</h2>'
    + '<div class="prox-hora">'+esc(horas)+'</div>' + esp.map(t => '<p class="prox-nome">✨ '+esc(t)+'</p>').join('')
    + '<div class="prox-bts"><a class="btn ghost" href="'+esc(mapaDe(''))+'" target="_blank" rel="noopener">📍 Como chegar</a><button class="btn" data-ver-escala="'+p+'">Ver escala ›</button></div>'
    + botoesDia(p) + '</section>';
}
document.addEventListener('click', e => { const b = e.target.closest('[data-px]'); if (!b) return; PX.i += Number(b.dataset.px); render(); });
const blocoSlogan = () => '<section class="slogan" aria-label="Refaça tua história"><span class="sl-pill">Família Alcançar</span><h2>Refaça<br>tua<br><span class="sl-dest">história</span></h2><p>Uma igreja que alcança, ama, discipula, treina e envia. Venha fazer parte da nossa história.</p></section>';
document.addEventListener('click', e => { const b = e.target.closest('[data-ver-escala]'); if (!b) return; const d = b.dataset.verEscala;
  S.tab = 'escala'; S.det = null; if (S.mes !== d.slice(0,7)) { S.mes = d.slice(0,7); S.mesEsc = []; assinarMes(); }
  if (EF.ativo) Object.assign(EF, {ativo:false, lista:null, aberto:false}), S.filtro = 'todas';
  guardarDiaAberto(d); history.replaceState(null, '', '#escala'); renderTabs(); render();
  requestAnimationFrame(() => { const el = document.getElementById('dia-'+d); if (el) el.scrollIntoView({block:'start'}); else window.scrollTo(0,0); }); });
function viewInicio(){
  const lista = listaCultos(hoje(), somaDias(hoje(), 120), S.prox).filter(c => !horaPassou(c.data, cultoInfo(c.culto, c.data).hora));
  const datas = [...new Set(lista.map(c=>c.data))].slice(0, 2);
  let html = cardCadastro() + cardPush() + cardMeuProximo();
  if (isAdm() && pendentes().length) { const n = pendentes().length; html = '<button class="card pend" data-go="ajustes"><span>🔔 <b>'+n+' cadastro'+(n>1?'s':'')+' aguardando aprovação</b></span><span class="meta">Revisar ›</span></button>' + html; }
  html += cardProximo(lista) + blocoSlogan();
  const evs = S.eventos.filter(e => (e.dataFim || e.data) >= hoje());
  const avs = avisosComuns().filter(a => !a.fixoFim);
  const fixos = avisosComuns().filter(a => a.fixoFim).sort((x, y) => x.fixoFim - y.fixoFim);
  html += blocoSemanaInicio(dLin);
  html += '<h2 class="section-title">Eventos</h2>';
  html += evs.length ? '<div class="card lst">' + evs.map(linhaEvento).join('') + '</div>'
    : '<div class="empty">Nenhum evento marcado daqui para frente.</div>';
  if (avs.length) html += '<h2 class="section-title">Avisos</h2><div class="card lst">' + avs.map(linhaAviso).join('') + '</div>';
  if (fixos.length) html += '<h2 class="section-title">Para você</h2>' + fixos.map(a => { const b = (a.botoes||[]).find(x => x && urlOk(x.link)) || (urlOk(a.link) ? {rotulo:'Abrir', link:a.link} : null);
    return '<article class="card">'+imgTag(a.img,'banner')+'<h3>'+esc(a.titulo)+'</h3>'+(b?'<a class="btn big" href="'+esc(b.link)+'" target="_blank" rel="noopener">'+esc(b.rotulo||'Abrir')+'</a>':'')+'</article>'; }).join('');
  html += blocoRedes();
  html += blocoSobre();
  html += blocoIgreja();
  return html;
}
const IC_IG = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17.5" cy="6.5" r="1.3" fill="currentColor"/></svg>';
const IC_YT = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="4" fill="currentColor"/><path d="M10 9v6l5-3z" fill="#000"/></svg>';
const handle = u => { const m = String(u||'').match(/(?:instagram\.com\/|youtube\.com\/)(@?[A-Za-z0-9._-]+)/); return m ? (m[1].startsWith('@') ? m[1] : '@'+m[1]) : ''; };
function blocoIgreja(){
  const i = S.cfg && S.cfg.info; if (!i || !i.endereco) return '';
  const mapa = 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(i.endereco);
  const ic = c => /noite/i.test(c.nome) ? '🌙' : '☀️';
  return '<h2 class="section-title">Onde estamos</h2><section class="card igreja"><h3>❤️ '+esc(i.nome||'Igreja')+'</h3>'
    + '<p class="meta" style="font-size:15px;margin:8px 0 0">📍 '+esc(i.endereco)+(i.complemento?'<br>'+esc(i.complemento):'')+'</p>'
    + '<a class="btn small insc" href="'+esc(mapa)+'" target="_blank" rel="noopener">Como chegar ›</a>'
    + '<div class="meta" style="margin-top:16px">⛪ Nossos cultos, todos os domingos</div><div class="horarios">'+cultosFixos().map(c => '<div><span>'+ic(c)+' '+esc(c.nome)+'</span><b>'+esc(c.hora||'—')+'</b></div>').join('')+'</div>'
    + (i.convite?'<p>'+esc(i.convite)+'</p>':'') + (i.chamada?'<p class="vemeve">'+esc(i.chamada)+'</p>':'') + '</section>';
}
function blocoRedes(){
  const r = (S.cfg && S.cfg.redes) || {}; const ds = (S.cfg && S.cfg.destaques) || [];
  if (!r.instagram && !r.youtube && !ds.length) return '';
  const card = (cls, url, ic, rede, prev, cta) => '<a class="rede-card '+cls+'" href="'+esc(url)+'" target="_blank" rel="noopener"><div class="prev'+(prev?'':' vazio')+'"'+(prev?' style="background-image:url(\''+esc(prev)+'\')"':'')+'>'+(prev?'':'<span class="marca">'+ic+'</span>')+'</div><div class="rede-info"><span class="ic">'+ic+'</span><span><b>'+rede+'</b><small>'+esc(handle(url))+'</small></span><span class="cta">'+cta+' ›</span></div></a>';
  let h = '<h2 class="section-title">Redes sociais</h2><div class="redes">';
  if (urlOk(r.instagram)) h += card('ig', r.instagram, IC_IG, 'Instagram', r.igPrev, 'Ver perfil');
  if (urlOk(r.youtube)) h += card('yt', r.youtube, IC_YT, 'YouTube', r.ytPrev, 'Ver vídeos');
  h += '</div>';
  const site = r.site || SITE_IGREJA;
  if (urlOk(site)) h += '<div class="card" style="margin-top:10px;padding:6px 16px"><a class="dest" href="'+esc(site)+'" target="_blank" rel="noopener"><span class="ig" aria-hidden="true">🌐</span><span><b>Site da igreja</b><br><small class="meta">comunidadealcancar.com.br</small></span><span aria-hidden="true">›</span></a></div>';
  if (ds.length) h += '<div class="card" style="margin-top:10px"><div class="meta" style="margin-bottom:4px">Postagens em destaque</div>' + ds.filter(d => urlOk(d.link)).map(d => { const yt = /youtu/.test(d.link);
    return '<a class="dest" href="'+esc(d.link)+'" target="_blank" rel="noopener"><span class="'+(yt?'yt':'ig')+'">'+(yt?IC_YT:IC_IG)+'</span><span>'+esc(d.titulo)+'</span><span aria-hidden="true">›</span></a>'; }).join('') + '</div>';
  return h;
}
const SITE_IGREJA = 'https://www.comunidadealcancar.com.br/#programacao';
const SOBRE = { missao: 'Fazer com excelência as coisas concernentes ao reino de Deus, lutando pela unidade e buscando o seu crescimento. Trazendo a todas as pessoas que quiserem, a solução para as suas necessidades mediante o conhecimento da Palavra de Deus.', visao: 'Ser uma igreja que alcança, ama, discipula, treina e envia. Que leva o Evangelho para o homem todo. Que luta contra o pecado e a cultura anticristã. Uma igreja que ensina a amar e conhecer o Deus da Bíblia.' };
function blocoSobre(){
  const s = {...SOBRE, ...((S.cfg && S.cfg.sobre) || {})};
  return '<h2 class="section-title">Sobre nós</h2><div class="card sobre"><h3>Missão</h3><p>'+esc(s.missao)+'</p><h3 style="margin-top:16px">Visão</h3><p>'+esc(s.visao)+'</p></div>';
}

/* ---------- ESCALA (mês) ---------- */
function mesLabel(){ return new Date(S.mes+'-15T12:00:00').toLocaleDateString('pt-BR',{month:'long',year:'numeric'}); }
/* ---------- ESCALA AGRUPADA POR DIA + FILTRO ---------- */
// Um card por dia (cultos extras no próprio dia). Fechado: resumo da Direção e do Super Kids por culto.
// Aberto: abas Manhã/Noite e as áreas na ordem de sempre; tocar numa área abre o mesmo detalhe de antes.
// Filtro (🔍 Filtrar): por conexão ou por pessoa, num período de até 4 meses (padrão: o mês mostrado).
const EF = {aberto:false, tipo:'conexao', con:'', q:'', de:'', ate:'', ativo:false, lista:null, carregando:false, erro:''};
const DIA_KEY = 'escDiaAberto';
function diaAbertoInicial(){ let v = null; try { v = localStorage.getItem(DIA_KEY); } catch(e){}
  if (v === '-') return null; return v && v >= hoje() ? v : proxCulto(); }
function guardarDiaAberto(d){ S.diaAberto = d; try { localStorage.setItem(DIA_KEY, d || '-'); } catch(e){} }
const diaCurto = d => { const w = new Date(d+'T12:00:00').toLocaleDateString('pt-BR', {weekday:'short'}).replace('.', ''); return w.charAt(0).toUpperCase() + w.slice(1) + ' · ' + dataBR(d).slice(0,5); };
const efMes = () => { const [yy, mm] = S.mes.split('-').map(Number); return {de:S.mes+'-01', ate:isoLocal(new Date(yy, mm, 0))}; };
// Texto da célula (o mesmo da tabela antiga): conexões, nomes, "Equipe (n)" ou a observação.
function txtCelula(lista, c, a){
  const x = escalaDe(lista, c.data, c.culto, a.id); let txt;
  if (a.porConexao) txt = conexoesTxt(x);
  else { const ps = x ? (x.funcoes||[]).flatMap(f => f.pessoas||[]) : []; txt = ps.length ? (a.funcoes.length===1 && ps.length<=2 ? ps.join(' e ') : 'Equipe ('+ps.length+')') : ''; }
  if (!txt && x && x.obs) txt = x.obs;
  if (!veEquipes() && !a.porConexao) txt = x && x.qtd ? 'Equipe escalada' : (x && x.obs) || '';
  return txt;
}
function efBate(){
  if (EF.tipo === 'conexao') return x => conexoesDe(x).includes(EF.con);
  const wq = palavras(EF.q), pes = bePessoa(EF.q);
  const bate = n => { const wn = palavras(n); return wn.length && (wq.every(w => wn.includes(w)) || (pes && midiaNomeBate(n, pes))); };
  return x => (x.funcoes||[]).some(f => (f.pessoas||[]).some(bate));
}
function escDias(){
  const ativo = EF.ativo && EF.lista, src = ativo ? EF.lista : S.mesEsc;
  const de = ativo ? EF.de : S.mes+'-01', ate = ativo ? EF.ate : efMes().ate;
  let cs = listaCultos(de, ate, src); const hl = {};
  if (ativo) { const b = efBate();
    cs.forEach(c => { const s = new Set(src.filter(x => x.data === c.data && x.culto === c.culto && b(x)).map(x => x.area)); if (s.size) hl[c.data+'|'+c.culto] = s; });
    cs = cs.filter(c => hl[c.data+'|'+c.culto]); }
  const dias = []; cs.forEach(c => { let g = dias.find(d => d.data === c.data); if (!g) dias.push(g = {data:c.data, cultos:[]}); g.cultos.push(c); });
  return {dias, hl, src};
}
function cardDia(g, hl, src){
  const d = g.data, aberto = S.diaAberto === d;
  const especiais = [...new Set([...g.cultos.map(c => cultoInfo(c.culto, d, src)).filter(ci => ci.especial).map(ci => ci.nome),
    ...src.filter(x => x.data === d && x.obs && String(x.obs).trim()).map(x => String(x.obs).trim())])];
  const rotC = c => { const ci = cultoInfo(c.culto, d, src); return (ci.noite ? '🌙 ' : '☀️ ') + ci.nome + (ci.hora ? ' ' + ci.hora : ''); };
  const dir = areas().find(a => a.id === 'direcao'), sk = areas().find(a => a.id === 'superkids');
  let h = '<section class="card dia'+(aberto ? ' aberto' : '')+(d === hoje() ? ' hoje' : '')+(d < hoje() ? ' passou' : '')+'" id="dia-'+d+'">'
    + '<button type="button" class="dia-h" data-dia-abrir="'+d+'" aria-expanded="'+aberto+'"><span class="dia-t">'+esc(diaCurto(d))+'</span>'
    + (d === hoje() ? '<span class="tag">hoje</span>' : '')
    + especiais.map(t => '<span class="tag tag-sub dia-obs" title="'+esc(t)+'">'+esc(t)+'</span>').join('')
    + '<span class="chev" aria-hidden="true">'+(aberto ? '⌃' : '⌄')+'</span></button>';
  if (!aberto) {
    h += '<button type="button" class="dia-res" data-dia-abrir="'+d+'" tabindex="-1" aria-hidden="true">' + g.cultos.map(c => { const ci = cultoInfo(c.culto, d, src), k = hl[d+'|'+c.culto];
      const partes = [dir, sk].filter(Boolean).map(a => { const t = conexoesTxt(escalaDe(src, d, c.culto, a.id)); return t ? '<span'+(k && k.has(a.id) ? ' class="hl-t"' : '')+'>'+esc(a.id === 'direcao' ? 'Direção' : a.nome)+': <b>'+esc(t)+'</b></span>' : ''; }).filter(Boolean);
      const extra = k ? [...k].filter(id => id !== 'direcao' && id !== 'superkids').map(id => '<span class="hl-t">'+esc(areaInfo(id).nome)+'</span>') : [];
      return '<span class="dia-lin"><span class="dia-cul '+(ci.noite ? 'noite' : 'manha')+(k ? ' hl' : '')+'">'+esc(rotC(c))+'</span>'+(partes.concat(extra).join(' · ') || '<span class="pend">A definir</span>')+'</span>'; }).join('') + '</button>';
    return h + '</section>';
  }
  const ord = g.cultos.map(c => c.culto); let sel = (S.diaCulto || {})[d];
  if (!ord.includes(sel)) { const comHl = g.cultos.find(c => hl[d+'|'+c.culto]); const naoPassou = g.cultos.find(c => !horaPassou(d, cultoInfo(c.culto, d, src).hora));
    sel = (comHl || naoPassou || g.cultos[0]).culto; }
  const c = g.cultos.find(x => x.culto === sel), k = hl[d+'|'+sel];
  h += '<div class="dia-abas" role="tablist">' + g.cultos.map(x => { const ci = cultoInfo(x.culto, d, src);
    return '<button type="button" role="tab" class="dia-aba '+(ci.noite ? 'noite' : 'manha')+(hl[d+'|'+x.culto] ? ' hl' : '')+'" data-dia-culto="'+d+'|'+esc(x.culto)+'" aria-selected="'+(x.culto === sel)+'">'+esc(rotC(x))+'</button>'; }).join('') + '</div>';
  h += '<div class="dia-areas" role="tabpanel">' + areas().map(a => { const txt = txtCelula(src, c, a), alvo = k && k.has(a.id);
    const inner = '<span class="an">'+esc(a.nome)+'</span><span class="ac'+(txt ? '' : ' pend')+'">'+esc(txt || 'A definir')+'</span>';
    return veEquipes() ? '<button type="button" class="dia-area'+(alvo ? ' hl' : '')+'" data-det="'+d+'|'+esc(c.culto)+'|'+esc(a.id)+'">'+inner+'<span class="chev" aria-hidden="true">›</span></button>'
      : '<div class="dia-area fechada'+(alvo ? ' hl' : '')+'">'+inner+'</div>'; }).join('') + '</div>';
  if (temGestao()) h += '<div class="dia-ck"><span class="meta">Check-in:</span><button class="btn ghost small" data-ck-pdf="'+d+'|'+esc(c.culto)+'">Baixar PDF</button><button class="btn ghost small" data-ck-xls="'+d+'|'+esc(c.culto)+'">Baixar Excel</button></div>';
  return h + '</section>';
}
function painelFiltro(){
  const pessoaOk = veEquipes(); if (!pessoaOk) EF.tipo = 'conexao';
  if (!EF.de) { const m = efMes(); EF.de = m.de; EF.ate = m.ate; }
  return '<form class="card ef-form" data-ef-form>'
    + (pessoaOk ? '<div class="chips" role="radiogroup" aria-label="Filtrar por"><label class="chip"><input type="radio" name="tipo" value="conexao"'+(EF.tipo==='conexao'?' checked':'')+'> 🏠 Conexão</label><label class="chip"><input type="radio" name="tipo" value="pessoa"'+(EF.tipo==='pessoa'?' checked':'')+'> 👤 Pessoa</label></div>' : '')
    + (EF.tipo === 'pessoa'
      ? '<label class="f" for="efQ">Nome</label><input class="inp" id="efQ" name="q" list="dlPessoas" autocomplete="off" placeholder="Comece a digitar o nome…" value="'+esc(EF.q)+'">'+listaPessoasEscala()
      : '<label class="f" for="efC">Conexão</label><select class="inp" id="efC" name="con"><option value="">Escolha…</option>'+opts(conexoes(), EF.con)+'</select>')
    + '<div class="row"><div><label class="f" for="efDe">De</label><input class="inp" id="efDe" name="de" type="date" value="'+esc(EF.de)+'"></div><div><label class="f" for="efAte">Até</label><input class="inp" id="efAte" name="ate" type="date" value="'+esc(EF.ate)+'"></div></div>'
    + '<p class="hint">Período de até 4 meses.</p>' + (EF.erro ? '<div class="notice">'+esc(EF.erro)+'</div>' : '')
    + '<div class="end">'+(EF.ativo ? '<button type="button" class="btn ghost" data-ef-limpar>Limpar filtro</button>' : '')+'<button type="submit" class="btn">Filtrar</button></div></form>';
}
function viewEscalaDias(bar, exp){
  if (S.diaAberto === undefined) S.diaAberto = diaAbertoInicial();
  const rot = EF.tipo === 'pessoa' ? '👤 '+((bePessoa(EF.q) || {}).nome || EF.q) : '🏠 '+conexaoNome(EF.con);
  let h = bar + '<div class="bar ef-bar"><button class="btn ghost small'+(EF.ativo ? ' ef-on' : '')+'" data-ef-abrir aria-expanded="'+EF.aberto+'">🔍 Filtrar'+(EF.ativo ? ' ✓' : '')+'</button>'
    + (EF.ativo ? '<span class="ef-resumo">'+esc(rot)+' · '+esc(dataBR(EF.de).slice(0,5))+' a '+esc(dataBR(EF.ate))+'</span><button class="btn ghost small" data-ef-limpar>Limpar filtro</button>' : '') + '</div>';
  if (EF.aberto) h += painelFiltro();
  if (EF.carregando) return h + '<div class="empty">Filtrando…</div>' + exp;
  const {dias, hl, src} = escDias();
  if (!dias.length) return h + '<div class="empty">'+(EF.ativo ? 'Nada encontrado para '+esc(rot)+' de '+esc(dataBR(EF.de))+' a '+esc(dataBR(EF.ate))+'.' : 'Nenhum culto em '+esc(mesLabel())+'.')+'</div>' + exp;
  if (EF.ativo) h += '<p class="meta ef-n">'+dias.length+' dia'+(dias.length === 1 ? '' : 's')+' encontrado'+(dias.length === 1 ? '' : 's')+'</p>';
  return h + '<div class="dias">' + dias.map(g => cardDia(g, hl, src)).join('') + '</div>'
    + '<p class="hint">'+(veEquipes() ? 'Toque no dia para abrir e numa área para ver quem está escalado em cada função.' : 'Para ver quem vai servir, toque em <b>Entrar</b> (só para cadastrados aprovados).')+'</p>' + exp;
}
async function efCarregar(){
  EF.carregando = true; render();
  const de = EF.de, ate = EF.ate, l = linhas(await lerEscalas(de, ate, 2000));
  if (de === EF.de && ate === EF.ate) { EF.lista = l; EF.carregando = false; }
  const {dias} = escDias(); if (dias.length && !dias.some(g => g.data === S.diaAberto)) S.diaAberto = dias[0].data;
  render();
}
document.addEventListener('submit', e => { const f = e.target.closest('[data-ef-form]'); if (!f) return; e.preventDefault(); const fd = new FormData(f);
  EF.tipo = veEquipes() ? String(fd.get('tipo') || EF.tipo) : 'conexao'; EF.q = String(fd.get('q') || '').trim(); EF.con = String(fd.get('con') || '');
  const de = String(fd.get('de') || ''), ate = String(fd.get('ate') || ''); EF.erro = '';
  if (!de || !ate) EF.erro = 'Escolha as datas De e Até.';
  else if (ate < de) EF.erro = 'A data "Até" precisa ser depois de "De".';
  else if (Math.round((new Date(ate+'T12:00:00') - new Date(de+'T12:00:00')) / 864e5) > BUSCA_MAX_DIAS) EF.erro = 'Escolha um período de até 4 meses.';
  else if (EF.tipo === 'pessoa' && !palavras(EF.q).length) EF.erro = 'Digite o nome da pessoa.';
  else if (EF.tipo === 'conexao' && !EF.con) EF.erro = 'Escolha a conexão.';
  EF.de = de || EF.de; EF.ate = ate || EF.ate;
  if (EF.erro) { render(); return; }
  EF.ativo = true; EF.aberto = false; S.filtro = EF.tipo === 'conexao' ? EF.con : 'todas'; efCarregar(); });
document.addEventListener('change', e => { const r = e.target.closest && e.target.closest('[data-ef-form] input[name=tipo]'); if (!r) return;
  const f = r.closest('form'); EF.de = f.querySelector('[name=de]').value || EF.de; EF.ate = f.querySelector('[name=ate]').value || EF.ate; EF.tipo = r.value; EF.erro = ''; render(); });
document.addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t || S.tab !== 'escala') return; const ds = t.dataset;
  if ('efAbrir' in ds) { EF.aberto = !EF.aberto; EF.erro = ''; if (EF.aberto && !EF.ativo) { const m = efMes(); EF.de = m.de; EF.ate = m.ate; } render(); return; }
  if ('efLimpar' in ds) { Object.assign(EF, {ativo:false, lista:null, erro:'', aberto:false, q:'', con:''}); const m = efMes(); EF.de = m.de; EF.ate = m.ate; S.filtro = 'todas'; render(); return; }
  if (ds.diaAbrir) { guardarDiaAberto(S.diaAberto === ds.diaAbrir ? null : ds.diaAbrir); render();
    if (S.diaAberto) requestAnimationFrame(() => { const el = document.getElementById('dia-'+S.diaAberto); if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({block:'start'}); }); return; }
  if (ds.diaCulto) { const [d, c] = ds.diaCulto.split('|'); S.diaCulto = {...(S.diaCulto || {}), [d]:c}; render(); requestAnimationFrame(() => { const b = document.querySelector('[data-dia-culto="'+ds.diaCulto+'"]'); if (b) b.focus(); }); return; }
  // Mudou de mês com o filtro ligado: o período passa a ser o novo mês (o filtro continua).
  if (ds.mes && EF.ativo) { setTimeout(() => { const m = efMes(); EF.de = m.de; EF.ate = m.ate; efCarregar(); }, 0); return; } // depois do S.mes mudar
  if ('voltar' in ds && S.diaAberto) requestAnimationFrame(() => { const el = document.getElementById('dia-'+S.diaAberto); if (el) el.scrollIntoView({block:'start'}); });
});
function viewEscala(){
  if (S.det) return viewDetalhe();
  const bar = '<div class="bar"><div class="month"><button class="icon-btn" data-mes="-1" aria-label="Mês anterior">‹</button><strong>'+esc(mesLabel())+'</strong><button class="icon-btn" data-mes="1" aria-label="Próximo mês">›</button></div>'
    + '<span style="flex:1"></span>' + (isAdm() ? '<button class="btn ghost" data-esc-con>🤝 Escala de conexões</button><button class="btn ghost" data-importar>Importar escala</button><button class="btn" data-esc-novo>+ Culto extra</button>' : '') + '</div>';
  if (!S.perDe) { const [yy,mm] = S.mes.split('-').map(Number); S.perDe = S.mes+'-01'; S.perAte = isoLocal(new Date(yy, mm+2, 0)); }
  const exp = !podeExportar() ? '' : '<h2 class="section-title">Exportar</h2><div class="card"><div class="meta">Deste mês</div><div class="bar" style="margin:8px 0 0"><button class="btn ghost small" data-exp="csv">Planilha do mês</button>'+(temGestao()?'<button class="btn ghost small" data-exp="ficha">Check-in do mês</button>':'')+'</div>'
    + '<div class="meta" style="margin-top:18px">Planilha personalizada</div><div class="row"><div><label class="f" for="xDe">De</label><input class="inp" id="xDe" type="date" value="'+esc(S.perDe)+'"></div><div><label class="f" for="xAte">Até</label><input class="inp" id="xAte" type="date" value="'+esc(S.perAte)+'"></div></div>'
    + '<label class="f" for="xTipo">O que exportar</label><select class="inp" id="xTipo">'+opts(temGestao() ? [{id:'escala',nome:'Planilha da escala'},{id:'checkin',nome:'Check-in (com assinaturas)'}] : [{id:'escala',nome:'Planilha da escala'}], temGestao() ? (S.perTipo||'escala') : 'escala')+'</select>'
    + '<div class="bar" style="margin:12px 0 0"><button class="btn small" data-per="xlsx">Baixar Excel</button><button class="btn ghost small" data-per="pdf">Baixar PDF</button></div><p class="hint">Escolha qualquer período, por exemplo de novembro a março. O filtro de conexão lá de cima também vale aqui.</p></div>';
  return viewEscalaDias(bar, (podeExportar() ? blocoCompartilhar() : '') + exp);
}
document.addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.filtro) { S.filtro = t.dataset.filtro; render(); }
  if (t.dataset.det) { const [d,c,a] = t.dataset.det.split('|'); S.det = {data:d, culto:c, area:a}; render(); window.scrollTo(0,0); }
  if ('voltar' in t.dataset) { S.det = null; render(); }
  if (t.dataset.ckPdf) { const [d,c] = t.dataset.ckPdf.split('|'); checkinPDF(d, c, t); }
  if (t.dataset.ckXls) { const [d,c] = t.dataset.ckXls.split('|'); checkinXLSX(d, c, t); }
  if (t.dataset.mes) { const [y,m] = S.mes.split('-').map(Number); const d = new Date(y, m-1+Number(t.dataset.mes), 1); S.mes = d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'); S.mesEsc = []; render(); assinarMes(); }
  if ('escNovo' in t.dataset) formEscala({data:hoje(), culto:(cultos()[0]||{}).id, area:(areas()[0]||{}).id, livre:true});
  if (t.dataset.esc) formEscala({data:t.dataset.d, culto:t.dataset.c, area:t.dataset.a});
  if (t.dataset.exp === 'csv') exportarCSV();
  if (t.dataset.exp === 'ficha') exportarFicha();
  if (t.dataset.diaCsv || t.dataset.diaFicha) { const d = t.dataset.diaCsv || t.dataset.diaFicha; const rows = linhasDe(todasEscalas().filter(x => x.data === d));
    if (t.dataset.diaCsv) exportarCSV(rows, 'escala-'+d+'.csv'); else checkinDiaPDF(d, t); }
});
const todasEscalas = () => { const m = new Map(); [...(S.detEsc||[]), ...S.prox, ...S.mesEsc, ...(S.ckDocs||[])].forEach(x => m.set(x.id, x)); return [...m.values()]; };
const resumoEscala = x => fmtCurto(x.data)+' · '+cultoInfo(x.culto, x.data).nome+' · '+areaInfo(x.area).nome+(conexoesDe(x).length?' ('+conexoesTxt(x)+')':'');
function opts(list, sel){ return list.map(o => '<option value="'+esc(o.id)+'"'+(o.id===sel?' selected':'')+'>'+esc(o.nome)+'</option>').join(''); }
function abrir(html, onSubmit, onReady){
  $('#dlgBody').innerHTML = html; const d = $('#dlg'); if (!d.open) d.showModal();
  d.onclose = () => render();
  $('#dlgBody').querySelector('[data-cancel]').onclick = () => d.close();
  $('#dlgBody').querySelector('form').onsubmit = async ev => { ev.preventDefault(); const b = ev.target.querySelector('[type=submit]:not([data-limpar])') || ev.target.querySelector('[type=submit]'); b.disabled = true; const ok = await onSubmit(new FormData(ev.target), ev.submitter); b.disabled = false; if (ok && $('#dlgBody').firstChild === ev.target) d.close(); };
  if (onReady) onReady($('#dlgBody'));
}
const slotNome = (f, i, j, v) => '<input class="inp" name="f'+i+'_'+j+'" list="dlPessoas" autocomplete="off" aria-label="'+esc(f.nome)+' '+(j+1)+'" placeholder="Nome '+(j+1)+'" value="'+esc(v||'')+'">';
// Pessoas cadastradas para escolher nos campos da escala (em vez de digitar). Admin vê só as aprovadas.
function listaPessoasEscala(){
  const vistos = new Set(), ops = [];
  Object.entries(S.names||{}).forEach(([id, n]) => { const p = S.pessoas[id]; if (isAdm() && p && p.status && p.status !== 'aprovado') return;
    const v = String(n.apelido || n.nome || '').trim(); if (!v || vistos.has(normNome(v))) return; vistos.add(normNome(v)); ops.push({v, nome:n.nome || ''}); });
  ops.sort((a, b) => a.v.localeCompare(b.v, 'pt-BR'));
  return '<datalist id="dlPessoas">'+ops.map(o => '<option value="'+esc(o.v)+'">'+esc(o.nome !== o.v ? o.nome : '')+'</option>').join('')+'</datalist>';
}
document.addEventListener('click', e => { const b = e.target.closest('[data-mais]'); if (!b) return; const grade = b.previousElementSibling; const i = b.dataset.mais, j = grade.children.length;
  grade.insertAdjacentHTML('beforeend', '<input class="inp" name="f'+i+'_'+j+'" list="dlPessoas" autocomplete="off" placeholder="Nome '+(j+1)+'">'); grade.lastElementChild.focus(); });
// Mídia: Apoio 1 e Apoio 2 têm pessoa fixa (config.midiaFixos); a equipe do culto fica em Projeção, Transmissão, Câmera e Storymaker.
// Funções que valem num culto: as com "cultos" (ex.: ["noite"]) só aparecem nesses cultos.
const noCulto = (f, culto) => !Array.isArray(f.cultos) || !f.cultos.length || !culto || f.cultos.includes(culto);
// Funções que aparecem numa escala: as da configuração da área + as que vieram na própria escala com outro nome
// (ex.: cronograma novo do Super Kids "História + Ministração Salvação"). Assim nada some da tela nem ao salvar.
const fnsExtras = (a, x) => ((x && x.funcoes) || []).filter(g => g && g.nome && !a.funcoes.some(f => normNome(f.nome) === normNome(g.nome))).map(g => ({nome:g.nome, vagas:0, extra:true}));
// Se a escala usa um cronograma próprio (tem funções fora da configuração), mostra as funções dela, na ordem dela.
const fnsArea = (a, x, culto) => { const ex = fnsExtras(a, x); if (!ex.length) return a.funcoes.filter(f => noCulto(f, culto));
  return x.funcoes.filter(g => g && g.nome).map(g => { const f = a.funcoes.find(k => normNome(k.nome) === normNome(g.nome)); return f ? {...f, nome:g.nome} : {nome:g.nome, vagas:0, extra:true}; }); };
const midiaFixos = () => { const f = S.cfg && S.cfg.midiaFixos; return f && !Array.isArray(f) && typeof f === 'object' ? f : {'Apoio 1':'Pedro Moraes', 'Apoio 2':'Augusto Cantuaria'}; };
function camposArea(a, x, culto){
  const minhasCon = conexoes();
  let h = '';
  if (a.porConexao && !isAdm()) h += '<p class="notice" style="margin-top:12px">Conexão: '+esc(conexoesTxt(x) || '—')+'</p>';
  else if (a.porConexao) h += '<label class="f">Conexões responsáveis</label><div class="chips" style="flex-wrap:wrap">'+minhasCon.map(c => '<label class="chip"><input type="checkbox" name="conexoes" value="'+esc(c.id)+'"'+(conexoesDe(x).includes(c.id)?' checked':'')+'> '+esc(c.nome)+'</label>').join('')+'</div><div class="hint">Marque mais de uma quando servirem juntas.</div>';
  a.funcoes.concat(fnsExtras(a, x)).forEach((f, i) => {
    if (!noCulto(f, culto)) return;
    let salvo = x ? ((x.funcoes||[]).find(g=>g.nome===f.nome)||{}).pessoas || [] : [];
    // Mídia: Apoio 1 e Apoio 2 já vêm com a pessoa fixa (o banco também garante); ficam recolhidos, para trocar só se alguém faltar.
    const fixo = a.id === 'midia' ? midiaFixos()[f.nome] : null;
    if (fixo && !salvo.some(n => String(n).trim())) salvo = [fixo];
    if (fixo && !h.includes('mid-apoio')) h += '<details class="mid-apoio"><summary>Apoio 1 e Apoio 2 (fixos: '+esc(Object.values(midiaFixos()).join(' e '))+') · trocar só se alguém faltar</summary>';
    h += '<fieldset class="fs"><legend>'+esc(f.nome)+(f.vagas?' · '+f.vagas+(f.vagas>1?' pessoas':' pessoa'):'')+'</legend>';
    // Uma caixa por pessoa; o botão "+" acrescenta mais uma, mesmo além do número de vagas.
    h += '<div class="slotgrid">'+Array.from({length:Math.max(f.vagas||1, salvo.length)}, (_,j) => slotNome(f, i, j, salvo[j])).join('')+'</div>'
      + '<button type="button" class="btn ghost small mais" data-mais="'+i+'">+ Mais uma pessoa</button>';
    h += '</fieldset>';
  });
  if (h.includes('mid-apoio')) h += '</details>';
  h += '<label class="f" for="fObs">Observação (opcional)</label><input class="inp" id="fObs" name="obs" value="'+esc(x?x.obs||'':'')+'">';
  return blocoColarZap() + blocoPreencher() + listaPessoasEscala() + '<p class="hint" style="margin:8px 0 0">Toque num campo de nome para escolher entre as pessoas cadastradas (ou digite).</p>' + h;
}
/* ---------- preencher a escala por modelo (texto, Word, Excel ou PDF) ---------- */
// Modelo: uma função por linha, "Função: nome, nome". A organizadora preenche e devolve; o painel coloca cada nome no campo certo.
const blocoPreencher = () => '<details class="preencher"><summary>⚡ Preencher automaticamente</summary>'
  + '<p class="hint" style="margin-top:6px">1. Toque em <b>Copiar modelo</b> e envie para quem vai preencher.<br>2. Quando voltar preenchido, cole o texto abaixo ou escolha o arquivo (Word, Excel, PDF ou texto) e toque em <b>Preencher</b>.<br>3. Confira os nomes e toque em <b>Salvar escala</b>.</p>'
  + '<div class="bar" style="margin:6px 0"><button type="button" class="btn ghost small" data-modelo-copiar>📋 Copiar modelo</button><button type="button" class="btn ghost small" data-modelo-zap>WhatsApp</button></div>'
  + '<textarea class="inp" id="pTxt" style="min-height:110px" placeholder="Oração – Abertura: Ana&#10;Louvor 1: Ana, Bia"></textarea>'
  + '<input class="inp" id="pArq" type="file" accept=".docx,.xlsx,.csv,.txt,.pdf" aria-label="Arquivo preenchido" style="margin-top:6px">'
  + '<div class="end" style="margin-top:6px"><button type="button" class="btn small" data-preencher>Preencher</button></div><p class="hint" id="pRes"></p></details>';
const normF = t => semAcento(t).replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
// Modelo do dia: manhã e noite no mesmo texto, cada culto com as suas funções.
function textoModelo(){
  const f = $('#dlgBody form'); const c = {data:f.data.value, area:f.area.value}; const a = areaInfo(c.area);
  const doDia = cultosDoDia(c.data);
  const blocos = cultos().filter(cu => doDia.includes(cu.id)).map(cu => { const x = todasEscalas().find(e => e.id === docId(c.data, cu.id, c.area));
    return [(/noite/i.test(cu.nome) ? '🌙' : '☀️')+' CULTO DA '+cu.nome.toUpperCase()+(cu.hora ? ' ('+cu.hora+')' : ''),
      ...(a.porConexao && conexoesTxt(x) ? ['Conexão: '+conexoesTxt(x)] : []), ...a.funcoes.filter(fn => noCulto(fn, cu.id)).map(fn => fn.nome+': '), 'Observação: '].join('\n'); });
  return [a.nome.toUpperCase()+' · '+fmtDia(c.data), 'Escreva os nomes depois dos dois-pontos. Mais de um nome: separe por vírgula.', '', blocos.join('\n\n')].join('\n');
}
// Separa o texto por culto: linhas como "CULTO DA MANHÃ" ou "Noite" abrem a parte daquele culto.
function separarCultos(txt){
  const partes = {}; let atual = '';
  String(txt||'').split(/\r?\n/).forEach(l => {
    const n = normF(l); const cu = !l.includes(':') && n.length <= 40 ? cultos().find(c => new RegExp('(^| )('+normF(c.nome)+'|'+normF(c.id)+')( |$)').test(n)) : null;
    if (cu) { atual = cu.id; return; }
    partes[atual] = (partes[atual] || '') + l + '\n';
  });
  return partes;
}
// Arquivo → linhas de texto ("primeira célula: demais células").
async function textoDoArquivo(file){
  if (/\.txt$/i.test(file.name)) return file.text();
  const tabs = await lerArquivo(file);
  return tabs.flatMap(t => t.rows.map(r => r.map(c => c.t).filter(Boolean))).map(cs => cs.length > 1 && !/[:=]\s*$/.test(cs[0]) && !cs[0].includes(':') ? cs[0]+': '+cs.slice(1).join(', ') : cs.join(' ')).join('\n');
}
// Lê "Função: nomes" (também "Função - nomes", "Função | nomes" ou a função numa linha e os nomes nas linhas de baixo).
function lerModelo(txt, a){
  const fns = a.funcoes.map((f, i) => ({i, n:normF(f.nome)})).sort((x, y) => y.n.length - x.n.length);
  const achar = rotulo => { const r = normF(rotulo); if (r.length < 3) return null;
    return fns.find(f => f.n === r) || fns.find(f => r.length >= 5 && (f.n.startsWith(r) || r.startsWith(f.n))) || null; };
  const res = {}, fora = []; let obs = null, atual = null;
  const nomes = v => v.split(/\s*(?:,|;|\/|&|\se\s|\n)\s*/).map(t => t.replace(/^[•*\-–—\s]+|[_.\s]+$/g, '').trim()).filter(t => t && !/^[-–—_.]+$/.test(t));
  String(txt||'').split(/\r?\n/).forEach(l0 => {
    const l = l0.replace(/^\s*(?:\d{1,2}[.)]|[•*·\-])\s+/, '').trim(); if (!l) { atual = null; return; }
    // Escolhe o separador que deixa à esquerda o nome exato de uma função ("Oração – Abertura: Ana" → corta no ":").
    const cortes = [...l.matchAll(/\s*(:|=|\||\t| [-–—] )\s*/g)].map(x => ({rot:l.slice(0, x.index), val:l.slice(x.index + x[0].length), dois:x[1] === ':'}));
    const m = cortes.find(c => fns.some(f => f.n === normF(c.rot))) || cortes.find(c => c.dois) || cortes[0] || null;
    const rot = m ? m.rot : l, val = m ? m.val : '';
    if (/^observa/i.test(semAcento(rot))) { obs = val.trim(); atual = null; return; }
    const f = achar(rot) || (m ? null : achar(l));
    if (f) { res[f.i] = [...(res[f.i] || []), ...nomes(val)]; atual = f; return; }
    if (atual && !m) { res[atual.i] = [...(res[atual.i] || []), ...nomes(l)]; return; }
    if (m && !/^(conexao|data|culto|escreva)/.test(semAcento(rot))) fora.push(l);
  });
  return {res, obs, fora};
}
/* ---------- colar a escala do WhatsApp (convocação já respondida) ---------- */
// Seções: linha com "MANHÃ" ou ☀️ (manhã) e "NOITE" ou 🌙 (noite); sem elas, vale o culto aberto.
// Função: linha que termina com ":"; "Observação:" vira a observação. Pessoas: linhas numeradas abaixo ("1. Kennedy").
// "(…)" depois do nome vai para a observação. Função que não existe na área: aviso e a linha não é salva.
const blocoColarZap = () => '<div class="colar-zap"><p class="hint" style="margin:0 0 6px">Uma mensagem só para o dia todo: ☀️ manhã e 🌙 noite.</p><div class="bar"><button type="button" class="btn ghost" data-convocacao="" data-conv-area="">📋 Copiar escala (manhã e noite)</button><button type="button" class="btn ghost" data-zap-abrir>📥 Colar escala (manhã e noite)</button></div>'
  + '<div id="zapBox" hidden><label class="f" for="zapTxt">Cole aqui a mensagem do WhatsApp (manhã e noite juntas)</label>'
  + '<textarea class="inp" id="zapTxt" style="min-height:240px" placeholder="☀️ CULTO DA MANHÃ&#10;Estacionamento:&#10;1. Kennedy&#10;2. Pedro&#10;&#10;🌙 CULTO DA NOITE&#10;Recepção:&#10;1. Ana"></textarea>'
  + '<div class="end" style="margin-top:6px"><button type="button" class="btn ghost small" data-zap-cancelar>Cancelar</button><button type="button" class="btn small" data-zap-previa>Ver prévia</button></div>'
  + '<div id="zapPrev"></div></div></div>';
const ZAP = {res:null};
const limparInvisiveis = s => String(s || '').replace(/[​-‏‪-‮⁠-⁯﻿­]/g, '').replace(/ /g, ' ');
// Apelidos comuns das funções nas mensagens (Super Kids e Direção). Chave e valor já normalizados.
const ZAP_APELIDOS = {'ofertorio':'oferta', 'oracao':'oracao de abertura', 'oracao abertura':'oracao de abertura', 'louvor 1':'louvor inicial',
  'ministracao':'ministracao de salvacao', 'ministracao salvacao':'ministracao de salvacao', 'brincadeira':'brincadeiras atividade', 'brincadeiras':'brincadeiras atividade', 'atividade':'brincadeiras atividade',
  'louvor com danca louvor calmo de ministracao':'louvores com movimentos', 'louvor com danca':'louvores com movimentos', 'louvores':'louvores com movimentos',
  'organizacao e limpeza do espaco':'organizacao e limpeza do espaco com a ajuda das criancas', 'limpeza do espaco':'organizacao e limpeza do espaco com a ajuda das criancas',
  'check in':'check in check out', 'checkin':'check in check out', 'seguranca':'seguranca kids', 'contagem':'contagem de pessoas', 'contagem das pessoas':'contagem de pessoas',
  'cafe':'cafe agua do ministro da palavra', 'cafe agua do ministro':'cafe agua do ministro da palavra', 'envelopes':'envelopes e lembrancinhas',
  'limpeza':'equipe de limpeza pos culto', 'limpeza da igreja pos culto a noite':'equipe de limpeza pos culto', 'limpeza da igreja pos culto':'equipe de limpeza pos culto',
  'dinamica':'dinamica do versiculo'};
function lerZap(txt, a, cultoAberto){
  const idDe = re => (cultos().find(c => re.test(semAcento(c.nome)) || re.test(c.id)) || {}).id;
  const MAN = idDe(/manha/) || 'manha', NOI = idDe(/noite/) || 'noite';
  const TAR = idDe(/tarde/);
  const fns = a.funcoes.map((f, i) => ({i, f, n:normF(f.nome)}));
  const achar = rot => { let r = normF(String(rot).replace(/^[^\p{L}\d]+/u, '')).replace(/\b\d+ pessoas?\b/g, '').replace(/\s+/g, ' ').trim(); if (r.length < 2) return null;
    r = ZAP_APELIDOS[r] || r;
    const p1 = r.split(' ')[0], mesmo1 = fns.filter(f => p1.length >= 5 && f.n.split(' ')[0] === p1);
    return fns.find(f => f.n === r) || fns.find(f => f.n.startsWith(r + ' ') || r.startsWith(f.n + ' ')) || fns.find(f => r.length >= 5 && (f.n.startsWith(r) || r.startsWith(f.n))) || (mesmo1.length === 1 ? mesmo1[0] : null); };
  // Função que só existe num culto (ex.: limpeza pós-culto à noite) muda para esse culto
  const cultoDa = f => { const c = f.f.cultos; if (Array.isArray(c) && c.length === 1 && c[0] !== cu) cu = c[0]; };
  const limpaNome = t => t.replace(/\([^)]*\)/g, ' ').replace(/^[^\p{L}]+|[^\p{L}.']+$/gu, '').replace(/\s+/g, ' ').trim();
  const nomes = t => t.replace(/\b\d+\s*pessoas?\b/gi, ' ').replace(/:\s*$/, '').split(/\s*(?:,|;|\/|\se\s)\s*/).map(limpaNome).filter(n => n && !/^\d+$/.test(n));
  const ehSecao = sa => /\b(manha|matutino|matutina)\b/.test(sa) ? MAN : /\b(noite|noturno|noturna)\b/.test(sa) ? NOI : (TAR && /\b(tarde|vespertino|vespertina)\b/.test(sa)) ? TAR : null;
  const out = {}, avisos = []; let cu = cultoAberto, atual = null, emObs = false;
  const sec = id => (out[id] ||= {funcoes:{}, obs:[]});
  const add = (f, ps) => { sec(cu).funcoes[f.i] = [...(sec(cu).funcoes[f.i] || []), ...ps]; };
  String(txt || '').split(/\r?\n/).forEach(l0 => {
    const l = limparInvisiveis(l0).replace(/\s+/g, ' ').trim(); if (!l) { emObs = false; return; } // linha em branco encerra a observação
    const sa = semAcento(l);
    // Observação (com ou sem texto na mesma linha)
    if (/^observa[cç][aã]o\b/i.test(sa) && l.includes(':')) { const t = l.slice(l.indexOf(':') + 1).trim(); if (t) sec(cu).obs.push(t); atual = null; emObs = true; return; }
    // Função e nomes na mesma linha: "Estacionamento: Ana, Bia" ou "🙌 Oração de abertura (1 pessoa) – Marcelo"
    { const mm = l.match(/^(.+?)\s*(?::|\s[–—-]\s?|[–—]$)\s*(.*)$/); if (mm) { const f = achar(mm[1]);
      if (f) { emObs = false; cultoDa(f); if (!noCulto(f.f, cu)) { atual = null; avisos.push('“'+f.f.nome+'” não existe no culto da '+cultoInfo(cu).nome.toLowerCase()+': não será salva.'); return; }
        atual = f; sec(cu).funcoes[f.i] = sec(cu).funcoes[f.i] || []; add(f, nomes(mm[2] || '')); return; } } }
    // Função sozinha na linha ("Recepção", "BERÇÁRIO", "Lanchinho:")
    { const f = achar(l.replace(/:$/, '').replace(/[–—-]\s*\d+\s*pessoas?\s*$/i, '')); if (f) { emObs = false; cultoDa(f); if (!noCulto(f.f, cu)) { atual = null; avisos.push('“'+f.f.nome+'” não existe no culto da '+cultoInfo(cu).nome.toLowerCase()+': não será salva.'); return; }
        atual = f; sec(cu).funcoes[f.i] = sec(cu).funcoes[f.i] || []; return; } }
    // Seção do culto ("☀️ CULTO DA MANHÃ", "🌙 PERÍODO NOTURNO")
    { const s2 = ehSecao(sa) || (l.includes('☀') ? MAN : l.includes('🌙') ? NOI : null); if (s2 && !/^\d/.test(l)) { cu = s2; emObs = false;
        // "*Manhã* - 1. Ana": dentro de uma função, a seção troca o culto e mantém a função
        if (atual) { sec(cu).funcoes[atual.i] = sec(cu).funcoes[atual.i] || []; const resto = l.replace(/^.*?(manh[aã]|noite|tarde|matutin[oa]|noturn[oa]|vespertin[oa])[^\p{L}\d]*/iu, '').replace(/^\d{1,2}\s*[.)\-–]?\s*/, '');
          if (resto) add(atual, nomes(resto)); }
        return; } }
    if (/:$/.test(l) || (/^[^\p{L}\d]/u.test(l) && /\p{L}{3}/u.test(l) && !emObs)) { atual = null; emObs = false;
      const rot = l.replace(/:$/, '').replace(/^[^\p{L}\d]+/u, '').replace(/\(\d+ pessoas?\)/i, '').replace(/[–—-]\s*$/, '').trim();
      if (/^\d|domingo|segunda|terca|quarta|quinta|sexta|sabado|conexao|responsavel|atencao|voluntari/.test(semAcento(rot)) || /!/.test(rot)) return;
      avisos.push('Função “'+rot+'” não existe em '+a.nome+': não será salva.'); return; }
    // Pessoa numerada ("1. Ana", "2-", "1- Leila apoio")
    const m = l.match(/^\d{1,2}\s*[.)\-–]?\s*(.*)$/);
    if (m && atual) { let nome = m[1].replace(/^[.\s]+/, '').trim(), nota = '';
      const pa = nome.match(/\(([^)]*)\)/); if (pa) { nota = pa[1].trim(); nome = nome.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim(); }
      nome = limpaNome(nome);
      if (nome) { sec(cu).funcoes[atual.i].push(nome); if (nota) sec(cu).obs.push(nome+': '+nota); }
      return; }
    if (emObs && /^(contamos|que possamos|deus abencoe|obrigad)/.test(sa)) { emObs = false; return; }   // fecho da convocação não é observação
    if (emObs) { sec(cu).obs.push(l); return; }
    // Nome sozinho logo abaixo da função ("Marcelo", "Lari Araújo")
    if (atual && /^[\p{L}][\p{L}.' ]{0,40}$/u.test(l.replace(/[^\p{L}.' ]/gu, '').trim()) && l.split(' ').length <= 5 && !/[!?]/.test(l)) {
      const nome = limpaNome(l); if (nome) sec(cu).funcoes[atual.i].push(nome); return; }
    // o resto (título, avisos, "Contamos com a pontualidade…") é ignorado
  });
  // Cultos cancelados no dia não entram
  return {cultos: out, avisos};
}
function zapPrevia(){
  const f = $('#dlgBody form'), a = areaInfo(f.area.value), data = f.data.value, txt = $('#zapTxt').value;
  if (!txt.trim()) { toast('Cole a mensagem do WhatsApp.'); return; }
  const r = lerZap(txt, a, f.culto.value), doDia = cultosDoDia(data), ids = cultos().map(c => c.id).filter(id => r.cultos[id] && doDia.includes(id));
  cultos().map(c => c.id).filter(id => r.cultos[id] && !doDia.includes(id)).forEach(id => r.avisos.push('Não há culto da '+cultoInfo(id).nome.toLowerCase()+' neste dia: essa parte não será salva.'));
  // Permissões: cada culto só entra se a pessoa pode editar aquela escala (líder/auxiliar: só a da conexão dele).
  const bloq = []; ids.forEach(id => { const x = todasEscalas().find(e => e.id === docId(data, id, a.id)); if (!podeArea(a, x, data) || (a.porConexao && !x && !isAdm())) bloq.push(id); });
  ZAP.res = {area:a.id, data, cultos: Object.fromEntries(ids.filter(id => !bloq.includes(id)).map(id => [id, r.cultos[id]]))};
  const linhasCulto = id => { const s = r.cultos[id], ci = cultoInfo(id, data);
    return '<div class="zap-culto'+(ci.noite ? ' noite' : '')+'"><h4>'+(ci.noite ? '🌙' : '☀️')+' '+esc(ci.titulo)+'</h4>'
      + (bloq.includes(id) ? '<p class="zap-aviso">Você não pode editar esta escala: este culto não será salvo.</p>' : '')
      + Object.entries(s.funcoes).map(([i, ps]) => '<p class="fn"><b>'+esc(a.funcoes[i].nome)+'</b>'+(ps.length ? ps.map(esc).join(', ') : '<span class="pend">vaga aberta</span>')+'</p>').join('')
      + (s.obs.length ? '<p class="fn"><b>Observação</b>'+esc(s.obs.join(' · '))+'</p>' : '') + '</div>'; };
  $('#zapPrev').innerHTML = '<div class="card zap-prev"><h3 style="margin:0 0 6px">Prévia · '+esc(a.nome)+' · '+esc(fmtDia(data))+'</h3>'
    + (r.avisos.length ? r.avisos.map(t => '<p class="zap-aviso">⚠️ '+esc(t)+'</p>').join('') : '')
    + (ids.length ? ids.map(linhasCulto).join('') : '<p class="zap-aviso">Não encontrei nenhuma função desta área na mensagem.</p>')
    + '<div class="end"><button type="button" class="btn ghost small" data-zap-cancelar>Cancelar</button>'+(Object.keys(ZAP.res.cultos).length ? '<button type="button" class="btn small" data-zap-salvar>Salvar</button>' : '')+'</div></div>';
  $('#zapPrev').scrollIntoView({block:'nearest', behavior:'smooth'});
}
async function zapSalvar(b){
  const z = ZAP.res; if (!z) return; const a = areaInfo(z.area); b.disabled = true; let n = 0;
  for (const [culto, s] of Object.entries(z.cultos)) {
    const x = todasEscalas().find(e => e.id === docId(z.data, culto, a.id));
    if (!podeArea(a, x, z.data)) continue;
    const base = x ? JSON.parse(JSON.stringify(semId(x))) : {data:z.data, culto, area:a.id, conexoes:[], conexao:null, funcoes:[], obs:'', ...camposCulto(null, z.data, culto)};
    // Funções que vieram na mensagem são trocadas; as que não vieram continuam como estavam.
    const ant = base.funcoes || [];
    base.funcoes = a.funcoes.filter(fn => noCulto(fn, culto)).map(fn => { const i = a.funcoes.indexOf(fn);
      return s.funcoes[i] ? {nome:fn.nome, pessoas:s.funcoes[i]} : (ant.find(g => g.nome === fn.nome) || {nome:fn.nome, pessoas:[]}); })
      .concat(ant.filter(g => !a.funcoes.some(fn => fn.nome === g.nome)));
    if (s.obs.length) base.obs = s.obs.join(' · ');
    base.atualizadoEm = new Date().toISOString();
    if (await salvar(ref('escalas', docId(z.data, culto, a.id)), base, {acao:x?'editou':'criou', tipo:'escala', resumo:resumoEscala(base)+' (colado do WhatsApp)', antes:x?semId(x):null})) n++;
  }
  ZAP.res = null;
  if (n) { toast(n > 1 ? 'Escalas da manhã e da noite salvas.' : 'Escala salva.'); $('#dlg').close(); await RECARGA.escalas(); render(); }
  else { b.disabled = false; toast('Nada foi salvo.'); }
}
document.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || !$('#dlg').open) return;
  if ('zapAbrir' in b.dataset) { const box = $('#zapBox'); box.hidden = !box.hidden; if (!box.hidden) $('#zapTxt').focus(); }
  if ('zapCancelar' in b.dataset) { ZAP.res = null; $('#zapPrev').innerHTML = ''; $('#zapTxt').value = ''; $('#zapBox').hidden = true; }
  if ('zapPrevia' in b.dataset) zapPrevia();
  if ('zapSalvar' in b.dataset) zapSalvar(b);
});
const PRE = {outros:[], ctx:null};
async function preencherEscala(){
  const f = $('#dlgBody form'); const a = areaInfo(f.area.value); let txt = $('#pTxt').value;
  const arq = $('#pArq').files[0];
  if (arq) { try { txt += '\n' + await textoDoArquivo(arq); } catch(e){ console.warn(e); toast('Não consegui ler esse arquivo. Tente Word (.docx), Excel (.xlsx), PDF ou cole o texto.'); return; } }
  if (!txt.trim()) { toast('Cole o texto preenchido ou escolha o arquivo.'); return; }
  const partes = separarCultos(txt), cultoAqui = f.culto.value;
  // Texto com as partes de cada culto: usa a deste culto; sem divisão, usa o texto todo.
  const temPartes = Object.keys(partes).some(k => k);
  const {res, obs, fora} = lerModelo(temPartes ? (partes[cultoAqui] || '') : txt, a); let n = 0;
  PRE.outros = [];
  if (temPartes) cultos().filter(cu => cu.id !== cultoAqui && partes[cu.id]).forEach(cu => {
    const r = lerModelo(partes[cu.id], a); const x2 = todasEscalas().find(e => e.id === docId(f.data.value, cu.id, a.id));
    if (Object.values(r.res).some(ps => ps.length) && podeArea(a, x2, f.data.value) && (x2 || isAdm() || !a.porConexao)) PRE.outros.push({culto:cu.id, res:r.res, obs:r.obs});
  });
  PRE.ctx = {data:f.data.value, area:a.id, culto:cultoAqui};
  Object.entries(res).forEach(([i, ps]) => { const fn = a.funcoes[i]; if (!ps.length || !noCulto(fn, cultoAqui)) return; n++;
    const grade = f.querySelector('[name="f'+i+'_0"]').parentNode;
    while (grade.children.length < ps.length) { const el = document.createElement('input'); el.className = 'inp'; el.setAttribute('list', 'dlPessoas'); el.autocomplete = 'off'; el.name = 'f'+i+'_'+grade.children.length; el.placeholder = 'Nome '+(grade.children.length+1); grade.appendChild(el); }
    [...grade.children].forEach((el, j) => { el.value = ps[j] || ''; }); });
  if (obs !== null && obs !== '') f.obs.value = obs;
  const extra = PRE.outros.map(o => '<br>➕ Também encontrei o <b>culto da '+esc(cultoInfo(o.culto).nome.toLowerCase())+'</b>: ele será salvo junto quando você tocar em Salvar escala.').join('');
  $('#pRes').innerHTML = n || PRE.outros.length ? (n ? '✅ Preenchi <b>'+n+'</b> '+(n>1?'funções':'função')+' deste culto. Confira abaixo e toque em <b>Salvar escala</b>.' : '') + extra+(fora.length ? '<br>Não reconheci: '+fora.slice(0,6).map(esc).join(' · ') : '') : 'Não encontrei nenhuma função conhecida no texto. Use o modelo (Copiar modelo).';
  toast(n ? 'Nomes colocados nos campos. Confira e salve.' : 'Nada reconhecido.');
}
document.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || !$('#dlg').open) return;
  if ('modeloCopiar' in b.dataset) { const t = textoModelo(); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('Modelo copiado. Cole no WhatsApp e envie.'), () => { $('#pTxt').value = t; toast('Não consegui copiar: o modelo está na caixa de texto.'); }); }
  if ('modeloZap' in b.dataset) window.open('https://wa.me/?text='+encodeURIComponent(textoModelo()), '_blank', 'noopener');
  if ('preencher' in b.dataset) preencherEscala();
});
// Nome/horário próprios do culto (culto especial). Admin define no formulário; nos outros casos mantém o que já existe
// na escala ou nas outras áreas do mesmo culto (para não perder ao salvar).
function camposCulto(x, data, culto, fd){
  const ex = fd ? {nome:String(fd.get('cultoNome')||'').trim(), hora:String(fd.get('hora')||'').trim()}
    : (x && (x.cultoNome || x.hora)) ? {nome:x.cultoNome||'', hora:x.hora||''} : (cultoExtra(culto, data) || {nome:'', hora:''});
  const o = {}; if (ex.nome) o.cultoNome = ex.nome; if (ex.hora) o.hora = ex.hora; return o;
}
function formEscala(ctx){
  const editaveis = isAdm() ? areas() : areas().filter(a => podeArea(a, todasEscalas().find(x => x.id === docId(ctx.data, ctx.culto, a.id)), ctx.data));
  const atual = () => { const f = $('#dlgBody form'); return {data:f.data.value, culto:f.culto.value, area:f.area.value}; };
  const existente = c => todasEscalas().find(x => x.id === docId(c.data, c.culto, c.area));
  const x0 = existente(ctx);
  const fixo = !isAdm();
  abrir('<form><h2>Escala</h2>'
    + (fixo
      ? '<div class="notice" style="margin:0"><b>'+esc(areaInfo(ctx.area).nome)+'</b><br>'+esc(fmtDia(ctx.data))+' · '+esc(cultoInfo(ctx.culto, ctx.data).titulo)+'</div>'
        + '<input type="hidden" id="fData" name="data" value="'+esc(ctx.data)+'"><input type="hidden" id="fCulto" name="culto" value="'+esc(ctx.culto)+'"><input type="hidden" id="fArea" name="area" value="'+esc(ctx.area)+'">'
      : '<div class="row"><div><label class="f" for="fData">Data</label><input class="inp" id="fData" name="data" type="date" required value="'+esc(ctx.data)+'"'+(ctx.livre?'':' readonly')+'></div>'
    + '<div><label class="f" for="fCulto">Culto</label><select class="inp" id="fCulto" name="culto" required>'+opts(cultos(), ctx.culto)+'</select></div></div>'
    + '<label class="f" for="fArea">Área</label><select class="inp" id="fArea" name="area" required>'+opts(editaveis, ctx.area)+'</select>'
    + (() => { const ex = (x0 && (x0.cultoNome || x0.hora)) ? {nome:x0.cultoNome||'', hora:x0.hora||''} : (cultoExtra(ctx.culto, ctx.data) || {nome:'', hora:''});
        return '<div class="row"><div><label class="f" for="fCN">Nome do culto (opcional)</label><input class="inp" id="fCN" name="cultoNome" maxlength="80" placeholder="Ex.: Congresso de Homens" value="'+esc(ex.nome)+'"></div>'
          + '<div><label class="f" for="fCH">Horário (opcional)</label><input class="inp" id="fCH" name="hora" maxlength="12" placeholder="Ex.: 20h" value="'+esc(ex.hora)+'"></div></div>'
          + '<p class="hint">Só para culto especial: aparece no lugar de “Culto da noite · 18h30” em todas as telas. Vazio = culto normal.</p>'; })())
    + '<div id="campos">'+camposArea(areaInfo(ctx.area), x0, ctx.culto)+'</div>'
    + '<div class="end">'+(x0 && isAdm()?'<button type="submit" class="btn danger" data-limpar style="margin-right:auto">Limpar</button>':'')+'<button type="button" class="btn ghost" data-cancel>Cancelar</button><button type="submit" class="btn">Salvar escala</button></div></form>',
  async (fd, sub) => {
    const c = atual(); const a = areaInfo(c.area); const x = existente(c);
    const r = ref('escalas', docId(c.data, c.culto, c.area));
    if (sub && 'limpar' in sub.dataset) { if (!x || !await confirmar('Apagar a escala de '+a.nome+' deste culto?')) return false; const ok = await excluir(r, semId(x), 'escala', resumoEscala(x)); if (ok) { toast('Escala apagada'); await RECARGA.escalas(); } return ok; }
    const cs = a.porConexao ? (isAdm() ? fd.getAll('conexoes') : conexoesDe(x)) : [];
    const data = { data:c.data, culto:c.culto, area:c.area, conexoes: cs, conexao: cs[0]||null,
      funcoes: a.funcoes.concat(fnsExtras(a, x)).map((f,i) => ({f, i})).filter(({f}) => noCulto(f, c.culto)).map(({f, i}) => ({nome:f.nome, pessoas: [...$('#dlgBody form').querySelectorAll('[name^="f'+i+'_"]')].map(el=>el.value.trim()).filter(Boolean)})),
      obs: String(fd.get('obs')||'').trim(), atualizadoEm:new Date().toISOString(), ...camposCulto(x, c.data, c.culto, isAdm() ? fd : null) };
    if (a.porConexao && !cs.length) { toast('Marque pelo menos uma conexão.'); return false; }
    if (!podeArea(a, x, c.data)) { toast('Você só pode preencher a escala dos dias da sua conexão.'); return false; }
    const ok = await salvar(r, data, {acao:x?'editou':'criou', tipo:'escala', resumo:resumoEscala(data), antes:x?semId(x):null});
    let mais = 0;
    if (ok && PRE.ctx && PRE.ctx.data === c.data && PRE.ctx.area === c.area && PRE.ctx.culto === c.culto) {
      for (const o of PRE.outros) { const x2 = existente({data:c.data, culto:o.culto, area:c.area}); if (!podeArea(a, x2, c.data)) continue;
        const d2 = {data:c.data, culto:o.culto, area:c.area, conexoes: x2 ? conexoesDe(x2) : cs, conexao: x2 ? (conexoesDe(x2)[0]||null) : (cs[0]||null),
          funcoes: a.funcoes.map((fn, i) => ({fn, i})).filter(({fn}) => noCulto(fn, o.culto)).map(({fn, i}) => ({nome:fn.nome, pessoas: (o.res[i] && o.res[i].length) ? o.res[i] : ((x2 && ((x2.funcoes||[]).find(g => g.nome === fn.nome)||{}).pessoas) || [])})),
          obs: o.obs ? o.obs : (x2 ? x2.obs || '' : ''), atualizadoEm:new Date().toISOString(), ...camposCulto(x2, c.data, o.culto)};
        if (await salvar(ref('escalas', docId(c.data, o.culto, c.area)), d2, {acao:x2?'editou':'criou', tipo:'escala', resumo:resumoEscala(d2), antes:x2?semId(x2):null})) mais++; }
    }
    PRE.outros = []; PRE.ctx = null;
    if (ok) { toast((x?'Escala atualizada':'Escala salva') + (mais ? ' (e também o outro culto)' : '')); await RECARGA.escalas(); }
    return ok;
  },
  body => {
    const refazer = () => { const c = atual(); body.querySelector('#campos').innerHTML = camposArea(areaInfo(c.area), existente(c), c.culto); };
    if (!fixo) ['fData','fCulto','fArea'].forEach(id => body.querySelector('#'+id).addEventListener('change', refazer));
  });
}

/* ---------- exportação ---------- */
function linhasMes(){ return linhasDe(S.mesEsc.filter(x => S.filtro==='todas' || conexoesDe(x).includes(S.filtro))); }
function linhasDe(lista){
  const rows = [];
  lista.slice()
    .sort((a,b)=>(a.data+cultos().findIndex(c=>c.id===a.culto)+areas().findIndex(r=>r.id===a.area)).localeCompare(b.data+cultos().findIndex(c=>c.id===b.culto)+areas().findIndex(r=>r.id===b.area)))
    .forEach(x => { const c = cultoInfo(x.culto, x.data, lista);
      (x.funcoes||[]).forEach(f => (f.pessoas||[]).forEach(p => rows.push({data:x.data, dia:new Date(x.data+'T12:00:00').toLocaleDateString('pt-BR',{weekday:'long'}), culto:c.nome, cid:x.culto, hora:c.hora||'', titulo:c.titulo, area:areaInfo(x.area).nome, conexao:conexoesTxt(x), funcao:f.nome, pessoa:p, obs:x.obs||''})));
    });
  return rows;
}
const TIPOS = {csv:'text/csv;charset=utf-8', html:'text/html;charset=utf-8', pdf:'application/pdf', xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', zip:'application/zip'};
async function baixar(filename, data){
  if (!podeExportar()) { toast('Seu acesso permite apenas visualizar, sem exportar arquivos.'); return; }
  try {
    const ext = filename.split('.').pop().toLowerCase();
    const url = URL.createObjectURL(new Blob([data], {type: TIPOS[ext] || 'application/octet-stream'}));
    const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch(e){ console.warn(e); toast('Não foi possível baixar o arquivo agora.'); }
}
function exportarCSV(rows = linhasMes(), arquivo){
  if (!rows.length) { toast('Não há escala preenchida para exportar.'); return; }
  const q = v => '"'+String(v).replace(/"/g,'""')+'"';
  const head = ['Área','Função','Nome','Check-in','Assinatura retirada (equipamento / crachá)','Assinatura devolução (equipamento / crachá)'];
  const body = []; let grupo = '';
  rows.forEach(r => { const g = fmtDia(r.data)+' · '+(r.titulo || 'Culto da '+r.culto.toLowerCase()+(r.hora?' · '+r.hora:''));
    if (g !== grupo) { if (grupo) body.push(''); body.push(q(g.charAt(0).toUpperCase()+g.slice(1))); body.push(head.map(q).join(';')); grupo = g; }
    body.push([r.area, r.funcao, r.pessoa, '', '', ''].map(q).join(';')); });
  baixar(arquivo || ('escala-'+S.mes+(S.filtro!=='todas'?'-'+S.filtro:'')+'.csv'), '﻿'+body.join('\r\n'));
}
function exportarFicha(rows = linhasMes(), arquivo, tituloX){
  if (!temGestao()) { toast('Só administradores e a Gestão podem imprimir o check-in.'); return; }
  rows = semLouvor(rows);
  if (!rows.length) { toast('Não há escala preenchida para exportar.'); return; }
  const grupos = {}; rows.forEach(r => { const k = r.data+'|'+r.culto+'|'+r.hora; (grupos[k] ||= []).push(r); });
  const titulo = ((S.cfg&&S.cfg.igreja)||'Igreja')+' · Check-in '+(tituloX || mesLabel()+(S.filtro!=='todas'?' · '+conexaoNome(S.filtro):''));
  const paginas = Object.keys(grupos).map(k => { const [d,c,h] = k.split('|');
    return '<section><h2>'+esc(fmtDia(d))+' · '+esc(c)+(h?' · '+esc(h):'')+'</h2><table><thead><tr><th>Nome</th><th>Área</th><th>Função</th><th>Conexão</th><th>Chegada</th><th>✓</th><th>Assinatura</th></tr></thead><tbody>'
      + grupos[k].map(r => '<tr><td>'+esc(r.pessoa)+'</td><td>'+esc(r.area)+'</td><td>'+esc(r.funcao)+'</td><td>'+esc(r.conexao)+'</td><td></td><td class="ck">☐</td><td class="sig"></td></tr>').join('')
      + '</tbody></table></section>'; }).join('');
  const doc = '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>'+esc(titulo)+'</title><style>body{font:13px/1.4 Arial,sans-serif;color:#111;margin:24px}h1{font-size:20px;margin:0 0 4px}p.i{color:#555;margin:0 0 18px}section{page-break-inside:avoid;margin-bottom:26px}h2{font-size:16px;margin:0 0 6px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #888;padding:7px 5px;text-align:left}th{background:#eee}td.ck{text-align:center;width:28px;font-size:18px}td.sig{width:24%}button{padding:10px 18px;font-size:15px;margin-bottom:16px}@media print{button{display:none}section{page-break-after:always}}</style></head><body><button onclick="window.print()">Imprimir</button><h1>'+esc(titulo)+'</h1><p class="i">Gerado em '+esc(fmtQuando(new Date().toISOString()))+'</p>'+paginas+'</body></html>';
  baixar(arquivo || ('ficha-checkin-'+S.mes+(S.filtro!=='todas'?'-'+S.filtro:'')+'.html'), doc);
}

/* ---------- check-in em PDF e Excel ---------- */
const LIBS = {};
function carregar(src){ return LIBS[src] ||= new Promise((ok, err) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { delete LIBS[src]; err(new Error('lib')); }; document.head.appendChild(s); }); }
const JSPDF = 'vendor/jspdf-2.5.1.min.js';
const AUTOTABLE = 'vendor/jspdf-autotable-3.8.2.min.js';
const EXCELJS = 'vendor/exceljs-4.4.0.min.js';
const CK_HEAD = ['Área','Função','Nome','Check-in','Retirou','Devolveu'];
function blocosCheckin(d, c){
  const ci = cultoInfo(c, d), docs = todasEscalas().filter(x => x.data===d && x.culto===c);
  const grupos = areas().filter(a => !ehLouvor(a.nome)).map(a => {
    const x = docs.find(y => y.area===a.id); const rows = [];
    (a.funcoes||[]).forEach((f, fi) => { if (!noCulto(f, c)) return;
      const nomes = x ? (((x.funcoes||[]).find(g => g.nome===f.nome)||{}).pessoas||[]).map(n => String(n).trim()).filter(Boolean) : [];
      const n = nomes.length;
      for (let k = 0; k < n; k++) rows.push({funcao: k===0 ? f.nome : '', fn: f.nome, nome: nomes[k]||'', k: a.id+'_'+fi+'_'+k});
    });
    const con = x ? conexoesTxt(x) : '';
    return {id:a.id, area:a.nome, conexao:con, obs:(x&&x.obs)||'', rows};
  }).filter(g => g.rows.length);
  const nm = ci.nome || c; const cap = nm.charAt(0).toUpperCase()+nm.slice(1);
  return { culto:c, rotulo:ci.titulo, noite:ci.noite, grupos, temDados:grupos.length > 0, cap };
}
const CK_COLS = ['Função','Nome','Check-in','Retirou','Devolveu'];
// Marcações do dia (para a ficha mostrar check-in, o que cada um retirou/devolveu e as pendências).
async function ckMarcasDia(d){ const r = await sb.from('checkin_marcas').select('*').eq('data', d); const m = {}; (r.data||[]).forEach(x => (m[x.culto] = m[x.culto] || {})[x.chave] = x); return m; }
// Linhas da ficha por culto: escalados + pessoas avulsas, e a lista do que ainda não voltou.
function fichaCulto(b, marcas){
  const M = marcas[b.culto] || {}, grupos = b.grupos.map(g => ({...g, rows:g.rows.map(r => ({...r, m:M[r.k]}))}));
  const avs = Object.values(M).filter(m => String(m.chave).startsWith('avulso_')).sort((x, y) => String(x.chave).localeCompare(String(y.chave)));
  if (avs.length) grupos.push({area:'Pessoas avulsas', conexao:'', obs:'', rows:avs.map(m => ({funcao:'Avulso', fn:'Avulso', nome:m.nome||'', m}))});
  const pend = grupos.flatMap(g => g.rows.flatMap(r => ckFalta(r.m).map(f => f.nome+' ×'+f.qtd+' — '+(r.nome || (r.m && r.m.nome) || r.fn))));
  return {grupos, pend};
}
const fichaLinha = r => [r.funcao, r.nome || (r.m && r.m.nome) || '', r.m && r.m.ci ? 'Sim' : '', ckRetTxt(r.m), ckDevTxt(r.m)];
const tituloDia = d => { const t = fmtDia(d); return t.charAt(0).toUpperCase()+t.slice(1); };
async function garantirDia(d){ if (!todasEscalas().some(x => x.data === d)) { const extra = linhas(await sb.from('escalas').select('id,d').eq('data', d)); S.ckDocs = [...(S.ckDocs||[]).filter(x => x.data !== d), ...extra]; } }
async function gerarCheckinPDF(d, cs, btn, arq){
  if (!temGestao()) { toast('Só administradores e a Gestão podem imprimir o check-in.'); return; }
  await garantirDia(d);
  const marcas = await ckMarcasDia(d);
  const bs = cs.map(c => blocosCheckin(d, c)).filter(b => b.temDados || Object.keys(marcas[b.culto]||{}).some(k => k.startsWith('avulso_')));
  if (!bs.length) { toast('Não há escala preenchida '+(cs.length>1?'neste dia.':'neste culto.')); return; }
  const txt = btn.textContent; btn.textContent = 'Gerando…'; btn.disabled = true;
  try {
    await carregar(JSPDF); await carregar(AUTOTABLE);
    const doc = new window.jspdf.jsPDF({orientation:'landscape', unit:'mm', format:'a4'});
    const W = doc.internal.pageSize.getWidth(), M = 12, igreja = (S.cfg&&S.cfg.igreja)||'Família Alcançar';
    const cab = () => { doc.setFont('helvetica','bold'); doc.setFontSize(15); doc.setTextColor(20); doc.text(igreja+' · Check-in', M, 14);
      doc.setFont('helvetica','normal'); doc.setFontSize(11); doc.setTextColor(70); doc.text(tituloDia(d), W-M, 14, {align:'right'}); doc.setDrawColor(200); doc.setLineWidth(0.3); doc.line(M, 17.5, W-M, 17.5); };
    cab(); let y = 23;
    bs.forEach((b, bi) => {
      if (bi && y > doc.internal.pageSize.getHeight() - 45) { doc.addPage(); cab(); y = 23; }
      const cor = b.noite ? [30,136,229] : [255,198,26];
      doc.setFillColor(...cor); doc.roundedRect(M, y, W-2*M, 9, 1.5, 1.5, 'F');
      doc.setFont('helvetica','bold'); doc.setFontSize(12); doc.setTextColor(b.noite?255:20); doc.text(b.rotulo, M+4, y+6.2); doc.setTextColor(20);
      const body = [], fc = fichaCulto(b, marcas);
      fc.grupos.forEach(g => {
        body.push([{content: g.area.toUpperCase() + (g.conexao ? '   ·   '+(g.conexao.includes(' e ')?'Conexões ':'Conexão ')+g.conexao : '') + (g.obs ? '   ·   '+g.obs : ''), colSpan:5, styles:{fillColor:[236,236,236], fontStyle:'bold', fontSize:9.5, textColor:[30,30,30], minCellHeight:7, cellPadding:{top:1.8,bottom:1.8,left:3,right:3}}}]);
        g.rows.forEach(r => body.push(fichaLinha(r)));
      });
      doc.autoTable({ startY: y+11, margin:{left:M, right:M, top:23, bottom:14}, theme:'grid', head:[CK_COLS], body, showHead:'everyPage', rowPageBreak:'avoid',
        styles:{font:'helvetica', fontSize:10, cellPadding:{top:2.2,bottom:2.2,left:3,right:3}, minCellHeight:10, valign:'middle', lineColor:[150,150,150], lineWidth:0.2, textColor:[20,20,20], overflow:'linebreak'},
        headStyles:{fillColor:[25,25,25], textColor:255, fontStyle:'bold', fontSize:9, halign:'center', minCellHeight:11},
        columnStyles:{0:{cellWidth:58, fontSize:9, textColor:[70,70,70]}, 1:{cellWidth:64, fontStyle:'bold'}, 2:{cellWidth:24, halign:'center'}, 3:{cellWidth:'auto', fontSize:9}, 4:{cellWidth:'auto', fontSize:9}},
        didDrawPage: () => cab() });
      y = doc.lastAutoTable.finalY + 10;
      if (fc.pend.length) {
        doc.autoTable({ startY: y, margin:{left:M, right:M, top:23, bottom:14}, theme:'grid', head:[['Ainda não devolvido · '+b.rotulo]], body:fc.pend.map(t => [t]), rowPageBreak:'avoid',
          styles:{font:'helvetica', fontSize:10, textColor:[20,20,20], lineColor:[150,150,150], lineWidth:0.2}, headStyles:{fillColor:[255,198,26], textColor:20, fontStyle:'bold'}, didDrawPage: () => cab() });
        y = doc.lastAutoTable.finalY + 10;
      }
    });
    const n = doc.internal.getNumberOfPages();
    for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFont('helvetica','normal'); doc.setFontSize(9); doc.setTextColor(120); doc.text('Página '+i+' de '+n, W-M, doc.internal.pageSize.getHeight()-6, {align:'right'}); }
    await baixar(arq, doc.output('arraybuffer'));
  } catch(e) { console.warn(e); toast('Não foi possível gerar o PDF agora.'); }
  finally { btn.textContent = txt; btn.disabled = false; }
}
function checkinDiaPDF(d, btn){ return gerarCheckinPDF(d, cultosDoDia(d), btn, 'checkin-'+d+'.pdf'); }
function checkinPDF(d, c, btn){ return gerarCheckinPDF(d, [c], btn, 'checkin-'+d+'-'+c+'.pdf'); }
async function checkinXLSX(d, c, btn){
  if (!temGestao()) { toast('Só administradores e a Gestão podem imprimir o check-in.'); return; }
  await garantirDia(d);
  const marcas = await ckMarcasDia(d);
  const b = blocosCheckin(d, c); if (!b.temDados && !Object.keys(marcas[c]||{}).some(k => k.startsWith('avulso_'))) { toast('Não há escala preenchida neste culto.'); return; }
  const fc = fichaCulto(b, marcas);
  const txt = btn.textContent; btn.textContent = 'Gerando…'; btn.disabled = true;
  try {
    await carregar(EXCELJS);
    const wb = new window.ExcelJS.Workbook();
    const ws = wb.addWorksheet('Check-in', {pageSetup:{orientation:'landscape', paperSize:9, fitToPage:true, fitToWidth:1, fitToHeight:0, margins:{left:0.4,right:0.4,top:0.5,bottom:0.5,header:0.2,footer:0.2}}, views:[{state:'frozen', ySplit:4}]});
    ws.columns = [{width:30},{width:32},{width:12},{width:38},{width:38}];
    ws.mergeCells('A1:E1'); ws.getCell('A1').value = ((S.cfg&&S.cfg.igreja)||'Família Alcançar')+' · Check-in'; ws.getCell('A1').font = {bold:true, size:14};
    ws.mergeCells('A2:E2'); ws.getCell('A2').value = tituloDia(d)+' · '+b.rotulo; ws.getCell('A2').font = {bold:true, size:12};
    ws.getCell('A2').fill = {type:'pattern', pattern:'solid', fgColor:{argb: b.noite?'FF1E88E5':'FFFFC61A'}}; if (b.noite) ws.getCell('A2').font = {bold:true, size:12, color:{argb:'FFFFFFFF'}};
    const borda = {style:'thin', color:{argb:'FF999999'}}; const bordas = {top:borda, left:borda, bottom:borda, right:borda};
    const h = ws.getRow(4); h.values = CK_COLS.map(t => t.replace('\n',' ')); h.height = 34;
    h.eachCell(cell => { cell.font = {bold:true, color:{argb:'FFFFFFFF'}}; cell.fill = {type:'pattern', pattern:'solid', fgColor:{argb:'FF191919'}}; cell.border = bordas; cell.alignment = {vertical:'middle', horizontal:'center', wrapText:true}; });
    let r = 5;
    fc.grupos.forEach(g => {
      ws.mergeCells('A'+r+':E'+r); const gc = ws.getCell('A'+r);
      gc.value = g.area.toUpperCase() + (g.conexao ? '  ·  '+(g.conexao.includes(' e ')?'Conexões ':'Conexão ')+g.conexao : '') + (g.obs ? '  ·  '+g.obs : '');
      gc.font = {bold:true}; gc.fill = {type:'pattern', pattern:'solid', fgColor:{argb:'FFECECEC'}}; gc.border = bordas; ws.getRow(r).height = 20; r++;
      g.rows.forEach(x => { const row = ws.getRow(r++); row.values = fichaLinha(x); row.height = 26;
        for (let col = 1; col <= 5; col++) { const cell = row.getCell(col); cell.border = bordas; cell.alignment = {vertical:'middle', wrapText:true}; }
        row.getCell(2).font = {bold:true}; row.getCell(1).font = {color:{argb:'FF555555'}}; });
    });
    if (fc.pend.length) { r++; ws.mergeCells('A'+r+':E'+r); const pc = ws.getCell('A'+r); pc.value = 'AINDA NÃO DEVOLVIDO'; pc.font = {bold:true}; pc.fill = {type:'pattern', pattern:'solid', fgColor:{argb:'FFFFC61A'}}; pc.border = bordas; r++;
      fc.pend.forEach(t => { ws.mergeCells('A'+r+':E'+r); const c2 = ws.getCell('A'+r); c2.value = t; c2.border = bordas; r++; }); }
    ws.pageSetup.printTitlesRow = '4:4';
    await baixar('checkin-'+d+'-'+c+'.xlsx', await wb.xlsx.writeBuffer());
  } catch(e) { console.warn(e); toast('Não foi possível gerar o Excel agora.'); }
  finally { btn.textContent = txt; btn.disabled = false; }
}

/* ---------- CHECK-IN (marcação ao vivo) ---------- */
function proxCulto(){ let d = hoje(); for (let i = 0; i < 14; i++) { if (diasCulto().includes(new Date(d+'T12:00:00').getDay())) return d; d = somaDias(d, 1); } return hoje(); }
async function ckCarregarDocs(){ const d = S.ckD; const l = linhas(await sb.from('escalas').select('id,d').eq('data', d)); if (d === S.ckD) { S.ckDocs = l; S.ckOk = true; } }
async function ckCarregarMarcas(){ const d = S.ckD, c = S.ckC; const r = await sb.from('checkin_marcas').select('*').eq('data', d);
  if (r.error) { console.warn(r.error); return; } if (d !== S.ckD || c !== S.ckC) return;
  S.ckDia = r.data || []; const m = {}; S.ckDia.filter(x => x.culto === c).forEach(x => m[x.chave] = {...x, _v:1}); S.ckMarks = m; }
async function ckCarregarItens(){ const r = await sb.from('checkin_itens').select('*').order('ordem').order('nome'); if (!r.error) S.ckItens = r.data || []; }
// Próximo culto que ainda não passou: domingos (manhã/noite) e também cultos extras da escala (ex.: congresso numa quarta).
function proximoCulto(){
  const l = listaCultos(hoje(), somaDias(hoje(), 14), S.prox || []).filter(c => !horaPassou(c.data, cultoInfo(c.culto, c.data).hora));
  return l[0] || {data:proxCulto(), culto:(cultos()[0]||{}).id};
}
function ckAbrir(){
  if (ckEscalado()) S.ckD = datasCheckin()[0];
  if (!S.ckD) { const p = proximoCulto(); S.ckD = p.data; if (!S.ckC) S.ckC = p.culto; }
  if (!S.ckC || !cultos().some(c => c.id===S.ckC)) S.ckC = (cultos()[0]||{}).id;
  const chave = S.ckD+'_'+S.ckC; if (S.ckChave === chave) return; S.ckChave = chave;
  S.ckMarks = {}; S.ckOk = false;
  Promise.all([ckCarregarDocs(), ckCarregarMarcas(), S.ckItens ? null : ckCarregarItens()]).catch(e => console.warn(e)).finally(() => { S.ckOk = true; if (S.tab==='checkin') render(); });
}
/* ---------- CHECKLIST DA MÍDIA ---------- */
// Itens (checklist_itens) por função e bloco; marcações (checklist_marcas) por culto (data + culto).
// Quem pode marcar é decidido no banco (RLS); aqui a tela só bloqueia as caixas e explica o porquê.
// As funções vêm da config (área Mídia) — nada de lista fixa. Se a config não tiver a área, usa o padrão abaixo.
const MID_PADRAO = ['Projeção', 'Transmissão', 'Câmera', 'Storymaker', 'Apoio 1', 'Apoio 2'];
const mkFuncoesCfg = () => { const a = (S.cfg && S.cfg.areas || []).find(x => x.id === 'midia'); const l = ((a && a.funcoes) || []).map(f => f.nome).filter(n => n && normNome(n) !== 'midia'); return l.length ? l : MID_PADRAO; };
// Checklists: um por função, mas os Apoios (Apoio 1, Apoio 2…) dividem o mesmo checklist "Apoio" (o que um marca aparece para o outro).
const mkChecklistNome = fn => /^apoio( \d+)?$/.test(normNome(fn)) ? 'Apoio' : fn;
// Ordem: a das funções na config; depois, funções que só existem em checklist_itens (itens ativos).
// Staff: um checklist só, "Gestão de culto", compartilhado por quem está em Gestão de culto e em Checagem (Check-in não tem).
const STAFF_CHECKLIST = ['Gestão de culto', 'Checagem'], GESTAO = 'Gestão de culto';
const mkStaffCfg = () => { const a = (S.cfg && S.cfg.areas || []).find(x => x.id === 'staff'); const l = ((a && a.funcoes) || []).map(f => f.nome).filter(n => STAFF_CHECKLIST.some(s => normNome(s) === normNome(n)));
  return l.length ? l : STAFF_CHECKLIST; };
const mkArea = i => i.area === 'staff' ? 'staff' : 'midia';
function mkChecklists(){ const l = [];
  mkFuncoesCfg().forEach(f => { const n = mkChecklistNome(f); let c = l.find(x => x.area === 'midia' && normNome(x.nome) === normNome(n)); if (!c) l.push(c = {nome:n, de:[], area:'midia'}); c.de.push(f); });
  l.push({nome:GESTAO, de:mkStaffCfg(), area:'staff'});
  (MK.itens || []).forEach(i => { if (i.ativo && i.funcao && !l.some(c => c.area === mkArea(i) && (normNome(c.nome) === normNome(i.funcao) || c.de.some(d => normNome(d) === normNome(i.funcao))))) l.push({nome:i.funcao, de:[i.funcao], area:mkArea(i)}); });
  return l; }
const mkChecklistDe = (fnEscala, area) => (mkChecklists().find(c => (!area || c.area === area) && c.de.some(d => normNome(d) === normNome(fnEscala))) || {}).nome;
const MK = { data:null, culto:null, chave:null, ok:false, itens:null, marcas:{}, esc:null, escStaff:null, editar:false, fnEd:'Projeção', areaEd:'midia', st:null, manual:false, liberadoAte:0 };
const horaSP = iso => new Date(iso).toLocaleTimeString('pt-BR', {hour:'2-digit', minute:'2-digit', timeZone:'America/Sao_Paulo'});
// Mesma regra do banco (midia_nome_bate): apelido igual, nome completo igual, ou nome e sobrenome dentro do nome completo.
const midiaNomeBate = (n, p) => { const e = normNome(n); if (!e || !p) return false; return (normNome(p.apelido) && e === normNome(p.apelido)) || e === normNome(p.nome) || nomeBate(n, p); };
const mkFuncoesDe = (esc, area) => { const fs = (esc && esc.funcoes) || [], cfgL = area === 'staff' ? mkStaffCfg() : mkFuncoesCfg();
  return [...cfgL, ...fs.map(f => f.nome).filter(n => n && !cfgL.some(c => normNome(c) === normNome(n)))].map(nome => ({nome, pessoas: (fs.find(f => normNome(f.nome) === normNome(nome))||{}).pessoas || []})); };
// Fonte da verdade: checklist_meu_status(data, culto) no banco → {admin, funcoes, hoje, checkin, pode_marcar}.
const mkMeusChecklists = () => (MK.st && Array.isArray(MK.st.funcoes) ? MK.st.funcoes : []);
// Funções da escala (ex.: "Apoio 1") só para mostrar; quem decide o que pode marcar é o banco.
const mkMinhas = () => { const p = S.pessoas[S.uid]; if (!p) return []; const meus = mkMeusChecklists();
  return [['midia', MK.esc], ['staff', MK.escStaff]].flatMap(([ar, e]) => mkFuncoesDe(e, ar).filter(f => f.pessoas.some(n => midiaNomeBate(n, p)) && meus.some(c => normNome(c) === normNome(mkChecklistDe(f.nome, ar) || f.nome))).map(f => f.nome)); };
const mkPodeMarcar = ck => !!MK.st && (MK.st.admin || (MK.st.pode_marcar && mkMeusChecklists().some(c => normNome(c) === normNome(ck))));
async function mkCarregarStatus(){
  const d = MK.data, c = MK.culto; if (!d || !c || !S.uid) return;
  const r = await sb.rpc('checklist_meu_status', {p_data:d, p_culto:c}); if (d !== MK.data || c !== MK.culto) return;
  if (r.error || !r.data) { console.warn(r.error); return; }
  const antes = MK.st; MK.st = r.data;
  // Acabou de liberar (ou abriu já liberado): mostra "✅ Checklist liberado" por 3 s.
  if (MK.st.pode_marcar && !MK.st.admin && mkMeusChecklists().length && !(antes && antes.pode_marcar)) { MK.liberadoAte = Date.now() + 3000; setTimeout(() => { if (S.tab === 'midia') render(); }, 3100); }
}
// Enquanto falta o check-in (e a pessoa tem função hoje), pergunta ao banco a cada 10 s; libera sozinho.
setInterval(async () => { const st = MK.st;
  if (S.tab !== 'midia' || !MK.ok || !st || st.admin || st.pode_marcar || !st.hoje || !mkMeusChecklists().length || document.visibilityState !== 'visible') return;
  await mkCarregarStatus(); if (MK.st && MK.st.pode_marcar) render(); }, 10000);
// 2) Culto certo: sem escolha manual, o checklist acompanha o próximo culto (manhã → noite depois do horário).
function mkAuto(){ if (MK.manual || MK.editar) return false; const p = mkPadrao(); if (p.data === MK.data && p.culto === MK.culto) return false; MK.data = p.data; MK.culto = p.culto; return true; }
setInterval(() => { if (S.tab === 'midia' && document.visibilityState === 'visible' && mkAuto()) render(); }, 60000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.tab === 'midia' && mkAuto()) render(); });
function mkPadrao(){
  const h = hoje(), agora = (() => { const t = new Date().toLocaleTimeString('en-GB', {timeZone:'America/Sao_Paulo', hour:'2-digit', minute:'2-digit'}).split(':'); return Number(t[0]) * 60 + Number(t[1]); })();
  const deHoje = listaCultos(h, h, S.prox || []).filter(c => cultoInfo(c.culto, c.data).noite || agora < 14 * 60);
  return deHoje[0] || listaCultos(somaDias(h, 1), somaDias(h, 14), S.prox || [])[0] || proximoCulto();
}
async function mkCarregarItens(){ const r = await sb.from('checklist_itens').select('*').order('ordem'); if (r.error) { console.warn(r.error); MK.itens = MK.itens || []; return; } MK.itens = r.data || []; }
async function mkCarregarMarcas(){ const d = MK.data, c = MK.culto; const r = await sb.from('checklist_marcas').select('*').eq('data', d).eq('culto', c);
  if (r.error) { console.warn(r.error); return; } if (d !== MK.data || c !== MK.culto) return; const m = {}; (r.data||[]).forEach(x => m[x.item] = x); MK.marcas = m; }
async function mkCarregarEscala(){ const d = MK.data, c = MK.culto; const r = linhas(await sb.from('escalas').select('id,d').eq('data', d).eq('culto', c).in('area', ['midia', 'staff']));
  if (d === MK.data && c === MK.culto) { MK.esc = r.find(x => x.area === 'midia') || null; MK.escStaff = r.find(x => x.area === 'staff') || null; } }
function mkAbrir(){
  if (!MK.data) { const p = mkPadrao(); MK.data = p.data; MK.culto = p.culto; }
  const chave = MK.data+'_'+MK.culto; if (MK.chave === chave) return; MK.chave = chave; MK.ok = false; MK.marcas = {}; MK.esc = null; MK.escStaff = null; MK.st = null;
  Promise.all([MK.itens ? null : mkCarregarItens(), mkCarregarMarcas(), mkCarregarEscala(), mkCarregarStatus()]).catch(e => console.warn(e)).finally(() => { MK.ok = true; if (S.tab === 'midia') render(); });
}
// Itens a mostrar num culto: os ativos + os já removidos que tenham marcação nele (histórico).
// "Oração inicial" sempre primeiro e "Oração final" sempre por último; o resto segue a ordem cadastrada.
// O bloco "Após a oração final" (ex.: mochila do Apoio) vem depois dela.
const mkFixa = i => { const t = normNome(i.texto), b = normNome(i.bloco); return t === 'oracao inicial' ? -1 : t === 'oracao final' ? 1 : /^(apos|depois) .*oracao final/.test(b) ? 2 : 0; };
const mkOrdena = (a, b) => mkFixa(a) - mkFixa(b) || a.ordem - b.ordem;
const mkItensDe = (fn, area) => (MK.itens||[]).filter(i => normNome(i.funcao) === normNome(fn) && (!area || mkArea(i) === area) && (i.ativo || MK.marcas[i.id])).sort(mkOrdena);
const mkBlocos = itens => { const bs = []; itens.forEach(i => { let b = bs.find(x => x.nome === i.bloco); if (!b) bs.push(b = {nome:i.bloco, itens:[]}); b.itens.push(i); }); return bs; };
const btnTemporizador = () => S.podeTemp ? '<a class="btn temp-btn" href="temporizador/controle/">⏱️ Temporizador</a>' : '';
function viewMidia(){
  if (S.podeTemp && !isAdm() && S.veCk === false && !temMidia() && !escaladoMidiaProx()) return btnTemporizador() + '<div class="empty" style="margin-top:12px">O temporizador de palco abre pelo botão acima. Controle pelo celular e projete pela tela do altar.</div>';
  if (!veChecklist()) return '<div class="empty">Esta aba aparece para quem está escalado(a) na Mídia ou na Staff (Gestão de culto e Checagem) e para os administradores.</div>';
  if (MK.editar && isAdm()) return viewMidiaEditar();
  mkAuto(); mkAbrir();
  let h = btnTemporizador() + '<div class="bar"><h2 style="font-size:22px">Checklist</h2><span style="flex:1"></span>'+(isAdm() ? '<button class="btn ghost small" data-mk-pdf>PDF</button><button class="btn ghost small" data-mk-xls>Excel</button><button class="btn ghost small" data-mk-editar>✏️ Editar itens</button>' : '')+'</div>'
    + '<div class="card"><label class="f" for="mkD" style="margin-top:0">Culto</label><input class="inp" type="date" id="mkD" value="'+esc(MK.data)+'">'
    + '<div class="chips" style="margin-top:10px">'+cultos().filter(c => cultosDoDia(MK.data).includes(c.id) || c.id === MK.culto).map(c => cultoInfo(c.id, MK.data)).map(c => '<button class="chip" aria-pressed="'+(c.id===MK.culto)+'" data-mk-culto="'+esc(c.id)+'">'+esc(c.nome)+(c.hora?' · '+esc(c.hora):'')+'</button>').join('')+'</div>'
    + '<div class="meta" style="margin-top:8px">'+esc(fmtDia(MK.data))+(MK.data === hoje() ? ' · <b>hoje</b>' : '')+'</div></div>';
  if (!MK.ok) return h + '<div class="empty">Carregando…</div>';
  if (!MK.st) return h + '<div class="empty">Carregando…</div>';
  const minhas = mkMinhas(), meus = mkMeusChecklists(), st = MK.st;
  if (meus.length) { h += '<div class="mk-eu">Sua função neste culto: <b>'+(minhas.length ? minhas : meus).map(esc).join(' e ')+'</b></div>';
    if (!st.hoje) h += '<div class="notice mk-aviso">Você poderá marcar no dia do culto.</div>';
    else if (!st.pode_marcar && !st.admin) h += '<div class="notice mk-sem-checkin">🔒 '+(cultoInfo(MK.culto, MK.data).especial
        ? 'Falta o seu check-in na entrada (lista de presença) do <b>'+esc(cultoInfo(MK.culto, MK.data).nome)+'</b> — libera sozinho assim que marcarem.'
        : 'Falta o seu check-in. Procure a equipe de Check-in — libera sozinho assim que marcarem.')+'</div>';
    else if (!st.admin && MK.liberadoAte > Date.now()) h += '<div class="notice mk-liberado">✅ Checklist liberado</div>';
  }
  else if (st.admin) h += '<div class="notice">Administrador: você vê todos os checklists e pode marcar ou desmarcar qualquer item.</div>';
  else return h + '<div class="notice">Você não está escalado(a) neste culto.<div class="end" style="margin-top:8px"><button class="btn small" data-mk-hoje>Ir para o culto de hoje</button></div></div>';
  if (!MK.esc && isAdm()) h += '<div class="notice">A escala da Mídia deste culto ainda não foi montada.</div>';
  // Admin vê todas as funções; os demais, só a(s) função(ões) em que estão escalados neste culto. Sempre na ordem fixa.
  // Duas seções: 🎬 Mídia e 🧭 Staff (Gestão de culto e Checagem).
  const visiveis = mkChecklists().filter(c => st.admin || isAdm() || meus.some(m => normNome(m) === normNome(c.nome)));
  const foco = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.mkObs : null; // escrevendo uma observação: volta o foco depois
  if (foco) queueMicrotask(() => { const t = document.querySelector('[data-mk-obs="'+foco+'"]'); if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); } });
  [['midia', '🎬 Mídia'], ['staff', '🧭 Gestão de culto']].forEach(([ar, titulo]) => { const l = visiveis.filter(c => c.area === ar); if (!l.length) return;
  h += '<h2 class="section-title mk-sec">'+titulo+'</h2>';
  l.forEach(c => { const fn = c.nome;
    // Itens de texto (observação) são opcionais: não contam no progresso.
    const itens = mkItensDe(fn, ar), conta = itens.filter(i => i.tipo !== 'texto'), feitos = conta.filter(i => MK.marcas[i.id]).length;
    const fq = mkFuncoesDe(ar === 'staff' ? MK.escStaff : MK.esc, ar).filter(f => c.de.some(d => normNome(d) === normNome(f.nome)) && f.pessoas.length);
    const quem = ar === 'staff' ? fq.map(f => f.nome+': '+f.pessoas.join(', ')) : fq.flatMap(f => f.pessoas);
    const pode = mkPodeMarcar(fn), minha = meus.includes(fn);
    h += '<section class="card mk-fn'+(minha ? ' minha' : '')+'"><h3>'+esc(fn)+(minha ? ' <span class="tag">você</span>' : '')+'</h3><div class="meta">'+(quem.length ? esc(quem.join(', ')) : 'Ninguém escalado')+'</div>';
    if (!itens.length) { h += '<p class="empty" style="margin:10px 0 0;padding:12px">Checklist ainda não cadastrado.</p></section>'; return; }
    if (conta.length) h += '<div class="mk-prog"><div class="mk-barra"><i style="width:'+Math.round(100*feitos/conta.length)+'%"></i></div><b>'+esc(fn)+' '+feitos+'/'+conta.length+'</b></div>';
    mkBlocos(itens).forEach(b => {
      h += '<h4 class="mk-bloco">'+esc(b.nome)+'</h4>';
      b.itens.forEach(i => { const m = MK.marcas[i.id]; const trava = !pode || (m && !isAdm()); // marcado fica fixo: só administrador desmarca
        if (i.tipo === 'percentual') { h += mkLinhaPct(i, m, pode, itens); return; }
        if (i.tipo === 'texto') { h += mkLinhaObs(i, m, pode); return; }
        h += '<label class="mk-item'+(i.destaque ? ' dest' : '')+(m ? ' feito' : '')+(trava ? ' trava' : '')+'"><input type="checkbox" data-mk="'+esc(i.id)+'"'+(m ? ' checked' : '')+(trava ? ' disabled' : '')+'><span class="mk-caixa" aria-hidden="true"></span>'
          + '<span class="mk-txt">'+esc(i.texto)+(m ? '<small>'+mkQuem(m)+'</small>' : '')+'</span></label>'+mkBtnConf(i, m); });
    });
    h += '</section>';
  }); });
  return h;
}
// Item de porcentagem (ex.: bateria): escolhe ou digita 0–100% e salva; depois mostra 🔋 85%, travado (admin desfaz).
// "Ao devolver" abaixo de "ao retirar" (mesmo bloco) mostra quanto gastou.
// Quem marcou e, se for o caso, quem confirmou depois (ex.: admin marcou antes, o escalado confere).
const mkQuem = m => '✔ '+esc(m.por_nome || 'Alguém')+' · '+esc(horaSP(m.em))+(m.confirmado_nome ? ' · ✔ '+esc(m.confirmado_nome)+(m.confirmado_em ? ' · '+esc(horaSP(m.confirmado_em)) : '') : '');
// O escalado pode confirmar um item que outra pessoa (ex.: o admin) já marcou: o nome dele aparece junto.
const mkPodeConfirmar = (i, m) => !!m && !isAdm() && m.por !== S.uid && !m.confirmado_por && mkPodeMarcar(i.funcao);
const mkBtnConf = (i, m) => mkPodeConfirmar(i, m) ? '<button type="button" class="btn small mk-conf" data-mk-conf="'+esc(i.id)+'">Eu também conferi</button>' : '';
async function mkConfirmar(id){
  try { const r = await sb.rpc('checklist_confirmar', {p_data:MK.data, p_culto:MK.culto, p_item:id}); if (r.error) throw r.error; toast('Confirmado com o seu nome.'); }
  catch(e){ console.warn(e); toast(e.message && /escalado|marcado/.test(e.message) ? e.message : 'Não foi possível confirmar agora.'); }
  await mkCarregarMarcas(); render();
}
document.addEventListener('click', e => { const b = e.target.closest('[data-mk-conf]'); if (b && S.tab === 'midia') { b.disabled = true; mkConfirmar(b.dataset.mkConf); } });
// Item de texto (observação do culto): caixa de texto + "Salvar observação"; depois mostra o texto, quem escreveu e a hora. Só admin apaga.
MK.rasc = {};
function mkLinhaObs(i, m, pode){
  const top = '<div class="mk-obs'+(m ? ' feito' : '')+'"><div class="mk-pct-t">'+esc(i.texto)+' <span class="tag">opcional</span></div>';
  if (m) return top + '<p class="mk-obs-txt">'+esc(m.obs || '')+'</p><small class="meta">📝 '+esc(m.por_nome || 'Alguém')+' · '+esc(horaSP(m.em))+'</small>'
    + (isAdm() ? '<div class="end"><button type="button" class="btn ghost small" data-mk-desfaz="'+esc(i.id)+'">Apagar</button></div>' : '') + '</div>';
  if (!pode) return top + '<div class="mk-pct-v vazio">Nenhuma observação.</div></div>';
  const v = MK.rasc[i.id] || '';
  return top + '<textarea class="inp" maxlength="1000" rows="3" placeholder="Escreva aqui se precisar relatar algo do culto…" data-mk-obs="'+esc(i.id)+'">'+esc(v)+'</textarea>'
    + '<div class="mk-obs-pe"><small class="meta" data-mk-obs-n="'+esc(i.id)+'">'+v.length+'/1000</small><button type="button" class="btn" data-mk-obs-salvar="'+esc(i.id)+'">Salvar observação</button></div></div>';
}
document.addEventListener('input', e => { const t = e.target; if (!t.dataset || !t.dataset.mkObs) return; MK.rasc[t.dataset.mkObs] = t.value;
  const n = document.querySelector('[data-mk-obs-n="'+t.dataset.mkObs+'"]'); if (n) n.textContent = t.value.length+'/1000'; });
function mkLinhaPct(i, m, pode, itens){
  const top = '<div class="mk-pct'+(i.destaque ? ' dest' : '')+(m ? ' feito' : '')+'"><div class="mk-pct-t">'+esc(i.texto)+'</div>';
  if (m) { let gasto = '';
    if (/devolv/i.test(i.texto)) { const ret = itens.find(x => x.tipo === 'percentual' && x.bloco === i.bloco && /retir/i.test(x.texto)), mr = ret && MK.marcas[ret.id];
      if (mr && mr.valor != null && m.valor < mr.valor) gasto = ' · gastou '+(mr.valor - m.valor)+'%'; }
    return top + '<div class="mk-pct-v">🔋 '+esc(m.valor)+'%<small>'+mkQuem(m)+esc(gasto)+'</small>'+mkBtnConf(i, m)
      + (isAdm() ? '<button type="button" class="btn ghost small" data-mk-desfaz="'+esc(i.id)+'">Desfazer</button>' : '') + '</div></div>'; }
  if (!pode) return top + '<div class="mk-pct-v vazio">—</div></div>';
  return top + '<div class="mk-pct-rap">'+[100,80,60,40,20].map(v => '<button type="button" class="chip" data-mk-pct-rap="'+esc(i.id)+'|'+v+'">'+v+'%</button>').join('')+'</div>'
    + '<div class="mk-pct-in"><input class="inp" type="number" min="0" max="100" inputmode="numeric" placeholder="0–100" data-mk-pct="'+esc(i.id)+'"><span>%</span><button type="button" class="btn" data-mk-pct-salvar="'+esc(i.id)+'">Salvar</button></div></div>';
}
const mkMotivo = e => { const t = String((e && (e.code || '') + ' ' + (e.message || '')) || '');
  if (/desmarcar/.test(t)) return e.message;
  if (/row-level security|42501|permission/i.test(t)) return 'Não foi salvo: o banco só libera para quem está escalado(a) nesta função hoje e já fez o check-in.';
  if (/duplicate|23505/i.test(t)) return 'Esse item já tinha sido marcado por outra pessoa.';
  if (/observa/i.test(t)) return 'Escreva a observação antes de salvar.';
  if (/porcentagem|valor/i.test(t)) return 'Informe a porcentagem (0 a 100).';
  if (/fetch|network|Failed/i.test(t)) return 'Sem internet: o item não foi salvo. Tente de novo.';
  return 'Não foi salvo: ' + (e && e.message ? e.message : 'tente de novo.'); };
async function mkMarcar(id, marcar, valor, obs){
  const i = (MK.itens||[]).find(x => x.id === id); if (!i) return;
  if (!mkPodeMarcar(i.funcao)) { const st = MK.st || {}; toast(!st.hoje ? 'Só dá para marcar no dia do culto.' : !mkMeusChecklists().length ? 'Você não está escalado(a) nesta função neste culto.' : 'Falta o seu check-in: procure a equipe de Check-in.'); render(); return; }
  const ant = MK.marcas[id];
  if (!marcar && (!isAdm() || !await confirmar(i.tipo === 'texto' ? 'Apagar esta observação?' : 'Desmarcar este item?\n"'+i.texto+'"'))) { if (!isAdm()) toast('Só um administrador pode desmarcar.'); render(); return; }
  if (marcar) MK.marcas = {...MK.marcas, [id]: {item:id, valor:valor ?? null, obs:obs ?? null, por:S.uid, por_nome:nome(S.uid), em:new Date().toISOString()}};
  else { const m = {...MK.marcas}; delete m[id]; MK.marcas = m; }
  render();
  try {
    const r = marcar ? await sb.from('checklist_marcas').insert({data:MK.data, culto:MK.culto, item:id, ...(valor != null ? {valor} : {}), ...(obs != null ? {obs} : {})})
      : await sb.from('checklist_marcas').delete().eq('data', MK.data).eq('culto', MK.culto).eq('item', id).select('item');
    if (r.error) throw r.error;
    if (!marcar && !(r.data||[]).length) throw new Error('Só um administrador pode desmarcar.');
    if (obs != null) delete MK.rasc[id];
  } catch(e){ console.warn(e); toast(mkMotivo(e)); const m = {...MK.marcas}; if (ant) m[id] = ant; else delete m[id]; MK.marcas = m; render(); await mkCarregarStatus(); }
  await mkCarregarMarcas(); render();
}
document.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || S.tab !== 'midia') return;
  if (b.dataset.mkPctRap) { const [id, v] = b.dataset.mkPctRap.split('|'); const inp = document.querySelector('[data-mk-pct="'+id+'"]'); if (inp) { inp.value = v; inp.focus(); } }
  if (b.dataset.mkPctSalvar) { const id = b.dataset.mkPctSalvar, inp = document.querySelector('[data-mk-pct="'+id+'"]'), v = inp && inp.value !== '' ? Number(inp.value) : NaN;
    if (!Number.isInteger(v) || v < 0 || v > 100) { toast('Escolha ou digite uma porcentagem de 0 a 100.'); return; } mkMarcar(id, true, v); }
  if (b.dataset.mkDesfaz) mkMarcar(b.dataset.mkDesfaz, false);
  if (b.dataset.mkObsSalvar) { const id = b.dataset.mkObsSalvar, t = document.querySelector('[data-mk-obs="'+id+'"]'), v = t ? t.value.trim().slice(0, 1000) : '';
    if (!v) { toast('Escreva a observação antes de salvar.'); if (t) t.focus(); return; } b.disabled = true; if (t) t.blur(); mkMarcar(id, true, null, v); }
});
document.addEventListener('change', e => { const t = e.target;
  if (t.dataset && t.dataset.mk) { mkMarcar(t.dataset.mk, t.checked); return; }
  if (t.id === 'mkD' && t.value) { MK.data = t.value; MK.manual = true; render(); } });
document.addEventListener('click', e => { const c = e.target.closest('[data-mk-culto]'); if (c) { MK.culto = c.dataset.mkCulto; MK.manual = true; render(); }
  if (e.target.closest('[data-mk-hoje]')) { MK.manual = false; mkAuto(); render(); window.scrollTo(0,0); }
  if (e.target.closest('[data-mk-editar]')) { MK.editar = true; render(); window.scrollTo(0,0); }
  if (e.target.closest('[data-mk-voltar]')) { MK.editar = false; render(); } });

// Exportar o checklist do culto (admin): função, bloco, item, resultado (✔ ou a porcentagem), quem marcou e a hora.
function mkLinhasExport(){
  const rows = [];
  mkChecklists().forEach(c => { const its = mkItensDe(c.nome, c.area); its.forEach(i => { const m = MK.marcas[i.id]; let r = m ? (i.tipo === 'percentual' ? m.valor+'%' : i.tipo === 'texto' ? (m.obs || '') : 'OK') : '';
    if (m && i.tipo === 'percentual' && /devolv/i.test(i.texto)) { const ret = its.find(x => x.tipo === 'percentual' && x.bloco === i.bloco && /retir/i.test(x.texto)), mr = ret && MK.marcas[ret.id]; if (mr && m.valor < mr.valor) r += ' (gastou '+(mr.valor - m.valor)+'%)'; }
    rows.push([(c.area === 'staff' ? 'Staff · ' : 'Mídia · ') + c.nome, i.bloco, i.texto, r, m ? (m.por_nome || '') + (m.confirmado_nome ? ' + '+m.confirmado_nome+' ('+horaSP(m.confirmado_em)+')' : '') : '', m ? horaSP(m.em) : '']); }); });
  return rows;
}
window.mkLinhasExport = mkLinhasExport; // usado pelos testes
async function mkExportar(tipo, btn){
  if (!isAdm()) return; const rows = mkLinhasExport(), ci = cultoInfo(MK.culto, MK.data), titulo = 'Checklist · '+tituloDia(MK.data)+' · '+ci.titulo;
  const HEAD = ['Função','Bloco','Item','Resultado','Marcado por','Hora'], arq = 'checklist-'+MK.data+'-'+MK.culto, txt = btn.textContent; btn.textContent = '…'; btn.disabled = true;
  try {
    if (tipo === 'pdf') { await carregar(JSPDF); await carregar(AUTOTABLE);
      const doc = new window.jspdf.jsPDF({orientation:'landscape', unit:'mm', format:'a4'}); doc.setFont('helvetica','bold'); doc.setFontSize(14); doc.text(titulo, 12, 14);
      doc.autoTable({ startY:20, theme:'grid', head:[HEAD], body:rows, showHead:'everyPage', styles:{fontSize:9.5, cellPadding:2}, headStyles:{fillColor:[25,25,25]}, columnStyles:{3:{fontStyle:'bold', cellWidth:70}} });
      await baixar(arq+'.pdf', doc.output('arraybuffer'));
    } else { await carregar(EXCELJS); const wb = new window.ExcelJS.Workbook(), ws = wb.addWorksheet('Checklist', {pageSetup:{orientation:'landscape', fitToPage:true, fitToWidth:1, fitToHeight:0}});
      ws.columns = [{width:24},{width:30},{width:46},{width:50},{width:18},{width:10}]; ws.addRow([titulo]).font = {bold:true, size:13}; ws.addRow([]);
      const h = ws.addRow(HEAD); h.font = {bold:true, color:{argb:'FFFFFFFF'}}; h.eachCell(c => c.fill = {type:'pattern', pattern:'solid', fgColor:{argb:'FF191919'}}); rows.forEach(r => { const l = ws.addRow(r); l.getCell(4).alignment = {wrapText:true, vertical:'top'}; });
      await baixar(arq+'.xlsx', await wb.xlsx.writeBuffer()); }
  } catch(e){ console.warn(e); toast('Não foi possível gerar o arquivo agora.'); } finally { btn.textContent = txt; btn.disabled = false; }
}
document.addEventListener('click', e => { const b = e.target.closest('[data-mk-pdf],[data-mk-xls]'); if (b) mkExportar('mkPdf' in b.dataset ? 'pdf' : 'xlsx', b); });
// Administrador: adicionar, editar, reordenar e remover itens.
function viewMidiaEditar(){
  if (!MK.itens) { mkCarregarItens().then(render); return '<div class="empty">Carregando…</div>'; }
  const fn = MK.fnEd, ar = MK.areaEd || 'midia', itens = (MK.itens||[]).filter(i => i.funcao === fn && mkArea(i) === ar && i.ativo).sort(mkOrdena), blocos = mkBlocos(itens);
  let h = '<button class="btn ghost small" data-mk-voltar>‹ Voltar ao checklist</button><h2 style="font-size:22px;margin-top:12px">Editar itens do checklist</h2>'
    + [['midia', '🎬 Mídia'], ['staff', '🧭 Staff']].map(([a2, t]) => '<div class="meta" style="margin:10px 0 4px">'+t+'</div><div class="chips" style="flex-wrap:wrap">'
      + mkChecklists().filter(c => c.area === a2).map(c => '<button class="chip" aria-pressed="'+(c.nome === fn && a2 === ar)+'" data-mk-fn="'+esc(a2+'|'+c.nome)+'">'+esc(c.nome)+'</button>').join('')+'</div>').join('');
  if (!itens.length) h += '<div class="empty">'+esc(fn)+': nenhum item ainda.</div>';
  blocos.forEach(b => { h += '<section class="card"><h3>'+esc(b.nome)+'</h3>' + b.itens.map(i => { const k = itens.indexOf(i);
    // Orações inicial/final ficam presas no começo e no fim: não sobem nem descem, e ninguém passa por elas.
    const sobe = k > 0 && !mkFixa(i) && !mkFixa(itens[k-1]), desce = k < itens.length-1 && !mkFixa(i) && !mkFixa(itens[k+1]);
    return '<div class="mk-ed'+(i.destaque ? ' dest' : '')+'"><span>'+(i.destaque ? '🙏 ' : '')+esc(i.texto)+(i.tipo === 'percentual' ? ' <span class="tag">%</span>' : i.tipo === 'texto' ? ' <span class="tag">📝 texto</span>' : '')+'</span><span class="mk-ed-b"><button class="icon-btn mk-dest-btn'+(i.destaque ? ' on' : '')+'" data-mk-dest="'+esc(i.id)+'" aria-pressed="'+(!!i.destaque)+'" aria-label="Destaque" title="Ligar/desligar destaque">⭐</button><button class="icon-btn" data-mk-sobe="'+esc(i.id)+'"'+(sobe?'':' disabled')+' aria-label="Subir">↑</button><button class="icon-btn" data-mk-desce="'+esc(i.id)+'"'+(desce?'':' disabled')+' aria-label="Descer">↓</button><button class="icon-btn" data-mk-edita="'+esc(i.id)+'" aria-label="Editar">✏️</button><button class="icon-btn" data-mk-remove="'+esc(i.id)+'" aria-label="Remover">🗑</button></span></div>'; }).join('') + '</section>'; });
  h += '<section class="card"><h3>Adicionar item em '+esc(fn)+'</h3><form id="mkNovo"><label class="f" for="mkB">Bloco</label><input class="inp" id="mkB" name="bloco" required list="mkBlocos" placeholder="Ex.: Bloco 1 – Backgrounds">'
    + '<datalist id="mkBlocos">'+blocos.map(b => '<option value="'+esc(b.nome)+'">').join('')+'</datalist>'
    + '<label class="f" for="mkT">Item</label><input class="inp" id="mkT" name="texto" required maxlength="300">'
    + '<label class="f" for="mkTp">Tipo</label><select class="inp" id="mkTp" name="tipo"><option value="check"'+('' !== 'percentual' ? ' selected' : '')+'>Caixinha (marcar)</option><option value="percentual">Porcentagem (0–100%)</option><option value="texto">Texto (observação)</option></select>'
    + '<div class="end"><button class="btn" type="submit">Adicionar</button></div><p class="hint">Escolha um bloco que já existe (aparece na lista) ou escreva o nome de um bloco novo. O item entra no fim do bloco.</p></form></section>';
  return h;
}
const mkTipo = t => ['percentual', 'texto'].includes(t) ? t : 'check';
async function mkSalvarItem(id, dados, resumo){
  const r = id ? await sb.from('checklist_itens').update(dados).eq('id', id) : await sb.from('checklist_itens').insert(dados);
  if (r.error) { falhaEscrita(r.error); return false; }
  await logar(id ? 'editou' : 'criou', 'checklist', resumo, null, null); await mkCarregarItens(); render(); return true;
}
document.addEventListener('click', async e => { if (!isAdm()) return; const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.mkFn) { const [a2, f2] = b.dataset.mkFn.includes('|') ? b.dataset.mkFn.split('|') : ['midia', b.dataset.mkFn]; MK.fnEd = f2; MK.areaEd = a2; render(); return; }
  const lista = () => (MK.itens||[]).filter(i => i.funcao === MK.fnEd && mkArea(i) === (MK.areaEd || 'midia') && i.ativo).sort(mkOrdena);
  const mover = async (id, dir) => { const l = lista(), k = l.findIndex(i => i.id === id), o = l[k + dir]; if (!o) return; const a = l[k]; if (mkFixa(a) || mkFixa(o)) return;
    // Troca de lugar com o vizinho; se mudar de bloco, o item passa para o bloco do vizinho.
    const r1 = await sb.from('checklist_itens').update({ordem:o.ordem, bloco:o.bloco}).eq('id', a.id), r2 = await sb.from('checklist_itens').update({ordem:a.ordem}).eq('id', o.id);
    if (r1.error || r2.error) { falhaEscrita(r1.error || r2.error); return; } await mkCarregarItens(); render(); };
  if (b.dataset.mkDest) { const i = lista().find(x => x.id === b.dataset.mkDest); if (i) await mkSalvarItem(i.id, {destaque:!i.destaque}, 'Checklist da Mídia · '+i.funcao+': '+(i.destaque ? 'tirou o destaque de' : 'destacou')+' "'+i.texto+'"'); }
  if (b.dataset.mkSobe) await mover(b.dataset.mkSobe, -1);
  if (b.dataset.mkDesce) await mover(b.dataset.mkDesce, 1);
  if (b.dataset.mkRemove) { const i = lista().find(x => x.id === b.dataset.mkRemove); if (i && await confirmar('Remover o item "'+i.texto+'" de '+i.funcao+'?\nAs marcações dos cultos anteriores continuam no histórico.')) await mkSalvarItem(i.id, {ativo:false}, 'Checklist da Mídia · '+i.funcao+': removeu "'+i.texto+'"'); }
  if (b.dataset.mkEdita) { const i = lista().find(x => x.id === b.dataset.mkEdita); if (!i) return;
    abrir('<form><h2>Editar item</h2><label class="f" for="mkEB">Bloco</label><input class="inp" id="mkEB" name="bloco" required value="'+esc(i.bloco)+'"><label class="f" for="mkET">Item</label><input class="inp" id="mkET" name="texto" required maxlength="300" value="'+esc(i.texto)+'">'
      + '<label class="f" for="mkETp">Tipo</label><select class="inp" id="mkETp" name="tipo"><option value="check"'+(i.tipo !== 'percentual' ? ' selected' : '')+'>Caixinha (marcar)</option><option value="percentual"'+(i.tipo === 'percentual' ? ' selected' : '')+'>Porcentagem (0–100%)</option><option value="texto"'+(i.tipo === 'texto' ? ' selected' : '')+'>Texto (observação)</option></select>'
      + '<div class="end"><button type="button" class="btn ghost" data-cancel>Cancelar</button><button type="submit" class="btn">Salvar</button></div></form>',
      async fd => mkSalvarItem(i.id, {bloco:String(fd.get('bloco')).trim(), texto:String(fd.get('texto')).trim(), tipo: mkTipo(fd.get('tipo'))}, 'Checklist · '+i.funcao+': editou "'+i.texto+'"')); }
});
document.addEventListener('submit', async e => { if (e.target.id !== 'mkNovo' || !isAdm()) return; e.preventDefault();
  const fd = new FormData(e.target), bloco = String(fd.get('bloco')).trim(), texto = String(fd.get('texto')).trim(); if (!bloco || !texto) return;
  const l = (MK.itens||[]).filter(i => i.funcao === MK.fnEd && mkArea(i) === (MK.areaEd || 'midia') && i.ativo).sort(mkOrdena), doBloco = l.filter(i => i.bloco === bloco);
  let ordem; if (doBloco.length) { const ult = doBloco[doBloco.length-1], prox = l[l.indexOf(ult)+1]; ordem = prox ? (Number(ult.ordem) + Number(prox.ordem)) / 2 : Number(ult.ordem) + 10; }
  else { const fim = l.find(i => mkFixa(i) === 1), meio = l.filter(i => !mkFixa(i)), base = meio.length ? Number(meio[meio.length-1].ordem) : (l.find(i => mkFixa(i) === -1) || {ordem:0}).ordem; ordem = fim && Number(base) + 10 >= Number(fim.ordem) ? (Number(base) + Number(fim.ordem)) / 2 : Number(base) + 10; }
  if (await mkSalvarItem(null, {funcao:MK.fnEd, area:MK.areaEd || 'midia', bloco, texto, ordem, tipo: mkTipo(fd.get('tipo'))}, 'Checklist '+((MK.areaEd || 'midia') === 'staff' ? 'da Staff' : 'da Mídia')+' · '+MK.fnEd+': adicionou "'+texto+'"')) toast('Item adicionado.');
});

/* Ajustes (admin): itens do check-in, estoque e itens padrão por área/função. */
const ckRegraTxt = r => (r.area === '*' ? 'Todas' : ((areaInfo(r.area)||{}).nome || r.area))+' | '+(r.funcao === '*' ? 'Todas' : r.funcao)+' | '+(r.itens||[]).join(', ');
function cardCkItens(){
  if (!isAdm()) return '';
  if (!S.ckItens) { ckCarregarItens().then(() => { if (S.tab === 'ajustes') render(); }); return '<h2 class="section-title">Itens do check-in</h2><div class="empty">Carregando…</div>'; }
  return '<h2 class="section-title">Itens do check-in</h2><form class="card" id="ckItensForm"><p class="hint" style="margin-top:0">Itens que as pessoas retiram e devolvem no check-in. <b>Estoque</b> é a quantidade total (vazio = sem limite): o check-in mostra quantos estão em uso.</p>'
    + '<div class="tbl-wrap"><table class="lead"><thead><tr><th>Item</th><th>Estoque</th><th>Na lista</th></tr></thead><tbody>'
    + S.ckItens.map(i => '<tr><td>'+esc(i.nome)+'</td><td><input class="inp" style="width:90px" type="number" min="0" inputmode="numeric" data-cki-est="'+esc(i.nome)+'" value="'+(i.estoque == null ? '' : i.estoque)+'" placeholder="sem limite"></td><td><input type="checkbox" data-cki-ativo="'+esc(i.nome)+'"'+(i.ativo !== false ? ' checked' : '')+'></td></tr>').join('')
    + '</tbody></table></div>'
    + '<label class="f" for="ckiNovo">Novo item (opcional)</label><div class="row"><div><input class="inp" id="ckiNovo" name="novo" maxlength="60" placeholder="Ex.: Chave da sala"></div><div><input class="inp" name="novoEst" type="number" min="0" placeholder="Estoque (vazio = sem limite)"></div></div>'
    + '<label class="f" for="ckiPadrao">Itens padrão (já vêm marcados no check-in)</label><textarea class="inp" id="ckiPadrao" name="padrao" style="min-height:90px">'+esc(ckRegras().map(ckRegraTxt).join('\n'))+'</textarea>'
    + '<p class="hint">Uma regra por linha: <b>Área | Função | itens separados por vírgula</b>. Use <b>Todas</b> para valer em todas. A regra mais específica vence: área + função, depois área + Todas, depois Todas. Ex.: <code>Direção do culto | Estacionamento | Crachá, Colete</code> ou <code>Super Kids | Todas | Crachá, Avental, Pulseiras, Canetas</code></p>'
    + '<div class="end"><button type="submit" class="btn">Salvar itens do check-in</button></div></form>';
}
document.addEventListener('submit', async e => { if (e.target.id !== 'ckItensForm' || !isAdm()) return; e.preventDefault();
  const f = e.target, fd = new FormData(f), b = f.querySelector('[type=submit]'); b.disabled = true;
  try {
    for (const i of S.ckItens || []) { const v = f.querySelector('[data-cki-est="'+CSS.escape(i.nome)+'"]').value, est = v === '' ? null : Math.max(0, parseInt(v, 10) || 0), ativo = f.querySelector('[data-cki-ativo="'+CSS.escape(i.nome)+'"]').checked;
      if (est !== (i.estoque == null ? null : i.estoque) || ativo !== (i.ativo !== false)) { const r = await sb.from('checkin_itens').update({estoque:est, ativo}).eq('nome', i.nome); if (r.error) throw r.error; } }
    const novo = String(fd.get('novo')||'').trim();
    if (novo && !(S.ckItens||[]).some(i => normNome(i.nome) === normNome(novo))) { const ne = String(fd.get('novoEst')||''); const r = await sb.from('checkin_itens').insert({nome:novo, estoque: ne === '' ? null : Math.max(0, parseInt(ne, 10) || 0)}); if (r.error) throw r.error; }
    const areaId = t => { const n = normNome(t); if (!n || n === 'todas' || n === 'todos' || t.trim() === '*') return '*'; const a = areas().find(x => normNome(x.nome) === n || normNome(x.id) === n); return a ? a.id : t.trim(); };
    const regras = String(fd.get('padrao')||'').split('\n').map(l => l.split('|').map(x => x.trim())).filter(p => p.length >= 3 && p[2])
      .map(([a, fn, its]) => ({area:areaId(a), funcao: (!fn || ['todas','todos','*'].includes(normNome(fn)) || fn === '*') ? '*' : fn, itens: its.split(',').map(x => x.trim()).filter(Boolean)}));
    if (JSON.stringify(regras) !== JSON.stringify(ckRegras())) await salvar(ref('config','geral'), {...S.cfg, checkinPadrao:regras}, {acao:'editou', tipo:'config', resumo:'Itens padrão do check-in', antes:S.cfg});
    await logar('editou', 'config', 'Itens e estoque do check-in', null, null);
    await Promise.all([ckCarregarItens(), carregarConfig()]); toast('Itens do check-in salvos'); render();
  } catch(err){ falhaEscrita(err); } finally { b.disabled = false; }
});
/* Retirada e devolução de itens: cada marcação guarda itens = [{nome, ret, dev}] (quantidades). */
const CK_PADRAO_INICIAL = [{area:'*', funcao:'*', itens:['Crachá']}, {area:'direcao', funcao:'Estacionamento', itens:['Crachá','Colete']}];
const ckRegras = () => (S.cfg && Array.isArray(S.cfg.checkinPadrao)) ? S.cfg.checkinPadrao : CK_PADRAO_INICIAL;
// Itens que já vêm no check-in: vale a regra mais específica.
// Prioridade: área + função > área + "*" (todas as funções da área) > "*" + função > "*" + "*".
const ckPeso = r => (r.area !== '*' ? 2 : 0) + (r.funcao !== '*' ? 1 : 0);
function ckPadrao(areaId, fn){
  const bateArea = r => r.area === '*' || normNome(r.area) === normNome(areaId) || normNome(r.area) === normNome((areaInfo(areaId)||{}).nome);
  const rs = ckRegras().filter(r => bateArea(r) && (r.funcao === '*' || normNome(r.funcao) === normNome(fn)))
    .sort((a, b) => ckPeso(b) - ckPeso(a));
  return rs.length ? rs[0].itens || [] : [];
}
window.ckPadrao = (a, f) => ckPadrao(a, f); window.cultoInfo = (id, d) => cultoInfo(id, d); // usados pelos testes
const ckFalta = m => ((m && m.itens) || []).filter(i => (i.dev||0) < (i.ret||0)).map(i => ({nome:i.nome, qtd:(i.ret||0) - (i.dev||0)}));
const ckLista = l => l.map(i => i.nome+' ×'+i.qtd).join(', ');
const ckRetTxt = m => ckLista(((m && m.itens) || []).filter(i => i.ret > 0).map(i => ({nome:i.nome, qtd:i.ret})));
const ckDevTxt = m => ckLista(((m && m.itens) || []).filter(i => i.dev > 0).map(i => ({nome:i.nome, qtd:i.dev})));
const ckPlural = n => /\s/.test(n) || /s$/i.test(n) ? n : n+'s';
const ckAvulsos = () => Object.values(S.ckMarks||{}).filter(m => String(m.chave).startsWith('avulso_')).sort((a, b) => String(a.chave).localeCompare(String(b.chave)));
function ckMeta(k){ let meta = null; blocosCheckin(S.ckD, S.ckC).grupos.forEach(g => g.rows.forEach(r => { if (r.k === k) meta = {escalado:r.nome, area:g.area, areaId:g.id, funcao:r.fn}; }));
  const m = (S.ckMarks||{})[k]; return meta || {escalado:'', area:(m && m.area) || 'Pessoas avulsas', areaId:'', funcao:(m && m.funcao) || 'Avulso'}; }
// Linha de cada pessoa: check-in + um item por linha (Crachá …… ☐ Entregue ☐ Devolvido).
// Os itens padrão da função aparecem desde antes do check-in; ao marcar "Entregue" (ou o check-in) eles passam a ser gravados.
// Item gravado: {nome, qtd, ret, dev} — qtd = quantidade, ret = quantos foram entregues, dev = quantos voltaram.
const ckQtd = i => i.qtd || i.ret || 1;
function ckItensVistos(m, areaId, fn){
  const salvos = (m && m.itens) || [], padrao = areaId ? ckPadrao(areaId, fn) : [];
  return [...salvos.map(i => ({...i, qtd:ckQtd(i), salvo:true})),
    ...padrao.filter(n => !salvos.some(i => normNome(i.nome) === normNome(n))).map(nome => ({nome, qtd:1, ret:0, dev:0, salvo:false}))];
}
function ckLinha(k, nomeEsc, fn, m, areaId){
  m = m || {}; const nm = nomeEsc || m.nome || '', vistos = ckItensVistos(m, areaId, fn), falta = ckFalta(m), entregues = vistos.filter(i => i.ret > 0);
  const st = entregues.length ? (falta.length ? ' pend' : ' ok') : '', padrao = areaId ? ckPadrao(areaId, fn) : [];
  const caixa = (attr, marcado, rot, desab) => '<label class="ckmini'+(desab ? ' off' : '')+'"><input type="checkbox" '+attr+(marcado ? ' checked' : '')+(desab ? ' disabled' : '')+'><span></span>'+rot+'</label>';
  return '<div class="ck2'+(m.ci ? ' feito' : '')+st+'"><div class="ck2-top"><label class="ckbox" title="Check-in"><input type="checkbox" data-ckk="'+esc(k)+'" data-campo="ci"'+(m.ci?' checked':'')+' aria-label="'+esc('Check-in · '+(nm||fn))+'"><span></span></label>'
    + '<span class="ckn">'+(nomeEsc ? '<b>'+esc(nomeEsc)+'</b>' : '<input class="inp ckin" data-cknome="'+esc(k)+'" placeholder="Digite o nome" value="'+esc(m.nome||'')+'">')+'<small>'+esc(fn)+'</small>'
      + (m.ci && m.ci_nome ? '<small class="ck-quem">✔ Check-in por '+esc(m.ci_nome)+(m.ci_em ? ' · '+esc(horaSP(m.ci_em)) : '')+'</small>' : '')+'</span>'
    + (nomeEsc && areaId && ckPode() ? '<button type="button" class="btn ghost small ck-troca" data-ck-troca="'+esc(k)+'">⇄ Trocar</button>' : '') + '</div>'
    + '<div class="ck2-itens">' + vistos.map(it => { const id = esc(k)+'|'+esc(it.nome), ent = it.ret > 0, volta = ent && (it.dev||0) >= it.ret;
        return '<div class="ckit2'+(ent ? (volta ? ' volta' : ' fora') : '')+'"><span class="ckit2-n">'+esc(it.nome)+(it.qtd > 1 ? ' ×'+it.qtd : '')
          + (it.salvo && !padrao.some(n => normNome(n) === normNome(it.nome)) && !ent ? ' <button type="button" class="mini" data-ck-rm="'+id+'" aria-label="Tirar '+esc(it.nome)+'">✕</button>' : '')
          + (ent && it.ret > 1 && !volta ? ' <small>voltou '+(it.dev||0)+'/'+it.ret+' <button type="button" class="mini" data-ck-dev1="'+id+'">+1</button></small>' : '')
          + (ent && it.ret_nome ? '<small class="ck-quem">Entregue por '+esc(it.ret_nome)+(it.ret_em ? ' · '+esc(horaSP(it.ret_em)) : '')
              + ((it.dev||0) > 0 && it.dev_nome ? '<br>Devolvido por '+esc(it.dev_nome)+(it.dev_em ? ' · '+esc(horaSP(it.dev_em)) : '') : '')+'</small>' : '') + '</span>'
          + caixa('data-ck-ent="'+id+'"', ent, 'Entregue', false) + caixa('data-ck-devol="'+id+'"', volta, 'Devolvido', !ent) + '</div>'; }).join('')
    + '<button type="button" class="btn ghost small" data-ck-add="'+esc(k)+'">+ item</button></div>'
    + (falta.length ? '<div class="ck2-falta">Falta: '+esc(ckLista(falta))+'</div>' : '') + '</div>';
}
/* ---------- PARTICIPANTES (check-in de quem vem a um evento de vários dias, ex.: Congresso de 18 a 21/11) ---------- */
// Eventos da Agenda com d.checkinParticipantes e d.dias. Tabelas evento_participantes / evento_presencas (as mesmas do sorteio).
// Presença: marca só no próprio dia (admin, qualquer dia); só o admin desmarca; o banco guarda a hora e quem marcou.
const PR = { lista:null, linhas:{}, ok:false, busca:'' };
const diaSem = d => new Date(d+'T12:00:00').toLocaleDateString('pt-BR', {weekday:'short'}).replace('.', '');
const periodoTxt = ds => ds.length === 1 ? dataBR(ds[0]).slice(0,5) : dataBR(ds[0]).slice(0,5)+' a '+dataBR(ds[ds.length-1]).slice(0,5);
// Sorteio ligado/desligado em Ajustes (config geral: sorteioAtivo; padrão desligado).
const sorteioAtivo = () => !!(S.cfg && S.cfg.sorteioAtivo === true);
const podeSortear = () => sorteioAtivo() && (isAdm() || temGestao() || ehOrganizacao() || temSorteador());
// Todos os eventos com check-in de participantes (dias: d.dias, ou data até dataFim, ou só data).
const todasListasPresenca = () => (S.eventos || []).filter(e => e && e.checkinParticipantes)
  .map(e => ({id:e.id, nome:e.titulo || 'Evento', dias:diasDoEvento(e).slice().sort()})).filter(g => g.dias.length).sort((a, b) => a.dias[0].localeCompare(b.dias[0]));
const listasPresenca = () => todasListasPresenca().filter(g => g.dias[g.dias.length-1] >= somaDias(hoje(), -45));
// Cartão "👥 Participantes" na aba Check-in: só os eventos que acontecem na data escolhida (fora dos dias, some).
function cardListasPresenca(data){
  const ls = todasListasPresenca().filter(g => g.dias.includes(data || hoje())); if (!ls.length) return '';
  return '<div class="card pres-card"><h3>👥 Participantes</h3><p class="meta" style="margin:4px 0 8px">Check-in de quem veio em cada dia do evento.</p>'
    + ls.map(g => (veParticipantes() ? '<button class="btn ghost pres-abre" data-pres-abrir="'+esc(g.id)+'">'+esc(g.nome)+' · '+esc(periodoTxt(g.dias))+' ›</button>' : '<p style="margin:8px 0 0"><b>'+esc(g.nome)+'</b> · '+esc(periodoTxt(g.dias))+'</p>')
      + (podeSortear() ? '<a class="btn pres-sorteio" href="sorteio/controle/?evento='+encodeURIComponent(g.id)+'">🎲 Sorteio</a>' : '')).join('')+'</div>';
}
async function prCarregar(){
  const id = PR.lista; const a = await sb.from('evento_participantes').select('id,nome').eq('evento', id); if (id !== PR.lista) return;
  if (a.error) { console.warn(a.error); PR.ok = true; if (S.tab === 'checkin') render(); return; }
  const m = {}; (a.data||[]).forEach(r => m[r.id] = {id:r.id, nome:r.nome, dias:{}});
  const ids = Object.keys(m);
  for (let i = 0; i < ids.length; i += 100) { const b = await sb.from('evento_presencas').select('participante,dia,em,por_nome').in('participante', ids.slice(i, i+100));
    if (b.error) console.warn(b.error); else (b.data||[]).forEach(r => { if (m[r.participante]) m[r.participante].dias[r.dia] = {em:r.em, por:r.por_nome}; }); }
  if (id !== PR.lista) return; PR.linhas = m; PR.ok = true; if (S.tab === 'checkin') render();
}
const PR_QR = 'QR Code (auto check-in)'; // presença feita pela página pública checkin/?e=…
// Contador do topo: Inscritos / Check-in no dia / Faltam. Dia = hoje (se for dia do evento) ou o dia escolhido
// tocando na data da tabela. Atualiza em tempo real (evento_presencas), inclusive com o check-in pelo QR Code.
const prDia = g => PR.dia && g.dias.includes(PR.dia) ? PR.dia : (g.dias.includes(hoje()) ? hoje() : (g.dias.find(d => d >= hoje()) || g.dias[g.dias.length - 1]));
function prContador(g, ps){
  const d = prDia(g), ci = ps.filter(p => p.dias[d]).length, eHoje = d === hoje();
  return '<div class="pres-nums"><div><b>'+ps.length+'</b><span>Inscritos</span></div><div class="ci"><b>'+ci+'</b><span>Check-in '+(eHoje ? 'hoje' : esc(dataBR(d).slice(0,5)))+'</span></div>'
    + '<div class="falta"><b>'+(ps.length - ci)+'</b><span>Faltam '+(eHoje ? 'hoje' : esc(dataBR(d).slice(0,5)))+'</span></div></div>';
}
document.addEventListener('click', e => { const th = e.target.closest('[data-pres-dia]'); if (!th) return; PR.dia = th.dataset.presDia; render(); });
// Reserva do tempo real: confere a lista a cada 30 s enquanto ela está aberta na tela.
setInterval(() => { if (PR.lista && S.tab === 'checkin' && document.visibilityState === 'visible' && !($('#dlg') && $('#dlg').open)) prCarregar(); }, 30000);
const prQuem = m => m && m.em ? 'Marcado às '+horaSP(m.em)+(m.por ? ' por '+m.por : '') : '';
const prPessoas = () => Object.values(PR.linhas).sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
function viewPresenca(){
  const g = todasListasPresenca().find(x => x.id === PR.lista), volta = '<button class="btn ghost small" data-pres-voltar>‹ Voltar'+(ckEquipe() ? ' ao check-in' : '')+'</button>';
  if (!g) return volta + '<div class="empty">Evento não encontrado.</div>';
  if (!PR.ok) return volta + '<h2 style="font-size:22px;margin-top:12px">'+esc(g.nome)+'</h2><div class="empty">Carregando…</div>';
  const ps = prPessoas(), tot = d => ps.filter(p => p.dias[d]).length, add = '<div class="bar pres-add"><button class="btn" data-pres-add>+ Adicionar pessoa</button></div>';
  let h = volta + '<div class="bar" style="margin-top:12px"><h2 style="font-size:22px">'+esc(g.nome)+'</h2><span style="flex:1"></span>'
    + (podeSortear() ? '<a class="btn small" href="sorteio/controle/?evento='+encodeURIComponent(g.id)+'">🎲 Sorteio</a>' : '')
    + (podeExportar() && ps.length ? '<button class="btn ghost small" data-pres-pdf>PDF</button><button class="btn ghost small" data-pres-xls>Excel</button>' : '') + '</div>'
    + '<p class="meta" style="margin:0 0 8px">Participantes · '+esc(periodoTxt(g.dias))+' · '+ps.length+' pessoa'+(ps.length === 1 ? '' : 's')
    + (isAdm() ? '' : '<br><small>A presença é marcada no dia. Depois de marcada, só um administrador desmarca.</small>')+'</p>' + prContador(g, ps) + add;
  if (!ps.length) return h + '<div class="empty">Ninguém na lista ainda. Toque em <b>+ Adicionar pessoa</b>.</div>';
  h += buscaCampo('prBusca', PR.busca); buscaDepois('prBusca');
  h += '<div class="card tbl-wrap pres-wrap"><table class="pres"><thead><tr><th>Nome</th>'+g.dias.map(d => '<th data-pres-dia="'+d+'" class="'+(d === prDia(g) ? 'pres-sel' : '')+'" title="Ver os números deste dia">'+esc(dataBR(d).slice(0,5))+'<small>'+esc(diaSem(d))+'</small><small class="pres-tot">'+tot(d)+'</small></th>').join('')+'</tr></thead><tbody>'
    + ps.map(p => '<tr data-busca-de="prBusca" data-busca="'+esc(normNome(p.nome))+'"><th><button type="button" class="pres-nome" data-pres-edit="'+esc(p.id)+'">'+esc(p.nome)+'</button>'+(Object.values(p.dias).some(m => m && m.por === PR_QR) ? ' <span class="tag pres-qr" title="Check-in feito pelo QR Code">QR</span>' : '')+'</th>'
      + g.dias.map(d => { const m = p.dias[d], trava = m ? !isAdm() : (!isAdm() && d !== hoje());
          return '<td><label class="ckbox pres-cx'+(d === hoje() ? ' hoje' : '')+(trava ? ' trava' : '')+'"'+(prQuem(m) ? ' title="'+esc(prQuem(m))+'"' : '')+'><input type="checkbox" data-pres="'+esc(p.id)+'|'+d+'"'+(m ? ' checked' : '')+(trava ? ' disabled' : '')+' aria-label="'+esc(p.nome+' · '+dataBR(d).slice(0,5))+'"><span></span></label>'
            + (m && m.em ? '<small class="pres-h">'+esc(horaSP(m.em))+'</small>' : '') + '</td>'; }).join('')+'</tr>').join('')
    + '</tbody></table></div>' + add;
  return h;
}
const prErro = e => /duplicate|23505|unique/i.test((e && (e.code||'')+' '+(e.message||'')) || '') ? 'Esse nome já está na lista.' : null;
async function prMarcar(id, d, marcar){
  if (marcar && PR.busca) { PR.busca = ''; buscaFocar = 'prBusca'; } // marcou: limpa a busca e volta ao campo para o próximo
  try { const r = marcar ? await sb.from('evento_presencas').insert({participante:id, dia:d})
      : await sb.from('evento_presencas').delete().eq('participante', id).eq('dia', d).select('participante');
    if (r.error) throw r.error; if (!marcar && !(r.data||[]).length) throw new Error('Só um administrador pode desmarcar.');
  } catch(e){ console.warn(e); toast(/administrador/.test(e.message||'') ? e.message : 'Não foi possível salvar. A presença só pode ser marcada no dia.'); }
  await prCarregar();
}
function prFormAdd(){
  const g = todasListasPresenca().find(x => x.id === PR.lista); if (!g) return; const hojeNo = g.dias.includes(hoje());
  abrir('<form><h2>Adicionar pessoa</h2><p class="meta" style="margin:0">'+esc(g.nome)+' · '+esc(periodoTxt(g.dias))+'</p>' + listaPessoasEscala()
    + '<label class="f" for="prN">Nome</label><input class="inp" id="prN" name="nome" list="dlPessoas" autocomplete="off" maxlength="120" required placeholder="Nome e sobrenome">'
    + (hojeNo ? '<label class="chip" style="margin-top:12px"><input type="checkbox" name="hoje" checked> Já fazer o check-in de hoje ('+esc(dataBR(hoje()).slice(0,5))+')</label>' : '')
    + '<p class="hint">Depois de adicionar, a janela continua aberta para o próximo nome.</p>'
    + '<div class="end"><button type="button" class="btn ghost" data-cancel>Fechar</button><button type="submit" class="btn">Adicionar</button></div></form>',
  async fd => {
    const nome = String(fd.get('nome')||'').trim().replace(/\s+/g, ' '); if (nome.length < 2) { toast('Escreva o nome.'); return false; }
    if (Object.values(PR.linhas).some(p => normNome(p.nome) === normNome(nome))) { toast(nome+' já está na lista.'); return false; }
    try { const r = await sb.from('evento_participantes').insert({evento:PR.lista, nome}).select('id'); if (r.error) throw r.error;
      const novo = (r.data||[])[0]; if (novo && hojeNo && fd.get('hoje')) { const r2 = await sb.from('evento_presencas').insert({participante:novo.id, dia:hoje()}); if (r2.error) console.warn(r2.error); }
      toast(nome+' adicionado(a).'); await prCarregar(); const i = $('#prN'); if (i) { i.value = ''; i.focus(); }
    } catch(e){ console.warn(e); toast(prErro(e) || 'Não foi possível adicionar agora.'); }
    return false;
  }, body => body.querySelector('#prN').focus());
}
function prFormEdit(id){
  const p = PR.linhas[id]; if (!p) return;
  abrir('<form><h2>Editar nome</h2><label class="f" for="prE">Nome</label><input class="inp" id="prE" name="nome" maxlength="120" required value="'+esc(p.nome)+'">'
    + '<div class="end"><button type="button" class="btn danger" data-pres-rm="'+esc(id)+'" style="margin-right:auto">Remover da lista</button><button type="button" class="btn ghost" data-cancel>Cancelar</button><button type="submit" class="btn">Salvar</button></div></form>',
  async fd => { const nome = String(fd.get('nome')||'').trim().replace(/\s+/g, ' '); if (nome.length < 2) return false;
    const r = await sb.from('evento_participantes').update({nome}).eq('id', id); if (r.error) { toast(prErro(r.error) || 'Não foi possível salvar.'); return false; }
    await prCarregar(); return true; });
}
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-pres-abrir],[data-pres-voltar],[data-pres-add],[data-pres-edit],[data-pres-rm],[data-pres-pdf],[data-pres-xls]'); if (!b) return;
  if (b.dataset.presAbrir) { PR.lista = b.dataset.presAbrir; PR.ok = false; PR.linhas = {}; PR.busca = ''; PR.dia = null; prCarregar(); render(); window.scrollTo(0,0); }
  else if ('presVoltar' in b.dataset) { PR.lista = null; render(); window.scrollTo(0,0); }
  else if ('presAdd' in b.dataset) prFormAdd();
  else if (b.dataset.presEdit) prFormEdit(b.dataset.presEdit);
  else if (b.dataset.presRm) { const id = b.dataset.presRm, p = PR.linhas[id]; $('#dlg').close();
    if (!p || !await confirmar('Remover '+p.nome+' da lista de participantes?')) return;
    try { const r = await sb.from('evento_participantes').delete().eq('id', id); if (r.error) throw r.error; toast(p.nome+' removido(a).'); await prCarregar(); }
    catch(err){ falhaEscrita(err); } }
  else prExportar('presPdf' in b.dataset ? 'pdf' : 'xlsx', b);
});
document.addEventListener('change', e => { const t = e.target; if (!t.dataset || !t.dataset.pres) return;
  const [id, d] = t.dataset.pres.split('|'); if (!PR.linhas[id]) return;
  if (!t.checked && !isAdm()) { t.checked = true; toast('Check-in já feito não pode ser desmarcado. Fale com um administrador.'); return; }
  prMarcar(id, d, t.checked);
});
async function prExportar(tipo, btn){
  const g = todasListasPresenca().find(x => x.id === PR.lista); if (!g || !podeExportar()) return; const ps = prPessoas();
  const HEAD = ['Nome', ...g.dias.map(d => dataBR(d).slice(0,5)+' ('+diaSem(d)+')'), 'Total'];
  const rows = ps.map(p => [p.nome, ...g.dias.map(d => { const m = p.dias && p.dias[d]; return m ? (m.em ? horaSP(m.em) : 'X') : ''; }), String(g.dias.filter(d => p.dias && p.dias[d]).length)]);
  const tots = ['Total ('+ps.length+' pessoas)', ...g.dias.map(d => String(ps.filter(p => p.dias && p.dias[d]).length)), ''];
  const titulo = ((S.cfg&&S.cfg.igreja)||'Família Alcançar')+' · Participantes · '+g.nome+' · '+periodoTxt(g.dias), arq = 'presenca-'+g.id, txt = btn.textContent; btn.textContent = '…'; btn.disabled = true;
  try {
    if (tipo === 'pdf') { await carregar(JSPDF); await carregar(AUTOTABLE);
      const doc = new window.jspdf.jsPDF({orientation:'portrait', unit:'mm', format:'a4'}); doc.setFont('helvetica','bold'); doc.setFontSize(13); doc.text(titulo, 12, 14);
      doc.autoTable({ startY:20, theme:'grid', head:[HEAD], body:rows, foot:[tots], showHead:'everyPage', showFoot:'lastPage', styles:{fontSize:10, cellPadding:2, halign:'center'}, columnStyles:{0:{halign:'left', fontStyle:'bold'}},
        headStyles:{fillColor:[25,25,25]}, footStyles:{fillColor:[235,235,235], textColor:20} });
      const n = doc.getNumberOfPages(); for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(8); doc.setFont('helvetica','normal'); doc.text('Página '+i+' de '+n, 198, 290, {align:'right'}); }
      await baixar(arq+'.pdf', doc.output('arraybuffer'));
    } else { await carregar(EXCELJS); const wb = new window.ExcelJS.Workbook(), ws = wb.addWorksheet('Presença', {views:[{state:'frozen', ySplit:3}], pageSetup:{orientation:'portrait', fitToPage:true, fitToWidth:1, fitToHeight:0}});
      ws.columns = [{width:36}, ...g.dias.map(() => ({width:12})), {width:8}]; ws.addRow([titulo]).font = {bold:true, size:13}; ws.addRow([]);
      const h = ws.addRow(HEAD); h.font = {bold:true, color:{argb:'FFFFFFFF'}}; h.eachCell(c => { c.fill = {type:'pattern', pattern:'solid', fgColor:{argb:'FF191919'}}; c.alignment = {horizontal:'center'}; });
      rows.forEach(r => { const l = ws.addRow(r); l.eachCell((c, i) => { c.border = {top:{style:'thin'}, bottom:{style:'thin'}, left:{style:'thin'}, right:{style:'thin'}}; if (i > 1) c.alignment = {horizontal:'center'}; }); });
      const f = ws.addRow(tots); f.font = {bold:true};
      await baixar(arq+'.xlsx', await wb.xlsx.writeBuffer()); }
  } catch(e){ console.warn(e); toast('Não foi possível gerar o arquivo agora.'); } finally { btn.textContent = txt; btn.disabled = false; }
}
/* ---------- BUSCA (Check-in do culto e Participantes) ---------- */
// Campo fixo no topo: filtra na hora (sem acento, sem diferenciar maiúsculas) por nome escalado, nome do cadastro,
// apelido e área/função. Sobrou 1: rola até ele e destaca. Ao marcar o check-in, limpa e volta o foco ao campo.
const buscaCampo = (id, valor, ph) => '<div class="busca-fixa"><input class="inp" id="'+id+'" type="search" placeholder="'+(ph || '🔍 Buscar nome…')+'" autocomplete="off" enterkeyhint="search" value="'+esc(valor||'')+'">'
  + '<button type="button" class="busca-x" data-busca-limpar="'+id+'" aria-label="Limpar busca"'+(valor ? '' : ' hidden')+'>✕</button></div>'
  + '<p class="empty busca-vazia" data-busca-vazia="'+id+'" hidden>Nenhum nome encontrado</p>';
function filtrarBusca(id, rolar){
  const inp = document.getElementById(id); if (!inp) return; const q = normNome(inp.value).split(' ').filter(Boolean), vis = [];
  document.querySelectorAll('[data-busca-de="'+id+'"]').forEach(el => { const ok = !q.length || q.every(w => (el.dataset.busca || '').includes(w)); el.hidden = !ok; el.classList.remove('busca-achado'); if (ok) vis.push(el); });
  document.querySelectorAll('[data-busca-grupo="'+id+'"]').forEach(g => { g.hidden = !!q.length && !g.querySelector('[data-busca-de="'+id+'"]:not([hidden])'); });
  const vz = document.querySelector('[data-busca-vazia="'+id+'"]'); if (vz) vz.hidden = !q.length || vis.length > 0;
  const bx = document.querySelector('[data-busca-limpar="'+id+'"]'); if (bx) bx.hidden = !inp.value;
  if (q.length && vis.length === 1) { vis[0].classList.add('busca-achado'); if (rolar) vis[0].scrollIntoView({block:'center', behavior:'smooth'}); }
}
const BUSCA = { ckBusca: {get:() => S.ckBusca || '', set:v => { S.ckBusca = v; }}, prBusca: {get:() => PR.busca || '', set:v => { PR.busca = v; }}, pBusca: {get:() => S.pBusca || '', set:v => { S.pBusca = v; }} };
let buscaFocar = null, buscaFocarAte = 0;
// Depois de desenhar a tela: aplica o filtro guardado e mantém o foco no campo (se estava nele, ou logo depois de marcar o check-in).
function buscaDepois(id){
  const ae = document.activeElement, estava = ae && ae.id === id, pos = estava ? ae.selectionStart : null;
  if (buscaFocar === id) { buscaFocar = null; buscaFocarAte = Date.now() + 2500; }
  queueMicrotask(() => { filtrarBusca(id, false); const i = document.getElementById(id); if (!i) return;
    if (estava || Date.now() < buscaFocarAte) { i.focus(); if (pos != null) try { i.setSelectionRange(pos, pos); } catch(e){} } });
}
document.addEventListener('input', e => { const b = BUSCA[e.target.id]; if (!b) return; b.set(e.target.value); filtrarBusca(e.target.id, true); });
document.addEventListener('click', e => { const x = e.target.closest('[data-busca-limpar]'); if (!x) return; const id = x.dataset.buscaLimpar, i = document.getElementById(id);
  if (BUSCA[id]) BUSCA[id].set(''); if (i) { i.value = ''; filtrarBusca(id, false); i.focus(); } });
// Texto de busca de uma linha do check-in: nome escalado + nome e apelido do cadastro + área + função.
function ckChaveBusca(nome, area, fn){ const p = nome ? Object.values(S.pessoas || {}).find(q => midiaNomeBate(nome, q)) : null;
  return normNome([nome, p && p.nome, p && p.apelido, area, fn].filter(Boolean).join(' ')); }
function viewCheckin(){
  if (!veCheckin()) return '<div class="empty">Só administradores, a Gestão, a Organização e quem está escalado no Check-in ou na Gestão de culto acessam esta aba.</div>';
  if (PR.lista) return viewPresenca();
  if (!ckEquipe()) { const c = cardListasPresenca(hoje()); return '<div class="bar"><h2 style="font-size:22px">Participantes</h2></div>'
    + (c || '<div class="empty">Nenhum evento com check-in de participantes no momento.</div>'); }
  ckAbrir(); const fixo = ckEscalado();
  let h = '<div class="bar"><h2 style="font-size:22px">Check-in</h2></div>'
    + '<div class="card">'+(fixo ? '<div class="meta" style="margin:0">Você está escalado no check-in de</div><b class="ck-dia">'+esc(fmtDia(S.ckD))+'</b>'
      : '<label class="f" for="ckD" style="margin-top:0">Data do culto</label><input class="inp" type="date" id="ckD" value="'+esc(S.ckD)+'">')
    + '<div class="chips" style="margin-top:10px">'+cultos().filter(c => cultosDoDia(S.ckD).includes(c.id) || c.id === S.ckC).map(c => cultoInfo(c.id, S.ckD)).map(c => '<button class="chip" aria-pressed="'+(c.id===S.ckC)+'" data-ck-culto="'+esc(c.id)+'">'+esc(c.nome)+(c.hora?' · '+esc(c.hora):'')+'</button>').join('')+'</div></div>';
  h += cardListasPresenca(S.ckD);
  if (!S.ckOk) return h + '<div class="empty">Carregando…</div>';
  const b = blocosCheckin(S.ckD, S.ckC), M = S.ckMarks || {}, avs = ckAvulsos();
  if (!b.temDados && !avs.length) return h + '<div class="empty">Não há escala preenchida para este culto.</div>' + '<div class="bar"><button class="btn ghost" data-ck-pessoa>+ pessoa</button></div>';
  let tot = 0, ci = 0;
  b.grupos.forEach(g => g.rows.forEach(r => { const m = M[r.k]||{}; if (r.nome || m.nome) tot++; if (m.ci) ci++; }));
  const pend = [...b.grupos.flatMap(g => g.rows.map(r => ({nome:r.nome || (M[r.k]||{}).nome || r.fn, m:M[r.k]}))), ...avs.map(m => ({nome:m.nome || 'Avulso', m}))]
    .flatMap(x => ckFalta(x.m).map(f => ({...f, quem:x.nome})));
  h += buscaCampo('ckBusca', S.ckBusca); buscaDepois('ckBusca');
  h += '<div class="ckres"><span><b>'+ci+'</b>/'+tot+' check-in</span><span><b>'+pend.length+'</b> '+(pend.length === 1 ? 'item pendente' : 'itens pendentes')+'</span></div>';
  // Estoque: itens com quantidade total; "em uso" soma o que saiu e ainda não voltou no dia (os dois cultos).
  // Fica numa linha só, recolhida: "🎒 Equipamentos · N em uso ▸"; tocar abre a lista (lembrado neste aparelho).
  const est = (S.ckItens||[]).filter(i => i.estoque != null).map(i => ({i, uso: (S.ckDia||[]).reduce((s, m) => s + ((m.itens||[]).filter(x => normNome(x.nome) === normNome(i.nome)).reduce((t, x) => t + Math.max(0, (x.ret||0) - (x.dev||0)), 0)), 0)}));
  if (est.length) { const aberto = ckEquipAberto(), usoT = est.reduce((s, e) => s + e.uso, 0), cheio = est.some(e => e.i.estoque > 0 ? e.uso >= e.i.estoque : e.uso > 0);
    h += '<div class="ck-equip"><button type="button" class="ck-equip-t" data-ck-equip aria-expanded="'+aberto+'">🎒 Equipamentos · <b>'+usoT+'</b> em uso'+(cheio ? ' <i class="ck-equip-ponto" title="Algum equipamento está todo em uso"></i>' : '')+'<span class="ck-equip-seta">'+(aberto ? '▾' : '▸')+'</span></button>'
      + '<div class="ck-equip-lista"'+(aberto ? '' : ' hidden')+'>'
      + est.map(({i, uso}) => '<div class="ck-estoque'+(uso > i.estoque ? ' passou' : uso >= i.estoque ? ' cheio' : '')+'">'+esc(ckPlural(i.nome))+': <b>'+uso+'</b> de '+i.estoque+' em uso'+(uso > i.estoque ? ' · ⚠️ passou do total!' : '')+'</div>').join('')
      + '</div></div>'; }
  // Recolhido como os Equipamentos: "⏳ Ainda não devolvido · N itens ▸"; aberto, agrupa por pessoa.
  if (pend.length) { const ab = ckRecAberto('ckPendAberto'), porQuem = {};
    pend.forEach(p => (porQuem[p.quem] ||= []).push(p.nome + (p.qtd > 1 ? ' ×'+p.qtd : '')));
    h += '<div class="ck-equip ck-pend"><button type="button" class="ck-equip-t" data-ck-rec="ckPendAberto" aria-expanded="'+ab+'">⏳ Ainda não devolvido · <b>'+pend.length+'</b> '+(pend.length === 1 ? 'item' : 'itens')+' · '+Object.keys(porQuem).length+' '+(Object.keys(porQuem).length === 1 ? 'pessoa' : 'pessoas')+'<span class="ck-equip-seta">'+(ab ? '▾' : '▸')+'</span></button>'
      + '<div class="ck-equip-lista"'+(ab ? '' : ' hidden')+'>'
      + Object.entries(porQuem).map(([q, its]) => '<div class="ck-estoque"><b>'+esc(q)+'</b>: '+esc(its.join(', '))+'</div>').join('')
      + '</div></div>'; }
  b.grupos.forEach(g => {
    h += '<div class="card ckg" data-busca-grupo="ckBusca"><h3>'+esc(g.area)+(g.conexao?' <small class="meta">· '+esc(g.conexao)+'</small>':'')+'</h3>'
      + g.rows.map(r => '<div data-busca-de="ckBusca" data-busca="'+esc(ckChaveBusca(r.nome || (M[r.k]||{}).nome, g.area, r.fn))+'">'+ckLinha(r.k, r.nome, r.fn, M[r.k], g.id)+'</div>').join('') + '</div>';
  });
  if (avs.length) h += '<div class="card ckg" data-busca-grupo="ckBusca"><h3>Pessoas avulsas</h3>' + avs.map(m => '<div data-busca-de="ckBusca" data-busca="'+esc(ckChaveBusca(m.nome, 'avulso', ''))+'">'+ckLinha(m.chave, m.nome, 'Avulso', m)+'</div>').join('') + '</div>';
  h += '<div class="bar" style="margin-top:6px"><button class="btn ghost" data-ck-pessoa>+ pessoa (fora da escala)</button>'
    + (temGestao() ? '<button class="btn ghost small" data-ck-pdf="'+esc(S.ckD)+'|'+esc(S.ckC)+'">Baixar ficha em PDF</button>' : '') + '</div>';
  return h;
}
function ckEquipAberto(){ try { return localStorage.getItem('ckEquipAberto') === '1'; } catch(e){ return false; } }
function ckRecAberto(k){ try { return localStorage.getItem(k) === '1'; } catch(e){ return false; } }
document.addEventListener('click', e => { const b = e.target.closest('[data-ck-rec]'); if (!b) return; const l = b.parentElement.querySelector('.ck-equip-lista'), ab = l.hidden;
  l.hidden = !ab; b.setAttribute('aria-expanded', String(ab)); b.querySelector('.ck-equip-seta').textContent = ab ? '▾' : '▸';
  try { localStorage.setItem(b.dataset.ckRec, ab ? '1' : '0'); } catch(err){} });
document.addEventListener('click', e => { const b = e.target.closest('[data-ck-equip]'); if (!b) return; const l = b.parentElement.querySelector('.ck-equip-lista'), ab = l.hidden;
  l.hidden = !ab; b.setAttribute('aria-expanded', String(ab)); b.querySelector('.ck-equip-seta').textContent = ab ? '▾' : '▸';
  try { localStorage.setItem('ckEquipAberto', ab ? '1' : '0'); } catch(err){} });
const ckPode = () => ckLivre() || (ckEscalado() && datasCheckin().includes(S.ckD));
async function ckGravar(k, patch){
  if (!ckPode()) return;
  const ant = (S.ckMarks||{})[k] || {}, meta = ckMeta(k);
  const itens = (patch.itens !== undefined ? patch.itens : ant.itens) || [];
  const dado = {data:S.ckD, culto:S.ckC, chave:k, ci:!!ant.ci, nome:ant.nome||'', escalado:meta.escalado, area:meta.area, funcao:meta.funcao, ...patch,
    itens, ret: itens.some(i => (i.ret||0) > 0), dev: itens.length > 0 && itens.every(i => (i.dev||0) >= (i.ret||0))};
  S.ckMarks = {...(S.ckMarks||{}), [k]: {...ant, ...dado}};
  S.ckDia = [...(S.ckDia||[]).filter(m => !(m.culto === S.ckC && m.chave === k)), {...ant, ...dado}];
  if (!('nome' in patch && Object.keys(patch).length === 1)) render();
  try { const r = await sb.from('checkin_marcas').upsert(dado, {onConflict:'data,culto,chave'}).select('chave,ci_nome,ci_em,itens'); if (r.error) throw r.error;
    const v = (r.data||[])[0]; if (v && S.ckMarks && S.ckMarks[k]) { S.ckMarks = {...S.ckMarks, [k]: {...S.ckMarks[k], ci_nome:v.ci_nome, ci_em:v.ci_em, itens:v.itens}};
      S.ckDia = (S.ckDia||[]).map(m => m.culto === S.ckC && m.chave === k ? {...m, ci_nome:v.ci_nome, ci_em:v.ci_em, itens:v.itens} : m); if (!document.activeElement || !document.activeElement.matches('[data-cknome]')) render(); }
  } catch(e){ falhaEscrita(e); }
}
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'ckD' && t.value && ckLivre()) { S.ckD = t.value; render(); return; }
  if (t.dataset && t.dataset.ckk && t.dataset.campo === 'ci') { const k = t.dataset.ckk, ant = (S.ckMarks||{})[k] || {}, meta = ckMeta(k);
    // Ao fazer o check-in, os itens padrão da função já vêm como retirados (dá para tirar no ✕).
    const itens = t.checked && !(ant.itens||[]).some(i => i.ret > 0) ? ckItensVistos(ant, meta.areaId, meta.funcao).map(({salvo, ...i}) => ({...i, ret:i.ret || i.qtd})) : undefined;
    if (t.checked && S.ckBusca) { S.ckBusca = ''; buscaFocar = 'ckBusca'; } // marcou: limpa a busca e volta ao campo para o próximo
    ckGravar(k, itens ? {ci:t.checked, itens} : {ci:t.checked}); return; }
  if (t.dataset && (t.dataset.ckEnt || t.dataset.ckDevol)) { const v = t.dataset.ckEnt || t.dataset.ckDevol, p = v.split('|'), k = p[0], nome = p.slice(1).join('|'), meta = ckMeta(k), m = (S.ckMarks||{})[k] || {};
    // Grava a lista vista (padrão + extras); "Entregue" entrega a quantidade toda, "Devolvido" marca tudo de volta.
    const itens = ckItensVistos(m, meta.areaId, meta.funcao).map(({salvo, ...i}) => i), it = itens.find(i => i.nome === nome); if (!it) return;
    if (t.dataset.ckEnt) { it.ret = t.checked ? it.qtd : 0; if (!t.checked) it.dev = 0; } else it.dev = t.checked ? it.ret : 0;
    ckGravar(k, {itens: itens.filter(i => i.ret > 0 || (m.itens||[]).some(x => x.nome === i.nome) || ckPadrao(meta.areaId, meta.funcao).includes(i.nome))}); return; }
  if (t.dataset && t.dataset.cknome) ckGravar(t.dataset.cknome, {nome:t.value.trim()});
});
document.addEventListener('click', async e => { const b = e.target.closest('button'); if (!b || S.tab !== 'checkin') return;
  const alvo = v => { const p = String(v).split('|'), k = p[0], nome = p.slice(1).join('|'), meta = ckMeta(k), m = (S.ckMarks||{})[k] || {};
    const itens = ckItensVistos(m, meta.areaId, meta.funcao).filter(i => i.salvo).map(({salvo, ...i}) => i); return {k, nome, itens, meta}; };
  if (b.dataset.ckDev1) { const a = alvo(b.dataset.ckDev1), it = a.itens.find(i => i.nome === a.nome); if (it) { it.dev = Math.min(it.ret, (it.dev||0) + 1); ckGravar(a.k, {itens:a.itens}); } }
  if (b.dataset.ckRm) { const a = alvo(b.dataset.ckRm); ckGravar(a.k, {itens:a.itens.filter(i => i.nome !== a.nome)}); }
  if (b.dataset.ckAdd) formCkItem(b.dataset.ckAdd);
  if (b.dataset.ckTroca && ckPode()) formCkTroca(b.dataset.ckTroca);
  if ('ckPessoa' in b.dataset) abrir('<form><h2>Pessoa fora da escala</h2><p class="hint">Para controlar empréstimo e devolução de quem não está na escala deste culto.</p><label class="f" for="ckPN">Nome</label><input class="inp" id="ckPN" name="nome" required maxlength="80">'
      + '<div class="end"><button type="button" class="btn ghost" data-cancel>Cancelar</button><button type="submit" class="btn">Adicionar</button></div></form>',
    async fd => { const nome = String(fd.get('nome')||'').trim(); if (!nome) return false; await ckGravar('avulso_'+Date.now(), {nome, ci:true, area:'Pessoas avulsas', funcao:'Avulso'}); return true; });
});
/* Trocar escalado pelo check-in (rpc trocar_escalado): outra pessoa e/ou outra função, na escala desta semana.
   As marcas de check-in ficam guardadas pela posição na lista (área_função_posição); depois da troca,
   cada marca vai para a nova posição da mesma pessoa. Se entrou outra pessoa, quem saiu e já tinha
   check-in ou itens vira "pessoa avulsa" (os itens entregues continuam com quem retirou). */
function formCkTroca(k){
  const meta = ckMeta(k), a = areaInfo(meta.areaId); if (!a) return;
  const fns = a.funcoes.filter(f => noCulto(f, S.ckC)).map(f => f.nome);
  const nomes = [...new Map(Object.values(S.names||{}).map(n => [normNome(n.apelido || n.nome), n])).values()].sort((x, y) => String(x.apelido||x.nome).localeCompare(String(y.apelido||y.nome), 'pt-BR'));
  abrir('<form><h2>⇄ Trocar escalado</h2><p class="meta" style="margin:0">'+esc(meta.escalado)+' · '+esc(meta.funcao)+' · '+esc(a.nome)+'</p>'
      + '<label class="f" for="ckTP">Pessoa</label><input class="inp" id="ckTP" name="pessoa" list="ckTL" value="'+esc(meta.escalado)+'" placeholder="Busque pelo nome ou digite" autocomplete="off">'
      + '<datalist id="ckTL">'+nomes.map(n => '<option value="'+esc(n.apelido || n.nome)+'">'+esc(n.nome)+'</option>').join('')+'</datalist>'
      + '<p class="hint">Escolha da lista de pessoas aprovadas ou digite o nome (como deve aparecer na escala).</p>'
      + '<label class="f" for="ckTF">Função</label><select class="inp" id="ckTF" name="funcao">'+fns.map(f => '<option'+(f === meta.funcao ? ' selected' : '')+'>'+esc(f)+'</option>').join('')+'</select>'
      + '<div class="end"><button type="button" class="btn ghost" data-cancel>Cancelar</button><button type="submit" class="btn">Confirmar troca</button></div></form>',
    async fd => {
      const pessoa = String(fd.get('pessoa')||'').trim(), funcao = String(fd.get('funcao')||meta.funcao);
      if (!pessoa) { toast('Informe a pessoa.'); return false; }
      const outraPessoa = normNome(pessoa) !== normNome(meta.escalado);
      if (!outraPessoa && funcao === meta.funcao) { toast('Nada mudou.'); return false; }
      const m = (S.ckMarks||{})[k] || {}, falta = ckFalta(m);
      const msg = 'Trocar '+meta.escalado+' ('+meta.funcao+') por '+(outraPessoa ? pessoa : meta.escalado)+' ('+funcao+')?'
        + (outraPessoa && falta.length ? '\n\nAtenção: '+meta.escalado+' ainda está com '+ckLista(falta)+'. Os itens continuam com '+meta.escalado+' (aparece em "Pessoas avulsas").' : '');
      $('#dlg').close(); if (!await confirmar(msg)) return false;
      await ckTrocar(k, meta, outraPessoa ? pessoa : null, funcao !== meta.funcao ? funcao : null); return false;
    });
}
async function ckTrocar(k, meta, nomeNovo, funcaoNova){
  const id = docId(S.ckD, S.ckC, meta.areaId), antes = blocosCheckin(S.ckD, S.ckC).grupos.find(g => g.id === meta.areaId), M = S.ckMarks || {};
  const r = await sb.rpc('trocar_escalado', {p_escala_id:id, p_funcao_atual:meta.funcao, p_nome_atual:meta.escalado, p_nome_novo:nomeNovo, p_funcao_nova:funcaoNova});
  if (r.error) { toast(String(r.error.message || '').replace(/^.*?:\s*/, '') || 'Não foi possível trocar.'); return; }
  // Aplica o novo "funcoes" em todas as cópias locais da escala e recalcula as linhas.
  [S.ckDocs, S.prox, S.mesEsc].forEach(l => (l||[]).forEach(x => { if (x.id === id) x.funcoes = r.data; }));
  const depois = blocosCheckin(S.ckD, S.ckC).grupos.find(g => g.id === meta.areaId) || {rows:[]}, usados = new Set(), finais = {};
  const alvo = (nome, fn) => { const n = depois.rows.find(x => !usados.has(x.k) && normNome(x.nome) === normNome(nome) && x.fn === fn); if (n) usados.add(n.k); return n; };
  let avulso = null;
  ((antes && antes.rows) || []).forEach(o => { const mk = M[o.k]; if (!mk) return;
    if (o.k === k && nomeNovo) { if (mk.ci || (mk.itens||[]).some(i => i.ret > 0)) avulso = {...mk, chave:'avulso_'+Date.now(), nome:o.nome, escalado:'', area:'Pessoas avulsas', funcao:o.fn+' (substituído)'}; return; }
    const n = alvo(o.nome, o.k === k ? (funcaoNova || o.fn) : o.fn); if (n) finais[n.k] = {...mk, chave:n.k, escalado:n.nome, funcao:n.fn}; });
  const velhos = Object.keys(M).filter(x => x.startsWith(meta.areaId+'_'));
  try {
    const grava = Object.values(finais).filter(f => JSON.stringify(f) !== JSON.stringify(M[f.chave])).map(({_v, ...f}) => f);
    if (avulso) { const {_v, ...av} = avulso; grava.push(av); }
    if (grava.length) { const u = await sb.from('checkin_marcas').upsert(grava, {onConflict:'data,culto,chave'}); if (u.error) throw u.error; }
    const apagar = velhos.filter(x => !finais[x]);
    if (apagar.length) { const d = await sb.from('checkin_marcas').delete().eq('data', S.ckD).eq('culto', S.ckC).in('chave', apagar); if (d.error) throw d.error; }
  } catch(e){ falhaEscrita(e); }
  await Promise.all([ckCarregarDocs(), ckCarregarMarcas()]); render();
  toast(nomeNovo ? 'Troca feita: '+nomeNovo+' entrou como '+(funcaoNova || meta.funcao)+'.' : meta.escalado+' agora está em '+funcaoNova+'.');
}
// "+ item": da lista cadastrada ou digitado na hora, com quantidade. Admin/Gestão podem salvar o item novo na lista.
function formCkItem(k){
  const lista = (S.ckItens||[]).filter(i => i.ativo !== false);
  abrir('<form><h2>Retirada de item</h2><label class="f" for="ckIN">Item</label><input class="inp" id="ckIN" name="nome" list="ckIL" required maxlength="60" placeholder="Escolha ou digite">'
      + '<datalist id="ckIL">'+lista.map(i => '<option value="'+esc(i.nome)+'">').join('')+'</datalist>'
      + '<div class="chips" style="flex-wrap:wrap;margin-top:8px">'+lista.map(i => '<button type="button" class="chip" data-ck-escolhe="'+esc(i.nome)+'">'+esc(i.nome)+'</button>').join('')+'</div>'
      + '<label class="f" for="ckIQ">Quantidade</label><input class="inp" id="ckIQ" name="qtd" type="number" min="1" max="99" value="1" required inputmode="numeric">'
      + (temGestao() ? '<label class="hint" style="display:block;margin-top:8px"><input type="checkbox" name="salvar"> Salvar este item na lista (se for novo)</label>' : '')
      + '<div class="end"><button type="button" class="btn ghost" data-cancel>Cancelar</button><button type="submit" class="btn">Adicionar</button></div></form>',
    async fd => {
      const nome = String(fd.get('nome')||'').trim(), qtd = Math.max(1, Math.min(99, parseInt(fd.get('qtd'), 10) || 1)); if (!nome) return false;
      const conhecido = (S.ckItens||[]).find(i => normNome(i.nome) === normNome(nome)), nomeOk = conhecido ? conhecido.nome : nome;
      const itens = JSON.parse(JSON.stringify(((S.ckMarks||{})[k]||{}).itens || [])), ja = itens.find(i => normNome(i.nome) === normNome(nomeOk));
      if (ja) { ja.qtd = ckQtd(ja) + qtd; ja.ret = (ja.ret||0) + qtd; } else itens.push({nome:nomeOk, qtd, ret:qtd, dev:0});
      if (fd.get('salvar') && !conhecido && temGestao()) { const r = await sb.from('checkin_itens').insert({nome:nomeOk}); if (r.error) falhaEscrita(r.error); else await ckCarregarItens(); }
      await ckGravar(k, {itens}); return true; },
    body => body.addEventListener('click', e => { const c = e.target.closest('[data-ck-escolhe]'); if (c) { body.querySelector('#ckIN').value = c.dataset.ckEscolhe; body.querySelector('#ckIQ').focus(); } }));
}
document.addEventListener('click', e => { const c = e.target.closest('[data-ck-culto]'); if (c) { S.ckC = c.dataset.ckCulto; render(); } });

/* ---------- planilha personalizada ---------- */
document.addEventListener('input', e => { if (e.target.id==='xDe') S.perDe = e.target.value; if (e.target.id==='xAte') S.perAte = e.target.value; if (e.target.id==='xTipo') S.perTipo = e.target.value; });
document.addEventListener('change', e => { if (e.target.id==='xTipo') S.perTipo = e.target.value; });
async function exportarPeriodo(tipo, btn){
  const de = S.perDe, ate = S.perAte;
  if (!de || !ate || de > ate) { toast('Confira as datas: “De” precisa vir antes de “Até”.'); return; }
  const txt = btn.textContent; btn.textContent = 'Gerando…'; btn.disabled = true;
  try {
    const s = await sb.from('escalas').select('id,d').gte('data', de).lte('data', ate).order('data').limit(2000);
    if (s.error) throw s.error;
    const lista = linhas(s).filter(x => S.filtro==='todas' || conexoesDe(x).includes(S.filtro));
    if (S.perTipo === 'checkin' && !temGestao()) S.perTipo = 'escala';
    const rows = S.perTipo === 'checkin' ? semLouvor(linhasDe(lista)) : linhasDe(lista);
    if (!rows.length) { toast('Não há escala preenchida nesse período.'); return; }
    const grupos = []; rows.forEach(r => { const g = fmtDia(r.data)+' · '+(r.titulo || 'Culto da '+r.culto.toLowerCase()+(r.hora?' · '+r.hora:'')); const t = g.charAt(0).toUpperCase()+g.slice(1);
      if (!grupos.length || grupos[grupos.length-1].t !== t) grupos.push({t, rows:[]}); grupos[grupos.length-1].rows.push(r); });
    const ck = S.perTipo === 'checkin';
    const titulo = ((S.cfg&&S.cfg.igreja)||'Igreja')+(ck?' · Check-in de ':' · Escala de ')+dataBR(de)+' a '+dataBR(ate)+(S.filtro!=='todas'?' · '+conexaoNome(S.filtro):'');
    const arq = (ck?'checkin-':'escala-')+de+'-a-'+ate;
    const HEAD = ck ? CK_HEAD : ['Área','Conexão','Função','Nome'];
    // Check-in: junta o que foi marcado no dia (check-in, retirou e devolveu) pela data, culto, função e nome.
    const mks = {}; if (ck) { const rm = await sb.from('checkin_marcas').select('*').gte('data', de).lte('data', ate);
      (rm.data||[]).forEach(m => { mks[m.data+'|'+m.culto+'|'+m.funcao+'|'+normNome(m.escalado || m.nome)] = m; }); }
    const mkDe = r => mks[r.data+'|'+r.cid+'|'+r.funcao+'|'+normNome(r.pessoa)];
    const vals = r => ck ? [r.area, r.funcao, r.pessoa, (mkDe(r)||{}).ci ? 'Sim' : '', ckRetTxt(mkDe(r)), ckDevTxt(mkDe(r))] : [r.area, r.conexao, r.funcao, r.pessoa];
    const nc = HEAD.length; const ult = String.fromCharCode(64+nc);
    if (tipo === 'pdf') {
      await carregar(JSPDF); await carregar(AUTOTABLE);
      const doc = new window.jspdf.jsPDF({orientation: ck?'landscape':'portrait', unit:'mm', format:'a4'});
      doc.setFont('helvetica','bold'); doc.setFontSize(14); doc.text(titulo, 14, 16);
      const body = []; grupos.forEach(g => { body.push([{content:g.t, colSpan:nc, styles:{fillColor:[235,235,235], fontStyle:'bold'}}]); g.rows.forEach(r => body.push(vals(r))); });
      doc.autoTable({ startY:22, theme:'grid', head:[ck ? HEAD.map(h => h.replace(' (', '\n(')) : HEAD], body, showHead:'everyPage', styles:{fontSize:9.5, cellPadding:2.4, minCellHeight: ck?10:0, valign:'middle', lineColor:[150,150,150], lineWidth:0.2, textColor:[20,20,20]}, headStyles:{fillColor:[25,25,25], textColor:255, fontStyle:'bold'},
        columnStyles: ck ? {0:{cellWidth:34}, 1:{cellWidth:50}, 2:{cellWidth:46}, 3:{cellWidth:20}} : {} });
      await baixar(arq+'.pdf', doc.output('arraybuffer'));
    } else {
      await carregar(EXCELJS);
      const wb = new window.ExcelJS.Workbook();
      const ws = wb.addWorksheet(ck?'Check-in':'Escala', {pageSetup:{orientation: ck?'landscape':'portrait', paperSize:9, fitToPage:true, fitToWidth:1, fitToHeight:0}, views:[{state:'frozen', ySplit:3}]});
      ws.columns = ck ? [{width:20},{width:30},{width:26},{width:11},{width:32},{width:32}] : [{width:22},{width:22},{width:30},{width:30}];
      ws.mergeCells('A1:'+ult+'1'); ws.getCell('A1').value = titulo; ws.getCell('A1').font = {bold:true, size:13};
      const borda = {style:'thin', color:{argb:'FF888888'}}; const bordas = {top:borda, left:borda, bottom:borda, right:borda};
      let n = 3; const hr = ws.getRow(n); hr.values = HEAD; hr.height = ck?32:18; hr.eachCell(c => { c.font = {bold:true, color:{argb:'FFFFFFFF'}}; c.fill = {type:'pattern', pattern:'solid', fgColor:{argb:'FF191919'}}; c.border = bordas; c.alignment = {vertical:'middle', wrapText:true}; }); ws.pageSetup.printTitlesRow = '3:3';
      grupos.forEach(g => { n++; ws.mergeCells('A'+n+':'+ult+n); const c = ws.getCell('A'+n); c.value = g.t; c.font = {bold:true}; c.fill = {type:'pattern', pattern:'solid', fgColor:{argb:'FFEDEDED'}}; c.border = bordas;
        g.rows.forEach(r => { n++; const row = ws.getRow(n); row.values = vals(r); if (ck) row.height = 26; for (let k = 1; k <= nc; k++) { row.getCell(k).border = bordas; row.getCell(k).alignment = {vertical:'middle', wrapText:true}; } }); });
      await baixar(arq+'.xlsx', await wb.xlsx.writeBuffer());
    }
  } catch(e) { console.warn(e); toast('Não foi possível gerar o arquivo agora.'); }
  finally { btn.textContent = txt; btn.disabled = false; }
}
document.addEventListener('click', e => { const t = e.target.closest('button[data-per]'); if (t) exportarPeriodo(t.dataset.per, t); });


/* ---------- COMPARTILHAR ESCALA (texto para WhatsApp, imagem ou PDF) ---------- */
// Escolhe a área, as funções (ex.: Staff só com Check-in e Gestão de culto), os cultos e o período.
const CMP = {area:null, fora:{}, cultos:null, de:null, ate:null};
function cmpPadrao(){
  if (!CMP.area) CMP.area = (areas().find(a => a.id === 'staff') || areas()[0] || {}).id;
  if (!CMP.cultos) CMP.cultos = cultos().map(c => c.id);
  if (!CMP.de) { CMP.de = hoje(); const d = new Date(hoje()+'T12:00:00'); d.setMonth(d.getMonth()+1); CMP.ate = isoLocal(d); }
}
function blocoCompartilhar(){
  cmpPadrao(); const a = areaInfo(CMP.area), fora = CMP.fora[a.id] || [];
  return '<h2 class="section-title">Compartilhar escala</h2><div class="card cmp">'
    + '<p class="hint" style="margin:0 0 8px">Monte uma escala bonitinha para mandar no grupo: escolha a área, as funções e o período.</p>'
    + '<label class="f" for="cmpArea">Área</label><select class="inp" id="cmpArea">'+opts(areas().map(x => ({id:x.id, nome:x.nome})), a.id)+'</select>'
    + '<div class="meta" style="margin-top:12px">Funções</div><div class="chips cmp-chips">'+a.funcoes.map(f => '<button type="button" class="chip" data-cmp-fn="'+esc(f.nome)+'" aria-pressed="'+!fora.includes(f.nome)+'">'+esc(f.nome)+'</button>').join('')+'</div>'
    + '<div class="meta" style="margin-top:12px">Cultos</div><div class="chips cmp-chips">'+cultos().map(c => '<button type="button" class="chip" data-cmp-culto="'+esc(c.id)+'" aria-pressed="'+CMP.cultos.includes(c.id)+'">'+(/noite/i.test(c.nome)?'🌙 ':'☀️ ')+esc(c.nome)+'</button>').join('')+'</div>'
    + '<div class="row" style="margin-top:6px"><div><label class="f" for="cmpDe">De</label><input class="inp" id="cmpDe" type="date" value="'+esc(CMP.de)+'"></div><div><label class="f" for="cmpAte">Até</label><input class="inp" id="cmpAte" type="date" value="'+esc(CMP.ate)+'"></div></div>'
    + '<div class="bar" style="margin:12px 0 0"><button class="btn small" data-cmp="texto">📋 Copiar texto</button><button class="btn ghost small" data-cmp="imagem">🖼️ Imagem</button><button class="btn ghost small" data-cmp="pdf">📄 PDF</button></div>'
    + '<p class="hint">Inclui os cultos extras do período (ex.: Cantata de Natal). Vaga sem nome aparece como “—”.</p></div>';
}
document.addEventListener('change', e => { if (e.target.id === 'cmpArea') { CMP.area = e.target.value; render(); } });
document.addEventListener('input', e => { if (e.target.id === 'cmpDe') CMP.de = e.target.value; if (e.target.id === 'cmpAte') CMP.ate = e.target.value; });
document.addEventListener('click', e => {
  const f = e.target.closest('[data-cmp-fn]'), c = e.target.closest('[data-cmp-culto]'), b = e.target.closest('button[data-cmp]');
  if (f) { const l = CMP.fora[CMP.area] ||= [], n = f.dataset.cmpFn, i = l.indexOf(n); if (i >= 0) l.splice(i, 1); else l.push(n); f.setAttribute('aria-pressed', i >= 0); }
  if (c) { const id = c.dataset.cmpCulto, i = CMP.cultos.indexOf(id); if (i >= 0) CMP.cultos.splice(i, 1); else CMP.cultos.push(id); c.setAttribute('aria-pressed', i < 0); }
  if (b) cmpGerar(b.dataset.cmp, b);
});
// Dados: dias → cultos → funções com nomes, só das funções e cultos escolhidos.
async function cmpDados(){
  const a = areaInfo(CMP.area), fora = CMP.fora[a.id] || [], fns = a.funcoes.filter(f => !fora.includes(f.nome));
  if (!fns.length) throw new Error('Escolha pelo menos uma função.');
  if (!CMP.cultos.length) throw new Error('Escolha pelo menos um culto.');
  if (!CMP.de || !CMP.ate || CMP.de > CMP.ate) throw new Error('Confira as datas: “De” precisa vir antes de “Até”.');
  const r = await sb.from('escalas').select('id,d').gte('data', CMP.de).lte('data', CMP.ate).order('data').limit(2000);
  if (r.error) throw r.error;
  const lista = linhas(r).filter(x => x.area === a.id && CMP.cultos.includes(x.culto) && (S.filtro === 'todas' || !a.porConexao || conexoesDe(x).includes(S.filtro)));
  const ordem = cultos().map(c => c.id), dias = {};
  lista.sort((x, y) => x.data.localeCompare(y.data) || ordem.indexOf(x.culto) - ordem.indexOf(y.culto)).forEach(x => {
    const ci = cultoInfo(x.culto, x.data, lista);
    const itens = fns.filter(f => noCulto(f, x.culto)).map(f => ({funcao:f.nome, nomes:((x.funcoes||[]).find(g => g.nome === f.nome) || {}).pessoas || []}));
    if (!itens.length) return;
    (dias[x.data] ||= []).push({culto:x.culto, ci, conexao:a.porConexao ? conexoesTxt(x) : '', obs:x.obs || '', itens});
  });
  return {a, fns, dias:Object.entries(dias).map(([data, cs]) => ({data, cs}))};
}
const cmpDia = d => { const t = new Date(d+'T12:00:00'); return t.toLocaleDateString('pt-BR', {weekday:'short'}).replace('.', '').replace(/^./, c => c.toUpperCase())+' · '+dataBR(d).slice(0,5); };
const cmpCultoTxt = c => (c.ci.noite ? '🌙 ' : '☀️ ')+(c.ci.especial ? c.ci.nome : c.ci.nome)+(c.ci.hora ? ' '+c.ci.hora : '');
const cmpNomes = n => n.filter(Boolean).join(', ') || '—';
function cmpTexto(D){
  const L = ['*ESCALA · '+D.a.nome.toUpperCase()+'*', '_'+dataBR(CMP.de).slice(0,5)+' a '+dataBR(CMP.ate)+'_', ''];
  D.dias.forEach(d => { L.push('📅 *'+cmpDia(d.data)+'*');
    d.cs.forEach(c => { L.push(cmpCultoTxt(c)+(c.conexao ? ' · Conexão '+c.conexao : ''));
      c.itens.forEach(i => L.push('• '+i.funcao+': '+cmpNomes(i.nomes))); });
    L.push(''); });
  L.push('Deus abençoe o servir de cada um! 🙏');
  return L.join('\n');
}
async function cmpImagem(D){
  await (document.fonts ? document.fonts.ready : Promise.resolve());
  const W = 1080, P = 64, cv = document.createElement('canvas'), ctx = cv.getContext('2d');
  const F = (w, px, fam) => (w+' '+px+'px '+(fam || 'Figtree')+', Arial, sans-serif');
  const quebrar = (t, max, font) => { ctx.font = font; const out = []; let l = ''; String(t).split(' ').forEach(p => { const n = l ? l+' '+p : p; if (ctx.measureText(n).width > max && l) { out.push(l); l = p; } else l = n; }); if (l) out.push(l); return out; };
  // Primeiro mede, depois desenha (mesmo roteiro, com "desenhar" desligado na medição).
  const roteiro = desenhar => { let y = 0; const txt = (t, x, yy, font, cor, al) => { if (!desenhar) return; ctx.font = font; ctx.fillStyle = cor; ctx.textAlign = al || 'left'; ctx.fillText(t, x, yy); };
    y = P + 96;
    txt('ESCALA · '+D.a.nome.toUpperCase(), P + 112, P + 44, F(700, 44, 'Bricolage Grotesque'), '#ffffff');
    txt(dataBR(CMP.de)+' a '+dataBR(CMP.ate), P + 112, P + 86, F(500, 28), '#b9b9b9');
    y += 40;
    D.dias.forEach(d => {
      const y0 = y; y += 62;
      const linhasCard = [];
      d.cs.forEach(c => { linhasCard.push({tipo:'culto', c}); c.itens.forEach(i => quebrar(i.funcao+': '+cmpNomes(i.nomes), W - 2*P - 80, F(500, 30)).forEach((t, k) => linhasCard.push({tipo:'item', t, k, i}))); });
      linhasCard.forEach(l => { y += l.tipo === 'culto' ? 56 : 42; });
      y += 24;
      if (desenhar) {
        ctx.fillStyle = '#161616'; ctx.strokeStyle = '#2c2c2c'; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(P, y0, W - 2*P, y - y0, 26); ctx.fill(); ctx.stroke();
        txt('📅 '+cmpDia(d.data), P + 32, y0 + 50, F(700, 34, 'Bricolage Grotesque'), '#FFC61A');
        let yy = y0 + 62;
        linhasCard.forEach(l => { if (l.tipo === 'culto') { yy += 56; const cor = l.c.ci.noite ? '#1E88E5' : '#FFC61A';
            ctx.fillStyle = cor; ctx.beginPath(); ctx.roundRect(P + 32, yy - 36, 8, 44, 4); ctx.fill();
            txt(cmpCultoTxt(l.c).replace(/^\S+ /, '')+(l.c.conexao ? '  ·  '+l.c.conexao : ''), P + 56, yy, F(700, 32), cor); }
          else { yy += 42; if (l.k === 0) { const k = l.t.indexOf(':'); ctx.font = F(600, 30); ctx.fillStyle = '#ffffff'; ctx.textAlign = 'left'; const fn = l.t.slice(0, k+1); ctx.fillText(fn, P + 56, yy);
              const vazio = !l.i.nomes.filter(Boolean).length; ctx.font = F(vazio ? 400 : 500, 30); ctx.fillStyle = vazio ? '#7a7a7a' : '#e9e9e9'; ctx.font = F(600, 30); const w = ctx.measureText(fn+' ').width; ctx.font = F(500, 30); ctx.fillStyle = vazio ? '#7a7a7a' : '#d8d8d8'; ctx.fillText(l.t.slice(k+1).trim(), P + 56 + w, yy); }
            else txt(l.t, P + 56, yy, F(500, 30), '#d8d8d8'); } });
      }
      y += 24;
    });
    y += 30; txt('Família Alcançar · Deus abençoe o servir de cada um! 🙏', W/2, y, F(500, 26), '#9a9a9a', 'center'); y += P;
    return y; };
  const H = roteiro(false); cv.width = W; cv.height = H;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  const faixa = ['#1E88E5', '#FFC61A', '#3DAA35', '#F47216']; faixa.forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(i * W/4, 0, W/4, 10); });
  try { const img = new Image(); img.src = 'logo.webp'; await img.decode(); const s = 88 / Math.max(img.width, img.height); ctx.drawImage(img, P, P - 4, img.width*s, img.height*s); } catch(e){}
  roteiro(true);
  return new Promise(ok => cv.toBlob(ok, 'image/png'));
}
async function cmpPdf(D){
  await carregar(JSPDF); await carregar(AUTOTABLE);
  const head = ['Data', 'Culto', ...(D.a.porConexao ? ['Conexão'] : []), ...D.fns.map(f => f.nome)];
  const doc = new window.jspdf.jsPDF({orientation: head.length > 6 ? 'landscape' : 'portrait', unit:'mm', format:'a4'});
  doc.setFont('helvetica','bold'); doc.setFontSize(15); doc.text(((S.cfg&&S.cfg.igreja)||'Família Alcançar')+' · Escala · '+D.a.nome, 14, 16);
  doc.setFont('helvetica','normal'); doc.setFontSize(10.5); doc.setTextColor(90); doc.text(dataBR(CMP.de)+' a '+dataBR(CMP.ate), 14, 22); doc.setTextColor(0);
  const body = []; D.dias.forEach(d => d.cs.forEach((c, k) => body.push([k ? '' : cmpDia(d.data).replace(' · ', '\n'), c.ci.nome+(c.ci.hora ? '\n'+c.ci.hora : ''), ...(D.a.porConexao ? [c.conexao || '—'] : []),
    ...D.fns.map(f => { const i = c.itens.find(x => x.funcao === f.nome); return i ? cmpNomes(i.nomes) : ''; })])));
  doc.autoTable({startY:27, theme:'grid', head:[head], body, showHead:'everyPage', styles:{fontSize:9.5, cellPadding:2.4, valign:'middle', lineColor:[170,170,170], lineWidth:0.2, textColor:[20,20,20]},
    headStyles:{fillColor:[25,25,25], textColor:255, fontStyle:'bold'}, columnStyles:{0:{fontStyle:'bold', cellWidth:24}, 1:{cellWidth:28}},
    didParseCell: h => { if (h.section === 'body' && h.column.index === 1) { const noite = /noite|18h30/i.test(String(h.cell.raw)) && !/manh/i.test(String(h.cell.raw)); h.cell.styles.fillColor = noite ? [222,236,251] : [255,246,214]; } } });
  return doc.output('blob');
}
async function cmpGerar(tipo, btn){
  const txt0 = btn.textContent; btn.disabled = true; btn.textContent = 'Gerando…';
  try {
    const D = await cmpDados(); if (!D.dias.length) { toast('Não há escala dessa área nesse período.'); return; }
    const nome = 'escala-'+D.a.id+'-'+CMP.de+'-a-'+CMP.ate;
    if (tipo === 'texto') { const t = cmpTexto(D);
      try { await navigator.clipboard.writeText(t); toast('Escala copiada. Cole no grupo do WhatsApp.'); }
      catch(e){ abrir('<form><h2>Escala</h2><p class="hint">Copie o texto abaixo e cole no WhatsApp.</p><textarea class="inp" readonly style="min-height:320px">'+esc(t)+'</textarea><div class="end"><button type="button" class="btn ghost" data-cancel>Fechar</button></div></form>', async () => true); }
      return; }
    const blob = tipo === 'imagem' ? await cmpImagem(D) : await cmpPdf(D), arq = nome + (tipo === 'imagem' ? '.png' : '.pdf');
    const file = new File([blob], arq, {type: blob.type || (tipo === 'imagem' ? 'image/png' : 'application/pdf')});
    if (navigator.canShare && navigator.canShare({files:[file]})) { try { await navigator.share({files:[file], title:'Escala · '+D.a.nome}); return; } catch(e){ if (e && e.name === 'AbortError') return; } }
    await baixar(arq, blob);
  } catch(e) { console.warn(e); toast(e && e.message && !/fetch|network/i.test(e.message) ? e.message : 'Não foi possível gerar agora.'); }
  finally { btn.disabled = false; btn.textContent = txt0; }
}

/* ---------- ESCALA DE CONEXÕES (só administrador) ----------
   Só escolhe qual conexão fica na Direção do culto e no Super Kids em cada dia/culto, sem mexer em nomes. */
const EC = {de:null, ate:null, rows:[], sel:{}, separar:{}};
const EC_AREAS = () => areas().filter(a => a.porConexao);
async function formEscalaConexoes(){
  if (!EC.de) { let d = hoje(); while (new Date(d+'T12:00:00').getDay() !== 0) d = somaDias(d, 1); EC.de = d; EC.ate = somaDias(d, 90); }
  const r = await sb.from('escalas').select('id,d').gte('data', EC.de).lte('data', EC.ate).limit(3000); EC.rows = linhas(r);
  EC.sel = {}; EC.separar = {};
  EC.rows.filter(x => EC_AREAS().some(a => a.id === x.area)).forEach(x => EC.sel[docId(x.data, x.culto, x.area)] = conexoesDe(x).slice());
  const dias = {}; listaCultos(EC.de, EC.ate, EC.rows).forEach(c => (dias[c.data] ||= []).push(c.culto));
  Object.entries(dias).forEach(([d, cs]) => { if (cs.length > 1) EC.separar[d] = EC_AREAS().some(a => JSON.stringify(EC.sel[docId(d, cs[0], a.id)]||[]) !== JSON.stringify(EC.sel[docId(d, cs[1], a.id)]||[])); });
  EC.dias = dias; ecAbrir();
}
function ecChips(d, cu, a){ const k = docId(d, cu, a.id), sel = EC.sel[k] || [];
  return '<div class="ec-linha"><span class="ec-area">'+esc(a.nome)+'</span><div class="chips ec-chips">'+conexoes().map(c => '<button type="button" class="chip" data-ec="'+esc(k)+'" data-con="'+esc(c.id)+'" aria-pressed="'+sel.includes(c.id)+'">'+esc(c.nome)+'</button>').join('')+'</div></div>'; }
function ecDia(d){ const cs = EC.dias[d], sep = EC.separar[d];
  const obs = [...new Set(EC.rows.filter(x => x.data === d && x.obs).map(x => String(x.obs)))].slice(0, 1).join('');
  const blocos = sep ? cs.map(cu => '<div class="ec-culto">'+(cultoInfo(cu, d).noite ? '🌙 ' : '☀️ ')+esc(cultoInfo(cu, d).nome)+'</div>'+EC_AREAS().map(a => ecChips(d, cu, a)).join('')).join('')
    : EC_AREAS().map(a => ecChips(d, cs[0], a)).join('');
  return '<div class="card ec-dia" data-ec-dia="'+d+'"><div class="ec-cab"><b>'+esc(maiusc1(fmtDia(d)))+'</b>'+(obs ? '<span class="tag">'+esc(obs.slice(0, 30))+'</span>' : '')
    + (cs.length > 1 ? '<label class="ec-sep"><input type="checkbox" data-ec-sep="'+d+'"'+(sep ? ' checked' : '')+'> manhã e noite diferentes</label>' : '<span class="meta">'+esc(cultoInfo(cs[0], d).nome)+'</span>')+'</div>'+blocos+'</div>'; }
function ecAbrir(){
  abrir('<form class="ec-form"><h2>🤝 Escala de conexões</h2><p class="meta" style="margin:0 0 8px">Toque na conexão que fica na <b>Direção do culto</b> e no <b>Super Kids</b> de cada dia. Pode marcar mais de uma (ex.: The Chosen + Betel). Os nomes das pessoas não mudam aqui.</p>'
    + '<div class="row"><div><label class="f" for="ecDe">De</label><input class="inp" type="date" id="ecDe" value="'+EC.de+'"></div><div><label class="f" for="ecAte">Até</label><input class="inp" type="date" id="ecAte" value="'+EC.ate+'"></div></div>'
    + '<div class="bar" style="margin:6px 0 10px"><button type="button" class="btn ghost small" data-ec-periodo>Mostrar período</button></div>'
    + '<div id="ecLista">'+(Object.keys(EC.dias).length ? Object.keys(EC.dias).sort().map(ecDia).join('') : '<div class="empty">Nenhum culto nesse período.</div>')+'</div>'
    + '<div class="end"><button type="button" class="btn ghost" data-cancel>Cancelar</button><button type="submit" class="btn">Salvar escala de conexões</button></div></form>', ecSalvar);
}
document.addEventListener('click', e => {
  if (e.target.closest('[data-esc-con]') && isAdm()) { formEscalaConexoes(); return; }
  const b = e.target.closest('[data-ec]'); if (b) { const k = b.dataset.ec, c = b.dataset.con, l = EC.sel[k] ||= []; const i = l.indexOf(c);
    if (i >= 0) l.splice(i, 1); else l.push(c); b.setAttribute('aria-pressed', String(i < 0)); return; }
  if (e.target.closest('[data-ec-periodo]')) { EC.de = $('#ecDe').value || EC.de; EC.ate = $('#ecAte').value || EC.ate; if (EC.ate < EC.de) { toast('“Até” precisa vir depois de “De”.'); return; }
    if ((new Date(EC.ate) - new Date(EC.de)) / 864e5 > 200) { toast('Escolha até uns 6 meses por vez.'); return; } formEscalaConexoes(); }
});
document.addEventListener('change', e => { const c = e.target.closest('[data-ec-sep]'); if (!c) return; const d = c.dataset.ecSep, cs = EC.dias[d];
  EC.separar[d] = c.checked;
  if (!c.checked) EC_AREAS().forEach(a => EC.sel[docId(d, cs[1], a.id)] = (EC.sel[docId(d, cs[0], a.id)] || []).slice());
  const card = c.closest('.ec-dia'); card.outerHTML = ecDia(d); });
async function ecSalvar(){
  const mud = [];
  Object.entries(EC.dias).forEach(([d, cs]) => cs.forEach(cu => EC_AREAS().forEach(a => {
    const k = docId(d, cu, a.id), src = EC.separar[d] ? k : docId(d, cs[0], a.id), nova = (EC.sel[src] || []).slice();
    const x = EC.rows.find(r => r.id === k), antes = conexoesDe(x);
    if (JSON.stringify(antes) === JSON.stringify(nova) || (!x && !nova.length)) return;
    mud.push({k, x, d, cu, a, nova}); })));
  if (!mud.length) { toast('Nada mudou.'); return true; }
  let ok = 0, limpos = 0;
  for (const m of mud) {
    const base = m.x ? semId(m.x) : {data:m.d, culto:m.cu, area:m.a.id, obs:'', funcoes:fnsArea(m.a, null, m.cu).map(f => ({nome:f.nome, pessoas:[]}))};
    let funcoes = base.funcoes || [];
    // trocou de conexão: os nomes eram da conexão anterior
    if (m.x && conexoesDe(m.x).length && funcoes.some(f => (f.pessoas||[]).length)) { funcoes = funcoes.map(f => ({...f, pessoas:[]})); limpos++; }
    try { await ref('escalas', m.k).set({...base, funcoes, conexoes:m.nova, conexao:m.nova[0] || null, atualizadoEm:new Date().toISOString()}); ok++; } catch(err){ console.warn(err); }
  }
  await logar('editou', 'escala', 'Escala de conexões: '+ok+' culto'+(ok>1?'s':'')+' ('+EC.de.split('-').reverse().join('/')+' a '+EC.ate.split('-').reverse().join('/')+')', null, null);
  await RECARGA.escalas();
  toast(ok === mud.length ? 'Escala de conexões salva ('+ok+').' + (limpos ? ' Em '+limpos+' culto(s) a conexão mudou e os nomes antigos saíram.' : '') : 'Salvei '+ok+' de '+mud.length+'. Tente de novo.');
  return true;
}
/* ---------- IMPORTAR ESCALA (só administrador) ---------- */
// Lê um Excel, CSV ou PDF com a escala e preenche Direção do culto e Super Kids (nomes das
// conexões), Louvor e Mídia (nomes das pessoas). Mostra uma prévia antes de gravar.
const PDFJS = 'vendor/pdfjs-3.11.174.min.js', PDFJS_WORKER = 'vendor/pdfjs-3.11.174.worker.min.js', JSZIP = 'vendor/jszip-3.10.1.min.js';
const AREAS_IMPORT = ['direcao','superkids','louvor','midia'];
const nrm = s => semAcento(s).replace(/[^a-z0-9]+/g,' ').trim();
const MESES = ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
const iso = (y,m,d) => y+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0');
function anoProvavel(m, d){ const h = new Date(hoje()+'T12:00:00'); for (const y of [h.getFullYear(), h.getFullYear()+1, h.getFullYear()-1]) { const x = new Date(y, m-1, d, 12); const dias = (x - h) / 864e5; if (dias >= -90 && dias <= 300) return y; } return h.getFullYear(); }
function lerData(s){
  s = String(s||'').trim(); if (!s) return null;
  let m = s.match(/^D:(\d{4})-(\d{2})-(\d{2})$/); if (m) return iso(+m[1], +m[2], +m[3]);
  m = s.match(/(?:^|[^\d])(\d{1,2})\s*[\/.-]\s*(\d{1,2})(?:\s*[\/.-]\s*(\d{2,4}))?(?!\d)/);
  if (m) { const d = +m[1], mm = +m[2]; let y = m[3] ? +m[3] : 0; if (y && y < 100) y += 2000; if (d >= 1 && d <= 31 && mm >= 1 && mm <= 12) return iso(y || anoProvavel(mm, d), mm, d); }
  const n = nrm(s); m = n.match(/(?:^| )(\d{1,2})(?: de)? (jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*(?: (?:de )?(\d{4}))?/);
  if (m) { const mm = MESES.indexOf(m[2]) + 1, d = +m[1]; return iso(m[3] ? +m[3] : anoProvavel(mm, d), mm, d); }
  return null;
}
function lerCulto(s){
  const n = nrm(s); if (!n) return null;
  for (const c of cultos()) { const cn = nrm(c.nome), ch = nrm(c.hora).replace(/ /g,''); if ((cn && new RegExp('(^| )'+cn+'( |$)').test(n)) || (ch && n.replace(/ /g,'').includes(ch))) return c.id; }
  if (/(^| )(manha|matutino)( |$)/.test(n)) return (cultos().find(c => /manh/i.test(c.nome))||{}).id || null;
  if (/(^| )(noite|noturno)( |$)/.test(n)) return (cultos().find(c => /noite/i.test(c.nome))||{}).id || null;
  return null;
}
// Rótulo de coluna/linha: {area, funcao?}
function lerRotulo(s){
  const n = nrm(s); if (!n || n.length > 40) return null;
  const lv = areaInfo('louvor');
  for (const f of (lv.funcoes||[])) if (n === nrm(f.nome)) return {area:'louvor', funcao:f.nome};
  // A célula inteira precisa ser o nome da função (assim "Ministra Ana" não vira a função "Ministros").
  const alias = [[/^ministr(o|os|a|as)$/, 'Ministros'], [/^(contra ?baixo|baixo)$/, 'Contrabaixo'], [/^viol(ao|oes)$/, 'Violão'], [/^guitarr(a|as)$/, 'Guitarra'], [/^(teclado|teclados|teclas)$/, 'Teclado'], [/^bateri(a|as)$/, 'Bateria'],
    [/^(soprano|soprano 1|primeiro soprano|1 o soprano)$/, '1º Soprano'], [/^(soprano 2|segundo soprano|2 o soprano)$/, '2º Soprano'], [/^contraltos?$/, 'Contralto'], [/^tenor(es)?$/, 'Tenor'], [/^(baixo voz|voz baixo|baixo vocal|baixos)$/, 'Baixo (voz)']];
  for (const [re, f] of alias) if (re.test(n) && lv.funcoes.some(x => x.nome === f)) return {area:'louvor', funcao:f};
  if (/^(super ?kids|kids|ministerio infantil|infantil)$/.test(n)) return {area:'superkids'};
  if (/^(direcao|direcao do culto|direcao de culto|recepcao)$/.test(n)) return {area:'direcao'};
  if (/^(louvor|equipe de louvor|ministerio de louvor)$/.test(n)) return {area:'louvor'};
  if (/^(midia|midias|equipe de midia)$/.test(n)) return {area:'midia'};
  return null;
}
function lerConexoes(v){
  const ok = [], fora = [];
  String(v||'').split(/\s*(?:\/|,|;|\+|&|\n| e )\s*/i).map(x => x.trim()).filter(x => x && !/^[-–—x]$/i.test(x)).forEach(tk => {
    const n = nrm(tk).replace(/^conex(ao|oes) /,'');
    const c = conexoes().find(c => { const cn = nrm(c.nome); return n === cn || n === nrm(c.id) || (n.length >= 4 && (cn.includes(n) || n.includes(cn))) || (cn.replace(/s$/,'') === n.replace(/s$/,'')); });
    if (c) { if (!ok.includes(c.id)) ok.push(c.id); } else fora.push(tk);
  });
  return {ok, fora};
}
const lerNomes = v => String(v||'').split(/\s*(?:,|;|\/|\n|&| e (?=[A-ZÀ-Ú]))\s*/).map(x => x.trim()).filter(x => x && !/^[-–—x?]+$/i.test(x) && !/^a definir$/i.test(x));
// Arquivo → tabelas; cada linha = lista de células {t, x}
async function lerArquivo(file){
  const ext = (file.name.split('.').pop()||'').toLowerCase();
  if (ext === 'xlsx') {
    await carregar(EXCELJS); const wb = new window.ExcelJS.Workbook(); await wb.xlsx.load(await file.arrayBuffer());
    const txt = v => { if (v == null) return ''; if (v instanceof Date) return 'D:'+v.toISOString().slice(0,10); if (typeof v === 'object') { if (v.richText) return v.richText.map(x => x.text).join(''); if (v.result !== undefined) return txt(v.result); if (v.text) return String(v.text); } return String(v).trim(); };
    return wb.worksheets.map(ws => { const rows = []; ws.eachRow({includeEmpty:true}, (row, i) => { const cs = []; row.eachCell({includeEmpty:true}, (c, j) => cs.push({t:txt(c.value), x:j})); rows[i-1] = cs; }); return {nome:ws.name, rows:rows.map(r => r || [])}; });
  }
  if (ext === 'csv' || ext === 'txt') {
    const linhas = (await file.text()).replace(/^﻿/,'').split(/\r?\n/); const sep = [';','\t',','].find(s => linhas.some(l => l.includes(s))) || ';';
    return [{nome:file.name, rows:linhas.map(l => l.split(sep).map((t, j) => ({t:t.replace(/^"|"$/g,'').trim(), x:j+1})))}];
  }
  if (ext === 'docx') {
    // Word: lê o document.xml; cada parágrafo solto vira uma linha de 1 célula (títulos como "LOUVOR"),
    // e cada tabela vira suas linhas. Células mescladas na vertical repetem o texto de cima.
    await carregar(JSZIP); const zip = await window.JSZip.loadAsync(await file.arrayBuffer());
    const xml = await zip.file('word/document.xml').async('string');
    const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const doc = new DOMParser().parseFromString(xml, 'application/xml'), body = doc.getElementsByTagNameNS(W, 'body')[0];
    const filhos = (el, nome) => [...el.childNodes].filter(n => n.localName === nome);
    const texto = el => (el.localName === 'p' ? [el] : [...el.getElementsByTagNameNS(W, 'p')]).map(p => [...p.getElementsByTagNameNS(W, 't')].map(x => x.textContent).join('')).filter(Boolean).join('\n').trim();
    const rows = [];
    const lerTabela = tbl => { const acima = {};
      filhos(tbl, 'tr').forEach(tr => { const cs = []; let col = 1;
        filhos(tr, 'tc').forEach(tc => { const pr = filhos(tc, 'tcPr')[0]; const span = pr && filhos(pr, 'gridSpan')[0] ? +filhos(pr, 'gridSpan')[0].getAttributeNS(W, 'val') || 1 : 1;
          const vm = pr && filhos(pr, 'vMerge')[0]; let t = texto(tc);
          if (vm && vm.getAttributeNS(W, 'val') !== 'restart' && !t) t = acima[col] || ''; else acima[col] = t;
          cs.push({t, x:col}); col += span; });
        rows.push(cs); });
      rows.push([]); };
    [...body.childNodes].forEach(n => { if (n.localName === 'p') { const t = texto(n); if (t) rows.push([{t, x:1}]); } else if (n.localName === 'tbl') lerTabela(n); });
    return [{nome:file.name, rows}];
  }
  if (ext === 'pdf') {
    await carregar(PDFJS); window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
    const pdf = await window.pdfjsLib.getDocument({data: new Uint8Array(await file.arrayBuffer())}).promise; const tabs = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const itens = (await (await pdf.getPage(p)).getTextContent()).items.filter(i => i.str.trim()).map(i => ({t:i.str, x0:i.transform[4], x1:i.transform[4]+i.width, y:i.transform[5], h:Math.abs(i.transform[3])||8}));
      itens.sort((a,b) => b.y - a.y || a.x0 - b.x0);
      const linhas = []; itens.forEach(i => { const l = linhas.find(l => Math.abs(l.y - i.y) <= Math.max(2, i.h*0.4)); if (l) l.its.push(i); else linhas.push({y:i.y, its:[i]}); });
      linhas.sort((a,b) => b.y - a.y);
      tabs.push({nome:'Página '+p, pdf:true, rows:linhas.map(l => { l.its.sort((a,b) => a.x0 - b.x0); const cs = []; l.its.forEach(i => { const u = cs[cs.length-1]; if (u && i.x0 - u.x1 < Math.max(4, i.h*0.6)) { u.t += (i.x0 - u.x1 > 1 ? ' ' : '') + i.t; u.x1 = i.x1; } else cs.push({t:i.t, x0:i.x0, x1:i.x1}); }); return cs.map(c => ({t:c.t.trim(), x:(c.x0+c.x1)/2, x0:c.x0, x1:c.x1})); })});
    }
    return tabs;
  }
  throw new Error(ext === 'doc' ? 'doc' : 'formato');
}
// Tabelas → itens {data, culto|null, area, funcao|null, valor}
function interpretar(tabs){
  const itens = [], ignorados = new Set();
  // No PDF, a célula é da coluna se encosta nela e está alinhada pelo centro, pela esquerda ou pela direita.
  const naColuna = (row, col, pdf) => pdf ? row.find(c => c.x0 <= col.x1 + 8 && c.x1 >= col.x0 - 8 && (Math.abs(c.x - col.x) <= Math.max(40, (col.x1-col.x0)) || Math.abs(c.x0 - col.x0) <= 12 || Math.abs(c.x1 - col.x1) <= 12)) : row.find(c => c.x === col.x);
  tabs.forEach(tab => {
    let cab = null, colsData = null, areaSecao = null, ultData = null, ultCulto = null;
    tab.rows.forEach(row => {
      const cheias = row.filter(c => c.t);
      if (!cheias.length) return;
      const datas = cheias.filter(c => lerData(c.t)), rotulos = cheias.map(c => ({c, r:lerRotulo(c.t)})).filter(x => x.r);
      // cabeçalho com datas nas colunas (ex.: louvor: funções × domingos)
      if ((datas.length >= 2 || (datas.length === 1 && !cab)) && datas.length >= cheias.length - 1) { colsData = datas.map(c => ({x:c.x, x0:c.x0, x1:c.x1, data:lerData(c.t), culto:lerCulto(c.t)})); cab = null; return; }
      if (colsData && cheias.every(c => lerCulto(c.t) || !c.t) && cheias.length >= 2) { cheias.forEach(c => { const col = colsData.find(k => naColuna([c], k, tab.pdf)); if (col) col.culto = lerCulto(c.t); }); return; }
      // cabeçalho com áreas nas colunas
      if (rotulos.length >= 1 && !datas.length && (rotulos.length >= 2 || cheias.some(c => /^data|^dia|^domingo/.test(nrm(c.t))))) { cab = rotulos.map(x => ({x:x.c.x, x0:x.c.x0, x1:x.c.x1, ...x.r})); colsData = null; return; }
      // título de seção ("LOUVOR", "MÍDIA")
      if (cheias.length === 1 && rotulos.length === 1 && !rotulos[0].r.funcao) { areaSecao = rotulos[0].r.area; cab = null; colsData = null; return; }
      if (colsData) {
        const rot = rotulos.find(x => x.c.x === cheias[0].x) || (rotulos.length && rotulos[0].c === cheias[0] ? rotulos[0] : null);
        let alvo = rot ? rot.r : (areaSecao ? {area:areaSecao} : null);
        if (rot && !rot.r.funcao && areaSecao === 'louvor' && rot.r.area !== 'louvor') alvo = rot.r;
        if (!alvo) { ignorados.add(cheias[0].t); return; }
        colsData.forEach(col => { const c = naColuna(row.filter(x => x !== (rot && rot.c)), col, tab.pdf); if (c && c.t) itens.push({data:col.data, culto:col.culto, area:alvo.area, funcao:alvo.funcao||null, valor:c.t}); });
        return;
      }
      if (cab) {
        const d = datas.length ? lerData(datas[0].t) : null, cu = cheias.map(c => lerCulto(c.t)).find(Boolean) || null;
        if (d) { ultData = d; ultCulto = cu; } else if (cu && ultData) ultCulto = cu; else return;
        cab.forEach(col => { const c = naColuna(row, col, tab.pdf); if (c && c.t && !lerData(c.t) && !(lerCulto(c.t) && c.t.length < 12)) itens.push({data:ultData, culto:ultCulto, area:col.area, funcao:col.funcao||null, valor:c.t}); });
      }
    });
  });
  return {itens, ignorados:[...ignorados]};
}
// Itens → mudanças por escala, comparando com o que já está no banco
async function planejar(itens){
  const datas = [...new Set(itens.map(i => i.data))].sort(); const fora = [];
  if (!datas.length) return {mudancas:[], fora};
  const atuais = linhas(await sb.from('escalas').select('id,d').gte('data', datas[0]).lte('data', datas[datas.length-1]));
  const plano = new Map();
  itens.forEach(i => {
    if (!AREAS_IMPORT.includes(i.area)) return;
    const cs = i.culto ? [i.culto] : cultosFixos().map(c => c.id);
    cs.forEach(cu => {
      const id = docId(i.data, cu, i.area), a = areaInfo(i.area);
      if (!plano.has(id)) { const x = atuais.find(e => e.id === id); plano.set(id, {id, x, d: x ? JSON.parse(JSON.stringify(semId(x))) : {data:i.data, culto:cu, area:i.area, conexoes:[], conexao:null, funcoes:a.funcoes.map(f => ({nome:f.nome, pessoas:[]})), obs:''}}); }
      const p = plano.get(id); p.d.funcoes = p.d.funcoes || [];
      if (a.porConexao) { const {ok, fora:f} = lerConexoes(i.valor); f.forEach(t => fora.push(fmtCurto(i.data)+' · '+a.nome+': "'+t+'"'));
        if (ok.length) { const mudou = JSON.stringify(conexoesDe(p.d)) !== JSON.stringify(ok); p.d.conexoes = ok; p.d.conexao = ok[0]; if (mudou && p.x && conexoesDe(p.x).length) p.d.funcoes = a.funcoes.map(f => ({nome:f.nome, pessoas:[]})); } }
      else if (a.id === 'midia' && !i.funcao) { const ns = lerNomes(i.valor); if (ns.length) p.d.funcoes = [{nome:'Mídia', pessoas:ns}]; } // o banco distribui: fixos nos Apoios, os outros em Projeção, Transmissão e Câmera
      else { const fn = i.funcao || (a.funcoes[0]||{}).nome; let g = p.d.funcoes.find(f => f.nome === fn); if (!g) { g = {nome:fn, pessoas:[]}; p.d.funcoes.push(g); } const ns = lerNomes(i.valor); if (ns.length) g.pessoas = ns; }
    });
  });
  const resumo = (a, d) => !d ? '' : a.porConexao ? (conexoesTxt(d) || '—') : (d.funcoes||[]).filter(f => (f.pessoas||[]).length).map(f => (a.funcoes.length > 1 ? f.nome+': ' : '')+f.pessoas.join(', ')).join(' · ') || '—';
  const mudancas = [...plano.values()].map(p => { const a = areaInfo(p.d.area); const antes = resumo(a, p.x), depois = resumo(a, p.d);
    return {...p, a, antes, depois, status: !p.x || antes === '—' ? 'preencher' : antes === depois ? 'igual' : 'substituir'}; })
    .sort((u, v) => (u.d.data+cultos().findIndex(c => c.id===u.d.culto)+AREAS_IMPORT.indexOf(u.d.area)).localeCompare(v.d.data+cultos().findIndex(c => c.id===v.d.culto)+AREAS_IMPORT.indexOf(v.d.area)));
  return {mudancas, fora};
}
function formImportar(){
  abrir('<form><h2>Importar escala</h2><p class="meta" style="margin:0">Escolha um arquivo <b>Excel (.xlsx)</b>, <b>Word (.docx)</b>, <b>CSV</b> ou <b>PDF</b> com a escala. O painel reconhece as datas, o culto (manhã ou noite) e as áreas <b>Direção do culto</b> e <b>Super Kids</b> (nomes das conexões), <b>Louvor</b> e <b>Mídia</b> (nomes das pessoas).</p>'
    + '<label class="f" for="iArq">Arquivo</label><input class="inp" id="iArq" name="arq" type="file" required accept=".xlsx,.csv,.pdf,.docx">'
    + '<p class="hint">Se a linha não disser manhã ou noite, a escala vale para os dois cultos do dia. Nada é gravado antes da prévia.</p>'
    + '<div class="end"><button type="button" class="btn ghost" data-cancel>Cancelar</button><button type="submit" class="btn">Ler arquivo</button></div></form>',
  async fd => {
    const f = fd.get('arq'); if (!f || !f.size) { toast('Escolha um arquivo.'); return false; }
    let tabs; try { tabs = await lerArquivo(f); } catch(e){ console.warn(e); toast(e && e.message === 'doc' ? 'Esse é um Word antigo (.doc). Abra no Word e salve como .docx.' : e && e.message === 'formato' ? 'Use um arquivo .xlsx, .csv, .docx ou .pdf (no Excel antigo, salve como .xlsx).' : 'Não consegui ler esse arquivo.'); return false; }
    const {itens, ignorados} = interpretar(tabs);
    const {mudancas, fora} = await planejar(itens);
    setTimeout(() => previaImportar(f.name, mudancas, [...fora, ...ignorados.slice(0, 20).map(t => 'Linha não reconhecida: "'+t+'"')]), 0);
    return true;
  });
}
function previaImportar(arquivo, mudancas, avisos){
  const uteis = mudancas.filter(m => m.status !== 'igual'), iguais = mudancas.length - uteis.length;
  const ROT = {preencher:'preencher', substituir:'substituir'};
  const linhaM = (m, i) => '<label class="imp-l"><input type="checkbox" name="m" value="'+i+'" checked><span><b>'+esc(fmtCurto(m.d.data))+' · '+esc(cultoInfo(m.d.culto).nome)+' · '+esc(m.a.nome)+'</b> <span class="tag'+(m.status==='substituir'?' tag-sub':'')+'">'+ROT[m.status]+'</span><br>'+esc(m.depois)+(m.status==='substituir'?'<br><small class="meta">antes: '+esc(m.antes)+'</small>':'')+'</span></label>';
  abrir('<form><h2>Prévia da importação</h2><p class="meta" style="margin:0">Arquivo: '+esc(arquivo)+'</p>'
    + (uteis.length ? '<p style="margin:10px 0 6px">'+uteis.length+' escala'+(uteis.length>1?'s':'')+' para gravar'+(iguais?' · '+iguais+' já iguais (ficam como estão)':'')+'. Desmarque o que não quiser.</p><div class="imp-lista">'+uteis.map(linhaM).join('')+'</div>'
       : '<div class="notice" style="margin-top:12px">Nada novo para gravar'+(iguais?': as '+iguais+' escalas do arquivo já estão iguais no painel':'. Não encontrei datas e áreas que eu reconheça nesse arquivo')+'.</div>')
    + (avisos.length ? '<p style="margin:14px 0 4px"><b>Não reconhecido</b> (não será gravado):</p><ul class="imp-avisos">'+avisos.map(a => '<li>'+esc(a)+'</li>').join('')+'</ul>' : '')
    + '<div class="end"><button type="button" class="btn ghost" data-cancel>Cancelar</button>'+(uteis.length?'<button type="submit" class="btn">Confirmar importação</button>':'')+'</div></form>',
  async fd => {
    if (!uteis.length) return true;
    const escolhidas = fd.getAll('m').map(Number).map(i => uteis[i]); if (!escolhidas.length) { toast('Marque pelo menos uma escala.'); return false; }
    let ok = 0; try { await sb.rpc('notif_importacao_inicio'); } catch(e){}
    for (const m of escolhidas) { try { await ref('escalas', m.id).set({...m.d, atualizadoEm:new Date().toISOString()}); ok++; } catch(e){ console.warn(e); } }
    const meses = [...new Set(escolhidas.map(m => new Date(m.d.data+'T12:00:00').toLocaleDateString('pt-BR',{month:'long'})))].join(', ');
    try { await sb.rpc('notif_importacao_fim', {p_qtd:ok, p_meses:meses}); } catch(e){}
    await logar('editou', 'escala', 'Importou escala do arquivo '+arquivo+': '+ok+' escala'+(ok>1?'s':''), null, null);
    await RECARGA.escalas();
    toast(ok === escolhidas.length ? 'Importação concluída: '+ok+' escala'+(ok>1?'s':'')+' gravada'+(ok>1?'s':'')+'.' : 'Gravei '+ok+' de '+escolhidas.length+'. Tente de novo as que faltaram.');
    return true;
  });
}
document.addEventListener('click', e => { if (e.target.closest('[data-importar]') && isAdm()) formImportar(); });
if (window.__TABELAS) window.__importar = {lerArquivo, interpretar, planejar, lerData, lerRotulo, lerCulto}; // só no teste (banco simulado)

/* ---------- BACKUP (só administrador) ---------- */
const TABELAS_BACKUP = ['config','config_privada','pessoas','cadastros','pessoas_referencia','acessos','escalas','avisos','eventos','checkin_marcas','historico','chat'];
async function baixarBackup(btn){
  if (!isAdm()) return;
  const txt = btn.textContent; btn.textContent = 'Gerando…'; btn.disabled = true;
  try {
    await carregar(JSZIP); const zip = new window.JSZip(); const contagem = [];
    for (const tab of TABELAS_BACKUP) {
      const todas = [];
      for (let de = 0; ; de += 1000) { const r = await sb.from(tab).select('*').range(de, de + 999); if (r.error) throw r.error; todas.push(...(r.data||[])); if (!r.data || r.data.length < 1000) break; }
      zip.file(tab + '.json', JSON.stringify(todas, null, 2)); contagem.push(tab + ': ' + todas.length + ' registro' + (todas.length === 1 ? '' : 's'));
    }
    zip.file('LEIA-ME.txt', 'Backup do Painel da ' + ((S.cfg && S.cfg.igreja) || 'igreja') + '\nGerado em ' + fmtQuando(new Date().toISOString()) + ' por ' + nome(S.uid) + '\n\nUm arquivo .json por tabela do banco (Supabase):\n' + contagem.join('\n') + '\n\nContém dados pessoais (WhatsApp e e-mails). Guarde em lugar seguro.\n');
    await baixar('backup-painel-' + hoje() + '.zip', await zip.generateAsync({type:'blob'}));
    await logar('criou', 'config', 'Baixou o backup do banco de dados', null, null);
    toast('Backup baixado.');
  } catch(e){ console.warn(e); toast('Não foi possível gerar o backup agora.'); }
  finally { btn.textContent = txt; btn.disabled = false; }
}
document.addEventListener('click', e => { const b = e.target.closest('[data-backup]'); if (b) baixarBackup(b); });

/* ---------- AVISOS (avisos, agenda da semana e eventos) ---------- */
const dLin = d => { const x = new Date(d+'T12:00:00'); return '<span class="ld"><b>'+String(x.getDate()).padStart(2,'0')+'/'+String(x.getMonth()+1).padStart(2,'0')+'</b>'+esc(x.toLocaleDateString('pt-BR',{weekday:'short'}).replace('.',''))+'</span>'; };
// Listas compactas (só o título); tocar abre o aviso ou o evento completo, com a imagem.
const linhaAviso = a => '<button class="li li-aviso" data-abrir="av|'+esc(a.id)+'"><span class="lt">'+esc(a.titulo)+'</span><span class="lh"></span><span class="la" aria-hidden="true">›</span></button>';
const linhaEvento = ev => '<button class="li" data-abrir="ev|'+esc(ev.id)+'">'+dLin(ev.data)+'<span class="lt">'+esc(ev.titulo)+'</span><span class="lh">'+esc(ev.hora||'')+'</span><span class="la" aria-hidden="true">›</span></button>';
document.addEventListener('click', e => { const b = e.target.closest('[data-pres-ev]'); if (!b || !isAdm()) return;
  PR.lista = b.dataset.presEv; PR.ok = false; PR.linhas = {}; PR.busca = ''; PR.dia = null; prCarregar();
  const d = $('#dlg'); if (d && d.open) d.close(); S.tab = 'checkin'; history.replaceState(null, '', '#checkin'); renderTabs(); render(); window.scrollTo(0,0); });
function abrirItem(tipo, id){
  let corpo = '';
  if (tipo === 'av') { const a = S.avisos.find(x => x.id === id); if (!a) return; const pode = isAdm() || (temAvisos() && !!S.uid && a.autor===S.uid);
    const quem = a.autor && (S.pessoas[a.autor] || S.names[a.autor]) ? nome(a.autor) : '';
    corpo = imgTag(a.img,'banner')+'<h2>'+esc(a.titulo)+' <span class="tag">'+esc(a.fixoFim?'Fixo':(a.conexao?conexaoNome(a.conexao):'Geral'))+'</span></h2>'
      + (quem ? '<div class="meta">'+esc(quem)+'</div>' : '')+'<p class="txt-full">'+linkify(a.texto)+'</p>'+btnLink(a.link)+btnLinks(a.botoes)
      + (pode?'<div class="bar" style="margin:10px 0 0"><button type="button" class="link" data-edit-aviso="'+esc(a.id)+'">Editar</button><button type="button" class="link" data-del-aviso="'+esc(a.id)+'">Excluir</button></div>':'');
  } else { const ev = S.eventos.find(x => x.id === id); if (!ev) return; const d = new Date(ev.data+'T12:00:00'); const pode = isAdm() || (temAvisos() && !!S.uid && ev.autor===S.uid);
    corpo = imgTag(ev.img,'banner')+'<div class="ev"><div class="date"><b>'+d.getDate()+'</b>'+esc(d.toLocaleDateString('pt-BR',{month:'short'}).replace('.',''))+'</div><div>'
      + '<h2>'+esc(ev.titulo)+'</h2><div class="meta">'+esc(d.toLocaleDateString('pt-BR',{weekday:'long'}))+(ev.hora?' · '+esc(ev.hora):'')+(ev.local?' · '+esc(ev.local):'')+'</div>'
      + (ev.descricao?'<p class="txt-full">'+linkify(ev.descricao)+'</p>':'')+btnLink(ev.link)+btnZap(ev.contatos)
      + (isAdm() && ev.checkinParticipantes ? '<div class="bar" style="margin:10px 0 0"><button type="button" class="btn ghost small" data-pres-ev="'+esc(ev.id)+'">👥 Participantes ›</button></div>' : '')
      + (pode?'<div class="bar" style="margin:8px 0 0"><button type="button" class="link" data-edit-evento="'+esc(ev.id)+'">Editar</button><button type="button" class="link" data-del-evento="'+esc(ev.id)+'">Excluir</button></div>':'')+'</div></div>';
  }
  abrir('<form class="item-aberto">'+corpo+'<div class="end"><button type="button" class="btn ghost" data-cancel>Fechar</button></div></form>', async () => true);
}
document.addEventListener('click', e => { const b = e.target.closest('[data-abrir]'); if (!b) return; const [t, id] = b.dataset.abrir.split('|'); abrirItem(t, id); });
// A agenda da semana fica na tabela de avisos com tipo "semana" (mesma permissão Avisos/Eventos).
// soSiteAntigo: aviso que só o endereço antigo (Netlify, parado na versão de 28/10) mostra, mandando para o link novo.
const avisosComuns = () => S.avisos.filter(a => a.tipo !== 'semana' && !a.soSiteAntigo);
const semanas = () => S.avisos.filter(a => a.tipo === 'semana' && (a.ate || '') >= hoje() && (a.itens||[]).some(i => i.data >= hoje())).sort((x, y) => (x.de || '').localeCompare(y.de || ''));
const periodoSemana = w => dataBR(w.de).slice(0,5) + ' a ' + dataBR(w.ate).slice(0,5);
const diaSemana = d => new Date(d+'T12:00:00').toLocaleDateString('pt-BR', {weekday:'long'});
function cardSemana(w){
  const pode = isAdm() || (temAvisos() && !!S.uid && w.autor === S.uid);
  const dias = [...new Set((w.itens||[]).map(i => i.data))].filter(d => d >= hoje()).sort();
  return '<article class="card semana" id="sem-'+esc(w.id)+'"><h3>'+esc(w.titulo || 'Agenda da semana')+'<span class="tag">'+esc(periodoSemana(w))+'</span></h3>'
    + dias.map(d => '<div class="sem-dia'+(d === hoje() ? ' hoje' : '')+'"><div class="sem-d"><b>'+esc(diaSemana(d).slice(0,3).toUpperCase())+'</b>'+esc(dataBR(d).slice(0,5))+'</div><div class="sem-l">'
      + w.itens.filter(i => i.data === d).map(i => '<div class="sem-i"><b>'+esc(i.titulo)+'</b><span class="meta">'+[i.hora, i.local].filter(Boolean).map(esc).join(' · ')+'</span></div>').join('') + '</div></div>').join('')
    + (w.texto ? txtLongo(w.texto) : '')
    + (podeExportar() ? '<div class="bar" style="margin:12px 0 0"><button class="btn small" data-sem-img="'+esc(w.id)+'">🖼️ Gerar imagem</button><button class="btn ghost small" data-sem-txt="'+esc(w.id)+'">📋 Copiar textos</button>'+(temAvisos() ? '<button class="btn ghost small" data-sem-canva="'+esc(w.id)+'">🎨 Abrir no Canva</button>' : '')+'</div>' : '')
    + (pode ? '<div class="bar" style="margin:10px 0 0"><button class="link" data-edit-semana="'+esc(w.id)+'">Editar</button><button class="link" data-del-aviso="'+esc(w.id)+'">Excluir</button></div>' : '') + '</article>';
}
// Na Início: o que ainda falta acontecer na semana atual (ou a próxima semana já publicada).
function blocoSemanaInicio(dLin){
  const w = semanas()[0]; if (!w) return '';
  const itens = (w.itens||[]).filter(i => i.data >= hoje()); if (!itens.length) return '';
  return '<h2 class="section-title">Agenda da semana <small class="meta">'+esc(periodoSemana(w))+'</small></h2><div class="card lst">'
    + itens.map(i => '<button class="li" data-ir="avisos|sem-'+esc(w.id)+'">'+dLin(i.data)+'<span class="lt">'+esc(i.titulo)+'</span><span class="lh">'+esc(i.hora||'')+'</span><span class="la" aria-hidden="true">›</span></button>').join('') + '</div>';
}
function viewAvisos(){
  const nav = '<div class="chips sec-nav"><button class="chip" data-sec="sec-avisos">Avisos</button><button class="chip" data-sec="sec-semana">Agenda da semana</button><button class="chip" data-sec="sec-eventos">Eventos</button></div>';
  const titulo = (id, t, btn) => '<div class="bar" id="'+id+'"><h2 style="font-size:22px">'+t+'</h2><span style="flex:1"></span>'+(temAvisos() ? btn : '')+'</div>';
  const lista = [...avisosComuns()].sort((x, y) => (x.fixoFim||0) - (y.fixoFim||0));
  let h = nav + titulo('sec-avisos', 'Avisos', '<button class="btn" data-novo-aviso>+ Novo aviso</button>');
  h += lista.length ? '<div class="card lst">' + lista.map(linhaAviso).join('') + '</div>'
    : '<div class="empty">Nenhum aviso publicado ainda.</div>';
  h += titulo('sec-semana', 'Agenda da semana', '<button class="btn" data-nova-semana>+ Agenda da semana</button>');
  h += semanas().length ? semanas().map(cardSemana).join('') : '<div class="empty">A agenda desta semana ainda não foi publicada.</div>';
  h += titulo('sec-eventos', 'Eventos', '<button class="btn" data-novo-evento>+ Novo evento</button>') + viewEventos();
  return h;
}
document.addEventListener('click', e => { const b = e.target.closest('[data-sec]'); if (!b) return; const el = document.getElementById(b.dataset.sec); if (el) el.scrollIntoView({behavior:'smooth', block:'start'}); });
// Itens: um por linha, "dd/mm | Nome | horário | local".
const lerItensSemana = (txt, de) => String(txt||'').split('\n').map(l => l.trim()).filter(Boolean).map(l => {
  const [d, titulo, hora, local] = l.split('|').map(x => x.trim()); const m = String(d||'').match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
  if (!m || !titulo) return null;
  let ano = m[3] ? (m[3].length === 2 ? '20'+m[3] : m[3]) : de.slice(0,4); if (!m[3] && Number(m[2]) < Number(de.slice(5,7))) ano = String(Number(ano)+1);
  return {data: ano+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0'), titulo, hora: hora||'', local: local||''};
});
function formSemana(w){
  if (!w) setTimeout(() => { const t = $('#sI'); if (t && !t.value.trim()) semPuxar(); }, 0);
  const seg = (() => { const d = new Date(hoje()+'T12:00:00'); d.setDate(d.getDate() - ((d.getDay()+6)%7)); return isoLocal(d); })();
  const de = w ? w.de : seg, ate = w ? w.ate : somaDias(seg, 6);
  abrir('<form><h2>'+(w?'Editar agenda da semana':'Nova agenda da semana')+'</h2>'
    + '<div class="row"><div><label class="f" for="sDe">De</label><input class="inp" id="sDe" type="date" name="de" required value="'+esc(de)+'"></div><div><label class="f" for="sAte">Até</label><input class="inp" id="sAte" type="date" name="ate" required value="'+esc(ate)+'"></div></div>'
    + '<label class="f" for="sI">Programação</label><textarea class="inp" id="sI" name="itens" required style="min-height:180px" placeholder="26/10 | Conexão Shalom | 20h00 | Nos lares&#10;27/10 | Ensaio do coro | 19h30 | Auditório">'+esc(w?(w.itens||[]).map(i => [dataBR(i.data).slice(0,5), i.titulo, i.hora, i.local].join(' | ')).join('\n'):'')+'</textarea>'
    + '<div class="hint">Uma atividade por linha: <b>data | nome | horário | local</b>. Horário e local são opcionais.</div>'
    + '<div class="bar" style="margin:6px 0 0"><button type="button" class="btn ghost small" data-sem-puxar>⚡ Puxar cultos e eventos do período</button></div>'
    + '<label class="f" for="sX">Observação (opcional)</label><textarea class="inp" id="sX" name="texto" style="min-height:60px">'+esc(w?w.texto||'':'')+'</textarea>'
    + '<div class="end"><button type="button" class="btn ghost" data-cancel>Cancelar</button><button type="submit" class="btn">Publicar agenda</button></div></form>',
  async fd => {
    const de = String(fd.get('de')), ate = String(fd.get('ate')); if (ate < de) { toast('A data "Até" precisa vir depois de "De".'); return false; }
    const linhasTxt = String(fd.get('itens')||'').split('\n').filter(l => l.trim()); const itens = lerItensSemana(fd.get('itens'), de);
    const ruins = linhasTxt.length - itens.filter(Boolean).length;
    if (ruins) { toast(ruins+' linha'+(ruins>1?'s':'')+' fora do formato "dd/mm | nome | horário | local".'); return false; }
    const data = {tipo:'semana', titulo:'Agenda da semana', de, ate, itens: itens.sort((x, y) => x.data.localeCompare(y.data)), texto:String(fd.get('texto')||'').trim(), img:'',
      fixoFim:0, criadoEm: w ? w.criadoEm : new Date().toISOString(), atualizadoEm:new Date().toISOString()};
    const ok = await salvar(ref('avisos', w ? w.id : 'semana-'+de), data, {acao:w?'editou':'criou', tipo:'aviso', resumo:'Agenda da semana '+periodoSemana(data), antes:w?semId(w):null});
    if (ok) { toast(w?'Agenda atualizada':'Agenda da semana publicada'); await carregarAvisos(); } return ok;
  });
}
document.addEventListener('click', e => { const t = e.target.closest('button'); if (!t) return;
  if ('novaSemana' in t.dataset && temAvisos()) formSemana();
  if (t.dataset.editSemana) formSemana(S.avisos.find(a => a.id === t.dataset.editSemana)); });

/* ---------- AGENDA DA SEMANA: puxar da agenda, gerar imagem, copiar textos, abrir no Canva ---------- */
const CANVA_AGENDA_PADRAO = 'https://canva.link/2cztddxh5lrbjlr';
const horaBR = h => String(h||'').replace(/^(\d{1,2}):(\d{2})$/, (m, a, b) => Number(a)+'h'+(b === '00' ? '' : b));
// Cultos (domingos e cultos extras da escala) e eventos do período, no formato "dd/mm | nome | horário | local".
const recorrentes = () => (S.cfg && Array.isArray(S.cfg.recorrentes) && S.cfg.recorrentes) || [];
function semItensAuto(de, ate){
  const it = [];
  // Atividades fixas (Ajustes → "Atividades fixas da semana"), ex.: todo domingo, Acompanhamento Inicial às 17h.
  for (let d = de; d <= ate; d = somaDias(d, 1)) { const dw = new Date(d+'T12:00:00').getDay();
    recorrentes().filter(r => r.dia === dw).forEach(r => it.push({data:d, titulo:r.titulo, hora:r.hora, local:r.local})); }
  listaCultos(de, ate, (S.prox || []).filter(x => x.data >= de && x.data <= ate)).forEach(c => { const ci = cultoInfo(c.culto, c.data, S.prox);
    it.push({data:c.data, titulo: ci.especial ? ci.nome : 'Culto da '+String(ci.base).toLowerCase(), hora: horaBR(ci.hora), local:'Família Alcançar'}); });
  S.eventos.forEach(e => { const ds = [...new Set([e.data, ...(e.dias || [])])].filter(d => d && d >= de && d <= ate);
    ds.forEach(d => { if (it.some(i => i.data === d && nrmT(e.titulo).startsWith(nrmT(i.titulo)))) return; it.push({data:d, titulo:e.titulo, hora:horaBR(e.hora), local:e.local || ''}); }); });
  return it.sort((a, b) => a.data.localeCompare(b.data) || String(a.hora).localeCompare(String(b.hora), 'pt-BR', {numeric:true}));
}
function semPuxar(){ const f = $('#dlgBody form'); if (!f) return; const de = f.de.value, ate = f.ate.value; if (!de || !ate) return;
  const it = semItensAuto(de, ate); f.itens.value = it.map(i => [dataBR(i.data).slice(0,5), i.titulo, i.hora, i.local].join(' | ')).join('\n');
  toast(it.length ? 'Puxei '+it.length+' atividade'+(it.length>1?'s':'')+'. Confira, ajuste e publique.' : 'Não achei cultos nem eventos nesse período.'); }
const semDiaNome = d => new Date(d+'T12:00:00').toLocaleDateString('pt-BR', {weekday:'long'}).replace('-feira', '');
function semTexto(w){
  const dias = [...new Set((w.itens||[]).map(i => i.data))].sort();
  return ['*AGENDA DA SEMANA*', '_'+periodoSemana(w)+'_', '', ...dias.flatMap(d => ['📅 *'+maiusc1(semDiaNome(d))+' · '+dataBR(d).slice(0,5)+'*',
    ...w.itens.filter(i => i.data === d).map(i => '• '+i.titulo+(i.hora ? ' · '+i.hora : '')+(i.local ? ' · '+i.local : '')), '']),
    ...(w.texto ? [w.texto, ''] : []), '*Refaça tua história.* 💛 Família Alcançar'].join('\n');
}
async function semImagem(w){
  await (document.fonts ? document.fonts.ready : Promise.resolve());
  const W = 1080, P = 70, cv = document.createElement('canvas'), ctx = cv.getContext('2d');
  const F = (wt, px, fam) => wt+' '+px+'px '+(fam || 'Figtree')+', Arial, sans-serif';
  const CORES = ['#1E88E5', '#FFC61A', '#3DAA35', '#F47216'];
  const quebrar = (t, max, font) => { ctx.font = font; const out = []; let l = ''; String(t).split(' ').forEach(p => { const n = l ? l+' '+p : p; if (ctx.measureText(n).width > max && l) { out.push(l); l = p; } else l = n; }); if (l) out.push(l); return out; };
  const dias = [...new Set((w.itens||[]).map(i => i.data))].sort();
  const XT = P + 190, MAXT = W - XT - P;
  const plano = dias.map(d => ({d, itens: w.itens.filter(i => i.data === d).map(i => ({t: quebrar(i.titulo, MAXT, F(700, 36)), m: [i.hora, i.local].filter(Boolean).join(' · ')}))}));
  const altDia = x => Math.max(120, 28 + x.itens.reduce((s, i) => s + i.t.length*44 + (i.m ? 40 : 0) + 18, 0));
  let H = 330 + plano.reduce((s, x) => s + altDia(x) + 20, 0) + (w.texto ? 40 + quebrar(w.texto, W - 2*P, F(500, 28)).length*38 : 0) + 150;
  H = Math.max(H, 1350); cv.width = W; cv.height = H;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  CORES.forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(i*W/4, 0, W/4, 12); ctx.fillRect(i*W/4, H-12, W/4, 12); });
  try { const img = new Image(); img.src = 'logo.webp'; await img.decode(); const s = 150 / Math.max(img.width, img.height); ctx.drawImage(img, W - P - img.width*s, 50, img.width*s, img.height*s); } catch(e){}
  ctx.textAlign = 'left'; ctx.fillStyle = '#fff'; ctx.font = F(800, 78, 'Bricolage Grotesque'); ctx.fillText('AGENDA', P, 140); ctx.fillText('DA SEMANA', P, 222);
  ctx.font = F(600, 32); const per = periodoSemana(w); const pw = ctx.measureText(per).width + 44;
  ctx.fillStyle = '#FFC61A'; ctx.beginPath(); ctx.roundRect(P, 250, pw, 54, 27); ctx.fill(); ctx.fillStyle = '#0b0b0b'; ctx.fillText(per, P + 22, 288);
  let y = 340;
  plano.forEach((x, k) => { const h = altDia(x), cor = CORES[k % 4];
    ctx.fillStyle = '#141414'; ctx.strokeStyle = '#2a2a2a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(P, y, W - 2*P, h, 26); ctx.fill(); ctx.stroke();
    ctx.fillStyle = cor; ctx.beginPath(); ctx.roundRect(P + 18, y + 18, 140, h - 36, 18); ctx.fill();
    const escuro = cor === '#FFC61A'; ctx.fillStyle = escuro ? '#0b0b0b' : '#fff'; ctx.textAlign = 'center';
    ctx.font = F(800, 30, 'Bricolage Grotesque'); ctx.fillText(semDiaNome(x.d).slice(0,3).toUpperCase(), P + 88, y + h/2 - 6);
    ctx.font = F(600, 30); ctx.fillText(dataBR(x.d).slice(0,5), P + 88, y + h/2 + 32);
    ctx.textAlign = 'left'; let yy = y + 28;
    x.itens.forEach(i => { i.t.forEach(l => { yy += 44; ctx.font = F(700, 36); ctx.fillStyle = '#fff'; ctx.fillText(l, XT, yy); });
      if (i.m) { yy += 40; ctx.font = F(500, 28); ctx.fillStyle = '#bdbdbd'; ctx.fillText(i.m, XT, yy); } yy += 18; });
    y += h + 20; });
  if (w.texto) { y += 20; ctx.font = F(500, 28); ctx.fillStyle = '#d0d0d0'; quebrar(w.texto, W - 2*P, F(500, 28)).forEach(l => { y += 38; ctx.fillText(l, P, y); }); }
  // Slogan da igreja, como no site: "REFAÇA TUA" + "HISTÓRIA" na faixa amarela.
  { ctx.font = F(800, 38, 'Bricolage Grotesque'); const a = 'REFAÇA TUA ', b = 'HISTÓRIA', wa = ctx.measureText(a).width, wb = ctx.measureText(b).width, x0 = W/2 - (wa + wb + 24)/2, yb = H - 92;
    ctx.textAlign = 'left'; ctx.fillStyle = '#fff'; ctx.fillText(a, x0, yb);
    ctx.fillStyle = '#FFC61A'; ctx.beginPath(); ctx.roundRect(x0 + wa, yb - 38, wb + 24, 50, 10); ctx.fill();
    ctx.fillStyle = '#0b0b0b'; ctx.fillText(b, x0 + wa + 12, yb); ctx.textAlign = 'center'; }
  ctx.font = F(500, 24); ctx.fillStyle = '#9a9a9a'; ctx.fillText('Família Alcançar · Atibaia/SP', W/2, H - 54);
  return new Promise(ok => cv.toBlob(ok, 'image/png'));
}
async function semCompartilharImg(w, b){
  const t0 = b.textContent; b.disabled = true; b.textContent = 'Gerando…';
  try { const blob = await semImagem(w), arq = 'agenda-semana-'+w.de+'.png', file = new File([blob], arq, {type:'image/png'});
    if (navigator.canShare && navigator.canShare({files:[file]})) { try { await navigator.share({files:[file], title:'Agenda da semana'}); return; } catch(e){ if (e && e.name === 'AbortError') return; } }
    await baixar(arq, blob);
  } catch(e){ console.warn(e); toast('Não foi possível gerar a imagem agora.'); }
  finally { b.disabled = false; b.textContent = t0; }
}
async function semCopiar(t){ try { await navigator.clipboard.writeText(t); return true; } catch(e){ return false; } }
document.addEventListener('click', async e => { const b = e.target.closest('button'); if (!b) return;
  if ('semPuxar' in b.dataset) { semPuxar(); return; }
  const id = b.dataset.semImg || b.dataset.semTxt || b.dataset.semCanva; if (!id) return; const w = S.avisos.find(a => a.id === id); if (!w) return;
  if (b.dataset.semImg) return semCompartilharImg(w, b);
  const t = semTexto(w);
  if (b.dataset.semTxt) { if (await semCopiar(t)) toast('Agenda copiada. Cole no WhatsApp.'); else abrir('<form><h2>Agenda da semana</h2><textarea class="inp" readonly style="min-height:320px">'+esc(t)+'</textarea><div class="end"><button type="button" class="btn ghost" data-cancel>Fechar</button></div></form>', async () => true); return; }
  const link = (S.cfg && S.cfg.canvaAgenda) || CANVA_AGENDA_PADRAO; const ok = await semCopiar(t);
  toast(ok ? 'Textos copiados. No Canva, cole nos campos do modelo.' : 'Abrindo o modelo no Canva.'); window.open(link, '_blank', 'noopener');
});
function formAviso(a){
  const alvo = [{id:'',nome:'Geral (todas)'}, ...conexoes().filter(c=>podeConexao(c.id))];
  abrir('<form><h2>'+(a?'Editar aviso':'Novo aviso')+'</h2><label class="f" for="aT">Título</label><input class="inp" id="aT" name="titulo" required maxlength="120" value="'+esc(a?a.titulo:'')+'">'
    + '<label class="f" for="aC">Para quem</label><select class="inp" id="aC" name="conexao">'+opts(alvo, a?a.conexao||'':'')+'</select>'
    + '<label class="f" for="aX">Mensagem</label><textarea class="inp" id="aX" name="texto" required>'+esc(a?a.texto:'')+'</textarea>'
    + '<label class="f" for="aL">Link de inscrição (opcional)</label><input class="inp" id="aL" name="link" type="url" placeholder="https://" value="'+esc(a?a.link||'':'')+'">' + campoImg(a)
    + '<div class="end"><button type="button" class="btn ghost" data-cancel>Cancelar</button><button type="submit" class="btn">Publicar aviso</button></div></form>',
  async fd => {
    const data = {titulo:String(fd.get('titulo')).trim(), texto:String(fd.get('texto')).trim(), link:String(fd.get('link')||'').trim(), conexao:fd.get('conexao')||null, img: await lerImg(fd, a),
      botoes: (a&&a.botoes)||undefined, fixoFim: (a&&a.fixoFim)||0, criadoEm: a?a.criadoEm:new Date().toISOString(), atualizadoEm:new Date().toISOString()};
    const ok = await salvar(ref('avisos', a ? a.id : novoId('av')), data, {acao:a?'editou':'criou', tipo:'aviso', resumo:data.titulo, antes:a?semId(a):null});
    if (ok) { toast(a?'Aviso atualizado':'Aviso publicado'); await carregarAvisos(); } return ok;
  });
}

/* ---------- EVENTOS ---------- */
function viewEventos(){
  const prox = S.eventos.filter(e => (e.dataFim || e.data) >= hoje());
  if (!prox.length) return '<div class="empty">Nenhum evento marcado daqui para frente.</div>';
  return '<div class="card lst">' + prox.map(linhaEvento).join('') + '</div>';
}
function formEvento(ev){
  abrir('<form><h2>'+(ev?'Editar evento':'Novo evento')+'</h2><label class="f" for="eT">Nome do evento</label><input class="inp" id="eT" name="titulo" required maxlength="120" value="'+esc(ev?ev.titulo:'')+'">'
    + '<div class="row"><div><label class="f" for="eD">Data</label><input class="inp" id="eD" type="date" name="data" required value="'+esc(ev?ev.data:hoje())+'"></div><div><label class="f" for="eH">Horário</label><input class="inp" id="eH" type="time" name="hora" value="'+esc(ev?ev.hora||'':'')+'"></div></div>'
    + '<label class="f" for="eL">Local</label><input class="inp" id="eL" name="local" value="'+esc(ev?ev.local||'':'')+'">'
    + '<label class="f" for="eX">Detalhes (opcional)</label><textarea class="inp" id="eX" name="descricao">'+esc(ev?ev.descricao||'':'')+'</textarea>'
    + '<label class="f" for="eLk">Link de inscrição (opcional)</label><input class="inp" id="eLk" name="link" type="url" placeholder="https://" value="'+esc(ev?ev.link||'':'')+'">' + campoImg(ev)
    + '<label class="f" for="eZ">Contatos no WhatsApp (opcional)</label><textarea class="inp" id="eZ" name="contatos" style="min-height:70px" placeholder="Nome | +55 11 99999-9999">'+esc(ev&&ev.contatos?ev.contatos.map(c=>c.nome+' | '+c.tel).join('\n'):'')+'</textarea><div class="hint">Um por linha, no formato Nome | número com DDD.</div>'
    + '<div class="end"><button type="button" class="btn ghost" data-cancel>Cancelar</button><button type="submit" class="btn">Salvar evento</button></div></form>',
  async fd => {
    const data = {titulo:String(fd.get('titulo')).trim(), data:fd.get('data'), hora:fd.get('hora')||'', local:String(fd.get('local')||'').trim(), descricao:String(fd.get('descricao')||'').trim(), link:String(fd.get('link')||'').trim(),
      contatos: String(fd.get('contatos')||'').split('\n').map(l => { const [n,t] = l.split('|').map(s=>s.trim()); return n && t ? {nome:n, tel:t} : null; }).filter(Boolean),
      img: await lerImg(fd, ev), atualizadoEm:new Date().toISOString()};
    const ok = await salvar(ref('eventos', ev ? ev.id : novoId('ev')), data, {acao:ev?'editou':'criou', tipo:'evento', resumo:data.titulo+' · '+fmtCurto(data.data), antes:ev?semId(ev):null});
    if (ok) { toast(ev?'Evento atualizado':'Evento salvo'); await carregarEventos(); } return ok;
  });
}
document.addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return;
  if ('novoAviso' in t.dataset && temAvisos()) formAviso();
  if (t.dataset.editAviso) formAviso(S.avisos.find(a=>a.id===t.dataset.editAviso));
  if ((t.dataset.delAviso || t.dataset.delEvento) && $('#dlg').open) $('#dlg').close();
  if (t.dataset.delAviso) { const a=S.avisos.find(x=>x.id===t.dataset.delAviso); if (a && await confirmar('Excluir o aviso “'+a.titulo+'”?')) { if (await excluir(ref('avisos', a.id), semId(a), 'aviso', a.titulo)) { toast('Aviso excluído'); await carregarAvisos(); render(); } } }
  if ('novoEvento' in t.dataset && temAvisos()) formEvento();
  if (t.dataset.editEvento) formEvento(S.eventos.find(a=>a.id===t.dataset.editEvento));
  if (t.dataset.delEvento) { const ev=S.eventos.find(x=>x.id===t.dataset.delEvento); if (ev && await confirmar('Excluir o evento “'+ev.titulo+'”?')) { if (await excluir(ref('eventos', ev.id), semId(ev), 'evento', ev.titulo)) { toast('Evento excluído'); await carregarEventos(); render(); } } }
});

/* ---------- HISTÓRICO ---------- */
let histCache = null, histCarregando = false, histTipo = 'todos';
function viewHistorico(){
  if (!isAdm()) return '<div class="empty">Só administradores acessam o histórico.</div>';
  const tipos = [{id:'todos',nome:'Tudo'},{id:'escala',nome:'Escalas'},{id:'aviso',nome:'Avisos'},{id:'evento',nome:'Agenda'},{id:'config',nome:'Ajustes e pessoas'},{id:'checklist',nome:'Checklist da Mídia'},{id:'quadro',nome:'Quadro da Mídia'}];
  const top = '<div class="bar"><h2 style="font-size:22px">Histórico de alterações</h2><span style="flex:1"></span><button class="btn ghost small" data-hist-reload>Atualizar</button><button class="btn ghost small" data-hist-csv>Baixar</button></div>'
    + '<div class="chips">'+tipos.map(t=>'<button class="chip" data-hist-tipo="'+t.id+'" aria-pressed="'+(histTipo===t.id)+'">'+t.nome+'</button>').join('')+'</div>';
  if (!histCache) return top + '<div class="empty">Carregando histórico…</div>';
  const itens = histCache.filter(l => histTipo==='todos' || l.tipo===histTipo);
  if (!itens.length) return top + '<div class="empty">Nenhuma alteração registrada ainda.</div>';
  return top + '<div class="card">' + itens.slice(0,300).map(l => '<div class="log"><b>'+esc(quemFez(l))+'</b> <span class="act-'+esc(l.acao)+'">'+esc(l.acao)+'</span> '+esc(l.tipo)+': '+esc(l.resumo)
    + '<div class="diff">'+esc(fmtQuando(l.em))+(l.acao==='editou'?' · '+esc(diff(l.antes,l.depois)):'')+'</div></div>').join('') + '</div>';
}
const quemFez = l => l.por && (S.pessoas[l.por] || S.names[l.por]) ? nome(l.por) : (l.por_nome || (l.por ? 'Alguém' : 'Sistema'));
const fmtFuncoes = fs => (fs||[]).map(f => f.nome+': '+((f.pessoas||[]).join(', ')||'—')).join('; ');
function diff(a,b){
  if (!a||!b) return '';
  const nomes = {data:'data',culto:'culto',conexao:'conexão',conexoes:'conexões',funcoes:'equipe',pessoas:'pessoas',obs:'obs',titulo:'título',texto:'mensagem',hora:'horário',local:'local',descricao:'detalhes'};
  const out = [];
  for (const k of Object.keys(nomes)) { const x = JSON.stringify(a[k]??''), y = JSON.stringify(b[k]??''); if (x!==y) out.push(nomes[k]+': '+fmtV(k,a[k])+' → '+fmtV(k,b[k])); }
  return out.join(' | ') || 'sem mudança visível';
}
const fmtV = (k,v) => k==='funcoes' ? fmtFuncoes(v) : k==='conexao' ? (conexaoNome(v)||'—') : k==='conexoes' ? ((v||[]).map(conexaoNome).join(', ')||'—') : Array.isArray(v) ? v.join(', ') : (v==null||v==='' ? '—' : String(v));
async function carregarHistorico(force){
  if ((histCache && !force) || histCarregando) return; histCarregando = true;
  try {
    const r = await sb.from('historico').select('*').order('em', {ascending:false}).limit(600);
    if (r.error) throw r.error;
    histCache = r.data || [];
  } catch(e){ console.warn(e); histCache = histCache || []; }
  finally { histCarregando = false; }
  if (S.tab==='historico') $('#view').innerHTML = viewHistorico();
}
document.addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.histTipo) { histTipo = t.dataset.histTipo; render(); }
  if ('histReload' in t.dataset) { histCache = null; render(); carregarHistorico(true); }
  if ('histCsv' in t.dataset && histCache) {
    const q = v => '"'+String(v??'').replace(/"/g,'""')+'"';
    const lines = [['Quando','Quem','Ação','Tipo','Item','Mudanças'].map(q).join(';'), ...histCache.map(l => [fmtQuando(l.em), quemFez(l), l.acao, l.tipo, l.resumo, l.acao==='editou'?diff(l.antes,l.depois):''].map(q).join(';'))];
    baixar('historico-painel.csv', '﻿'+lines.join('\r\n'));
  }
});

/* ---------- AJUDA / TUTORIAL ---------- */
const passo = (titulo, itens, aberto) => '<details class="card tut"'+(aberto?' open':'')+'><summary><span>'+titulo+'</span><span class="chev" aria-hidden="true">›</span></summary><ol>'+itens.map(i => '<li>'+i+'</li>').join('')+'</ol></details>';
function viewAjuda(){
  const p = pessoaDe(S.uid); const lid = minhas().length > 0;
  const voce = !S.uid ? 'Visitante: você pode ver tudo sem entrar. Para preencher a escala da sua conexão, toque em <b>Entrar</b> e depois faça seu cadastro (passo 3).'
    : isAdm() ? 'Administrador: você pode fazer tudo no painel.' : lid ? PAPEIS[p.papel]+' da conexão '+esc(conexaoNome(p.conexao))+': você preenche a Direção do culto e o Super Kids nos dias da sua conexão.' : (p && PAPEIS[p.papel] ? PAPEIS[p.papel]+': você vê as escalas e quem está escalado'+(p.midia ? ', e marca o Checklist da Mídia da sua função' : '')+'.' : 'Consulta: você pode ver tudo. Para ver quem está escalado, faça seu cadastro (passo 3).');
  let h = cardCadastro() + cardPush(true) + '<h2 class="section-title" style="margin-top:0">Como usar o painel</h2><div class="notice"><b>Seu acesso hoje</b><br>'+voce+'</div>';
  h += passo('1. Primeiros passos', ['Para só consultar a escala, os avisos e a agenda, <b>não precisa entrar</b>: é só abrir o link.', 'Para preencher a escala, publicar avisos, fazer check-in ou usar o bate-papo, toque em <b>Entrar</b>, no topo da tela.', 'O jeito mais fácil é <b>Continuar com Google</b> (quem tem Gmail). Ou entre com e-mail e senha: na primeira vez, toque em <b>Criar conta</b> e confirme pelo link que chega no e-mail.', 'Esqueceu a senha? Toque em <b>Esqueci minha senha</b> e siga o link que chega no e-mail.', 'Neste aparelho, você continua conectado. Para sair, toque em <b>Sair</b>, embaixo do seu nome.', 'Para ter um atalho no celular: no iPhone, toque em Compartilhar e depois em <b>Adicionar à Tela de Início</b>. No Android, toque no menu ⋮ e depois em <b>Adicionar à tela inicial</b>.', 'Este tutorial fica sempre no botão <b>❓ Como usar</b>, no topo da tela.'], true);
  h += passo('2. Tela inicial', ['No cartão grande fica o <b>próximo domingo</b>, com o culto da manhã (amarelo) e o da noite (azul).', 'Toque numa área, como Direção do culto ou Louvor, para ver quem está escalado em cada função.', 'Logo abaixo vem o domingo seguinte, em <b>Em seguida</b>.', 'Depois vêm a <b>Agenda</b> e os <b>Avisos</b>. Toque em um item para ver os detalhes. Os botões amarelos levam para a inscrição e os verdes abrem o WhatsApp de quem organiza.', 'No final ficam o Instagram, o YouTube e o endereço da igreja.']);
  h += passo('3. Fazer seu cadastro (líder, auxiliar ou organização)', ['Toque em <b>Entrar</b> e entre com o seu e-mail.', 'Na tela inicial, preencha o cartão <b>É líder, auxiliar ou da organização da conexão?</b>', 'Coloque seu nome completo, o WhatsApp com DDD, a sua conexão e a sua função.', 'Toque em <b>Enviar cadastro</b> e depois em <b>Avisar o administrador pelo WhatsApp</b>.', 'Depois de enviado, a conexão só pode ser trocada por um administrador.', 'Quem só vai consultar não precisa se cadastrar.']);
  h += passo('4. Ver a escala', ['Toque na aba <b>Escala</b>, embaixo.', 'Cada linha é um culto: a data fica à esquerda, com manhã ou noite logo abaixo.', 'As colunas são as áreas: Direção do culto, Super Kids, Mídia, Staff, Ministração e Louvor. No celular, deslize a tabela para o lado.', 'Toque em qualquer nome para abrir a página com cada função e quem está nela.', 'Use as setas ‹ › ao lado do mês para ver outros meses.']);
  h += passo('5. Preencher a escala da sua conexão', ['Na aba <b>Escala</b>, encontre o domingo em que a sua conexão está na Direção do culto ou no Super Kids.', 'Toque no nome da sua conexão e depois em <b>Preencher escala</b> (ou <b>Editar escala</b>).', 'Digite os nomes em cada função. Vaga vazia aparece como “vaga aberta”.', 'Toque em <b>Salvar escala</b>. Pronto, todo mundo já vê.', 'Você só consegue editar os dias da sua conexão. As conexões Flechas, Forasteiros e Heróis também preenchem o Louvor. Quem tem a permissão <b>Escala</b> preenche a Direção do culto e o Super Kids de qualquer conexão.']);
  h += passo('6. Imprimir o check-in (Gestão)', ['Na aba <b>Escala</b>, no final de cada linha, toque em <b>Baixar PDF</b> ou <b>Baixar Excel</b>.', 'Na tela inicial também há o botão <b>Check-in do dia</b>.', 'A folha sai com Função, Nome, Check-in e as assinaturas de retirada e de devolução do equipamento e do crachá.', 'No dia, use a aba <b>Check-in</b> para marcar quem chegou, quem retirou e quem devolveu. As marcações aparecem na hora em todos os celulares.']);
  h += passo('7. Avisos, agenda da semana e eventos', ['Na aba <b>Avisos</b> ficam, nesta ordem: os <b>avisos</b>, a <b>agenda da semana</b> e os <b>eventos</b>. Use os botões no topo para ir direto a cada parte.', 'A agenda da semana também aparece na <b>Início</b>, com o que ainda falta acontecer.', 'Quando houver, toque em <b>Fazer inscrição</b> ou no botão do WhatsApp.', 'Quem tem a permissão <b>Avisos/Eventos</b> publica pelo botão <b>+</b>. Na agenda da semana, escreva uma atividade por linha: <b>data | nome | horário | local</b> (ex.: 27/10 | Ensaio do coro | 19h30 | Auditório) Cada dia some sozinho quando passa.']);
  if (temMidia()) h += passo('Checklist da Mídia', ['Na aba <b>Checklist</b> aparece o próximo culto (ou o de hoje). Use a data e os botões Manhã/Noite para ver outros cultos.', 'Sua função no culto (Projeção, Transmissão, Câmera, Storymaker, Apoio 1 ou Apoio 2) aparece em destaque, com o seu checklist primeiro.', 'Toque em cada item para marcar. Fica salvo na hora, com o seu nome e o horário, e não pode ser desmarcado (só um administrador desmarca).', 'Você vê só o checklist da função em que está escalado(a) e só marca no <b>dia do culto</b>.']);
  if (isAdm()) {
    h += passo('8. Histórico', ['A aba <b>Histórico</b> mostra tudo o que foi criado, editado ou excluído: quem fez, o quê, e a data e a hora.']);
    h += passo('9. Para administradores', ['Em <b>Ajustes</b> → <b>Pessoas e permissões</b>, toque em <b>Aprovar</b> na pessoa, escolha a função, a conexão e os extras e toque em <b>Salvar pessoas</b>. Sem tocar em Aprovar, ela continua <b>Pendente</b>.', 'Para convidar alguém, use <b>Convidar pelo WhatsApp</b> em Ajustes: a mensagem já vai com o link e o passo a passo.', 'Administradores preenchem todas as áreas e também podem criar <b>+ Culto extra</b>.', 'Para preencher várias escalas de uma vez, use <b>Importar escala</b> na aba Escala: escolha um Excel, Word, CSV ou PDF, confira a prévia e toque em <b>Confirmar importação</b>. Ele preenche a Direção do culto e o Super Kids (conexões), o Louvor e a Mídia (nomes).', 'Mídia: marque o extra <b>Mídia</b> em Pessoas e permissões para a pessoa ver o Checklist. Na escala da Mídia, escreva a equipe em <b>Projeção</b>, <b>Transmissão</b>, <b>Câmera</b> e <b>Storymaker</b>; Apoio 1 e Apoio 2 já vêm preenchidos (troque só se alguém faltar). Os itens do checklist são editados na aba Checklist → <b>Editar itens</b>.', 'Em Ajustes também ficam os cultos, as conexões, as redes sociais e as postagens em destaque.']);
  }
  h += '<div class="end" style="justify-content:center;margin:18px 0"><button class="btn" data-go="inicio">Começar a usar</button></div>';
  return h;
}

/* ---------- convite pelo WhatsApp ---------- */
// Endereço oficial do painel (o que vai nos convites e mensagens), qualquer que seja o endereço aberto agora.
const LINK_PAINEL = () => 'https://familiaalcancar-star.github.io/painel-alcancar/';
const msgConvite = n => 'Olá'+(n.trim()?', '+n.trim().split(' ')[0]:'')+'! Graça e paz! 🙌\n\nVocê foi convidado(a) para o Painel da '+((S.cfg&&S.cfg.igreja)||'igreja')+', onde ficam as escalas, os avisos e a agenda.\n\n*Como entrar:*\n1. Abra o painel por este link: '+LINK_PAINEL()+'#ajuda\n2. Toque em *Entrar*, no topo, e depois em *Continuar com Google* (se tiver Gmail). Sem Gmail: toque em *Criar conta*, cadastre e-mail e senha e confirme pelo link que chega no e-mail.\n3. Entre no painel.\n4. Na tela inicial, preencha o cadastro: nome completo, WhatsApp, sua conexão e se você é líder, auxiliar ou da organização.\n5. Aguarde a aprovação de um administrador. Depois disso, você já consegue preencher a escala da sua conexão.\n\nNa primeira vez, aparece um tutorial com o passo a passo de tudo. Ele fica sempre no botão ❓ Como usar, no topo.\n\nQualquer dúvida, é só me chamar!';
const waUrl = (tel, txt) => { let d = String(tel||'').replace(/\D/g,''); if (d && d.length <= 11) d = '55'+d; return 'https://wa.me/'+d+'?text='+encodeURIComponent(txt); };
document.addEventListener('input', e => { if (e.target.id==='cvN' || e.target.id==='cvW') { const a = $('#cvLink'); if (a) a.href = waUrl($('#cvW').value, msgConvite($('#cvN').value)); } });

/* ---------- AJUSTES (administrador) ---------- */
const DIAS = ['domingo','segunda','terça','quarta','quinta','sexta','sábado'];
function viewAjustes(){
  if (!isAdm()) return '<div class="empty">Só administradores acessam os ajustes.</div>';
  const c = S.cfg || {};
  const nPend = [...new Set([...S.membros, ...Object.keys(S.cadastros||{}), ...Object.keys(S.pessoas||{})])].filter(id => id && id !== S.uid && statusDe(id) === 'pendente').length;
  let html = (nPend ? '<button type="button" class="notice cad-atalho" data-ir="ajustes|cadPendentes">⏳ '+nPend+' cadastro'+(nPend === 1 ? '' : 's')+' aguardando aprovação ›</button>' : '')
    + '<h2 class="section-title">Ajustes do painel</h2><div class="card"><form id="cfgForm">'
    + '<label class="f" for="cI">Nome da igreja</label><input class="inp" id="cI" name="igreja" value="'+esc(c.igreja||'')+'">'
    + '<label class="f" for="cC">Conexões</label><textarea class="inp" id="cC" name="conexoes">'+esc(conexoes().map(x=>x.nome).join('\n'))+'</textarea><div class="hint">Uma por linha. A ordem alfabética é automática.</div>'
    + '<label class="f" for="cU">Cultos</label><textarea class="inp" id="cU" name="cultos">'+esc(cultos().map(x=>x.nome+(x.hora?' | '+x.hora:'')+(x.extra?' | extra':'')).join('\n'))+'</textarea><div class="hint">Um por linha, no formato Nome | horário. Ex.: Manhã | 10h</div>'
    + '<label class="f" for="cIg">Link do Instagram</label><input class="inp" id="cIg" name="instagram" type="url" value="'+esc(((c.redes||{}).instagram)||'')+'">'
    + '<label class="f" for="cRec">Atividades fixas da semana</label><textarea class="inp" id="cRec" name="recorrentes" rows="4" placeholder="domingo | 17h | Acompanhamento Inicial | Sala 01">'+esc(recorrentes().map(r => [DIAS[r.dia], r.hora, r.titulo, r.local].join(' | ')).join('\n'))+'</textarea><div class="hint">Uma por linha: <b>dia | horário | nome | local</b>. Entram sozinhas na “Agenda da semana” toda vez que ela for gerada.</div>'
    + '<label class="f" for="cCv">Modelo da agenda da semana no Canva</label><input class="inp" id="cCv" name="canvaAgenda" type="url" placeholder="https://canva.link/…" value="'+esc(c.canvaAgenda||'')+'"><div class="hint">Link de edição do modelo. Aparece no botão “🎨 Abrir no Canva” da Agenda da semana.</div>'
    + '<label class="f" for="cYt">Link do YouTube</label><input class="inp" id="cYt" name="youtube" type="url" value="'+esc(((c.redes||{}).youtube)||'')+'">'
    + '<label class="f" for="cDs">Postagens em destaque (opcional)</label><textarea class="inp" id="cDs" name="destaques" placeholder="Título | link do post ou vídeo">'+esc(((c.destaques)||[]).map(d=>d.titulo+' | '+d.link).join('\n'))+'</textarea><div class="hint">Uma por linha, no formato Título | link. Aparecem na tela inicial, em “Redes sociais”.</div>'
    + '<label class="f">Dias de culto</label><div class="chips">'+DIAS.map((d,i)=>'<label class="chip"><input type="checkbox" name="dia" value="'+i+'"'+(diasCulto().includes(i)?' checked':'')+'> '+d+'</label>').join('')+'</div>'
    + '<label class="f" for="cW">WhatsApp do administrador (recebe os avisos de cadastro)</label><input class="inp" id="cW" name="whatsAdm" type="tel" inputmode="tel" value="'+esc(S.whatsAdm||'')+'"><div class="hint">Com DDI e DDD, só números. Ex.: 5511999999999</div>'
    + '<div class="end"><button type="submit" class="btn">Salvar ajustes</button></div></form></div>';
  html += '<h2 class="section-title">🎲 Sorteio</h2><div class="card"><label class="sw"><input type="checkbox" data-sorteio-ativo'+(sorteioAtivo() ? ' checked' : '')+'><span class="sw-b" aria-hidden="true"></span><b>Sorteio ativo</b></label>'
    + '<p class="hint" style="margin-bottom:0">Desligado: o botão 🎲 Sorteio some do app e as páginas do controle e do telão mostram "Sorteio desativado no momento".</p></div>';
  html += cardCkItens();
  html += '<h2 class="section-title">Áreas da escala</h2><div class="card">' + areas().map(a => '<p class="fn" style="margin:0 0 10px"><strong>'+esc(a.nome)+'</strong>'+(a.porConexao?'<span class="tag">por conexão</span>':'')+'<br><span class="meta">'+a.funcoes.map(f=>esc(f.nome)+(f.vagas?' ('+f.vagas+')':' (livre)')+(Array.isArray(f.cultos)&&f.cultos.length?' · só '+f.cultos.map(c=>cultoInfo(c).nome.toLowerCase()).join(' e '):'')).join(', ')+'</span></p>').join('') + '<p class="hint">Para mudar áreas, funções ou quantidade de vagas, é só pedir ao Claude.</p></div>';
  html += '<h2 class="section-title">Convidar pelo WhatsApp</h2><div class="card"><p class="meta" style="margin:0">Mande para a pessoa o link do painel e o passo a passo para entrar e se cadastrar.</p>'
    + '<div class="row"><div><label class="f" for="cvN">Nome</label><input class="inp" id="cvN" autocomplete="off"></div><div><label class="f" for="cvW">WhatsApp com DDD</label><input class="inp" id="cvW" type="tel" inputmode="tel" placeholder="(11) 99999-9999"></div></div>'
    + '<div class="end"><a class="btn zap" id="cvLink" target="_blank" rel="noopener" href="'+esc(waUrl('', msgConvite('')))+'">Enviar passo a passo no WhatsApp</a></div>'
    + '<p class="hint">Sem número, o WhatsApp abre para você escolher o contato ou um grupo.</p></div>';
  html += viewConvites();
  html += '<h2 class="section-title">Backup do banco de dados</h2><div class="card"><p class="meta" style="margin:0">Baixa tudo o que está no banco (configuração, pessoas, cadastros, escalas, avisos, eventos, check-in, histórico e bate-papo) num arquivo .zip. Contém WhatsApp e e-mails: guarde em lugar seguro e não compartilhe.</p><div class="end"><button class="btn" data-backup>Baixar backup (.zip)</button></div></div>';
  html += '<h2 class="section-title">Pessoas e permissões</h2><p class="hint">O status muda sozinho. Para aprovar alguém: toque em <b>Aprovar</b>, escolha a função, a conexão e os extras e toque em <b>Salvar pessoas</b>. Se você salvar sem tocar em <b>Aprovar</b>, a pessoa continua <b>Pendente</b>. <b>Remover</b> exclui a pessoa da lista e tira o acesso; se ela entrar de novo, faz um cadastro novo. <b>Banco</b> permite apenas visualizar e prevalece sobre a função e todos os extras.</p>';
  const ids = [...new Set([...S.membros, ...Object.keys(S.cadastros||{}), ...Object.keys(S.pessoas||{})])].filter(id => id && id!==S.uid)
    .sort((a, b) => normNome(nomeComp(a)).localeCompare(normNome(nomeComp(b)), 'pt-BR'));
  const nAdm = Object.values(S.pessoas||{}).filter(p=>p.papel==='admin' && aprovado(p.id) && !p.banco && p.id!==S.uid).length;
  if (!ids.length) html += '<div class="empty">Ninguém além de você entrou no painel ainda. Quando cada pessoa entrar e enviar o cadastro, ela aparece aqui para você aprovar.</div>';
  // Quando a pessoa pediu o cadastro e quando foi aprovada (dia e hora de Brasília).
  const dtHora = iso => { if (!iso) return ''; const d = new Date(iso); return d.toLocaleDateString('pt-BR', {day:'2-digit', month:'2-digit', year:'numeric', timeZone:'America/Sao_Paulo'})+' às '+d.toLocaleTimeString('pt-BR', {hour:'2-digit', minute:'2-digit', timeZone:'America/Sao_Paulo'}); };
  const datasCad = (atual, ped) => { const pediu = (ped && ped.em) || (atual && atual.criado_em), aprov = atual && atual.aprovado_em;
    return (pediu || aprov) ? '<div class="meta cad-datas">'+(pediu ? '📝 Pediu: '+esc(dtHora(pediu)) : '')+(pediu && aprov ? '<br>' : '')+(aprov ? '✅ Aprovado: '+esc(dtHora(aprov)) : '')+'</div>' : ''; };
  // Cargos extras: mostra só os que a pessoa já tem (chips com ✕) e um "+ Adicionar cargo" com os demais.
// As caixas continuam no formulário (escondidas), então o "Salvar pessoas" grava igual a antes.
const EXTRAS_UI = [['gestao','p-gestao','Gestão'],['ministro','p-min','Ministro'],['avisos','p-av','Avisos/Eventos'],['escala','p-esc','Escala'],['midia','p-midia','Mídia'],['desperta','p-desp','Desperta'],['sorteador','p-sort','Sorteador'],['time','p-time','Time'],['midia_agenda','p-mag','Mídia Agenda'],['banco','p-banco','Banco']];
const exCelula = (id, atual, base) => {
  const tem = k => !!(atual && atual[k]) || (k === 'midia' && base && base.papel === 'midia');
  return '<div class="ex-box" data-ex="'+esc(id)+'">'+EXTRAS_UI.map(([k, at, nm]) => '<span class="chip ex-chip"'+(tem(k) ? '' : ' hidden')+' data-ex-k="'+k+'"><input type="checkbox" hidden data-'+at+'="'+esc(id)+'"'+(tem(k) ? ' checked' : '')+'>'+esc(nm)+'<button type="button" class="ex-x" data-ex-rm="'+k+'" aria-label="Tirar o cargo '+esc(nm)+'">✕</button></span>').join('')
    + '<select class="inp ex-add" data-ex-add aria-label="Adicionar cargo"><option value="">+ Cargo</option>'+EXTRAS_UI.filter(([k]) => !tem(k)).map(([k,,nm]) => '<option value="'+k+'">'+esc(nm)+'</option>').join('')+'</select></div>';
};
function exAtualizarMenu(box){ const sel = box.querySelector('[data-ex-add]'); const livres = EXTRAS_UI.filter(([k]) => box.querySelector('[data-ex-k="'+k+'"]').hidden);
  sel.innerHTML = '<option value="">+ Cargo</option>'+livres.map(([k,,nm]) => '<option value="'+k+'">'+esc(nm)+'</option>').join(''); sel.hidden = !livres.length; }
document.addEventListener('change', e => { const sel = e.target.closest('[data-ex-add]'); if (!sel || !sel.value) return; const box = sel.closest('[data-ex]'), chip = box.querySelector('[data-ex-k="'+sel.value+'"]');
  chip.hidden = false; chip.querySelector('input').checked = true; chip.classList.add('ex-novo'); exAtualizarMenu(box); });
document.addEventListener('click', e => { const b = e.target.closest('[data-ex-rm]'); if (!b) return; e.preventDefault(); const box = b.closest('[data-ex]'), chip = b.closest('[data-ex-k]');
  chip.hidden = true; chip.querySelector('input').checked = false; chip.classList.remove('ex-novo'); exAtualizarMenu(box); });
const linhaPessoa = (id, comPediu = true) => { const atual = S.pessoas[id]; const ped = (S.cadastros||{})[id]; const base = atual || ped || {papel:'leitura', conexao:''};
      const wpp = base.whatsapp || (ped && ped.whatsapp) || '';
      const dupId = statusDe(id) === 'pendente' ? contaDupDe(id, wpp) : null;
      return '<tr><td>'+esc(nomeComp(id))+(atual?'':' <span class="tag">novo</span>')+(dupId ? '<div class="dup">⚠️ Já tem cadastro em outra conta: <b>'+esc(nomeComp(dupId))+'</b>'+(emailDe(dupId) ? ' ('+esc(emailDe(dupId))+')' : '')+' · '+ROT_STATUS[statusDe(dupId)]+'<br><button type="button" class="btn small" data-transferir="'+esc(dupId)+'|'+esc(id)+'">Passar o cadastro para esta conta</button></div>' : '')+(emailDe(id) && nomeComp(id)!==emailDe(id)?'<br><span class="meta">✉️ '+esc(emailDe(id))+'</span>':'')+(wpp?'<br><a class="meta" style="color:var(--green)" href="https://wa.me/'+(String(wpp).replace(/\D/g,'').length<=11?'55':'')+String(wpp).replace(/\D/g,'')+'" target="_blank" rel="noopener">WhatsApp '+esc(wpp)+'</a>':'')+datasCad(atual, ped)+'</td><td>'+celulaStatus(id)+'</td>'+(comPediu ? '<td class="meta">'+(ped?esc((PAPEIS[ped.papel]||'')+(ped.conexao?' · '+conexaoNome(ped.conexao):'')):'—')+'</td>' : '')
        + '<td><select class="inp" data-p-papel="'+esc(id)+'">'+opts(Object.entries(PAPEIS).map(([k,v])=>({id:k,nome:v})), base.papel)+'</select></td>'
        + '<td><select class="inp" data-p-con="'+esc(id)+'"><option value="">—</option>'+opts(conexoes(), base.conexao||'')+'</select></td><td>'+exCelula(id, atual, base)+'</td><td><button class="btn small danger" data-rm-pessoa="'+esc(id)+'"'+(statusDe(id)==='removido'?' disabled':'')+'>Remover</button></td></tr>'; };
  // Duas seções em ordem alfabética: aprovados e a aprovar (removidos, se houver, por último). Busca por nome, apelido e e-mail.
  // "Pediu" (função/conexão do pedido) só interessa para quem ainda está esperando aprovação.
  const tabela = (l, comPediu) => '<div class="card tbl-wrap"><table class="lead"><thead><tr><th>Pessoa</th><th>Status</th>'+(comPediu ? '<th>Pediu</th>' : '')+'<th>Função</th><th>Conexão</th><th>Extras</th><th></th></tr></thead><tbody>'
    + l.map(id => linhaPessoa(id, comPediu).replace('<tr>', '<tr data-busca-de="pBusca" data-busca="'+esc(normNome([nomeComp(id), emailDe(id)].join(' ')))+'">')).join('') + '</tbody></table></div>';
  const aprov = ids.filter(id => statusDe(id) === 'aprovado'), pend = ids.filter(id => statusDe(id) === 'pendente'), rem = ids.filter(id => !['aprovado','pendente'].includes(statusDe(id)));
  if (ids.length) { html += buscaCampo('pBusca', S.pBusca, '🔍 Buscar cadastro…'); buscaDepois('pBusca');
    html += '<div data-busca-grupo="pBusca"><h3 class="cad-sec" id="cadAprovados">✅ Cadastros aprovados ('+aprov.length+')</h3>'+(aprov.length ? tabela(aprov, false) : '<div class="empty">Ninguém aprovado ainda.</div>')+'</div>';
    html += '<div data-busca-grupo="pBusca"><h3 class="cad-sec" id="cadPendentes">⏳ Cadastros a aprovar ('+pend.length+')</h3>'+(pend.length ? tabela(pend, true) : '<div class="empty">Nenhum cadastro aguardando aprovação.</div>')+'</div>';
    if (rem.length) html += '<div data-busca-grupo="pBusca"><h3 class="cad-sec">🚫 Removidos ('+rem.length+')</h3>'+tabela(rem, false)+'</div>';
    html += '<div class="end"><button class="btn" data-salvar-pessoas>Salvar pessoas</button></div>'; }
  html += '<p class="hint">Administradores podem tudo (hoje: '+(nAdm+1)+' contando você; o ideal é até 5). Líder, Auxiliar e Organização preenchem a Direção do culto e o Super Kids nos dias em que a conexão deles está escalada; se a conexão for Flechas, Forasteiros ou Heróis, também o Louvor. <b>Extras:</b> Gestão vê a aba Check-in e imprime o check-in (PDF e Excel); Ministro pode editar a escala de Louvor; Avisos/Eventos pode publicar avisos e eventos (e editar ou excluir os que publicou); Escala pode preencher os nomes da Direção do culto e do Super Kids de qualquer conexão. Banco bloqueia alterações, cadastros, envio de mensagens, importações e exportações, mesmo que outros extras estejam marcados.</p>';
  return html;
}
document.addEventListener('change', async e => { const t = e.target; if (!t.matches || !t.matches('[data-sorteio-ativo]') || !isAdm()) return;
  const v = t.checked; t.disabled = true;
  const ok = await salvar(ref('config','geral'), {...S.cfg, sorteioAtivo:v}, {acao:'editou', tipo:'config', resumo:(v ? 'Ligou' : 'Desligou')+' o sorteio', antes:S.cfg});
  if (ok) { await carregarConfig(); toast(v ? 'Sorteio ligado' : 'Sorteio desligado'); } else t.checked = !v;
  render(); });
// ---------- Convidar por e-mail ----------
// O convite deixa a pessoa pré-aprovada: ao fazer o cadastro entrando com ESSE e-mail, ela já fica Aprovada
// com a função, a conexão e os extras escolhidos (o banco confere o e-mail do login).
const EXTRAS = [['gestao','Gestão'],['ministro','Ministro'],['avisos','Avisos/Eventos'],['escala','Escala'],['midia','Mídia'],['sorteador','Sorteador'],['time','Time'],['midia_agenda','Mídia Agenda'],['banco','Banco']];
const descConvite = c => PAPEIS[c.papel] + (c.conexao && c.papel !== 'admin' ? ' · ' + conexaoNome(c.conexao) : '') + EXTRAS.filter(([k]) => c[k]).map(([, n]) => ' · ' + n).join('');
function msgConviteEmail(c){
  const pn = String(c.nome||'').trim().split(' ')[0];
  return 'Olá' + (pn ? ', ' + pn : '') + '! Graça e paz!\n\nVocê foi convidado(a) para o Painel da ' + ((S.cfg&&S.cfg.igreja)||'igreja') + ', onde ficam as escalas, os avisos e a agenda. Seu acesso já está liberado como: ' + descConvite(c) + '.\n\nComo entrar:\n1. Abra o painel: ' + LINK_PAINEL() + '#ajuda\n2. Toque em Entrar, no topo, e entre com ESTE e-mail (' + c.email + '): pelo botão Continuar com Google ou em Criar conta.\n3. Preencha o cadastro (nome, WhatsApp e conexão). Pronto: o acesso é liberado na hora.\n\nQualquer dúvida, é só me chamar.\nDeus abençoe!';
}
const mailtoConvite = c => 'mailto:' + encodeURIComponent(c.email) + '?subject=' + encodeURIComponent('Convite para o Painel da ' + ((S.cfg&&S.cfg.igreja)||'igreja')) + '&body=' + encodeURIComponent(msgConviteEmail(c));
function viewConvites(){
  let h = '<h2 class="section-title">Convidar por e-mail</h2><div class="card"><p class="meta" style="margin:0">Coloque o e-mail da pessoa e já escolha o acesso dela. Ao tocar em <b>Enviar convite</b>, abre o seu aplicativo de e-mail com a mensagem pronta. Quando ela entrar com esse e-mail e fizer o cadastro, já fica <b>Aprovada</b>, sem você precisar aprovar de novo.</p>';
  if (S.convites === null) return h + '<div class="notice" style="margin-top:12px">O convite por e-mail ainda está sendo ativado no banco de dados.</div></div>';
  h += '<form id="convForm"><div class="row"><div><label class="f" for="cvE">E-mail</label><input class="inp" id="cvE" name="email" type="email" required inputmode="email" autocomplete="off" placeholder="pessoa@gmail.com"></div><div><label class="f" for="cvNm">Nome (opcional)</label><input class="inp" id="cvNm" name="nome" autocomplete="off"></div></div>'
    + '<div class="row"><div><label class="f" for="cvP">Função</label><select class="inp" id="cvP" name="papel">' + opts(Object.entries(PAPEIS).map(([id, nome]) => ({id, nome})), 'lider') + '</select></div><div><label class="f" for="cvC">Conexão</label><select class="inp" id="cvC" name="conexao"><option value="">—</option>' + opts(conexoes(), '') + '</select></div></div>'
    + '<label class="f">Extras</label><div class="chips" style="flex-wrap:wrap">' + EXTRAS.map(([k, n]) => '<label class="chip"><input type="checkbox" name="' + k + '"> ' + n + '</label>').join('') + '</div>'
    + '<div class="end"><button type="submit" class="btn">Enviar convite</button></div></form>';
  if ((S.convites||[]).length) h += '<p style="margin:16px 0 4px"><b>Convites aguardando cadastro</b></p>' + S.convites.map(c => '<div class="conv-l"><span><b>' + esc(c.nome || c.email) + '</b>' + (c.nome ? '<br><span class="meta">✉️ ' + esc(c.email) + '</span>' : '') + '<br><span class="meta">' + esc(descConvite(c)) + '</span></span><span class="conv-b"><a class="btn small ghost" href="' + esc(mailtoConvite(c)) + '">Reenviar</a><button class="btn small danger" data-cancelar-convite="' + esc(c.email) + '">Cancelar</button></span></div>').join('');
  return h + '</div>';
}
document.addEventListener('submit', async e => {
  if (e.target.id !== 'convForm' || !isAdm()) return; e.preventDefault();
  const fd = new FormData(e.target);
  const c = {email: String(fd.get('email')||'').trim().toLowerCase(), nome: String(fd.get('nome')||'').trim(), papel: fd.get('papel'), conexao: fd.get('conexao') || null};
  if (c.papel === 'midia') fd.set('midia', 'on'); // função Mídia já leva o extra Mídia
  EXTRAS.forEach(([k]) => c[k] = !!fd.get(k));
  if (!/^\S+@\S+\.\S+$/.test(c.email)) { toast('Confira o e-mail.'); return; }
  if (ehEquipe(c) && !c.conexao) { toast('Escolha a conexão.'); return; }
  if (Object.values(S.pessoas).some(p => (p.email||'').toLowerCase() === c.email)) { toast('Essa pessoa já está cadastrada: ajuste o acesso dela em Pessoas e permissões.'); return; }
  const b = e.target.querySelector('[type=submit]'); b.disabled = true;
  try {
    const r = await sb.from('convites').upsert(c); if (r.error) throw r.error;
    await logar('criou', 'config', 'Convite por e-mail: ' + (c.nome ? primeiro(c.nome) : c.email) + ' (' + descConvite(c) + ')', null, null);
    location.href = mailtoConvite(c);
    toast('Convite salvo. Agora é só enviar o e-mail.'); await carregarPessoas(); render();
  } catch(err){ falhaEscrita(err); }
  finally { b.disabled = false; }
});
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-cancelar-convite]'); if (!t || !isAdm()) return;
  const em = t.dataset.cancelarConvite;
  if (!await confirmar('Cancelar o convite de ' + em + '?\n\nSe a pessoa entrar, ela vai precisar da sua aprovação normal.')) return;
  try { const r = await sb.from('convites').delete().eq('email', em); if (r.error) throw r.error; await logar('excluiu', 'config', 'Convite cancelado: ' + em, null, null); toast('Convite cancelado'); await carregarPessoas(); render(); }
  catch(err){ falhaEscrita(err); }
});

// Status: não é escolhido numa lista. Fica Pendente até o administrador tocar em "Confirmar aprovação"
// (ou "Reativar", para quem foi removido) e salvar.
// E-mail vem do login (não é digitado): acessos, pessoas ou cadastro, o que tiver.
const emailDe = id => S.emails[id] || (S.pessoas[id]||{}).email || ((S.cadastros||{})[id]||{}).email || '';
const so11 = w => String(w||'').replace(/\D/g,'').slice(-11);
// Outra conta (aprovada ou removida) com o mesmo WhatsApp: provavelmente a mesma pessoa entrando por outro e-mail.
const contaDupDe = (id, wpp) => { const w = so11(wpp); if (w.length < 10) return null;
  return (Object.values(S.pessoas||{}).find(p => p.id !== id && so11(p.whatsapp) === w && ['aprovado','removido'].includes(statusDe(p.id))) || {}).id || null; };
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-transferir]'); if (!b || !isAdm()) return;
  const [de, para] = b.dataset.transferir.split('|');
  if (!await confirmar('Passar o cadastro de '+nomeComp(de)+' para a conta '+(emailDe(para) || 'nova')+'?\n\nA conta nova fica aprovada com a mesma função, conexão e extras. A conta antiga ('+(emailDe(de) || '')+') fica Removida. O histórico continua.')) return;
  b.disabled = true;
  try { const r = await sb.rpc('transferir_pessoa', {p_de:de, p_para:para}); if (r.error) throw r.error;
    await logar('editou', 'config', 'Cadastro passado para outra conta: '+nome(de)+' ('+(emailDe(de)||'?')+' → '+(emailDe(para)||'?')+')', null, null);
    toast('Pronto: '+nome(de)+' já pode usar a conta nova.'); await carregarPessoas(); renderTabs(); render();
  } catch(err){ falhaEscrita(err); b.disabled = false; }
});
const ROT_STATUS = {pendente:'Pendente', aprovado:'Aprovado', removido:'Removido'};
function celulaStatus(id){
  const st = statusDe(id);
  return '<input type="hidden" data-p-status="'+esc(id)+'" value="'+st+'"><span class="st st-'+st+'" data-st-rot="'+esc(id)+'">'+ROT_STATUS[st]+'</span>'
    + (st !== 'aprovado' ? '<br><button type="button" class="btn small st-btn" data-aprovar="'+esc(id)+'" data-orig="'+st+'">'+(st === 'removido' ? 'Reativar' : 'Aprovar')+'</button>' : '');
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-aprovar]'); if (!b || !isAdm()) return;
  const id = b.dataset.aprovar, inp = document.querySelector('[data-p-status="'+id+'"]'), rot = document.querySelector('[data-st-rot="'+id+'"]');
  const marcar = inp.value !== 'aprovado';
  inp.value = marcar ? 'aprovado' : b.dataset.orig;
  rot.className = 'st ' + (marcar ? 'st-marcado' : 'st-'+b.dataset.orig);
  rot.textContent = marcar ? 'Será aprovado ao salvar' : ROT_STATUS[b.dataset.orig];
  b.textContent = marcar ? 'Desfazer' : (b.dataset.orig === 'removido' ? 'Reativar' : 'Aprovar');
  b.classList.toggle('ghost', marcar);
  if (marcar) toast('Agora escolha a função e a conexão e toque em Salvar pessoas.');
});
document.addEventListener('submit', async e => {
  if (e.target.id !== 'cfgForm') return; e.preventDefault();
  const fd = new FormData(e.target); const old = S.cfg || {};
  const lines = k => String(fd.get(k)||'').split('\n').map(s=>s.trim()).filter(Boolean);
  const data = { ...old, igreja:String(fd.get('igreja')||'').trim(),
    conexoes: lines('conexoes').map(n=>({id:slug(n), nome:n})),
    cultos: lines('cultos').map(l => { const [n,h,x] = l.split('|').map(s=>s.trim()); const id = slug(n), ant = cultos().find(c => c.id === id);
      return {id, nome:n, hora:h||'', ...((x && /extra/i.test(x)) || (ant && ant.extra && !x) ? {extra:true} : {})}; }),
    diasCulto: fd.getAll('dia').map(Number),
    redes: {...(old.redes||{}), instagram:String(fd.get('instagram')||'').trim(), youtube:String(fd.get('youtube')||'').trim()},
    canvaAgenda: String(fd.get('canvaAgenda')||'').trim(),
    recorrentes: String(fd.get('recorrentes')||'').split('\n').map(l => l.split('|').map(t => t.trim())).filter(c => c[0] && c[2])
      .map(([d, hora, titulo, local]) => ({dia: DIAS.findIndex(n => semAcento(n).startsWith(semAcento(d.toLowerCase()).slice(0,3))), hora:hora||'', titulo, local:local||''})).filter(r => r.dia >= 0),
    destaques: lines('destaques').map(l => { const k = l.lastIndexOf('|'); return k > 0 ? {titulo:l.slice(0,k).trim(), link:l.slice(k+1).trim()} : null; }).filter(Boolean) };
  const wpp = String(fd.get('whatsAdm')||'').replace(/\D/g,'');
  const b = e.target.querySelector('[type=submit]'); b.disabled = true;
  if (await salvar(ref('config','geral'), data, {acao:'editou', tipo:'config', resumo:'Ajustes do painel', antes:old})) {
    if (wpp && wpp !== S.whatsAdm) { const r = await sb.from('config_privada').upsert({id:'geral', d:{whatsAdm:wpp}}); if (r.error) falhaEscrita(r.error); }
    await carregarConfig(); toast('Ajustes salvos'); render();
  }
  b.disabled = false;
});
document.addEventListener('click', async e => {
  const t = e.target.closest('button[data-rm-pessoa]'); if (!t || !isAdm()) return;
  const id = t.dataset.rmPessoa; const quem = nomeComp(id), quemCurto = nome(id);
  if (!await confirmar('Remover '+quem+'?\n\nA pessoa será excluída da lista: perde a função, os extras, a conexão, o WhatsApp e o pedido de cadastro. Se entrar de novo, precisa fazer o cadastro outra vez. O histórico do que ela fez continua guardado.')) return;
  t.disabled = true;
  try {
    for (const tab of ['pessoas','cadastros','acessos']) { const r = await sb.from(tab).delete().eq('id', id); if (r.error) throw r.error; }
    await logar('excluiu', 'config', 'Pessoa removida: '+quemCurto, null, null);
    toast(quemCurto+' foi removido(a)');
    await carregarPessoas(); renderTabs(); render();
  } catch(err){ falhaEscrita(err); }
  finally { t.disabled = false; }
});
document.addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t || !('salvarPessoas' in t.dataset) || !isAdm()) return;
  const pessoas = {};
  document.querySelectorAll('[data-p-papel]').forEach(sel => { const id = sel.dataset.pPapel; const con = document.querySelector('[data-p-con="'+id+'"]').value;
    const ant = S.pessoas[id] || {}; const ped = (S.cadastros||{})[id] || {};
    pessoas[id] = {id, status:document.querySelector('[data-p-status="'+id+'"]').value, banco:!!document.querySelector('[data-p-banco="'+id+'"]').checked, email: ant.email || ped.email || S.emails[id] || null, papel: sel.value, conexao: con || null, nome: ant.nome || ped.nome || (S.names[id]||{}).nome || '', apelido: ant.apelido || ped.apelido || '', whatsapp: ant.whatsapp || ped.whatsapp || '', gestao: !!(document.querySelector('[data-p-gestao="'+id+'"]')||{}).checked, ministro: !!(document.querySelector('[data-p-min="'+id+'"]')||{}).checked, avisos: !!(document.querySelector('[data-p-av="'+id+'"]')||{}).checked, escala: !!(document.querySelector('[data-p-esc="'+id+'"]')||{}).checked, midia: !!(document.querySelector('[data-p-midia="'+id+'"]')||{}).checked, desperta: !!(document.querySelector('[data-p-desp="'+id+'"]')||{}).checked, sorteador: !!(document.querySelector('[data-p-sort="'+id+'"]')||{}).checked, time: !!(document.querySelector('[data-p-time="'+id+'"]')||{}).checked, midia_agenda: !!(document.querySelector('[data-p-mag="'+id+'"]')||{}).checked}; });
  const falta = Object.entries(pessoas).filter(([id,p]) => p.status==='aprovado' && !p.banco && ehEquipe(p) && !p.conexao);
  if (falta.length) { toast('Escolha a conexão de '+falta.map(([id])=>nome(id)).join(', ')+'.'); return; }
  const nAdm = Object.values(pessoas).filter(p=>p.papel==='admin' && p.status==='aprovado' && !p.banco).length;
  if (nAdm > 4 && !await confirmar('Serão '+(nAdm+1)+' administradores contando você. O ideal é até 5. Confirmar?')) return;
  const resumo = 'Pessoas: ' + (Object.entries(pessoas).map(([id,p]) => (p.apelido || primeiro(p.nome) || nome(id))+' ('+STATUS[p.status]+' · '+(p.banco?'Banco · ':'')+PAPEIS[p.papel]+(p.conexao&&p.papel!=='admin'?' · '+conexaoNome(p.conexao):'')+')').join('; ') || 'só consulta');
  t.disabled = true;
  try {
    const lista = Object.values(pessoas); if (!lista.length) return;
    const r = await sb.from('pessoas').upsert(lista); if (r.error) throw r.error;
    await logar('editou', 'config', resumo, Object.fromEntries(Object.keys(pessoas).map(id=>[id,{status:statusDe(id),banco:!!(S.pessoas[id]||{}).banco}])), Object.fromEntries(Object.entries(pessoas).map(([id,p])=>[id,{status:p.status,banco:p.banco}])));
    toast('Pessoas salvas'); await carregarPessoas(); renderTabs(); render();
  } catch(err){ falhaEscrita(err); }
  finally { t.disabled = false; }
});

/* ---------- QUADRO DA MÍDIA (estilo Trello) ---------- */
// Quem vê: administradores e quem tem o cargo extra "Mídia Agenda" (o banco confere de novo: pode_midia_agenda).
// Colunas (midia_listas), cartões (midia_cartoes) e comentários (midia_comentarios). O histórico e os avisos no
// celular (responsável novo, lembrete, resumo das 8h) são feitos pelo banco.
const podeQuadro = () => isAdm() || !!(pessoaDe(S.uid)||{}).midia_agenda;
const QD = {ok:false, carregando:false, erro:false, listas:[], cartoes:[], coms:[], pessoas:[], f:{meus:false, resp:'', etq:'', atras:false, arq:false}, abrir:null, aberto:null};
const QD_ETQ = ['Arte','Vídeo','Stories','Post','Transmissão','Fotos','Urgente'];
const QD_COR_FIXA = {arte:'#B06AF5', video:'#1E88E5', stories:'#EC4899', post:'#F47216', transmissao:'#3DAA35', fotos:'#14B8A6', urgente:'#FF5A5F'};
const QD_CORES = ['#1E88E5','#FFC61A','#3DAA35','#F47216','#B06AF5','#14B8A6','#EC4899'];
const qdCor = t => { const k = semAcento(t); if (QD_COR_FIXA[k]) return QD_COR_FIXA[k]; let h = 0; for (const ch of k) h = (h*31 + ch.charCodeAt(0)) >>> 0; return QD_CORES[h % QD_CORES.length]; };
const qdUuid = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random()*16|0; return (c === 'x' ? r : (r&3|8)).toString(16); });
const qdCartao = id => QD.cartoes.find(c => c.id === id);
const qdNaLista = lista => QD.cartoes.filter(c => c.lista_id === lista && !c.arquivado).sort((a, b) => a.ordem - b.ordem);
const qdPessoa = id => QD.pessoas.find(p => p.id === id) || (S.names[id] ? {id, ...S.names[id]} : null);
const qdNomeP = id => { const p = qdPessoa(id); return p ? (p.apelido || primeiro(p.nome) || 'Alguém') : 'Alguém'; };
const qdIniciais = id => { const p = qdPessoa(id) || {}; const w = String(p.apelido || p.nome || '?').trim().split(/\s+/); return ((w[0]||'?')[0] + (w.length > 1 ? w[w.length-1][0] : '')).toUpperCase(); };
const qdAtrasado = c => !!c.prazo && !c.concluido && new Date(c.prazo) < new Date();
const qdPrazoCls = c => { if (!c.prazo || c.concluido) return ''; if (qdAtrasado(c)) return 'atras'; const d = isoLocal(new Date(c.prazo)); return d === hoje() || d === somaDias(hoje(), 1) ? 'breve' : ''; };
const qdDtTxt = iso => { const d = new Date(iso); return d.toLocaleDateString('pt-BR', {day:'2-digit', month:'2-digit'})+' '+d.toLocaleTimeString('pt-BR', {hour:'2-digit', minute:'2-digit'}); };
const qdDtInp = iso => { if (!iso) return ''; const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0,16); };
const qdDtIso = v => { v = String(v||'').trim(); if (!v) return null; const d = new Date(v); return isNaN(d) ? null : d.toISOString(); };
const qdFiltroAtivo = () => QD.f.meus || QD.f.resp || QD.f.etq || QD.f.atras || QD.f.arq;
const qdVisivel = c => (QD.f.arq ? c.arquivado : !c.arquivado) && (!QD.f.meus || (c.responsaveis||[]).includes(S.uid)) && (!QD.f.resp || (c.responsaveis||[]).includes(QD.f.resp))
  && (!QD.f.etq || (c.etiquetas||[]).includes(QD.f.etq)) && (!QD.f.atras || qdAtrasado(c));
const qdEtiquetas = () => [...new Set([...QD_ETQ, ...QD.cartoes.flatMap(c => c.etiquetas || [])])];

async function qdCarregar(){
  if (!podeQuadro()) { QD.ok = false; return; }
  try {
    const [l, c, m, p] = await Promise.all([sb.from('midia_listas').select('*').order('ordem'), sb.from('midia_cartoes').select('*').order('ordem'),
      sb.from('midia_comentarios').select('*').order('em'), sb.rpc('midia_agenda_pessoas')]);
    QD.erro = !!(l.error || c.error); if (QD.erro) console.warn(l.error || c.error);
    QD.listas = (l.data || []).sort((a, b) => a.ordem - b.ordem); QD.cartoes = c.data || []; QD.coms = m.data || [];
    QD.pessoas = (!p.error && p.data && p.data.length) ? p.data
      : Object.values(S.pessoas || {}).filter(x => (x.status || 'aprovado') === 'aprovado' && !x.banco && (x.papel === 'admin' || x.midia_agenda)).map(x => ({id:x.id, nome:x.nome, apelido:x.apelido}));
    QD.pessoas.sort((a, b) => String(a.apelido || a.nome).localeCompare(String(b.apelido || b.nome), 'pt-BR'));
  } catch(e){ console.warn(e); QD.erro = true; }
  QD.ok = true;
}
function qdAbrirPendente(){ if (!QD.abrir || !QD.ok || S.tab !== 'quadro' || $('#dlg').open) return; const id = QD.abrir; QD.abrir = null; qdAbrir(id); }

function viewQuadro(){
  if (!podeQuadro()) return '<div class="empty">O Quadro da Mídia aparece para quem tem o cargo Mídia Agenda e para os administradores.</div>';
  if (!QD.ok) { if (!QD.carregando) { QD.carregando = true; qdCarregar().finally(() => { QD.carregando = false; if (S.tab === 'quadro') { render(); qdAbrirPendente(); } }); }
    return '<div class="empty">Carregando o quadro…</div>'; }
  if (QD.abrir) setTimeout(qdAbrirPendente, 0);
  const f = QD.f, nArq = QD.cartoes.filter(c => c.arquivado).length, nAtr = QD.cartoes.filter(c => !c.arquivado && qdAtrasado(c)).length;
  let h = '<div class="bar"><h2 style="font-size:22px">📌 Quadro da Mídia</h2><span style="flex:1"></span><button class="btn small" data-qd-nova-col>+ Coluna</button></div>';
  if (QD.erro) h += '<div class="notice">Não foi possível carregar tudo agora. Confira a internet e tente de novo.</div>';
  h += '<div class="chips qd-filtros" role="group" aria-label="Filtros do quadro">'
    + '<button class="chip" data-qd-f="meus" aria-pressed="'+f.meus+'">🙋 Meus cartões</button>'
    + '<button class="chip" data-qd-f="atras" aria-pressed="'+f.atras+'">⏰ Atrasados'+(nAtr ? ' ('+nAtr+')' : '')+'</button>'
    + '<select class="inp qd-fsel" data-qd-fsel="resp" aria-label="Filtrar por responsável"><option value="">👤 Responsável</option>'+QD.pessoas.concat([...new Set(QD.cartoes.flatMap(c => c.responsaveis || []))].filter(r => !QD.pessoas.some(p => p.id === r)).map(r => ({id:r, nome:qdNomeP(r)}))).map(p => '<option value="'+esc(p.id)+'"'+(f.resp === p.id ? ' selected' : '')+'>'+esc(p.apelido || p.nome)+'</option>').join('')+'</select>'
    + '<select class="inp qd-fsel" data-qd-fsel="etq" aria-label="Filtrar por etiqueta"><option value="">🏷️ Etiqueta</option>'+qdEtiquetas().map(t => '<option'+(f.etq === t ? ' selected' : '')+'>'+esc(t)+'</option>').join('')+'</select>'
    + (nArq || f.arq ? '<button class="chip" data-qd-f="arq" aria-pressed="'+f.arq+'">🗄️ Arquivados ('+nArq+')</button>' : '')
    + (qdFiltroAtivo() ? '<button class="chip" data-qd-limpar>✕ Limpar</button>' : '') + '</div>';
  if (!QD.listas.length) return h + '<div class="empty">Nenhuma coluna ainda. Toque em <b>+ Coluna</b> para começar.</div>';
  const movel = !window.matchMedia || !matchMedia('(pointer:fine)').matches;
  h += '<div class="qd-board" data-qd-board>' + QD.listas.map((l, li) => {
    const todos = QD.f.arq ? QD.cartoes.filter(c => c.lista_id === l.id && c.arquivado).sort((a, b) => a.ordem - b.ordem) : qdNaLista(l.id);
    const cs = todos.filter(qdVisivel);
    return '<section class="qd-col" data-qd-col="'+esc(l.id)+'" aria-label="Coluna '+esc(l.nome)+'"><header class="qd-colh"><h3>'+esc(l.nome)+'</h3><span class="qd-n">'+cs.length+'</span>'
      + (isAdm() ? '<span class="qd-coladm"><button class="qd-mini" data-qd-col-mv="'+esc(l.id)+'|-1" aria-label="Mover a coluna para a esquerda"'+(li ? '' : ' disabled')+'>◀</button><button class="qd-mini" data-qd-col-mv="'+esc(l.id)+'|1" aria-label="Mover a coluna para a direita"'+(li < QD.listas.length-1 ? '' : ' disabled')+'>▶</button><button class="qd-mini" data-qd-col-ed="'+esc(l.id)+'" aria-label="Renomear a coluna">✏️</button></span>' : '')
      + '</header><div class="qd-cards" data-qd-drop="'+esc(l.id)+'">'
      + (cs.length ? cs.map(c => qdCardHtml(c, l, todos, movel)).join('') : '<div class="qd-vazio">'+(qdFiltroAtivo() ? 'Nada com esse filtro.' : 'Nenhum cartão.')+'</div>')
      + '</div>' + (QD.f.arq ? '' : '<button class="qd-add" data-qd-novo="'+esc(l.id)+'">+ Cartão</button>') + '</section>'; }).join('') + '</div>';
  h += '<p class="hint qd-dica">'+(movel ? 'Deslize para o lado para ver as outras colunas. Use ↑ ↓ e "Mover para…" para organizar.' : 'Arraste os cartões entre as colunas, ou use ↑ ↓ e "Mover para…".')+'</p>';
  return h;
}
function qdCardHtml(c, l, todos, movel){
  const i = todos.findIndex(x => x.id === c.id), ck = c.checklist || [], feitos = ck.filter(x => x && x.ok).length, nCom = QD.coms.filter(m => m.cartao_id === c.id).length;
  const pc = qdPrazoCls(c);
  return '<article class="qd-card'+(c.concluido ? ' ok' : '')+'" id="qd-'+esc(c.id)+'" data-qd-card="'+esc(c.id)+'"'+(movel || c.arquivado ? '' : ' draggable="true"')+'>'
    + ((c.etiquetas||[]).length ? '<div class="qd-etqs">'+c.etiquetas.map(t => '<span class="qd-etq" style="background:'+qdCor(t)+'">'+esc(t)+'</span>').join('')+'</div>' : '')
    + '<button type="button" class="qd-tit" data-qd-abrir="'+esc(c.id)+'">'+(c.concluido ? '✅ ' : '')+esc(c.titulo)+'</button>'
    + '<div class="qd-meta">'
      + (c.prazo ? '<span class="qd-prazo '+pc+'" title="Prazo">'+(pc === 'atras' ? '⚠️ Atrasado · ' : '📅 ')+esc(qdDtTxt(c.prazo))+'</span>' : '')
      + (ck.length ? '<span class="qd-ckp'+(feitos === ck.length ? ' cheio' : '')+'" title="Checklist">☑ '+feitos+'/'+ck.length+'</span>' : '')
      + (nCom ? '<span title="Comentários">💬 '+nCom+'</span>' : '')
      + (c.lembrete && !c.concluido ? '<span title="Lembrete">⏰</span>' : '')
      + '<span class="qd-resp">'+(c.responsaveis||[]).map(id => '<span class="qd-av'+(id === S.uid ? ' eu' : '')+'" title="'+esc(qdNomeP(id))+'">'+esc(qdIniciais(id))+'</span>').join('')+'</span>'
    + '</div>'
    + (c.arquivado ? '<div class="qd-mov"><button type="button" class="btn ghost small" data-qd-desarq="'+esc(c.id)+'">Desarquivar</button></div>'
      : '<div class="qd-mov"><button type="button" class="qd-mini" data-qd-sobe="'+esc(c.id)+'" aria-label="Subir"'+(i > 0 ? '' : ' disabled')+'>↑</button><button type="button" class="qd-mini" data-qd-desce="'+esc(c.id)+'" aria-label="Descer"'+(i < todos.length-1 ? '' : ' disabled')+'>↓</button>'
      + '<select class="inp qd-movsel" data-qd-mover="'+esc(c.id)+'" aria-label="Mover para outra coluna"><option value="">Mover para…</option>'+QD.listas.filter(x => x.id !== l.id).map(x => '<option value="'+esc(x.id)+'">'+esc(x.nome)+'</option>').join('')+'</select></div>')
    + '</article>';
}

// Gravações
async function qdSalvar(id, campos, msg){
  const r = await sb.from('midia_cartoes').update(campos).eq('id', id);
  if (r.error) { falhaEscrita(r.error); return false; }
  const c = qdCartao(id); if (c) Object.assign(c, campos); if (msg) toast(msg); return true;
}
async function qdRenumerar(l){ for (let k = 0; k < l.length; k++) if (l[k].ordem !== k + 1) { if (!await qdSalvar(l[k].id, {ordem:k + 1})) return false; } return true; }
// Coloca o cartão na coluna "lista", antes do cartão "antesDe" (ou no fim).
async function qdMover(id, lista, antesDe){
  const c = qdCartao(id); if (!c) return;
  let l = qdNaLista(lista).filter(x => x.id !== id);
  if (new Set(l.map(x => x.ordem)).size < l.length) { if (!await qdRenumerar(l)) return; l = qdNaLista(lista).filter(x => x.id !== id); }
  let ordem; const i = antesDe ? l.findIndex(x => x.id === antesDe) : -1;
  if (i < 0) ordem = l.length ? l[l.length-1].ordem + 1 : 1;
  else ordem = i === 0 ? l[0].ordem - 1 : (l[i-1].ordem + l[i].ordem) / 2;
  const nomeL = (QD.listas.find(x => x.id === lista) || {}).nome || '';
  if (await qdSalvar(id, {lista_id:lista, ordem}, c.lista_id !== lista ? 'Movido para '+nomeL : '')) render();
}
document.addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t || !podeQuadro()) return; const ds = t.dataset;
  if (ds.qdF) { QD.f[ds.qdF] = !QD.f[ds.qdF]; render(); return; }
  if ('qdLimpar' in ds) { QD.f = {meus:false, resp:'', etq:'', atras:false, arq:false}; render(); return; }
  if (ds.qdAbrir) { qdAbrir(ds.qdAbrir); return; }
  if (ds.qdSobe || ds.qdDesce) { const id = ds.qdSobe || ds.qdDesce, c = qdCartao(id); if (!c) return; const l = qdNaLista(c.lista_id), i = l.findIndex(x => x.id === id);
    t.disabled = true; if (ds.qdSobe && i > 0) await qdMover(id, c.lista_id, l[i-1].id); else if (ds.qdDesce && i < l.length-1) await qdMover(id, c.lista_id, l[i+2] ? l[i+2].id : null);
    requestAnimationFrame(() => { const b = document.querySelector('[data-qd-'+(ds.qdSobe ? 'sobe' : 'desce')+'="'+id+'"]'); if (b && !b.disabled) b.focus(); }); return; }
  if (ds.qdDesarq) { if (await qdSalvar(ds.qdDesarq, {arquivado:false}, 'Cartão desarquivado')) render(); return; }
  if (ds.qdNovo) { const lista = ds.qdNovo, nl = (QD.listas.find(x => x.id === lista) || {}).nome || '';
    abrir('<form><h2>Novo cartão</h2><p class="meta" style="margin-top:-8px">Coluna: <b>'+esc(nl)+'</b></p><label class="f" for="qdNt">Título</label><input class="inp" id="qdNt" name="titulo" required maxlength="200" autocomplete="off" placeholder="Ex.: Arte do culto de Natal">'
      + '<label class="f" for="qdNp">Prazo (opcional)</label><input class="inp" id="qdNp" name="prazo" type="datetime-local">'
      + '<div class="end"><button type="button" class="btn ghost" data-cancel>Cancelar</button><button class="btn" type="submit">Criar cartão</button></div></form>', async fd => {
      const titulo = String(fd.get('titulo') || '').trim(); if (!titulo) { toast('Escreva o título.'); return false; }
      const l = qdNaLista(lista), id = qdUuid();
      const r = await sb.from('midia_cartoes').insert({id, lista_id:lista, titulo, ordem: l.length ? l[l.length-1].ordem + 1 : 1, prazo: qdDtIso(fd.get('prazo'))});
      if (r.error) { falhaEscrita(r.error); return false; }
      await qdCarregar(); toast('Cartão criado'); return true; }, b => b.querySelector('#qdNt').focus());
    return; }
  if ('qdNovaCol' in ds) { abrir('<form><h2>Nova coluna</h2><label class="f" for="qdCn">Nome da coluna</label><input class="inp" id="qdCn" name="nome" required maxlength="60" autocomplete="off" placeholder="Ex.: Revisar">'
      + '<div class="end"><button type="button" class="btn ghost" data-cancel>Cancelar</button><button class="btn" type="submit">Criar coluna</button></div></form>', async fd => {
      const nome = String(fd.get('nome') || '').trim(); if (!nome) return false;
      const r = await sb.from('midia_listas').insert({id:qdUuid(), nome, ordem: QD.listas.length ? QD.listas[QD.listas.length-1].ordem + 1 : 1});
      if (r.error) { falhaEscrita(r.error); return false; } await qdCarregar(); toast('Coluna criada'); return true; }, b => b.querySelector('#qdCn').focus());
    return; }
  if (ds.qdColMv && isAdm()) { const [id, dir] = ds.qdColMv.split('|'), i = QD.listas.findIndex(x => x.id === id), j = i + Number(dir); if (i < 0 || j < 0 || j >= QD.listas.length) return;
    const nova = QD.listas.slice(); [nova[i], nova[j]] = [nova[j], nova[i]]; t.disabled = true;
    for (let k = 0; k < nova.length; k++) if (nova[k].ordem !== k + 1) { const r = await sb.from('midia_listas').update({ordem:k + 1}).eq('id', nova[k].id); if (r.error) { falhaEscrita(r.error); break; } nova[k].ordem = k + 1; }
    QD.listas = nova.sort((a, b) => a.ordem - b.ordem); render(); return; }
  if (ds.qdColEd && isAdm()) { const l = QD.listas.find(x => x.id === ds.qdColEd); if (!l) return; const n = QD.cartoes.filter(c => c.lista_id === l.id).length;
    abrir('<form><h2>Coluna</h2><label class="f" for="qdCr">Nome</label><input class="inp" id="qdCr" name="nome" required maxlength="60" value="'+esc(l.nome)+'">'
      + '<div class="end" style="justify-content:space-between"><button type="button" class="btn danger" data-qd-col-rm="'+esc(l.id)+'"'+(n ? ' disabled title="Só dá para apagar uma coluna vazia"' : '')+'>Apagar coluna</button><span style="display:flex;gap:8px"><button type="button" class="btn ghost" data-cancel>Cancelar</button><button class="btn" type="submit">Salvar</button></span></div>'
      + (n ? '<p class="hint">Para apagar, primeiro mova ou apague os '+n+' cartão(ões) desta coluna (inclusive os arquivados).</p>' : '') + '</form>', async fd => {
      const nome = String(fd.get('nome') || '').trim(); if (!nome) return false;
      const r = await sb.from('midia_listas').update({nome}).eq('id', l.id); if (r.error) { falhaEscrita(r.error); return false; } l.nome = nome; toast('Coluna renomeada'); return true; });
    return; }
  if (ds.qdColRm && isAdm()) { const l = QD.listas.find(x => x.id === ds.qdColRm); if (!l || !await confirmar('Apagar a coluna "'+l.nome+'"?')) return;
    const r = await sb.from('midia_listas').delete().eq('id', l.id).select('id'); if (r.error || !(r.data||[]).length) { falhaEscrita(r.error || {message:'A coluna precisa estar vazia.'}); return; }
    await qdCarregar(); $('#dlg').close(); toast('Coluna apagada'); return; }
});
document.addEventListener('change', async e => {
  const t = e.target; if (!t.matches || !podeQuadro()) return;
  if (t.matches('[data-qd-fsel]')) { QD.f[t.dataset.qdFsel] = t.value; render(); return; }
  if (t.matches('[data-qd-mover]') && t.value) { t.disabled = true; await qdMover(t.dataset.qdMover, t.value, null); }
});
// Tocar no cartão (fora dos botões) abre o detalhe.
document.addEventListener('click', e => { const c = e.target.closest('[data-qd-card]'); if (!c || e.target.closest('button,select,a,input')) return; qdAbrir(c.dataset.qdCard); });
// Arrastar e soltar (computador).
let qdArrastando = null;
document.addEventListener('dragstart', e => { const c = e.target.closest && e.target.closest('[data-qd-card]'); if (!c) return; qdArrastando = c.dataset.qdCard; c.classList.add('arrastando'); try { e.dataTransfer.setData('text/plain', qdArrastando); e.dataTransfer.effectAllowed = 'move'; } catch(x){} });
document.addEventListener('dragend', e => { qdArrastando = null; document.querySelectorAll('.qd-card.arrastando,.qd-cards.alvo').forEach(x => x.classList.remove('arrastando', 'alvo')); });
document.addEventListener('dragover', e => { if (!qdArrastando) return; const z = e.target.closest && e.target.closest('[data-qd-col]'); if (!z) return; e.preventDefault();
  document.querySelectorAll('.qd-cards.alvo').forEach(x => x !== z.querySelector('.qd-cards') && x.classList.remove('alvo')); z.querySelector('.qd-cards').classList.add('alvo'); });
document.addEventListener('drop', async e => { if (!qdArrastando) return; const z = e.target.closest && e.target.closest('[data-qd-col]'); if (!z) return; e.preventDefault();
  const id = qdArrastando; qdArrastando = null; const alvo = e.target.closest('[data-qd-card]');
  let antes = null; if (alvo && alvo.dataset.qdCard !== id) { const r = alvo.getBoundingClientRect(); if (e.clientY < r.top + r.height/2) antes = alvo.dataset.qdCard;
    else { const nx = alvo.nextElementSibling; antes = nx && nx.dataset.qdCard ? nx.dataset.qdCard : null; } }
  if (antes === id) return; await qdMover(id, z.dataset.qdCol, antes); });

// Detalhe do cartão
const qdCkLinha = (it) => '<div class="qd-ck"><input type="checkbox" data-qd-ck-ok aria-label="Feito"'+(it.ok ? ' checked' : '')+'><input class="inp" data-qd-ck-t maxlength="200" value="'+esc(it.t)+'" aria-label="Item do checklist"><button type="button" class="qd-mini" data-qd-ck-rm aria-label="Tirar item">✕</button></div>';
const qdComsHtml = id => { const l = QD.coms.filter(m => m.cartao_id === id);
  return l.length ? l.map(m => '<div class="qd-com"><div class="meta"><b>'+esc(m.por_nome || qdNomeP(m.por))+'</b> · '+esc(fmtQuando(m.em))+((m.por === S.uid || isAdm()) ? ' <button type="button" class="qd-mini" data-qd-com-rm="'+esc(m.id)+'" aria-label="Apagar comentário">✕</button>' : '')+'</div><div class="qd-com-t">'+esc(m.texto)+'</div></div>').join('')
    : '<p class="meta">Nenhum comentário ainda.</p>'; };
function qdComsAtualizar(){ const b = document.querySelector('#qdComs'); if (b && QD.aberto) b.innerHTML = qdComsHtml(QD.aberto); }
function qdAbrir(id){
  const c = qdCartao(id); if (!c) { toast('Cartão não encontrado (pode ter sido apagado).'); return; }
  QD.aberto = id; history.replaceState(null, '', '#quadro/'+id);
  const etqs = [...new Set([...qdEtiquetas(), ...(c.etiquetas||[])])], resp = c.responsaveis || [];
  const pessoas = QD.pessoas.concat(resp.filter(r => !QD.pessoas.some(p => p.id === r)).map(r => ({id:r, nome:qdNomeP(r)})));
  abrir('<form class="qd-det"><h2>'+(c.arquivado ? '🗄️ ' : '')+'Cartão</h2>'
    + '<label class="f" for="qdT">Título</label><input class="inp" id="qdT" name="titulo" required maxlength="200" value="'+esc(c.titulo)+'">'
    + '<label class="f" for="qdL">Coluna</label><select class="inp" id="qdL" name="lista">'+opts(QD.listas, c.lista_id)+'</select>'
    + '<label class="f" for="qdD">Descrição</label><textarea class="inp" id="qdD" name="descricao" maxlength="5000" placeholder="Detalhes, links, referências…">'+esc(c.descricao || '')+'</textarea>'
    + '<div class="qd-2"><div><label class="f" for="qdP">Prazo</label><input class="inp" id="qdP" name="prazo" type="datetime-local" value="'+esc(qdDtInp(c.prazo))+'"></div>'
    + '<div><label class="f" for="qdLb">Lembrete</label><input class="inp" id="qdLb" name="lembrete" type="datetime-local" value="'+esc(qdDtInp(c.lembrete))+'"></div></div>'
    + '<p class="hint">No horário do lembrete, os responsáveis recebem um aviso no celular.</p>'
    + '<fieldset class="qd-fs"><legend>Responsáveis</legend><div class="qd-opts">'+(pessoas.length ? pessoas.map(p => '<label class="qd-op"><input type="checkbox" name="resp" value="'+esc(p.id)+'"'+(resp.includes(p.id) ? ' checked' : '')+'> '+esc(p.apelido || p.nome)+'</label>').join('') : '<span class="meta">Ninguém com o cargo Mídia Agenda ainda.</span>')+'</div></fieldset>'
    + '<fieldset class="qd-fs"><legend>Etiquetas</legend><div class="qd-opts">'+etqs.map(t => '<label class="qd-op qd-op-etq" style="--c:'+qdCor(t)+'"><input type="checkbox" name="etq" value="'+esc(t)+'"'+((c.etiquetas||[]).includes(t) ? ' checked' : '')+'> '+esc(t)+'</label>').join('')+'</div>'
    + '<input class="inp" name="etqNova" maxlength="30" placeholder="Nova etiqueta (opcional)" aria-label="Nova etiqueta" style="margin-top:8px"></fieldset>'
    + '<fieldset class="qd-fs"><legend>Checklist</legend><div id="qdCk">'+(c.checklist||[]).filter(x => x && x.t).map(qdCkLinha).join('')+'</div>'
    + '<div class="qd-ck-novo"><input class="inp" id="qdCkNovo" maxlength="200" placeholder="Novo item" aria-label="Novo item do checklist"><button type="button" class="btn ghost small" data-qd-ck-add>Adicionar</button></div></fieldset>'
    + '<label class="qd-op qd-concl"><input type="checkbox" name="concluido"'+(c.concluido ? ' checked' : '')+'> ✅ Concluído</label>'
    + '<div class="end qd-acoes"><button type="button" class="btn ghost small" data-qd-arq="'+esc(id)+'">'+(c.arquivado ? 'Desarquivar' : '🗄️ Arquivar')+'</button><button type="button" class="btn danger small" data-qd-apagar="'+esc(id)+'">Apagar</button><span style="flex:1"></span>'
    + '<button type="button" class="btn ghost" data-cancel>Fechar</button><button class="btn" type="submit">Salvar</button></div></form>'
    + '<section class="qd-coms"><h3>💬 Comentários</h3><div id="qdComs">'+qdComsHtml(id)+'</div>'
    + '<div class="qd-com-novo"><textarea class="inp" id="qdComTxt" maxlength="2000" rows="2" placeholder="Escreva um comentário…" aria-label="Novo comentário"></textarea><button type="button" class="btn small" data-qd-com-env="'+esc(id)+'">Enviar</button></div></section>',
  async fd => {
    const titulo = String(fd.get('titulo') || '').trim(); if (!titulo) { toast('Escreva o título.'); return false; }
    const nova = String(fd.get('etqNova') || '').trim().slice(0, 30);
    const checklist = [...document.querySelectorAll('#qdCk .qd-ck')].map(r => ({t:r.querySelector('[data-qd-ck-t]').value.trim(), ok:r.querySelector('[data-qd-ck-ok]').checked})).filter(x => x.t);
    const pend = (document.querySelector('#qdCkNovo') || {}).value; if (pend && pend.trim()) checklist.push({t:pend.trim(), ok:false});
    const lista = String(fd.get('lista') || c.lista_id);
    const campos = {titulo, descricao:String(fd.get('descricao') || '').trim() || null, prazo:qdDtIso(fd.get('prazo')), lembrete:qdDtIso(fd.get('lembrete')),
      responsaveis:fd.getAll('resp').map(String), etiquetas:[...new Set([...fd.getAll('etq').map(String), ...(nova ? [nova] : [])])], checklist, concluido:!!fd.get('concluido')};
    if (lista !== c.lista_id) { const l = qdNaLista(lista); Object.assign(campos, {lista_id:lista, ordem: l.length ? l[l.length-1].ordem + 1 : 1}); }
    const ok = await qdSalvar(id, campos, 'Cartão salvo'); if (ok) await qdCarregar(); return ok; });
  const d = $('#dlg'); d.onclose = () => { QD.aberto = null; if (/^#quadro\//.test(location.hash)) history.replaceState(null, '', '#quadro'); render(); };
}
document.addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t || !QD.aberto) return; const ds = t.dataset;
  if ('qdCkAdd' in ds) { const i = $('#qdCkNovo'), v = i.value.trim(); if (!v) { i.focus(); return; } $('#qdCk').insertAdjacentHTML('beforeend', qdCkLinha({t:v, ok:false})); i.value = ''; i.focus(); return; }
  if ('qdCkRm' in ds) { t.closest('.qd-ck').remove(); return; }
  if (ds.qdComEnv) { const tx = $('#qdComTxt'), texto = tx.value.trim(); if (!texto) { tx.focus(); return; } t.disabled = true;
    const eu = pessoaDe(S.uid) || {}; const r = await sb.from('midia_comentarios').insert({id:qdUuid(), cartao_id:ds.qdComEnv, texto, por:S.uid, por_nome:eu.apelido || primeiro(eu.nome) || null});
    t.disabled = false; if (r.error) { falhaEscrita(r.error); return; } tx.value = ''; await qdCarregar(); qdComsAtualizar(); return; }
  if (ds.qdComRm) { if (!await confirmar('Apagar este comentário?')) return; const r = await sb.from('midia_comentarios').delete().eq('id', ds.qdComRm); if (r.error) { falhaEscrita(r.error); return; } await qdCarregar(); qdComsAtualizar(); return; }
  if (ds.qdArq) { const c = qdCartao(ds.qdArq); if (!c) return; if (!c.arquivado && !await confirmar('Arquivar o cartão "'+c.titulo+'"? Ele sai do quadro, mas dá para ver em "Arquivados" e desarquivar.')) return;
    if (await qdSalvar(c.id, {arquivado:!c.arquivado}, c.arquivado ? 'Cartão desarquivado' : 'Cartão arquivado')) $('#dlg').close(); return; }
  if (ds.qdApagar) { const c = qdCartao(ds.qdApagar); if (!c || !await confirmar('Apagar o cartão "'+c.titulo+'" e os comentários dele? Não dá para desfazer.')) return;
    const r = await sb.from('midia_cartoes').delete().eq('id', c.id); if (r.error) { falhaEscrita(r.error); return; } QD.cartoes = QD.cartoes.filter(x => x.id !== c.id); toast('Cartão apagado'); $('#dlg').close(); return; }
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target && e.target.id === 'qdCkNovo') { e.preventDefault(); const b = document.querySelector('[data-qd-ck-add]'); if (b) b.click(); } });

/* ---------- BATE-PAPO ---------- */
// Só para pessoas aprovadas (com linha em "pessoas"). O banco também garante isso (RLS).
const CHAT = { msgs:[], aberto:false };
const podeChat = () => !!S.uid && aprovado(S.uid);
const podeEscreverChat = () => podeChat() && !banco();
const chaveVisto = () => 'chatVisto:'+S.uid;
const chatVisto = () => { try { return localStorage.getItem(chaveVisto()) || ''; } catch(e){ return ''; } };
const marcarVisto = () => { const u = CHAT.msgs[CHAT.msgs.length-1]; if (u) try { localStorage.setItem(chaveVisto(), u.em); } catch(e){} };
const naoLidas = () => { const v = chatVisto(); return CHAT.msgs.filter(m => m.por !== S.uid && m.em > v).length; };
async function carregarChat(){
  if (!podeChat()) { CHAT.msgs = []; return; }
  // Cada pessoa só vê o que foi enviado depois da aprovação dela; administradores veem tudo (o banco também garante).
  let q = sb.from('chat').select('id,texto,por,em');
  const eu = S.pessoas[S.uid] || {};
  if (eu.papel !== 'admin' && eu.aprovado_em) q = q.gte('em', eu.aprovado_em);
  const r = await q.order('em', {ascending:false}).limit(300);
  if (r.error) { console.warn(r.error); return; }
  CHAT.msgs = (r.data||[]).reverse();
}
function chatAtualizado(){ if (CHAT.aberto) { desenharMensagens(); marcarVisto(); } renderWho(); }
const horaDe = iso => new Date(iso).toLocaleTimeString('pt-BR', {hour:'2-digit', minute:'2-digit'});
function rotuloDia(d){ if (d === hoje()) return 'Hoje'; if (d === somaDias(hoje(), -1)) return 'Ontem'; const t = fmtDia(d); return t.charAt(0).toUpperCase()+t.slice(1); }
function desenharMensagens(){
  const l = $('#chatLista'); if (!l) return;
  if (!CHAT.msgs.length) { l.innerHTML = '<div class="empty" style="margin:auto 0">Nenhuma mensagem desde que você entrou. Escreva a primeira!</div>'; return; }
  let dia = '', h = '';
  CHAT.msgs.forEach(m => {
    const d = isoLocal(new Date(m.em)); if (d !== dia) { dia = d; h += '<div class="dia-sep">'+esc(rotuloDia(d))+'</div>'; }
    const minha = m.por === S.uid, apaga = podeEscreverChat() && (minha || isAdm());
    h += '<div class="msg'+(minha?' minha':'')+'">'+(minha ? '' : '<div class="de">'+esc(m.por ? nome(m.por) : 'Alguém')+'</div>')
      + '<div class="tx">'+linkify(m.texto)+'</div><div class="h">'+(apaga ? '<button class="apagar" data-apagar-msg="'+esc(m.id)+'">apagar</button>' : '')+'<span>'+esc(horaDe(m.em))+'</span></div></div>';
  });
  const fim = l.scrollHeight - l.scrollTop - l.clientHeight < 80;
  l.innerHTML = h;
  if (fim || !l.dataset.rolou) { l.scrollTop = l.scrollHeight; l.dataset.rolou = '1'; }
}
function abrirChat(){
  if (!podeChat() || CHAT.aberto) return;
  CHAT.aberto = true;
  const o = document.createElement('div'); o.id = 'chat'; o.className = 'chatbox'; o.setAttribute('role','dialog'); o.setAttribute('aria-label','Bate-papo');
  o.innerHTML = '<div class="chat-top"><button class="btn ghost small" data-fechar-chat>‹ Voltar</button><h2>💬 Bate-papo</h2></div>'
    + '<div class="chat-lista" id="chatLista"></div>'
    + (podeEscreverChat() ? '<form class="chat-form" id="chatForm"><textarea class="inp" id="chatTx" name="texto" rows="1" maxlength="1000" placeholder="Mensagem" aria-label="Mensagem"></textarea><button type="submit" class="btn" aria-label="Enviar">➤</button></form>' : '<p class="meta" style="padding:16px">Banco: somente visualização.</p>');
  document.body.appendChild(o); document.body.style.overflow = 'hidden';
  try { history.pushState({chat:1}, '', location.hash || '#'+S.tab); } catch(e){}
  desenharMensagens(); marcarVisto(); renderWho();
  carregarChat().then(chatAtualizado);
}
function fecharChat(){
  if (!CHAT.aberto) return;
  CHAT.aberto = false; const o = $('#chat'); if (o) o.remove(); document.body.style.overflow = ''; renderWho();
}
window.addEventListener('popstate', () => fecharChat());
async function enviarChat(){
  if (!podeEscreverChat()) return;
  const tx = $('#chatTx'); const texto = tx.value.trim();
  if (!texto) return;
  if (texto.length > 1000) { toast('A mensagem pode ter até 1000 caracteres.'); return; }
  tx.disabled = true;
  try { const r = await sb.from('chat').insert({texto}); if (r.error) throw r.error; tx.value = ''; tx.style.height = ''; await carregarChat(); const l = $('#chatLista'); if (l) l.dataset.rolou = ''; chatAtualizado(); }
  catch(e){ falhaEscrita(e); }
  finally { tx.disabled = false; tx.focus(); }
}
document.addEventListener('click', async e => {
  if (e.target.closest('[data-chat]')) abrirChat();
  if (e.target.closest('[data-fechar-chat]')) { if (history.state && history.state.chat) history.back(); else fecharChat(); }
  const b = e.target.closest('[data-apagar-msg]');
  if (b && podeEscreverChat() && await confirmar('Apagar esta mensagem?')) {
    try { const r = await sb.from('chat').delete().eq('id', b.dataset.apagarMsg).select('id'); if (r.error) throw r.error; if (!r.data || !r.data.length) throw {code:'42501'}; await carregarChat(); chatAtualizado(); }
    catch(err){ falhaEscrita(err); }
  }
});
document.addEventListener('submit', e => { if (e.target.id === 'chatForm') { e.preventDefault(); enviarChat(); } });
document.addEventListener('keydown', e => { if (e.target.id === 'chatTx' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); enviarChat(); } });
document.addEventListener('input', e => { if (e.target.id === 'chatTx') { const t = e.target; t.style.height = ''; t.style.height = Math.min(t.scrollHeight, 120)+'px'; } });

init();
})();
