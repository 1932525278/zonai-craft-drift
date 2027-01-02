// One WebRTC connection per guest. WebSocket also carries snapshots if ICE fails.
import {PRESETS} from './presets.js';
const MAP={parkour:'云端秋名山',coast:'阳光海崖 · 1 km',highland:'青山溪谷越野',trials:'摩托窄路攀登'};
const $=id=>document.getElementById(id);
const safe=s=>String(s).replace(/[<>&"']/g,c=>'&#'+c.charCodeAt(0)+';');
const opts=(items,selected)=>Object.entries(items).map(([k,v])=>'<option value="'+k+'" '+(String(selected)===k?'selected':'')+'>'+safe(v)+'</option>').join('');
const button=(key,text,cls='')=>'<button type="button" data-net="'+key+'" class="'+cls+'">'+text+'</button>';
const field=(id,label,choices,val,off=false)=>'<label>'+label+'<select id="'+id+'" '+(off?'disabled':'')+'>'+opts(choices,val)+'</select></label>';
const plain=s=>{try{return JSON.parse(s)}catch{return null}};
const now=()=>performance.now();
const lobbyURL='https://race-room-v14.netlify.app/';
const fixedGate=location.hostname.endsWith('.trycloudflare.com')?lobbyURL:'';

// A monotonic local timer needs no clock synchronization between devices.
const direct=l=>l?.ch?.readyState==='open'&&!['closed','failed','disconnected'].includes(l.pc.connectionState);
class Meter {
 constructor(){this.sent=new Map();this.samples=[];this.since=now();this.updated=0;this.seq=0}
 ping(){
  const t=now();
  for(const [i,s] of this.sent)if(t-s>=6000)this.sent.delete(i);
  this.sent.set(++this.seq,t);return this.seq;
 }
 reply(i){
  if(!this.sent.has(i))return;
  const t=now(),ms=t-this.sent.get(i);this.sent.delete(i);
  if(ms>=6000||document.hidden)return;
  if(t-this.updated>=6000)this.samples=[];
  this.samples.push(Math.max(1,Math.round(ms)));
  if(this.samples.length>3)this.samples.shift();
  this.updated=t;
 }
 value(t){
  if(t-(this.updated||this.since)>=6000)return '超时';
  if(!this.samples.length)return '测量中';
  return this.samples.length<3?this.samples.at(-1):[...this.samples].sort((a,b)=>a-b)[1];
 }
}
const latencyText=v=>typeof v==='number'?v+' ms':v;
function drawMeter(el,value,label){
 const text=(label?label+' ':'')+latencyText(value);
 if(el.textContent===text)return;
 el.textContent=text;
 el.dataset.rtt=typeof value==='number'?(value<90?'fast':value<180?'mid':'slow'):value==='超时'?'slow':'wait';
}
export class Room {
 constructor(callbacks){
  this.cb=callbacks;this.links=new Map();this.list=[];this.nick='';this.pending='';
  const dialog=this.dialog=document.createElement('dialog');dialog.id='multiplayer';
  dialog.innerHTML='<div class="pit"><header><div><small id="netOver"></small><h2 id="netHeading"></h2></div><span class="latency" id="netServer" hidden title="本机到房间服务器的往返延迟"></span>'+button('close','×','netClose')+'</header><div id="pitBody"></div><p class="netMessage" role="status" id="netMessage"></p></div>';
  document.body.append(dialog);
  dialog.querySelector('button').ariaLabel='退出联机';
  dialog.addEventListener('click',e=>{
   const b=e.target.closest('button[data-net]');if(b){b.blur();this.act(b.dataset.net)}
  });
  dialog.addEventListener('submit',e=>{e.preventDefault();this.act(e.target.dataset.submit)});
  dialog.addEventListener('change',e=>{
   if(e.target.id==='netCar')this.send({t:'car',...this.selection()});
   else if(this.room)this.send({t:'config',...this.config()});
   else if(e.target.id==='netMap'){
    $('netCar').value=e.target.value==='trials'?5:6;
    $('netCar').disabled=e.target.value==='trials';
   }
  });
  dialog.addEventListener('cancel',e=>{e.preventDefault();this.act('close')});
  this.status=document.createElement('div');this.status.id='netBadge';this.status.hidden=true;$('drive').append(this.status);
  this.status.innerHTML='<span id="netRoute"></span><span class="latency" id="netDriveServer"></span><span class="latency" id="netDirect" hidden></span>';
  document.addEventListener('visibilitychange',()=>{
   if(!document.hidden&&this.open&&this.id)this.startMeters();
  });
  this.banner=document.createElement('div');this.banner.id='netCountdown';this.banner.hidden=true;document.body.append(this.banner);
  try{this.nick=localStorage.getItem('race.nick')||''}catch{}
 }
 startMeters(){
  clearInterval(this.poll);
  this.serverMeter=new Meter();
  for(const l of this.links.values())l.meter=new Meter();
  $('netServer').hidden=false;
  const poll=()=>{
   if(!this.open||document.hidden)return;
   this.send({t:'ping',seq:this.serverMeter.ping()});
   for(const l of this.links.values())if(direct(l)&&l.ch.bufferedAmount<16384){
    try{l.ch.send(JSON.stringify({k:'ping',seq:l.meter.ping()}))}catch{}
   }
   this.renderMeters();
  };
  poll();this.poll=setInterval(poll,2000);
 }
 renderMeters(){
  if(!this.serverMeter)return;
  const t=now(),v=this.serverMeter.value(t);
  drawMeter($('netServer'),v,'服务器');
  drawMeter($('netDriveServer'),v,'服务器');
  const peers=[...this.links.values()].filter(direct),out=$('netDirect');
  out.hidden=!peers.length;
  if(peers.length){
   const all=peers.map(l=>l.meter.value(t));
   const worst=all.includes('超时')?'超时':all.includes('测量中')?'测量中':Math.max(...all);
   drawMeter(out,worst,peers.length>1?'直连最高':'P2P');
  }
  for(const badge of this.dialog.querySelectorAll('[data-peer]')){
   const link=this.links.get(badge.dataset.peer);
   badge.hidden=!direct(link);
   if(!badge.hidden)drawMeter(badge,link.meter.value(t),'');
  }
 }
 get owner(){return this.room?.owner===this.id}
 get visible(){return this.dialog.open}
 get open(){return this.ws?.readyState===1}
 message(s){$('netMessage').textContent=s}
 screen(heading,sub,body){
  if(!this.visible)this.dialog.showModal();
  $('netHeading').textContent=heading;$('netOver').textContent=sub;
  $('pitBody').innerHTML=body;this.message('');
 }
 enter(map){
  this.map=map;const url=new URL(location.href);
  const code=url.searchParams.get('room');
  this.pending=/^\d{6}$/.test(code)?code:'';
  // GitHub Pages only hosts static assets. Never open a WebSocket against Pages.
  if(location.hostname==='1932525278.github.io'&&location.pathname.startsWith('/zonai-craft-drift/')){
    location.assign(lobbyURL+(this.pending?'?room='+this.pending:''));
    return;
  }
  this.identity();
 }
 identity(){
  this.screen('车手报到',this.pending?'加入房间 '+this.pending:'多人联机','<form data-submit="login"><label>车手昵称<input id="netNick" placeholder="输入昵称" maxlength="12" autocomplete="nickname" required value="'+safe(this.nick)+'"></label><div class="netActions">'+button('close','返回单机')+'<button class="primary" type="submit">'+(this.pending?'加入房间':'进入联机大厅')+'</button></div></form>');
  $('netNick').focus();
 }
 connect(){
  clearTimeout(this.retry);if(!$('netNick'))return;
  this.nick=$('netNick').value.trim();
  if(!/^[\p{L}\p{N}_· -]{1,12}$/u.test(this.nick))return this.message('请输入 1～12 个汉字、字母、数字或空格');
  if(this.open)return this.send({t:'hello',name:this.nick});
  if(this.ws?.readyState===0)return;
  this.message('正在连接房间服务器…');
  const ws=this.ws=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/race');
  const timer=setTimeout(()=>{if(ws.readyState===0)ws.close()},10000);
  ws.onopen=()=>{clearTimeout(timer);this.send({t:'hello',name:this.nick})};
  ws.onmessage=e=>{if(ws===this.ws)this.handle(plain(e.data))};
  ws.onclose=()=>{
   clearTimeout(timer);
   if(ws!==this.ws)return;
   const reconnect=!!this.id||this.failures>0;
   const lastRoom=this.room?.code||this.pending;
   this.disconnect();this.pending=lastRoom;this.identity();
   if(!fixedGate&&!reconnect){this.message('请从联机网址进入，或返回单机。');return}
   this.failures=(this.failures||0)+1;
   this.message('连接中断，正在重新连接大厅。比赛进度不会恢复。');
   const nick=this.nick;
   this.retry=setTimeout(()=>{
    if(!this.visible||!$('netNick')||$('netNick').value!==nick)return;
    if(fixedGate&&this.failures>=3){location.replace(fixedGate+(lastRoom?'?room='+lastRoom:''));return}
    this.connect();
   },Math.min(15000,1800*this.failures));
  };
 }
 disconnect(){
  clearInterval(this.poll);this.serverMeter=null;$('netServer').hidden=true;
  clearTimeout(this.retry);
  const socket=this.ws;this.ws=null;socket?.close();
  this.clean();this.room=null;this.id=null;
 }
 clean(){
  this.stopGame();
  for(const {pc} of this.links.values())pc?.close();
  this.links.clear();
 }
 stopGame(){
  if(this.inRace){this.inRace=false;this.cb.back()}
  this.status.hidden=this.banner.hidden=true;
  document.body.classList.remove('onlineRace');
 }
 send(m){
  if(this.open&&(m.t!=='data'||this.ws.bufferedAmount<130000))this.ws.send(JSON.stringify(m));
 }
 config(){return {bots:+$('netBots').value,map:$('netMap').value,difficulty:$('netDifficulty').value}}
 settings(r,off=false){
  return '<div class="netFields">'+field('netMap','赛道',MAP,r.map,off)+field('netBots','人机数量',Array.from({length:11},(_,i)=>i+' 辆'),r.bots,off)+
   field('netDifficulty','人机难度',{easy:'休闲',normal:'标准',hard:'狂暴'},r.difficulty,off)+'</div>';
 }
 selection(){const car=+$('netCar').value;return {car,plan:car===7?this.cb.blueprint():undefined}}
 cars(value){
  const names=PRESETS.map(p=>p.name);
  if(this.cb.blueprint())names.push('车库 · 自制赛车');
  return field('netCar',(this.room?.map??this.map)==='trials'?'窄路限定 · 摩托':'我的赛车',names,value,(this.room?.map??this.map)==='trials')
 }
 lobby(){
  this.screen('联机大厅',this.nick+' · 无密码房间',
    '<div class="netTop">'+button('new','＋ 创建房间','primary')+button('rename','改昵称')+'</div>'+
    '<form data-submit="join" class="netJoin"><input id="netCode" placeholder="六位房间号" aria-label="房间号" inputmode="numeric" maxlength="6" required><button>加入</button></form>'+
    '<div class="netLine"><b>可见房间</b>'+button('refresh','刷新')+'</div><div id="netList"></div>');
  this.rooms();
 }
 rooms(){
  if(!$('netList'))return;
  $('netList').innerHTML=this.list.length?this.list.map(r=>'<div class="netRow"><span><b>'+safe(r.name)+' 的房间</b><small>'+r.code+' · '+MAP[r.map]+' · '+r.count+'/8 人 · '+r.bots+' 人机</small></span>'+
   (r.phase!=='open'?'<em>比赛中</em>':r.count===8?'<em>已满</em>':button(r.code,'加入','primary'))+'</div>').join(''):'<p class="emptyRooms">还没有房间，创建一个邀请朋友吧。</p>';
 }
 members(){
  if(!$('netTeam')||!this.room)return;
  const r=this.room;
  $('netTeam').innerHTML=r.players.map((p,i)=>{
   const id=this.owner?p.id:r.owner;
   const link=this.links.get(id);
   const route=p.id===this.id?'你':(!this.owner&&p.id!==r.owner)?'队友':link?.ch?.readyState==='open'?'直连':link?.pc?.connectionState==='connecting'?'连接中':'转发';
   const meter=p.id!==this.id&&(this.owner||p.id===r.owner)?'<span class="peerTime" data-peer="'+id+'"></span>':'';
   return '<div class="netRow"><strong>'+(i+1)+'</strong><span><b>'+safe(p.name)+'</b><small>'+(PRESETS[p.car]?.name||'车库 · 自制赛车')+' · '+route+meter+'</small></span><em class="'+(p.ready?'good':'')+'">'+(i===0?'房主':p.ready?'已准备':'待准备')+'</em></div>';
  }).join('');
  this.renderMeters();
 }
 pit(){
  const r=this.room,me=r.players.find(p=>p.id===this.id);
  const all=r.players.every(p=>p.id===r.owner||p.ready);
  this.screen('房间 '+r.code,r.players.length+'/8 真人 · '+r.bots+' 人机 · '+(this.owner?'你是房主':'你是车手'),
   '<div class="netGrid"><div>'+this.settings(r,!this.owner)+this.cars(me.car)+'<div class="netLine">'+button('copy','复制邀请链接')+'<small>无需密码</small></div><input id="netInvite" aria-label="邀请链接" readonly hidden></div><div id="netTeam"></div></div>'+
   '<div class="netActions">'+button('leave',this.owner?'解散房间':'退出房间')+(this.owner?
    '<button data-net="start" class="primary" '+(!all?'disabled':'')+'>'+(all?'开始比赛':'等待准备')+'</button>':
    button('ready',me.ready?'取消准备':'准备就绪','primary'))+'</div>');
  this.members();
  this.message(this.reason||(this.owner?'更改赛场设置会取消准备。比赛时房主请保持前台。':r.map==='trials'?'窄路赛道统一使用摩托。':'开赛前可换车，选好后请准备。'));
  this.reason='';
 }
 act(key){
  const r=this.room;
  if(key==='close'){
    if(r){this.send({t:'leave'});return}
    this.failures=0;this.disconnect();this.dialog.close();this.setRoomURL();return;
  }
  if(key==='login')this.connect();
  if(key==='rename'){this.pending='';this.identity()}
  if(key==='back')this.lobby();
  if(key==='refresh')this.send({t:'list'});
  if(key==='new'){
   this.screen('创建房间','好友竞速 · 可单人带人机开赛',this.settings({map:this.map,bots:3,difficulty:'normal'})+
    this.cars(this.map==='trials'?5:6)+'<div class="netActions">'+button('back','返回大厅')+button('create','创建并进入','primary')+'</div>');
  }
  if(key==='create')this.send({t:'create',...this.config(),...this.selection()});
  if(key==='join'||/^\d{6}$/.test(key)){
   const code=key==='join'?$('netCode').value.trim():key;
   if(!/^\d{6}$/.test(code))return this.message('请输入六位房间号');
   this.send({t:'join',code});
  }
  if(key==='copy'){
   const box=$('netInvite');box.value=fixedGate?fixedGate+'?room='+r.code:location.href;
   const select=()=>{box.hidden=false;box.focus();box.select();this.message('长按复制邀请链接，发给好友')};
   if(!navigator.clipboard)return select();
   navigator.clipboard.writeText(box.value).then(()=>this.message('链接已复制，发给朋友即可加入'),select);
  }
  if(key==='ready')this.send({t:'ready',value:!r.players.find(p=>p.id===this.id).ready});
  if(key==='start'||key==='leave')this.send({t:key});
 }
 setRoomURL(code){
  const u=new URL(location.href);if(code)u.searchParams.set('room',code);else u.searchParams.delete('room');
  history.replaceState(null,'',u);
 }
 exitRace(){this.send({t:this.owner?'abort':'leave'})}
 handle(m){
  if(!m)return;
  switch(m.t){
   case 'error':this.message(m.text);break;
   case 'pong':this.serverMeter?.reply(m.seq);this.renderMeters();break;
   case 'welcome':
    this.failures=0;this.id=m.id;this.nick=m.name;this.startMeters();
    try{localStorage.setItem('race.nick',this.nick)}catch{}
    this.lobby();
    if(this.pending){this.send({t:'join',code:this.pending});this.pending=''}
    break;
   case 'list':this.list=m.rooms;this.rooms();break;
   case 'room':
    this.room=m.room;this.setRoomURL(this.room.code);this.syncPeers();
    if(this.room.phase==='open')this.pit();
    else if(this.inRace)this.cb.roster(this.room.players);
    break;
   case 'back':this.reason=m.why;this.stopGame();break;
   case 'left':
    this.clean();this.room=null;this.setRoomURL();this.lobby();if(m.why)this.message(m.why);break;
   case 'signal':this.signal(m.from,plain(m.payload));break;
   case 'data':this.receive(m.from,m.payload);break;
   case 'load':
    this.room=m.room;this.dialog.close();this.inRace=true;document.body.classList.add('onlineRace');
    this.status.hidden=this.banner.hidden=false;this.banner.textContent='准备赛道…';
    try{this.cb.load(this.room,m.seed,this.id);this.send({t:'loaded',round:this.room.round})}
    catch(e){console.error(e);this.send({t:'abort'})}
    break;
   case 'go':if(this.inRace&&this.room.round===m.round)this.cb.go();break;
  }
 }
 syncPeers(){
  const ids=this.room.players.map(p=>p.id).filter(id=>id!==this.id&&(this.owner||this.room.owner===id));
  for(const [id,l] of this.links)if(!ids.includes(id)){l.pc?.close();this.links.delete(id)}
  for(const id of ids)if(!this.links.has(id))this.link(id);
  this.renderMeters();
 }
 link(id){
  if(!window.RTCPeerConnection)return;
  let pc;
  try{pc=new RTCPeerConnection({iceServers:[{urls:['stun:stun.hitv.com:3478','stun:stun.douyucdn.cn:18000','stun:stun.miwifi.com:3478']}]})}
  catch{return}
  const l={pc,meter:new Meter(),pending:[],queue:Promise.resolve(),send:m=>this.send({t:'signal',to:id,payload:JSON.stringify(m)})};
  this.links.set(id,l);
  pc.onicecandidate=e=>{if(e.candidate)l.send({ice:e.candidate})};
  const attach=ch=>{
   l.ch=ch;
   ch.onopen=ch.onclose=()=>this.members();
   pc.onconnectionstatechange=()=>{if(this.links.get(id)===l)this.members()};
   ch.onmessage=e=>{
    if(this.links.get(id)!==l||l.ch!==ch||typeof e.data!=='string')return;
    if(e.data.length<80){
     const pulse=plain(e.data);
     if(pulse?.k==='pong'){l.meter.reply(pulse.seq);this.renderMeters();return}
     if(pulse?.k==='ping'){
      const t=now();
      if(Number.isSafeInteger(pulse.seq)&&pulse.seq>0&&t-(l.echoAt??-1000)>250&&ch.readyState==='open'){
       l.echoAt=t;try{ch.send(JSON.stringify({k:'pong',seq:pulse.seq}))}catch{}
      }
      return;
     }
    }
    this.receive(id,e.data);
   };
  };
  if(this.owner){
   attach(pc.createDataChannel('race',{ordered:false,maxRetransmits:0}));
   pc.createOffer().then(o=>pc.setLocalDescription(o)).then(()=>l.send({sdp:pc.localDescription})).catch(()=>pc.close());
  }else pc.ondatachannel=e=>attach(e.channel);
 }
 signal(id,m){
  const l=this.links.get(id);if(!l||!m)return;
  const pc=l.pc;
  l.queue=l.queue.then(async()=>{
   if(m.sdp){
    if(m.sdp.type!==(this.owner?'answer':'offer'))return;
    await pc.setRemoteDescription(m.sdp);
    if(!this.owner){await pc.setLocalDescription(await pc.createAnswer());l.send({sdp:pc.localDescription})}
    for(const ice of l.pending.splice(0))await pc.addIceCandidate(ice).catch(()=>{});
   }else if(m.ice){
    if(pc.remoteDescription)await pc.addIceCandidate(m.ice).catch(()=>{});
    else if(l.pending.length<40)l.pending.push(m.ice);
   }
  }).catch(()=>pc.close());
 }
 receive(id,s){
  if(!this.inRace||typeof s!=='string'||s.length>(this.owner?700:48000))return;
  const msg=plain(s);
  if(!msg||msg.round!==this.room.round)return;
  if(this.owner&&msg.k==='i')this.cb.input(id,msg);
  if(!this.owner&&id===this.room.owner&&msg.k==='s'){
    try{this.cb.frame(msg)}catch(e){console.warn('Invalid race frame',e);this.send({t:'leave'})}
  }
 }
 transmit(m){
  if(!this.inRace)return;
  const round=this.room.round,payload=JSON.stringify({...m,round});
  if(payload.length>48000)return;
  const ids=[];
  for(const p of this.room.players){
   if(p.id===this.id||!this.owner&&p.id!==this.room.owner)continue;
   const {ch,pc}=this.links.get(p.id)||{};
   if(!m.done&&ch?.readyState==='open'&&!['disconnected','failed'].includes(pc.connectionState)){
    if(ch.bufferedAmount<65536)try{ch.send(payload);continue}catch{}
    else continue;
   }
   if(this.owner)ids.push(p.id);
   else this.send({t:'data',round,to:p.id,payload});
  }
  // Send a single uplink copy. The reliable final frame must survive congestion.
  if(ids.length&&(m.done||this.ws.bufferedAmount<130000))
   this.send({t:'fanout',ids,round,payload,final:!!m.done});
 }
 hud(r){
  const count=this.room.players.length-1;
  const connected=[...this.links.values()].filter(direct).length;
  const mode=count?(this.owner?connected+'/'+count+' 直连':connected?'P2P 直连':'服务器转发'):'房主';
  const route=this.room.code+' · '+mode+(r.cutoff?' · 余 '+Math.max(0,Math.ceil(r.cutoff-r.time))+'s':'');
  if($('netRoute').textContent!==route)$('netRoute').textContent=route;
  const wait=!r.authority&&r.lastArrival&&now()-r.lastArrival>2000;
  const label=!r.started?'等待车手…':r.countdown>0?Math.ceil(r.countdown):wait?'等待房主…':r.player.time!=null?'已冲线 · 等待结算':'';
  this.banner.hidden=!label||r.finished;this.banner.textContent=label;
 }
}
