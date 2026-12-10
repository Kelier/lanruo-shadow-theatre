import {Theatre} from "./stage";
import type {Film} from "./types";
/** 根据固定文档结构取得已存在的控件。 */
function el<T extends HTMLElement>(id:string):T{return document.getElementById(id) as T;}
/** 将秒数转成播放器时间码。 */
function clock(t:number):string {return Math.floor(t/60)+":"+Math.floor(t%60).toString().padStart(2,"0");}
const GROUPS:Record<string,{title:string;layers:[string,string][]}>={
 n:{title:"宁采臣",layers:[["nPaper","底纸"],["nLeg","双腿"],["nBody","衣身"],["nHead","头帽"],["nArm","提灯手"],["lamp","灯笼"]]},
 q:{title:"聂小倩",layers:[["qPaper","底纸"],["qBody","衣身"],["qHead","头饰"],["qArm","水袖"]]},
 set:{title:"兰若寺",layers:[["sky","远景"],["temple","寺门"],["tree","槐树"],["silk","门纱"]]}
};
declare global {interface Window {filmReady:Promise<void>;renderAt:(t:number)=>void;}}
/** 绑定播放、逐句定位与可以单独查看的原始分层。 */
async function start():Promise<void>{
 const film=JSON.parse(el("film").textContent!) as Film;const stage=el<HTMLCanvasElement>("stage");
 const show=new Theatre(stage,film);await show.load();
 const audio=new Audio(film.audio);audio.preload="auto";
 const play=el<HTMLButtonElement>("play"),cover=el<HTMLButtonElement>("cover"),seek=el<HTMLInputElement>("seek"),subs=el<HTMLButtonElement>("subs");
 const error=el("error");let captions=true;let frame=0;
 /** 让画面与同一条混音声轨共享时钟。 */
 function update():void{const t=Math.min(90,audio.currentTime);show.draw(t,captions);el("time").textContent=clock(t)+" / 1:30";seek.value=String(t);}
 /** 播放期间逐帧刷新，暂停时保留当前画面。 */
 function tick():void{update();if(!audio.paused&&!audio.ended)frame=requestAnimationFrame(tick);}
 /** 由用户手势启动音频，处理浏览器的媒体限制。 */
 async function toggle():Promise<void>{try{if(audio.paused){if(audio.ended||audio.currentTime>89.93)audio.currentTime=0;await audio.play();}else audio.pause();}catch{error.hidden=false;error.textContent="浏览器未能播放内置音轨，请下载并使用同目录中的 MP4。";}}
 play.onclick=cover.onclick=()=>{void toggle();};stage.onclick=()=>{void toggle();};
 audio.onplay=()=>{cover.hidden=true;play.textContent="暂停";cancelAnimationFrame(frame);tick();};
 audio.onpause=()=>{cancelAnimationFrame(frame);play.textContent="播放";update();};
 audio.onended=()=>{show.draw(90,captions);cover.textContent="再看一遍";cover.hidden=false;};
 seek.oninput=()=>{audio.currentTime=Number(seek.value);cover.hidden=true;update();};audio.onseeked=update;
 subs.onclick=()=>{captions=!captions;subs.setAttribute("aria-pressed",String(captions));update();};
 const full=el<HTMLButtonElement>("full");if(!document.fullscreenEnabled)full.hidden=true;
 full.onclick=async()=>{if(document.fullscreenElement)await document.exitFullscreen();else await el("player").requestFullscreen();};
 document.onfullscreenchange=()=>{full.textContent=document.fullscreenElement?"退出全屏":"全屏";};
 document.onkeydown=e=>{if(e.code==="Space"&&["BODY","CANVAS"].includes((e.target as HTMLElement).tagName)){e.preventDefault();void toggle();}};
 for(const b of film.beats){const bt=document.createElement("button");bt.className="cue";const time=document.createElement("b");time.textContent=clock(b.start);const words=document.createElement("span");words.textContent=(b.speaker==="n"?"宁采臣　":"聂小倩　")+b.line;bt.append(time,words);bt.onclick=async()=>{audio.currentTime=b.start;cover.hidden=true;update();if(audio.paused)await toggle();el("player").scrollIntoView({block:"nearest"});};el("cues").append(bt);}
 el("credits").textContent="据蒲松龄《聂小倩》改编　·　Gemini 编排　·　Nano Banana 3 分层　·　MiniMax 双人配音";
 const images:Record<string,HTMLImageElement>={};
 let group="n",mode="layers",single="";const parts=el<HTMLCanvasElement>("parts"),c=parts.getContext("2d")!,slider=el<HTMLInputElement>("explode");
 /** 在统一视口展示合成、原图、拆开或单一部件。 */
 function inspect():void{
  const g=GROUPS[group];c.clearRect(0,0,896,560);c.fillStyle="#cfc3a9";c.fillRect(0,0,896,560);
  if(!images[group+"Source"])return;
  const p=Number(slider.value)/100,src=film.assets[group+"Source"];const isSolo=!!single&&mode==="layers";
  if(isSolo){const img=images[single],s=film.assets[single];const z=Math.min(750/s.w,470/s.h);for(let y=0;y<560;y+=24)for(let x=0;x<896;x+=24){if((x/24+y/24)%2===0){c.fillStyle="#dfd5bf";c.fillRect(x,y,24,24);}}c.drawImage(img,(896-s.w*z)/2,(560-s.h*z)/2,s.w*z,s.h*z);}
  else if(mode==="source"){const z=Math.min(896/src.w,560/src.h);c.drawImage(images[group+"Source"],(896-src.w*z)/2,(560-src.h*z)/2,src.w*z,src.h*z);}
  else{
   const z=Math.min(896/src.w,560/src.h)*(1-.36*p),total=g.layers.length;
   for(const [[id],i] of g.layers.map((v,i)=>[v,i] as const)){
    const s=film.assets[id],base=(i/(total-1)-.5);
    const x=(896-src.w*z)/2+base*p*285,y=(560-src.h*z)/2-base*p*115;
    c.save();c.translate(x,y);c.transform(z,-.07*p*z,-.11*p*z,z,0,0);c.drawImage(images[id],s.x,s.y,s.w,s.h);c.restore();
   }
  }
  slider.disabled=mode==="source"||isSolo;
  el("layerInfo").textContent=mode==="source"?"Nano Banana 3 生成的分层前原图。":isSolo?"透明部件以放大尺寸单独显示。":"拖动滑杆可对照图层在原图中的位置，点击部件名可单独查看。";
 }
 /** 新建带选择状态的页签按钮。 */
 function button(parent:string,label:string,active:boolean,fn:()=>void):void{const b=document.createElement("button");b.textContent=label;b.setAttribute("aria-pressed",String(active));b.onclick=fn;el(parent).append(b);}
 /** 让选择状态同时体现在按钮、滑杆与图层画面上。 */
 function refresh():void{
  for(const k of ["groups","modes","singles"])el(k).replaceChildren();
  for(const [id,g] of Object.entries(GROUPS))button("groups",g.title,id===group,()=>{group=id;single="";refresh();});
  for(const [id,label] of [["source","原图"],["layers","分层"]])button("modes",label,id===mode,()=>{mode=id;single="";refresh();});
  if(mode==="layers"){button("singles","全部",!single,()=>{single="";refresh();});for(const [id,label] of GROUPS[group].layers)button("singles",label,id===single,()=>{single=id;refresh();});}
  inspect();
 }
 let labReady:Promise<void>|undefined;
 el<HTMLDetailsElement>("layerLab").ontoggle=async()=>{
  if(!el<HTMLDetailsElement>("layerLab").open)return;
  labReady??=Promise.all(Object.entries(film.assets).map(async([name,s])=>{const im=new Image();im.src=s.url;await im.decode();images[name]=im;})).then(()=>undefined);
  await labReady;refresh();
 };
 slider.oninput=inspect;window.renderAt=t=>show.draw(t,true);
 show.draw(0,captions);cover.textContent="开演　▷";cover.disabled=false;play.disabled=false;
}
window.filmReady=start().catch(e=>{const p=el("error");p.hidden=false;p.textContent="未能打开影戏："+String(e);throw e;});
