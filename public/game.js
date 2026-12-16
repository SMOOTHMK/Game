const socket = io();
const $ = id => document.getElementById(id);
const screens = ["menu", "lobby", "game"];
const canvas = $("arena");
const ctx = canvas.getContext("2d");
ctx.imageSmoothingEnabled = false;

let mySlot = 0;
let roomCode = "";
let isHost = false;
let roomData = null;
let gameState = null;
let selectedVehicle = "buggy";
let keys = { left: false, right: false, jump: false };
let lastInput = "";
let overlayTimer = null;

function showScreen(name) {
  screens.forEach(id => $(id).classList.toggle("hidden", id !== name));
}

function setMessage(id, message) {
  $(id).textContent = message || "";
}

function setConnection(online) {
  $("connectionDot").classList.toggle("online", online);
  $("connectionText").textContent = online ? "CONNECTED" : "RECONNECTING";
}

socket.on("connect", () => setConnection(true));
socket.on("disconnect", () => setConnection(false));

function playerName() {
  return $("playerName").value.trim().slice(0, 14) || "PLAYER";
}

$("createBtn").addEventListener("click", () => {
  setMessage("menuMessage", "Creating room...");
  socket.emit("createRoom", { name: playerName() }, result => {
    if (!result.ok) return setMessage("menuMessage", result.error);
    enterRoom(result);
  });
});

$("joinBtn").addEventListener("click", () => {
  const code = $("roomCode").value.trim().toUpperCase();
  if (code.length !== 5) return setMessage("menuMessage", "Enter the 5-character room code.");
  setMessage("menuMessage", "Joining room...");
  socket.emit("joinRoom", { code, name: playerName() }, result => {
    if (!result.ok) return setMessage("menuMessage", result.error);
    enterRoom(result);
  });
});

function enterRoom(result) {
  roomCode = result.code;
  mySlot = result.slot;
  isHost = mySlot === 1;
  $("roomCodeDisplay").textContent = roomCode;
  $("startBtn").classList.toggle("hidden", !isHost);
  $("startBtn").disabled = true;
  showScreen("lobby");
  setMessage("lobbyMessage", "Share the code and wait for your opponent.");
}

$("copyBtn").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(roomCode);
    $("copyBtn").textContent = "COPIED!";
    setTimeout(() => $("copyBtn").textContent = "COPY CODE", 1200);
  } catch {
    setMessage("lobbyMessage", "Room code: " + roomCode);
  }
});

document.querySelectorAll(".vehicle-option").forEach(button => {
  button.addEventListener("click", () => {
    selectedVehicle = button.dataset.vehicle;
    document.querySelectorAll(".vehicle-option").forEach(item => item.classList.toggle("selected", item === button));
    socket.emit("setVehicle", selectedVehicle);
  });
});

$("startBtn").addEventListener("click", () => socket.emit("startGame"));
$("leaveBtn").addEventListener("click", () => location.reload());
$("backBtn").addEventListener("click", () => {
  showScreen("lobby");
  setMessage("lobbyMessage", "Match ended. Start another match when ready.");
});

socket.on("roomUpdate", data => {
  roomData = data;
  $("roomCodeDisplay").textContent = data.code;
  const p1 = data.players.find(p => p.slot === 1);
  const p2 = data.players.find(p => p.slot === 2);
  $("p1Name").textContent = p1 ? p1.name : "WAITING...";
  $("p2Name").textContent = p2 ? p2.name : "WAITING...";
  $("p1Status").textContent = p1 ? p1.vehicle.toUpperCase() : "NOT CONNECTED";
  $("p2Status").textContent = p2 ? p2.vehicle.toUpperCase() : "NOT CONNECTED";
  $("startBtn").disabled = !(isHost && p1 && p2);
  if (!p2) setMessage("lobbyMessage", "Waiting for another player to join...");
  else setMessage("lobbyMessage", isHost ? "Opponent connected. Choose a vehicle and start!" : "Connected! Waiting for the host to start.");
});

socket.on("notice", message => {
  setMessage("lobbyMessage", message);
  showScreen("lobby");
});

socket.on("gameState", state => {
  gameState = state;
  if ($("game").classList.contains("hidden")) showScreen("game");
  $("score1").textContent = state.score[1];
  $("score2").textContent = state.score[2];
  $("mapLabel").textContent = ({ sunset: "SUNSET DUNES", frost: "FROST YARD", foundry: "THE FOUNDRY" })[state.map] || "ARENA";
  drawGame(state);
});

socket.on("roundResult", result => {
  $("score1").textContent = result.score[1];
  $("score2").textContent = result.score[2];
  showOverlay("PLAYER " + result.winner + " WINS THE ROUND!", result.matchWinner ? "MATCH POINT!" : "Next round loading...");
});

socket.on("matchOver", result => {
  showOverlay("PLAYER " + result.winner + " WINS!", "First to five • Back to room to play again");
  $("gameMessage").textContent = "Match complete!";
});

function showOverlay(title, subtitle) {
  $("overlayTitle").textContent = title;
  $("overlayText").textContent = subtitle;
  $("gameOverlay").classList.remove("hidden");
  clearTimeout(overlayTimer);
  overlayTimer = setTimeout(() => $("gameOverlay").classList.add("hidden"), 1700);
}

function sendInput() {
  const next = JSON.stringify(keys);
  if (next !== lastInput) {
    lastInput = next;
    socket.emit("input", keys);
  }
}

window.addEventListener("keydown", event => {
  const key = event.key.toLowerCase();
  if (["arrowleft", "arrowright", "arrowup", " "].includes(key)) event.preventDefault();
  if (key === "a" || key === "arrowleft") keys.left = true;
  if (key === "d" || key === "arrowright") keys.right = true;
  if (key === "w" || key === "arrowup" || key === " ") keys.jump = true;
  sendInput();
});
window.addEventListener("keyup", event => {
  const key = event.key.toLowerCase();
  if (key === "a" || key === "arrowleft") keys.left = false;
  if (key === "d" || key === "arrowright") keys.right = false;
  if (key === "w" || key === "arrowup" || key === " ") keys.jump = false;
  sendInput();
});
window.addEventListener("blur", () => {
  keys = { left: false, right: false, jump: false };
  sendInput();
});

function pixelRect(x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function drawBackground(map) {
  const palettes = {
    sunset: { sky: "#ef936d", far: "#bb665b", near: "#75475b", ground: "#49344d", top: "#f6c16d" },
    frost: { sky: "#8dcbdc", far: "#6c9bb9", near: "#466b91", ground: "#263e62", top: "#d9f6f5" },
    foundry: { sky: "#56516b", far: "#45445e", near: "#30354f", ground: "#24283b", top: "#ff9b45" }
  };
  const p = palettes[map] || palettes.sunset;
  pixelRect(0, 0, 900, 500, p.sky);
  for (let i = 0; i < 8; i++) {
    const x = i * 128 - 20;
    pixelRect(x, 90 + (i % 3) * 18, 70, 12, "#ffffff22");
    pixelRect(x + 14, 78 + (i % 3) * 18, 40, 12, "#ffffff22");
  }
  pixelRect(0, 285, 900, 145, p.far);
  for (let i = 0; i < 9; i++) {
    const x = i * 112;
    pixelRect(x, 255 + (i % 2) * 25, 56, 175, p.near);
    pixelRect(x + 12, 235 + (i % 2) * 25, 32, 20, p.near);
  }
  pixelRect(0, 430, 900, 70, p.ground);
  pixelRect(0, 430, 900, 7, p.top);
  for (let x = 12; x < 900; x += 42) pixelRect(x, 451, 18, 3, "#ffffff20");
  if (map === "foundry") {
    for (let x = 70; x < 900; x += 210) {
      pixelRect(x, 160, 12, 270, "#282b3c");
      pixelRect(x - 15, 160, 42, 9, "#ff9b45");
    }
  }
  if (map === "frost") {
    for (let x = 35; x < 900; x += 170) pixelRect(x, 422, 42, 8, "#d9f6f5");
  }
}

function drawVehicle(player) {
  const colors = {
    buggy: player.slot === 1 ? "#ff9b45" : "#62d9d2",
    truck: player.slot === 1 ? "#e87942" : "#4a9bd7",
    racer: player.slot === 1 ? "#f5c85f" : "#9ce58c"
  };
  const color = colors[player.vehicle] || colors.buggy;
  const w = player.vehicle === "truck" ? 68 : 58;
  const h = player.vehicle === "truck" ? 34 : player.vehicle === "racer" ? 25 : 29;
  ctx.save();
  ctx.translate(player.x, player.y);
  ctx.rotate(player.angle || 0);
  pixelRect(-w / 2 + 3, -h / 2 + 4, w - 6, h - 7, "#172033");
  pixelRect(-w / 2, -h / 2, w, h - 7, color);
  pixelRect(-w / 2 + 10, -h / 2 - 5, w - 23, 7, "#26364e");
  pixelRect(-w / 2 + 16, -h / 2 - 4, 10, 5, "#a8e8ed");
  pixelRect(w / 2 - 11, -h / 2 - 4, 7, 5, "#a8e8ed");
  pixelRect(-w / 2 + 3, h / 2 - 8, 14, 12, "#111827");
  pixelRect(w / 2 - 17, h / 2 - 8, 14, 12, "#111827");
  pixelRect(-w / 2 + 7, h / 2 - 5, 6, 6, "#aebbd0");
  pixelRect(w / 2 - 13, h / 2 - 5, 6, 6, "#aebbd0");
  pixelRect(player.slot === 1 ? -w / 2 : w / 2 - 5, -h / 2 - 10, 5, 5, "#fff2a6");
  ctx.restore();
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 13px Rajdhani";
  ctx.textAlign = "center";
  ctx.fillText("P" + player.slot, player.x, player.y - h / 2 - 19);
}

function drawGame(state) {
  drawBackground(state.map);
  state.players.forEach(drawVehicle);
  ctx.fillStyle = "#ffffffaa";
  ctx.font = "bold 12px Rajdhani";
  ctx.textAlign = "left";
  ctx.fillText("FIRST TO 5", 14, 24);
}

function renderIdle() {
  if (!gameState && !$("game").classList.contains("hidden")) {
    drawBackground("sunset");
  }
}
