import express from "express";
import { createServer } from "node:http";
import { Server } from "socket.io";
const app=express(); const http=createServer(app); const io=new Server(http,{cors:{origin:"*"}});
const rooms=new Map();
const makeCode=()=>Math.random().toString(36).slice(2,6).toUpperCase();
io.on("connection",socket=>{
  socket.on("join",({name,code}={})=>{
    code=(code||"").toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,6);
    if(!code) code=makeCode();
    let room=rooms.get(code); if(!room){room=new Map();rooms.set(code,room);}
    if(room.size>=8){socket.emit("joinError","Room is full (8 players maximum).");return;}
    const player={id:socket.id,name:String(name||"Player").slice(0,16),x:(Math.random()-.5)*3,z:(Math.random()-.5)*3,y:1,rot:0,color:room.size};
    room.set(socket.id,player); socket.join(code); socket.data.room=code;
    socket.emit("joined",{code,id:socket.id,players:[...room.values()]});
    socket.to(code).emit("playerJoined",player);
  });
  socket.on("state",state=>{
    const room=rooms.get(socket.data.room); if(!room||!room.has(socket.id))return;
    const p=room.get(socket.id);
    for(const k of ["x","y","z","rot","action","vx","vy","vz"]) if(Number.isFinite(state?.[k]))p[k]=state[k];
    if(typeof state?.action==="string")p.action=state.action;
    socket.to(socket.data.room).emit("playerState",{id:socket.id,...p});
  });
  socket.on("event",data=>{if(socket.data.room)socket.to(socket.data.room).emit("gameEvent",{...data,from:socket.id});});
  socket.on("disconnect",()=>{const code=socket.data.room,room=rooms.get(code);if(!room)return;room.delete(socket.id);socket.to(code).emit("playerLeft",socket.id);if(!room.size)rooms.delete(code);});
});
const PORT=process.env.PORT||3001; http.listen(PORT,"0.0.0.0",()=>console.log("Game server listening on "+PORT));