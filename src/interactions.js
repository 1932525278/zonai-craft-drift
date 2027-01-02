import R from '../vendor/rapier.mjs';
import {Vector3 as V,Matrix4,Quaternion,MathUtils} from '../vendor/three.module.min.js';
import {section,EXTRAS,widthAt,energyCrates} from './track.js';
import * as highland from './highland.js';
import * as trials from './trials.js';
import {roadX,roadYaw,sampleWorldHeight} from './coast.js';

const {clamp}=MathUtils;
export const rewards=['shield','energy','turbo','coins'];
export const labels={shield:'无敌护盾',energy:'无限电量',turbo:'超频加速',coins:'金币雨 +500'};
export const CAR=0x0001fffd,PROTECTED=0x0001fff8,DEBRIS=0x00020002,MACHINE=0x0004ffff;
const coastExtras=[
  ...[65,165,255,385,460,620,740,880].map(s=>['cell',s,0]),
  ['brick',114,-10.6],['brick',368,10.7],['brick',566,-10.7],['brick',812,-10.8],['brick',957,14]
];
const supplies={parkour:energyCrates,trials:trials.energyCrates,highland:highland.energyCrates,
  coast:[[82,9.7],[117,-8.5],[209,-10],[365,9.8],[571,-9.4],[694,9.6],[817,-9.5],[960,11.4]]};
const ballColors=[0xff4347,0xff8221,0xffc122,0x14c898,0x0099d6,0x664ede,0xb24cd8];
function coastRow(s){
  const x=roadX(s),yaw=roadYaw(s);
  return {c:new V(x,sampleWorldHeight(x,-s).height,-s),r:new V(Math.cos(yaw),0,-Math.sin(yaw))};
}
export function layout(map,rows){
  const tower=map==='trials',coast=map==='coast',valley=map==='highland';
  const road=valley?highland.section:coast?coastRow:tower?trials.section:section;
  rows??=valley?highland.extras:coast?coastExtras:tower?trials.extras:EXTRAS;
  return rows.map(([kind,s,x])=>{
    const {c,r}=road(s);
    const f=road(s+.1).c.sub(road(s-.1).c).projectOnPlane(r).normalize(),u=r.clone().cross(f);
    const q=new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(r,u,f.clone().negate()));
    const w=valley?highland.widthAt(s):coast?17:tower?trials.width(s):widthAt(s);
    const side=kind==='fan'?x:0;
    const p=valley?highland.point(s,x):c.clone().addScaledVector(r,side?side*(w/2+2):x);
    if(coast&&x)p.y=sampleWorldHeight(p.x,p.z).height;
    return {kind,s,p,q,r,u,f,w,side,until:0,hit:-Infinity,blocks:[],cool:new WeakMap()};
  });
}
export function installExtras(arena){
  arena.extras=layout(arena.map);
  for(const o of arena.extras)if(o.kind==='brick'){
    const col=arena.world.createCollider(R.ColliderDesc.cuboid(2.34,1.35,.49)
      .setTranslation(...o.p.clone().addScaledVector(o.u,1.35).toArray()).setRotation(o.q)
      .setCollisionGroups(MACHINE).setFriction(.35));
    arena.types.set(col.handle,o);o.col=col;
  }
  const crates=layout(arena.map,(supplies[arena.map]??[]).map(([s,x])=>['box',s,x]));
  for(const {kind,p,u,q,s} of crates){
    const home=p.addScaledVector(u,.625);
    const rb=arena.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(...home.toArray())
      .setRotation(q).setSleeping(true).setCcdEnabled(true));
    const col=arena.world.createCollider(R.ColliderDesc.cuboid(.615,.615,.615)
      .setMass(.86).setRestitution(.32).setFriction(.55),rb);
    const box={kind,rb,col,home,q,s,energy:true,hit:false};
    arena.crates.push(box);arena.types.set(col.handle,box);
  }
  // One list for line-of-sight queries, streams, explosions and collisions.
  arena.destructibles=[...arena.extras.filter(o=>o.kind==='brick'),...arena.crates,...arena.pins,...arena.balls];
  for(const o of arena.destructibles){
    o.hp=o.maxHp=({brick:72,box:36,pin:60,boulder:42})[o.kind];o.until=0;
    if(o.kind==='boulder')o.color=ballColors[o.i%ballColors.length];
  }
}
export const intact=o=>o?.hp>0&&!o.until&&(!o.rb||o.rb.isEnabled())&&o.col.isEnabled();
export const propCenter=o=>new V().copy((o.rb??o.col).translation());

// Award the finishing hit exactly once, including multiple contacts or
// overlapping blasts in a single physics tick. Legacy coastal stacks keep
// their own combo event. Energy crates pay the same reward on every map.
export function hurtProp(arena,o,car,amount,kind,pos,emit=car.listener){
  if(!intact(o)||amount<=0)return;
  o.hp=Math.max(0,o.hp-amount);
  const broken=!o.hp;
  let score=0,charge=0;
  if(broken){
    pos=propCenter(o);
    if(o.kind==='brick'){
      score=150;charge=arena.map==='highland'?.04:0;
      smash(arena,o,car,emit,kind!=='impact');
    }else{
      o.col.setEnabled(false);
      o.rb?.setEnabled(false);
      if(o.kind==='box'){
        o.hit=true;
        if(o.energy){score=80;charge=.08;o.until=arena.time+20;}
        else emit?.('box',pos);
      }else if(o.kind==='boulder'){
        o.active=false;o.until=arena.time+4;score=100;charge=.04;
      }else{
        o.until=arena.time+20;score=120;
      }
    }
    if(charge)car.recharge(charge);
  }
  emit?.('hit',{kind,target:o.kind,contact:o.col.handle,pos:pos.clone(),damage:amount,broken,critical:broken||kind==='cannon',
    score,charge,color:o.color});
}
export function brickPosition(o,i){
  return new V((i%4-1.5)*1.17,Math.floor(i/4)*.9+.45,0).applyQuaternion(o.q).add(o.p);
}
function smash(arena,o,car,emit,remote){
  o.until=arena.time+20;o.hit=arena.time;o.col.setEnabled(false);
  const v=remote?14:car.vel.dot(o.f);
  for(let i=0;i<12;i++){
    const p=brickPosition(o,i);
    const velocity=o.f.clone().multiplyScalar(v*(.62+.1*(i%3)))
      .addScaledVector(o.u,6+(i*7%9)).addScaledVector(o.r,(i%4-1.5)*5);
    const rb=arena.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(...p.toArray())
      .setRotation(o.q).setLinvel(...velocity.toArray()).setAngvel(new V(6-i,3-i%8,i-4)).setCcdEnabled(true));
    arena.world.createCollider(R.ColliderDesc.cuboid(.568,.435,.47).setMass(.44).setRestitution(.53)
      .setFriction(.54).setCollisionGroups(DEBRIS),rb);
    o.blocks.push(rb);
  }
  if(!remote)car.rb.applyImpulse(o.f.clone().multiplyScalar(-.105*v*car.mass),true);
  emit?.('smash',o.p);
}
export function updateExtras(arena,cars){
  for(const o of arena.extras){
    o.active=cars.some(c=>c.pos.distanceToSquared(o.p)<170**2);
    if(o.kind!=='brick')continue;
    if(o.blocks.length&&(!o.active||arena.time-o.hit>4)){
      for(const rb of o.blocks)arena.world.removeRigidBody(rb);
      o.blocks.length=0;
    }
    if(o.until&&arena.time>=o.until&&!cars.some(c=>c.pos.distanceToSquared(o.p)<36)){
      o.until=0;o.hp=o.maxHp;o.col.setEnabled(true);
    }
  }
  for(const group of [arena.pins,arena.crates])for(const o of group??[]){
    if(!o.until||arena.time+1e-8<o.until)continue;
    const p=o.home??o.col.translation();
    if(cars.some(c=>c.pos.distanceToSquared(p)<36))continue;
    o.until=0;o.hp=o.maxHp;o.col.setEnabled(true);
    if(o.home){
      o.hit=false;o.rb.setTranslation(o.home,false);o.rb.setRotation(o.q,false);
      o.rb.setEnabled(true);o.rb.sleep();
    }
  }
}
function impulse(c,direction,amount){
  c.rb.applyImpulse(direction.clone().multiplyScalar(c.mass*amount),true);
}
function power(car,type,now,emit){
  const duration={shield:4.5,energy:5,turbo:3.5,coins:1.6}[type];
  car.powers[type]=now+duration;
  if(type==='energy')car.recharge(1);
  if(type==='turbo'){impulse(car,car.forward,13);car.padTime=.65;}
  emit('item',type);
}
function deflect(car,emit){
  const arena=car.arena;
  for(const o of arena.objects){
    if(!o.active||o.outUntil||o.kind==='bridge')continue;
    const {rb}=o,d=new V().copy(rb.translation()).sub(car.pos);
    if(d.lengthSq()>(o.kind==='hammer'?6:5)**2)continue;
    d.normalize().addScaledVector(car.forward,.5).addScaledVector(car.up,.9).normalize();
    if(rb.isKinematic()){
      rb.setBodyType(R.RigidBodyType.Dynamic,true);
      rb.setLinvel(new V(),true);rb.setAngvel(new V(2,-1,3),true);
      o.outUntil=arena.time+1.55;
    }
    rb.applyImpulse(d.multiplyScalar(rb.mass()*32),true);
    emit('repel');
  }
  for(const other of arena.drivers){
    if(other===car||other.powers.shield>arena.time||other.pos.distanceToSquared(car.pos)>22||
       (car.repel.get(other)??0)>arena.time)continue;
    car.repel.set(other,arena.time+.6);
    impulse(other,other.pos.clone().sub(car.pos).normalize().addScaledVector(car.up,.8),16);
    emit('repel');
  }
}
// Check the swept leading part before Rapier resolves the solid low-speed
// barrier. The tyre rays and the CCD body see the same opened passage.
function touches(car,o){
  return car.nodes.some(n=>{
    const d=n.world.clone().sub(o.p);
    return Math.abs(d.dot(o.r))<2.8&&Math.abs(d.dot(o.f))<1.18+Math.abs(car.vel.dot(o.f))/120&&
      d.dot(o.u)>-.46&&d.dot(o.u)<3.18;
  });
}
export function interact(car,emit){
  const {arena,vel,pos}=car,now=arena.time;
  car.wind.setScalar(0);
  for(const o of arena.extras||[]){
    // Accumulating 1/120 s can land a few picoseconds short of a respawn.
    if(!o.active||o.until>now+1e-8||o.col&&!o.col.isEnabled())continue;
    if(pos.distanceToSquared(o.p)>(o.kind==='fan'?1400:100))continue;
    const delta=pos.clone().sub(o.p),x=delta.dot(o.r),z=delta.dot(o.f),y=delta.dot(o.u);
    const v=vel.dot(o.f);
    if(o.kind==='fan'){
      const dist=-x*o.side;
      if(Math.abs(z)>8||y<-.5||y>10||dist<0||dist>Math.min(o.w+3,10.5))continue;
      const strength=(arena.map==='trials'?18:47)*clamp((8-Math.abs(z))/3,0,1);
      car.wind.addScaledVector(o.r,-o.side*strength).addScaledVector(o.u,strength*.09);
    }else if(o.kind==='brick'){
      if((Math.abs(v)>8||car.powers.shield>now)&&touches(car,o))
        hurtProp(arena,o,car,o.hp,'impact',o.p,emit);
    }else if(o.kind==='item'||o.kind==='cell'){
      if(Math.abs(x)<1.75&&Math.abs(z)<1.65&&y>-.35&&y<3.4){
        o.until=now+20;o.hit=now;
        if(o.kind==='cell'){
          car.recharge(.45);emit('cell',o.p);
        }else power(car,rewards[Math.floor((arena.random??Math.random)()*4)],now,emit);
      }
    }else if((o.cool.get(car)??0)<=now){
      if(o.kind==='bounce'){
        if(Math.hypot(x,z)>2.72||y<-.3||y>1.95||vel.dot(o.u)>4)continue;
        impulse(car,o.u,19.4-vel.dot(o.u));
        if(arena.map==='trials'&&v>0&&v<16)impulse(car,o.f,16-v);
        emit('bounce',o.p);
      }else{
        if(Math.abs(x)>3.45||Math.abs(z)>.75||y<-.3||y>6.6||v<=0)continue;
        impulse(car,o.f,Math.max(13,(arena.map==='trials'?29:51)-v));
        car.padTime=.7;car.recharge(.15);emit('nitro',o.p);
      }
      o.hit=now;o.cool.set(car,now+1.2);
    }
  }
  const protectedNow=car.powers.shield>now;
  if(protectedNow!==car.shield){
    car.shield=protectedNow;
    for(const n of car.nodes)n.col.setCollisionGroups(car.shield?PROTECTED:CAR);
  }
  if(car.shield)deflect(car,emit);
  if(car.powers.turbo>now&&car.speed<62)
    car.rb.addForce(car.forward.clone().multiplyScalar(7.8*car.mass),true);
}
