import * as THREE from '../vendor/three.module.min.js';
import { PARTS,makePart,makeCar,displayCar,displayWheel,disposeTree,overlap,inGrid,exhaust,yaw,Y,wheelInfo,isAimed,aimQuaternion,aimForward } from './parts.js';
import { part,copyPlan,PRESETS } from './presets.js';
import {workshopRolls} from './randomizer.js';
import { measure } from './physics.js';

const clamp=THREE.MathUtils.clamp;
const v=(x,y,z)=>new THREE.Vector3(x,y,z);
const directional=p=>isAimed(p)||PARTS[p.type].wheel||['thruster','seat','bumper','fin','wing'].includes(p.type);
// Sample yaw and elevation on the same local -Z sphere as the gimbals.
// The four boundary curves fan back to the socket, closing the wedge.
function sector({weapon,aimHalfRad,aimVHalfRad,halfRad,vHalfRad,range}){
  const h=weapon?aimHalfRad:halfRad,p=weapon?aimVHalfRad:vHalfRad;
  const root=new THREE.Group(),r=2.6*range/95+.65,steps=40,stride=steps+1;
  const points=[],faces=[],sides=[],lines=[];
  const at=(i,j)=>j*stride+i;
  for(let j=0;j<=steps;j++){
    const el=p*(2*j/steps-1),horizontal=r*Math.cos(el);
    for(let i=0;i<=steps;i++){
      const az=h*(2*i/steps-1),k=at(i,j);
      points.push(v(-horizontal*Math.sin(az),r*Math.sin(el),-horizontal*Math.cos(az)));
      if(i&&j)faces.push(k-stride-1,k-stride,k,k-stride-1,k,k-1);
    }
  }
  const origin=points.length;
  points.push(v(0,0,0));
  for(const edge of [i=>at(i,0),i=>at(steps,i),i=>at(steps-i,steps),i=>at(0,steps-i)]){
    lines.push(points[origin],points[edge(0)]);
    for(let i=1;i<=steps;i++){
      sides.push(origin,edge(i),edge(i-1));
      lines.push(points[edge(i-1)],points[edge(i)]);
    }
  }
  const shell=new THREE.BufferGeometry().setFromPoints(points).setIndex([...faces,...sides]);
  // Both angular lengths are measured from the central ray to the rim.
  shell.parameters={radius:r,thetaLength:h,hHalfRad:h,vHalfRad:p};
  const glass={transparent:true,depthWrite:false,depthTest:false,toneMapped:false};
  const mat=new THREE.MeshBasicMaterial({...glass,color:weapon?0xffa214:0x19ffd1,
    opacity:weapon?.23:.19,side:THREE.DoubleSide});
  const cap=new THREE.Mesh(shell,mat);
  root.add(cap);
  const outline=new THREE.LineBasicMaterial({...glass,color:weapon?0xffcc56:0x55ffdc,opacity:.95});
  const edges=new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lines),outline);
  edges.renderOrder=2;root.add(edges);
  // Solid light cores remain visible on both bright sky and dark bodywork.
  for(const axis of [i=>at(i,steps/2),i=>at(steps/2,i)]){
    const arc=new THREE.CatmullRomCurve3(Array.from({length:stride},(_,i)=>points[axis(i)]));
    for(const halo of [true,false]){
      const color=halo?(weapon?0xd86600:0x007565):(weapon?0xfff1a5:0xc2fff0);
      const tube=new THREE.Mesh(new THREE.TubeGeometry(arc,steps,halo?.047:.022,6),
        new THREE.MeshBasicMaterial({...glass,color,opacity:halo?.52:1}));
      tube.renderOrder=halo?3:4;root.add(tube);
    }
  }
  return root;
}
export class Builder{
  constructor(scene,camera,canvas,plan,change,notify,showAim=()=>{}){
    Object.assign(this,{scene,camera,canvas,plan,change,notify,showAim});
    this.roll=workshopRolls();
    this.history=[];this.type='frame';this.rot=0;this.pitch=0;this.aimPitch=0;this.tool='place';
    this.root=new THREE.Group();scene.add(this.root);this.root.visible=false;
    this.ray=new THREE.Raycaster();this.pointer=new THREE.Vector2();
    this.angle=.72;this.tilt=.57;this.zoom=1;
    this.box=new THREE.BoxGeometry();this.mat=new THREE.MeshBasicMaterial();
    this.map=new THREE.Group();this.base=new THREE.Mesh(new THREE.PlaneGeometry(7,9),this.mat);
    this.base.rotation.x=-Math.PI/2;this.base.position.y=.04;
    this.grid();
    this.arrow=new THREE.ArrowHelper(v(0,0,-1),v(0,.08,-3.34),1.58,0xffb91a,.56,.67);
    this.root.add(this.arrow);
    this.cursor=new THREE.ArrowHelper(Y,v(0,0,0),1.27,0x00ffd5,.37,.31);
    // A dark border keeps the axis legible against the translucent search volume.
    const stem=new THREE.CylinderGeometry(1,1,1,8).translate(0,.5,0);
    const shaft=new THREE.Mesh(stem,this.cursor.line.material.clone());
    shaft.scale.set(.026,1,.026);
    const outline=new THREE.MeshBasicMaterial({color:0x094947,side:THREE.BackSide});
    const rim=new THREE.Mesh(stem,outline);
    rim.scale.set(.041,1,.041);this.cursor.line.add(rim,shaft);
    const headRim=new THREE.Mesh(this.cursor.cone.geometry,outline);
    headRim.scale.set(1.22,1.08,1.22);headRim.position.y=.04;this.cursor.cone.add(headRim);
    this.shaft=shaft;
    this.root.add(this.cursor);
    this.cursor.traverse(o=>{
      if(o.material){o.material.depthTest=false;o.material.transparent=true;o.material.depthWrite=false;o.renderOrder=o.material===outline?6:7;}
    });
    this.outline=new THREE.LineSegments(new THREE.EdgesGeometry(this.box),new THREE.LineBasicMaterial({color:0xff4938,depthTest:false,transparent:true}));
    this.outline.renderOrder=5;this.root.add(this.outline);
    this.pointers=new Map();
    this.sectors=new Map();
    this.bind();
  }
  grid(){
    const plate=new THREE.Mesh(new THREE.PlaneGeometry(7,9),new THREE.MeshBasicMaterial({color:0x076a64,transparent:true,opacity : 0.42}));
    plate.rotation.x=-Math.PI/2;plate.position.y=.032;this.root.add(plate);
    const points=[];
    for(let x=-3.5;x<=3.5;x++) points.push(v(x,.041,-4.5),v(x,.041,4.5));
    for(let z=-4.5;z<=4.5;z++) points.push(v(-3.5,.041,z),v(3.5,.041,z));
    const lines=new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points),
      new THREE.LineBasicMaterial({color:0xdbfff4,transparent:true,opacity : 0.81}));
    this.root.add(lines);
    const marker=color=>{
      const orb=new THREE.Mesh(new THREE.SphereGeometry(.091,18,12),
        new THREE.MeshBasicMaterial({color,transparent:true,depthTest:false,depthWrite:false}));
      const edge=new THREE.Mesh(new THREE.SphereGeometry(.119,18,12),
        new THREE.MeshBasicMaterial({color:0x073f40,side:THREE.BackSide,transparent:true,depthTest:false,depthWrite:false}));
      edge.renderOrder=3;orb.renderOrder=4;orb.add(edge);this.root.add(orb);return orb;
    };
    this.dot=marker(0xffc329);this.col=marker(0x37fbff);
  }
  enter(plan=this.plan){
    this.tool='place';
    const different=JSON.stringify(this.plan)!==JSON.stringify(plan);
    if(different){
      this.history.push(this.plan);
      if(this.history.length>60)this.history.shift();
      this.plan=copyPlan(plan);
    }
    this.root.visible=true;this.rebuild(false);this.preview();this.cameraView();
  }
  leave(){
    this.inspectType=null;
    this.root.visible=false;this.pointers.clear();this.hide();
    if(this.car) disposeTree(this.car);
    if(this.ghost) disposeTree(this.ghost);
    this.ghost=this.car=null;this.map.clear();this.lastPointer=null;
  }
  rebuild(changed=true){
    if(this.car) disposeTree(this.car);
    this.car=makeCar(this.plan);displayCar(this.car,this.plan,.04);this.root.add(this.car);
    const lift=this.car.position.y;
    this.map.clear();
    for(const [i,p] of this.plan.entries()){
      const proxy=new THREE.Mesh(this.box,this.mat);
      const spec=PARTS[p.type],height=p.type==='balloon'?2:1;
      proxy.position.set(p.x,p.y+lift+(height-1)/2,p.z);
      proxy.scale.set(.998,height-.002,.998);proxy.userData.index=i;
      if(spec.wheel){
        proxy.position.y+=this.car.children[i].userData.steer.position.y;
        const diameter=spec.radius*2;
        proxy.scale.set(p.rot%2?diameter:spec.width,diameter,p.rot%2?spec.width:diameter);
      }
      this.map.add(proxy);
    }
    this.map.updateMatrixWorld(true);this.base.updateMatrixWorld(true);
    const {center,col}=measure(this.plan);
    this.col.visible=!!col;
    if(col){this.col.position.copy(col);this.col.position.y+=lift;}
    this.dot.position.copy(center);this.dot.position.y+=lift;
    const dir=v(0,0,-1).applyAxisAngle(Y,yaw(this.plan.find(p=>p.type==='seat')));
    this.arrow.setDirection(dir);
    this.arrow.position.copy(dir).multiplyScalar(Math.abs(dir.z)>0.5?3.25:2.4);this.arrow.position.y=.07;
    this.hide();this.change(this,changed);this.cameraView();
  }
  get canPitch(){
    return this.tool==='place'&&(this.type==='thruster'||isAimed(this));
  }
  placement(type=this.type){
    const pitch=type==='thruster'?this.pitch:isAimed({type})?this.aimPitch:0;
    return part(type,0,0,0,this.rot,pitch);
  }
  preview(){
    if(this.ghost) disposeTree(this.ghost);
    const p=this.placement();
    this.ghost=makePart(p);
    this.ghostDepth=PARTS[p.type].wheel?displayWheel(this.ghost.userData,PARTS[p.type]):0;
    if(p.type==='battery'&&this.plan.some(k=>k.type==='moto_wheel')&&this.plan.every(k=>!k.x))
      this.ghost.scale.set(.72,.95,.8);
    this.ghost.traverse(obj=>{
      if(!obj.material)return;
      obj.castShadow=obj.receiveShadow=false;
      obj.material.transparent=true;obj.material.opacity=.7;obj.material.depthWrite=false;
      if(obj.material.emissive)obj.material.emissive.setHex(0x008e6c);
    });
    this.root.add(this.ghost);this.hide();
    this.change(this,false);
    if(this.lastPointer) this.hover(this.lastPointer);
  }
  hide(refresh=true){
    if(this.ghost)this.ghost.visible=false;
    this.cursor.visible=this.outline.visible=false;this.target=null;
    if(refresh)this.coverage();
  }
  coverage(hovered){
    if(this.cone)this.cone.visible=false;
    this.cursor.visible=false;
    const selected=this.tool==='place'&&directional(this);
    const key=this.inspectType||(selected&&(isAimed(this)||!hovered||!isAimed(hovered))?this.type:null);
    let p=null,compactFan=false;
    if(this.root.visible&&this.car){
      if(key){
        // Touch has no hover. Preview on the near side of the grid, clear of
        // the toolbar, without actually selecting a placement for the user.
        const placement=this.placement(key);
        // Put the tall fan beside the car so the chassis does not obscure
        // the lower arc. A real grid hover always uses the actual socket.
        const aimed=isAimed(placement);
        compactFan=aimed&&!this.target&&
          (this.camera?.aspect<.85||PARTS[key].angle!==30||placement.pitch!==0||Math.cos(this.angle-yaw(placement))<=0);
        const angle=this.angle+(compactFan?.8:aimed?.47:0),distance=compactFan?2:aimed?2.85:1.7;
        const anchor=this.target??{x:Math.round(distance*Math.sin(angle)),y:1,z:Math.round(distance*Math.cos(angle))};
        p={...placement,x:anchor.x,y:anchor.y,z:anchor.z};
        if(!this.target){
          while(this.plan.some(q=>overlap(q,p)))p.y++;
          if(this.ghost){
            this.ghost.visible=selected&&key===this.type;
            this.ghost.position.set(p.x,p.y+this.car.position.y,p.z);
            this.ghost.traverse(o=>o.material?.emissive?.setHex(0x008e6c));
          }
        }
      }else if(hovered&&directional(hovered))p=hovered;
    }
    const aimed=p&&isAimed(p)?p:null;
    const signature=aimed&&[p.type,p.rot,p.pitch].join('/');
    if(this.aimSignature!==signature){
      this.aimSignature=signature;this.showAim(aimed);
    }
    if(p){
      this.cursor.position.set(p.x,p.y+this.car.position.y,p.z);
      this.cursor.setDirection(p.type==='thruster'?exhaust(p).negate():aimForward(p));
      this.cursor.visible=true;
      const s=PARTS[p.type];
      const tint=s.weapon?0xffd14b:0x63ffe3;
      this.cursor.setColor(tint);this.shaft.material.color.setHex(tint);
      if(!aimed){this.cursor.setLength(1.55,.4,.32);return;}
      if(!this.sectors.has(p.type)){
        const mesh=sector(s);this.sectors.set(p.type,mesh);this.root.add(mesh);
      }
      const cone=this.cone=this.sectors.get(p.type);
      cone.visible=true;cone.position.copy(this.cursor.position);
      cone.quaternion.copy(aimQuaternion(p));
      // Fit broad unplaced previews between the toolbars. Only the display
      // radius changes. Actual grid sockets retain the normal range scale.
      const radius=cone.children[0].geometry.parameters.radius;
      const preview=compactFan?Math.min(radius,1.1+.006*s.range):radius;
      cone.scale.setScalar(preview/radius);
      this.cursor.setLength(Math.min(s.fcs?2.28:1.55,.76*preview),.4,.32);
    }else if(this.target&&this.valid){
      const t=this.target;
      this.cursor.position.copy(this.ghost.position);
      this.cursor.position.y+=.58;
      this.cursor.setDirection(t.type==='spring'?Y:aimForward(t));
      this.cursor.setLength(1.27,.37,.31);this.cursor.setColor(0x00ffd5);this.shaft.material.color.setHex(0x00ffd5);
      this.cursor.visible=true;
    }
  }
  cameraView(){
    const ratio=this.camera.aspect;
    const compact=ratio>1&&innerHeight<560;
    const large=this.car.position.y>1.2;
    const radius=(compact?(large?16.8:14):clamp((large?13.4:11.6)/Math.min(1,ratio*1.28),9,30))*this.zoom;
    // Centre the build above the parts tray, including on short phones.
    const y=this.car.position.y+(compact?-.85:ratio<.85?-1.1:-.55);
    const dist=radius*Math.cos(this.tilt);
    this.camera.position.set(dist*Math.sin(this.angle),y+radius*Math.sin(this.tilt),dist*Math.cos(this.angle));
    this.camera.fov=47;this.camera.updateProjectionMatrix();this.camera.lookAt(0,y,0);
    this.camera.updateMatrixWorld();
  }
  hover(e){
    if(!this.root.visible)return;
    this.lastPointer=e;this.hide(false);
    const rect=this.canvas.getBoundingClientRect();
    this.pointer.set((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2);
    this.ray.setFromCamera(this.pointer,this.camera);
    const hit=this.ray.intersectObjects(this.map.children,false)[0];
    const index=hit?.object.userData.index;
    const p=this.placement();
    this.hit=index;
    if(this.tool==='delete'){
      this.coverage(this.plan[index]);
      if(hit){
        this.outline.visible=true;this.outline.position.copy(hit.object.position);
        this.outline.scale.copy(hit.object.scale).multiplyScalar(1.02);
      }
      return;
    }
    if(hit){
      const other=this.plan[index],d=hit.face.normal;
      p.x=other.x+Math.round(d.x);p.z=other.z+Math.round(d.z);
      p.y=other.y+Math.round(d.y);
      if(other.type==='balloon'&&(d.y>0||(!d.y&&hit.point.y>other.y+this.car.position.y+.5))) p.y++;
      if(this.type==='balloon'&&d.y<0) p.y--;
    }else{
      const floor=this.ray.intersectObject(this.base,false)[0];
      if(!floor){this.coverage();return;}
      p.x=Math.round(floor.point.x);p.z=Math.round(floor.point.z);
    }
    this.target=p;this.valid=inGrid(p)&&!this.plan.some(q=>overlap(q,p));
    if(this.ghostDepth&&!this.ghost.userData.moto)
      this.ghost.scale.x=Math.round(p.x*Math.cos(yaw(p))-p.z*Math.sin(yaw(p)))<0?-1:1;
    this.ghost.position.set(p.x,Math.max(p.y+this.car.position.y,this.ghostDepth+.04),p.z);
    this.ghost.visible=true;
    this.ghost.traverse(o=>{if(o.material?.emissive) o.material.emissive.setHex(this.valid?0x008e6c:0xff371c);});
    this.coverage(this.plan[index]);
  }
  bind(){
    const el=this.canvas,pts=this.pointers;
    const distance=()=>{const [a,b]=pts.values();return Math.hypot(a.x-b.x,a.y-b.y);};
    el.addEventListener('pointerdown',e=>{
      if(!this.root.visible)return;
      el.setPointerCapture(e.pointerId);
      pts.set(e.pointerId,{x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,button:e.button,drag:false});
      if(pts.size>=2){
        for(const p of pts.values()) p.drag=true;
        this.pinch=distance();
      }
    });
    el.addEventListener('pointermove',e=>{
      if(!this.root.visible)return;
      const p=pts.get(e.pointerId);
      if(!p){this.hover(e);return;}
      if(Math.hypot(p.startX-e.clientX,p.startY-e.clientY)>5) p.drag=true;
      const dx=e.clientX-p.x,dy=e.clientY-p.y;
      p.x=e.clientX;p.y=e.clientY;
      if(!p.drag)return;
      if(pts.size>=2){
        const d=Math.max(distance(),1);
        this.zoom=clamp(this.zoom*this.pinch/d,.44,1.85);this.pinch=d;
      }else{
        this.angle-=dx*.009;this.tilt=clamp(this.tilt+dy*.008,.055,1.48);
      }
      this.lastPointer=null;this.hide();this.cameraView();
    });
    el.addEventListener('pointerup',e=>{
      const p=pts.get(e.pointerId);pts.delete(e.pointerId);
      if(!p||p.drag||p.button===1||!this.root.visible)return;
      this.hover(e);
      if(p.button===2||this.tool==='delete'){
        if(this.hit===undefined)return;
        if(this.plan[this.hit].type==='seat'&&this.plan.filter(n=>n.type==='seat').length===1){
          this.notify('留一个座椅，司机才有地方坐！');return;
        }
        this.commit(this.plan.filter((_,i)=>i!==this.hit),'delete');
      }else if(this.target){
        if(!this.valid){this.notify(inGrid(this.target)?'这里已被占用，换个面试试':'超出拼装网格');return;}
        this.commit([...this.plan,this.target]);
      }
      this.lastPointer=null;
    });
    el.addEventListener('pointercancel',e=>pts.delete(e.pointerId));
    el.addEventListener('pointerleave',()=>{this.hide();this.lastPointer=null;});
    el.addEventListener('wheel',e=>{
      if(!this.root.visible)return;
      e.preventDefault();this.zoom=clamp(this.zoom*Math.exp(e.deltaY*.001),.44,1.85);
      this.cameraView();this.hover(e);
    },{passive:false});
  }
  commit(plan,sound='place'){
    this.history.push(this.plan);
    if(this.history.length>60)this.history.shift();
    this.plan=plan;this.rebuild();this.sound(sound);
  }
  action(act,value){
    if(act==='inspect'){
      this.inspectType=value;this.coverage();
    }else if(act==='random'){
      const roll=this.roll();
      this.commit(roll.parts);
      this.notify('已随机拼装：「'+roll.name+'」');
    }else if(act==='undo'){
      if(this.history.length){this.plan=this.history.pop();this.rebuild();this.sound('delete');}
    }else if(act==='clear') this.commit([part('seat',0,0,0)],'delete');
    else if(act==='preset'){
      this.commit(copyPlan(PRESETS[value].parts));this.notify('已载入'+PRESETS[value].name);
    }else{
      this.inspectType=null;
      if(act==='part'){
        this.type=value;this.tool='place';
        if(PARTS[value].wheel)this.notify(wheelInfo(PARTS[value]));
        if(value==='battery')this.notify('电池 +'+PARTS.battery.capacity+' Wh · '+PARTS.battery.mass+' kg');
      }
      if(act==='delete'||act==='place')this.tool=act;
      if(act==='direction'||act==='left'||act==='right'){
        const next=act==='direction'?Number(value):(this.rot+(act==='left'?3:1))%4;
        if(!Number.isInteger(next)||next<0||next>3)return;
        this.rot=next;this.tool='place';
      }
      if(act==='pitch'){
        this.tool='place';
        if(isAimed(this))this.aimPitch=(this.aimPitch+1)%4;
        else{this.type='thruster';this.pitch=(this.pitch+1)%4;}
      }
      this.preview();
    }
  }
}
