const http = require("http");
const WebSocket = require("ws");

const PORT = Number(process.env.PORT || 10000);
const rooms = new Map();

const server = http.createServer((req, res) => {
  if (req.url === "/" || req.url === "/health") {
    res.writeHead(200, {
      "content-type": "application/json"
    });
    return res.end(JSON.stringify({
      ok: true,
      service: "fire-zone-server",
      rooms: rooms.size
    }));
  }
  res.writeHead(404);
  res.end("Not found");
});

const wss = new WebSocket.Server({
  noServer: true,
  maxPayload: 16384
});

function send(ws, data) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(data));
  }
}

function broadcast(room, data, except) {
  const message = JSON.stringify(data);
  for (const client of room.values()) {
    if (client.ws !== except &&
        client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(message);
    }
  }
}

function remove(ws) {
  if (!ws.roomCode || !ws.clientId) return;

  const room = rooms.get(ws.roomCode);
  if (!room) return;

  room.delete(ws.clientId);
  broadcast(room, {t:"l", i:ws.clientId});

  if (room.size === 0) {
    rooms.delete(ws.roomCode);
  }
}

server.on("upgrade", (req, socket, head) => {
  console.log("[WS] Solicitud:", req.url);

  if (req.url !== "/" && req.url !== "/ws") {
    console.log("[WS] Ruta rechazada");
    socket.destroy();
    return;
  }

  wss.handleUpgrade(req, socket, head, ws => {
    wss.emit("connection", ws, req);
  });
});

wss.on("connection", (ws) => {
  console.log("[WS] Cliente conectado");

  ws.on("message", raw => {
    const rawText = raw.toString();
    console.log("[WS] Mensaje:", rawText.slice(0,300));

    let msg;
    try {
      msg = JSON.parse(rawText);
    } catch {
      return;
    }

    if (!ws.roomCode) {
      if (msg.t !== "join") return;

      const code = String(msg.c || "").toUpperCase();
      const role = String(msg.r || "");

      if (!/^[A-Z0-9_-]{3,12}$/.test(code)) return;
      if (!["host","guest","spec","p"].includes(role)) return;

      let room = rooms.get(code);

      if (!room) {
        room = new Map();
        rooms.set(code, room);
      }

      if (room.size >= 12) {
        send(ws, {t:"err",m:"Sala llena"});
        return;
      }

      const id = Math.random().toString(36).slice(2,12);
      ws.roomCode = code;
      ws.clientId = id;

      room.set(id, {ws, presence:{}});
      send(ws, {t:"ok",i:id});

      const snapshot = {};
      for (const [key, client] of room) {
        if (key !== id) snapshot[key] = client.presence;
      }

      send(ws, {t:"s",o:snapshot});
      broadcast(room,{t:"p",i:id,d:{}},ws);
      return;
    }

    const room = rooms.get(ws.roomCode);
    const client = room && room.get(ws.clientId);
    if (!client) return;

    if (msg.t === "p" && msg.d &&
        typeof msg.d === "object" &&
        !Array.isArray(msg.d)) {
      client.presence = {
        ...client.presence,
        ...msg.d
      };

      broadcast(room,{
        t:"p",
        i:ws.clientId,
        d:msg.d
      },ws);
    }
  });

  ws.on("close", (code) => {
    console.log("[WS] Desconectado:", code);
    remove(ws);
  });

  ws.on("error", error => {
    console.log("[WS] Error:", error.message);
    remove(ws);
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log("FIRE ZONE server listening on", PORT);
});
