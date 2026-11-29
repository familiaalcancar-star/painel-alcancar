// Temporizador de palco: porte fiel do "Temporizador_Alcancar v1.0" (mesmas cores, limites e formato).
// O estado fica no banco (rpc temporizador_*); controle pelo celular (com login) e tela do altar por link (sem login).
const SB = window.supabase.createClient(window.PAINEL.url, window.PAINEL.chave, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' }
});
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Iguais ao original (common.js): formato mm:ss com sinal "−" no negativo e as 4 faixas de cor.
function format(seconds){const v=seconds>0?Math.ceil(seconds):Math.floor(seconds);const a=Math.abs(v);return (v<0?'−':'')+String(Math.floor(a/60)).padStart(2,'0')+':'+String(a%60).padStart(2,'0')}
function tone(seconds){return seconds<=0?'over':seconds<=60?'urgent':seconds<=180?'warning':'normal'}
function remaining(s,received){return s.remaining-(s.running?(performance.now()-received)/1000:0)}
const msgErro = e => String((e && e.message) || e || 'Falha de comunicação').replace(/^.*?:\s*(?=[A-ZÁÉÍÓÚ])/,'');
// Chamada ao banco com limite de tempo (como o original: 2,5 s).
async function rpc(nome, args){
  const t = new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error('Sem resposta'), {rede:true})), 2500));
  const r = await Promise.race([SB.rpc(nome, args || {}), t]);
  if (r.error) { const e = new Error(msgErro(r.error)); e.status = 400; throw e; }
  return r.data;
}
