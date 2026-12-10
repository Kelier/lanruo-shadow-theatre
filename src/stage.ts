import type { Beat, Film, Point, Speaker } from "./types";
const W = 1344, H = 756;
const PAPER = "#f3e6c3", INK = "#191e1b";
const LIMB: Record<string,[number,number,number]> = {
  still:[0,0,0], knock:[-2,-15,3], raise:[-5,-17,1], lower:[7,14,2], turn:[-11,5,-4],
  bow:[11,5,7], reach:[-3,-12,6], drawBack:[-7,17,-5], listen:[-7,-2,2], nod:[10,2,2], offer:[4,-11,8]
};
/** 将输入限制在零和一之间。 */
function clamp(a: number): number {return Math.min(1,Math.max(0,a));}
/** 生成始末速度均为零的转场。 */
function ramp(t:number,a:number,b:number): number {const x=clamp((t-a)/(b-a));return x*x*(3-2*x);}
/** 在两个画面位置之间插值。 */
function mix(a:number,b:number,p:number):number{return a+(b-a)*p;}
/** 绕素材坐标里的铆钉旋转皮影零件。 */
function hinge(m:DOMMatrix,x:number,y:number,deg:number):DOMMatrix{return m.translate(x,y).rotate(deg).translate(-x,-y);}
/** 将手部挂点转换到舞台坐标。 */
function point(m:DOMMatrix,x:number,y:number):Point {return m.transformPoint(new DOMPoint(x,y));}
/** 查找指定角色在这一帧的编排动作，包括听对手说话时的反应。 */
function acting(beats:Beat[],t:number,who:Speaker):number[] {
  const pose=[0,0,0];for(const b of beats){
    if(t<b.start-.28 || t>b.end+.65)continue;
    const g=b.speaker===who?b.gesture:b.reaction;
    let k=ramp(t,b.start-.22,b.start+.55)*(1-ramp(t,b.end-.25,b.end+.65));
    if(g==="knock")k*=.25+.75*Math.pow(Math.cos((t-b.start)*4.8),4);
    if(g==="nod")k*=.55+.45*Math.cos((t-b.start)*3.8);
    const v=LIMB[g]??LIMB.still;for(let j=0;j<3;j++)pose[j]+=v[j]*k;
    if(who===b.speaker)pose[0]+=Math.sin(9.4*t)*1.2*k;
  }return pose;
}
interface Pose {body:DOMMatrix;arm:DOMMatrix;head:DOMMatrix;feet:DOMMatrix;grip:Point;x:number;y:number;walk:number;step:number;depth:number}
/** 装配场景、布偶和镜头；任何时刻都能直接重建，无需先播放前面的帧。 */
export class Theatre {
  private ctx:CanvasRenderingContext2D;
  private imgs:Record<string,HTMLImageElement>={};
  private release:number;
  private locked:Point;
  constructor(private canvas:HTMLCanvasElement,readonly film:Film){
    this.ctx=canvas.getContext("2d",{alpha:false})!;
    const b=film.beats[10];this.release=mix(b.start,b.end,.70);this.locked=this.ning(this.release).grip;
  }
  /** 等所有透明部件解码完毕再起幕。 */
  async load():Promise<void>{
    await Promise.all(Object.entries(this.film.assets).map(async([key,s])=>{
      const img=new Image();img.src=s.url;await img.decode();this.imgs[key]=img;
    }));
  }
  /** 宁采臣的脚、脊柱、手臂和灯柄共享同一套舞台坐标。 */
  private ning(t:number):Pose{
    const b=this.film.beats;const [hd,ar,lean]=acting(b,t,"n");
    const arriving=ramp(t,1.6,10.2),leaving=ramp(t,b[12].start+.65,b[13].end+.65);
    const step=(t<15?t*5.6:(t-b[12].start)*5.6),walk=4*arriving*(1-arriving)+4*leaving*(1-leaving);
    const x=mix(-150,780,arriving)-992*leaving+36*ramp(t,b[8].start,b[10].start);
    const y=684+2*Math.sin(step*2)*walk;
    const k=ramp(t,b[10].start+.12,this.release)*(1-ramp(t,this.release+.5,b[11].start+.35));
    const settle=ramp(t,b[1].start+.7,b[2].end-.6);
    const facing=1-2*ramp(t,b[12].start+.55,b[12].start+1.4);
    const flip=Math.sign(facing||1)*Math.max(.20,Math.abs(facing));
    const root=new DOMMatrix().translate(x,y).scale(.427*flip,.427);
    const ang=ar+settle*8+k*21+walk*6*Math.sin(step);
    const leanDeg=lean+24*k+1.5*Math.sin(1.4*t);
    let body=root.translate(0,-224).rotate(leanDeg).translate(-553,-598);
    let arm=hinge(body,569,267,ang);let grip=point(arm,831,350);
    // 用手与灯壳到底部的距离反求下蹲高度，放下的一帧不会穿过门槛。
    const shift=k*(y-3-(520-350)*.427-grip.y);
    body=new DOMMatrix().translate(0,shift).multiply(body);
    arm=hinge(body,569,267,ang);grip=point(arm,831,350);
    // “莫回头”处转过半身又停住，剪影的鼻尖和帽带同时改变方向。
    const warn=b[1].start;
    const glance=ramp(t,warn+.55,warn+1.05)*(1-ramp(t,warn+1.64,warn+2.32));
    const headScale=1-1.86*glance;
    const head=hinge(body,552,216,hd+2*Math.sin(t*1.65)).translate(552,216).scale(headScale,1).translate(-552,-216);
    return {body,arm,head,feet:root.scale(1,Math.max(.35,1-shift/(224*.427))).translate(-553,-822),grip,x,y,step,walk,depth:k};
  }
  /** 小倩起先在纱幕后；她走近门槛，亮相时露出伸向灯的手。 */
  private qian(t:number):Pose{
    const b=this.film.beats;const [hd,ar,lean]=acting(b,t,"q");
    const reveal=ramp(t,b[1].start-1.8,b[3].end);
    const near=ramp(t,b[5].end-.8,b[7].start+.15);
    const back=ramp(t,b[13].start+.45,87.7);
    const x=1157-51*reveal-79*near+154*back;
    const y=617+32*reveal+22*near-52*back+1.7*Math.sin(t*1.35);
    const s=.30+.094*reveal+.012*near-.101*back;
    const root=new DOMMatrix().translate(x,y).scale(s).rotate(-lean*.58+Math.sin(t*1.23)*1.05).translate(-605,-818);
    const arm=hinge(root,635,280,-ar+Math.sin(t*1.12)*3.4);
    return {body:root,arm,head:hinge(root,612,220,-hd),feet:root,grip:point(arm,322,345),x,y,walk:0,step:0,depth:1-reveal+back};
  }
  /** 将注册后的图层放回各自的原图位置。 */
  private sprite(name:string,m?:DOMMatrix):void{
    const c=this.ctx,s=this.film.assets[name];c.save();if(m)c.transform(m.a,m.b,m.c,m.d,m.e,m.f);
    c.drawImage(this.imgs[name],s.x,s.y,s.w,s.h);c.restore();
  }
  /** 用薄薄的接触阴影把靴底与石阶连在一起。 */
  private contact(x:number,y:number,r:number,opacity:number):void{
    const c=this.ctx;c.save();c.translate(x,y+1);c.scale(1,.125);
    const g=c.createRadialGradient(0,0,1,0,0,r);g.addColorStop(0,`rgba(24,20,17,${opacity})`);g.addColorStop(1,"rgba(24,20,17,0)");c.fillStyle=g;c.fillRect(-r,-r,2*r,2*r);c.restore();
  }
  /** 在灯笼内部和透光皮纸上绘出随灯运动的光。 */
  private glow(x:number,y:number,r:number,power:number):void {
    const c=this.ctx;c.save();c.globalCompositeOperation="screen";
    const g=c.createRadialGradient(x,y,1,x,y,r);g.addColorStop(0,`rgba(255,174,70,${power})`);g.addColorStop(.4,`rgba(248,127,30,${power*.45})`);g.addColorStop(1,"rgba(254,126,31,0)");
    c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);c.restore();
  }
  /** 灯一直垂直，脱手以后在地面保持同一挂点。 */
  private lantern(t:number,n:Pose):void{
    const down=t>=this.release,at=down?this.locked:n.grip;
    const swing=(Math.sin(t*3.4)*n.walk*9+Math.sin(t*1.5)*1.8)*(1-ramp(t,this.release-1.1,this.release));
    const m=new DOMMatrix().translate(at.x,at.y).rotate(swing).scale(.427).translate(-831,-350);
    const center=point(m,831,428);this.glow(center.x,center.y,112,.32+.04*Math.sin(7*t));
    // 灯壳先接触台面，流苏随后折在地上。
    const c=this.ctx,s=this.film.assets.lamp,img=this.imgs.lamp;
    const squash=1-.96*ramp(t,this.release-1.1,this.release);
    c.save();c.transform(m.a,m.b,m.c,m.d,m.e,m.f);
    const cut=Math.min(s.h-1,Math.max(1,520-s.y));c.drawImage(img,0,0,s.w,cut,s.x,s.y,s.w,cut);
    c.drawImage(img,0,cut,s.w,s.h-cut,s.x,s.y+cut,s.w,(s.h-cut)*squash);c.restore();
    this.glow(center.x,center.y,22,.58);
  }
  /** 在髋关节分别驱动两条腿，步幅随进退速度变化。 */
  private legs(n:Pose):void{
    const c=this.ctx,s=this.film.assets.nLeg,img=this.imgs.nLeg;
    const cut=Math.max(1,Math.min(s.w-1,556-s.x));
    for(const [i,left,width] of [[0,0,cut],[1,cut,s.w-cut]]){
      const m=hinge(n.feet,i?600:500,609,(i?1:-1)*16*Math.sin(n.step)*n.walk);
      c.save();c.transform(m.a,m.b,m.c,m.d,m.e,m.f);c.drawImage(img,left,0,width,s.h,s.x+left,s.y,width,s.h);c.restore();
    }
  }
  /** 为半透明纱门增加局部透射和小幅摆动。 */
  private gauze(t:number,q:Pose):void{
    const c=this.ctx;const pull=ramp(t,this.film.beats[4].start,this.film.beats[6].end)*(1-ramp(t,this.film.beats[13].start,88));
    c.save();c.translate(1120,322);c.transform(1,0,.022*Math.sin(t*1.2)+pull*.084,1,0,0);c.translate(-1120,-322);c.globalAlpha=.79;this.sprite("silk");c.restore();
    const alpha=clamp(q.depth)*.21;
    if(alpha>.002){c.save();c.fillStyle=`rgba(229,213,172,${alpha})`;c.fillRect(1087,341,81,260);c.restore();}
  }
  /** 依据 Gemini 的镜别，把焦点落在人脸、两只手或灯柄上。 */
  private framing(t:number,n:Pose,q:Pose):[number,number,number]{
    const b=this.film.beats;
    const pose=(shot:string):[number,number,number]=>{
      switch(shot){
        case "ning":return [2.65,n.x+32,n.y-217];
        case "qian":return [2.72,q.x-22,q.y-199];
        case "two":return [1.46,(n.x+q.x)/2+15,474];
        case "hands":return [3.05,(n.grip.x+q.grip.x)/2,(n.grip.y+q.grip.y)/2+15];
        case "lantern":{const p=t<this.release?n.grip:this.locked;return [2.46,p.x-8,p.y+28];}
        default:return [1.035,673,378];
      }
    };
    let cam=pose("wide");
    for(const beat of b){
      if(t<beat.start-.45)break;const next=pose(beat.shot);const v=ramp(t,beat.start-.45,beat.start+.55);
      cam=[mix(cam[0],next[0],v),mix(cam[1],next[1],v),mix(cam[2],next[2],v)];
    }
    const v=ramp(t,85.1,88.8);cam=[mix(cam[0],1.07,v),mix(cam[1],673,v),mix(cam[2],378,v)];
    const halfX=W/(2*cam[0]),halfY=H/(2*cam[0]);
    cam[1]=Math.max(halfX,Math.min(W-halfX,cam[1]));cam[2]=Math.max(halfY,Math.min(H-halfY,cam[2]));
    return cam;
  }
  /** 绘制灯幕外的细雨，倾斜方向与舞台风一致。 */
  private rain(t:number):void{
    const c=this.ctx;c.save();c.lineWidth=.8;c.strokeStyle="rgba(218,223,204,.32)";c.beginPath();
    for(let i=0;i<114;i++){const speed=210+(i*39)%141;const y=(i*173+t*speed)%760;const x=((i*719-y*.16)%1370+1370)%1370;
      if(x>806&&y>257)continue;c.moveTo(x,y);c.lineTo(x-2.4,y+10+(i%5));}
    c.stroke();c.restore();
  }
  /** 生成完整电影画面、片名、字幕与收幕。 */
  draw(t:number,subtitles=true):void{
    const c=this.ctx;const n=this.ning(t),q=this.qian(t),cam=this.framing(t,n,q);
    c.setTransform(this.canvas.width/W,0,0,this.canvas.height/H,0,0);c.fillStyle=INK;c.fillRect(0,0,W,H);
    c.save();c.translate(W/2,H/2);c.scale(cam[0],cam[0]);c.translate(-cam[1],-cam[2]);
    this.sprite("sky");this.sprite("temple");this.sprite("tree",new DOMMatrix().translate(30,450).rotate(Math.sin(.66*t)*.18).translate(-30,-450));this.rain(t);
    const a=ramp(t,this.film.beats[1].start-2.2,this.film.beats[1].start+2)*(1-ramp(t,this.film.beats[13].end-.45,87.7));
    this.contact(n.x,n.y,47,n.walk>.2?.13:.2);this.contact(q.x,q.y,36,.13*a);
    c.save();c.globalAlpha=a;this.sprite("qBody",q.body);this.sprite("qHead",q.head);this.sprite("qArm",q.arm);c.restore();this.gauze(t,q);
    this.legs(n);this.sprite("nBody",n.body);this.sprite("nHead",n.head);this.lantern(t,n);this.sprite("nArm",n.arm);
    c.restore();
    const v=c.createRadialGradient(665,356,230,665,356,796);v.addColorStop(0,"#11191300");v.addColorStop(1,"#0c131c68");c.fillStyle=v;c.fillRect(0,0,W,H);
    const closing=ramp(t,87.05,89.90);
    if(t<6.4||closing>0){
      const alpha=t<6.4?1-ramp(t,4.55,6.4):closing;
      c.save();c.globalAlpha=alpha;
      const g=c.createLinearGradient(0,0,W*.79,0);g.addColorStop(0,"rgba(12,23,24,.89)");g.addColorStop(.54,"rgba(13,25,24,.75)");g.addColorStop(1,"rgba(13,24,24,.03)");c.fillStyle=g;c.fillRect(0,0,W,H);
      c.fillStyle="#e4b881";c.font='20px "Songti SC","STSong",serif';c.fillText(t<6.4?"聊 斋 志 异　／　皮 影 折 子":"聊 斋 影 戏　／　折 子 一",98,265);
      c.fillStyle=PAPER;c.font='82px "Songti SC","STSong",serif';c.fillText(t<6.4?"兰若寺初遇":"明夜留门",93,381);
      c.fillStyle="#d8c7a6";c.font='23px "Songti SC","STSong",serif';c.fillText(t<6.4?"据蒲松龄《聂小倩》改编":"《兰若寺初遇》　终",99,446);c.restore();
    }
    const b=this.film.beats.find(b=>t>=b.start-.04&&t<b.end+.15);
    if(subtitles&&b){c.save();const grad=c.createLinearGradient(0,622,0,756);grad.addColorStop(0,"rgba(8,13,14,0)");grad.addColorStop(1,"rgba(8,13,14,.86)");c.fillStyle=grad;c.fillRect(0,622,W,134);
      c.textAlign="center";c.fillStyle="#f3c99a";c.font='17px "Songti SC","STSong",serif';c.fillText(b.speaker==="n"?"宁 采 臣":"聂 小 倩",W/2,681);
      c.fillStyle="#fff7e3";c.shadowColor="#10120e";c.shadowBlur=5;c.font='33px "Songti SC","STSong",serif';c.fillText(b.line,W/2,729,W-92);c.restore();}
  }
}
