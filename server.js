// Serveur : donne le jeu (jeu.html) et envoie le chat / les cadeaux TikTok au jeu.
// Local : node server.js ton_pseudo      Hébergé (Render) : variable TIKTOK_USER (+ PORT automatique)
// Optionnel : variable EULER_API_KEY (clé gratuite sur eulerstream.com) si la connexion TikTok est refusée.
const http = require('http'), fs = require('fs'), path = require('path');
const { WebSocketServer } = require('ws');
const { TikTokLiveConnection, WebcastEvent } = require('tiktok-live-connector');

const user = (process.argv[2] || process.env.TIKTOK_USER || '').replace('@', '').trim();
if (!user) { console.log('Utilisation : node server.js ton_pseudo_tiktok'); process.exit(1); }
const PORT = process.env.PORT || 8080;
process.on('uncaughtException', e => console.log('Erreur :', e && e.message));
process.on('unhandledRejection', e => console.log('Erreur :', e && e.message || e));

const srv = http.createServer((q, r) => {
  const p = q.url.split('?')[0];
  if (p === '/health') { r.writeHead(200); return r.end('ok'); }
  if (p !== '/' && p !== '/jeu.html') { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  fs.createReadStream(path.join(__dirname, 'jeu.html')).pipe(r);
});
const wss = new WebSocketServer({ server: srv });
wss.on('connection', ws => ws.on('message', () => {})); // les "ping" du jeu gardent le serveur éveillé
const send = o => { const s = JSON.stringify(o); wss.clients.forEach(c => c.readyState === 1 && c.send(s)); };
srv.listen(PORT, () => console.log('Jeu prêt sur le port ' + PORT + ' (live suivi : @' + user + ')'));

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
    if ((gd.giftType === 1 || d.giftType === 1) && !d.repeatEnd) return; // série de cadeaux en cours
    const u = (d.user && d.user.uniqueId) || d.uniqueId || 'quelqu’un', name = gd.giftName || d.giftName || 'un cadeau';
    console.log('cadeau', u, name); send({ t: 'gift', u, name, n: d.repeatCount || 1 });
  });
  tt.on('disconnected', () => { console.log('Déconnecté, nouvel essai dans 10 s'); retry = setTimeout(go, 10000); });
  tt.connect()
    .then(() => console.log('Connecté au live de @' + user))
    .catch(e => { console.log('Live introuvable ou refusé (lance ton live TikTok). Nouvel essai dans 10 s. ' + (e && e.message || e)); retry = setTimeout(go, 10000); });
}
go();
