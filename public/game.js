const socket = io();
const $ = id => document.getElementById(id);
const screens = ["menu", "lobby", "game"];
const canvas = $("arena");
const ctx = canvas.getContext("2d");
ctx.imageSmoothingEnabled = false;

let mySlot = 0, roomCode = "", isHost = false, gameState = null;
let keys = { left: false, right: false, jump: false };
let lastInput = "", overlayTimer = null, headPop = null, animationFrame = null;
const VEHICLE_NAMES = {
  buggy:"BUGGY", monster:"MONSTER TRUCK", racer:"SPEED RACER", tractor:"TRACTOR",
  tank:"MINI TANK", rally:"RALLY CAR", kart:"GO-KART", bus:"DOUBLE DECKER",
  pickup:"PICKUP", drill:"DRILL RIG", rocket:"ROCKET CAR", copter:"HOVER COPTER"
};
const MAP_NAMES = {
  sunset:"SUNSET DUNES", frost:"FROST YARD", foundry:"THE FOUNDRY", jungle:"JUNGLE RUINS",
  volcano:"VOLCANO PIT", neon:"NEON CITY", skytemple:"SKY TEMPLE", candy:"CANDY CANYON"
};

function showScreen(name) { screens.forEach(id => $(id).classList.toggle("hidden", id !== name)); }
function setMessage(id, message) { $(id).textContent = message || ""; }
function setConnection(online) {
  $("connectionDot").classList.toggle("online", online);
  $("connectionText").textContent = online ? "CONNECTED" : "RECONNECTING";
}
socket.on("connect", () => setConnection(true));
socket.on("disconnect", () => setConnection(false));
function playerName() { return $("playerName").value.trim().slice(0, 14) || "PLAYER"; }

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
  roomCode = result.code; mySlot = result.slot; isHost = mySlot === 1;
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
  } catch { setMessage("lobbyMessage", "Room code: " + roomCode); }
});
$("startBtn").addEventListener("click", () => socket.emit("startGame"));
$("leaveBtn").addEventListener("click", () => location.reload());
$("backBtn").addEventListener("click", () => {
  showScreen("lobby");
  setMessage("lobbyMessage", "Match finished. Host can start a rematch.");
});
socket.on("roomUpdate", data => {
  $("roomCodeDisplay").textContent = data.code;
  const p1 = data.players.find(p => p.slot === 1), p2 = data.players.find(p => p.slot === 2);
  $("p1Name").textContent = p1 ? p1.name : "WAITING...";
  $("p2Name").textContent = p2 ? p2.name : "WAITING...";
  $("p1Status").textContent = p1 ? VEHICLE_NAMES[p1.vehicle] : "NOT CONNECTED";
  $("p2Status").textContent = p2 ? VEHICLE_NAMES[p2.vehicle] : "NOT CONNECTED";
  $("startBtn").disabled = !(isHost && p1 && p2);
  setMessage("lobbyMessage", !p2 ? "Waiting for another player..." :
    (isHost ? "Both players ready. Vehicles are randomized every round!" : "Connected! Waiting for the host."));
});
socket.on("notice", message => { setMessage("lobbyMessage", message); showScreen("lobby"); });
socket.on("roundStart", data => {
  headPop = null;
  $("gameOverlay").classList.add("hidden");
  $("mapLabel").textContent = MAP_NAMES[data.map] || "ARENA";
  const own = data.vehicles.find(p => p.slot === mySlot);
  const other = data.vehicles.find(p => p.slot !== mySlot);
  setMessage("gameMessage", "Your ride: " + VEHICLE_NAMES[own.vehicle] + " • Opponent: " + VEHICLE_NAMES[other.vehicle]);
});
socket.on("gameState", state => {
  gameState = state;
  if ($("game").classList.contains("hidden")) showScreen("game");
  $("score1").textContent = state.score[1];
  $("score2").textContent = state.score[2];
  $("mapLabel").textContent = MAP_NAMES[state.map] || "ARENA";
  drawGame(state);
});
socket.on("roundResult", result => {
  $("score1").textContent = result.score[1];
  $("score2").textContent = result.score[2];
  const reasonText = {
    head:"HEAD HIT!",
    wall:"HEAD HIT THE WALL!",
    ceiling:"HEAD HIT THE CEILING!",
    out:"FELL OUT OF THE ARENA!"
  }[result.reason] || "KNOCKED OUT!";
  setMessage("gameMessage", "PLAYER " + result.loser + " — " + reasonText);
  headPop = { x:result.head.x, y:result.head.y, vx:result.head.vx, vy:result.head.vy, slot:result.head.slot, started:performance.now() };
  showOverlay("PLAYER " + result.winner + " WINS!", reasonText);
  animateHeadPop();
});
socket.on("matchOver", result => {
  showOverlay("PLAYER " + result.winner + " WINS THE MATCH!", "First to five • Host can start a rematch");
  $("gameMessage").textContent = "Match complete!";
});
function showOverlay(title, subtitle) {
  $("overlayTitle").textContent = title;
  $("overlayText").textContent = subtitle;
  $("gameOverlay").classList.remove("hidden");
  clearTimeout(overlayTimer);
  overlayTimer = setTimeout(() => $("gameOverlay").classList.add("hidden"), 2100);
}
function sendInput() {
  const next = JSON.stringify(keys);
  if (next !== lastInput) { lastInput = next; socket.emit("input", keys); }
}
window.addEventListener("keydown", event => {
  const key = event.key.toLowerCase();
  if (["arrowleft","arrowright","arrowup"," "].includes(key)) event.preventDefault();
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
window.addEventListener("blur", () => { keys = {left:false,right:false,jump:false}; sendInput(); });

function pixelRect(x,y,w,h,color) { ctx.fillStyle=color; ctx.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h)); }
function drawBackground(map) {
  const palettes = {
    sunset:{sky:"#ef936d",far:"#bb665b",near:"#75475b",ground:"#49344d",trim:"#f6c16d"},
    frost:{sky:"#8dcbdc",far:"#6c9bb9",near:"#466b91",ground:"#263e62",trim:"#d9f6f5"},
    foundry:{sky:"#56516b",far:"#45445e",near:"#30354f",ground:"#24283b",trim:"#ff9b45"},
    jungle:{sky:"#8dbb78",far:"#567f58",near:"#355b49",ground:"#263d36",trim:"#d7c56b"},
    volcano:{sky:"#6b4050",far:"#853e42",near:"#4d303f",ground:"#282637",trim:"#ff794d"},
    neon:{sky:"#282c69",far:"#3c4284",near:"#262d5b",ground:"#171d3b",trim:"#6ff5e5"},
    skytemple:{sky:"#9ac9ec",far:"#8b9ac9",near:"#586a9b",ground:"#39476e",trim:"#f4df9a"},
    candy:{sky:"#f1a9d0",far:"#c47ab1",near:"#805b9c",ground:"#513d70",trim:"#fff0a8"}
  };
  const p=palettes[map]||palettes.sunset;
  pixelRect(0,0,900,500,p.sky);
  for(let i=0;i<9;i++){const x=i*112;pixelRect(x,90+(i%3)*18,66,12,"#ffffff22");pixelRect(x+14,78+(i%3)*18,38,12,"#ffffff22");}
  pixelRect(0,285,900,145,p.far);
  for(let i=0;i<10;i++){const x=i*102;pixelRect(x,250+(i%2)*25,54,180,p.near);pixelRect(x+12,230+(i%2)*25,30,20,p.near);}
  const gaps={sunset:[385,515],frost:[250,365],foundry:[520,665],jungle:[400,535],volcano:[300,475],neon:[420,545],skytemple:[350,520],candy:[220,350]};
  const gap=gaps[map]||[385,515];
  pixelRect(0,430,gap[0],70,p.ground);
  pixelRect(gap[1],430,900-gap[1],70,p.ground);
  pixelRect(gap[0],430,gap[1]-gap[0],70,map==="volcano"?"#f05a36":"#111a2c");
  pixelRect(0,430,gap[0],7,p.trim);pixelRect(gap[1],430,900-gap[1],7,p.trim);
  pixelRect(0,146,900,8,"#1c263b");pixelRect(0,154,900,3,p.trim);
  for(let x=12;x<900;x+=42)if(x<gap[0]-20||x>gap[1]+5)pixelRect(x,451,18,3,"#ffffff20");
  if(map==="foundry"||map==="volcano"){for(let x=70;x<900;x+=210){pixelRect(x,160,12,270,"#25283b");pixelRect(x-15,160,42,9,p.trim);}}
  if(map==="frost"||map==="skytemple"){for(let x=35;x<900;x+=170)pixelRect(x,422,42,8,p.trim);}
  if(map==="jungle"){for(let x=55;x<900;x+=150){pixelRect(x,190,18,240,"#294a3c");pixelRect(x-12,190,42,10,"#b6c66b");}}
  if(map==="neon"){for(let x=50;x<900;x+=160){pixelRect(x,170,70,260,"#20234b");pixelRect(x+8,190,54,8,p.trim);pixelRect(x+8,220,54,5,"#75e9f1");}}
  if(map==="candy"){for(let x=40;x<900;x+=150){pixelRect(x,200,24,230,"#fff0a8");pixelRect(x-8,190,40,18,"#e57db4");}}
}
function vehicleShape(type) {
  const shapes = {
    buggy:{w:58,h:29,c:"#ff9b45"},monster:{w:78,h:42,c:"#8cbb68"},racer:{w:62,h:24,c:"#f1d05e"},
    tractor:{w:70,h:38,c:"#70b96c"},tank:{w:76,h:36,c:"#829b8a"},rally:{w:66,h:28,c:"#e77b59"},
    kart:{w:52,h:23,c:"#d97ac2"},bus:{w:82,h:44,c:"#6bb9d7"},pickup:{w:72,h:34,c:"#c58b59"},
    drill:{w:74,h:35,c:"#a7a0b9"},rocket:{w:68,h:25,c:"#ef786f"},copter:{w:66,h:30,c:"#73d0c5"}
  };
  return shapes[type]||shapes.buggy;
}
function drawVehicle(p) {
  const s=vehicleShape(p.vehicle), w=s.w, h=s.h;
  const trim=p.slot===1?"#ff9b45":"#63e6df";
  ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.angle||0);
  pixelRect(-w/2+3,-h/2+4,w-6,h-7,"#172033");
  pixelRect(-w/2,-h/2,w,h-7,s.c);
  pixelRect(-w/2+10,-h/2-5,w-23,7,"#26364e");
  pixelRect(-w/2+16,-h/2-4,10,5,"#a8e8ed");
  pixelRect(w/2-11,-h/2-4,7,5,"#a8e8ed");
  if(p.vehicle==="monster"||p.vehicle==="tank"||p.vehicle==="tractor"||p.vehicle==="bus"){
    pixelRect(-w/2+4,h/2-12,18,15,"#111827");pixelRect(w/2-22,h/2-12,18,15,"#111827");
    pixelRect(-w/2+8,h/2-8,8,8,"#aebbd0");pixelRect(w/2-18,h/2-8,8,8,"#aebbd0");
  } else {
    pixelRect(-w/2+3,h/2-8,14,12,"#111827");pixelRect(w/2-17,h/2-8,14,12,"#111827");
    pixelRect(-w/2+7,h/2-5,6,6,"#aebbd0");pixelRect(w/2-13,h/2-5,6,6,"#aebbd0");
  }
  if(p.vehicle==="rocket"){pixelRect(-w/2-10,-3,10,7,"#ffbd5b");pixelRect(-w/2-17,-1,7,3,"#fff0a8");}
  if(p.vehicle==="copter"){pixelRect(-5,-h/2-9,10,3,"#26364e");pixelRect(-24,-h/2-13,48,3,"#26364e");}
  if(p.vehicle==="drill"){pixelRect(w/2-1,-3,15,7,"#d4d6df");pixelRect(w/2+12,-1,8,3,"#70798d");}
  pixelRect(p.slot===1?-w/2:w/2-5,-h/2-10,5,5,trim);
  ctx.restore();
  // Driver's head is deliberately exposed above the roof: this is the vulnerable hitbox.
  if(headPop && headPop.slot===p.slot) return;
  const facing=p.slot===1?1:-1;
  const hx=p.x+facing*w*.42, hy=p.y-h/2-12;
  ctx.fillStyle="#342b3b";ctx.fillRect(Math.round(hx-9),Math.round(hy-9),18,18);
  ctx.fillStyle=p.slot===1?"#ffd4a3":"#f4c6a0";ctx.fillRect(Math.round(hx-7),Math.round(hy-7),14,14);
  ctx.fillStyle="#342b3b";ctx.fillRect(Math.round(hx+(facing>0?1:-5)),Math.round(hy-3),4,3);
  ctx.fillStyle=trim;ctx.fillRect(Math.round(hx-8),Math.round(hy-10),16,4);
  ctx.fillStyle="#fff";ctx.font="bold 13px Rajdhani";ctx.textAlign="center";ctx.fillText("P"+p.slot,p.x,p.y-h/2-25);
}
function drawDetachedHead(x,y) {
  ctx.fillStyle="#342b3b";ctx.fillRect(Math.round(x-9),Math.round(y-9),18,18);
  ctx.fillStyle=headPop && headPop.slot===2?"#f4c6a0":"#ffd4a3";
  ctx.fillRect(Math.round(x-7),Math.round(y-7),14,14);
  ctx.fillStyle="#342b3b";ctx.fillRect(Math.round(x-4),Math.round(y-3),3,3);ctx.fillRect(Math.round(x+2),Math.round(y-3),3,3);
}
function drawGame(state) {
  drawBackground(state.map);
  state.players.forEach(drawVehicle);
  ctx.fillStyle="#ffffffaa";ctx.font="bold 12px Rajdhani";ctx.textAlign="left";ctx.fillText("FIRST TO 5 • HEAD HIT = OUT",14,24);
  if(headPop) drawDetachedHead(headPop.x,headPop.y);
}
function animateHeadPop() {
  if(animationFrame) cancelAnimationFrame(animationFrame);
  const step = now => {
    if(!headPop || !gameState) return;
    const elapsed=(now-headPop.started)/1000;
    headPop.x += headPop.vx;
    headPop.y += headPop.vy;
    headPop.vy += .28;
    if(elapsed<1.7) {
      drawGame(gameState);
      animationFrame=requestAnimationFrame(step);
    } else headPop=null;
  };
  animationFrame=requestAnimationFrame(step);
}
