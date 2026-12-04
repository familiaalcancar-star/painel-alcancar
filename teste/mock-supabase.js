/* Simulador do Supabase para testar a tela no navegador sem internet.
   Não vai para o site: só é usado pelo teste/testar-site.js. Não aplica as regras de
   permissão do banco (essas são testadas em supabase/testes/). */
(() => {
const D = window.__DADOS;
const U = { admin:'00000000-0000-0000-0000-00000000000a', betel:'00000000-0000-0000-0000-0000000000b1', flechas:'00000000-0000-0000-0000-0000000000f1',
  gestao:'00000000-0000-0000-0000-0000000000c0', escala:'00000000-0000-0000-0000-0000000000e5', midia:'00000000-0000-0000-0000-0000000000a1', midia2:'00000000-0000-0000-0000-0000000000a2', novo:'00000000-0000-0000-0000-000000000099' };
const T = {
  config:[{id:'geral', d:D.config}], config_privada:[{id:'geral', d:{whatsAdm:'5511958800779'}}],
  pessoas:[
    {id:U.admin, email:'augusto@x', nome:'Augusto Teste', apelido:'Augusto', whatsapp:'11958800779', conexao:null, papel:'admin', gestao:false, ministro:false, avisos:false},
    {id:U.betel, aprovado_em:new Date(Date.now()-2700e3).toISOString(), email:'betel@x', nome:'Líder Betel', apelido:'', whatsapp:'11911111111', conexao:'betel', papel:'lider', gestao:false, ministro:false, avisos:true},
    {id:U.flechas, email:'flechas@x', nome:'Org Flechas', apelido:'', whatsapp:'11922222222', conexao:'flechas', papel:'organizacao', gestao:false, ministro:false, avisos:false},
    {id:U.gestao, email:'gestao@x', nome:'Gestora Silva', apelido:'', whatsapp:'11933333333', conexao:null, papel:'leitura', gestao:true, ministro:false, avisos:false},
    {id:U.midia, email:'midia@x', nome:'Ana Projeção Silva', apelido:'Ana', whatsapp:'11955555555', conexao:null, papel:'leitura', gestao:false, ministro:false, avisos:false, midia:true, midia_agenda:true},
    {id:U.midia2, email:'midia2@x', nome:'Bruno Apoio Souza', apelido:'Bruno', whatsapp:'11966666666', conexao:null, papel:'leitura', gestao:false, ministro:false, avisos:false, midia:true, midia_agenda:true},
    {id:U.escala, email:'escala@x', nome:'Paula Escala', apelido:'Paulinha', whatsapp:'11944444444', conexao:null, papel:'leitura', gestao:false, ministro:false, avisos:false, escala:true}],
  cadastros:[{id:'00000000-0000-0000-0000-0000000000d7', email:'pendente@x', nome:'Maria Pendente', apelido:'Mari', whatsapp:'11977777777', conexao:'shalom', papel:'auxiliar', em:'2026-10-26T10:00:00Z'}],
  acessos:[{id:'00000000-0000-0000-0000-0000000000d7', email:'pendente@x'}],
  escalas: D.escalas.map(x => { const {id, ...d} = x; return {id, d}; }),
  avisos: D.avisos.map(x => { const {id, ...d} = x; return {id, d, autor:null, criado_em:d.criadoEm}; }),
  eventos: D.eventos.map(x => { const {id, ...d} = x; return {id, d, autor:null}; }),
  checkin_marcas:[], historico:[], convites:[], checklist_marcas:[],
  midia_listas:[{id:'ml-1', nome:'A fazer', ordem:1}, {id:'ml-2', nome:'Fazendo', ordem:2}, {id:'ml-3', nome:'Feito', ordem:3}],
  midia_cartoes:[{id:'mc-1', lista_id:'ml-1', titulo:'Arte do culto de Natal', descricao:'Usar as cores da logo.', ordem:1, prazo:new Date(Date.now()-864e5).toISOString(), lembrete:null, responsaveis:[U.midia], etiquetas:['Arte'], checklist:[{t:'Rascunho', ok:true}, {t:'Aprovação do pastor', ok:false}], concluido:false, arquivado:false},
    {id:'mc-2', lista_id:'ml-1', titulo:'Vídeo de avisos', descricao:null, ordem:2, prazo:null, lembrete:null, responsaveis:[U.midia2], etiquetas:['Vídeo'], checklist:[], concluido:false, arquivado:false},
    {id:'mc-3', lista_id:'ml-2', titulo:'Stories do Desperta', descricao:null, ordem:1, prazo:new Date(Date.now()+3*3600e3).toISOString(), lembrete:null, responsaveis:[], etiquetas:[], checklist:[], concluido:false, arquivado:false}],
  midia_comentarios:[{id:'mm-1', cartao_id:'mc-1', texto:'Já comecei o rascunho.', por:U.midia, por_nome:'Ana', em:new Date(Date.now()-7200e3).toISOString()}],
  checkin_itens:[['Crachá',null,10],['Colete',null,20],['Rádio',6,30],['Bastão de luz',null,40],['Guarda-chuva',null,50]].map(([nome, estoque, ordem]) => ({nome, estoque, ordem, ativo:true})),
  checklist_itens:[['Bloco 1 – Backgrounds','Wallpaper (tela de descanso)'],['Bloco 1 – Backgrounds','Fundo da letra das músicas'],['Bloco 2 – Cronômetro','Conferir se está no horário correto']].map(([bloco, texto], k) => ({id:'it'+k, funcao:'Projeção', bloco, texto, ordem:(k+1)*10, ativo:true})).concat([['Bloco 1 – Luzes da plataforma','Luz amarela direcionada à plataforma'],['Bloco 2 – Luzes da mídia','Teto – esquerda']].map(([bloco, texto], k) => ({id:'ap'+k, funcao:'Apoio', bloco, texto, ordem:(k+1)*10, ativo:true})))
    .concat(['Projeção','Câmera','Storymaker','Apoio'].flatMap(f => [{id:'or-ini-'+f, funcao:f, bloco:'Início', texto:'Oração inicial', ordem:0, ativo:true, destaque:true}, {id:'or-fim-'+f, funcao:f, bloco:'Encerramento', texto:'Oração final', ordem:1000, ativo:true, destaque:true}]))
    .concat([{id:'sm-tela', funcao:'Storymaker', bloco:'Bloco 1 – iPhone', texto:'Tela', ordem:10, ativo:true}, {id:'sm-insta', funcao:'Storymaker', bloco:'Bloco 3 – Apps', texto:'Instagram', ordem:60, ativo:true}, {id:'cam-velho', funcao:'Câmera', bloco:'Bloco 1 – iPhone', texto:'Tela', ordem:10, ativo:false}, {id:'bat-ret', funcao:'Storymaker', bloco:'Bloco 1 – iPhone', texto:'Bateria ao retirar (%)', ordem:20, ativo:true, tipo:'percentual'}, {id:'bat-dev', funcao:'Storymaker', bloco:'Bloco 1 – iPhone', texto:'Bateria ao devolver (%)', ordem:25, ativo:true, tipo:'percentual'}])
    .concat([['Check-in das equipes','Conferir check-in da Direção do culto'],['Check-in das equipes','Conferir check-in do Super Kids'],['Check-in das equipes','Conferir check-in da Mídia'],['Check-in das equipes','Conferir crachá da Intercessão'],
      ['Conteúdo do culto','Conferir vídeo Missão de Deus'],['Conteúdo do culto','Conferir vídeo Tempo de Generosidade'],['Conteúdo do culto','Conferir slides da ministração'],['Conteúdo do culto','Conferir avisos do pós-culto'],
      ['Observações','Observações do culto (se precisar relatar algo)','texto']].map(([bloco, texto, tipo], k) => ({id:'gc-'+(k+1), funcao:'Gestão de culto', area:'staff', bloco, texto, ordem:k+1, tipo:tipo || 'check', ativo:true})))
    .concat([{id:'ap-moch1', funcao:'Apoio', bloco:'Após a oração final', texto:'Conferir mochila: iPhone, carregador, microfones e notebook', ordem:1010, ativo:true}, {id:'ap-moch2', funcao:'Apoio', bloco:'Após a oração final', texto:'Entregar mochila', ordem:1020, ativo:true}]),
  chat:[{id:'m1', texto:'Bom dia, pessoal! Escala de domingo fechada?', por:U.betel, em:'2026-10-25T12:00:00.000Z'},
        {id:'m2', texto:'Falta só a recepção da noite.', por:U.gestao, em:new Date(Date.now()-3600e3).toISOString()},
        {id:'m3', texto:'Combinado, eu vejo isso.', por:U.admin, em:new Date(Date.now()-60e3).toISOString()}] };
// Teste do check-in por escalado: uma escala do Staff a mais, gravada antes de abrir a página.
try { const ex0 = JSON.parse(localStorage.getItem('mockEscalaExtra') || 'null'); (Array.isArray(ex0) ? ex0 : ex0 ? [ex0] : []).forEach(ex => { T.escalas = T.escalas.filter(e => e.id !== ex.id); T.escalas.push({id:ex.id, d:ex.d}); }); } catch(e){}
try { const mm = JSON.parse(localStorage.getItem('mockMarcas') || 'null'); if (mm) T.checklist_marcas = mm; } catch(e){}
window.__TABELAS = T;
const derivados = (t, r) => { if (t==='escalas' || t==='eventos') r.data = r.d && r.d.data; if (t==='escalas') { r.culto = r.d.culto; r.area = r.d.area; } return r; };
Object.keys(T).forEach(t => T[t].forEach(r => derivados(t, r)));
const chaves = {checkin_itens:['nome'], checkin_marcas:['data','culto','chave'], checklist_marcas:['data','culto','item'], convites:['email'], presencas:['lista','id'], evento_presencas:['participante','dia']};
const mesma = (t, a, b) => (chaves[t]||['id']).every(k => a[k] === b[k]);
let sessao = null; const ouvintes = [];
try { JSON.parse(localStorage.getItem('mockPessoasExtra') || '[]').forEach(q => T.pessoas.push(q)); } catch(e){}
try { [['mockEvParticipantes','evento_participantes'],['mockEvPresencas','evento_presencas'],['mockSorteios','sorteios'],['mockSorteioTelas','sorteio_telas'],['mockSorteioEstado','sorteio_estado'],['mockAutocheckin','evento_autocheckin']].forEach(([k, t]) => { const v = localStorage.getItem(k); if (v) T[t] = JSON.parse(v); }); } catch(e){}
try { const cx = JSON.parse(localStorage.getItem('mockConfigExtra') || 'null'); if (cx) T.config[0].d = {...T.config[0].d, ...cx}; } catch(e){}
try { JSON.parse(localStorage.getItem('mockEventosExtra') || '[]').forEach(ev => { T.eventos = T.eventos.filter(e => e.id !== ev.id); T.eventos.push({id:ev.id, d:ev.d, autor:null}); }); } catch(e){}
try { const p = localStorage.getItem('mockPapel'); if (p && U[p]) sessao = {user:{id:U[p], email:p+'@x', app_metadata:{provider: localStorage.getItem('mockProv') || 'email'}}}; } catch(e){}
const emitir = ev => ouvintes.forEach(cb => setTimeout(() => cb(ev, sessao), 0));
window.__mockRecuperar = () => { sessao = {user:{id:U.novo, email:'nova.pessoa@gmail.com', user_metadata:{}}}; emitir('PASSWORD_RECOVERY'); };
class Q {
  constructor(t){ this.t = t; this.f = []; this.op = 'select'; this.ord = null; this.lim = 1e9; this.um = false; this.ret = false; }
  select(){ if (this.op !== 'select') this.ret = true; return this; }
  eq(k,v){ this.f.push(r => r[k] === v); return this; }
  in(k,v){ this.f.push(r => v.includes(r[k])); return this; }
  gte(k,v){ this.f.push(r => r[k] >= v); return this; }
  lte(k,v){ this.f.push(r => r[k] <= v); return this; }
  order(k, o){ this.ord = [k, !o || o.ascending !== false]; return this; }
  limit(n){ this.lim = n; return this; }
  range(a, b){ this.ini = a; this.lim = b - a + 1; return this; }
  maybeSingle(){ this.um = true; return this; }
  insert(v){ this.op = 'insert'; this.v = v; return this; }
  update(v){ this.op = 'update'; this.v = v; return this; }
  upsert(v){ this.op = 'upsert'; this.v = v; return this; }
  delete(){ this.op = 'delete'; return this; }
  exec(){
    const tab = T[this.t] = T[this.t] || [];
    const casa = r => this.f.every(f => f(r));
    const agora = new Date().toISOString();
    if (this.op === 'insert' || this.op === 'upsert') {
      const novos = (Array.isArray(this.v) ? this.v : [this.v]).map(x => JSON.parse(JSON.stringify(x)));
      for (const n of novos) {
        const i = tab.findIndex(r => mesma(this.t, r, n));
        if (i >= 0 && this.op === 'insert') return {data:null, error:{code:'23505', message:'duplicate key'}};
        if (this.t === 'historico') { const eu = T.pessoas.find(p => sessao && p.id===sessao.user.id) || {}; Object.assign(n, {id:tab.length+1, por:sessao && sessao.user.id, em:agora, por_nome: eu.apelido || String(eu.nome||'').split(' ')[0]}); }
        if (['avisos','eventos','escalas'].includes(this.t) && i < 0) { n.autor = sessao && sessao.user.id; n.criado_em = agora; }
        if (this.t === 'evento_participantes' && !n.id) { const nn = s => String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
          if (tab.some(r => r.evento === n.evento && nn(r.nome) === nn(n.nome))) return {data:null, error:{code:'23505', message:'duplicate key value violates unique constraint'}};
          n.id = 'pp-'+Math.random().toString(36).slice(2,10); }
        if (this.t === 'evento_presencas') { const eu = T.pessoas.find(p => sessao && p.id===sessao.user.id) || {}; n.por = sessao && sessao.user.id; n.por_nome = eu.apelido || String(eu.nome||'').split(' ')[0]; n.em = agora;
          if (eu.papel !== 'admin' && n.dia !== new Date().toLocaleDateString('en-CA', {timeZone:'America/Sao_Paulo'})) return {data:null, error:{message:'new row violates row-level security policy'}}; }
        if (this.t === 'presencas') { // igual ao gatilho presencas_guarda: carimba hora e quem marcou; só admin desmarca
          const eu = T.pessoas.find(p => sessao && p.id===sessao.user.id) || {}, quem = eu.apelido || String(eu.nome||'').split(' ')[0], old = i >= 0 ? tab[i] : null, velhos = (old && old.dias) || {};
          if (eu.papel !== 'admin' && Object.keys(velhos).some(k => !(n.dias||{})[k])) return {data:null, error:{message:'Presença já marcada não pode ser desmarcada (só um administrador).'}};
          const nd = {}; Object.keys(n.dias||{}).forEach(k => nd[k] = velhos[k] || {em:agora, por:quem}); n.dias = nd; n.por_nome = quem; }
        if (this.t === 'checkin_marcas') { n.por = sessao && sessao.user.id; n.em = agora;
          // Igual ao gatilho checkin_guarda: carimba quem marcou o check-in, o "Entregue" e o "Devolvido".
          const eu = T.pessoas.find(p => sessao && p.id===sessao.user.id) || {}, quem = eu.apelido || String(eu.nome||'').split(' ')[0], old = i >= 0 ? tab[i] : null;
          if (!n.ci) { n.ci_nome = null; n.ci_em = null; } else if (!old || !old.ci) { n.ci_nome = quem; n.ci_em = agora; } else { n.ci_nome = old.ci_nome; n.ci_em = old.ci_em; }
          n.itens = (n.itens || []).map(it => { const a = old && (old.itens||[]).find(o => o.nome === it.nome); const r = {...it}; delete r.ret_nome; delete r.ret_em; delete r.dev_nome; delete r.dev_em;
            if ((r.ret||0) > 0) Object.assign(r, a && (a.ret||0) === r.ret && a.ret_nome ? {ret_nome:a.ret_nome, ret_em:a.ret_em} : {ret_nome:quem, ret_em:agora});
            if ((r.dev||0) > 0) Object.assign(r, a && (a.dev||0) === r.dev && a.dev_nome ? {dev_nome:a.dev_nome, dev_em:a.dev_em} : {dev_nome:quem, dev_em:agora});
            return r; }); }
        if (this.t === 'checklist_marcas') { const it = (T.checklist_itens || []).find(q => q.id === n.item) || {};
          if (it.tipo === 'texto') { n.obs = String(n.obs || '').trim().slice(0, 1000) || null; if (!n.obs) return {data:null, error:{message:'Escreva a observação antes de salvar.'}}; } else n.obs = null; }
        if (this.t === 'checklist_marcas') { const eu = T.pessoas.find(p => sessao && p.id===sessao.user.id) || {}; Object.assign(n, {por:sessao && sessao.user.id, por_nome: eu.apelido || String(eu.nome||'').split(' ')[0], em:agora}); }
        if (this.t === 'checklist_itens' && !n.id) { n.id = 'i'+Date.now()+Math.random().toString(36).slice(2,6); n.ativo = n.ativo !== false; }
        if (this.t === 'chat') { n.id = 'm'+Date.now(); n.por = sessao && sessao.user.id; n.em = agora; }
        if (this.t === 'midia_comentarios') { const eu = T.pessoas.find(p => sessao && p.id===sessao.user.id) || {}; Object.assign(n, {por:sessao && sessao.user.id, por_nome: eu.apelido || String(eu.nome||'').split(' ')[0], em:agora}); }
        if (this.t === 'midia_cartoes' && i < 0) Object.entries({descricao:null, prazo:null, lembrete:null, responsaveis:[], etiquetas:[], checklist:[], concluido:false, arquivado:false}).forEach(([k, v]) => { if (!(k in n)) n[k] = v; });
        derivados(this.t, n);
        if (i >= 0) tab[i] = {...tab[i], ...n}; else tab.push(n);
      }
      return {data: this.ret ? novos : null, error:null};
    }
    if (this.op === 'update') { const l = tab.filter(casa); l.forEach(r => { Object.assign(r, JSON.parse(JSON.stringify(this.v))); derivados(this.t, r); }); return {data: this.ret ? l.map(r => ({id:r.id})) : null, error:null}; }
    if (this.op === 'delete' && this.t === 'evento_presencas' && (T.pessoas.find(p => sessao && p.id===sessao.user.id) || {}).papel !== 'admin') return {data: [], error:null};
    if (this.op === 'delete') { const l = tab.filter(casa); T[this.t] = tab.filter(r => !casa(r)); return {data: this.ret ? l.map(r => ({id:r.id})) : null, error:null}; }
    let l = tab.filter(casa).map(r => JSON.parse(JSON.stringify(r)));
    if (this.ord) { const [k, asc] = this.ord; l.sort((a,b) => String(a[k]??'').localeCompare(String(b[k]??'')) * (asc?1:-1)); }
    l = l.slice(this.ini || 0, (this.ini || 0) + this.lim);
    if (['pessoas','cadastros','config_privada','checkin_marcas','historico','acessos','chat','midia_listas','midia_cartoes','midia_comentarios'].includes(this.t) && !sessao) l = [];
    return {data: this.um ? (l[0] || null) : l, error:null};
  }
  then(ok, err){ return new Promise(r => setTimeout(r, 15)).then(() => this.exec()).then(ok, err); }
}
function sorteioEleg4(ev){ const ss = T.sorteios || [], e = T.eventos.find(x => x.id === ev) || {d:{}}, dias = e.d.dias || [];
  return (T.evento_participantes||[]).filter(p => p.evento === ev && dias.length && dias.every(d => (T.evento_presencas||[]).some(r => r.participante === p.id && r.dia === d))
    && !ss.some(s => s.participante === p.id && s.tipo === '4dias' && ['sorteado','ganhador','retirado','ausente'].includes(s.status)))
    .map(p => ({id:p.id, nome:p.nome})).sort((a, b) => a.nome.localeCompare(b.nome)); }
function sorteioEleg(ev, dia){ const ss = T.sorteios || [];
  return (T.evento_participantes||[]).filter(p => p.evento === ev && (T.evento_presencas||[]).some(r => r.participante === p.id && r.dia === dia)
    && !ss.some(s => s.participante === p.id && (s.tipo || 'dia') === 'dia' && (['sorteado','ganhador','retirado'].includes(s.status) || (s.status === 'ausente' && s.dia === dia))))
    .map(p => ({id:p.id, nome:p.nome})).sort((a, b) => a.nome.localeCompare(b.nome)); }
window.supabase = { createClient: () => ({
  from: t => new Q(t),
  rpc: async (n, args) => (window.__rpc = window.__rpc || []).push([n, args]) && n === 'trocar_escalado' ? (() => {
      const e = T.escalas.find(x => x.id === args.p_escala_id); if (!e) return {data:null, error:{message:'Escala não encontrada.'}};
      const fs = JSON.parse(JSON.stringify(e.d.funcoes || [])), f = fs.find(x => x.nome === args.p_funcao_atual), ix = f ? (f.pessoas||[]).indexOf(args.p_nome_atual) : -1;
      if (ix < 0) return {data:null, error:{message:'Pessoa não encontrada nessa função.'}};
      f.pessoas.splice(ix, 1); const novo = args.p_nome_novo || args.p_nome_atual, fn = args.p_funcao_nova || args.p_funcao_atual;
      let g = fs.find(x => x.nome === fn); if (!g) fs.push(g = {nome:fn, pessoas:[]}); g.pessoas.push(novo); e.d.funcoes = fs; return {data:fs, error:null}; })()
    : n === 'conta_do_whatsapp' ? (() => { const w = String(args.p_whats||'').replace(/\D/g,'').slice(-11); const o = T.pessoas.find(q => sessao && q.id !== sessao.user.id && String(q.whatsapp||'').replace(/\D/g,'').slice(-11) === w && (q.status||'aprovado') !== 'removido');
        return {data: o ? [{email: String(o.email).replace(/^(.{2})[^@]*(@.*)$/, '$1•••$2'), provedor:'email'}] : [], error:null}; })()
    : n === 'transferir_pessoa' ? (() => { const o = T.pessoas.find(q => q.id === args.p_de); if (!o) return {data:null, error:{message:'conta antiga sem cadastro'}};
        T.pessoas = T.pessoas.filter(q => q.id !== args.p_para); T.pessoas.push({...o, id:args.p_para, status:'aprovado'}); o.status = 'removido'; T.cadastros = T.cadastros.filter(c => c.id !== args.p_para); return {data:null, error:null}; })()
    : n === 'pode_sortear' ? (() => { const eu = T.pessoas.find(p => sessao && p.id===sessao.user.id) || {}; return {data: eu.papel === 'admin' || !!eu.gestao || !!eu.sorteador, error:null}; })()
    : n === 'sorteio_link_tela' ? (() => { T.sorteio_telas = T.sorteio_telas || []; if (args.p_trocar) T.sorteio_telas = T.sorteio_telas.filter(x => x.evento !== args.p_evento);
        let x = T.sorteio_telas.find(x => x.evento === args.p_evento); if (!x) T.sorteio_telas.push(x = {evento:args.p_evento, token:'tk'+Math.random().toString(36).slice(2,12)}); return {data:x.token, error:null}; })()
    : n === 'sorteio_definir_premio' ? (() => { const mAnt = ((T.sorteio_estado || []).find(x => x.evento === args.p_evento) || {}).modo; T.sorteio_estado = (T.sorteio_estado || []).filter(x => x.evento !== args.p_evento); T.sorteio_estado.push({evento:args.p_evento, modo:mAnt, premio:args.p_premio||''}); return {data:null, error:null}; })()
    : n === 'sorteio_premio' ? {data: ((T.sorteio_estado || []).find(x => x.evento === args.p_evento) || {}).premio || '', error:null}
    : n === 'sorteio_tela' ? (() => { const x = (T.sorteio_telas||[]).find(x => x.token === args.p_token); if (!x) return {data:{ok:false}, error:null};
        const ev = T.eventos.find(e => e.id === x.evento) || {d:{}}, dia = new Date().toLocaleDateString('en-CA', {timeZone:'America/Sao_Paulo'}), modo = ((T.sorteio_estado || []).find(e => e.evento === x.evento) || {}).modo || 'dia', nomes = (modo === '4dias' ? sorteioEleg4(x.evento) : sorteioEleg(x.evento, dia)).map(e => e.nome);
        const ult = (T.sorteios||[]).filter(s => s.evento === x.evento).sort((a, b) => String(b.em).localeCompare(String(a.em)))[0];
        return {data:{ok:true, evento:x.evento, titulo:ev.d.titulo||'', dia, modo, concorrendo:nomes.length, nomes, premio: ((T.sorteio_estado || []).find(e => e.evento === x.evento) || {}).premio || '', ultimo: ult ? {id:ult.id, nome:ult.nome, premio:ult.premio, status:ult.status, rodada:ult.rodada, em:ult.em} : null}, error:null}; })()
    : n === 'sorteio_elegiveis_4dias' ? {data: sorteioEleg4(args.p_evento), error:null}
    : n === 'sorteio_modo' ? {data: ((T.sorteio_estado || []).find(x => x.evento === args.p_evento) || {}).modo || 'dia', error:null}
    : n === 'sorteio_definir_modo' ? (() => { T.sorteio_estado = T.sorteio_estado || []; let x = T.sorteio_estado.find(e => e.evento === args.p_evento); if (!x) T.sorteio_estado.push(x = {evento:args.p_evento, premio:''}); x.modo = args.p_modo; return {data:null, error:null}; })()
    : n === 'sorteio_elegiveis' ? {data: sorteioEleg(args.p_evento, args.p_dia), error:null}
    : n === 'sortear' ? (() => { T.sorteios = T.sorteios || [];
        if (T.sorteios.some(s => s.evento === args.p_evento && s.status === 'sorteado')) return {data:null, error:{message:'Confirme (ganhador / retirou / ausente) o sorteado atual antes de sortear de novo.'}};
        const tipo = args.p_tipo === '4dias' ? '4dias' : 'dia', l = tipo === '4dias' ? sorteioEleg4(args.p_evento) : sorteioEleg(args.p_evento, args.p_dia); if (!l.length) return {data:null, error:{message:'Ninguém disponível para sortear neste dia.'}};
        const e = l[Math.floor(Math.random() * l.length)], r = {id:'s-'+Math.random().toString(36).slice(2,10), evento:args.p_evento, dia:args.p_dia, participante:e.id, nome:e.nome, premio:args.p_premio||'', status:'sorteado',
          rodada: T.sorteios.filter(s => s.evento === args.p_evento).reduce((m, s) => Math.max(m, s.rodada), 0) + 1, elegiveis:l.length, tipo, em:new Date().toISOString(), atualizado_em:new Date().toISOString()};
        T.sorteios.push(r); return {data:r, error:null}; })()
    : n === 'sorteio_marcar' ? (() => { const s = (T.sorteios||[]).find(x => x.id === args.p_id); if (!s) return {data:null, error:{message:'Sorteio não encontrado.'}}; s.status = args.p_status; s.atualizado_em = new Date().toISOString(); return {data:s, error:null}; })()
    : n === 'autocheckin_info' ? (() => { const ev = T.eventos.find(e => e.id === args.p_evento); if (!ev) return {data:null, error:null}; const h = new Date().toLocaleDateString('en-CA', {timeZone:'America/Sao_Paulo'});
        const aberto = !!ev.d.autoCheckin && (ev.d.dias || []).includes(h); return {data:{titulo:ev.d.titulo, img:ev.d.img||null, hoje: aberto ? h : null, aberto, abre:'19:30', fecha:'22:00'}, error:null}; })()
    : n === 'autocheckin_buscar' ? (() => { const h = new Date().toLocaleDateString('en-CA', {timeZone:'America/Sao_Paulo'}), nn = s => String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().split(/\s+/).filter(w => w.length >= 2);
        const q = nn(args.p_nome); if (q.length < 2) return {data:[], error:null};
        return {data:(T.evento_participantes||[]).filter(p => p.evento === args.p_evento && q.every(w => nn(p.nome).includes(w))).sort((a, b) => a.nome.localeCompare(b.nome)).slice(0, 3)
          .map(p => ({id:p.id, nome:p.nome, ja_presente:(T.evento_presencas||[]).some(r => r.participante === p.id && r.dia === h)})), error:null}; })()
    : n === 'autocheckin_confirmar' ? (() => { const h = new Date().toLocaleDateString('en-CA', {timeZone:'America/Sao_Paulo'}); T.evento_autocheckin = T.evento_autocheckin || []; T.evento_presencas = T.evento_presencas || [];
        const p = (T.evento_participantes||[]).find(x => x.id === args.p_participante && x.evento === args.p_evento); if (!p) return {data:null, error:{message:'Participante não encontrado.'}};
        const u = T.evento_autocheckin.find(x => x.evento === args.p_evento && x.dia === h && x.aparelho === args.p_aparelho);
        if (u && u.participante !== p.id) return {data:null, error:{message:'Este celular já fez o check-in de outra pessoa hoje. Procure a equipe de Check-in.'}};
        if (T.evento_presencas.some(r => r.participante === p.id && r.dia === h)) return {data:{ok:true, nome:p.nome, ja:true, dia:h}, error:null};
        if (!u) T.evento_autocheckin.push({evento:args.p_evento, dia:h, aparelho:args.p_aparelho, participante:p.id});
        T.evento_presencas.push({participante:p.id, dia:h, por_nome:'QR Code (auto check-in)', em:new Date().toISOString()}); return {data:{ok:true, nome:p.nome, ja:false, dia:h}, error:null}; })()
    : n === 'sorteio_remover' ? (() => { const a = (T.sorteios||[]).length; T.sorteios = (T.sorteios||[]).filter(s => s.id !== args.p_id); return a === T.sorteios.length ? {data:null, error:{message:'Registro não encontrado.'}} : {data:null, error:null}; })()
    : n === 'sorteio_limpar_tudo' ? (() => { const a = (T.sorteios||[]).length; T.sorteios = (T.sorteios||[]).filter(s => s.evento !== args.p_evento); return {data:a - T.sorteios.length, error:null}; })()
    : n === 'sorteio_reincluir_todos' ? (() => { let k = 0; (T.sorteios||[]).forEach(s => { if (s.evento === args.p_evento && s.status !== 'liberado') { s.status = 'liberado'; k++; } }); return {data:k, error:null}; })()
    : n === 'checklist_confirmar' ? (() => { const m = T.checklist_marcas.find(q => q.data === args.p_data && q.culto === args.p_culto && q.item === args.p_item); if (!m) return {data:null, error:{message:'Item ainda não marcado.'}};
        const eu = T.pessoas.find(p => sessao && p.id===sessao.user.id) || {}; if (m.por !== sessao.user.id && !m.confirmado_por) Object.assign(m, {confirmado_por:sessao.user.id, confirmado_nome: eu.apelido || String(eu.nome||'').split(' ')[0], confirmado_em:new Date().toISOString()}); return {data:null, error:null}; })()
    : n === 'midia_agenda_pessoas' ? {data: T.pessoas.filter(p => (p.status || 'aprovado') === 'aprovado' && !p.banco && (p.papel === 'admin' || p.midia_agenda)).map(p => ({id:p.id, nome:p.nome, apelido:p.apelido})), error:null}
    : n === 'pode_midia_agenda' ? {data: !!T.pessoas.find(p => sessao && p.id === sessao.user.id && (p.papel === 'admin' || p.midia_agenda)), error:null}
    : n === 've_checklist' ? (() => { const eu = T.pessoas.find(p => sessao && p.id === sessao.user.id && (p.status || 'aprovado') === 'aprovado' && !p.banco); if (!eu) return {data:false, error:null};
        const nn = s => String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim(), h = new Date().toLocaleDateString('en-CA', {timeZone:'America/Sao_Paulo'});
        const fim = new Date(new Date(h + 'T12:00:00Z').getTime() + 7 * 864e5).toISOString().slice(0,10);
        const esc = T.escalas.some(e => ['midia','staff'].includes(e.d.area) && e.d.data >= h && e.d.data <= fim && (e.d.funcoes || []).some(f => (f.pessoas || []).some(n => nn(n) && (nn(n) === nn(eu.apelido) || nn(n) === nn(eu.nome)))));
        return {data: eu.papel === 'admin' || !!eu.midia || !!eu.gestao || esc, error:null}; })()
    : n === 'checklist_meu_status' ? (async () => { const eu = T.pessoas.find(p => sessao && p.id === sessao.user.id && (p.status || 'aprovado') === 'aprovado' && !p.banco);
        const nn = s => String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
        const bate = n => eu && (nn(n) === nn(eu.apelido) && nn(eu.apelido) || nn(n) === nn(eu.nome));
        const det = []; T.escalas.filter(e => ['midia','staff'].includes(e.d.area) && e.d.data === args.p_data && e.d.culto === args.p_culto).forEach(esc =>
          ((esc.d.funcoes) || []).filter(f => (f.pessoas || []).some(bate)).forEach(f => { const fn = /^apoio [12]$/.test(nn(f.nome)) ? 'Apoio' : nn(f.nome) === 'checagem' ? 'Gestão de culto' : f.nome;
            if ((T.checklist_itens || []).some(i => i.ativo && (i.area || 'midia') === esc.d.area && nn(i.funcao) === nn(fn)) && !det.some(x => x.funcao === fn)) det.push({area:esc.d.area, funcao:fn}); }));
        const fns = det.map(x => x.funcao);
        const admin = !!eu && eu.papel === 'admin', hojeX = new Date().toLocaleDateString('en-CA', {timeZone:'America/Sao_Paulo'}) === args.p_data;
        const ck = (await window.supabase.createClient().rpc('fez_checkin', args)).data === true;
        return {data:{admin, funcoes:fns, detalhe:det, hoje:hojeX, checkin:ck, pode_marcar: admin || (hojeX && fns.length > 0 && ck)}, error:null}; })()
    : n === 'fez_checkin' && T.escalas.some(e => e.d.data === args.p_data && e.d.culto === args.p_culto && e.d.cultoNome) ? (() => {
        // Culto especial (Congresso): vale a presença da entrada (lista de presença), como no banco.
        const eu = T.pessoas.find(p => sessao && p.id === sessao.user.id) || {}, nn = s => String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
        const ok = (T.evento_presencas||[]).some(r => r.dia === args.p_data && (T.evento_participantes||[]).some(pp => pp.id === r.participante && [nn(eu.apelido), nn(eu.nome)].filter(Boolean).includes(nn(pp.nome))));
        return {data: ok, error:null}; })()
    : n === 'fez_checkin' ? {data: !!(T.checkin_marcas||[]).some(c => c.data === args.p_data && c.culto === args.p_culto && c.ci) || localStorage.getItem('mockFezCheckin') === '1', error:null} : n === 'escalas_publicas' ? {data: T.escalas.filter(r => r.data >= args.p_de && r.data <= args.p_ate).sort((a,b) => a.data.localeCompare(b.data)).map(r => { const d = JSON.parse(JSON.stringify(r.d)); const qtd = (d.funcoes||[]).reduce((s,f) => s + (f.pessoas||[]).filter(x => String(x).trim()).length, 0); delete d.funcoes; return {id:r.id, d:{...d, qtd}}; }), error:null} : n === 'pessoas_nomes' ? {data: sessao ? T.pessoas.map(p => ({id:p.id, nome:p.nome, apelido:p.apelido})) : [], error:null} : {data:null, error:null},
  channel: () => ({ on(){ return this; }, subscribe(){ return this; } }), removeChannel(){},
  storage: { from: () => ({ upload: async () => ({data:{}, error:null}), getPublicUrl: () => ({data:{publicUrl:'imagens/rede-igPrev.webp'}}) }) },
  auth: {
    getSession: async () => ({data:{session:sessao}}),
    onAuthStateChange: cb => { ouvintes.push(cb); setTimeout(() => cb('INITIAL_SESSION', sessao), 0); return {data:{subscription:{unsubscribe(){}}}}; },
    signInWithPassword: async ({email, password}) => { if (password !== 'senha1234') return {data:{}, error:{code:'invalid_credentials', message:'Invalid login credentials'}}; sessao = {user:{id:U.novo, email, user_metadata:{}}}; emitir('SIGNED_IN'); return {data:{session:sessao}, error:null}; },
    signUp: async ({email}) => { window.__cadastro = email; return {data:{user:{id:'x', identities:[{}]}, session:null}, error:null}; },
    resetPasswordForEmail: async email => { window.__recuperar = email; return {data:{}, error:null}; },
    updateUser: async ({password}) => { window.__novaSenha = password; return {data:{}, error:null}; },
    signInWithOAuth: async ({provider}) => { window.__oauth = provider; return {data:{}, error:null}; },
    signOut: async () => { sessao = null; emitir('SIGNED_OUT'); return {error:null}; } } }) };
})();
