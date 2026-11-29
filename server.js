
const http = require('http');
const WebSocket = require('ws');

const PORT = process.env.PORT || 10000;

const server = http.createServer((req, res) => {
  if (req.url === '/' || req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      ok: true,
      service: 'fire-zone-server',
      rooms: rooms.size
    }));
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

const wss = new WebSocket.Server({ noServer: true });
const rooms = new Map();
let nextId = 1;

server.on('upgrade', (req, socket, head) => {
  console.log('[WS] Solicitud:', req.url);

  if (req.url !== '/' && req.url !== '/ws') {
    console.log('[WS] Ruta rechazada:', req.url);
    socket.destroy();
    return;
  }

  wss.handleUpgrade(req, socket, head, ws => {
    wss.emit('connection', ws, req);
  });
});

wss.on('connection', (ws) => {
  const id = String(nextId++);
  let roomCode = null;

  console.log('[WS] Cliente conectado:', id);

  ws.send(JSON.stringify({ t: 'ok', i: id }));

  ws.on('message', raw => {
    console.log('[WS] Mensaje:', raw.toString().slice(0, 300));

    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (msg.t === 'join') {
      roomCode = String(msg.c || 'default');

      if (!rooms.has(roomCode)) {
        rooms.set(roomCode, new Set());
      }

      const room = rooms.get(roomCode);
      room.add(ws);

      ws.send(JSON.stringify({
        t: 's',
        o: []
      }));

      console.log('[WS] Sala:', roomCode, 'Jugadores:', room.size);
      return;
    }

    if (msg.t === 'p' && roomCode) {
      const room = rooms.get(roomCode);
      if (!room) return;

      for (const client of room) {
        if (client !== ws && client.readyState === WebSocket.OPEN) {
          client.send(JSON.stringify({
            t: 'p',
            i: id,
            d: msg.d
          }));
        }
      }
    }
  });

  ws.on('close', () => {
    console.log('[WS] Cliente desconectado:', id);

    if (!roomCode) return;

    const room = rooms.get(roomCode);
    if (!room) return;

    room.delete(ws);

    for (const client of room) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(JSON.stringify({ t: 'l', i: id }));
      }
    }

    if (room.size === 0) {
      rooms.delete(roomCode);
    }
  });

  ws.on('error', err => {
    console.log('[WS] Error:', err.message);
  });
});

server.listen(PORT, () => {
  console.log('FIRE ZONE server listening on', PORT);
});
