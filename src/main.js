import * as THREE from "three";
import * as CANNON from "cannon-es";
import { io } from "socket.io-client";
import "./style.css";

const app=document.querySelector("#app");
app.innerHTML=`
<div class="topbar"><div class="brand"><span class="brand-mark">F</span><div>BRAWL BUDS<small>GRAB · WOBBLE · THROW</small></div></div><div class="top-actions"><span id="roomLabel" class="room-label">OFFLINE</span><button id="soundBtn" class="icon-btn" title="Toggle sound">♫</button><button id="leaveBtn" class="quiet-btn hidden">LEAVE</button></div></div>
<section id="menu" class="menu-screen"><div class="menu-copy"><div class="eyebrow"><i></i> PHYSICS BRAWLER · UP TO 8 PLAYERS</div><h1>GRAB.<br><em>THROW.</em></h1><p>A chaotic little physics brawler. Grab your friends, swing them around, and try not to get tossed out.</p><div class="join-panel"><label>YOUR NAME<input id="nameInput" maxlength="16" value="Player" autocomplete="nickname"></label><button id="createBtn" class="primary-btn">CREATE ROOM <b>→</b></button><div class="join-divider"><span>OR JOIN A ROOM</span></div><div class="join-row"><input id="codeInput" maxlength="6" placeholder="ROOM CODE" /><button id="joinBtn" class="secondary-btn">JOIN</button></div><p id="menuError" class="error"></p></div></div><div class="menu-art"><div class="orbit orbit-a"></div><div class="orbit orbit-b"></div><div class="art-platform p1"></div><div class="art-platform p2"></div><div class="art-platform p3"></div><div class="art-player">●</div><div class="art-caption">ARENA 01 <span>·</span> THE BRAWL PIT</div></div></section>
<div id="gameUI" class="game-ui hidden"><div class="status-card"><span class="live-dot"></span><span id="roundStatus">WAITING FOR PLAYERS</span><strong id="aliveCount">1 ALIVE</strong></div><div class="center-message" id="centerMessage">GET READY</div><div class="help-card"><b>CONTROLS</b><span><kbd>W A S D</kbd> MOVE <kbd>SPACE</kbd> JUMP</span><span><kbd>LMB</kbd> HOLD GRAB <kbd>RMB</kbd> SHOVE</span><span><kbd>F</kbd> PUNCH <kbd>E</kbd> STRUGGLE</span></div><div class="bottom-hint">GRAB · PUNCH · SHOVE <span>•</span> LAST PLAYER STANDING WINS</div><div id="playerList" class="player-list"></div></div>
<div id="toast" class="toast"></div><div id="loading" class="loading hidden">BUILDING THE ARENA…</div>`;
const $=s=>document.querySelector(s);
let scene,camera,renderer,world,clock,playerBody,playerVisual,groundBodies=[],remotePlayers=new Map(),socket=null,myId=null,roomCode=null,joined=false;
let keys={},yaw=0,mouseDown=false,grabbed=null,grabbedBy=null,grabBreak=0,punchCooldown=0,shoveCooldown=0,jumpReady=true,gameStarted=false,roundOver=false,alive=true,elapsed=0,toastTimer;
const COLORS=[0x68c6b4,0xf3a65a,0xe87979,0x8f9be8,0xe7cb62,0xb38ad9,0x6ca6db,0xd18eae];
const mat=(color,roughness=.85)=>new THREE.MeshStandardMaterial({color,roughness,metalness:0});
function toast(t){const el=$("#toast");el.textContent=t;el.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove("show"),2600)}
function init3D(){
 scene=new THREE.Scene();scene.background=new THREE.Color(0x9bc6d2);scene.fog=new THREE.Fog(0x9bc6d2,26,58);
 camera=new THREE.PerspectiveCamera(58,innerWidth/innerHeight,.1,100);camera.position.set(0,11,15);
 renderer=new THREE.WebGLRenderer({antialias:false,powerPreference:"low-power"});renderer.setPixelRatio(Math.min(devicePixelRatio,1.35));renderer.setSize(innerWidth,innerHeight);renderer.shadowMap.enabled=false;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;renderer.domElement.id="gameCanvas";app.appendChild(renderer.domElement);
 const hemi=new THREE.HemisphereLight(0xffffff,0x66818b,2.0);scene.add(hemi);const sun=new THREE.DirectionalLight(0xffffff,2.2);sun.position.set(-8,15,7);scene.add(sun);
 const worldMat=new CANNON.Material("world");world=new CANNON.World({gravity:new CANNON.Vec3(0,-19,0)});world.broadphase=new CANNON.SAPBroadphase(world);world.allowSleep=true;world.defaultContactMaterial.friction=.35;world.defaultContactMaterial.restitution=.08;clock=new THREE.Clock();
 const floor=new THREE.Mesh(new THREE.PlaneGeometry(200,200),mat(0x83b5bd));floor.rotation.x=-Math.PI/2;floor.position.y=-5.5;scene.add(floor);
 // A single clean brawler arena: broad safe floor, raised rim and a few chunky obstacles.
 const arenaFloor=new THREE.Mesh(new THREE.CylinderGeometry(12.2,12.2,.65,32),mat(0x77b8a8));
 arenaFloor.position.y=-.35;scene.add(arenaFloor);
 const arenaTop=new THREE.Mesh(new THREE.CylinderGeometry(11.9,11.9,.12,32),mat(0x9bd0bd));
 arenaTop.position.y=.035;scene.add(arenaTop);
 const rim=new THREE.Mesh(new THREE.TorusGeometry(11.95,.34,6,40),mat(0xe7c78d));
 rim.rotation.x=Math.PI/2;rim.position.y=.15;scene.add(rim);
 // Low-cost padded bumpers make the arena feel playful without clutter.
 for(let i=0;i<8;i++){
   const a=i*Math.PI/4,x=Math.cos(a)*7.6,z=Math.sin(a)*7.6;
   const bumper=new THREE.Mesh(new THREE.CylinderGeometry(.62,.72,.8,10),mat(i%2?0xe8b36f:0x6d9fbd));
   bumper.position.set(x,.48,z);scene.add(bumper);
 }
 // Distant simple scenery keeps the arena readable on integrated graphics.
 for(let i=0;i<14;i++){const hill=new THREE.Mesh(new THREE.SphereGeometry(1,8,6),mat(i%2?0xb9d5d7:0xa8cbd0));hill.scale.set(2.5,.65,1.7);hill.position.set((Math.random()-.5)*65,6+Math.random()*7,(Math.random()-.5)*65);scene.add(hill);}
 const bodyShape=new CANNON.Sphere(.48);playerBody=new CANNON.Body({mass:5,shape:bodyShape,position:new CANNON.Vec3(0,2,0),linearDamping:.18,angularDamping:.85});playerBody.fixedRotation=true;playerBody.updateMassProperties();world.addBody(playerBody);
 playerVisual=makeCharacter(0);scene.add(playerVisual);
 window.addEventListener("resize",resize);
 renderer.domElement.addEventListener("contextmenu",e=>e.preventDefault());
 renderer.domElement.addEventListener("mousedown",e=>{if(!joined)return;if(e.button===0){mouseDown=true;tryGrab()}if(e.button===2)shove()});
 window.addEventListener("mouseup",e=>{if(e.button===0){mouseDown=false;releaseGrab()}});
 renderer.domElement.addEventListener("click",()=>{if(joined&&document.pointerLockElement!==renderer.domElement)renderer.domElement.requestPointerLock?.()});
 document.addEventListener("mousemove",e=>{if(document.pointerLockElement===renderer.domElement)yaw-=e.movementX*.0025});
}
function makeCharacter(index){
 const group=new THREE.Group(),color=COLORS[index%COLORS.length];
 const skin=mat(color),bellyMat=mat(0xf5ead8),dark=mat(0x34454a),eyeMat=new THREE.MeshStandardMaterial({color:0x202b31,roughness:.45});
 const torso=new THREE.Mesh(new THREE.SphereGeometry(.48,12,10),skin);torso.scale.set(.88,1.12,.72);torso.position.y=.72;group.add(torso);
 const belly=new THREE.Mesh(new THREE.SphereGeometry(.29,10,8),bellyMat);belly.scale.set(1,.92,.36);belly.position.set(0,.68,.34);group.add(belly);
 const head=new THREE.Mesh(new THREE.SphereGeometry(.39,12,10),skin);head.position.set(0,1.48,.04);group.add(head);
 // Small ears and a friendly, readable face.
 for(const x of [-.25,.25]){const ear=new THREE.Mesh(new THREE.SphereGeometry(.14,8,6),skin);ear.scale.set(.72,1.15,.65);ear.position.set(x,1.78,.02);group.add(ear);}
 for(const x of [-.13,.13]){const eye=new THREE.Mesh(new THREE.SphereGeometry(.045,7,6),eyeMat);eye.position.set(x,1.53,.385);group.add(eye);}
 const muzzle=new THREE.Mesh(new THREE.SphereGeometry(.105,8,6),bellyMat);muzzle.scale.set(1,.65,.65);muzzle.position.set(0,1.38,.39);group.add(muzzle);
 const arms=[],feet=[];
 for(const x of [-.48,.48]){
   const arm=new THREE.Mesh(new THREE.CapsuleGeometry(.14,.36,3,7),skin);arm.position.set(x,.78,.02);arm.rotation.z=x<0?-.32:.32;group.add(arm);arms.push(arm);
   const foot=new THREE.Mesh(new THREE.SphereGeometry(.19,8,6),dark);foot.scale.set(1,.62,1.35);foot.position.set(x*.48,.16,.12);group.add(foot);feet.push(foot);
 }
 group.userData={torso,head,arms,feet,phase:Math.random()*Math.PI*2};
 return group;
}
function resize(){if(!renderer)return;camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(Math.min(devicePixelRatio,1.35))}
function join(code){const name=$("#nameInput").value.trim()||"Player";$("#menuError").textContent="";socket=io({transports:["websocket","polling"]});socket.on("connect",()=>socket.emit("join",{name,code}));socket.on("joinError",m=>{$("#menuError").textContent=m});socket.on("joined",data=>{joined=true;myId=data.id;roomCode=data.code;$("#menu").classList.add("hidden");$("#gameUI").classList.remove("hidden");$("#leaveBtn").classList.remove("hidden");$("#roomLabel").textContent="ROOM "+roomCode;data.players.filter(p=>p.id!==myId).forEach(addRemote);toast("Room "+roomCode+" — invite your friends!");startRound()});socket.on("playerJoined",addRemote);socket.on("playerLeft",id=>{const p=remotePlayers.get(id);if(p){scene.remove(p.mesh);remotePlayers.delete(id);updatePlayerList()}});socket.on("playerState",updateRemote);socket.on("gameEvent",handleEvent);socket.on("disconnect",()=>{if(joined)toast("Connection lost. Reconnecting…")});}
function addRemote(p){if(remotePlayers.has(p.id))return;const mesh=makeCharacter(p.color??remotePlayers.size+1);scene.add(mesh);remotePlayers.set(p.id,{...p,mesh, target:new THREE.Vector3(p.x,p.y,p.z),velocity:new THREE.Vector3()});updatePlayerList()}
function updateRemote(p){const r=remotePlayers.get(p.id);if(!r)return;r.target.set(p.x,p.y,p.z);r.rot=p.rot;r.action=p.action}
function updatePlayerList(){const names=[...remotePlayers.values()].map(p=>p.name);$("#playerList").textContent=names.length?("PLAYERS  "+names.join("  ·  ")):"WAITING FOR FRIENDS"}
function handleEvent(d){if(d.target===myId&&d.type==="drag"){grabbedBy=d.from;return}if(d.target===myId&&d.type==="struggle"){grabBreak+=.28;if(grabBreak>=1.2){grabbed=null;grabBreak=0;socket?.emit("event",{type:"freed",target:d.from});toast("GRIP BROKEN!")};return}if(d.target===myId&&d.type==="freed"){grabbed=null;grabBreak=0;return}if(d.target===myId&&d.impulse){grabbedBy=null;playerBody.velocity.x+=d.impulse.x;playerBody.velocity.y+=d.impulse.y;playerBody.velocity.z+=d.impulse.z;toast(d.text||"WHAM!")}else if(d.target&&remotePlayers.has(d.target)){const p=remotePlayers.get(d.target);if(d.type==="drag"&&d.anchor){p.target.set(d.anchor.x,d.anchor.y,d.anchor.z)}if(d.impulse){p.velocity.set(d.impulse.x,d.impulse.y,d.impulse.z);toast(d.text||"WHAM!")}}if(d.type==="round")$("#centerMessage").textContent=d.text}
function startRound(){gameStarted=true;roundOver=false;alive=true;elapsed=0;for(const b of groundBodies){if(!world.bodies.includes(b))world.addBody(b);b.mass=0;b.type=CANNON.Body.STATIC;b.position.set(b.userData.mesh.position.x,0,b.userData.mesh.position.z);b.quaternion.set(0,0,0,1);b.velocity.setZero();b.updateMassProperties();b.userData.falling=false;b.userData.mesh.visible=true;b.userData.mesh.position.set(b.position.x,0,b.position.z);b.userData.mesh.quaternion.set(0,0,0,1);}playerBody.position.set((Math.random()-.5)*2,2,(Math.random()-.5)*2);playerBody.velocity.setZero();$("#centerMessage").textContent="GET READY";setTimeout(()=>{if(joined)$("#centerMessage").textContent="GO!";},1300);setTimeout(()=>$("#centerMessage").textContent="",2800)}
function tryGrab(){if(grabbed||!joined)return;let best=null,dist=2.25;for(const [id,p] of remotePlayers){const d=playerBody.position.distanceTo(new CANNON.Vec3(p.mesh.position.x,p.mesh.position.y,p.mesh.position.z));if(d<dist){dist=d;best=id}}if(best){grabbed=best;grabBreak=0;toast("GRIP! Move to swing, release to throw.");}}
function releaseGrab(){if(!grabbed)return;const targetId=grabbed;const p=remotePlayers.get(grabbed);if(p&&socket){const dir=new THREE.Vector3(Math.sin(yaw),.3,Math.cos(yaw)).normalize();socket.emit("event",{type:"throw",target:targetId,impulse:{x:dir.x*10+playerBody.velocity.x*.8,y:5+Math.max(0,playerBody.velocity.y),z:dir.z*10+playerBody.velocity.z*.8},text:"PLAYER THROWN!"});p.target.add(new THREE.Vector3(dir.x*2,1,dir.z*2));}grabbed=null;}
function shove(){if(shoveCooldown>0)return;shoveCooldown=.8;const target=nearestRemote(2.8);if(target&&socket){const dir=new THREE.Vector3(Math.sin(yaw),.22,Math.cos(yaw)).normalize();socket.emit("event",{type:"shove",target,impulse:{x:dir.x*7,y:2.5,z:dir.z*7},text:"SHOVED!"});toast("SHOVE!")}}
function nearestRemote(range){let best=null,dist=range;for(const [id,p] of remotePlayers){const d=playerBody.position.distanceTo(new CANNON.Vec3(p.mesh.position.x,p.mesh.position.y,p.mesh.position.z));if(d<dist){dist=d;best=id}}return best}
function punch(){if(punchCooldown>0)return;punchCooldown=.55;const id=nearestRemote(2.2);if(id&&socket){const dir=new THREE.Vector3(Math.sin(yaw),.25,Math.cos(yaw)).normalize();socket.emit("event",{type:"punch",target:id,impulse:{x:dir.x*5,y:2,z:dir.z*5},text:"PUNCHED!"});toast("POW!")}}
function handleKeys(){const forward=new THREE.Vector3(-Math.sin(yaw),0,-Math.cos(yaw)),right=new THREE.Vector3(Math.cos(yaw),0,-Math.sin(yaw));const move=new THREE.Vector3();if(keys.KeyW)move.add(forward);if(keys.KeyS)move.sub(forward);if(keys.KeyD)move.add(right);if(keys.KeyA)move.sub(right);if(move.lengthSq())move.normalize().multiplyScalar(32);playerBody.applyForce(new CANNON.Vec3(move.x,0,move.z),playerBody.position);
 if(keys.Space&&jumpReady&&Math.abs(playerBody.velocity.y)<.8){playerBody.velocity.y=8.5;jumpReady=false;setTimeout(()=>jumpReady=true,220)}
 if(keys.KeyF){keys.KeyF=false;punch()}
 if(keys.KeyE&&grabbedBy){keys.KeyE=false;socket?.emit("event",{type:"struggle",target:grabbedBy});}
}
function updateGrab(dt){if(!grabbed)return;const p=remotePlayers.get(grabbed);if(!p){grabbed=null;return;}grabBreak=Math.max(0,grabBreak-dt*.1);const dir=new CANNON.Vec3(Math.sin(yaw),.15,Math.cos(yaw));const anchor=new CANNON.Vec3(playerBody.position.x+dir.x*1.15,playerBody.position.y+.25,playerBody.position.z+dir.z*1.15);const current=new CANNON.Vec3(p.mesh.position.x,p.mesh.position.y,p.mesh.position.z);const delta=anchor.vsub(current);socket?.emit("state",{action:"grab",grabTarget:grabbed});socket?.emit("event",{type:"drag",target:grabbed,anchor:{x:anchor.x,y:anchor.y,z:anchor.z}});if(delta.length()>3.8){grabbed=null;toast("Grip broken!");}}
function updateTiles(dt){elapsed+=dt;for(const b of groundBodies){const d=Math.hypot(playerBody.position.x-b.position.x,playerBody.position.z-b.position.z);if(d<1.2&&!b.userData.falling&&Math.random()<dt*.13){b.userData.falling=true;b.userData.delay=1.2;b.mass=18;b.type=CANNON.Body.DYNAMIC;b.updateMassProperties();b.velocity.set(0,-.2,0);}}
 for(const b of groundBodies){if(b.userData.falling){b.userData.delay-=dt;b.userData.mesh.position.copy(b.position);b.userData.mesh.quaternion.copy(b.quaternion);if(b.position.y< -12){world.removeBody(b);b.userData.falling=false;b.userData.mesh.visible=false;}}}
}
function animate(){requestAnimationFrame(animate);const dt=Math.min(clock.getDelta(),.033);if(joined&&!roundOver){handleKeys();updateGrab(dt);world.step(1/60,dt,3);if(playerBody.position.y< -4&&alive){alive=false;roundOver=true;$("#centerMessage").textContent="YOU FELL!";$("#roundStatus").textContent="ELIMINATED";setTimeout(()=>{if(joined)startRound()},3500)}if(punchCooldown>0)punchCooldown-=dt;if(shoveCooldown>0)shoveCooldown-=dt;
 playerVisual.position.set(playerBody.position.x,playerBody.position.y-.45,playerBody.position.z);playerVisual.rotation.y=yaw;\n const speed=Math.min(1,Math.hypot(playerBody.velocity.x,playerBody.velocity.z)/6),phase=performance.now()*.012;playerVisual.userData.torso.scale.y=1.12+Math.sin(phase)*speed*.055;playerVisual.userData.head.rotation.z=Math.sin(phase*.5)*speed*.08;playerVisual.userData.arms.forEach((a,i)=>{a.rotation.x=Math.sin(phase+(i*Math.PI))*speed*.65;a.rotation.z=(i===0?-.32:.32)+Math.sin(phase*.5+i)*speed*.12});playerVisual.userData.feet.forEach((f,i)=>{f.position.y=.16+Math.max(0,Math.sin(phase+i*Math.PI))*.11*speed});
 const dir=new THREE.Vector3(Math.sin(yaw),0,Math.cos(yaw));const desired=new THREE.Vector3(playerBody.position.x+dir.x*8,playerBody.position.y+7,playerBody.position.z+dir.z*8);camera.position.lerp(desired,1-Math.pow(.001,dt));camera.lookAt(playerBody.position.x,playerBody.position.y,playerBody.position.z);
 if(socket&&Math.random()<.22)socket.emit("state",{x:playerBody.position.x,y:playerBody.position.y,z:playerBody.position.z,rot:yaw,action:grabbed?"grab":"idle"});
 $("#aliveCount").textContent=(remotePlayers.size+1-(alive?0:1))+" ALIVE";
 }
 for(const p of remotePlayers.values()){if(p.velocity?.lengthSq()>0.01){p.target.addScaledVector(p.velocity,dt);p.velocity.y-=19*dt;p.velocity.multiplyScalar(Math.max(0,1-dt*.7));}p.mesh.position.lerp(p.target,Math.min(1,dt*12));p.mesh.rotation.y=p.rot||0;}
 renderer.render(scene,camera);
}
document.addEventListener("keydown",e=>{keys[e.code]=true;if(["Space","ArrowUp","ArrowDown"].includes(e.code))e.preventDefault()});document.addEventListener("keyup",e=>keys[e.code]=false);
$("#createBtn").onclick=()=>join("");$("#joinBtn").onclick=()=>{const c=$("#codeInput").value.trim();if(c.length<3){$("#menuError").textContent="Enter a valid room code.";return}join(c)};
$("#codeInput").addEventListener("input",e=>e.target.value=e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,""));
$("#leaveBtn").onclick=()=>{joined=false;socket?.disconnect();socket=null;location.reload()};
$("#soundBtn").onclick=()=>toast("Sound effects are coming soon.");
init3D();animate();
