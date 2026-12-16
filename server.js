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
const MAPS = ["sunset", "frost", "foundry", "jungle", "volcano", "neon", "skytemple", "candy"];
const VEHICLES = ["buggy", "monster", "racer", "tractor", "tank", "rally", "kart", "bus", "pickup", "drill", "rocket", "bike"];
const TICK_RATE = 30;
const ARENA = { width: 900, height: 500, floor: 430, ceiling: 92, wall: 4 };

function pickRandom(list) { return list[Math.floor(Math.random() * list.length)]; }
function pickNextMap(room) {
  const choices = MAPS.filter(map => map !== room.map);
  room.map = pickRandom(choices);
}
function makeCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  do { code = Array.from({ length: 5 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join(""); }
  while (rooms.has(code));
  return code;
}
function vehicleStats(type) {
  const all = {
    buggy:   { width: 58, height: 29, accel: .42, jump: 12.0, weight: 1.0 },
    monster: { width: 78, height: 42, accel: .29, jump: 11.4, weight: 1.45 },
    racer:   { width: 62, height: 24, accel: .53, jump: 11.8, weight: .85 },
    tractor: { width: 70, height: 38, accel: .30, jump: 11.3, weight: 1.3 },
    tank:    { width: 76, height: 36, accel: .27, jump: 11.0, weight: 1.6 },
    rally:   { width: 66, height: 28, accel: .46, jump: 10.0, weight: 1.0 },
    kart:    { width: 52, height: 23, accel: .56, jump: 12.2, weight: .75 },
    bus:     { width: 82, height: 44, accel: .25, jump: 10.8, weight: 1.7 },
    pickup:  { width: 72, height: 34, accel: .35, jump: 11.5, weight: 1.2 },
    drill:   { width: 74, height: 35, accel: .32, jump: 11.2, weight: 1.35 },
    rocket:  { width: 68, height: 25, accel: .50, jump: 12.0, weight: .9 },
    bike:    { width: 62, height: 25, accel: .46, jump: 10.0, weight: .85 }
  };
  return all[type] || all.buggy;
}
function headPosition(p) {
  const s = vehicleStats(p.vehicle);
  // The helmet follows the vehicle's rotation instead of staying upright.
  const localX = 4, localY = -s.height / 2 - 16;
  const angle = p.angle || 0;
  return {
    x: p.x + localX * Math.cos(angle) - localY * Math.sin(angle),
    y: p.y + localX * Math.sin(angle) + localY * Math.cos(angle),
    r: 7
  };
}
function makePlayer(id, slot, name) {
  const vehicle = pickRandom(VEHICLES);
  const p = {
    id, slot, name: name || (slot === 1 ? "PLAYER 1" : "PLAYER 2"),
    vehicle, x: slot === 1 ? 160 : 740, y: ARENA.floor - vehicleStats(vehicle).height / 2,
    vx: 0, vy: 0, angle: 0, angularVelocity: 0, onGround: true,
    input: { left: false, right: false, jump: false }, jumpReady: true
  };
  return p;
}
function publicRoom(room) {
  return { code: room.code, status: room.status, map: room.map, score: room.lives, lives: room.lives,
    players: Object.values(room.players).map(p => ({ slot: p.slot, name: p.name, vehicle: p.vehicle })) };
}
function emitRoom(room) { io.to(room.code).emit("roomUpdate", publicRoom(room)); }
function resetRound(room) {
  for (const p of Object.values(room.players)) {
    p.vehicle = pickRandom(VEHICLES);
    const stats = vehicleStats(p.vehicle);
    p.x = p.slot === 1 ? 160 : 740;
    p.y = ARENA.floor - stats.height / 2;
    p.vx = 0; p.vy = 0; p.angle = 0; p.angularVelocity = 0;
    p.onGround = true; p.input = { left: false, right: false, jump: false }; p.jumpReady = true;
  }
  room.roundEndsAt = 0;
}
function startRound(room) {
  room.status = "playing";
  room.roundEndsAt = 0;
  resetRound(room);
  emitRoom(room);
  io.to(room.code).emit("roundStart", { map: room.map, vehicles: Object.values(room.players).map(p => ({ slot: p.slot, vehicle: p.vehicle })) });
}
function endRound(room, loser, reason) {
  if (room.status !== "playing") return;
  const winner = loser === 1 ? 2 : 1;
  const p = Object.values(room.players).find(player => player.slot === loser);
  const head = p ? headPosition(p) : { x: 0, y: 0, r: 9 };
  room.lives[loser] = Math.max(0, room.lives[loser] - 1);
  room.status = "roundOver";
  room.roundEndsAt = Date.now() + 1800;
  io.to(room.code).emit("roundResult", {
    winner, loser, reason, score: room.lives, lives: room.lives,
    matchWinner: room.lives[loser] <= 0,
    head: { x: head.x, y: head.y, vx: p ? p.vx * .6 : 0, vy: -5.5, slot: loser }
  });
}
function joinRoom(socket, room, slot, name, reply) {
  const p = makePlayer(socket.id, slot, name);
  room.players[socket.id] = p;
  socket.join(room.code);
  reply({ ok: true, code: room.code, slot });
  emitRoom(room);
}

io.on("connection", socket => {
  socket.on("createRoom", ({ name } = {}, reply = () => {}) => {
    const code = makeCode();
    const room = { code, host: socket.id, players: {}, status: "waiting", map: pickRandom(MAPS),
      score: { 1: 0, 2: 0 }, lives: { 1: 5, 2: 5 }, roundEndsAt: 0 };
    rooms.set(code, room);
    joinRoom(socket, room, 1, String(name || "PLAYER").trim().slice(0, 14), reply);
  });
  socket.on("joinRoom", ({ code, name } = {}, reply = () => {}) => {
    const normalized = String(code || "").trim().toUpperCase();
    const room = rooms.get(normalized);
    if (!room) return reply({ ok: false, error: "Room not found. Check the code." });
    if (room.status !== "waiting") return reply({ ok: false, error: "That room is not waiting for players." });
    if (Object.keys(room.players).length >= 2) return reply({ ok: false, error: "That room is full." });
    joinRoom(socket, room, 2, String(name || "PLAYER").trim().slice(0, 14), reply);
  });
  socket.on("startGame", () => {
    for (const room of rooms.values()) {
      if (room.host === socket.id && Object.keys(room.players).length === 2 &&
          (room.status === "waiting" || room.status === "finished")) {
        room.score = { 1: 0, 2: 0 };
        room.lives = { 1: 5, 2: 5 };
        pickNextMap(room);
        startRound(room);
        break;
      }
    }
  });
  socket.on("input", controls => {
    for (const room of rooms.values()) {
      const p = room.players[socket.id];
      if (!p || room.status !== "playing") continue;
      p.input = { left: !!controls.left, right: !!controls.right, jump: !!controls.jump };
      break;
    }
  });
  socket.on("disconnect", () => {
    for (const [code, room] of rooms.entries()) {
      if (!room.players[socket.id]) continue;
      delete room.players[socket.id];
      if (!Object.keys(room.players).length) rooms.delete(code);
      else {
        room.status = "waiting";
        room.score = { 1: 0, 2: 0 };
        room.lives = { 1: 5, 2: 5 };
        room.host = Object.keys(room.players)[0];
        emitRoom(room);
        io.to(room.host).emit("notice", "Your opponent disconnected. Waiting for another player.");
      }
    }
  });
});

function groundGap(map) {
  const gaps = {
    sunset:[385,515], frost:[250,365], foundry:[520,665], jungle:[400,535],
    volcano:[300,475], neon:[420,545], skytemple:[350,520], candy:[220,350]
  };
  return gaps[map] || [385,515];
}

function mapPlatforms(map) {
  const layouts = {
    sunset:[[235,345,335],[570,690,315]],
    frost:[[150,285,330],[600,760,300]],
    foundry:[[170,310,320],[535,700,345]],
    jungle:[[260,390,325],[560,720,300]],
    volcano:[[145,290,340],[610,770,315]],
    neon:[[180,330,325],[570,735,305]],
    skytemple:[[240,390,315],[565,735,330]],
    candy:[[145,300,320],[590,755,315]]
  };
  return layouts[map] || layouts.sunset;
}

function updatePlayer(p, map) {
  const stats = vehicleStats(p.vehicle);
  const steer = (p.input.right ? 1 : 0) - (p.input.left ? 1 : 0);

  // On the ground, A/D drives. In the air, horizontal momentum is preserved
  // and A/D rotates the vehicle like a freely tumbling arcade car.
  if (p.onGround) {
    if (steer && p.vx * steer < -0.5) p.vx *= .94;
    p.vx += steer * stats.accel;
    p.vx *= .94;
    p.vx = Math.max(-7.2, Math.min(7.2, p.vx));
    p.angularVelocity *= .72;
    p.angle *= .82;
  } else {
    p.angularVelocity += steer * .012;
    p.angularVelocity = Math.max(-.16, Math.min(.16, p.angularVelocity));
    p.angularVelocity *= .992;
    p.angle += p.angularVelocity;
    // No air steering force: the jump keeps travelling in its launch direction.
    p.vx *= .998;
    p.vx = Math.max(-7.2, Math.min(7.2, p.vx));
  }

  if (p.input.jump && p.jumpReady && p.onGround) {
    p.vy = -stats.jump;
    p.onGround = false;
    p.jumpReady = false;
    p.angularVelocity = 0;
  }
  if (!p.input.jump) p.jumpReady = true;

  const previousBottom = p.y + stats.height / 2;
  p.vy = Math.min(p.vy + .38, 11.5);
  p.x += p.vx;
  p.y += p.vy;
  p.onGround = false;
  if (p.vy >= 0) {
    for (const [left, right, top] of mapPlatforms(map)) {
      const overlaps = p.x + stats.width / 2 > left && p.x - stats.width / 2 < right;
      const crossedTop = previousBottom <= top && p.y + stats.height / 2 >= top;
      if (overlaps && crossedTop) {
        p.y = top - stats.height / 2;
        p.vy = 0;
        p.onGround = true;
        break;
      }
    }
  }
  const gap = groundGap(map);
  const overGap = p.x > gap[0] - stats.width / 2 && p.x < gap[1] + stats.width / 2;
  if (!p.onGround && !overGap && p.y + stats.height / 2 >= ARENA.floor) {
    p.y = ARENA.floor - stats.height / 2;
    p.vy = 0;
    p.onGround = true;
    p.angularVelocity = 0;
  }
}
function circleHitsVehicle(head, vehicle) {
  const s = vehicleStats(vehicle.vehicle);
  const nearestX = Math.max(vehicle.x - s.width / 2, Math.min(head.x, vehicle.x + s.width / 2));
  const nearestY = Math.max(vehicle.y - s.height / 2, Math.min(head.y, vehicle.y + s.height / 2));
  const dx = head.x - nearestX, dy = head.y - nearestY;
  return dx * dx + dy * dy <= head.r * head.r;
}
function collideVehicles(room) {
  const players = Object.values(room.players);
  if (players.length !== 2) return;
  const [a, b] = players;
  const sa = vehicleStats(a.vehicle), sb = vehicleStats(b.vehicle);
  const overlapX = (sa.width + sb.width) / 2 - Math.abs(a.x - b.x);
  const overlapY = (sa.height + sb.height) / 2 - Math.abs(a.y - b.y);
  if (overlapX <= 0 || overlapY <= 0) return;
  const direction = a.x <= b.x ? -1 : 1;
  const totalMass = sa.weight + sb.weight;
  const separation = Math.min(overlapX / 2 + 1, 8);
  a.x += direction * separation * (sb.weight / totalMass);
  b.x -= direction * separation * (sa.weight / totalMass);
  const impact = Math.max(1.8, Math.abs(a.vx - b.vx) * .55);
  if (a.x < b.x) {
    a.vx -= impact * (sb.weight / totalMass);
    b.vx += impact * (sa.weight / totalMass);
  } else {
    a.vx += impact * (sb.weight / totalMass);
    b.vx -= impact * (sa.weight / totalMass);
  }
  a.vx = Math.max(-6.5, Math.min(6.5, a.vx));
  b.vx = Math.max(-6.5, Math.min(6.5, b.vx));
}
function checkHeadHits(room) {
  const players = Object.values(room.players);
  if (players.length !== 2) return;
  const [a, b] = players;
  for (const p of players) {
    const head = headPosition(p);
    if (head.y - head.r <= ARENA.ceiling) return endRound(room, p.slot, "ceiling");
    if (head.x - head.r <= ARENA.wall || head.x + head.r >= ARENA.width - ARENA.wall)
      return endRound(room, p.slot, "wall");
    if (p.x < -35 || p.x > ARENA.width + 35 || p.y < -45 || p.y > ARENA.height + 45)
      return endRound(room, p.slot, "out");
  }
  const ah = headPosition(a), bh = headPosition(b);
  // A helmet touching solid ground or a platform is an instant knockout.
  for (const [p, head] of [[a, ah], [b, bh]]) {
    const gap = groundGap(room.map);
    const onFloor = head.x >= 0 && head.x <= ARENA.width &&
      !(head.x > gap[0] && head.x < gap[1]) &&
      head.y + head.r >= ARENA.floor;
    if (onFloor) return endRound(room, p.slot, "ground");
    // Platforms are solid to vehicles, but their undersides must not
    // instantly knock a driver out just because the vehicle jumps upward.
    // A helmet only loses when it lands onto a platform from above.
    for (const [left, right, top] of mapPlatforms(room.map)) {
      if (head.x + head.r > left && head.x - head.r < right &&
          head.y + head.r >= top && head.y - head.r < top + 3 && p.vy >= 0) {
        return endRound(room, p.slot, "ground");
      }
    }
  }
  if (circleHitsVehicle(ah, a)) return endRound(room, 1, "self");
  if (circleHitsVehicle(bh, b)) return endRound(room, 2, "self");
  if (circleHitsVehicle(ah, b)) return endRound(room, 1, "head");
  if (circleHitsVehicle(bh, a)) return endRound(room, 2, "head");
}
function sendGameState(room) {
  io.to(room.code).emit("gameState", {
    map: room.map, score: room.lives, lives: room.lives,
    players: Object.values(room.players).map(p => {
      const h = headPosition(p);
      return { slot: p.slot, vehicle: p.vehicle, x: p.x, y: p.y, vx: p.vx, vy: p.vy,
        angle: p.angle, headX: h.x, headY: h.y };
    })
  });
}
setInterval(() => {
  for (const room of rooms.values()) {
    if (room.status === "roundOver" && room.roundEndsAt && Date.now() >= room.roundEndsAt) {
      if (room.lives[1] <= 0 || room.lives[2] <= 0) {
        const winner = room.lives[1] <= 0 ? 2 : 1;
        room.status = "finished";
        io.to(room.code).emit("matchOver", { winner, lives: room.lives });
      } else {
        pickNextMap(room);
        startRound(room);
      }
    }
    if (room.status !== "playing") continue;
    Object.values(room.players).forEach(p => updatePlayer(p, room.map));
    checkHeadHits(room);
    if (room.status === "playing") collideVehicles(room);
    sendGameState(room);
  }
}, 1000 / TICK_RATE);

server.listen(PORT, () => console.log("Pixel Crash Arena running on port " + PORT));
