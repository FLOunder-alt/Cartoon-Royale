import { Game } from './world.js';
const socket=io();
const $=id=>document.getElementById(id);
const menu=$('menu'),lobby=$('lobby'),game=$('game');
let playerName='Player',room=null,isHost=false,ready=false,gameInstance=null;
function show(el){[menu,lobby,game].forEach(x=>x.classList.add('hidden'));el.classList.remove('hidden');}
function status(s){$('menuStatus').textContent=s;}
function lobbyStatus(s){$('lobbyStatus').textContent=s;}
socket.on('connect',()=>status('Connected. Enter a name to play.'));
socket.on('disconnect',()=>{status('Disconnected from server. Refresh to reconnect.');lobbyStatus('Connection lost.');});
$('continueBtn').onclick=()=>{playerName=$('playerName').value.trim()||'Player';$('name-step').classList.add('hidden');$('room-step').classList.remove('hidden');status('Choose create or join.');};
document.querySelectorAll('.tab').forEach(b=>b.onclick=()=>{document.querySelectorAll('.tab').forEach(x=>x.classList.remove('active'));b.classList.add('active');$('create-pane').classList.toggle('hidden',b.dataset.tab!=='create');$('join-pane').classList.toggle('hidden',b.dataset.tab!=='join');});
function enterRoom(data){room=data.room;isHost=room.hostId===socket.id;ready=false;$('lobbyCode').textContent=room.code;renderRoom(room);show(lobby);}
$('createBtn').onclick=()=>{status('Creating room…');socket.emit('room:create',{name:playerName},res=>{if(!res?.ok)return status(res?.error||'Could not create room');enterRoom(res);});};
$('joinBtn').onclick=()=>{status('Joining room…');socket.emit('room:join',{name:playerName,code:$('roomCode').value},res=>{if(!res?.ok)return status(res?.error||'Could not join');enterRoom(res);});};
function renderRoom(r){$('lobbyCode').textContent=r.code;$('roster').innerHTML='';for(let i=0;i<16;i++){const p=r.players[i];const div=document.createElement('div');div.className='roster-slot';div.innerHTML=p?`<span>${escapeHtml(p.name)}${p.id===r.hostId?' 👑':''}</span><em>${p.ready?'READY':'WAITING'}</em>`:`<span>Open slot</span><em>—</em>`;$('roster').appendChild(div);}isHost=r.hostId===socket.id;$('startBtn').classList.toggle('hidden',!isHost);$('readyBtn').classList.toggle('hidden',isHost);$('readyBtn').textContent=ready?'NOT READY':'READY UP';}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
socket.on('room:update',r=>{room=r;renderRoom(r);});
$('readyBtn').onclick=()=>{ready=!ready;socket.emit('room:ready',ready);};
$('copyCodeBtn').onclick=async()=>{try{await navigator.clipboard.writeText(room.code);lobbyStatus('Room code copied!');}catch{lobbyStatus('Your room code is '+room.code);}};
$('leaveBtn').onclick=()=>{socket.emit('room:leave');room=null;show(menu);$('name-step').classList.add('hidden');$('room-step').classList.remove('hidden');status('You left the room.');};
$('startBtn').onclick=()=>socket.emit('room:start');
socket.on('match:start',data=>{show(game);if(gameInstance)gameInstance.dispose();gameInstance=new Game($('gameCanvas'),socket,data.room);gameInstance.start();});
socket.on('match:stats',s=>{if(gameInstance)gameInstance.updateStats(s);});
socket.on('match:zone',z=>{if(gameInstance)gameInstance.setZone(z);});
socket.on('player:eliminated',e=>{if(gameInstance)gameInstance.eliminated(e);});
socket.on('player:respawned',p=>{if(gameInstance)gameInstance.respawn(p);});
