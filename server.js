const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 3000;

app.use(express.static("public"));
app.get("/health", (_req, res) => res.json({ ok: true, game: "Pixel Crash Arena" }));

const rooms = new Map();
const MAPS = ["sunset", "frost", "foundry"];
const VEHICLES = ["buggy", "truck", "racer"];
const TICK_RATE = 30;
const GROUND_Y = 430;

function makeCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  do {
    code = Array.from({ length: 5 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
  } while (rooms.has(code));
  return code;
}

function makePlayer(id, slot) {
  return {
    id,
    slot,
    name: slot === 1 ? "PLAYER 1" : "PLAYER 2",
    vehicle: slot === 1 ? "buggy" : "truck",
    x: slot === 1 ? 170 : 730,
    y: GROUND_Y - 35,
    vx: 0,
    vy: 0,
    angle: slot === 1 ? 0 : Math.PI,
    onGround: true,
    input: { left: false, right: false, jump: false },
    jumpReady: true
  };
}

function publicRoom(room) {
  return {
    code: room.code,
    status: room.status,
    map: room.map,
    score: room.score,
    players: Object.values(room.players).map(p => ({
      slot: p.slot,
      name: p.name,
      vehicle: p.vehicle
    }))
  };
}

function emitRoom(room) {
  io.to(room.code).emit("roomUpdate", publicRoom(room));
}

function resetRound(room) {
  const players = Object.values(room.players);
  players.forEach(p => {
    p.x = p.slot === 1 ? 170 : 730;
    p.y = GROUND_Y - 35;
    p.vx = 0;
    p.vy = 0;
    p.angle = p.slot === 1 ? 0 : Math.PI;
    p.onGround = true;
    p.input = { left: false, right: false, jump: false };
    p.jumpReady = true;
  });
  room.roundEndsAt = 0;
}

function startRound(room) {
  room.status = "playing";
  room.roundEndsAt = 0;
  resetRound(room);
  emitRoom(room);
}

function endRound(room, winnerSlot) {
  if (room.status !== "playing") return;
  room.score[winnerSlot] += 1;
  room.status = "roundOver";
  room.roundEndsAt = Date.now() + 1800;
  io.to(room.code).emit("roundResult", {
    winner: winnerSlot,
    score: room.score,
    matchWinner: room.score[winnerSlot] >= 5
  });
}

io.on("connection", socket => {
  socket.on("createRoom", ({ name } = {}, reply = () => {}) => {
    const code = makeCode();
    const room = {
      code,
      host: socket.id,
      players: {},
      status: "waiting",
      map: MAPS[0],
      mapIndex: 0,
      score: { 1: 0, 2: 0 },
      roundEndsAt: 0
    };
    room.players[socket.id] = makePlayer(socket.id, 1);
    rooms.set(code, room);
    socket.join(code);
    reply({ ok: true, code, slot: 1 });
    emitRoom(room);
  });

  socket.on("joinRoom", ({ code, name } = {}, reply = () => {}) => {
    const normalized = String(code || "").trim().toUpperCase();
    const room = rooms.get(normalized);
    if (!room) return reply({ ok: false, error: "Room not found. Check the code." });
    if (room.status !== "waiting") return reply({ ok: false, error: "That match has already started." });
    if (Object.keys(room.players).length >= 2) return reply({ ok: false, error: "That room is full." });

    const player = makePlayer(socket.id, 2);
    if (name && String(name).trim()) player.name = String(name).trim().slice(0, 14);
    room.players[socket.id] = player;
    socket.join(normalized);
    reply({ ok: true, code: normalized, slot: 2 });
    emitRoom(room);
  });

  socket.on("setVehicle", vehicle => {
    for (const room of rooms.values()) {
      const player = room.players[socket.id];
      if (player && room.status === "waiting" && VEHICLES.includes(vehicle)) {
        player.vehicle = vehicle;
        emitRoom(room);
        break;
      }
    }
  });

  socket.on("startGame", () => {
    for (const room of rooms.values()) {
      if (room.host === socket.id && Object.keys(room.players).length === 2 && (room.status === "waiting" || room.status === "finished")) {
        room.score = { 1: 0, 2: 0 };
        startRound(room);
        break;
      }
    }
  });

  socket.on("input", controls => {
    for (const room of rooms.values()) {
      const player = room.players[socket.id];
      if (!player || room.status !== "playing") continue;
      player.input = {
        left: !!controls.left,
        right: !!controls.right,
        jump: !!controls.jump
      };
      break;
    }
  });

  socket.on("disconnect", () => {
    for (const [code, room] of rooms.entries()) {
      if (!room.players[socket.id]) continue;
      delete room.players[socket.id];
      if (Object.keys(room.players).length === 0) {
        rooms.delete(code);
      } else {
        room.status = "waiting";
        room.score = { 1: 0, 2: 0 };
        room.host = Object.keys(room.players)[0];
        emitRoom(room);
        io.to(room.host).emit("notice", "Your opponent disconnected. Waiting for another player.");
      }
    }
  });
});

function vehicleStats(type) {
  if (type === "truck") return { width: 68, height: 34, accel: 0.34, jump: 10.4 };
  if (type === "racer") return { width: 58, height: 25, accel: 0.48, jump: 9.6 };
  return { width: 58, height: 29, accel: 0.42, jump: 10 };
}

function updatePlayer(p) {
  const stats = vehicleStats(p.vehicle);
  if (p.input.left) p.vx -= stats.accel;
  if (p.input.right) p.vx += stats.accel;
  p.vx *= p.onGround ? 0.91 : 0.985;
  p.vx = Math.max(-6.5, Math.min(6.5, p.vx));

  if (p.input.jump && p.jumpReady && p.onGround) {
    p.vy = -stats.jump;
    p.onGround = false;
    p.jumpReady = false;
  }
  if (!p.input.jump) p.jumpReady = true;

  p.vy += 0.48;
  p.vy = Math.min(p.vy, 11);
  p.x += p.vx;
  p.y += p.vy;
  p.angle += p.vx * 0.008;

  const half = stats.width / 2;
  if (p.x < half + 8) { p.x = half + 8; p.vx *= -0.25; }
  if (p.x > 900 - half - 8) { p.x = 900 - half - 8; p.vx *= -0.25; }
  if (p.y + stats.height / 2 >= GROUND_Y) {
    p.y = GROUND_Y - stats.height / 2;
    p.vy = 0;
    p.onGround = true;
    p.angle *= 0.82;
  } else {
    p.onGround = false;
  }
}

function checkHit(room) {
  const players = Object.values(room.players);
  if (players.length !== 2) return;
  const [a, b] = players;
  const sa = vehicleStats(a.vehicle);
  const sb = vehicleStats(b.vehicle);
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  if (dx < (sa.width + sb.width) * 0.42 && dy < (sa.height + sb.height) * 0.42) {
    const aIsAbove = a.y < b.y - 7;
    const bIsAbove = b.y < a.y - 7;
    const aFast = Math.abs(a.vx) + Math.abs(a.vy) > 3.2;
    const bFast = Math.abs(b.vx) + Math.abs(b.vy) > 3.2;
    if (aIsAbove && (aFast || a.vy > 1.5)) return endRound(room, 1);
    if (bIsAbove && (bFast || b.vy > 1.5)) return endRound(room, 2);
    if (dx > 0) {
      const push = Math.max(1, 3.8 - dx * 0.03);
      a.vx -= Math.sign(a.x - b.x) * push * 0.5;
      b.vx += Math.sign(a.x - b.x) * push * 0.5;
    }
  }
}

setInterval(() => {
  for (const room of rooms.values()) {
    if (room.status === "roundOver" && room.roundEndsAt && Date.now() >= room.roundEndsAt) {
      const winner = room.score[1] >= 5 ? 1 : room.score[2] >= 5 ? 2 : 0;
      if (winner) {
        room.status = "finished";
        io.to(room.code).emit("matchOver", { winner, score: room.score });
      } else {
        room.mapIndex = (room.mapIndex + 1) % MAPS.length;
        room.map = MAPS[room.mapIndex];
        startRound(room);
      }
    }
    if (room.status !== "playing") continue;
    Object.values(room.players).forEach(updatePlayer);
    checkHit(room);
    io.to(room.code).emit("gameState", {
      map: room.map,
      score: room.score,
      players: Object.values(room.players).map(p => ({
        slot: p.slot, vehicle: p.vehicle, x: p.x, y: p.y,
        vx: p.vx, vy: p.vy, angle: p.angle
      }))
    });
  }
}, 1000 / TICK_RATE);

server.listen(PORT, () => {
  console.log("Pixel Crash Arena running on port " + PORT);
});
