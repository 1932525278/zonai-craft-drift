import * as THREE from '../vendor/three.module.min.js';
import { PARTS,makePart,makeCar,displayCar,displayWheel,disposeTree,overlap,inGrid,exhaust,yaw,Y,wheelInfo } from './parts.js';
import { part,copyPlan,PRESETS } from './presets.js';
import {workshopRolls} from './randomizer.js';
import { measure } from './physics.js';

const clamp=THREE.MathUtils.clamp;
const v=(x,y,z)=>new THREE.Vector3(x,y,z);
export class Builder{
  constructor(scene,camera,canvas,plan,change,notify){
    Object.assign(this,{scene,camera,canvas,plan,change,notify});
    this.roll=workshopRolls();
    this.history=[];this.type='frame';this.rot=0;this.pitch=0;this.tool='place';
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
    this.root.add(this.cursor);
    this.cursor.traverse(o=>{
      if(o.material){o.material.depthTest=false;o.material.transparent=true;o.renderOrder=7;}
    });
    this.outline=new THREE.LineSegments(new THREE.EdgesGeometry(this.box),new THREE.LineBasicMaterial({color:0xff4938,depthTest:false,transparent:true}));
    this.outline.renderOrder=5;this.root.add(this.outline);
    this.pointers=new Map();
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
    const different=JSON.stringify(this.plan)!==JSON.stringify(plan);
    if(different){
      this.history.push(this.plan);
      if(this.history.length>60)this.history.shift();
      this.plan=copyPlan(plan);
    }
    this.root.visible=true;this.rebuild(false);this.preview();this.cameraView();
  }
  leave(){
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
  preview(){
    if(this.ghost) disposeTree(this.ghost);
    const p=part(this.type,0,0,0,this.rot,this.pitch);
    this.ghost=makePart(p);
    this.ghostDepth=PARTS[p.type].wheel?displayWheel(this.ghost.userData,PARTS[p.type]):0;
    if(p.type==='battery'&&this.plan.some(k=>k.type==='moto_wheel')&&this.plan.every(k=>!k.x))
      this.ghost.scale.set(.72,.95,.8);
    this.ghost.traverse(obj=>{
      if(!obj.material)return;
      obj.castShadow=obj.receiveShadow=false;
      obj.material.transparent=true;obj.material.opacity=.58;obj.material.depthWrite=false;
      if(obj.material.emissive) obj.material.emissive.setHex(0x00dc96);
    });
    this.root.add(this.ghost);this.hide();
    this.cursor.setDirection(this.type==='thruster'?exhaust(p):this.type==='spring'?Y:v(0,0,-1).applyAxisAngle(Y,yaw(p)));
    this.change(this,false);
    if(this.lastPointer) this.hover(this.lastPointer);
  }
  hide(){
    if(this.ghost) this.ghost.visible=false;
    this.cursor.visible=this.outline.visible=false;this.target=null;
  }
  cameraView(){
    const ratio=this.camera.aspect;
    const compact=ratio>1&&innerHeight<560;
    const large=this.car.position.y>1.2;
    const radius=(compact?(large?16.8:14):clamp((large?12.8:10.7)/Math.min(1,ratio*1.28),9,30))*this.zoom;
    const y=this.car.position.y+(compact?.2:ratio<.85?.46:-.35);
    const dist=radius*Math.cos(this.tilt);
    this.camera.position.set(dist*Math.sin(this.angle),y+radius*Math.sin(this.tilt),dist*Math.cos(this.angle));
    this.camera.fov=47;this.camera.updateProjectionMatrix();this.camera.lookAt(0,y,0);
    this.camera.updateMatrixWorld();
  }
  hover(e){
    if(!this.root.visible)return;
    this.lastPointer=e;this.hide();
    const rect=this.canvas.getBoundingClientRect();
    this.pointer.set((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2);
    this.ray.setFromCamera(this.pointer,this.camera);
    const hit=this.ray.intersectObjects(this.map.children,false)[0];
    const index=hit?.object.userData.index;
    const p=part(this.type,0,0,0,this.rot,this.type==='thruster'?this.pitch:0);
    this.hit=index;
    if(this.tool==='delete'){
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
      if(!floor) return;
      p.x=Math.round(floor.point.x);p.z=Math.round(floor.point.z);
    }
    this.target=p;this.valid=inGrid(p)&&!this.plan.some(q=>overlap(q,p));
    if(this.ghostDepth&&!this.ghost.userData.moto)
      this.ghost.scale.x=Math.round(p.x*Math.cos(yaw(p))-p.z*Math.sin(yaw(p)))<0?-1:1;
    this.ghost.position.set(p.x,Math.max(p.y+this.car.position.y,this.ghostDepth+.04),p.z);
    this.ghost.visible=true;
    this.ghost.traverse(o=>{if(o.material?.emissive) o.material.emissive.setHex(this.valid?0x00d496:0xff371c);});
    this.cursor.position.copy(this.ghost.position);
    if(this.type!=='thruster')this.cursor.position.y+=.58;
    this.cursor.visible=this.valid;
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
    if(act==='random'){
      const roll=this.roll();
      this.commit(roll.parts);
      this.notify('已随机拼装：「'+roll.name+'」');
    }else if(act==='undo'){
      if(this.history.length){this.plan=this.history.pop();this.rebuild();this.sound('delete');}
    }else if(act==='clear') this.commit([part('seat',0,0,0)],'delete');
    else if(act==='preset'){
      this.commit(copyPlan(PRESETS[value].parts));this.notify('已载入'+PRESETS[value].name);
    }else{
      if(act==='part'){
        this.type=value;this.tool='place';
        if(PARTS[value].wheel)this.notify(wheelInfo(PARTS[value]));
        if(value==='battery')this.notify('电池 +'+PARTS.battery.capacity+' Wh · '+PARTS.battery.mass+' kg');
      }
      if(act==='delete'||act==='place')this.tool=act;
      if(act==='left'||act==='right'){
        this.rot=(this.rot+(act==='left'?3:1))%4;this.tool='place';
        if(!this.lastPointer)this.notify('水平旋转至 '+this.rot*90+'°');
      }
      if(act==='pitch'){
        this.type='thruster';this.tool='place';this.pitch=(this.pitch+1)%4;
      }
      this.preview();
    }
  }
}
