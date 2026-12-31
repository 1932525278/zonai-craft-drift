const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
 const page=await browser.newPage({viewport:{width:1366,height:768}});
 await page.goto(process.argv[2]||'http://127.0.0.1:8088/');
 const results=await page.evaluate(async()=>{
   const {Builder}=await import('./src/builder.js');
   const {part}=await import('./src/presets.js');
   const THREE=await import('./vendor/three.module.min.js');
   const cam=new THREE.PerspectiveCamera(43,1366/768,.075,450);
   const canvas=document.createElement('canvas');
   canvas.getBoundingClientRect=()=>({width:1366,height:768,left:0,top:0});
   const b=new Builder(new THREE.Scene(),cam,canvas,[part('seat',0,2,0)],()=>{},()=>{});
   b.enter();
   const coords=[];
   for(const [x,y,z] of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]){
     b.angle=Math.atan2(x,z);b.tilt=y===1?1.35:y===-1?.06:.32;b.cameraView();
     const pt=new THREE.Vector3(x*.499,2.555+y*.499,z*.499).project(cam);
     b.hover({clientX:(pt.x+1)*683,clientY:(1-pt.y)*384});
     const p=b.target;
     coords.push([p.x,p.y,p.z,b.valid&&p.x===x&&p.y===2+y&&p.z===z]);
   }
   b.leave();
   return coords;
 });
 console.log(results);assert.ok(results.every(c=>c[3]));
 }finally{await browser.close()}
})();