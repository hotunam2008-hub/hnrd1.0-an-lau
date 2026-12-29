// Máy chủ game ăn lẩu: không cần cài thư viện nào.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const PORT = process.env.PORT || 3000;
const COOK_MS = 4000;
const FOODS = ['🥩','🦐','🍄','🥬','🌽','🍢','🦀','🥟','🦑','🍜','🥚','🐟'];
const newDish = () => FOODS[Math.floor(Math.random() * FOODS.length)];

let dishes = Array.from({ length: 16 }, (_, i) => ({ id: i, food: newDish() }));
let pot = [];                              // { id, food, seat, at }
const seats = [null, null, null, null];    // { token, name, res, hold, eaten, say, sayAt }
let nextId = 1, chat = [];

const state = () => ({
  now: Date.now(), cookMs: COOK_MS, dishes, pot, chat,
  seats: seats.map(p => p && { name: p.name, hold: p.hold, eaten: p.eaten, say: p.say, sayAt: p.sayAt })
});
const send = (res, data) => res.write('data: ' + JSON.stringify(data) + '\n\n');
const broadcast = () => { const s = state(); seats.forEach(p => p && p.res && send(p.res, s)); };
const clean = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);

function act(p, seat, m) {
  if (m.type === 'take' && !p.hold) {                 // gắp đồ sống trên đĩa
    const d = dishes[m.id];
    if (!d || !d.food) return;
    p.hold = d.food; d.food = null;
    setTimeout(() => { d.food = newDish(); broadcast(); }, 5000);
  } else if (m.type === 'cook' && p.hold && pot.length < 12) {   // nhúng vào nồi
    pot.push({ id: nextId++, food: p.hold, seat, at: Date.now() }); p.hold = null;
  } else if (m.type === 'eat') {                      // gắp từ nồi ra ăn
    const i = pot.findIndex(x => x.id === m.id);
    if (i < 0 || Date.now() - pot[i].at < COOK_MS) return;
    pot.splice(i, 1); p.eaten++; p.say = 'Ngon quá! 😋'; p.sayAt = Date.now();
  } else if (m.type === 'say') {
    const text = clean(m.text, 80);
    if (!text) return;
    p.say = text; p.sayAt = Date.now();
    chat = [...chat, { name: p.name, text }].slice(-30);
  }
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'GET' && url.pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return fs.createReadStream(path.join(__dirname, 'public', 'index.html')).pipe(res);
  }
  if (req.method === 'GET' && url.pathname === '/events') {     // vào bàn
    const seat = Number(url.searchParams.get('seat'));
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
    if (![0,1,2,3].includes(seat) || seats[seat]) { send(res, { error: 'Ghế này đã có người, chọn ghế khác nhé.' }); return res.end(); }
    const p = seats[seat] = { token: crypto.randomUUID(), name: clean(url.searchParams.get('name'), 16) || 'Khách ' + (seat + 1),
      res, hold: null, eaten: 0, say: '', sayAt: 0 };
    send(res, { you: { seat, token: p.token } });
    broadcast();
    const ping = setInterval(() => res.write(': ping\n\n'), 20000);
    req.on('close', () => { clearInterval(ping); if (seats[seat] === p) seats[seat] = null; broadcast(); });
    return;
  }
  if (req.method === 'GET' && url.pathname === '/state') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(state()));
  }
  if (req.method === 'POST' && url.pathname === '/act') {
    let body = '';
    req.on('data', c => { body += c; if (body.length > 2000) req.destroy(); });
    req.on('end', () => {
      try {
        const m = JSON.parse(body), seat = seats.findIndex(p => p && p.token === m.token);
        if (seat >= 0) { act(seats[seat], seat, m); broadcast(); }
        res.writeHead(seat >= 0 ? 204 : 403).end();
      } catch { res.writeHead(400).end(); }
    });
    return;
  }
  res.writeHead(404).end();
}).listen(PORT, () => console.log('Game chạy tại http://localhost:' + PORT));
