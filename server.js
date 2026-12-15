const http = require('http'), fs = require('fs'), path = require('path');
const { WebSocketServer } = require('ws');
const { TikTokLiveConnection, WebcastEvent } = require('tiktok-live-connector');

const user = (process.argv[2] || process.env.TIKTOK_USER || '').replace('@', '').trim();
if (!user) { console.log('Il manque TIKTOK_USER'); process.exit(1); }
const PORT = process.env.PORT || 8080;
process.on('uncaughtException', e => console.log('Erreur :', e && e.message));
process.on('unhandledRejection', e => console.log('Erreur :', e && e.message || e));

// Sert la version la plus récente du jeu (celle qui a le plus grand numéro VERSION), quel que soit le nom du fichier
let page = null, best = -1;
for (const n of fs.readdirSync(__dirname)) {
  if (!/\.html?$/i.test(n)) continue;
  const txt = fs.readFileSync(path.join(__dirname, n), 'utf8'), m = txt.slice(0, 300).match(/VERSION (\d+)/), v = m ? +m[1] : 0;
  console.log('Fichier trouvé :', n, 'version', v);
  if (v > best) { best = v; page = txt; }
}
const srv = http.createServer((q, r) => {
  const p = q.url.split('?')[0];
  if (p === '/health') { r.writeHead(200); return r.end('ok'); }
  if (p !== '/' || !page) { r.writeHead(404); return r.end('introuvable'); }
  r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  r.end(page);
});
const wss = new WebSocketServer({ server: srv });
let ok = false;
wss.on('connection', ws => { ws.send(JSON.stringify({ t: 'status', ok })); ws.on('message', () => {}); });
const send = o => { const s = JSON.stringify(o); wss.clients.forEach(c => c.readyState === 1 && c.send(s)); };
srv.listen(PORT, () => console.log('Jeu prêt, live suivi : @' + user + ', version du jeu : ' + best));

let tt, retry;
function go() {
  clearTimeout(retry);
  tt = new TikTokLiveConnection(user, process.env.EULER_API_KEY ? { signApiKey: process.env.EULER_API_KEY } : {});
  tt.on(WebcastEvent.CHAT, d => {
    const u = (d.user && d.user.uniqueId) || d.uniqueId; if (!u || !d.comment) return;
    console.log('chat', u, d.comment); send({ t: 'chat', u, m: d.comment });
  });
  tt.on(WebcastEvent.GIFT, d => {
    const gd = d.giftDetails || {};
    if ((gd.giftType === 1 || d.giftType === 1) && !d.repeatEnd) return;
    const u = (d.user && d.user.uniqueId) || d.uniqueId || 'quelqu un', name = gd.giftName || d.giftName || 'un cadeau';
    console.log('cadeau', u, name); send({ t: 'gift', u, name, n: d.repeatCount || 1 });
  });
  tt.on('disconnected', () => { ok = false; send({ t: 'status', ok }); retry = setTimeout(go, 10000); });
  tt.connect()
    .then(() => { ok = true; send({ t: 'status', ok }); console.log('Connecté au live de @' + user); })
    .catch(e => { ok = false; send({ t: 'status', ok }); console.log('Live introuvable ou refusé. Nouvel essai dans 10 s. ' + (e && e.message || e)); retry = setTimeout(go, 10000); });
}
go();
