// Foreground supervisor, no autostart / login item and no router changes.
const {spawn,execFileSync}=require('node:child_process');
const {Resolver}=require('node:dns').promises;
const {existsSync,writeFileSync,readFileSync,unlinkSync}=require('node:fs');
const {join,resolve}=require('node:path');
const {isIPv4}=require('node:net');
const dir=resolve(__dirname,'..'), home=resolve(dir,'..');
const connector=process.env.CLOUDFLARED||join(home,'cloudflared');
const info=join(home,'live-v14.json'),shortcut=join(home,'好友联机.webloc');
let service,cf,done=false;
function quit(code){
 if(done)return;done=true;
 for(const p of [cf,service])if(p&&p.exitCode===null)p.kill('SIGTERM');
 try{
  if(JSON.parse(readFileSync(info)).pid===process.pid){
   unlinkSync(info);if(existsSync(shortcut))unlinkSync(shortcut);
  }
 }catch{}
 setTimeout(()=>process.exit(code),900);
}
for(const s of ['SIGTERM','SIGINT','SIGHUP'])process.on(s,()=>quit(0));
function monitor(p,label){
 p.on('exit',code=>{if(!done){console.error(label,'exited',code);quit(1)}});
 p.on('error',e=>{console.error(e.message);quit(1)});
}
async function start(){
 if(existsSync(info)){
  const prev=JSON.parse(readFileSync(info));
  let running=false;
  try{process.kill(prev.pid,0);running=true}catch{}
  if(running){console.log('已运行',prev.url);return}
 }
 if(!existsSync(connector))throw Error('请将 cloudflared 放在游戏文件夹的上一级目录');
 const ip=execFileSync('/usr/sbin/ipconfig',['getifaddr','en0'],{encoding:'utf8'}).trim();
 if(!isIPv4(ip))throw Error('请连接 Wi-Fi');
 const flags=['tunnel','--no-autoupdate','--metrics','127.0.0.1:0','--edge-ip-version','4','--edge-bind-address',ip];
 try{
  const resolver=new Resolver({timeout:3500,tries:2});
  const gw=execFileSync('/usr/sbin/ipconfig',['getoption','en0','router'],{encoding:'utf8'}).trim();
  if(!isIPv4(gw))throw Error('未识别网关');
  resolver.setLocalAddress(ip);resolver.setServers([gw]);
  const addrs=await Promise.all(['region1','region2'].map(k=>resolver.resolve4(k+'.v2.argotunnel.com')));
  for(const ips of addrs){
   const edge=ips.find(x=>isIPv4(x)&&!/^198\.(18|19)\./.test(x));
   if(edge)flags.push('--edge',edge+':7844');
  }
 }catch{console.log('本地网关未响应，使用系统 DNS')}
 service=spawn(process.execPath,[join(__dirname,'server.cjs')],{cwd:dir,env:{...process.env,PORT:'0'},stdio:['ignore','pipe','inherit']});
 monitor(service,'房间服务');
 const timer=setTimeout(()=>{console.error('入口建立超时');quit(1)},90000);
 const local=await new Promise(ok=>service.stdout.once('data',b=>ok(b.toString().trim().split(' ').at(-1))));
 if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(local))throw Error('本地地址错误');
 const env={...process.env,TUNNEL_TRANSPORT_PROTOCOL:'quic'};
 for(const key of Object.keys(env))if(/^(all|http|https)_proxy$|^TUNNEL_(TOKEN|URL|CONFIG|ORIGIN_CERT|CRED_FILE)$/i.test(key))delete env[key];
 cf=spawn(connector,[...flags,'--url',local],{cwd:dir,env,stdio:['ignore','pipe','pipe']});
 monitor(cf,'Cloudflare');
 let log='',url,registered=false,ready=false;
 const read=b=>{
  log=(log+b.toString()).slice(-24000);
  url ||= log.match(/https:\/\/[a-zA-Z0-9-]+\.trycloudflare\.com(?=\s|\|)/)?.[0];
  registered ||= log.includes('Registered tunnel connection');
  if(!ready&&registered&&url&&!done){
   clearTimeout(timer);ready=true;
   writeFileSync(info,JSON.stringify({pid:process.pid,server:service.pid,tunnel:cf.pid,url,local}),{mode:0o600});
   writeFileSync(shortcut,'<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>URL</key><string>'+url+'/</string></dict></plist>',{mode:0o600});
   console.log('READY',url+'/');
  }
  if(/ERR|failed/.test(b.toString()))console.warn(b.toString().split('\n').filter(s=>s.includes('ERR')).join(' ').slice(0,240));
 };
 cf.stdout.on('data',read);cf.stderr.on('data',read);
}
start().catch(e=>{console.error(e.message);quit(1)});
