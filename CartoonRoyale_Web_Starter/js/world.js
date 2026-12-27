import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

export class Game{
 constructor(canvas,socket,room){
  this.canvas=canvas;this.socket=socket;this.room=room;this.id=socket.id;this.players=new Map();this.keys={};this.health=100;this.ammo=30;this.reserve=90;this.elims=0;this.yVel=0;this.grounded=true;this.yaw=0;this.pitch=-.12;this.zoneRadius=95;this.zoneStart=Date.now();this.startTime=Date.now();this.lastState=0;this.lastShot=0;this.disposed=false;
  this.scene=new THREE.Scene();this.scene.background=new THREE.Color(0x86d8ed);this.scene.fog=new THREE.Fog(0x86d8ed,85,190);
  this.camera=new THREE.PerspectiveCamera(70,innerWidth/innerHeight,.1,400);
  this.renderer=new THREE.WebGLRenderer({canvas,antialias:true});this.renderer.setPixelRatio(Math.min(devicePixelRatio,2));this.renderer.setSize(innerWidth,innerHeight);this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  this.scene.add(new THREE.HemisphereLight(0xc9f4ff,0x527343,2));const sun=new THREE.DirectionalLight(0xfff2cf,3);sun.position.set(-35,65,25);sun.castShadow=true;this.scene.add(sun);
  this.makeIsland();this.makePlayer();this.makeZone();this.bind();\n  for(const p of (room.players||[])){if(p.id!==this.id){const remote=this.makeRemote();remote.position.set(p.x||0,p.y||0,p.z||0);this.players.set(p.id,remote);}}\n  $('aliveCount').textContent=(room.players||[]).length;this.resize=()=>{this.camera.aspect=innerWidth/innerHeight;this.camera.updateProjectionMatrix();this.renderer.setSize(innerWidth,innerHeight);};addEventListener('resize',this.resize);
  socket.on('player:state',p=>this.remoteState(p));socket.on('player:eliminated',e=>this.onEliminated(e));
  this.animate=this.animate.bind(this);
 }
 mat(color,rough=.9){return new THREE.MeshStandardMaterial({color,roughness:rough});}
 box(x,y,z,sx,sy,sz,color){const m=new THREE.Mesh(new THREE.BoxGeometry(sx,sy,sz),this.mat(color));m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;this.scene.add(m);return m;}
 makeIsland(){
  const sea=new THREE.Mesh(new THREE.PlaneGeometry(500,500),this.mat(0x2b9db9));sea.rotation.x=-Math.PI/2;sea.position.y=-2.7;this.scene.add(sea);
  const ground=new THREE.Mesh(new THREE.CylinderGeometry(105,112,7,64),this.mat(0x55b968));ground.position.y=-3;ground.receiveShadow=true;ground.castShadow=true;this.scene.add(ground);
  const beach=new THREE.Mesh(new THREE.CylinderGeometry(111,116,1.2,64),this.mat(0xf5d58a));beach.position.y=-2.4;this.scene.add(beach);
  // Hills and rock outcrops
  for(let i=0;i<18;i++){let a=i*2.4,r=THREE.MathUtils.randFloat(20,82),x=Math.cos(a)*r,z=Math.sin(a)*r,h=THREE.MathUtils.randFloat(4,13);const hill=new THREE.Mesh(new THREE.ConeGeometry(THREE.MathUtils.randFloat(5,12),h,7),this.mat(i%3?0x61c66d:0x80d47a));hill.position.set(x,h/2-1,z);hill.rotation.y=Math.random()*6;hill.castShadow=true;this.scene.add(hill);}
  // Stylized trees
  for(let i=0;i<90;i++){let a=Math.random()*Math.PI*2,r=Math.sqrt(Math.random())*91,x=Math.cos(a)*r,z=Math.sin(a)*r;if(Math.hypot(x,z)<13)continue;this.tree(x,z);}
  // Little town / buildings
  const colors=[0xff9b62,0x68bde0,0xf1d36c,0xd88bcb];
  for(let i=0;i<13;i++){let x=THREE.MathUtils.randFloat(-45,45),z=THREE.MathUtils.randFloat(-45,45);if(Math.hypot(x,z)<18)continue;let w=THREE.MathUtils.randFloat(5,9),h=THREE.MathUtils.randFloat(5,10),d=THREE.MathUtils.randFloat(5,9);this.box(x,h/2-1,z,w,h,d,colors[i%4]);this.box(x,h+1.2,z,w+1,1.2,d+1,0x6a4054);for(let k=-1;k<=1;k+=2)this.box(x+k*w*.27,h*.5,z+d*.51,.9,1.4,.15,0x9ee8ef);}
  // Loot chests and ammo pickups
  this.pickups=[];for(let i=0;i<18;i++){let x=THREE.MathUtils.randFloat(-75,75),z=THREE.MathUtils.randFloat(-75,75);if(Math.hypot(x,z)<12)continue;const chest=this.box(x,.15,z,1.5,.8,1,0xffb52e);this.box(x,.58,z,1.55,.15,1.05,0x7b4b2b);this.pickups.push({mesh:chest,x,z,kind:'chest',taken:false});}
  for(let i=0;i<12;i++){let x=THREE.MathUtils.randFloat(-80,80),z=THREE.MathUtils.randFloat(-80,80);let m=new THREE.Mesh(new THREE.IcosahedronGeometry(.55,0),this.mat(0x55e9e2));m.position.set(x,1,z);this.scene.add(m);this.pickups.push({mesh:m,x,z,kind:'ammo',taken:false});}
 }
 tree(x,z){const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.35,.5,3,6),this.mat(0x875331));trunk.position.set(x,.5,z);trunk.castShadow=true;this.scene.add(trunk);for(let j=0;j<3;j++){const crown=new THREE.Mesh(new THREE.IcosahedronGeometry(2.1-j*.25,1),this.mat([0x278c59,0x39a866,0x58bf70][j]));crown.position.set(x,2.4+j*1.2,z);crown.castShadow=true;this.scene.add(crown);}}
 makePlayer(){
  this.player=new THREE.Group();this.scene.add(this.player);const body=new THREE.Mesh(new THREE.CapsuleGeometry(.62,.9,4,8),this.mat(0x286fe8));body.position.y=1.35;body.castShadow=true;this.player.add(body);const head=new THREE.Mesh(new THREE.SphereGeometry(.43,12,10),this.mat(0xffc68a));head.position.y=2.35;this.player.add(head);const pack=new THREE.Mesh(new THREE.BoxGeometry(.8,.8,.35),this.mat(0xffbd3e));pack.position.set(0,1.45,-.48);this.player.add(pack);this.player.position.set(0,0,0);
  this.gun=new THREE.Mesh(new THREE.BoxGeometry(.18,.18,1.1),this.mat(0x283647));this.gun.position.set(.48,1.55,.48);this.player.add(this.gun);
  this.camera.position.set(0,3,-6);this.camera.lookAt(0,1.5,0);
 }
 makeZone(){const geo=new THREE.RingGeometry(this.zoneRadius-.45,this.zoneRadius,96);const m=new THREE.MeshBasicMaterial({color:0x8b80ff,side:THREE.DoubleSide,transparent:true,opacity:.8});this.zoneRing=new THREE.Mesh(geo,m);this.zoneRing.rotation.x=-Math.PI/2;this.zoneRing.position.y=.1;this.scene.add(this.zoneRing);}
 bind(){
  this.keyDown=e=>{this.keys[e.code]=true;if(e.code==='KeyR')this.reload();if(e.code==='KeyE')this.pickup();};
  this.keyUp=e=>this.keys[e.code]=false;this.click=()=>{if(document.pointerLockElement!==this.canvas)this.canvas.requestPointerLock();else this.shoot();};
  this.mouse=e=>{if(document.pointerLockElement===this.canvas){this.yaw-=e.movementX*.0025;this.pitch=THREE.MathUtils.clamp(this.pitch-e.movementY*.002,-.75,.42);}};
  this.canvas.addEventListener('click',this.click);addEventListener('keydown',this.keyDown);addEventListener('keyup',this.keyUp);addEventListener('mousemove',this.mouse);
 }
 start(){this.socket.emit('player:state',{x:0,y:0,z:0,yaw:0});this.raf=requestAnimationFrame(this.animate);this.toast('Match started! Find loot and survive the storm.');}
 remoteState(p){let o=this.players.get(p.id);if(!o){o=this.makeRemote();this.players.set(p.id,o);}o.position.set(p.x,p.y,p.z);o.rotation.y=p.yaw;}
 makeRemote(){const g=new THREE.Group(),body=new THREE.Mesh(new THREE.CapsuleGeometry(.62,.9,4,8),this.mat(0xe45a76));body.position.y=1.35;g.add(body);const h=new THREE.Mesh(new THREE.SphereGeometry(.43,12,10),this.mat(0xffc68a));h.position.y=2.35;g.add(h);this.scene.add(g);return g;}
 animate(){
  if(this.disposed)return;this.raf=requestAnimationFrame(this.animate);const dt=Math.min(this.clockDelta(),.04);
  this.move(dt);this.updateCamera();this.updatePickups(dt);this.updateStorm(dt);this.renderer.render(this.scene,this.camera);this.updateHud();
  if(Date.now()-this.lastState>65){this.lastState=Date.now();this.socket.emit('player:state',{x:this.player.position.x,y:this.player.position.y,z:this.player.position.z,yaw:this.player.rotation.y});}
 }
 clockDelta(){const n=performance.now();const d=this.lastFrame?(n-this.lastFrame)/1000:.016;this.lastFrame=n;return d;}
 move(dt){
  const f=(this.keys.KeyW?1:0)-(this.keys.KeyS?1:0),s=(this.keys.KeyD?1:0)-(this.keys.KeyA?1:0);const dir=new THREE.Vector3(s,0,f);if(dir.lengthSq()>0){dir.normalize().applyAxisAngle(new THREE.Vector3(0,1,0),this.yaw);this.player.position.addScaledVector(dir,(this.keys.ShiftLeft?10:7)*dt);this.player.rotation.y=this.yaw;}
  if(this.keys.Space&&this.grounded){this.yVel=8;this.grounded=false;}this.yVel-=21*dt;this.player.position.y+=this.yVel*dt;if(this.player.position.y<=0){this.player.position.y=0;this.yVel=0;this.grounded=true;}
  this.player.position.x=THREE.MathUtils.clamp(this.player.position.x,-104,104);this.player.position.z=THREE.MathUtils.clamp(this.player.position.z,-104,104);
 }
 updateCamera(){const target=new THREE.Vector3(this.player.position.x,1.7,this.player.position.z);const offset=new THREE.Vector3(Math.sin(this.yaw)*6,2.5,-Math.cos(this.yaw)*6);offset.applyAxisAngle(new THREE.Vector3(1,0,0),this.pitch);this.camera.position.lerp(target.clone().add(offset),.18);this.camera.lookAt(target.clone().add(new THREE.Vector3(Math.sin(this.yaw)*5,1.1+this.pitch*4,Math.cos(this.yaw)*5)));}
 shoot(){if(this.ammo<=0){this.toast('Out of ammo — press R to reload');return;}if(Date.now()-this.lastShot<180)return;this.lastShot=Date.now();this.ammo--;const dir=new THREE.Vector3();this.camera.getWorldDirection(dir);const o=this.camera.position;this.socket.emit('player:shoot',{ox:o.x,oy:o.y,oz:o.z,dx:dir.x,dy:dir.y,dz:dir.z});this.toast('');}
 reload(){if(this.ammo===30||this.reserve<=0)return;const n=Math.min(30-this.ammo,this.reserve);this.ammo+=n;this.reserve-=n;this.toast('Reloaded');}
 pickup(){let best=null,dist=3.2;for(const p of this.pickups){if(p.taken)continue;const d=Math.hypot(this.player.position.x-p.x,this.player.position.z-p.z);if(d<dist){dist=d;best=p;}}if(!best){this.toast('No loot nearby');return;}best.taken=true;best.mesh.visible=false;if(best.kind==='ammo'){this.reserve+=30;this.toast('+30 AMMO');}else{this.ammo=Math.min(30,this.ammo+15);this.reserve+=30;this.toast('CHEST OPENED · AMMO FOUND');}}
 updatePickups(dt){for(const p of this.pickups)if(!p.taken){p.mesh.rotation.y+=dt*.8;if(p.kind==='ammo')p.mesh.position.y=1+Math.sin(performance.now()*.003)*.2;}}
 updateStorm(dt){const elapsed=(Date.now()-this.startTime)/1000;const radius=Math.max(9,95-elapsed*.12);this.zoneRadius=radius;this.zoneRing.scale.setScalar(radius/95);const outside=Math.hypot(this.player.position.x,this.player.position.z)>radius;if(outside&&Math.floor(elapsed)%2===0)this.health=Math.max(0,this.health-.07);$('zoneTimer').textContent=Math.max(0,Math.ceil((95-radius)/.12/60))+':'+String(Math.max(0,Math.ceil((95-radius)/.12)%60)).padStart(2,'0');}
 updateHud(){$('healthText').textContent=Math.ceil(this.health);$('healthBar').style.width=this.health+'%';$('ammoText').textContent=this.ammo;$('elimCount').textContent=this.elims;}
 updateStats(s){$('aliveCount').textContent=s.alive;const me=s.players.find(p=>p.id===this.id);if(me){this.health=me.health;this.elims=me.elims;}}
 setZone(z){this.zoneRadius=z.radius;}
 eliminated(e){if(e.id===this.id){this.toast('ELIMINATED');$('gameMessage').classList.remove('hidden');$('gameMessage').innerHTML='YOU WERE ELIMINATED<small>Respawning in 5 seconds…</small>';setTimeout(()=>this.socket.emit('player:respawn'),5000);}else if(e.by===this.id){this.elims++;this.toast('ELIMINATION!');}}
 onEliminated(e){this.eliminated(e);}
 respawn(p){this.player.position.set(p.x,0,p.z);this.health=100;$('gameMessage').classList.add('hidden');}
 toast(s){const el=$('toast');el.textContent=s;el.classList.toggle('show',!!s);clearTimeout(this.toastTimer);if(s)this.toastTimer=setTimeout(()=>el.classList.remove('show'),1900);}
 dispose(){this.disposed=true;cancelAnimationFrame(this.raf);removeEventListener('resize',this.resize);removeEventListener('keydown',this.keyDown);removeEventListener('keyup',this.keyUp);removeEventListener('mousemove',this.mouse);this.canvas.removeEventListener('click',this.click);document.exitPointerLock?.();}
}
