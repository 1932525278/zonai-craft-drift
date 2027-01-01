import assert from 'node:assert/strict';
import {Gyro} from '../src/gyro.js';

// Exercise fallback, denied permissions, seam crossing and filtering separately
// from the browser suite that covers hardware event mapping to real vehicles.
class Phone extends EventTarget {
  constructor(){
    super();this.screen={};this.orientation=0;this.isSecureContext=true;
    this.DeviceOrientationEvent={};
  }
  sample(beta,gamma){
    this.dispatchEvent(Object.assign(new Event('deviceorientation'),{beta,gamma}));
  }
}
const e=new Phone(),notices=[],changes=[];
const g=new Gyro(s=>notices.push(s),on=>changes.push(on),e);
e.isSecureContext=false;await g.toggle();assert.match(notices.at(-1),/HTTPS/);
e.isSecureContext=true;const api=e.DeviceOrientationEvent;
e.DeviceOrientationEvent=null;await g.toggle();assert.match(notices.at(-1),/传感器/);
e.DeviceOrientationEvent=api;
api.requestPermission=()=>Promise.reject(new Error('blocked'));
await g.toggle();assert.ok(!g.enabled);assert.match(notices.at(-1),/权限/);
let gesture=true;
api.requestPermission=()=>{assert.ok(gesture);return Promise.resolve('granted');};
const pending=g.toggle();gesture=false;await pending;
e.sample(null,null);assert.equal(g.zero,null);
e.sample(31,9);e.sample(34,12);g.update(.1);assert.equal(g.turn,0);assert.equal(g.pitch,0);
e.sample(57,-17);g.update(.016);assert.ok(g.turn>-.4&&g.turn<-.1&&g.pitch>.1);
for(let i=0;i<100;i++)g.update(.016);
assert.ok(g.turn<-.99&&g.pitch>.99);
g.calibrate();assert.equal(g.turn,0);assert.equal(g.pitch,0);
const values=[];
for(let i=0;i<3;i++){
  e.sample(57,-17);g.calibrate();g.level=i;e.sample(72,-2);
  for(let j=0;j<75;j++)g.update(.016);
  values.push(+g.turn.toFixed(3));
}
assert.deepEqual(values,[.344,.5,.786]);
e.orientation=-90;e.sample(42,-40);e.sample(20,-18);g.update(1);
assert.ok(g.turn>.99&&g.pitch>.99);
e.orientation=180;e.sample(170,10);e.sample(-168,32);g.update(1);
assert.ok(g.turn<-.99&&g.pitch<-.99);
// At a gamma seam the beta reading can change by about 180 degrees.
e.orientation=0;e.sample(20,89);e.sample(160,-89);g.update(1);
assert.equal(g.turn,0);assert.equal(g.pitch,0);
g.off();assert.equal(g.enabled,false);e.sample(20,80);assert.equal(g.zero,null);
delete api.requestPermission;
await g.toggle();e.sample(null,NaN);
await new Promise(r=>setTimeout(r,2680));
assert.ok(!g.enabled&&changes.at(-1)===false);assert.match(notices.at(-1),/未收到方向/);
console.log('Gyro fallback, rejected request, in-gesture grant, null signal timeout, seams, dead zone and filter passed. Sensitivities at 15 degrees:',values);
