const http = require("http");
const WebSocket = require("ws");

const PORT = Number(process.env.PORT || 10000);
const MAX_ROOMS = Number(process.env.MAX_ROOMS || 5000);
const MAX_CLIENTS_PER_ROOM = Number(process.env.MAX_CLIENTS_PER_ROOM || 12);
const MAX_PRESENCE_BYTES = 8 * 1024;

const rooms = new Map();

const httpServer = http.createServer((req, res) => {
  if (req.url === "/" || req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    return res.end(JSON.stringify({ ok: true, service: "fire-zone-server", rooms: rooms.size }));
  }
  res.writeHead(404);
  res.end("Not found");
});

const wss = new WebSocket.Server({
  noServer: true,
  maxPayload: 16 * 1024
});

function send(ws, obj) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
}

function roomSnapshot(room, excludeId) {
  const out = {};
  for (const [id, client] of room) {
    if (id !== excludeId && client.ws.readyState === WebSocket.OPEN) out[id] = client.presence;
  }
  return out;
}

function broadcast(room, obj, except) {
  const msg = JSON.stringify(obj);
  for (const client of room.values()) {
    if (client.ws !== except && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(msg);
    }
  }
}

function removeClient(ws) {
  const code = ws.roomCode;
  const id = ws.clientId;
  if (!code || !id) return;
  const room = rooms.get(code);
  if (!room) return;
  room.delete(id);
  broadcast(room, { t: "l", i: id });
  if (room.size === 0) rooms.delete(code);
  ws.roomCode = null;
  ws.clientId = null;
}

wss.on("connection", (ws) => {
  ws.on("message", (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }

    if (!ws.roomCode) {
      if (!msg || msg.t !== "join") {
        send(ws, { t: "err", m: "Primero debes entrar a una sala" });
        return;
      }

      const code = String(msg.c || "").trim().toUpperCase();
      const role = String(msg.r || "");
      if (!/^[A-Z0-9_-]{3,12}$/.test(code)) {
        send(ws, { t: "err", m: "Código de sala inválido" });
        return;
      }
      if (!["host", "guest", "spec", "p"].includes(role)) {
        send(ws, { t: "err", m: "Rol de sala inválido" });
        return;
      }

      let room = rooms.get(code);
      if (!room) {
        if (rooms.size >= MAX_ROOMS) {
          send(ws, { t: "err", m: "Servidor lleno; intenta más tarde" });
          return;
        }
        room = new Map();
        rooms.set(code, room);
      }
      if (room.size >= MAX_CLIENTS_PER_ROOM) {
        send(ws, { t: "err", m: "La sala está llena" });
        return;
      }

      const id = Math.random().toString(36).slice(2, 12);
      ws.roomCode = code;
      ws.clientId = id;
      room.set(id, { ws, presence: {} });

      send(ws, { t: "ok", i: id });
      send(ws, { t: "s", o: roomSnapshot(room, id) });
      broadcast(room, { t: "p", i: id, d: {} }, ws);
      return;
    }

    const room = rooms.get(ws.roomCode);
    if (!room) return;
    const client = room.get(ws.clientId);
    if (!client) return;

    if (msg && msg.t === "p" && msg.d && typeof msg.d === "object" && !Array.isArray(msg.d)) {
      const bytes = Buffer.byteLength(JSON.stringify(msg.d), "utf8");
      if (bytes > MAX_PRESENCE_BYTES) return;
      client.presence = { ...client.presence, ...msg.d };
      broadcast(room, { t: "p", i: ws.clientId, d: msg.d }, ws);
    }
  });

  ws.on("close", () => removeClient(ws));
  ws.on("error", () => removeClient(ws));
});

httpServer.on("upgrade", (req, socket, head) => {
  if (req.url !== "/" && req.url !== "/ws") {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
});

httpServer.listen(PORT, "0.0.0.0", () => {
  console.log(`FIRE ZONE server listening on ${PORT}`);
});

setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.readyState === WebSocket.OPEN) {
      if (ws.isAlive === false) { ws.terminate(); continue; }
      ws.isAlive = false;
      ws.ping();
    }
  }
}, 30000).unref();

wss.on("connection", (ws) => {
  ws.isAlive = true;
  ws.on("pong", () => { ws.isAlive = true; });
});
