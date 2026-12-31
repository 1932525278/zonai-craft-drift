import RAPIER from '../vendor/rapier.mjs';
import {Vector3 as V,Quaternion as Q} from '../vendor/three.module.min.js';
import {course,cratePositions,roadX,roadYaw,sampleWorldHeight} from './coast.js';
import {surfaces,lip,HAZARDS,BRIDGES,BARRIERS,section,at,spawn} from './track.js';
await RAPIER.init();

export const GRAVITY=21.5, STEP=1/120;
const R=RAPIER,X=new V(1,0,0),Y=new V(0,1,0),Z=new V(0,0,1);
const rot=(axis,a)=>new Q().setFromAxisAngle(axis,a);
export const BALL_RADIUS=1.86, PLANK=[8,.48,18], ARM=[9,.57,.58];
export function hazardPose(h,t){
  const pivot=at(section(h.s),h.x,h.x?1.04:11.25);
  const q=h.x?rot(Y,t*h.rate+.46):rot(Z,1.18*Math.sin(t*h.rate));
  if(!h.x)pivot.add(new V(0,-9.05,0).applyQuaternion(q));
  return {pivot,q};
}
const lanes=[-7,2,5,-3,3,-8,0];
const rampMin=section(624).c.x,rampMax=section(760).c.x;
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
        const col=w.createCollider(R.ColliderDesc.cuboid(.615,.615,.615).setMass(.86).setFriction(.67).setRestitution(.22),rb);
        const item={rb,kind:'box',hit:false};
        this.crates.push(item);this.types.set(col.handle,item);
      }
    }else{
      for(const mesh of [...surfaces,lip])this.mesh(mesh);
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
        const item={rb,h,kind:h.x?'arm':'hammer'};
        this.types.set(col.handle,item);this.hazards.push(item);
      }
      for(const s of BRIDGES){
        const p=section(s).c;p.y-=PLANK[1];
        const anchor=w.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(...p.toArray()));
        const rb=w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(...p.toArray()).setAngularDamping(.44));
        const col=w.createCollider(R.ColliderDesc.cuboid(...PLANK).setMass(132).setFriction(.72),rb);
        const hinge=w.createImpulseJoint(R.JointData.revolute(new V(),new V(),X),anchor,rb,true);
        hinge.setLimits(-.127,.127);
        hinge.configureMotorPosition(0,3.6,2.6);
        const item={rb,hinge,kind:'bridge'};
        this.types.set(col.handle,item);this.planks.push(item);
      }
      for(let i=0;i<lanes.length;i++){
        const rb=w.createRigidBody(R.RigidBodyDesc.dynamic().setCcdEnabled(true));
        const col=w.createCollider(R.ColliderDesc.ball(BALL_RADIUS).setMass(36).setRestitution(.38).setFriction(.78),rb);
        const item={rb,i,kind:'boulder',cycle:0};
        this.balls.push(item);this.types.set(col.handle,item);
        this.roll(item,745-i*14);
      }
    }
    w.step();
  }
  mesh({vertices,indices}){
    this.world.createCollider(R.ColliderDesc.trimesh(vertices,indices,R.TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED).setFriction(.68));
  }
  roll(item,s=747){
    const {rb,i}=item;
    const lane=lanes[(i+2*item.cycle++)%7];
    rb.setTranslation(at(section(s),lane,BALL_RADIUS+.25+(i%3)*.55),true);
    rb.setLinvel(new V(-10-i*.78,0,lane>4?-.65:(i%3-1)*1.1),true);
    rb.setAngvel(new V(0,0,5+i*.3),true);
  }
  beforeStep(){
    this.time+=STEP;
    for(const {rb,h} of this.hazards){
      const {pivot,q}=hazardPose(h,this.time);
      rb.setNextKinematicRotation(q);
      rb.setNextKinematicTranslation(pivot);
    }
    for(const {rb} of this.planks){
      rb.resetForces(false);rb.resetTorques(false);
    }
    for(const item of this.balls){
      const p=item.rb.translation();
      if(p.x<rampMin||p.x>rampMax||p.y<62)this.roll(item);
    }
  }
  start(cp){
    if(this.map==='parkour')return spawn(cp);
    const s=cp===300?281:cp===500?485:cp,x=roadX(s);
    return {pos:new V(x,sampleWorldHeight(x,-s).height,-s),angle:roadYaw(s)};
  }
  free(){this.queue.free();this.world.free();}
}
