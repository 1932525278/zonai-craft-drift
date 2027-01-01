import RAPIER from '../vendor/rapier.mjs';
import {Vector3 as V,Quaternion as Q} from '../vendor/three.module.min.js';
import {course,cratePositions,roadX,roadYaw,sampleWorldHeight} from './coast.js';
import {surfaces,lips,SLOPES,HAZARDS,BRIDGES,BARRIERS,section,at,spawn} from './track.js';
await RAPIER.init();

export const GRAVITY=21.5, STEP=1/120;
const R=RAPIER,X=new V(1,0,0),Y=new V(0,1,0),Z=new V(0,0,1);
const rot=(axis,a)=>new Q().setFromAxisAngle(axis,a);
export const BALL_RADIUS=1.86, PLANK=[10,.48,18], ARM=[12,.57,.58];
export function hazardPose(h,t){
  const pivot=at(section(h.s),h.x,h.x?1.04:11.25);
  const q=h.x?rot(Y,t*h.rate+.46):rot(Z,1.18*Math.sin(t*h.rate));
  if(!h.x)pivot.add(new V(0,-9.05,0).applyQuaternion(q));
  return {pivot,q};
}
const lanes=[-12,2,8,-5,5,-9,0,12,-2,9,-6];
const near=(item,cars)=>cars.some(car=>car.pos.distanceToSquared(item.center)<360**2);
export class Arena{
  constructor(map='parkour'){
    this.map=map;this.time=0;
    const w=this.world=new R.World({x:0,y:-GRAVITY,z:0});
    w.timestep=STEP;w.maxCcdSubsteps=4;w.numSolverIterations=6;
    this.queue=new R.EventQueue(true);
    this.planks=[];this.hazards=[];this.balls=[];this.crates=[];
    this.types=new Map();
    if(map==='coast'){
      this.mesh(course());
      for(const p of cratePositions()){
        const rb=w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(...p.toArray()).setCcdEnabled(true).setSleeping(true));
        const col=w.createCollider(R.ColliderDesc.cuboid(.615,.615,.615).setMass(.86).setFriction(.37).setRestitution(.32),rb);
        const item={rb,kind:'box',hit:false};
        this.crates.push(item);this.types.set(col.handle,item);
      }
    }else{
      for(const mesh of [...surfaces,...lips])this.mesh(mesh);
      for(const [start,end,side] of BARRIERS){
        for(let s=start;s<end;s+=2)for(const j of [-1,1]){
          const row=section(s+1),p=at(row,side*j,-.37);
          w.createCollider(R.ColliderDesc.cuboid(.27,.73,.96).setTranslation(...p.toArray()).setRotation(rot(Y,-row.heading)));
        }
      }
      for(const h of HAZARDS){
        const {pivot,q}=hazardPose(h,0);
        const rb=w.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(...pivot.toArray()).setRotation(q));
        const desc=h.x?R.ColliderDesc.cuboid(...ARM):R.ColliderDesc.ball(2.18);
        const col=w.createCollider(desc.setRestitution(.48).setFriction(.66),rb);
        const item={rb,h,center:section(h.s).c,kind:h.x?'arm':'hammer'};
        this.types.set(col.handle,item);this.hazards.push(item);
      }
      for(const {s,x,w:width} of BRIDGES){
        const p=at(section(s),x);p.y-=PLANK[1];
        const anchor=w.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(...p.toArray()));
        const rb=w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(...p.toArray()).setAngularDamping(.44));
        const col=w.createCollider(R.ColliderDesc.cuboid(width,PLANK[1],PLANK[2]).setMass(width*14).setFriction(.72),rb);
        const hinge=w.createImpulseJoint(R.JointData.revolute(new V(),new V(),X),anchor,rb,true);
        hinge.setLimits(-.127,.127);
        hinge.configureMotorPosition(0,3.6,2.6);
        const item={rb,hinge,center:p,kind:'bridge'};
        this.types.set(col.handle,item);this.planks.push(item);
      }
      for(const slope of SLOPES)for(let i=0;i<slope.count;i++){
        const rb=w.createRigidBody(R.RigidBodyDesc.dynamic().setCcdEnabled(true));
        const col=w.createCollider(R.ColliderDesc.ball(BALL_RADIUS).setMass(36).setRestitution(.38).setFriction(.78),rb);
        const item={rb,i,slope,center:new V(),kind:'boulder',cycle:0};
        this.balls.push(item);this.types.set(col.handle,item);
        this.roll(item,slope.end-10-i*(slope.end-slope.s-25)/slope.count);
      }
    }
    this.objects=[...this.planks,...this.hazards,...this.balls];
    for(const o of this.objects)o.rb.setEnabled(false);
    w.step();
  }
  mesh({vertices,indices}){
    this.world.createCollider(R.ColliderDesc.trimesh(vertices,indices,R.TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED).setFriction(.68));
  }
  roll(item,s=item.slope.end-5){
    const {rb,i}=item;
    const lane=lanes[(i+2*item.cycle++)%lanes.length],row=section(s);
    item.center.copy(at(row,lane,BALL_RADIUS+.25+(i%3)*.55));
    rb.setTranslation(item.center,true);
    rb.setLinvel(row.f.clone().multiplyScalar(-10-i*.48).addScaledVector(row.r,(i%3-1)*.42),true);
    rb.setAngvel(row.r.clone().multiplyScalar(-5-i*.2),true);
    item.station=s;
  }
  beforeStep(cars){
    this.time+=STEP;
    for(const item of this.objects){
      const {rb,h,slope}=item;
      if(slope&&item.active)item.center.copy(rb.translation());
      const enabled=near(item,cars);
      if(!!item.active!==enabled){
        rb.setEnabled(enabled);item.active=enabled;
        if(enabled&&h){
          // Avoid a swept contact across the entire swing on reactivation.
          const {pivot,q}=hazardPose(h,this.time);
          rb.setTranslation(pivot,false);rb.setRotation(q,false);
        }
      }
      if(!enabled)continue;
      if(h){
        const {pivot,q}=hazardPose(h,this.time);
        rb.setNextKinematicRotation(q);rb.setNextKinematicTranslation(pivot);
      }else if(slope){
        const row=slope.frame??=section(slope.s),d=item.center.clone().sub(row.c);
        item.station=slope.s+d.dot(row.f);
        if(item.station<slope.s-9||item.station>slope.end+5||item.center.y<row.c.y-8||Math.abs(d.dot(row.r))>22)this.roll(item);
      }else{
        rb.resetForces(false);rb.resetTorques(false);
      }
    }
  }
  start(cp){
    if(this.map==='parkour')return spawn(cp);
    const s=cp===300?281:cp===500?485:cp,x=roadX(s);
    return {pos:new V(x,sampleWorldHeight(x,-s).height,-s),angle:roadYaw(s)};
  }
  free(){this.queue.free();this.world.free();}
}
