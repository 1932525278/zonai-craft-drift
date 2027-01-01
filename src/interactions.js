import R from '../vendor/rapier.mjs';
import {Vector3 as V,Matrix4,Quaternion,MathUtils} from '../vendor/three.module.min.js';
import {section,EXTRAS,widthAt} from './track.js';
import * as highland from './highland.js';
import * as trials from './trials.js';
import {roadX,roadYaw,sampleWorldHeight} from './coast.js';

const {clamp}=MathUtils;
export const rewards=['shield','energy','turbo','coins'];
export const labels={shield:'无敌护盾',energy:'无限电量',turbo:'超频加速',coins:'金币雨 +500'};
export const CAR=0x0001fffd,PROTECTED=0x0001fff8,DEBRIS=0x00020002,MACHINE=0x0004ffff;
const coastCells=[65,165,255,385,460,620,740,880].map(s=>['cell',s,0]);
function coastRow(s){
  const x=roadX(s),yaw=roadYaw(s);
  return {c:new V(x,sampleWorldHeight(x,-s).height,-s),r:new V(Math.cos(yaw),0,-Math.sin(yaw))};
}
export function layout(map){
  const tower=map==='trials',coast=map==='coast',valley=map==='highland';
  const road=valley?highland.section:coast?coastRow:tower?trials.section:section;
  return (valley?highland.extras:coast?coastCells:tower?trials.extras:EXTRAS).map(([kind,s,x])=>{
    const {c,r}=road(s);
    const f=road(s+.1).c.sub(road(s-.1).c).projectOnPlane(r).normalize(),u=r.clone().cross(f);
    const q=new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(r,u,f.clone().negate()));
    const w=valley?highland.widthAt(s):coast?17:tower?trials.width(s):widthAt(s);
    const side=kind==='fan'?x:0;
    const p=valley?highland.point(s,x):c.clone().addScaledVector(r,side?side*(w/2+2):x);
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
}
export function brickPosition(o,i){
  return new V((i%4-1.5)*1.17,Math.floor(i/4)*.9+.45,0).applyQuaternion(o.q).add(o.p);
}
export function smash(arena,o,car,emit,remote=false){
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
  emit('smash',o.p);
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
      o.until=0;o.col.setEnabled(true);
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
      if((Math.abs(v)>8||car.powers.shield>now)&&touches(car,o))smash(arena,o,car,emit);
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
