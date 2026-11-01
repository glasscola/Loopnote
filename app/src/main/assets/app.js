'use strict';
const C=LoopCore,$=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const nativeAvailable=window.__ANDROID__===true;
const sharePopup=window.__SHARE_POPUP__===true;
const floatingPanel=window.__FLOATING_PANEL__===true;
const channelToken=window.__LOOPNOTE_CHANNEL_TOKEN__;delete window.__LOOPNOTE_CHANNEL_TOKEN__;
let nativePort=null,nativeSequence=0,nativeError='',bridgeResolve;
const nativeRequests=new Map(),bridgeReady=new Promise(resolve=>bridgeResolve=resolve);
window.addEventListener('message',event=>{
 if(!nativeAvailable||event.data!==channelToken||nativePort||!event.ports?.[0]||(event.source&&event.source!==window))return;
 nativePort=event.ports[0];nativePort.onmessage=event=>{try{const message=JSON.parse(event.data),request=nativeRequests.get(message.id);if(!request)return;clearTimeout(request.timer);nativeRequests.delete(message.id);if(message.error)request.reject(Error(message.error));else request.resolve(message.result);}catch{}};nativePort.start();bridgeResolve();
});
async function native(action,data={}){
 if(!nativeAvailable)return null;
 try{if(!nativePort)await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('앱 연결 시간이 초과됐어요. 앱을 다시 열어주세요.')),6000);bridgeReady.then(()=>{clearTimeout(timer);resolve();});});return await new Promise((resolve,reject)=>{const id=++nativeSequence,timer=setTimeout(()=>{nativeRequests.delete(id);reject(Error('앱 저장소 응답이 지연되고 있어요.'));},6000);nativeRequests.set(id,{resolve,reject,timer});nativePort.postMessage(JSON.stringify({id,action,...data}));});}catch(error){nativeError=error.message;return null;}
}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=n=>`<svg aria-hidden="true"><use href="#i-${n}"/></svg>`;
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
let videos=[],current=null,detailId=null,draft=null,selectedId=null,player=null,playerReady=false,playerVideo=null,apiPromise=null,editorOpen=false,mini=false,playing=false,finiteCount=5,lastTick=0;
let engine=new C.LoopEngine(),supportedRates=null,toastTimer,loadedDuration=0,persistFailed=false,lastFocus=null,storageReady=false,saveQueue=Promise.resolve(true),explicitSaving=false;
function storageStatus(text,error=false){$('#storageStatus').textContent=text;$('#storageStatus').classList.toggle('error',error);}
const revisions=new Map();let editorGeneration=0,linkGeneration=0,undoEntry=null;
function acceptLibrary(stored){videos=C.cleanLibrary(JSON.parse(stored));for(const v of videos)revisions.set(v.id,v.rev||0);}
function persist(videoId=current?.id){
 if(!videoId)return Promise.resolve(true);const video=getVideo(videoId),value=video?JSON.stringify(video):null;storageStatus('저장 중…');
 const operation=saveQueue.then(async()=>{try{if(!storageReady)throw Error('저장소를 다시 열어주세요.');const expectedRev=revisions.get(videoId)||0;
  if(nativeAvailable){const rev=await native('saveVideo',{videoId,value,expectedRev});if(rev===null)throw Error(nativeError||'기기에 저장하지 못했어요.');revisions.set(videoId,Number(rev));if(getVideo(videoId))getVideo(videoId).rev=Number(rev);}
  else{const stored=C.cleanLibrary(JSON.parse(localStorage.getItem('loopnote.v1')||'[]')),old=stored.find(v=>v.id===videoId);if((old?.rev||0)!==expectedRev)throw Error('다른 창에서 변경됐어요. 화면을 다시 열어주세요.');const next=stored.filter(v=>v.id!==videoId);if(value!==null)next.push({...JSON.parse(value),rev:expectedRev+1});localStorage.setItem('loopnote.v1',JSON.stringify(next));revisions.set(videoId,expectedRev+1);}
  persistFailed=false;storageStatus('이 기기에 저장됨');return true;
 }catch(error){persistFailed=true;storageStatus('저장 실패',true);toast(error.message);return false;}});saveQueue=operation;return operation;
}
function toast(message,undo=false){clearTimeout(toastTimer);$('#toastMessage').textContent=message;$('#undoDelete').classList.toggle('hidden',!undo);$('#toast').classList.remove('hidden');toastTimer=setTimeout(()=>{$('#toast').classList.add('hidden');undoEntry=null;},undo?7000:4000);}
function countText(count){return count===null?'무한':`${count}회`;}
function getVideo(id){return videos.find(v=>v.id===id);}
function sorted(){return [...videos].sort((a,b)=>b.updated-a.updated);}
function renderHome(){
 const items=sorted();$('#videoCount').textContent=videos.length;$('#sideCount').textContent=videos.reduce((sum,v)=>sum+v.loops.length,0);
 $('#videoGrid').innerHTML=items.length?items.map(v=>{const last=v.loops.find(l=>l.id===v.lastId)||v.loops[0];return `<button class="video-card" data-video="${v.id}"><div class="thumbnail" style="display:grid;place-items:center;color:var(--blue)">${icon('loop')}</div><div class="card-content"><div class="card-meta">${last?'<strong>'+esc(last.name)+'</strong>':''}${last?C.fmt(last.start)+' → '+C.fmt(last.end):'구간 설정'}</div><div class="card-sub">저장 구간 ${v.loops.length}개</div></div><span>›</span></button>`;}).join(''):'<div class="empty-state"><p>저장한 구간이 없습니다.</p><button class="button primary" data-action="add">YouTube 링크 추가</button></div>';
}
function home(){if(editorOpen)closeEditor();detailId=null;$('#homeView').classList.remove('hidden');$('#detailView').classList.add('hidden');renderHome();}
function showDetail(id){detailId=id;const v=getVideo(id);if(!v)return home();$('#homeView').classList.add('hidden');$('#detailView').classList.remove('hidden');$('#detailView').innerHTML=`<button class="detail-back" data-action="home">${icon('back')} 돌아가기</button><button class="button secondary" data-action="detailNew">+ 새 구간</button>`+v.loops.map(l=>`<article class="loop-card"><button class="loop-card-main" data-owner="${v.id}" data-edit="${esc(l.id)}"><strong>${esc(l.name)}</strong><div>${C.fmtHours(l.start)} → ${C.fmtHours(l.end)}</div><p>${countText(l.count)}</p></button><button class="icon-button" data-owner="${v.id}" data-menu="${esc(l.id)}" aria-label="${esc(l.name)} 수정·삭제">${icon('more')}</button></article>`).join('');}
function newDraft(ticks=600){return {name:'',start:ticks,end:ticks+100,count:null};}
function captureDraft(){if(!current||!draft)return Promise.resolve(true);current.draft={...draft};current.draftId=selectedId;return persist();}
function openEditor(id,loopId=null,autoplay=false,fresh=false,ticks=600){
 if(explicitSaving)return;editorGeneration++;
 if(editorOpen)captureDraft();stopPlayback();lastFocus=document.activeElement;current=getVideo(id);if(!current)return;
 selectedId=fresh?null:(loopId||(current.draft?current.draftId:current.lastId));let saved=current.loops.find(l=>l.id===selectedId);if(!saved)selectedId=null;
 draft=fresh?newDraft(ticks):{...(current.draft||saved||newDraft(ticks))};
 // A named saved selection must always load its own complete settings.
 if(loopId&&saved)draft={...saved};
 if(selectedId&&!saved)selectedId=null;
 finiteCount=draft.count===null?5:draft.count;current.updated=Date.now();editorOpen=true;mini=false;supportedRates=null;loadedDuration=0;
 document.body.classList.remove('mini-mode');document.body.classList.add('no-scroll');$('#miniPlayer').classList.add('hidden');$('#editorOverlay').classList.remove('hidden');
 $('#playerTitle').textContent=current.title;$('#editorVideoLabel').textContent=current.title;$('#playerStatus').textContent='준비됨';
 if(playerVideo!==id){destroyPlayer();$('#playerPlaceholder').classList.remove('hidden');}
 syncForm();$('.editor-layout').scrollTop=0;renderHome();persist();if(autoplay)startLoop();else $('.editor-layout').scrollTop=0;
}
function writeDigits(field,value){
 const group=$('#'+field+'Digits'),hours=document.body.classList.contains('expanded');group.dataset.hours=String(hours);const text=hours?C.fmtHours(value):C.fmt(value);$('#'+field+'Time').value=C.fmt(value);
 const digits=text.replace(/[^0-9]/g,''),decimalAt=digits.length-1,colonAt=digits.length-3;group.innerHTML=[...digits].map((digit,i)=>{
 const sep=i===colonAt||hours&&i===digits.length-5?':':i===decimalAt?'.':'';
 const place=hours&&i<digits.length-5?'시':i<colonAt?'분':i<decimalAt?'초':'0.1초';
 return (sep?`<span class="digit-separator" aria-hidden="true">${sep}</span>`:'')+`<input id="${field}Digit${i}" class="digit-input" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="1" placeholder="0" value="${digit}" autocomplete="off" aria-label="${field==='start'?'시작':'끝'} ${place} ${i+1}번째 숫자" data-max="${i===colonAt||hours&&i===digits.length-5?5:9}">`;
 }).join('');
}
function readDigits(group){const field=group.dataset.field;draft[field]=C.timeFromDigits([...group.querySelectorAll('input')].map(e=>e.value),group.dataset.hours==='true');$('#'+field+'Time').value=C.fmt(draft[field]);changed();}
function syncForm(){
 $('#loopName').value=draft.name||'';writeDigits('start',draft.start);writeDigits('end',draft.end);if(draft.count!==null)finiteCount=draft.count;$('#countInput').value=finiteCount;renderPresets();renderSettings();
}

function renderPresets(){const select=$('#presetSelect');select.innerHTML='<option value="">구간 선택</option>'+current.loops.map(l=>`<option value="${esc(l.id)}">${esc(l.name)} · ${C.fmtHours(l.start)}</option>`).join('');select.value=selectedId||'';$('#savedLoopList').innerHTML=current.loops.length?current.loops.map(l=>`<div class="bookmark-row"><button class="saved-loop ${l.id===selectedId?'active':''}" data-preset="${esc(l.id)}" data-owner="${current.id}"><span><strong>${esc(l.name)}</strong><br>${C.fmtHours(l.start)} → ${C.fmtHours(l.end)}</span><small>${countText(l.count)}</small></button><button class="icon-button" data-owner="${current.id}" data-menu="${esc(l.id)}" aria-label="${esc(l.name)} 수정·삭제">${icon('more')}</button></div>`).join(''):'<p class="empty-bookmarks">이 영상에 저장한 구간이 없습니다.</p>';}
function equalLoop(a,b){return !!a&&a.name===b.name&&a.start===b.start&&a.end===b.end&&a.count===b.count;}
function renderSettings(){
 document.body.classList.toggle('is-looping',engine.active);
 $('#captureBothButton').disabled=false;
 const zeroRange=Number.isInteger(draft.start)&&draft.start===draft.end;
 const error=C.validate(draft,loadedDuration);$('#timeError').textContent=zeroRange?'시작·끝을 현재 위치로 맞췄어요. 끝 시간을 늘려주세요.':error;$('#startButton').disabled=(!engine.active&&!!error)||starting;$('#compactRepeatButton').disabled=(!engine.active&&!!error)||starting;$('#compactRepeatButton').setAttribute('aria-checked',engine.active);$('#compactRepeatButton').setAttribute('aria-label',engine.active?'구간 반복 끄기':'구간 반복 켜기');$('#compactRepeatButton').classList.toggle('selected',engine.active);
 $('#durationLabel').textContent=error?'시간을 확인해 주세요':`선택 구간 ${((draft.end-draft.start)/10).toFixed(1)}초`;

 $('#countLabel').textContent=countText(draft.count);$('#infiniteButton').classList.toggle('selected',draft.count===null);$('#infiniteButton').setAttribute('aria-pressed',draft.count===null);$('#countInput').disabled=draft.count===null;
 const original=current.loops.find(l=>l.id===selectedId),same=equalLoop(original,draft);
 $('#saveButton').innerHTML=icon(same?'check':'book')+(same?'저장됨':selectedId?'수정 저장':'저장');$('#saveButton').disabled=same||!!error||explicitSaving||!storageReady;$('#saveAsButton').classList.toggle('hidden',!selectedId);$('#saveAsButton').disabled=!!error||explicitSaving||!storageReady;
 $('#startButton span').textContent=engine.active?'반복 끄기':'반복 시작';$('#startButton use').setAttribute('href',engine.active?'#i-loop':'#i-play');updateMini();
}
function changed(){remoteEpoch++;if(engine.active){engine.stop();native('mediaStop');$('#playerStatus').textContent='설정을 바꿨어요. 반복 시작을 다시 눌러 적용하세요.';}captureDraft();renderSettings();}
async function saveLoop(asNew=false){if(explicitSaving)return;const error=C.validate(draft,loadedDuration);if(error)return toast(error);const previous=JSON.stringify(current),oldSelected=selectedId,oldDraft={...draft};explicitSaving=true;$('.settings-side').inert=true;const loops=current.loops;let target=asNew?null:loops.find(l=>l.id===selectedId);if(!target){target={id:uid()};loops.push(target);}Object.assign(target,{name:draft.name.trim()||`구간 ${loops.length}`,start:draft.start,end:draft.end,count:draft.count,updated:Date.now()});selectedId=target.id;draft={...target};current.lastId=target.id;current.draftId=target.id;current.draft={...draft};current.updated=Date.now();const saved=await persist();explicitSaving=false;$('.settings-side').inert=false;if(!saved){Object.assign(current,JSON.parse(previous));selectedId=oldSelected;draft=oldDraft;syncForm();return;}syncForm();renderHome();if(detailId===current.id)showDetail(detailId);toast('저장했어요.');}
function closeEditor(){if(!editorOpen||explicitSaving)return;editorGeneration++;const pip=document.body.classList.contains('native-pip'),saved=captureDraft();stopPlayback();destroyPlayer();editorOpen=false;mini=false;document.body.classList.remove('no-scroll','mini-mode');$('#editorOverlay').classList.add('hidden');$('#miniPlayer').classList.add('hidden');if(detailId)showDetail(detailId);renderHome();if(lastFocus?.isConnected)lastFocus.focus();if(pip||sharePopup)saved.then(()=>native(pip?'closeMini':'closePopup'));}
let remoteSnapshot=null,remoteBusy=false,starting=false,remoteEpoch=0;
function stopPlayback(){remoteEpoch++;engine.stop();playing=false;if(nativeAvailable)native('mediaStop');}
function destroyPlayer(){player=null;playerReady=false;remoteSnapshot=null;}
async function remoteRequest(action,extra={},userAction=true){
 if(!nativeAvailable)throw Error('유튜브 원격 제어는 Android 앱에서 사용할 수 있어요.');
 const result=await native(action,{videoId:current.id,...extra});
 if(result===null){const message=nativeError||'유튜브 연결을 확인해 주세요.';throw Error(message);}return result;
}
function applyRemote(snapshot){remoteSnapshot=snapshot;playerReady=true;playing=snapshot.playing;engine.active=snapshot.active;loadedDuration=snapshot.durationMs/1000;$('#livePosition').textContent=C.fmt(Math.round(snapshot.positionMs/100));$('#playerStatus').textContent=snapshot.error||(snapshot.active&&!snapshot.confirmed?'유튜브 이동 응답 확인 중':snapshot.active&&!snapshot.playing?'유튜브 일시정지 · 반복 대기':snapshot.active?`유튜브 반복 중 · ${snapshot.completed}회 완료`:snapshot.completed>0?`${snapshot.completed}회 완료`:'준비됨');renderSettings();}
async function startLoop(){
 if(starting)return;const generation=editorGeneration;starting=true;remoteEpoch++;
 if(engine.active){await native('mediaStop');engine.stop();$('#playerStatus').textContent='반복을 껐어요. 유튜브는 계속 재생돼요.';starting=false;renderSettings();return;}
 const error=C.validate(draft);if(error){starting=false;renderSettings();return toast(error);}$('#startButton').disabled=true;$('#compactRepeatButton').disabled=true;
 try{const snapshot=await remoteRequest('mediaStart',{startMs:draft.start*100,endMs:draft.end*100,count:draft.count===null?0:draft.count});if(generation!==editorGeneration)return;applyRemote(snapshot);if(selectedId)current.lastId=selectedId;captureDraft();}catch(error){engine.stop();$('#playerStatus').textContent=error.message;toast(error.message);}finally{starting=false;renderSettings();}
}
async function previewVideo(){try{applyRemote(await remoteRequest('mediaSnapshot'));}catch(error){$('#playerStatus').textContent=error.message;toast(error.message);}}
async function captureBoth(){
 const owner=current,generation=editorGeneration;$('#captureBothButton').disabled=true;
 try{const snapshot=await remoteRequest('mediaSnapshot');if(current!==owner||generation!==editorGeneration)return;applyRemote(snapshot);draft=C.atCurrentTime(draft,snapshot.positionMs/1000);changed();syncForm();}catch(error){$('#playerStatus').textContent=error.message;toast(error.message);}finally{$('#captureBothButton').disabled=false;}
}
setInterval(async()=>{if(!editorOpen||!nativeAvailable||remoteBusy||starting)return;remoteBusy=true;const id=current.id,epoch=remoteEpoch;try{const snapshot=await remoteRequest('mediaSnapshot',{},false);if(editorOpen&&current.id===id&&epoch===remoteEpoch&&!starting)applyRemote(snapshot);}catch(error){if(editorOpen&&current.id===id&&epoch===remoteEpoch&&!starting){engine.stop();$('#playerStatus').textContent=error.message;renderSettings();}}finally{remoteBusy=false;}},500);
function updateMini(){if(!draft)return;$('#miniTitle').textContent=draft.name||current.title;$('#miniInfo').textContent=`${C.fmt(draft.start)}–${C.fmt(draft.end)} · ${countText(draft.count)}`;}
async function minimize(){return minimizeFloatingPanel();}
function restore(){mini=false;document.body.classList.remove('mini-mode');$('#miniPlayer').classList.add('hidden');}
async function minimizeFloatingPanel(){await captureDraft();if(floatingPanel)await native('collapsePanel');else await native('showBubble');}
async function closeFloatingPanel(){await captureDraft();stopPlayback();await native('closeOverlay');}
async function retireFloatingPanel(){await captureDraft();stopPlayback();await native('retirePanel');}
window.minimizeFloatingPanel=minimizeFloatingPanel;window.closeFloatingPanel=closeFloatingPanel;window.retireFloatingPanel=retireFloatingPanel;
window.onNativePip=active=>{mini=active;document.body.classList.toggle('native-pip',active);if(active){document.body.classList.add('mini-mode');$('#miniPlayer').classList.add('hidden');document.body.classList.remove('no-scroll');}else{document.body.classList.remove('mini-mode');if(editorOpen)document.body.classList.add('no-scroll');}};
window.onNativeStop=()=>{engine.stop();$('#playerStatus').textContent='유튜브에서 영상을 재생한 뒤 다시 시도해 주세요.';if(draft)renderSettings();};
window.onNativePause=()=>{};
window.onNativeResume=async()=>{if(!nativeAvailable||!storageReady||editorOpen||explicitSaving)return;const generation=editorGeneration;await saveQueue;const stored=await native('load');if(editorOpen||generation!==editorGeneration)return;if(stored!==null){try{acceptLibrary(stored);renderHome();if(detailId)showDetail(detailId);}catch{toast('저장된 구간을 불러오지 못했어요.');}}};
window.onNativeBack=()=>{if($('#actionDialog').open){$('#actionDialog').close();return true;}if($('#addDialog').open){$('#addDialog').close();return true;}if(editorOpen){closeEditor();return true;}if(detailId){home();return true;}return false;};
function setExpanded(expanded){document.body.classList.toggle('expanded',expanded);if(draft){writeDigits('start',draft.start);writeDigits('end',draft.end);}$('#expandButton').setAttribute('aria-expanded',expanded);$('#expandButton').textContent=expanded?'⌄':'⌃';if(floatingPanel)native('panelExpanded',{expanded});}
window.setPanelExpanded=expanded=>{document.body.classList.toggle('expanded',expanded);if(draft){writeDigits('start',draft.start);writeDigits('end',draft.end);}};
async function receiveLink(value,openSettings=true){
 const generation=++linkGeneration;const parsed=C.parseLink(value);if(!parsed){$('#urlError').textContent='YouTube 링크를 확인해 주세요.';toast('YouTube 링크를 확인해 주세요.');return false;}
 await saveQueue;if(generation!==linkGeneration)return false;if(editorOpen)await captureDraft();await saveQueue;if(generation!==linkGeneration)return false;
 const stored=nativeAvailable?await native('load'):(localStorage.getItem('loopnote.v1')||'[]');if(generation!==linkGeneration)return false;if(stored===null)return toast(nativeError);acceptLibrary(stored);editorOpen=false;current=null;
 $('#addDialog').close();let v=getVideo(parsed.id);if(!v){v={id:parsed.id,title:'',loops:[],lastId:null,draft:null,updated:Date.now()};videos.push(v);persist(v.id);}
 if(openSettings){setExpanded(false);detailId=parsed.id;openEditor(parsed.id,null,false,false,parsed.ticks||600);}else home();$('#shareLoading').classList.add('hidden');return true;
}
window.receiveYouTubeLink=receiveLink;
window.receiveFloatingYouTubeLink=value=>receiveLink(value,true);
function showActions(title,actions){const d=$('#actionDialog');d.innerHTML=`<div class="dialog-head"><h2>${esc(title)}</h2><button class="icon-button" data-action="closeActions" aria-label="닫기">${icon('close')}</button></div>`;for(const action of actions){const b=document.createElement('button');b.className='dialog-action'+(action.danger?' danger':'');b.textContent=action.label;b.onclick=()=>{d.close();action.run();};d.appendChild(b);}d.showModal();}
function askText(title,value,onSave){const d=$('#actionDialog');d.innerHTML=`<form id="renameForm"><div class="dialog-head"><h2>${esc(title)}</h2><button type="button" class="icon-button" data-action="closeActions" aria-label="닫기">${icon('close')}</button></div><input id="renameInput" maxlength="160" style="width:100%;padding:13px;margin:18px 0" value="${esc(value)}" required><button class="button primary full" type="submit">저장</button></form>`;$('#renameForm').onsubmit=e=>{e.preventDefault();const text=$('#renameInput').value.trim();if(!text)return;d.close();onSave(text);};d.showModal();$('#renameInput').focus();}
async function selectBookmark(videoId,id){if(!await receiveLink('https://youtu.be/'+videoId,true))return;const video=getVideo(videoId);if(!video?.loops.some(l=>l.id===id))return toast('이 영상의 북마크를 다시 확인해 주세요.');openEditor(videoId,id);setExpanded(true);}
function refreshBookmarks(videoId){renderHome();if(editorOpen&&current?.id===videoId)renderPresets();if(detailId===videoId)showDetail(videoId);}
async function deleteBookmark(videoId,id){
 if(explicitSaving)return;const video=getVideo(videoId),index=video?.loops.findIndex(l=>l.id===id);if(index===undefined||index<0)return;
 const previous=JSON.stringify(video),removed={...video.loops[index]};explicitSaving=true;$('.settings-side').inert=true;video.loops.splice(index,1);if(video.lastId===id)video.lastId=null;if(video.draftId===id)video.draftId=null;
 if(current?.id===videoId&&selectedId===id){selectedId=null;stopPlayback();}
 video.updated=Date.now();const ok=await persist(videoId);explicitSaving=false;$('.settings-side').inert=false;if(!ok){Object.assign(video,JSON.parse(previous));if(current?.id===videoId)selectedId=video.draftId;return refreshBookmarks(videoId);}
 undoEntry={videoId,loop:removed,index};refreshBookmarks(videoId);if(editorOpen)renderSettings();toast('북마크를 삭제했어요.',true);
}
async function undoDelete(){
 const entry=undoEntry;if(!entry||explicitSaving)return;const video=getVideo(entry.videoId);if(!video||video.loops.some(l=>l.id===entry.loop.id))return;
 explicitSaving=true;$('.settings-side').inert=true;video.loops.splice(Math.min(entry.index,video.loops.length),0,{...entry.loop});video.updated=Date.now();const ok=await persist(video.id);explicitSaving=false;$('.settings-side').inert=false;if(!ok)video.loops=video.loops.filter(l=>l.id!==entry.loop.id);else undoEntry=null;refreshBookmarks(video.id);if(ok)toast('삭제를 취소했어요.');
}
function loopMenu(videoId,id){const video=getVideo(videoId),loop=video?.loops.find(l=>l.id===id);if(!loop)return;showActions(loop.name,[{label:'수정',run:()=>selectBookmark(videoId,id)},{label:'삭제',danger:true,run:()=>deleteBookmark(videoId,id)}]);}
const actions={undoDelete,home,openSetup:()=>native('openSetup'),showBubble:()=>native('showBubble'),add:()=>{$('#urlError').textContent='';$('#addDialog').showModal();$('#urlInput').focus();},closeAdd:()=>$('#addDialog').close(),closeActions:()=>$('#actionDialog').close(),closeEditor,newLoop:()=>{captureDraft();stopPlayback();selectedId=null;draft=newDraft();syncForm();},detailNew:async()=>{const id=detailId;if(await receiveLink('https://youtu.be/'+id,true)){openEditor(id,null,false,true);setExpanded(true);}},startLoop,previewVideo,captureBoth,saveLoop:()=>saveLoop(),saveAs:()=>saveLoop(true),toggleExpanded:()=>setExpanded(!document.body.classList.contains('expanded')),infinite:()=>{draft.count=draft.count===null?finiteCount:null;changed();},finite:()=>{draft.count=finiteCount;changed();},countMinus:()=>{finiteCount=Math.max(1,finiteCount-1);draft.count=finiteCount;$('#countInput').value=finiteCount;changed();},countPlus:()=>{finiteCount=Math.min(999,finiteCount+1);draft.count=finiteCount;$('#countInput').value=finiteCount;changed();},captureStart:()=>capturePoint('start'),captureEnd:()=>capturePoint('end'),minimize,restore,closeMini:closeEditor,openYoutube:()=>{const url='https://www.youtube.com/watch?v='+current.id+'&t='+Math.floor(draft.start/10);if(nativeAvailable)native('openYoutube',{url});else window.open(url,'_blank','noopener');},renameVideo:()=>{const v=getVideo(detailId);askText('영상 이름',v.title,text=>{v.title=text;persist(v.id);showDetail(v.id);});},videoMenu:()=>{const v=getVideo(detailId);showActions('영상 관리',[{label:'영상 이름 변경',run:actions.renameVideo},{label:'영상과 저장 구간 모두 삭제',danger:true,run:()=>showActions('영상과 모든 구간을 삭제할까요?',[{label:'취소',run:()=>{}},{label:'모두 삭제',danger:true,run:()=>{if(current?.id===v.id&&editorOpen)closeEditor();videos=videos.filter(x=>x.id!==v.id);persist(v.id);home();toast('영상과 저장 구간을 삭제했어요.');}}])}]);}};
async function capturePoint(field){const owner=current,generation=editorGeneration;try{const snapshot=await remoteRequest('mediaSnapshot');if(current!==owner||generation!==editorGeneration)return;applyRemote(snapshot);draft[field]=Math.round(snapshot.positionMs/100);writeDigits(field,draft[field]);changed();}catch(error){toast(error.message);}}

document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||explicitSaving)return;if(b.dataset.action){actions[b.dataset.action]?.();return;}if(b.dataset.preset)return selectBookmark(b.dataset.owner,b.dataset.preset);if(b.dataset.video)return showDetail(b.dataset.video);if(b.dataset.edit)return selectBookmark(b.dataset.owner,b.dataset.edit);if(b.dataset.play)return openEditor(detailId,b.dataset.play,true);if(b.dataset.menu)return loopMenu(b.dataset.owner,b.dataset.menu);if(b.dataset.nudge)nudge(b.dataset.nudge);});
function nudge(value){const [field,amount]=value.split(':');const input=$('#'+(field==='start'?'startTime':'endTime'));const parsed=C.parseTime(input.value);draft[field]=Math.max(0,(parsed===null?draft[field]||0:parsed)+Number(amount));writeDigits(field,draft[field]);changed();}
let holdTimer,holdInterval,holdRepeating=false;
document.addEventListener('pointerdown',e=>{const b=e.target.closest('[data-nudge]');if(!b)return;holdRepeating=false;holdTimer=setTimeout(()=>{holdRepeating=true;holdInterval=setInterval(()=>nudge(b.dataset.nudge),100);},450);});
for(const event of ['pointerup','pointercancel','blur'])window.addEventListener(event,()=>{clearTimeout(holdTimer);clearInterval(holdInterval);});
$('#searchInput').addEventListener('input',renderHome);$('#addForm').addEventListener('submit',e=>{e.preventDefault();receiveLink($('#urlInput').value);});
$('#loopName').addEventListener('input',e=>{draft.name=e.target.value;changed();});
for(const [id,field] of [['startTime','start'],['endTime','end']])$('#'+id).addEventListener('input',e=>{draft[field]=C.parseTime(e.target.value);if(draft[field]!==null)writeDigits(field,draft[field]);changed();});

function enterDigits(input,text){
 const group=input.closest('.digit-editor'),inputs=[...group.querySelectorAll('input')],start=inputs.indexOf(input),digits=String(text).normalize('NFKC').replace(/[^0-9]/g,'');
 if(!digits){input.value='';readDigits(group);return;}
 let next=start;
 for(const digit of digits){if(next>=inputs.length)break;const target=inputs[next];if(Number(digit)>Number(target.dataset.max)){toast('초의 십의 자리는 0~5로 입력해 주세요.');target.value='';break;}target.value=digit;next++;}
 readDigits(group);const target=inputs[Math.min(next,inputs.length-1)];target.focus();target.select();
}
document.addEventListener('focusin',e=>{if(e.target.matches('.digit-input')){e.target.select();requestAnimationFrame(()=>{if(document.activeElement===e.target)e.target.select();});}});
document.addEventListener('pointerup',e=>{if(e.target.matches('.digit-input'))requestAnimationFrame(()=>{if(document.activeElement===e.target)e.target.select();});});
document.addEventListener('beforeinput',e=>{if(e.target.matches('.digit-input')&&!e.isComposing&&e.inputType.startsWith('insert')&&e.data!==null){e.preventDefault();enterDigits(e.target,e.data);}});
document.addEventListener('input',e=>{if(e.target.matches('.digit-input')&&!e.isComposing)enterDigits(e.target,e.target.value);});
document.addEventListener('compositionend',e=>{if(e.target.matches('.digit-input'))enterDigits(e.target,e.target.value);});
document.addEventListener('paste',e=>{if(!e.target.matches('.digit-input'))return;e.preventDefault();enterDigits(e.target,e.clipboardData.getData('text'));});
document.addEventListener('keydown',e=>{
 if(!e.target.matches('.digit-input'))return;const input=e.target,group=input.closest('.digit-editor'),inputs=[...group.querySelectorAll('input')],i=inputs.indexOf(input);
 if(e.key==='Backspace'&&!input.value&&i>0){e.preventDefault();inputs[i-1].value='';inputs[i-1].focus();readDigits(group);}
 if(e.key==='ArrowLeft'&&i>0){e.preventDefault();inputs[i-1].focus();inputs[i-1].select();}
 if(e.key==='ArrowRight'&&i<inputs.length-1){e.preventDefault();inputs[i+1].focus();inputs[i+1].select();}
});
$('#countInput').addEventListener('input',e=>{finiteCount=Number(e.target.value);draft.count=finiteCount;changed();});
$('#presetSelect').addEventListener('change',e=>{captureDraft();stopPlayback();selectedId=e.target.value||null;const l=current.loops.find(x=>x.id===selectedId);draft=l?{...l}:newDraft();if(l)current.lastId=l.id;captureDraft();syncForm();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&editorOpen&&!$('#actionDialog').open&&!$('#addDialog').open)closeEditor();if(e.key==='/'&&!editorOpen&&!['INPUT','TEXTAREA'].includes(document.activeElement.tagName)){e.preventDefault();$('#searchInput').focus();}});
document.addEventListener('error',event=>{if(event.target?.tagName==='IMG')event.target.style.visibility='hidden';},true);
window.addEventListener('beforeunload',captureDraft);document.addEventListener('visibilitychange',()=>{if(document.hidden&&!nativeAvailable&&playerReady)player.pauseVideo();});
for(const dialog of $$('dialog'))dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
async function initialize(){
 if(nativeAvailable)console.info('LOOPNOTE_DOM_READY:'+channelToken);
 try{
  const stored=nativeAvailable?await native('load'):(localStorage.getItem('loopnote.v1')||'[]');
  if(nativeAvailable&&stored===null)throw Error(nativeError||'앱 저장소를 연결하지 못했어요.');
  acceptLibrary(stored);storageReady=true;storageStatus('이 기기에 저장됨');
 }catch(error){storageReady=false;storageStatus('저장소 연결 실패',true);toast(error.message);$('#shareLoading').textContent='저장소를 연결하지 못했어요. 창을 닫고 다시 열어주세요.';}
 if(nativeAvailable)$('#openSetup').classList.remove('hidden');if(nativeAvailable&&!floatingPanel)$('#enableBubble').classList.remove('hidden');renderHome();window.loopnoteReady=true;if(nativeAvailable&&storageReady)await native('ready');
}
initialize();





