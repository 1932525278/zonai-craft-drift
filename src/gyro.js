// Orientation is measured in the device's natural portrait coordinates.
// Use the nearest equivalent Euler pose at a +/-90 degree gamma seam.
const wrap=a=>((a+540)%360+360)%360-180;
export const sensitivities=['柔和','标准','灵敏'];
export function axes(beta,gamma,angle){
  switch(wrap(angle)){
    case 90:return [beta,-gamma];
    case -90:return [-beta,gamma];
    case -180:return [-gamma,-beta];
    default:return [gamma,beta];
  }
}
export class Gyro{
  constructor(notify,changed,env=window){
    this.env=env;this.notify=notify;this.changed=changed;
    this.enabled=this.pending=false;this.level=1;this.sample=this.sample.bind(this);
    this.reset();
  }
  reset(){
    this.zero=this.last=null;
    this.pitch=this.turn=this.rollDeg=this.pitchDeg=0;
  }
  calibrate(){
    if(!this.enabled){this.notify('请先开启陀螺仪');return;}
    const pose=this.last;this.reset();this.zero=this.last=pose;
    this.notify(pose?'已按当前握姿归零':'保持握姿，等待方向信号');
  }
  off(message){
    this.enabled=false;this.reset();clearTimeout(this.timeout);
    this.env.removeEventListener('deviceorientation',this.sample);
    this.changed(false);if(message)this.notify(message);
  }
  async toggle(){
    if(this.pending)return;
    if(this.enabled){this.off();return;}
    const e=this.env,api=e.DeviceOrientationEvent;
    if(!e.isSecureContext){this.notify('体感需要 HTTPS 或本机安全地址，请用按键驾驶');return;}
    if(!api){this.notify('此设备没有方向传感器，可用摇杆或键盘');return;}
    this.pending=true;
    try{
      // Safari requires the permission call in the original click stack.
      if(typeof api.requestPermission==='function'&&await api.requestPermission()!=='granted'){
        this.off('方向权限未开启，请在浏览器设置中允许动作与方向访问');return;
      }
      this.reset();this.enabled=true;this.changed(true);
      e.addEventListener('deviceorientation',this.sample);
      this.timeout=setTimeout(()=>{if(!this.last)this.off('未收到方向信号，请检查传感器或改用摇杆');},2600);
      this.notify('握稳手机，当前姿势将作为水平基准');
    }catch{this.off('无法获取方向权限，仍可使用摇杆或键盘');}
    finally{this.pending=false;}
  }
  angle(){return wrap(this.env.screen?.orientation?.angle??this.env.orientation??0);}
  sample({beta,gamma}){
    if(!this.enabled||!Number.isFinite(beta)||!Number.isFinite(gamma))return;
    const angle=this.angle();
    if(this.zero?.angle!==angle){
      this.reset();this.zero={beta,gamma,angle};clearTimeout(this.timeout);
    }
    this.last={beta,gamma,angle};
    let b=wrap(beta-this.zero.beta),g=wrap(gamma-this.zero.gamma);
    const altB=wrap(180-beta-this.zero.beta),altG=wrap(gamma+180-this.zero.gamma);
    if(b*b+g*g>altB*altB+altG*altG){b=altB;g=altG;}
    [this.rollDeg,this.pitchDeg]=axes(b,g,angle);
  }
  update(dt){
    if(!this.enabled)return;
    if(this.zero&&this.zero.angle!==this.angle()){this.reset();return;}
    const rollAxis=d=>Math.sign(d)*Math.min(1,Math.max(0,Math.abs(d)-4)/[32,22,14][this.level]);
    const pitchAxis=d=>Math.sign(d)*Math.min(1,Math.max(0,Math.abs(d)-8)/[26,18,13][this.level]);
    const k=1-Math.exp(-dt*13);
    this.turn+=(rollAxis(this.rollDeg)-this.turn)*k;
    this.pitch+=(pitchAxis(this.pitchDeg)-this.pitch)*k;
    if(Math.abs(this.turn)<.001)this.turn=0;
    if(Math.abs(this.pitch)<.001)this.pitch=0;
  }
}
