import {Vector3 as V,MathUtils} from '../vendor/three.module.min.js';
import {PARTS,Y,yaw} from './parts.js';
import {GRAVITY} from './arena.js';

const {clamp,smoothstep,DEG2RAD:rad}=MathUtils;
// Effective air density and exposed fractions suit the lightweight grid parts.
// Horizontal stabilizer and main foil use the same lift slope.
const RHO=.4,INCIDENCE=3.8*rad,TRIM=-.35*rad,SPOILER_TRIM=-2.2*rad,DIHEDRAL=.18;
const chord=p=>new V(0,0,-1).applyAxisAngle(Y,yaw(p));
const span=p=>new V(1,0,0).applyAxisAngle(Y,yaw(p));
export function aeroBalance(plan,center){
  const seat=plan.find(p=>p.type==='seat');
  const f=chord(seat),r=span(seat),col=new V();
  const tailless=!plan.some(p=>p.type==='fin');
  let area=0,wings=0,fins=0;
  for(const p of plan){
    const spec=PARTS[p.type];
    if(!spec.area)continue;
    const weight=spec.area*Math.abs(chord(p).dot(f));
    if(p.type==='wing')wings++;else fins++;
    col.addScaledVector(new V(p.x,p.y+(p.type==='fin' ? .39:0),p.z),weight);
    if(tailless)col.addScaledVector(chord(p),-.29*weight);
    area+=weight;
  }
  if(!wings&&!fins)return {col:null,wings,fins,aeroAdvice:''};
  const crossed=area<1e-5;
  if(crossed){
    for(const p of plan)if(PARTS[p.type].area)col.add(p);
    col.divideScalar(wings+fins);
  }else col.divideScalar(area);
  const offset=col.clone().sub(center),aft=-offset.dot(f),bias=offset.dot(r);
  const aeroAdvice=crossed?'翼面横置 · 旋转至朝前':
    Math.abs(bias)>.32?(bias>0?'右翼升力大 · 起飞左滚':'左翼升力大 · 起飞右滚'):
    aft<-.05?'升力偏前 · 后移尾翼防失速':!wings?'高速压地 · 加机翼可滑翔':
    aft>1?'升力偏后 · 前移主翼防栽头':!fins?'缺少尾翼 · 注意侧滑':
    aft<.06?'配平偏中 · 建议后移尾翼':'气动稳定 · 适合长距滑翔';
  return {col,wings,fins,aeroAdvice};
}

// Reusable scratch for the hot loop. Rapier consumes the components immediately.
const centerOfFoil=new V(),point=new V(),velocity=new V(),force=new V(),fwd=new V(),right=new V();
export function aeroNode(p){
  const [x,y,z]=PARTS[p.type].size;
  const exposure=p.type==='balloon' ? .046:.021;
  return {chord:chord(p),span:span(p),area:new V(y*z,x*z,x*y).multiplyScalar(exposure),
    deflection:[0,0],rudder:0};
}

// Angle is signed, in radians. Realistic finite-span glider wings stall around
// 15.5° with authentic induced drag; tails/spoilers retain attached flow longer
// (21°+) so a stalled wing naturally pitches nose-down to recover airspeed.
export function coefficients(alpha,out={},wing=false){
  const start=wing?15.5:18,end=wing?23.5:27;
  const sep=smoothstep(Math.abs(alpha)/rad,start,end);
  const slope=wing?2.65:4.9,limit=wing?.29:.33;
  const cl=slope*clamp(alpha,-limit,limit)*(1-sep)+(wing?.28:.39)*Math.sin(2*alpha)*sep;
  out.cl=cl;
  out.cd=(wing?.020:.011)+(wing?.105:.036)*cl*cl+sep*((wing?.34:.27)+(wing?1.2:1.16)*Math.sin(alpha)**2);
  out.separation=sep;
  return out;
}
const curve={};
function foil(car,n,normal,area,incidence,primary,dihedral=0,wingPolar=false){
  const v=velocity.copy(car.rb.velocityAtPoint(point));
  if(car.wind)v.sub(car.wind);
  const u=v.dot(fwd),w=v.dot(normal),speed=Math.hypot(u,w);
  if(speed<1e-5)return;
  const slip=dihedral?dihedral*v.dot(car.right)/Math.max(8,speed):0;
  const alpha=Math.atan2(-w,u)+incidence+slip;
  const {cl,cd,separation}=coefficients(alpha,curve,wingPolar);
  const q=.5*RHO*speed*speed*area;
  // Rotate the projected flow by 90° for lift. Drag opposes the flow, even
  // during reverse flight. The normal and chord components are both applied.
  const buffet=separation*.035*Math.sin(74*car.arena.time+1.7*n.index);
  const lift=q*(cl+buffet),drag=q*cd;
  force.copy(normal).multiplyScalar((lift*u-drag*w)/speed)
    .addScaledVector(fwd,(-lift*w-drag*u)/speed);
  car.rb.addForceAtPoint(force,point,true);
  if(normal===car.up){
    car.aeroLift+=lift*u/speed;
    car.aeroDrag+=drag;
    if(primary){
      car.aoa+=alpha*area;
      car.sampleArea+=area;
      car.stall=Math.max(car.stall,separation);
    }
  }
}

function surfaces(car,n,flight,pitch,roll,prevAoa){
  const {p,aero:a,world}=n,{area,span:width}=PARTS[p.type];
  const tail=p.type==='fin',alignment=fwd.dot(car.forward);
  // A reversed T-tail exposes the other edge and runs more negative trim.
  // Flip both surface axes to keep rudder response in the pilot's frame.
  const reversed=tail&&alignment<-.5;
  if(reversed){fwd.negate();right.negate();}
  const forward=reversed?-alignment:alignment;
  const gain=flight*clamp(2304/Math.max(1,car.speed**2),.24,1);
  const glider=car.wings>0;
  // Allow full nose-up pull so slow or greedy climbs can genuinely reach stall;
  // keep soft deep-dive cushion so nose-down never flips past vertical.
  const pullFade=glider&&pitch<0?1-.62*smoothstep(-car.forward.y,.55,.82):1;
  // Taper further into-the-bank aileron deflection near the commanded bank
  // angle while keeping full opposite authority to roll wings level.
  const bankSign=glider?Math.sign(roll)*(-car.right.y):0;
  const bankCap=Math.abs(roll)*.62;
  const bankFade=bankSign>0?1-.88*smoothstep(bankSign,bankCap*.55,bankCap+.14):1;
  const center=centerOfFoil.copy(world).addScaledVector(car.up,tail ? .39:0);
  for(let i=0;i<2;i++){
    point.copy(center).addScaledVector(right,(i-.5)*width*.5);
    const arm=force.copy(point).sub(car.pos).dot(car.right);
    // The ground setting feathers the main planes and deploys the spoiler.
    // A tailless wing uses both elevons together at the trailing edge.
    const mix=tail?(car.wings?0:.8):1;
    const bank=-roll*bankFade*clamp(arm*1.7,-1,1)*mix*gain*(glider?.072:.064);
    const elevGain=tail?(glider?(pitch<0?.205:.182):.245):car.fins?0:.13;
    const elevator=-pitch*pullFade*gain*elevGain*forward;
    const local=velocity.copy(car.rb.velocityAtPoint(point));
    if(car.wind)local.sub(car.wind);
    const flow=Math.atan2(-local.dot(car.up),Math.max(8,Math.abs(local.dot(fwd))));
    // Above rated wheel speed, unload the spoiler progressively as the
    // dampers approach their bump stops. The pilot retains full air trim.
    const target=tail?(reversed?-.155:-.111)*(1-car.spoilerRelief):-.014;
    const incidence=(tail?(glider?TRIM:SPOILER_TRIM):INCIDENCE)*forward;
    const ground=clamp(target-incidence-flow,-.42,.42)*(1-flight);
    const flap=bank+elevator+ground;
    a.deflection[i]=(reversed?-1:1)*flap*1.72;
    if(!tail&&!car.fins)point.addScaledVector(fwd,-.29);
    const dihedral=!tail&&flight>0?DIHEDRAL*clamp(arm*.8,-1,1)*flight:0;
    foil(car,n,car.up,area*.5,incidence+flap,!tail||!car.wings,dihedral,!tail&&flight>0);
  }
  if(tail){
    point.copy(world);
    // Coordinate slight turn-into-bank yaw with gentle rudder authority.
    const bankYaw=glider?clamp(car.right.y,-.75,.75)*.045:0;
    a.rudder=glider?clamp((-roll*.062+bankYaw)*gain*forward,-.11,.11):-roll*gain*.075*forward;
    foil(car,n,right,1.38,a.rudder,false);
  }
}

export function aerodynamics(car,input){
  const prevAoa=car.aoa||0;
  car.aoa=car.stall=car.aeroLift=car.aeroDrag=car.sampleArea=0;
  car.spoilerRelief=0;
  if(car.fins&&car.contacts&&car.speed>car.wheelSpeed){
    let travel=0;
    for(const n of car.tires)travel=Math.max(travel,n.compression/n.stroke);
    car.spoilerRelief=smoothstep(car.speed,car.wheelSpeed,car.wheelSpeed+14)*smoothstep(travel,.6,.85);
  }
  const glider=car.wings>0;
  const flight=car.contacts?0:smoothstep(car.air,0,glider?.26:.15);
  const pitch=input.pitch??(input.throttle<0?1:input.throttle>0?(glider?-.08:-.19)*smoothstep(car.air,.35,.67):0);
  for(const n of car.nodes){
    const {aero:a,p,world}=n;
    fwd.copy(a.chord).applyQuaternion(car.q);
    right.copy(a.span).applyQuaternion(car.q);
    point.copy(world);
    if(n.wheel)point.addScaledVector(car.up,n.travel);
    if(p.type==='balloon')point.addScaledVector(car.up,.475);
    const v=velocity.copy(car.rb.velocityAtPoint(point));
    if(car.wind)v.sub(car.wind);
    const projected=a.area.x*Math.abs(v.dot(right))+a.area.y*Math.abs(v.dot(car.up))+a.area.z*Math.abs(v.dot(fwd));
    const exposed=p.type==='balloon'&&!car.inflated ? .52 : 1;
    force.copy(v).multiplyScalar(-.5*RHO*projected*exposed);
    // The turbine jet hits the unshielded side area, including the exposed
    // wing edges and inflated envelope. Apply pressure at each part's centre.
    if(car.wind?.lengthSq()){
      const lateral=car.wind.dot(right),[x,y,z]=PARTS[p.type].size;
      const area=y*z*.32+(PARTS[p.type].area||0)*.36+(p.type==='balloon'&&car.inflated?1.35:0);
      force.addScaledVector(right,.5*RHO*area*lateral*Math.abs(lateral)*exposed)
        .addScaledVector(car.up,.5*RHO*Math.abs(lateral)*car.wind.dot(car.up)*(x*z+(PARTS[p.type].area||0)));
    }
    // An exposed frame floor is a shallow diffuser in ground effect.
    if(p.type==='frame'&&car.wheels&&car.contacts)
      force.addScaledVector(car.up,-.012*v.dot(fwd)**2);
    car.rb.addForceAtPoint(force,point,true);
    if(PARTS[p.type].area)surfaces(car,n,flight,pitch,car.steer,prevAoa);
  }
  // Natural aerodynamic rate damping for winged airframes proportional to airflow speed.
  if(flight>0&&glider){
    const qRate=flight*RHO*Math.min(car.speed,65);
    const wingA=car.wings*PARTS.wing.area,finA=car.fins*PARTS.fin.area;
    const dampRoll=-car.omega.dot(car.forward)*qRate*(wingA*.30+finA*.12);
    const dampPitch=-car.omega.dot(car.right)*qRate*(finA*.62+wingA*.18);
    const dampYaw=-car.omega.dot(car.up)*qRate*(finA*.65+wingA*.12);
    force.copy(car.forward).multiplyScalar(dampRoll)
      .addScaledVector(car.right,dampPitch)
      .addScaledVector(car.up,dampYaw);
    car.rb.addTorque(force,true);
  }
  car.aoa/=rad*(car.sampleArea||1);
  car.liftRatio=car.aeroLift/(car.mass*GRAVITY);
}
