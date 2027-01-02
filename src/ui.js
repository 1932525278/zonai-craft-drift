import {sensitivities} from './gyro.js';
import * as highland from './highland.js';
import * as trials from './trials.js';
import {labels} from './interactions.js';
import {SUSPENSION} from './suspension.js';
import * as THREE from '../vendor/three.module.min.js';
import { PARTS,PART_KEYS,PITCH,AIM_PITCH,isAimed,facingText,makePart,disposeTree,wheelInfo } from './parts.js';
import { PRESETS,part } from './presets.js';
import { measure,GRAVITY } from './physics.js';
import {AI_DIFFICULTIES,rivalCount} from './ai.js';

import {STAGES,TOTAL,CHECKS,ROWS,opening} from './track.js';
export const clockText=seconds=>{
  const t=Math.floor(seconds*10+.00001);
  return String(Math.floor(t/600)).padStart(2,'0')+':'+String(Math.floor(t/10)%60).padStart(2,'0')+'.'+t%10;
};
const paths={
  gear:'M10 2h4l.6 2.5 2 .9 2.3-1.2 2.2 3.6-2 1.8v4.8l2 1.8-2.2 3.6-2.3-1.2-2 .9L14 22h-4l-.6-2.5-2-.9-2.3 1.2-2.2-3.6 2-1.8V9.6l-2-1.8 2.2-3.6 2.3 1.2 2-.9Z M12 8.5a3.5 3.5 0 1 0 .01 0Z',
  dice:'M7 3h10q4 0 4 4v10q0 4-4 4H7q-4 0-4-4V7q0-4 4-4Z M8 8h.15 M12 12h.15 M16 16h.15 M16 8h.15 M8 16h.15',
  chart:'M4 4v16h16 M9 16v-5 M14 16V6 M19 16V9',
  close:'M5 5l14 14M5 19 19 5',
  rotate:'M6 3H3v3 M3 3q6 0 8 3 M21 18v3h-3 M21 21q-6 0-8-3 M13 3l8 8-10 10-8-8Z',
  heading:'M12 21V4M5 11l7-7 7 7',
  helmet:'M3 14v-2a9 9 0 1 1 18 0v4l-5 5H8l-5-5z M6 11h12l-1 4-5 1-5-1z M10 20h4',
  target:'M12 1v6m0 10v6M1 12h6m10 0h6M12 4a8 8 0 1 1 0 16 8 8 0 1 1 0-16M12 11v2',
  summit:'M2 20 9 7l3 5 3-7 7 15z M6 13l3 2 2-2m2-2 3 1 2-1',
  cloud:'M6 19a5 5 0 1 1 1-10 6 6 0 0 1 12 2 4 4 0 0 1-1 8Z',
  island:'M2 20q4-3 10-2t10 2 M10 18q4-5 2-11M12 7Q7 2 3 8l9-1q-7 0-7 6l7-6q0-6 8-4L12 7q6-3 9 3Z',
  shield:'M12 2 3 5v6q0 7 9 11 9-4 9-11V5z M8 11l3 3 5-6',
  crack:'M12 2 3 5v6q0 7 9 11 9-4 9-11V5z M13 3l-4 7 6 1-4 7',
  cup:'M7 3h10v6a5 5 0 0 1-10 0z M7 5H3q0 7 5 7 M17 5h4q0 7-5 7 M12 14v6 M7 21h10 M10 18h4',
  tools:'M14 7a5 5 0 0 1 6-5l-3 3 2 2 3-3a5 5 0 0 1-6 6L6 21q-4 2-4-3L14 7Z M8 10 4 6 2 3 4 2l3 2 4 4 M15 13l6 6-2 2-6-6',
  flag:'M4 22V3 M4 4q4-3 9 0 4 2 8-1v11q-4 3-8 1-5-3-9 0 M5 5h3v4H5z M9 10h3v3H9z M13 6h3v4h-3z M17 10h3v4h-3z',
  volume:'M3 9h4l5-5v16l-5-5H3z M16 8q4 4 0 8 M19 5q7 7 0 14',
  mute:'M3 9h4l5-5v16l-5-5H3z M16 10l5 5 M21 10l-5 5',
  help:'M7 8a5 5 0 1 1 8 4q-3 1-3 3 M12 20v-.5',
  trash:'M4 6h16 M9 3h6 M6 6l1 15h10l1-15 M10 10v7 M14 10v7',
  undo:'M9 5 3 11l6 6 M3 11h11q7 0 7 8',
  redo:'M15 5l6 6-6 6 M21 11H10q-7 0-7 8',
  rocket:'M6 14Q10 3 21 3 21 14 10 18Z M8 10H4l-2 5 5-1 M14 16v4l-5 2 1-5 M5 17l-3 4 5-2 M15 8a1 1 0 1 0 .1 0',
  home:'M2 11 12 3l10 8 M5 9v12h5v-7h4v7h5V9',
  plus:'M4 12h16 M12 4v16',
  jet:'M3 8h8v8H3z M14 8l7 4-7 4 M14 12h6',
  flip:'M4 11a8 8 0 1 1 2 7 M4 4v7h6 M12 15v-6 M9 12l3-3 3 3',
  pause:'M8 5v14 M16 5v14 M9 5v14 M15 5v14',
  game:'M7 6h10q4 0 5 12-1 4-6-2H8q-5 6-6 2Q3 6 7 6Z M6 11h4 M8 9v4 M15 12h.2 M18 10h.2',
  bolt:'M14 2 4 14h7l-1 8 10-13h-7z',
  play:'M6 3v18l15-9z',
  expand:'M4 9V4h5 M20 9V4h-5 M4 15v5h5 M20 15v5h-5',
  compress:'M9 4v5H4 M15 4v5h5 M9 20v-5H4 M15 20v-5h5'
};
const icon=name=>'<svg viewBox="0 0 24 24" fill="'+(name==='bolt'?'currentColor':'none')+'" stroke="currentColor" stroke-width="2.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[name]+'"/></svg>';
const $=id=>document.getElementById(id);
const category=key=>PARTS[key].wheel?'wheels':PARTS[key].weapon||PARTS[key].fcs?'combat':
  ['thruster','balloon','wing','fin'].includes(key)?'aero':'base';
function thumbnails(renderer){
  const scene=new THREE.Scene(),cam=new THREE.OrthographicCamera(-.94,.94,.94,-.94,.02,15);
  const sun=new THREE.DirectionalLight(0xfff4db,2.1);
  sun.position.set(4,7,3);scene.add(sun,new THREE.HemisphereLight(0xffffff,0xffe0c2,2));
  renderer.setSize(148,148,false);
  for(const [key,spec] of Object.entries(PARTS)){
    const o=makePart(part(key,0,0,0));
    if(key==='balloon'){o.scale.setScalar(.8);o.position.y=-.32;}
    if(key==='wing'){o.scale.setScalar(.73);o.position.y=.075;}
    if(key==='fin')o.scale.setScalar(.88);
    if(key==='seat'||key==='bumper')o.rotation.y=-2.7;
    if(spec.weapon||spec.fcs){o.rotation.y=-1.97;o.scale.setScalar(1.32);}
    if(spec.wheel&&key!=='moto_wheel'){
      o.scale.setScalar(.83/(spec.radius+.26));o.position.y=-.11;
    }
    cam.position.set(key==='moto_wheel'?8:spec.wheel?6:3,3.4,5);cam.lookAt(0,0,0);scene.add(o);
    renderer.render(scene,cam);
    const url=renderer.domElement.toDataURL();
    const btn=document.createElement('button');btn.dataset.act='part';btn.dataset.value=key;
    const hotkey=PART_KEYS[$('parts').childElementCount];
    btn.title=(spec.wheel?wheelInfo(spec):spec.name+' · '+spec.mass+' kg')+' · '+spec.hp+' HP';
    btn.setAttribute('aria-label',spec.name);
    btn.setAttribute('aria-keyshortcuts',hotkey);
    btn.innerHTML='<img alt="" src="'+url+'"><b>'+spec.name+'</b><small>'+spec.desc+'</small><kbd>'+hotkey+'</kbd>';
    btn.dataset.category=category(key);
    btn.dataset.short=['车架','座椅','越野轮','推进器','气球','保险杠','不倒翁','弹簧','滑翔翼','尾翼','窄胎','电池','竞速轮','怪兽轮',
      '30° 火控','90° 火控','180° 火控','激光','加农炮','火焰','冰霜','追踪弹巢'][$('parts').childElementCount];
    if(spec.weapon||spec.fcs)btn.title+=' · '+aimStats(spec);
    $('parts').append(btn);disposeTree(o);
  }
}
function aimStats(s){
  return s.range+' m · 水平 '+(s.aimAngle??s.angle)+'° · 垂直 ±'+(s.aimVAngle??s.vAngle)+'° · '+
    (s.cost?s.cost+' Wh/发':s.watts+' W');
}
// All projected labels share the same control margins and collision rules.
function hudRects(extra=''){
  return Array.from(document.querySelectorAll(
    '#dials,#terrain,#actions,#drive .orient,#landscapeTip,#power,.valve,.touch-left,.touch-right,#flight,#combat,#radarPrompt,#fuel,.keytip,#toast.show'+extra
  ),el=>{
    const r=el.getBoundingClientRect();
    return el.id==='toast'?{left:r.left,right:r.right,top:r.top-11,bottom:r.bottom+11,width:r.width,height:r.height}:r;
  }).filter(r=>r.width&&r.height);
}
function freeSlot(occupied,cx,cy,hw,hh){
  const w=innerWidth,h=innerHeight;
  if(hw*2>w||hh*2>h)return null;
  let best=Infinity,x,y;
  const columns=[cx];
  for(const r of occupied)if(cx+hw>r.left&&cx-hw<r.right&&cy+hh>r.top&&cy-hh<r.bottom)
    columns.push(r.left-hw,r.right+hw);
  for(const col of columns){
    const px=THREE.MathUtils.clamp(col,hw,w-hw);
    const column=occupied.filter(r=>px+hw>r.left&&px-hw<r.right);
    for(const sign of [-1,1]){
      let py=THREE.MathUtils.clamp(cy,hh,h-hh);
      for(const r of column.sort((a,b)=>sign*(a.top-b.top))){
        if(py+hh>r.top&&py-hh<r.bottom)py=sign<0?r.top-hh:r.bottom+hh;
      }
      const cost=(px-cx)**2+(py-cy)**2;
      if(py>=hh&&py<=h-hh&&cost<best){x=px;y=py;best=cost;}
    }
    if(best===0)break;
  }
  if(!Number.isFinite(best))return null;
  occupied.push({left:x-hw,right:x+hw,top:y-hh,bottom:y+hh});
  return {x:Math.round(x),y:Math.round(y)};
}

const targetNames={boulder:'海洋球',pin:'弹柱',box:'木箱',brick:'砖墙'};
const distanceText=k=>Math.round(k.distance)+' m';
class RadarHUD{
  constructor(){
    this.pool=Array.from({length:3},()=>{
      const el=document.createElement('div');
      el.className='lockReticle';
      el.innerHTML='<div class="lockBrackets"><b></b><b></b><b></b><b></b></div><span class="lockLabel"></span>';
      $('lockReticles').append(el);
      return {el,label:el.lastElementChild};
    });
    this.clear();
  }
  clear(){
    for(const {el} of this.pool)el.hidden=true;
    $('radarPrompt').hidden=true;
    $('fire').classList.remove('radarReady','rear');
    $('fireLabel').textContent='开火';
  }
  status(locks,touch,auto){
    // Give a pursuing rival priority over a prop, then prefer the nearest
    // blind contact. The warning uses the normal combat readout's slot.
    const usable=locks.filter(k=>k.ready||k.activeFiring);
    const alert=usable.filter(k=>k.isRear||k.isOffscreen).sort((a,b)=>
      Number(!!b.car)-Number(!!a.car)||Number(b.isRear)-Number(a.isRear)||a.distance-b.distance)[0];
    const prompt=$('radarPrompt'),fire=$('fire'),label=$('fireLabel');
    prompt.hidden=!alert;
    if(alert){
      const {directionLabel:dir,isRear,activeFiring}=alert,d=distanceText(alert);
      const action=auto?'自动锁射':isRear?(touch?'点开火！':'按 F 开火反击！'):'可开火！';
      const text=activeFiring?'🔥 '+dir+'火力压制 · '+d:'🎯 '+dir+'锁定 '+d+' · '+action;
      if(prompt.textContent!==text)prompt.textContent=text;
      prompt.classList.toggle('firing',activeFiring);
    }
    const ready=usable.some(k=>k.ready);
    fire.classList.toggle('radarReady',ready);
    fire.classList.toggle('rear',ready&&!!alert?.isRear);
    const badge=ready&&alert?.isRear?'向后开火':'开火';
    if(label.textContent!==badge)label.textContent=badge;
    return !!alert;
  }
  project(locks,camera){
    const seen=new Set(),visible=[];
    for(const k of locks.filter(k=>!k.isOffscreen).sort((a,b)=>
      Number(!!b.car)-Number(!!a.car)||Number(b.activeFiring)-Number(a.activeFiring)||a.distance-b.distance)){
      const target=k.car??k.prop;
      if(seen.has(target))continue;
      seen.add(target);visible.push(k);
      if(visible.length===this.pool.length)break;
    }
    for(const [i,{el,label}] of this.pool.entries()){
      const k=visible[i];
      el.hidden=!k;
      if(!k)continue;
      el.classList.toggle('firing',k.activeFiring);
      const name=k.car?'敌车':targetNames[k.prop.kind];
      const text=distanceText(k)+' · '+name;
      if(label.textContent!==text)label.textContent=text;
    }
    // The portrait hint and transient messages can also obscure a nameplate.
    if(!visible.length&&$('radarPrompt').hidden&&!$('toast').classList.contains('show')&&
      $('terrain').hidden&&!$('landscapeTip').getClientRects().length)return;
    const occupied=hudRects(),w=innerWidth,h=innerHeight,small=h<500;
    const labels=visible.map((_,i)=>this.pool[i].label.getBoundingClientRect());
    const tags=Array.from(document.querySelectorAll('.rival:not([hidden])'),el=>[el,el.getBoundingClientRect()]);
    // Reserve all three frames before placing their captions. A rival
    // nameplate yields to a lock frame instead of pushing it off target.
    const boxes=visible.map((k,i)=>{
      const {el}=this.pool[i],d=camera.position.distanceTo(k.point);
      const size=Math.round(THREE.MathUtils.clamp(h*(k.car?4.5:2.6)/Math.max(1,d),small?58:76,small?108:160));
      const height=Math.round(size*(k.car?.72:.86));
      const box=freeSlot(occupied,(k.screen.x+1)*w/2,(1-k.screen.y)*h/2,size/2+4,height/2+4);
      if(!box){el.hidden=true;return null;}
      el.style.width=size+'px';el.style.height=height+'px';
      const left=Math.round(box.x-size/2),top=Math.round(box.y-height/2);
      el.style.transform='translate3d('+left+'px,'+top+'px,0)';
      return {...box,left,top,height};
    });
    boxes.forEach((box,i)=>{
      if(!box)return;
      const {label}=this.pool[i],{width,height}=labels[i];
      const slot=freeSlot(occupied,box.x,box.y+box.height/2+height/2+8,width/2+3,height/2+3);
      label.style.visibility=slot?'':'hidden';
      if(slot)label.style.transform='translate('+Math.round(slot.x-box.left-width/2)+'px,'+Math.round(slot.y-box.top-height/2)+'px)';
    });
    for(const [el,r] of tags)if(occupied.some(o=>
      r.right>o.left&&r.left<o.right&&r.bottom>o.top&&r.top<o.bottom))el.hidden=true;
  }
}
const breakLabels={boulder:'碎球',pin:'碎柱',box:'碎箱',brick:'碎墙',car:'破甲'};
class HitFeedback{
  constructor(){
    this.layer=$('hitFeedback');
    this.marker=$('hitMarker');
    this.point=new THREE.Vector3();
    this.projected=new THREE.Vector3();
    this.pool=Array.from({length:12},()=>{
      const el=document.createElement('span');
      el.className='hitText';this.layer.append(el);
      return {el,pos:new THREE.Vector3()};
    });
    this.clear();
  }
  clear(){
    this.cursor=this.end=this.strongUntil=0;
    this.marker.hidden=true;
    this.layer.style.removeProperty('--flare');
    for(const p of this.pool){p.end=0;p.el.hidden=true;}
  }
  popup(label,pos,now,style,amount=0,contact){
    // Combine continuous damage at one contact into legible numbers.
    if(amount){
      const p=this.pool.find(p=>p.amount&&now<p.end&&now-p.start<.24&&p.contact===contact);
      if(p){
        p.amount+=amount;p.el.textContent='-'+Math.max(1,Math.round(p.amount));p.pos.copy(pos);
        return;
      }
    }
    const p=this.pool[this.cursor++%this.pool.length];
    p.pos.copy(pos);p.start=now;p.amount=amount;p.contact=contact;
    p.end=now+(amount?.54:.79);
    p.el.dataset.style=style;
    p.el.textContent=amount?'-'+Math.max(1,Math.round(amount)):label;
    p.el.hidden=false;
  }
  hit({pos,damage,critical,kind,broken,target,score,ko,frozen,contact},now){
    if(critical||now>=this.strongUntil){
      this.point.copy(pos);this.start=now;this.end=now+(critical?.21:.14);
      if(critical)this.strongUntil=this.end;
      this.marker.classList.toggle('critical',critical);this.marker.hidden=false;
    }
    if(kind!=='impact'&&damage>0){
      if(PARTS[kind].dps)this.popup('',pos,now,'damage',damage,contact);
      else this.popup('-'+Math.round(damage),pos,now,critical?'crit':'damage');
    }
    if(frozen)this.popup('急冻!',pos,now,'ice');
    if(ko||broken){
      const label=ko?'击倒':breakLabels[target];
      this.popup(label+(score?' +'+score:''),pos,now,'break');
    }
  }
  update(camera,now,reduced){
    if(!this.cursor)return;
    const marker=this.marker;
    marker.hidden=now>=this.end;
    const flare=reduced?0:Math.max(0,(this.strongUntil-now)/.21);
    this.layer.style.setProperty('--flare',String(flare));
    for(const p of this.pool)if(now>=p.end)p.el.hidden=true;
    if(marker.hidden&&this.pool.every(p=>p.el.hidden)){this.cursor=0;return;}
    // Reserve the real controls and nameplates, including landscape touch
    // targets. Stack concurrent splash labels upwards in screen space.
    const occupied=hudRects(',.rival,.lockReticle,.lockLabel');
    const w=innerWidth,h=innerHeight;
    camera.updateMatrixWorld();
    const place=(el,pos,t,isMarker)=>{
      const v=this.projected.copy(pos).project(camera);
      const off=Math.abs(v.z)>1||Math.abs(v.x)>1||Math.abs(v.y)>1;
      const scale=reduced?1:1+(isMarker?.3:.16)*Math.max(0,1-5*t);
      const hw=el.offsetWidth*scale*.5+5,hh=el.offsetHeight*scale*.5+4;
      const cx=off?w*.5:(v.x+1)*w*.5,cy=off?h*.46:(1-v.y)*h*.5;
      const rise=isMarker?0:(h<500?24:33)+(reduced?0:t*Math.min(h*.11,68));
      // Uphill targets can project right against the top edge. Keep the
      // nearest free slot beside or below the contact in that case.
      const slot=freeSlot(occupied,cx,cy-rise,hw,hh);
      if(!slot){el.style.opacity=0;return;}
      el.style.opacity=Math.min(1,4*(1-t));
      el.style.transform='translate3d('+slot.x+'px,'+slot.y+'px,0) translate(-50%,-50%) scale('+scale+')';
    };
    if(!marker.hidden)place(marker,this.point,(now-this.start)/(this.end-this.start),true);
    for(const p of this.pool)if(!p.el.hidden)place(p.el,p.pos,(now-p.start)/(p.end-p.start),false);
  }
}
export class UI{
  constructor(renderer,act){
    this.feedback=new HitFeedback();
    this.radar=new RadarHUD();
    document.querySelectorAll('[data-i]').forEach(el=>el.innerHTML=icon(el.dataset.i));
    for(const box of document.querySelectorAll('.tuning')){
      box.innerHTML='<span>悬挂调校</span>'+Object.entries(SUSPENSION).map(([key,t])=>
        '<button data-act="suspension" data-value="'+key+'">'+t.name+'</button>').join('');
    }
    this.bars=[...document.querySelectorAll('#travel i')];
    this.corners=[0,0,0,0];
    this.stick={x:0,y:0,id:null};
    this.stickEl=$('stick');
    this.knobEl=$('stickKnob');
    PRESETS.forEach(({name},i)=>{
      const btn=document.createElement('button');btn.dataset.act='preset';btn.dataset.value=i;
      btn.dataset.short=['越野车','火箭车','怪兽车','飞天艇','战机','攀登摩托','武装战车'][i];
      btn.dataset.compact=['越野','火箭','怪兽','飞艇','战机','摩托','武装'][i];
      btn.textContent=btn.title=name;$('presets').append(btn);
    });
    this.stageMap=null;
    thumbnails(renderer);
    this.category='all';
    for(const btn of $('parts').children){
      const key=btn.dataset.value;
      if(!isAimed({type:key}))continue;
      btn.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')act('inspect',key);});
      btn.addEventListener('pointerleave',()=>act('inspect'));
      btn.addEventListener('focus',()=>act('inspect',key));
      btn.addEventListener('blur',()=>act('inspect'));
    }
    for(const row of [$('parts'),$('presets')])row.addEventListener('wheel',e=>{
      if(row.scrollWidth>row.clientWidth&&Math.abs(e.deltaY)>Math.abs(e.deltaX)){
        row.scrollLeft+=e.deltaY;e.preventDefault();
      }
    },{passive:false});
    this.settingsDialog=$('buildSettingsPopover');
    this.settingsDialog.addEventListener('click',e=>{
      if(e.target!==this.settingsDialog)return;
      const r=this.settingsDialog.getBoundingClientRect();
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)this.toggleSettings(false);
    });
    this.settingsDialog.addEventListener('cancel',()=>this.toggleSettings(false));
    $('stats').addEventListener('click',e=>{if(this.compact&&e.target.closest('strong'))this.showStats(false);});
    document.addEventListener('click',e=>{
      const btn=e.target.closest('button[data-act]');
      if(btn){btn.blur();act(btn.dataset.act,btn.dataset.value);}
    });
    this.narrow=matchMedia('(max-width:980px), (max-height:540px)');
    this.coarse=matchMedia('(pointer:coarse), (hover:none)');
    this.narrow.addEventListener('change',()=>this.setTouch(this.touchOverride));
    this.coarse.addEventListener('change',()=>this.setTouch(this.touchOverride));
    this.autoFire=false;
    this.taps=new Map();
    this.touchKeys=new Set();
    this.pads=[...document.querySelectorAll('#touch [data-code]')];
    this.boost=this.pads.find(btn=>btn.dataset.code==='Space');
    this.valve=document.querySelector('.valve');
    this.setTouch();
    // A secondary touch may never generate a click while the first thumb
    // holds the stick or accelerator. Keep single taps and keyboard clicks native.
    $('touch').addEventListener('pointerdown',e=>{
      const btn=e.target.closest('button[data-act]');
      if(!btn||btn.disabled||e.pointerType!=='touch'||e.isPrimary)return;
      e.preventDefault();act(btn.dataset.act);
    });
    for(const btn of this.pads){
      btn.addEventListener('pointerdown',e=>{
        if(e.button!==0)return;
        e.preventDefault();e.stopPropagation();
        btn.setPointerCapture(e.pointerId);
        this.taps.set(e.pointerId,{btn,boost:false});
        this.syncPads();
      });
      if(btn.dataset.code==='KeyW')btn.addEventListener('pointermove',e=>{
        const tap=this.taps.get(e.pointerId);
        if(!tap||this.boost.hidden)return;
        // Pointer capture keeps throttle held even over the gap between pedals.
        const r=this.boost.getBoundingClientRect();
        const boost=e.clientX>=r.left-6&&e.clientX<=r.right+6&&e.clientY>=r.top-6&&e.clientY<=r.bottom+4;
        if(tap.boost!==boost){tap.boost=boost;this.syncPads();}
      });
      const release=e=>{
        if(this.taps.delete(e.pointerId))this.syncPads();
      };
      btn.addEventListener('lostpointercapture',release);
      btn.addEventListener('pointerup',release);btn.addEventListener('pointercancel',release);
    }
    if(this.stickEl){
      const updateStick=e=>{
        const rect=this.stickEl.getBoundingClientRect();
        const cx=rect.left+rect.width/2,cy=rect.top+rect.height/2;
        const maxR=rect.width*.36||46;
        let dx=e.clientX-cx,dy=this.canPitch?e.clientY-cy:0;
        const dist=Math.hypot(dx,dy);
        if(dist>maxR){dx=dx*maxR/dist;dy=dy*maxR/dist;}
        const nx=dx/maxR,ny=-dy/maxR;
        const dead=(v,d)=>Math.abs(v)<d?0:Math.sign(v)*(Math.abs(v)-d)/(1-d);
        this.stick.x=dead(nx,this.canPitch?.14:.09);
        this.stick.y=dead(ny,.18);
        this.knobEl.style.transform='translate('+dx.toFixed(1)+'px,'+dy.toFixed(1)+'px)';
      };
      this.stickEl.addEventListener('pointerdown',e=>{
        if(this.stick.id!==null||e.button!==0)return;
        e.preventDefault();e.stopPropagation();
        this.stick.id=e.pointerId;
        this.stickEl.setPointerCapture(e.pointerId);
        this.stickEl.classList.add('active');
        updateStick(e);
      });
      this.stickEl.addEventListener('pointermove',e=>{
        if(e.pointerId!==this.stick.id)return;
        e.preventDefault();e.stopPropagation();
        updateStick(e);
      });
      const endStick=e=>{
        if(e.pointerId!==this.stick.id)return;
        this.resetStick();
      };
      this.stickEl.addEventListener('pointerup',endStick);
      this.stickEl.addEventListener('pointercancel',endStick);
      this.stickEl.addEventListener('lostpointercapture',endStick);
    }
  }
  toggleSettings(open=!this.settingsDialog.open){
    if(open){
      if(this.compact)this.showStats(false);
      this.settingsDialog.showModal();
    }else this.settingsDialog.close();
    $('buildSettings').setAttribute('aria-expanded',open);
  }
  showStats(show){
    $('stats').hidden=!show;
    document.querySelector('[data-act=stats]').setAttribute('aria-expanded',show);
  }
  setTouch(override){
    this.touchOverride=override;
    this.touch=override??(this.coarse.matches||this.narrow.matches);
    this.compact=this.touch||this.narrow.matches;
    document.body.classList.toggle('touch',this.touch);
    document.body.classList.toggle('compact',this.compact);
    const btn=document.querySelector('[data-act=touch]');
    btn.setAttribute('aria-pressed',this.touch);
    btn.textContent='触屏操控 '+(this.touch?'开':'关');
    this.showStats(!this.compact);
    if(!this.touch)this.setAutoFire(false);
    this.resetControls();
  }
  setAutoFire(on){
    this.autoFire=on;
    $('autoFire').setAttribute('aria-pressed',on);
    $('autoStatus').hidden=!on;
  }
  syncPads(){
    // Union all fingers, including a second thumb holding boost independently.
    this.touchKeys.clear();
    for(const {btn,boost} of this.taps.values()){
      this.touchKeys.add(btn.dataset.code);
      if(boost)this.touchKeys.add('Space');
    }
    for(const btn of this.pads)btn.classList.toggle('down',this.touchKeys.has(btn.dataset.code));
  }
  resetControls(){
    this.taps.clear();this.syncPads();this.resetStick();
  }
  resetStick(){
    this.stick.x=0;this.stick.y=0;this.stick.id=null;
    if(this.stickEl)this.stickEl.classList.remove('active');
    if(this.knobEl)this.knobEl.style.transform='';
  }
  setTouchMode(mode){
    const m=mode==='pad'?'pad':'stick';
    document.body.dataset.touchMode=m;
    this.resetControls();
    for(const b of document.querySelectorAll('.controlMode [data-act=touchMode]'))
      b.setAttribute('aria-pressed',String(b.dataset.value===m));
  }
  gyro(gyro){
    document.querySelector('#drive .orient').hidden=!gyro.enabled;
    for(const b of document.querySelectorAll('[data-act=calibrate],[data-act=sensitivity]'))b.hidden=!gyro.enabled;
    for(const b of document.querySelectorAll('[data-act=gyro]')){
      b.textContent='陀螺仪 '+(gyro.enabled?'开':'关');
      b.setAttribute('aria-pressed',gyro.enabled);
    }
    for(const b of document.querySelectorAll('[data-act=sensitivity]')){
      b.textContent='灵敏度 '+sensitivities[gyro.level];
    }
  }
  settings(map,fragile,save,run){
    const climbing=map==='trials',valley=map==='highland';
    const ai=valley?save.highlandAI:climbing?save.trialAI:save.opponents;
    if(map!==this.stageMap){
      this.stageMap=map;
      const list=valley?highland.STAGES:climbing?trials.STAGES:STAGES;
      $('segment').replaceChildren(...list.slice(0,-1).map((name,i)=>new Option('CP '+i+' · '+name,i)));
      document.querySelector('[data-act=quick]').innerHTML=icon('flag')+(valley?'怪兽车越野出发':climbing?'摩托直接出发':'越野车直接出发');
    }
    for(const b of document.querySelectorAll('[data-act=quality]')){
      b.textContent=save.quality?'高画质':'流畅画质';b.setAttribute('aria-pressed',save.quality);
    }
    document.body.dataset.map=map;
    for(const b of document.querySelectorAll('[data-act=suspension]'))
      b.setAttribute('aria-pressed',String(b.dataset.value===save.suspension));
    for(const b of document.querySelectorAll('[data-act=map]'))b.setAttribute('aria-pressed',String(b.dataset.value===map));
    for(const b of document.querySelectorAll('.durability')){
      b.setAttribute('aria-pressed',String(fragile));
      b.innerHTML=icon(fragile?'crack':'shield')+(fragile?'真实易损':'坚固无损');
      b.title=fragile?'零件耐久耗尽后会飞脱，点击切换为坚固无损':'点击开启独立零件车损';
    }
    const count=ai?rivalCount(map):0;
    for(const b of document.querySelectorAll('[data-act=ai]')){
      b.setAttribute('aria-pressed',String(ai));
      b.textContent=ai?'人机 '+count+' 台':'人机 关';
    }
    const level=AI_DIFFICULTIES[save.difficulty];
    const name=document.querySelector('#title [data-value="'+map+'"]').lastChild.textContent;
    const shortName={parkour:'云端',trials:'攀登',coast:'海崖',highland:'溪谷'}[map];
    $('mapSummary').textContent=name;
    $('mapSummary').dataset.short=shortName;
    $('raceSummary').textContent=ai?count+'人机':'单人';
    $('levelSummary').hidden=!ai;
    $('levelSummary').textContent=level.name;
    $('buildSettings').ariaLabel='赛场设置 · '+name+' · '+(ai?count+'人机 · '+level.name:'单人');
    for(const b of document.querySelectorAll('[data-act=difficulty]')){
      b.disabled=!ai;b.dataset.level=save.difficulty;
      b.textContent='难度 · '+level.name;
      b.title=ai?'切换人机难度 · 速度 ×'+level.speed.toFixed(2):'开启人机对手后可切换难度';
    }
    const park=map!=='coast',time=valley?save.highlandTime:climbing?save.trialTime:save.bestTime;
    $('bestTitle').textContent=climbing||valley?'最快登顶':park?'最快通关':'最远行驶';
    $('best').textContent=park?(time?clockText(time):'待挑战'):Math.floor(save.bestDistance)+' 米';
    const resume=document.querySelector('[data-act=continue]');
    resume.hidden=!run||run.map!==map||run.finished;
    if(!resume.hidden)resume.title=park?'继续当前关卡 · '+run.checkpoint+'/'+run.total:'继续海崖试驾';
    document.querySelector('[data-act=go]').classList.toggle('primary',resume.hidden);
    document.body.classList.toggle('continuing',!resume.hidden);
  }
  state(mode,save,run){
    this.feedback.clear();this.radar.clear();
    if(this.settingsDialog.open)this.toggleSettings(false);
    if(mode==='BUILD')this.showStats(!this.compact);
    if(!run||run.finished)this.setAutoFire(false);
    clearTimeout(this.timer);this.toastPriority=0;$('toast').classList.remove('show');
    const messages=mode==='DRIVE'?$('notices'):mode==='PAUSED'?$('results').parentElement:$('game');
    messages.append($('toast'));
    for(const name of ['title','build','drive','pause']) $(name).hidden=true;
    const end=mode==='FINISHED';
    document.querySelector('[data-act=resume]').hidden=end;
    $(mode==='PAUSED'||end?'pause':mode.toLowerCase()).hidden=false;
    document.body.dataset.state=mode;
    this.resetControls();
    if(mode==='PAUSED'||end){
      $('headline').textContent=end?(run.record?'云端通关 · 刷新纪录！':'云端挑战完成！'):'暂停 / 设置';
      if(run.practice)$('headline').textContent=end?'分段练习完成':'练习暂停';
      $('segment').value=Math.min(run.total-1,run.checkpoint);
      if(run.trials&&end&&!run.practice)$('headline').textContent=run.record?'云巅神殿 · 新纪录！':'登顶云巅神殿！';
      if(run.highland&&end&&!run.practice)$('headline').textContent=run.record?'翡翠云顶 · 新纪录！':'登顶翡翠云顶！';
      const rows=run.highland?[
        ['检查点',run.checkpoint+' / '+run.total,highland.STAGES[run.checkpoint]],
        ['登顶用时',clockText(run.time),save.highlandTime?'最快 '+clockText(save.highlandTime):'首次挑战'],
        ['失误次数',run.faults,'海拔 '+Math.round(highland.altitude(run.car.s))+' m'],['总得分',run.score,'最佳 '+save.highlandScore]
      ]:run.trials?[
        ['检查点',run.checkpoint+' / '+run.total,trials.STAGES[run.checkpoint]],
        ['登顶用时',clockText(run.time),save.trialTime?'最快 '+clockText(save.trialTime):'首次挑战'],
        ['失误次数',run.faults,'海拔 '+Math.round(run.car.pos.y)+' m'],['总得分',run.score,'最佳 '+save.trialScore]
      ]:run.park?[
        ['检查点',run.checkpoint+' / '+TOTAL,end?'登顶领奖台':STAGES[run.checkpoint]],
        ['总用时',clockText(run.time),save.bestTime?'最快 '+clockText(save.bestTime):'首次挑战'],
        ['失误次数',run.faults,'含手动重生'],['总得分',run.score,'最佳 '+save.parkScore]
      ]:[['行驶距离',Math.floor(run.distance)+' 米','最佳 '+Math.floor(save.bestDistance)+' 米'],
        ['最远飞跃',run.jump.toFixed(1)+' 米','最佳 '+save.bestJump.toFixed(1)+' 米'],['本次得分',run.score,'最佳 '+save.bestScore],
        ['总用时',clockText(run.time),'失误 '+run.faults]];
      if(run.map!=='coast')rows.push(['里程',(run.player.s/1000).toFixed(2)+' km','全程 '+(run.length/1000).toFixed(1)+' km']);
      $('leaderboard').innerHTML='<strong>'+icon('cup')+(end?'冲线排名':'实时排名')+'</strong>'+run.standings.map(d=>{
        const value=d.time!=null?clockText(d.time):Math.max(0,d.s/1000).toFixed(2)+' km';
        return '<div class="'+(d===run.player?'me':'')+'"><b>'+d.rank+'</b><span>'+d.name+
          '<small>'+d.model+'</small></span><em>'+value+'</em></div>';
      }).join('');
      $('results').innerHTML=rows.map(([k,v,r])=>'<div>'+k+'<b>'+v+'</b><span>'+r+'</span></div>').join('');
    }
  }
  sound(muted){
    for(const btn of document.querySelectorAll('[data-act=mute]')){
      btn.innerHTML=icon(muted?'mute':'volume')+(btn.closest('#utility')?'':'声音 '+(muted?'关':'开'));
      btn.title=muted?'开启声音':'静音';btn.ariaLabel=btn.title;
      btn.setAttribute('aria-pressed',!muted);
    }
  }
  fullscreen(on){
    for(const btn of document.querySelectorAll('[data-act="fullscreen"]')){
      const isTitle=btn.classList.contains('titleFs');
      btn.innerHTML=icon(on?'compress':'expand')+(on?'退出全屏':isTitle?'全屏游玩':'全屏');
      btn.setAttribute('aria-pressed',on);
      btn.title=on?'退出全屏':'全屏显示';btn.ariaLabel=btn.title;
    }
  }
  duel({kind,name,rank}){
    const phrase=kind==='pass'?'超车成功！升至第 '+rank+' 名':
      kind==='closing'?'后方「'+name+'」逼近！':'被「'+name+'」反超！';
    this.show(phrase,1280);
  }
  show(text,ms=1550,priority=0){
    if(this.toastPriority>priority)return;
    this.toastPriority=priority;
    const el=$('toast');
    // A narrow phone may wrap between figures, never inside a measurement.
    el.textContent=text.replace(/(\d) (?=(?:N|m|kg|km\/h|W|Wh)\b)/g,'$1\u00a0');
    el.classList.add('show');
    clearTimeout(this.timer);this.timer=setTimeout(()=>{
      el.classList.remove('show');this.toastPriority=0;
    },ms);
  }
  chargeFlash(){
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
      $('energy').animate([{boxShadow:'0 0 14px 4px #62ffdb',filter:'brightness(1.75)'},
        {boxShadow:'0 0 0 1px #bafffa4a',filter:'brightness(1)'}],{duration:520,easing:'ease-out'});
    }
  }
  filter(value){
    this.category=value;
    for(const btn of $('categories').children)btn.setAttribute('aria-pressed',String(btn.dataset.value===value));
    const tray=$('parts');
    tray.dataset.filter=value;
    for(const btn of tray.children)btn.hidden=value!=='all'&&btn.dataset.category!==value;
    tray.scrollLeft=tray.scrollTop=0;
  }
  aimBanner(p){
    const banner=$('aimBanner');
    banner.hidden=!p;
    if(!p)return;
    const s=PARTS[p.type];
    banner.dataset.kind=s.fcs?'fcs':'weapon';
    $('aimPart').textContent=s.name+' · '+aimStats(s);
    $('aimFacing').textContent='朝向 '+facingText(p);
  }
  updateBuilder(b){
    const m=measure(b.plan),ratio=m.thrust/(m.mass*GRAVITY),lift=m.lift/(m.mass*GRAVITY);
    const front=Math.round(100*m.frontWeightRatio);
    const rows=[['总重',m.mass.toFixed(1)+' kg'],['前后配重',m.wheels?'前 '+front+'% / 后 '+(100-front)+'%':'无车轴'],
      ['悬架承重',m.loadRating],['轮驱极速',m.wheels?'约 '+Math.round(m.wheelSpeed*3.6)+' km/h':'无驱动轮'],
      ['结构总耐久',m.totalHp+' HP'],
      ['电量',m.maxEnergy+' Wh · '+m.batteries+' 组'],['滑行微充','+'+m.rechargeRate+' Wh/s'],
      ['驱动轮',m.wheels+' 个'],['不倒翁',m.gyros+' 个'],['弹射弹簧',m.springs?m.springs+' 个 / '+Number(m.springCost.toFixed(1))+' Wh':'未装'],
      ['重心高度',m.center.y.toFixed(2)+' 米'],['推力',m.thrust+' N'],['推重比',ratio.toFixed(2)],['浮力',lift>1?'可升空':lift>0?'减重 '+Math.round(lift*100)+'%':'无']];
    const warning=Math.abs(m.moment.y)>55?'喷射偏航':Math.abs(m.net.x)>1?'侧向推力':m.net.y>0?'向上推力':m.net.z>0?'反向推力':'';
    const distribution='<div class="distribution" style="--front:'+front+'%" aria-hidden="true"></div>'+
      (m.weightAdvice?'<small class="caution">'+m.weightAdvice+'</small>':'');
    const advice=[m.balance===m.weightAdvice?'':m.balance,warning].filter(Boolean).join(' · ');
    const seconds=n=>Number.isFinite(n)?n.toFixed(1)+' 秒':'∞';
    const coverage=b.plan.filter(p=>PARTS[p.type].fcs).map(p=>PARTS[p.type].angle+'° '+facingText(p));
    const fcs=coverage.length?[...new Set(coverage)].join('<br>'):'无火控 · 固定直射';
    const fire=m.weapons||m.angles.length?'<dl class="consumption fireStats">'+
      '<dt>火控索敌</dt><dd>'+fcs+'</dd><dt>开火功耗</dt><dd>'+m.fireWatts+' W + '+m.pulseCost+' Wh</dd>'+
      '<dt>连射续航</dt><dd>约 '+seconds(m.fireSeconds)+'</dd></dl>'+
      (m.fireSeconds<2.5?'<small class="caution overload">火力高耗电 · 建议多装电池</small>':''):'';
    const consumption='<dl class="consumption" title="平路估算，气球充气，弹射单独计费">'+
      '<dt>巡航功耗</dt><dd>'+m.cruiseW.toFixed(1)+' W</dd>'+
      '<dt>巡航续航</dt><dd>'+seconds(m.cruiseSeconds)+'</dd>'+
      '<dt>全开功耗</dt><dd>'+m.fullW.toFixed(1)+' W</dd>'+
      '<dt>满喷续航</dt><dd>'+(m.thrust?seconds(m.boostSeconds):'无推进器')+'</dd></dl>'+
      (m.highPower?'<small class="caution overload">功耗偏高 · 建议加装电池或精简耗电件</small>':'');
    $('stats').innerHTML='<strong>'+icon('game')+'车辆体检<em>'+b.plan.length+' 件</em></strong>'+
      rows.map(([k,val])=>'<div class="'+(k==='电量'||k==='驱动轮'?'group':'')+'">'+k+'<b>'+val+'</b></div>'+
        (k==='前后配重'?(m.wheels?distribution:'')+fire:k==='滑行微充'?consumption:'')).join('')+
      (advice?'<small>'+advice+'</small>':'');
    if(m.col){
      $('stats').insertAdjacentHTML('beforeend','<div class="centers"><b>质心</b><b>气动中心</b></div><small class="diagnosis">'+m.aeroAdvice+'</small>');
    }
    const aiming=isAimed(b),button=$('pitch').parentElement;
    button.hidden=!b.canPitch;
    $('tools').classList.toggle('deleting',b.tool==='delete');
    $('pitch').textContent=aiming?AIM_PITCH[b.aimPitch]:PITCH[b.pitch];
    button.ariaLabel='俯仰 · '+$('pitch').textContent;
    button.title=aiming?'切换瞄准俯仰角 · '+facingText(b.placement()):'切换喷射朝向';
    const symbol=button.querySelector('i'),key=aiming?'target':'jet';
    if(symbol.dataset.i!==key){symbol.dataset.i=key;symbol.innerHTML=icon(key);}
    $('undo').disabled=!b.history.length;
    for(const btn of document.querySelectorAll('#parts button,#presets button,#tools button')){
      const {act,value}=btn.dataset;
      const on=act==='direction'?Number(value)===b.rot:act==='part'?value===b.type&&b.tool==='place':act==='preset'?
        JSON.stringify(b.plan)===JSON.stringify(PRESETS[value].parts):act===b.tool;
      const selected=on&&!btn.classList.contains('active')&&act==='part';
      if(selected&&btn.hidden)this.filter(category(value));
      btn.classList.toggle('active',on);btn.setAttribute('aria-pressed',on);
      if(selected||act==='preset'&&on)btn.scrollIntoView({block:'nearest',inline:'nearest'});
    }
  }
  instruments(body){
    const flying=!!body.col&&body.air>.09;
    const stall=body.stall>.2;
    const flight=$('flight');
    flight.hidden=!flying;
    if(flying){
      const angle=Math.round(body.aoa);
      flight.classList.toggle('stall',stall);
      flight.textContent=stall?'失速！压头增速 · '+angle+'°':
        '滑翔中 · 攻角 '+(angle>0?'+':'')+angle+'° · 升重比 '+body.liftRatio.toFixed(2);
    }
    if(this.flying!==flying||this.moto!==body.moto){
      this.moto=body.moto;
      this.flying=flying;
      document.querySelector('.keytip').textContent=flying?
        'S / ↓ 抬头　·　↑ 压头　·　A / D 滚转　·　松开 W 滑翔':
        body.moto?'W / S 油门与制动　·　A / D 压弯　·　↓ 翘头　·　↑ 前压':
        'WASD 驾驶　·　空格 喷射　·　Shift 漂移　·　F 开火　·　Esc 暂停';
    }
    $('travel').hidden=!body.wheels;
    this.corners.fill(0);
    for(const n of body.tires){
      const row=n.front?0:2;
      const r=n.compression/n.stroke;
      for(let j=0;j<2;j++){
        if(n.lateral*(j?1:-1)<0)continue;
        this.corners[row+j]=Math.max(r,this.corners[row+j]);
      }
    }
    this.bars.forEach((bar,i)=>{
      const value=this.corners[i];
      bar.style.setProperty('--stroke',value.toFixed(3));
      bar.classList.toggle('bottom',value>.78);
    });
  }
  equipment(body){
    const armed=!!body.guns.length&&!body.driverDead;
    if(this.autoFire&&(!body.heads.length||!body.guns.length))this.setAutoFire(false);
    const canPitch=!!(body.moto||body.wings||body.lift);
    const pitchKeys=canPitch||body.air>.12;
    const valveText=(this.compact?'':'G ')+(body.float?'收气球':'放气球');
    if(body.lift&&this.valve.textContent!==valveText)this.valve.textContent=valveText;
    // linkMounts replaces the guns array on assembly, damage and repair.
    if(this.mounts===body.guns&&this.armed===armed&&this.pitchKeys===pitchKeys)return;
    this.mounts=body.guns;this.armed=armed;this.pitchKeys=pitchKeys;
    $('fire').hidden=$('autoFire').hidden=!armed;
    this.boost.hidden=!body.thrust;
    $('launchSpring').hidden=!body.springs;
    this.valve.hidden=!body.lift;
    if(this.canPitch!==canPitch){
      this.canPitch=canPitch;
      this.stickEl.classList.toggle('steering',!canPitch);
      this.stickEl.ariaLabel=canPitch?'方向与俯仰虚拟摇杆':'转向摇杆';
      if(!canPitch)this.stick.y=0;
    }
    $('dpad').classList.toggle('steering',!pitchKeys);
    for(const [id,tap] of this.taps){
      if(tap.btn.hidden||(!pitchKeys&&tap.btn.dataset.code.startsWith('Pitch'))){
        this.taps.delete(id);this.syncPads();
      }else if(tap.boost&&this.boost.hidden){
        tap.boost=false;this.syncPads();
      }
    }
  }
  drive(body,run,save){
    this.instruments(body);
    this.equipment(body);
    const combat=$('combat'),frozen=body.frostTime>0,lock=body.lock;
    const warning=this.radar.status(run.rescue?[]:body.radarLocks,this.compact,this.autoFire);
    combat.hidden=body.driverDead||warning||(!body.weapons&&!frozen);
    if(!combat.hidden){
      combat.dataset.status=frozen?'ice':body.depleted?'empty':lock?'lock':body.firing?'active':'ready';
      combat.textContent=frozen?'❄ 车身结霜打滑 · '+body.frostTime.toFixed(1)+' s':
        body.depleted?'武装断电 · 回充中':lock?'🎯 '+facingText(lock.head.p)+' · 锁定 '+Math.round(lock.distance)+' m':
        body.firing?(body.heads.length?'火控索敌中 · 待命':'无火控 · 固定直射'):
        this.autoFire?'自动锁射 · 待命':'武装就绪 · '+(this.compact?'按住开火':'F 开火');
    }
    $('rank').textContent=run.player.rank+'/'+run.standings.length;
    $('mileage').textContent=(run.player.s/1000).toFixed(2)+' / '+(run.length/1000).toFixed(1)+' km';
    $('raceLine').firstElementChild.style.transform='scaleX('+Math.min(1,run.player.s/run.length)+')';
    const effects=Object.entries(body.powers).filter(([,t])=>t>run.arena.time)
      .map(([key,t])=>labels[key]+(key==='coins'?'':' '+(t-run.arena.time).toFixed(1)+'s'));
    if(body.depleted)effects.unshift('断电保护 · '+Math.max(.1,body.recoverySeconds).toFixed(1)+' 秒后恢复动力');
    $('power').classList.toggle('depleted',body.depleted);
    $('power').hidden=!effects.length;$('power').textContent=effects.join(' · ');
    const condition=$('terrain'),hint=run.highland?body.terrainHint:'';
    if(condition.dataset.kind!==hint){
      condition.dataset.kind=hint;condition.hidden=!hint;
      condition.textContent=({mud:'🟤 湿滑泥潭 · 抓地不足',water:'🌊 溪流涉水',rock:'⛰️ 乱石陡坡',gravel:'🪨 碎石坑洼'})[hint]||'';
    }
    if(run.trials||run.highland){
      const route=run.highland?highland:trials;
      const height=run.highland?highland.heightAt(body.s,highland.locate(body.pos.x,body.pos.z,body.s).x):body.pos.y;
      $('mileage').textContent='海拔 '+Math.round(height)+' m / '+route.peak+' m';
      $('cp').textContent='CP '+run.checkpoint+'/'+run.total;
      $('stageName').textContent=route.STAGES[run.checkpoint];
      $('timer').textContent=clockText(run.time);$('faults').textContent=run.faults;
    }
    if(run.park){
      $('cp').textContent='CP '+run.checkpoint+'/'+TOTAL;
      const next=ROWS.find(r=>r.s>body.s&&r.s-body.s<100&&r.s>60&&
        (r.kind!=='pin'||run.arena.pins.some(o=>o.h===r.parts[0]&&!o.until)));
      let hint;
      if(next){
        const {kind,sign,parts,side}=next;
        hint=kind==='wall'?(sign===1?'右切 ↗':'↖ 左切'):
          kind==='arm'?(side?'守中线':body.springs?'弹射越杆':'看缝过杆'):
          kind==='hammer'?'摆锤来袭':kind==='slider'?'绕推墙':kind==='pin'?'避弹柱':
          kind==='island'?'居中跳':kind==='funnel'?'向中收':
          opening(parts[0],run.arena.time)>.65?'闸门开':'闸门合';
      }
      $('stageName').textContent=hint?hint+' '+Math.ceil(next.s-body.s)+'m':STAGES[run.checkpoint]||'已通关';
      $('timer').textContent=clockText(run.time);$('faults').textContent=run.faults;
    }
    const ready=!body.springs?'未装':!body.canAffordSpring?'电量不足':body.cooldown>0?body.cooldown.toFixed(1)+'s':'就绪';
    $('ready').textContent='E 弹射 '+ready;
    $('ready').classList.toggle('lit',ready==='就绪');
    $('launchSpring').disabled=!body.springs||body.cooldown>0;
    $('launchSpring').textContent=body.cooldown>0?ready:'弹射';
    $('speed').textContent=Math.round(body.speed*3.6);$('distance').textContent=Math.floor(run.distance)+' 米';
    $('personal').textContent=Math.floor(save.bestDistance)+' 米';
    $('jump').textContent=run.jump.toFixed(1)+' 米';$('score').textContent=run.score;
    const {energy,integrity,worstPart:part}=body;
    const low=energy<=.25,critical=part?.percent<=45||integrity<.6;
    $('fuel').classList.toggle('low',low);
    $('fuel').classList.toggle('depleted',body.depleted);
    $('fuel').classList.toggle('charging',body.powerW>0&&!body.depleted);
    $('fuel').classList.toggle('critical',critical);
    $('fuel').classList.toggle('hurt',integrity<1);
    $('energy').firstElementChild.style.transform='scaleX('+energy+')';
    $('integrity').firstElementChild.style.transform='scaleX('+integrity+')';
    const life=body.driverHp/body.driverMaxHp,hp=Math.ceil(body.driverHp);
    $('driverHealth').firstElementChild.style.transform='scaleX('+life+')';
    $('driverHealth').setAttribute('aria-valuenow',hp);
    $('driverHp').textContent=hp;
    $('driverLabel').textContent=body.driverDead?'驾驶员阵亡':'驾驶员';
    $('fuel').dataset.life=life<=.25?'critical':life<=.5?'low':'healthy';
    $('drive').style.setProperty('--hit',String(body.driverDead?1:body.driverHitFlash));
    const percent=Math.round(energy*100),health=Math.floor(100*integrity);
    $('energy').setAttribute('aria-valuenow',percent);
    $('integrity').setAttribute('aria-valuenow',health);
    $('charge').textContent=body.infinite?'∞':percent+'%';
    const watts=Number(body.powerW.toFixed(1));
    $('watts').textContent=body.depleted?'断电回充中':(watts>0?'+':'')+watts+' W';
    $('health').textContent=health+'%';
    $('capacity').textContent=body.maxEnergy+' Wh · '+body.batteries+' 组';
    $('damage').textContent=!body.fragile?'坚固无损':part?part.name.replace('左纳乌','')+' '+part.percent+'%':
      body.debris.length?'飞脱 '+body.debris.length+' 件':'车身耐久';
  }
}
