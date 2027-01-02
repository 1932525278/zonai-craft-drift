// node checks/online.mjs — no external services and no public listeners.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import {makeHeat,ownerStep,drawReplica,snapshot,receiveFrame,receiveInput} from '../src/heat.js';
import ws from '../online/vendor/ws/index.js';
import {anchor} from '../src/ai.js';
import {PRESETS} from '../src/presets.js';

for(const map of ['parkour','coast','trials','highland']){
 const players=Array.from({length:8},(_,i)=>({name:'车手'+i,id:'p'+i,car:map==='trials'?5:map==='highland'?2:6}));
 const room={owner:'p0',players,map,bots:10,difficulty:'normal'};
 const r=makeHeat(room,125,'p0'),c=makeHeat(room,125,'p1');
 assert.equal(r.all.length,18);
 for(let i=0;i<320;i++){
  if(i%4===0)for(const {id} of players)receiveInput(r,id,{seq:i,gas:1,fire:true,turn:0});
  ownerStep(r,()=>{});
  if(i%6===0){
   const frame=JSON.parse(JSON.stringify(snapshot(r)));
   assert.ok(JSON.stringify(frame).length<48000);
   receiveFrame(c,frame,()=>{});drawReplica(c,.05,{turn:0});
   assert.equal(c.lastFrame,r.netTick);
   assert.ok(Math.abs(c.car.speed-r.humans[1].car.vel.length())<.002);
   for(let j=0;j<18;j++){
    assert.ok(Number.isFinite(r.all[j].s)&&Number.isFinite(c.all[j].s));
    assert.equal(c.all[j].rank,r.all[j].rank);
    assert.equal(c.all[j].car.nodes.length,r.all[j].car.nodes.length);
   }
  }
 }
 const ai=r.ai[0],d=r.humans[1];
 const s=d.car.s;d.car.s=1000;ai.s=1000;assert.equal(anchor(ai,r),d.car);d.car.s=s;ai.s=ai.car.s;
 const box=r.arena.crates.find(p=>p.energy);
 if(box){
  box.until=r.time+10;box.hp=0;
  r.netTick++;receiveFrame(c,JSON.parse(JSON.stringify(snapshot(r))),()=>{});
  const copy=c.props[r.props.indexOf(box)];
  assert.ok(copy.hit&&!copy.rb.isEnabled());
  box.until=0;box.hp=box.maxHp;
  r.netTick++;receiveFrame(c,JSON.parse(JSON.stringify(snapshot(r))),()=>{});
  assert.ok(!copy.hit&&copy.rb.isEnabled());
 }
 assert.ok(!c.car.rb.isDynamic());
 ai.delay=0;ai.waitGrid=0;ai.car.driverDead=true;ai.car.driverKiller=d.car;
 const score=d.score;ownerStep(r,()=>{});assert.ok(d.score>=score+250);
 d.car.driverHp=0;
 ownerStep(r,()=>{});assert.ok(d.delay);
 for(let j=0;j<80;j++)ownerStep(r,()=>{});
 assert.ok(d.car.driverHp>0);assert.equal(d.delay,0);
 const old=d.seq;receiveInput(r,d.uid,{seq:old-1,gas:-1});assert.equal(d.seq,old);
 for(const p of r.humans)p.time=6;
 ownerStep(r,()=>{});assert.ok(r.finished);
 receiveFrame(c,JSON.parse(JSON.stringify(snapshot(r))),()=>{});assert.ok(c.finished);
 r.free();c.free();console.log(map,'8+10, snapshots, KO, results OK');
}
const server=spawn(process.execPath,['online/server.cjs'],{env:{...process.env,PORT:'0'},windowsHide:true});
const users=[];
async function until(fn){
 for(let i=0;i<250;i++){const v=fn();if(v)return v;await wait(10)}
 throw Error('timeout');
}
try{
 const origin=(await once(server.stdout,'data'))[0].toString().trim().split(' ').at(-1);
 for(const [path,code] of [['/',200],['/?room=123456',200],['/online/server.cjs',404],['/.git/config',404],['/src/room.js',200],['/online.css',200],['/checks/online.mjs',404]]){
  assert.equal((await fetch(origin+path)).status,code);
 }
 async function player(name){
  const s=new ws(origin.replace('http','ws')+'/race',{origin});users.push(s);
  s.say=(t,data={})=>s.send(JSON.stringify({t,...data}));
  s.on('message',b=>{const m=JSON.parse(b);s[m.t+'Msg']=m});
  await once(s,'open');s.say('hello',{name});await until(()=>s.welcomeMsg);return s
 }
 const h=await player('小米'),g=await player('小米');
 h.say('ping',{seq:1});await until(()=>h.pongMsg?.seq===1);assert.ok(!g.pongMsg);
 h.say('ping',{seq:'bogus'});
 h.say('create',{bots:40,car:7,plan:PRESETS[1].parts});await until(()=>h.roomMsg);
 const {code,bots}=h.roomMsg.room;
 assert.equal(bots,10);
 g.say('join',{code});await until(()=>g.errorMsg);assert.ok(g.errorMsg.text.includes('昵称'));
 g.say('hello',{name:'B'});g.say('join',{code});await until(()=>g.roomMsg);
 g.say('config',{bots:2});g.say('start');h.say('start');await until(()=>h.errorMsg);
 assert.equal(g.roomMsg.room.bots,10);
 const others=[];
 for(let i=0;i<6;i++){const p=await player('C'+i);p.say('join',{code});await until(()=>p.roomMsg);others.push(p)}
 const extra=await player('extra');extra.say('join',{code});await until(()=>extra.errorMsg);
 for(const p of [g,...others])p.say('ready',{value:true});
 await until(()=>h.roomMsg.room.players.slice(1).every(u=>u.ready));
 h.say('start');await until(()=>h.loadMsg);
 assert.deepEqual(h.loadMsg.room.players[0].plan,PRESETS[1].parts);
 const round=h.loadMsg.room.round;
 for(const p of [h,g,...others])p.say('loaded',{round});
 await until(()=>g.goMsg);
 g.say('ping',{seq:2});await until(()=>g.pongMsg?.seq===2);
 assert.equal(h.pongMsg.seq,1);
 const end='x'.repeat(46000);
 h.say('fanout',{ids:[g,...others].map(p=>p.welcomeMsg.id),round,final:true,payload:end});
 await until(()=>[g,...others].every(p=>p.dataMsg?.payload===end));
 for(const p of [g,...others])p.dataMsg=null;
 g.say('data',{round,to:h.welcomeMsg.id,payload:'hello'});await until(()=>h.dataMsg);
 assert.equal(h.dataMsg.from,g.welcomeMsg.id);
 g.say('data',{round,to:others[0].welcomeMsg.id,payload:'denied'});
 g.close();await until(()=>h.roomMsg.room.players.length===7);assert.ok(!others[0].dataMsg);
 h.say('abort');await until(()=>h.backMsg);h.close();await until(()=>others[0].leftMsg);
 console.log('room isolation, limits, lifecycle and static files OK');
}finally{for(const u of users)u.terminate();server.kill()}
