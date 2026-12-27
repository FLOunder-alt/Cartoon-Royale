const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');

const app=express(), server=http.createServer(app);
const io=new Server(server,{cors:{origin:true},maxHttpBufferSize:1e6});
app.use(express.static(path.join(__dirname,'..')));
app.get('/health',(_,res)=>res.json({ok:true,game:'Cartoon Royale'}));

const rooms=new Map();
const MAX=16;
const randCode=()=>{const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';let s='';for(let i=0;i<5;i++)s+=chars[Math.floor(Math.random()*chars.length)];return s;};
const safeName=n=>String(n||'Player').replace(/[^\w -]/g,'').trim().slice(0,16)||'Player';
function publicRoom(r){return {code:r.code,hostId:r.hostId,started:r.started,players:[...r.players.values()].map(p=>({id:p.id,name:p.name,ready:p.ready,alive:p.alive}))};}
function emitRoom(r){io.to(r.code).emit('room:update',publicRoom(r));}
function leaveRoom(socket){
 const code=socket.data.room;if(!code)return;
 const r=rooms.get(code);socket.leave(code);socket.data.room=null;
 if(!r)return;r.players.delete(socket.id);
 if(r.players.size===0){rooms.delete(code);return;}
 if(r.hostId===socket.id)r.hostId=r.players.keys().next().value;
 emitRoom(r);
}
io.on('connection',socket=>{
 socket.on('room:create',({name},cb={})=>{
  leaveRoom(socket);let code;do{code=randCode()}while(rooms.has(code));
  const r={code,hostId:socket.id,started:false,players:new Map(),zone:{radius:95,phase:0,start:Date.now()}};
  r.players.set(socket.id,{id:socket.id,name:safeName(name),ready:true,alive:true,x:0,y:0,z:0,yaw:0,health:100,shield:0,elims:0});
  rooms.set(code,r);socket.join(code);socket.data.room=code;cb({ok:true,room:publicRoom(r)});
 });
 socket.on('room:join',({code,name},cb={})=>{
  code=String(code||'').toUpperCase().trim();const r=rooms.get(code);
  if(!r)return cb({ok:false,error:'Room not found. Check the code.'});
  if(r.started)return cb({ok:false,error:'That match has already started.'});
  if(r.players.size>=MAX)return cb({ok:false,error:'Room is full (16 players maximum).'});
  leaveRoom(socket);
  r.players.set(socket.id,{id:socket.id,name:safeName(name),ready:false,alive:true,x:Math.random()*20-10,y:0,z:Math.random()*20-10,yaw:0,health:100,shield:0,elims:0});
  socket.join(code);socket.data.room=code;cb({ok:true,room:publicRoom(r)});emitRoom(r);
 });
 socket.on('room:ready',ready=>{const r=rooms.get(socket.data.room);if(!r)return;const p=r.players.get(socket.id);if(p)p.ready=!!ready;emitRoom(r);});
 socket.on('room:start',()=>{
  const r=rooms.get(socket.data.room);if(!r||r.hostId!==socket.id||r.started)return;
  if(r.players.size<1)return;r.started=true;r.startTime=Date.now();
  let i=0;for(const p of r.players.values()){const a=i++*Math.PI*2/r.players.size;p.x=Math.cos(a)*18;p.z=Math.sin(a)*18;p.y=0;p.health=100;p.alive=true;}
  io.to(r.code).emit('match:start',{room:publicRoom(r),zone:r.zone});
 });
 socket.on('player:state',state=>{
  const r=rooms.get(socket.data.room);if(!r||!r.started)return;const p=r.players.get(socket.id);if(!p||!p.alive)return;
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,Number(v)||0));
  p.x=clamp(state.x,-115,115);p.y=clamp(state.y,-3,30);p.z=clamp(state.z,-115,115);p.yaw=clamp(state.yaw,-10000,10000);
  socket.to(r.code).emit('player:state',{id:socket.id,x:p.x,y:p.y,z:p.z,yaw:p.yaw});
 });
 socket.on('player:shoot',shot=>{
  const r=rooms.get(socket.data.room);if(!r||!r.started)return;const shooter=r.players.get(socket.id);if(!shooter||!shooter.alive)return;
  const now=Date.now();if(shooter.lastShot&&now-shooter.lastShot<120)return;shooter.lastShot=now;
  const ox=Number(shot.ox),oy=Number(shot.oy),oz=Number(shot.oz),dx=Number(shot.dx),dy=Number(shot.dy),dz=Number(shot.dz);
  if(![ox,oy,oz,dx,dy,dz].every(Number.isFinite))return;
  let target=null,best=4.2;
  for(const p of r.players.values()){
   if(p.id===socket.id||!p.alive)continue;
   const vx=p.x-ox,vy=(p.y+1.0)-oy,vz=p.z-oz;
   const along=vx*dx+vy*dy+vz*dz;if(along<0||along>100)continue;
   const dist=Math.sqrt((vx-dx*along)**2+(vy-dy*along)**2+(vz-dz*along)**2);
   if(dist<best){best=dist;target=p;}
  }
  if(target){target.health-=25;if(target.health<=0){target.health=0;target.alive=false;shooter.elims++;io.to(r.code).emit('player:eliminated',{id:target.id,by:socket.id});}
   io.to(r.code).emit('match:stats',{players:[...r.players.values()].map(p=>({id:p.id,alive:p.alive,health:p.health,elims:p.elims})),alive:[...r.players.values()].filter(p=>p.alive).length});
  }
 });
 socket.on('player:respawn',()=>{const r=rooms.get(socket.data.room);if(!r||!r.started)return;const p=r.players.get(socket.id);if(!p||p.alive)return;p.alive=true;p.health=100;p.x=Math.random()*30-15;p.z=Math.random()*30-15;socket.emit('player:respawned',{x:p.x,z:p.z});});
 socket.on('match:zone',zone=>{const r=rooms.get(socket.data.room);if(!r||r.hostId!==socket.id)return;r.zone={radius:Math.max(5,Number(zone.radius)||5),phase:zone.phase||0,start:Date.now()};socket.to(r.code).emit('match:zone',r.zone);});
 socket.on('room:leave',()=>leaveRoom(socket));
 socket.on('disconnect',()=>leaveRoom(socket));
});
const port=process.env.PORT||3000;server.listen(port,()=>console.log(`Cartoon Royale running on http://localhost:${port}`));
