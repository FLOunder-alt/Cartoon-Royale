import { Game } from './world.js';
const $=id=>document.getElementById(id);
class RealtimeClient {
  constructor(){this.id=null;this.ws=null;this.handlers=new Map();this.connected=false;}
  on(event,fn){if(!this.handlers.has(event))this.handlers.set(event,[]);this.handlers.get(event).push(fn);}
  dispatch(event,data){for(const fn of this.handlers.get(event)||[])fn(data);}
  async connectRoom(code,playerId){
    this.id=playerId;
    const scheme=location.protocol==='https:'?'wss:':'ws:';
    this.ws=new WebSocket(`${scheme}//${location.host}/ws/${code}?playerId=${encodeURIComponent(playerId)}`);
    await new Promise((resolve,reject)=>{
      this.ws.addEventListener('open',()=>{this.connected=true;this.dispatch('connect');resolve();},{once:true});
      this.ws.addEventListener('error',()=>reject(new Error('Could not connect to the room server.')),{once:true});
    });
    this.ws.addEventListener('message',e=>{try{const p=JSON.parse(e.data);this.dispatch(p.event,p.data);}catch{}});
    this.ws.addEventListener('close',()=>{this.connected=false;this.dispatch('disconnect');});
  }
  emit(event,data){if(this.ws?.readyState===WebSocket.OPEN)this.ws.send(JSON.stringify({event,data}));}
  leave(){if(this.ws?.readyState===WebSocket.OPEN)this.emit('room:leave');this.ws?.close();this.ws=null;this.connected=false;this.id=null;}
}
const socket=new RealtimeClient();
const menu=$('menu'),lobby=$('lobby'),game=$('game');
let playerName='Player',room=null,isHost=false,ready=false,gameInstance=null;
function show(el){[menu,lobby,game].forEach(x=>x.classList.add('hidden'));el.classList.remove('hidden');}
function status(s){$('menuStatus').textContent=s;}
function lobbyStatus(s){$('lobbyStatus').textContent=s;}
socket.on('connect',()=>status('Connected. Enter a name to play.'));
socket.on('disconnect',()=>{status('Disconnected from server. Refresh to reconnect.');lobbyStatus('Connection lost.');});
$('continueBtn').onclick=()=>{playerName=$('playerName').value.trim()||'Player';$('name-step').classList.add('hidden');$('room-step').classList.remove('hidden');status('Choose create or join.');};
document.querySelectorAll('.tab').forEach(b=>b.onclick=()=>{document.querySelectorAll('.tab').forEach(x=>x.classList.remove('active'));b.classList.add('active');$('create-pane').classList.toggle('hidden',b.dataset.tab!=='create');$('join-pane').classList.toggle('hidden',b.dataset.tab!=='join');});
async function api(url,body){const res=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});const data=await res.json();if(!res.ok||!data.ok)throw new Error(data.error||'Request failed.');return data;}
async function enterRoom(data){room=data.room;isHost=room.hostId===data.playerId;ready=false;$('lobbyCode').textContent=room.code;renderRoom(room);show(lobby);try{await socket.connectRoom(room.code,data.playerId);}catch(e){status(e.message);show(menu);}}
$('createBtn').onclick=async()=>{status('Creating room…');try{const res=await api('/api/rooms/create',{name:playerName});await enterRoom(res);}catch(e){status(e.message);}};
$('joinBtn').onclick=async()=>{status('Joining room…');try{const code=$('roomCode').value.toUpperCase().trim();const res=await api(`/api/rooms/${encodeURIComponent(code)}/join`,{name:playerName});await enterRoom(res);}catch(e){status(e.message);}};
function renderRoom(r){$('lobbyCode').textContent=r.code;$('roster').innerHTML='';for(let i=0;i<16;i++){const p=r.players[i];const div=document.createElement('div');div.className='roster-slot';div.innerHTML=p?`<span>${escapeHtml(p.name)}${p.id===r.hostId?' 👑':''}</span><em>${p.ready?'READY':'WAITING'}</em>`:`<span>Open slot</span><em>—</em>`;$('roster').appendChild(div);}isHost=r.hostId===socket.id;$('startBtn').classList.toggle('hidden',!isHost);$('readyBtn').classList.toggle('hidden',isHost);$('readyBtn').textContent=ready?'NOT READY':'READY UP';}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
socket.on('room:update',r=>{room=r;renderRoom(r);});
$('readyBtn').onclick=()=>{ready=!ready;socket.emit('room:ready',ready);};
$('copyCodeBtn').onclick=async()=>{try{await navigator.clipboard.writeText(room.code);lobbyStatus('Room code copied!');}catch{lobbyStatus('Your room code is '+room.code);}};
$('leaveBtn').onclick=()=>{socket.leave();room=null;show(menu);$('name-step').classList.add('hidden');$('room-step').classList.remove('hidden');status('You left the room.');};
$('startBtn').onclick=()=>socket.emit('room:start');
socket.on('match:start',data=>{show(game);if(gameInstance)gameInstance.dispose();gameInstance=new Game($('gameCanvas'),socket,data.room);gameInstance.start();});
socket.on('match:stats',s=>{if(gameInstance)gameInstance.updateStats(s);});
socket.on('match:zone',z=>{if(gameInstance)gameInstance.setZone(z);});
socket.on('player:eliminated',e=>{if(gameInstance)gameInstance.eliminated(e);});
socket.on('player:respawned',p=>{if(gameInstance)gameInstance.respawn(p);});
