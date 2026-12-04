/* Base comum dos testes por parte (Quadro, Escala por dia, Início): servidor local + Supabase simulado.
   Precisa de dados-exportados/ (fica só no computador, fora do GitHub). */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = path.join(__dirname, '..'), PUB = path.join(RAIZ, 'public');
const ler = n => JSON.parse(fs.readFileSync(path.join(RAIZ, 'dados-exportados', n), 'utf8'));
module.exports = async function base(nome, porta, ajustarDados){
  const SAIDA = process.argv[2] || path.join(RAIZ, 'teste', 'capturas'); fs.mkdirSync(SAIDA, { recursive: true });
  const DADOS = { config: ler('config.json'), escalas: ler('escalas.json'), avisos: ler('avisos.json'), eventos: ler('eventos.json') };
  if (ajustarDados) ajustarDados(DADOS);
  const MOCK = 'window.__DADOS = ' + JSON.stringify(DADOS) + ';\n' + fs.readFileSync(path.join(__dirname, 'mock-supabase.js'), 'utf8');
  const TIPOS = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.webp':'image/webp', '.png':'image/png', '.svg':'image/svg+xml' };
  const srv = http.createServer((req, res) => {
    const u = decodeURIComponent(req.url.split('?')[0].split('#')[0]);
    if (u.endsWith('/vendor/supabase-2.117.3.js')) { res.writeHead(200, {'content-type':'text/javascript'}); return res.end(MOCK); }
    let f = path.join(PUB, u === '/' ? 'index.html' : u); if (u !== '/' && u.endsWith('/')) f = path.join(f, 'index.html');
    if (!f.startsWith(PUB) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, {'content-type': TIPOS[path.extname(f)] || 'application/octet-stream'}); fs.createReadStream(f).pipe(res);
  });
  await new Promise(r => srv.listen(porta, r));
  const browser = await chromium.launch();
  const t = { falhas:0, ok:0, DADOS };
  t.conferir = (cond, msg) => { if (cond) { t.ok++; console.log('  ok  ' + msg); } else { t.falhas++; console.log('  FALHOU  ' + msg); } };
  t.abrir = async (papel, hash = '', opc = {}) => {
    const ctx = await browser.newContext({ viewport: opc.viewport || { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', acceptDownloads: true });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    const page = await ctx.newPage(); page.erros = [];
    page.on('pageerror', e => page.erros.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)/.test((m.location()||{}).url || '')) page.erros.push(m.text()); });
    await page.addInitScript(([p, extra]) => { try { if (p) localStorage.setItem('mockPapel', p); localStorage.setItem('tutorialVisto', '1'); Object.entries(extra || {}).forEach(([k, v]) => localStorage.setItem(k, v)); } catch(e){} }, [papel, opc.storage]);
    await page.goto('http://localhost:' + porta + '/' + hash);
    await page.waitForSelector('#tabs button');
    await page.waitForFunction(() => !/Carregando/.test((document.querySelector('#view')||{}).textContent || ''));
    return page;
  };
  t.abas = p => p.$$eval('#tabs button', bs => bs.map(b => b.dataset.tab));
  t.foto = (p, n) => p.screenshot({ path: path.join(SAIDA, nome + '-' + n + '.png'), fullPage: true });
  t.ir = async (p, aba) => { await p.click('#tabs button[data-tab="' + aba + '"]'); await p.waitForTimeout(200); };
  t.fim = async () => { await browser.close(); srv.close(); console.log('\n' + t.ok + ' ok, ' + t.falhas + ' falha(s)'); process.exit(t.falhas ? 1 : 0); };
  return t;
};
