(function(root){
 'use strict';
 const fmt = ticks => { const n=Math.max(0,Math.round(Number(ticks)||0)); return `${String(Math.floor(n/600)).padStart(2,'0')}:${String(Math.floor(n/10)%60).padStart(2,'0')}.${n%10}`; };
 const fmtHours=ticks=>{const n=Math.max(0,Math.round(Number(ticks)||0));return `${String(Math.floor(n/36000)).padStart(2,'0')}:${String(Math.floor(n/600)%60).padStart(2,'0')}:${String(Math.floor(n/10)%60).padStart(2,'0')}.${n%10}`;};
 // Short clock for names: 72.4s -> "1:12", 1h2m3s -> "1:02:03".
 const clock=ticks=>{const s=Math.floor(Math.max(0,Math.round(Number(ticks)||0))/10),h=Math.floor(s/3600),m=Math.floor(s/60)%60,r=String(s%60).padStart(2,'0');return h?`${h}:${String(m).padStart(2,'0')}:${r}`:`${m}:${r}`;};
 // A new range is named by its times, so the chips say where they are: "1:12~1:41".
 const rangeName=(start,end)=>`${clock(start)}~${clock(end)}`;
 function parseTime(value){const text=String(value).trim(),h=/^(\d{2,3}):([0-5]\d):([0-5]\d)\.(\d)$/.exec(text);if(h)return Number(h[1])*36000+Number(h[2])*600+Number(h[3])*10+Number(h[4]);const m=/^(\d{1,5}):([0-5]\d)\.(\d)$/.exec(text);return m?Number(m[1])*600+Number(m[2])*10+Number(m[3]):null;}
 function timeFromDigits(values,hours=false){if(!Array.isArray(values)||values.length<5||values.length>8||values.some(v=>!/^\d?$/.test(String(v))))return null;const digits=values.map(v=>v||'0').join('');return hours?parseTime(digits.slice(0,-5)+':'+digits.slice(-5,-3)+':'+digits.slice(-3,-1)+'.'+digits.slice(-1)):parseTime(digits.slice(0,-3)+':'+digits.slice(-3,-1)+'.'+digits.slice(-1));}

 function parseLink(text){
  const raw=String(text).trim(); if(/^[\w-]{11}$/.test(raw))return {id:raw,ticks:0};
  const found=raw.match(/https?:\/\/[^\s<>]+/i);if(!found)return null;
  try {const u=new URL(found[0]);const host=u.hostname.toLowerCase();let id;
   if(host==='youtu.be')id=u.pathname.split('/')[1];
   else if(['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com'].includes(host)){id=u.searchParams.get('v');if(!id&&/^\/(shorts|embed|live)\//.test(u.pathname))id=u.pathname.split('/')[2];}
   if(!/^[\w-]{11}$/.test(id||''))return null;
   const t=u.searchParams.get('t')||u.searchParams.get('start')||'';let seconds=0;
   if(/^\d+(\.\d+)?s?$/.test(t))seconds=parseFloat(t);else {const m=/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(t);if(m)seconds=(+m[1]||0)*3600+(+m[2]||0)*60+(+m[3]||0);}
   return {id,ticks:Math.round(seconds*10)};
  }catch{return null;}
 }
 function validate(loop,duration){if(!Number.isInteger(loop.start)||!Number.isInteger(loop.end))return '시간을 00:00.0 형식으로 입력해 주세요.';if(loop.start<0||loop.end<=loop.start)return '끝 시간을 시작보다 뒤로 설정해 주세요.';if(duration&&loop.end>Math.round(duration*10))return '끝 시간이 영상 길이를 넘었어요.';if(loop.count!==null&&(!Number.isInteger(loop.count)||loop.count<1||loop.count>999))return '반복 횟수는 1~999회로 설정해 주세요.';return '';}
 function atCurrentTime(loop,seconds){if(!Number.isFinite(seconds)||seconds<0)throw Error('현재 재생 시각을 확인할 수 없어요.');const tick=Math.round(seconds*10);return {...loop,start:tick,end:tick};}
 function validDraft(loop){return loop&&Number.isInteger(loop.start)&&loop.end===loop.start?!validate({...loop,end:loop.start+1}):loop&&!validate(loop);}
 function withoutRate(value){const {rate,...rest}=value;return rest;}
 // Plays in the order the user checked the bookmarks (C, A -> C -> A -> C ...).
 function bookmarkSelection(video, ids) {
  const byId = new Map(video.loops.map(loop => [loop.id, loop]));
  const order = [...new Set(Array.isArray(ids) ? ids : [])];
  return order.map(id => byId.get(id)).filter(Boolean);
 }
 // ①②③ … for the play order of checked bookmarks.
 function orderLabel(n){return n>=1&&n<=20?String.fromCodePoint(0x2460+n-1):`${n}.`;}
 function selectionNumbers(video, ids){
  const numbers=new Map();
  bookmarkSelection(video, ids).forEach((loop,i)=>numbers.set(loop.id,i+1));
  return numbers;
 }
 // Fill a missing title from YouTube; never overwrite a name the user chose.
 function acceptTitle(video, title){
  const clean=String(title||'').trim().slice(0,160);
  if(!clean||video.title)return false;
  video.title=clean;return true;
 }
 function backupFile(videos, exportedAt=new Date().toISOString()){
  return {app:'Loopnote',format:1,exportedAt,videos:videos.map(({rev,...video})=>video)};
 }
 // Adds bookmarks from a backup without touching or replacing existing ones.
 function mergeBackup(videos, backup){
  const incoming=Array.isArray(backup)?backup:backup&&backup.app==='Loopnote'&&Array.isArray(backup.videos)?backup.videos:null;
  if(!incoming)throw Error('Loopnote 백업 파일이 아니에요.');
  const result={changed:[],addedVideos:0,addedLoops:0};
  for(const video of cleanLibrary(incoming)){
   const existing=videos.find(v=>v.id===video.id);
   if(!existing){
    if(!video.loops.length)continue;
    videos.push({...video,rev:0,draft:null,draftId:null});
    result.changed.push(video.id);result.addedVideos++;result.addedLoops+=video.loops.length;continue;
   }
   let changed=acceptTitle(existing,video.title);
   for(const loop of video.loops){
    const duplicate=existing.loops.some(l=>l.id===loop.id||(l.start===loop.start&&l.end===loop.end&&l.name===loop.name));
    if(duplicate)continue;
    existing.loops.push({...loop});result.addedLoops++;changed=true;
   }
   if(changed)result.changed.push(existing.id);
  }
  return result;
 }
 function legacyTitle(title){const t=String(title||'').trim().slice(0,160);return t==='제목 없는 영상'?'':t;}
 function cleanLibrary(input){
  if(!Array.isArray(input))return [];
  return input.filter(v=>v&&/^[\w-]{11}$/.test(v.id)).map(v=>({id:v.id,title:legacyTitle(v.title),rev:Number.isSafeInteger(v.rev)?v.rev:0,updated:Number(v.updated)||0,repeatIds:Array.isArray(v.repeatIds)?[...new Set(v.repeatIds.filter(id=>typeof id==='string'))]:[],repeatCount:Number.isInteger(v.repeatCount)&&v.repeatCount>=1&&v.repeatCount<=999?v.repeatCount:null,lastId:typeof v.lastId==='string'?v.lastId:null,draftId:typeof v.draftId==='string'?v.draftId:null,draft:validDraft(v.draft)?withoutRate(v.draft):null,loops:(Array.isArray(v.loops)?v.loops:[]).filter(l=>l&&typeof l.id==='string'&&!validate(l)).map(l=>({id:l.id,name:String(l.name||'이름 없는 구간').slice(0,40),start:l.start,end:l.end,count:l.count,updated:Number(l.updated)||0}))}));
 }
 class LoopEngine{
  constructor(){this.active=false;this.completed=0;this.seeking=false;this.seenStart=false;}
  start(loop){this.loop={...loop};this.active=true;this.completed=0;this.seeking=true;this.seenStart=false;}
  stop(){this.active=false;this.seeking=false;}
  step(seconds,state){
   if(!this.active||!this.loop||![1,0].includes(state)||!Number.isFinite(seconds))return null;
   const a=this.loop.start/10,b=this.loop.end/10;
   if(this.seeking){if(seconds>=a-.15&&seconds<Math.min(b,a+Math.max(.2,(b-a)/2))){this.seeking=false;this.seenStart=true;}else return null;}
   if(seconds<a-.2){this.seeking=true;return {type:'seek',seconds:a};}
   if(seconds>=b||state===0){if(!this.seenStart)return null;this.completed++;this.seenStart=false;
    if(this.loop.count!==null&&this.completed>=this.loop.count){this.active=false;return {type:'complete',seconds:b,completed:this.completed};}
    this.seeking=true;return {type:'seek',seconds:a,completed:this.completed};
   }return null;
  }
 }
 const api={fmt,fmtHours,clock,rangeName,parseTime,timeFromDigits,parseLink,validate,atCurrentTime,bookmarkSelection,cleanLibrary,orderLabel,selectionNumbers,acceptTitle,backupFile,mergeBackup,LoopEngine};if(typeof module!=='undefined')module.exports=api;root.LoopCore=api;
})(typeof window!=='undefined'?window:globalThis);
