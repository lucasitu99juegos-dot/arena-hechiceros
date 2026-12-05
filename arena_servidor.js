
// Servidor multijugador para Arena de Hechiceros
const WebSocket = require('ws');
const crypto = require('crypto');

const wss = new WebSocket.Server({ port: process.env.PORT || 8080 });
const rooms = new Map();
const clients = new Map();

const makeCode = () => {
  let c;
  do {
    c = crypto.randomBytes(3).toString('hex').toUpperCase();
  } while (rooms.has(c));
  return c;
};

const send = (ws, data) => {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
};

function list() {
  return [...rooms.entries()]
    .map(([code, room]) => ({ code, count: room.size }))
    .filter(r => r.count > 0);
}

function broadcast(room, data, except) {
  for (const ws of room.values()) {
    if (ws !== except) send(ws, data);
  }
}

function leave(ws) {
  const info = clients.get(ws);
  if (!info) return;
  const room = rooms.get(info.code);
  if (room) {
    room.delete(info.id);
    broadcast(room, { type: 'peer-left', id: info.id });
    if (!room.size) rooms.delete(info.code);
  }
  clients.delete(ws);
  send(ws, { type: 'left' });
}

wss.on('connection', ws => {
  const id = crypto.randomUUID();
  clients.set(ws, { id, code: null });

  ws.on('message', raw => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    const info = clients.get(ws);
    if (!info) return;

    if (m.type === 'list') {
      send(ws, { type: 'rooms', rooms: list() });
      return;
    }

    if (m.type === 'create') {
      if (info.code) leave(ws);
      const code = makeCode();
      const room = new Map();
      room.set(id, ws);
      rooms.set(code, room);
      info.code = code;
      send(ws, { type: 'joined', id, code, players: [] });
      return;
    }

    if (m.type === 'join') {
      const code = String(m.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const room = rooms.get(code);
      if (!room) return send(ws, { type: 'error', message: 'No existe esa sala.' });
      if (room.size >= 12) return send(ws, { type: 'error', message: 'La sala está llena (máximo 12).' });
      if (info.code) leave(ws);
      const players = [...room.entries()].map(([pid]) => ({ id: pid }));
      room.set(id, ws);
      info.code = code;
      send(ws, { type: 'joined', id, code, players });
      broadcast(room, { type: 'peer-joined', player: { id } }, ws);
      return;
    }

    if (m.type === 'leave') {
      leave(ws);
      return;
    }

    if (!info.code) return;
    const room = rooms.get(info.code);
    if (!room) return;

    if (m.type === 'state') {
      const state = {
        type: 'state', id,
        x: Number(m.x) || 0,
        y: Number(m.y) || 0,
        z: Number(m.z) || 0,
        yaw: Number(m.yaw) || 0
      };
      broadcast(room, state, ws);
    } else if (m.type === 'action') {
      const allowed = ['attack', 'blue', 'red', 'purple'];
      if (allowed.includes(m.action)) {
        broadcast(room, { type: 'action', id, action: m.action }, ws);
      }
    }
  });

  ws.on('close', () => leave(ws));
});

console.log('Arena de Hechiceros server listening on', process.env.PORT || 8080);
