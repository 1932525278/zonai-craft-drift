// Mac hosts the page, lobby and signaling. Physics runs in the owner's browser.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {gzipSync}=require('node:zlib');
const {randomBytes,randomInt}=require('node:crypto');
const {WebSocketServer}=require('./vendor/ws');
const root=path.resolve(__dirname,'..'), files=new Map();
const types={'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.webmanifest':'application/manifest+json'};
const sources=fs.readdirSync(path.join(root,'src')).filter(x=>/^[a-z0-9-]+\.js$/.test(x)&&!x.startsWith('trailer-'));
const preloads=[...sources.map(x=>'src/'+x),'vendor/three.module.min.js','vendor/rapier.mjs'];
for(const name of ['index.html','styles.css','online.css','manifest.webmanifest',...preloads]){
 const f=path.join(root,name);
 if(!fs.lstatSync(f).isFile())throw Error('Unexpected asset');
 let buf=fs.readFileSync(f);
 if(name==='index.html')buf=Buffer.from(buf.toString().replace('</head>',preloads.map(s=>'<link rel="modulepreload" href="./'+s+'">').join('')+'</head>'));
 files.set('/'+name,{buf,gz:gzipSync(buf,{level:7}),type:types[path.extname(f)]});
}
const server=http.createServer((req,res)=>{
 const url=req.url.split('?')[0],file=files.get(url==='/'?'/index.html':url);
 if(!file||!['GET','HEAD'].includes(req.method))return res.writeHead(404).end();
 const gzip=/\bgzip\b/.test(req.headers['accept-encoding']||'');
 const data=gzip?file.gz:file.buf;
 res.writeHead(200,{'Content-Type':file.type+'; charset=utf-8','Content-Length':data.length,
  'Cache-Control':url.startsWith('/vendor/')?'public, max-age=86400':'no-cache',
  'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY',
  'Permissions-Policy':'camera=(),microphone=()',Vary:'Accept-Encoding',...(gzip?{'Content-Encoding':'gzip'}:{})});
 res.end(req.method==='GET'?data:undefined);
});
const wss=new WebSocketServer({server,path:'/race',maxPayload:60000,perMessageDeflate:false,
 verifyClient:({origin,req})=>!!origin&&(origin==='https://'+req.headers.host||
  (origin==='http://'+req.headers.host&&/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host)))});
const rooms=new Map(), MAX=8;
let validPlan;
function choose(c,m){
 if(c.r?.map==='trials'){c.plan=null;c.car=5;return}
 c.plan=null;
 if(m.car===7&&Array.isArray(m.plan)&&m.plan.length<=80&&validPlan(m.plan)&&m.plan.filter(p=>p.type==='seat').length===1){
  c.plan=m.plan.map(({type,x,y,z,rot,pitch})=>({type,x,y,z,rot,pitch}));c.car=7;
 }else c.car=okCar(m.car)?m.car:6;
}
const send=(c,msg)=>{
 if(c?.readyState!==1)return;
 if(c.bufferedAmount>2000000){c.close(1013);return}
 if(msg.t!=='data'||msg.final||c.bufferedAmount<512000)c.send(JSON.stringify(msg));
};
const fail=(c,text)=>send(c,{t:'error',text});
const player=c=>({id:c.id,name:c.nick,car:c.car,ready:c.ready});
const room=r=>({code:r.code,owner:r.owner.id,map:r.map,bots:r.bots,difficulty:r.difficulty,
 phase:r.phase,players:r.users.map(player),round:r.round});
function list(c){send(c,{t:'list',rooms:[...rooms.values()].map(r=>({code:r.code,name:r.owner.nick,count:r.users.length,map:r.map,bots:r.bots,phase:r.phase}))})}
function lobby(){for(const c of wss.clients)if(c.nick&&!c.r)list(c)}
function emit(r,m){for(const u of r.users)send(u,m)}
function update(r){emit(r,{t:'room',room:room(r)});lobby()}
function reset(r,why){
 clearTimeout(r.timer);r.phase='open';r.round='';
 for(const c of r.users){c.ready=false;c.loaded=false}
 emit(r,{t:'back',why});update(r);
}
function leave(c){
 const r=c.r;if(!r)return;
 c.r=null;c.ready=false;
 r.users=r.users.filter(p=>p!==c);
 if(c===r.owner){
  clearTimeout(r.timer);rooms.delete(r.code);
  for(const p of r.users){p.r=null;p.ready=false;send(p,{t:'left',why:'房主已解散房间'})}
 }else{
  if(r.phase==='loading')reset(r,'有车手离开，请重新发车');
  else update(r);
 }
 send(c,{t:'left'});lobby()
}
function config(r,m){
 if(['parkour','coast','trials','highland'].includes(m.map))r.map=m.map;
 if(['easy','normal','hard'].includes(m.difficulty))r.difficulty=m.difficulty;
 if(Number.isInteger(m.bots))r.bots=Math.max(0,Math.min(10,m.bots));
}
function okCar(i){return Number.isInteger(i)&&i>=0&&i<7}
function handle(c,m){
 if(!m||typeof m.t!=='string')return;
 if(m.t==='hello'&&!c.r){
  const name=typeof m.name==='string'?m.name.trim():'';
  if(!/^[\p{L}\p{N}_· -]{1,12}$/u.test(name))return fail(c,'昵称请用 1～12 个汉字、字母、数字或空格');
  c.nick=name;send(c,{t:'welcome',id:c.id,name,max:MAX});list(c);return
 }
 if(!c.nick)return;
 // Application-level echo measures the complete HTTPS tunnel + WebSocket path.
 if(m.t==='ping'){
  if(Number.isSafeInteger(m.seq)&&m.seq>0)send(c,{t:'pong',seq:m.seq});
  return;
 }
 const r=c.r;
 if(!r){
  if(m.t==='list')return list(c);
  if(m.t==='create'){
   if(rooms.size>=32)return fail(c,'房间已满，请稍后再试');
   let code;do{code=String(randomInt(100000,1000000))}while(rooms.has(code));
   c.ready=false;choose(c,m);
   c.r={code,owner:c,users:[c],phase:'open',map:'parkour',bots:3,difficulty:'normal',round:''};
   config(c.r,m);if(c.r.map==='trials')choose(c,m);rooms.set(code,c.r);update(c.r);
  }else if(m.t==='join'){
   const target=rooms.get(m.code);
   if(!target)return fail(c,'房间已解散或房间号有误');
   if(target.phase!=='open'||target.users.length>=MAX)return fail(c,'房间已满或比赛已开始');
   if(target.users.some(u=>u.nick.toLowerCase()===c.nick.toLowerCase()))return fail(c,'房间里已有人用这个昵称，请换一个');
   c.ready=false;c.plan=null;c.car=target.map==='trials'?5:6;c.r=target;target.users.push(c);update(target);
  }
  return;
 }
 const owner=c===r.owner;
 switch(m.t){
 case 'leave':return leave(c);
 case 'config':
  if(owner&&r.phase==='open'){
   const prev=r.map;config(r,m);
   for(const p of r.users){p.ready=false;if(r.map!==prev)p.car=r.map==='trials'?5:6}
   update(r)
  }break;
 case 'car':
  if(r.phase==='open'&&(okCar(m.car)||m.car===7)){choose(c,m);c.ready=false;update(r)}break;
 case 'ready':
  if(!owner&&r.phase==='open'){c.ready=!!m.value;update(r)}break;
 case 'start':
  if(!owner||r.phase!=='open')return;
  if(r.users.some(p=>p!==c&&!p.ready))return fail(c,'请等其他车手准备好');
  r.phase='loading';r.round=randomBytes(8).toString('hex');
  for(const p of r.users)p.loaded=false;
  const launch=room(r);
  launch.players.forEach((p,i)=>{if(p.car===7)p.plan=r.users[i].plan});
  emit(r,{t:'load',room:launch,seed:randomInt(2**31)});
  r.timer=setTimeout(()=>reset(r,'加载超时，请重新准备'),45000);lobby();break;
 case 'loaded':
  if(r.phase!=='loading'||m.round!==r.round)return;
  c.loaded=true;
  if(r.users.every(p=>p.loaded)){
   clearTimeout(r.timer);r.phase='race';emit(r,{t:'go',round:r.round});lobby();
  }break;
 case 'abort':
  if(r.phase==='loading'||owner&&r.phase==='race')reset(r,'比赛已结束');break;
 case 'fanout':{
  if(!owner||r.phase!=='race'||m.round!==r.round||!Array.isArray(m.ids)||m.ids.length>MAX||
    typeof m.payload!=='string'||m.payload.length>48000)return;
  for(const p of r.users)if(p!==c&&m.ids.includes(p.id))
   send(p,{t:'data',from:c.id,payload:m.payload,round:r.round,final:!!m.final});
  break;
 }
 case 'signal':case 'data':{
  const p=r.users.find(u=>u.id===m.to);
  if(!p||p===c||(!owner&&p!==r.owner))return;
  if(m.t==='data'&&(r.phase!=='race'||m.round!==r.round))return;
  if(typeof m.payload!=='string'||m.payload.length>(m.t==='signal'?12000:owner?48000:700))return;
  send(p,{t:m.t,from:c.id,payload:m.payload,round:r.round});break;
 }
 }
}
wss.on('connection',c=>{
 c.on('error',()=>c.terminate());
 if(wss.clients.size>96)return c.close(1013);
 c.id=randomBytes(8).toString('hex');c.live=Date.now();
 c.on('pong',()=>c.live=Date.now());c.on('close',()=>leave(c));
 let n=0,bytes=0,last=Date.now();
 c.on('message',(buf,bin)=>{
  if(Date.now()-last>1000){n=bytes=0;last=Date.now()}
  if(bin||++n>420||(bytes+=buf.length)>5000000)return c.close(1008);
  if(!c.commandAt||Date.now()-c.commandAt>1000){c.commandAt=Date.now();c.commands=0}
  let m;try{m=JSON.parse(buf)}catch{return c.close(1007)}
  if(!['data','signal','fanout'].includes(m?.t)&&++c.commands>15)return c.close(1008);
  handle(c,m)
 });
});
setInterval(()=>{for(const c of wss.clients){if(Date.now()-c.live>(c.r?.phase==='open'?90000:50000))c.terminate();else if(c.readyState===1)c.ping()}},25000).unref();
import('../src/parts.js').then(parts=>{
 validPlan=parts.validPlan;
 server.listen(Number(process.env.PORT||8790),'127.0.0.1',()=>console.log('RaceRoom http://127.0.0.1:'+server.address().port));
});
