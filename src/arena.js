import RAPIER from '../vendor/rapier.mjs';
import {Vector3 as V,Quaternion as Q,Matrix4} from '../vendor/three.module.min.js';
import {course,cratePositions,roadX,roadYaw,sampleWorldHeight} from './coast.js';
import {surfaces,lips,SLOPES,HAZARDS,FIXED,RAMPS,angle,swing,lateral,HAMMER_R,ROD,BRIDGES,BARRIERS,section,at,spawn,progress,widthAt} from './track.js';
import * as highland from './highland.js';
import * as trials from './trials.js';
import {installExtras,updateExtras,MACHINE} from './interactions.js';
await RAPIER.init();

export const GRAVITY=21.5, STEP=1/120;
const R=RAPIER,X=new V(1,0,0),Y=new V(0,1,0),Z=new V(0,0,1);
const rot=(axis,a)=>new Q().setFromAxisAngle(axis,a);
export const BALL_RADIUS=2.1, PLANK=[6,.48,18];
export const extents=h=>[h.half,h.kind==='arm' ? .55:h.rate?2.1:h.height/2,h.kind==='pin'?h.half:h.kind==='arm' ? .59:1.24];
// Road tangent, bank and grade, in that order. Rotation around the local
// up axis keeps even a sweeping wall on the cambered mountain road.
export function baseFrame(h){
  if(h.base)return h.base;
  const r=section(h.s),back=section(h.s-.5).c.sub(section(h.s+.5).c).projectOnPlane(r.r).normalize();
  const q=new Q().setFromRotationMatrix(new Matrix4().makeBasis(r.r,back.clone().cross(r.r),back));
  return h.base={p:r.c,q};
}
export function hazardPose(h,t){
  const {p,q:base}=baseFrame(h);
  let x=lateral(h,t),y,spin;
  if(h.kind==='hammer'){
    const a=swing(h,t);
    y=HAMMER_R-.12+ROD*(1-Math.cos(a));spin=rot(Z,a);
  }else{
    y=h.kind==='arm'?1.02:h.rate?2.04:h.height/2-.08;
    spin=rot(Y,h.kind==='arm'?angle(h,t):h.yaw||0);
  }
  return {pivot:new V(x,y,0).applyQuaternion(base).add(p),q:spin.premultiply(base)};
}
// The ramp follows the same curved road samples as the tyre rays. A single
// triangle mesh doubles as the visible surface and the fixed collider.
export const ramps=RAMPS.map(({start,s,half,height})=>{
  const v=[],ix=[];
  for(let i=0;i<=12;i++){
    const f=i/12,road=section(start+(s-start)*f),k=i*4;
    for(const side of [-1,1])for(const y of [-.16,height*f*f+.02])
      v.push(...at(road,side*half,y).toArray());
    if(i)ix.push(k-3,k-1,k+3,k-3,k+3,k+1,k-4,k-3,k+1,k-4,k+1,k,k-1,k-2,k+2,k-1,k+2,k+3);
  }
  ix.push(48,49,51,48,51,50);
  return {start,s,half,height,vertices:new Float32Array(v),indices:new Uint32Array(ix)};
});
const lanes=[-10.5,2,7,-4,10.5,-6,0,8,-8,4,-2,5.8,-7.5,3,9.5,-9.5,1,-4.5,6.5,-1,4.5,-6.5];
const near=(item,cars)=>cars.some(car=>car.pos.distanceToSquared(item.center)<360**2);
export class Arena{
  constructor(map='parkour'){
    this.map=map;this.time=0;
    const w=this.world=new R.World({x:0,y:-GRAVITY,z:0});
    w.timestep=STEP;w.maxCcdSubsteps=4;w.numSolverIterations=6;
    this.queue=new R.EventQueue(true);
    this.planks=[];this.hazards=[];this.balls=[];this.crates=[];this.pins=[];
    this.types=new Map();
    if(map==='highland'){
      this.mesh(highland.terrain());
      this.mesh(highland.rocks());
      for(const side of [-1,1]){
        const row=highland.section(1539);
        const p=highland.point(1539,9.92*side,.45);
        w.createCollider(R.ColliderDesc.cuboid(.12,.5,27).setTranslation(...p.toArray())
          .setRotation(rot(Y,-row.heading)).setFriction(.32));
      }
    }else if(map==='coast'){
      this.mesh(course());
      for(const p of cratePositions()){
        const rb=w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(...p.toArray()).setCcdEnabled(true).setSleeping(true));
        const col=w.createCollider(R.ColliderDesc.cuboid(.615,.615,.615).setMass(.86).setFriction(.37).setRestitution(.32),rb);
        const item={rb,col,kind:'box',hit:false};
        this.crates.push(item);this.types.set(col.handle,item);
      }
    }else if(map==='trials'){
      for(const data of trials.decks)this.mesh(data);
      for(const h of trials.logs){
        const row=trials.section(h.s),p=row.c.clone().addScaledVector(row.u,h.box?h.height/2:h.height-.24);
        const q=trials.rotation(row);
        const shape=h.box?R.ColliderDesc.cuboid(1.64,h.height/2,.74):
          R.ColliderDesc.cylinder(1.64,.24);
        if(!h.box)q.multiply(rot(Z,Math.PI/2));
        w.createCollider(shape.setTranslation(...p.toArray()).setRotation(q));
      }
      for(const h of [...trials.bridges,...trials.hazards]){
        const {p,q}=trials.movingPose(h,0),roll=h.axis==='roll',dynamic=roll||h.axis==='pitch';
        const rb=w.createRigidBody((dynamic?R.RigidBodyDesc.dynamic():R.RigidBodyDesc.kinematicPositionBased())
          .setTranslation(...p.toArray()).setRotation(q).setAngularDamping(1.6));
        const kind=h.kind||'bridge';
        const item={rb,trial:h,kind,center:p,axis:h.axis,q};
        let shape;
        if(h.axis){
          shape=R.ColliderDesc.cuboid(h.w/2,.24,h.length/2).setMass(24);
          if(dynamic){
            const anchor=w.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(...p.toArray()).setRotation(q));
            const joint=w.createImpulseJoint(R.JointData.revolute(new V(),new V(),roll?Z:X),anchor,rb,true);
            const limit=roll?.23:.077;
            joint.setLimits(-limit,limit);joint.configureMotorPosition(0,18,6);
            item.hinge=joint;
          }
          this.planks.push(item);
        }else{
          shape=h.kind==='hammer'?R.ColliderDesc.ball(1.26):h.kind==='slider'?R.ColliderDesc.cuboid(1,1.05,.32):
            R.ColliderDesc.cuboid(4,.2,.21);
          this.hazards.push(item);
        }
        const col=w.createCollider(shape.setFriction(.6).setRestitution(h.axis?.01:.24),rb);
        this.types.set(col.handle,item);
      }
    }else{
      for(const mesh of [...surfaces,...lips,...ramps])this.mesh(mesh);
      for(const h of FIXED){
        const {pivot,q}=hazardPose(h,0);
        const col=w.createCollider(R.ColliderDesc.cuboid(...extents(h)).setTranslation(...pivot.toArray())
          .setRotation(q).setRestitution(h.kind==='pin' ? .88:.08).setFriction(.26));
        const item={kind:h.kind,h,col};
        if(h.kind==='pin')this.pins.push(item);
        this.types.set(col.handle,item);
      }
      for(const [start,end,side] of BARRIERS){
        for(let s=start;s<end;s+=2)for(const j of [-1,1]){
          const row=section(s+1),p=at(row,side*j,-.37);
          w.createCollider(R.ColliderDesc.cuboid(.27,.73,.96).setTranslation(...p.toArray()).setRotation(rot(Y,-row.heading)));
        }
      }
      for(const h of HAZARDS){
        const {pivot,q}=hazardPose(h,0);
        const rb=w.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(...pivot.toArray()).setRotation(q));
        const hammer=h.kind==='hammer';
        const desc=hammer?R.ColliderDesc.ball(HAMMER_R):R.ColliderDesc.cuboid(...extents(h));
        if(h.armOffset)desc.setTranslation(h.armOffset,0,0);
        const col=w.createCollider(desc.setRestitution(hammer ? .57 : h.kind==='arm' ? .44:.12).setFriction(.38),rb);
        const item={rb,h,center:section(h.s).c,kind:h.kind};
        if(h.kind==='arm'){
          const hub=w.createCollider(R.ColliderDesc.cylinder(.99,1.06).setTranslation(0,-.03,0),rb);
          this.types.set(hub.handle,item);
        }
        if(hammer){
          const rod=w.createCollider(R.ColliderDesc.cylinder(ROD/2,.23).setTranslation(0,ROD/2,0),rb);
          this.types.set(rod.handle,item);
        }
        this.types.set(col.handle,item);this.hazards.push(item);
      }
      for(const {s,x,w:width,axis} of BRIDGES){
        const roll=axis==='roll';
        const row=section(s),q=rot(Y,-row.heading),p=at(row,x,-PLANK[1]);
        const anchor=w.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(...p.toArray()).setRotation(q));
        const rb=w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(...p.toArray()).setRotation(q).setAngularDamping(1.3));
        const col=w.createCollider(R.ColliderDesc.cuboid(width,PLANK[1],PLANK[2]).setMass(width*(roll?15:20)).setFriction(.72),rb);
        const hinge=w.createImpulseJoint(R.JointData.revolute(new V(),new V(),roll?Z:X),anchor,rb,true);
        const limit=roll ? .205 : .101;hinge.setLimits(-limit,limit);
        hinge.configureMotorPosition(0,7.2,3.5);
        const item={rb,hinge,axis,center:p,q,kind:'bridge'};
        this.types.set(col.handle,item);this.planks.push(item);
      }
      for(const slope of SLOPES)for(let i=0;i<slope.count;i++){
        const rb=w.createRigidBody(R.RigidBodyDesc.dynamic().setCcdEnabled(true));
        const col=w.createCollider(R.ColliderDesc.ball(BALL_RADIUS).setMass(3.85).setRestitution(.51).setFriction(.78),rb);
        const item={rb,col,i,slope,center:new V(),kind:'boulder',cycle:0};
        this.balls.push(item);this.types.set(col.handle,item);
        this.roll(item,slope.end-10-i*(slope.end-slope.s-25)/slope.count);
      }
    }
    this.objects=[...this.planks,...this.hazards,...this.balls];
    for(const o of this.objects){
      if(o.kind!=='bridge')for(let i=0;i<o.rb.numColliders();i++)o.rb.collider(i).setCollisionGroups(MACHINE);
      // Keep both joint endpoints registered. Removing only the dynamic
      // endpoint at the activation boundary can invalidate a Rapier island.
      if(o.trial&&o.hinge)o.rb.sleep();else o.rb.setEnabled(false);
    }
    for(const [id,item] of this.types)if(item.h&&!item.rb)w.getCollider(id).setCollisionGroups(MACHINE);
    installExtras(this);
    w.step();
  }
  mesh({vertices,indices}){
    this.world.createCollider(R.ColliderDesc.trimesh(vertices,indices,R.TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED).setFriction(.68));
  }
  roll(item,s=item.slope.end-5,cars=[]){
    const {rb,i}=item;
    if(item.cycle)s-=((i*23+item.cycle*17)%(item.until?13:103));
    const row=section(s);
    let lane=lanes[(i+7*item.cycle++)%lanes.length];
    // Do not respawn on top of a driver cresting the hill.
    for(let j=0;j<lanes.length&&(cars.some(c=>c.pos.distanceToSquared(at(row,lane,2))<8**2)||
      this.balls.some(b=>b!==item&&!b.until&&b.slope===item.slope&&Math.abs(s-b.station)<6&&b.center.distanceToSquared(at(row,lane,2))<5**2));j++)
      lane=lanes[(i+7*item.cycle+j)%lanes.length];
    item.center.copy(at(row,lane,BALL_RADIUS+.25+(i%3)*.55));
    item.hp=item.maxHp;item.until=0;
    rb.setTranslation(item.center,true);
    rb.setLinvel(row.f.clone().multiplyScalar(-(item.slope.count===22?18:13)-(i%7)*.87).addScaledVector(row.r,(i%5-2)*.94),true);
    rb.setAngvel(row.r.clone().multiplyScalar(-5-i*.2),true);
    item.station=s;
  }
  beforeStep(cars){
    this.time+=STEP;this.drivers=cars;updateExtras(this,cars);
    for(const item of this.objects){
      const {rb,h,slope}=item;
      if(slope&&this.replica){
        if(item.active&&!item.until&&item.velocity){
          item.center.addScaledVector(item.velocity,STEP);
          rb.setNextKinematicTranslation(item.center);
        }
        continue;
      }
      if(slope&&item.until){
        if(this.time+1e-8<item.until)continue;
        this.roll(item,undefined,cars);
        item.col.setEnabled(true);
      }
      if(item.outUntil){
        if(this.time<item.outUntil)continue;
        item.outUntil=0;rb.setBodyType(R.RigidBodyType.KinematicPositionBased,true);
        rb.setEnabled(false);item.active=false;
      }
      if(slope&&item.active)item.center.copy(rb.translation());
      const enabled=near(item,cars);
      const waking=enabled&&!item.active;
      if(!!item.active!==enabled){
        if(item.trial&&item.hinge){
          if(enabled)rb.wakeUp();else rb.sleep();
        }else rb.setEnabled(enabled);
        item.active=enabled;
        if(enabled&&h){
          // Avoid a swept contact across the entire swing on reactivation.
          const {pivot,q}=hazardPose(h,this.time);
          rb.setTranslation(pivot,false);rb.setRotation(q,false);
        }
      }
      if(!enabled)continue;
      if(item.trial&&!item.hinge){
        const {p,q}=trials.movingPose(item.trial,this.time);
        if(waking){rb.setTranslation(p,false);rb.setRotation(q,false);}
        rb.setNextKinematicTranslation(p);rb.setNextKinematicRotation(q);
      }else if(h){
        const {pivot,q}=hazardPose(h,this.time);
        rb.setNextKinematicRotation(q);rb.setNextKinematicTranslation(pivot);
      }else if(slope){
        // Reproject along the local bend. A single tangent at the foot of
        // the hill would retire balls still travelling on the uphill S.
        item.station=progress(item.center,item.station);
        const row=section(item.station),d=item.center.clone().sub(row.c);
        if(item.station<slope.s-9||item.station>slope.end+5||d.dot(row.u)<-2||
          Math.abs(d.dot(row.r))>widthAt(row.s)/2+BALL_RADIUS||rb.isSleeping()){
          this.roll(item,undefined,cars);
          // The top of the hill can be outside the active radius even
          // though the old downhill position was still in range.
          if(!near(item,cars)){rb.setEnabled(false);item.active=false;}
        }
      }else{
        rb.resetForces(false);rb.resetTorques(false);
      }
    }
  }
  start(cp){
    if(this.map==='highland')return highland.spawn(cp);
    if(this.map==='trials')return trials.spawn(cp);
    if(this.map==='parkour')return spawn(cp);
    const s=cp===300?281:cp===500?485:cp,x=roadX(s);
    return {pos:new V(x,sampleWorldHeight(x,-s).height,-s),angle:roadYaw(s)};
  }
  free(){this.queue.free();this.world.free();}
}
