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
// Throws the request's own error. Use this when the message matters: the shared
// nativeError below can be overwritten by another request finishing in between.
async function nativeCall(action,data={}){
 if(!nativeAvailable)throw Error('Android 앱에서 사용할 수 있어요.');
 if(!nativePort)await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('앱 연결 시간이 초과됐어요. 앱을 다시 열어주세요.')),6000);bridgeReady.then(()=>{clearTimeout(timer);resolve();});});
 return await new Promise((resolve,reject)=>{const id=++nativeSequence,timer=setTimeout(()=>{nativeRequests.delete(id);reject(Error('앱 응답이 지연되고 있어요. 다시 시도해 주세요.'));},6000);nativeRequests.set(id,{resolve,reject,timer});nativePort.postMessage(JSON.stringify({id,action,...data}));});
}
async function native(action,data={}){
 if(!nativeAvailable)return null;
 try{return await nativeCall(action,data);}catch(error){nativeError=error.message;return null;}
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
  if(nativeAvailable){const rev=await nativeCall('saveVideo',{videoId,value,expectedRev});if(rev===null)throw Error('기기에 저장하지 못했어요.');revisions.set(videoId,Number(rev));if(getVideo(videoId))getVideo(videoId).rev=Number(rev);}
  else{const stored=C.cleanLibrary(JSON.parse(localStorage.getItem('loopnote.v1')||'[]')),old=stored.find(v=>v.id===videoId);if((old?.rev||0)!==expectedRev)throw Error('다른 창에서 변경됐어요. 화면을 다시 열어주세요.');const next=stored.filter(v=>v.id!==videoId);if(value!==null)next.push({...JSON.parse(value),rev:expectedRev+1});localStorage.setItem('loopnote.v1',JSON.stringify(next));revisions.set(videoId,expectedRev+1);}
  persistFailed=false;storageStatus('이 기기에 저장됨');return true;
 }catch(error){persistFailed=true;nativeError=error.message;storageStatus('저장 실패',true);toast(error.message);return false;}});saveQueue=operation;return operation;
}
function toast(message,undo=false){askAccess(message);clearTimeout(toastTimer);$('#toastMessage').textContent=message;$('#undoDelete').classList.toggle('hidden',!undo);$('#toast').classList.remove('hidden');toastTimer=setTimeout(()=>{$('#toast').classList.add('hidden');undoEntry=null;},undo?7000:4000);}
function countText(count){return count===null?'무한':`${count}회`;}
function getVideo(id){return videos.find(v=>v.id===id);}
function videoName(video){return video.title||'제목 없는 영상';}
function sorted(){return [...videos].sort((a,b)=>b.updated-a.updated);}
function renderHome(){
 const query=$('#searchInput').value.trim().toLowerCase();
 const matches=v=>!query||videoName(v).toLowerCase().includes(query)||v.loops.some(l=>l.name.toLowerCase().includes(query));
 const items=sorted().filter(matches);$('#videoCount').textContent=videos.length;$('#sideCount').textContent=videos.reduce((sum,v)=>sum+v.loops.length,0);
 $('#searchInput').classList.toggle('hidden',videos.length<2);
 $('#videoGrid').innerHTML=items.length?items.map(v=>{const last=v.loops.find(l=>l.id===v.lastId)||v.loops[0];return `<button class="video-card" data-video="${v.id}"><div class="thumbnail" style="display:grid;place-items:center;color:var(--blue)">${icon('loop')}</div><div class="card-content"><div class="card-title${v.title?'':' untitled'}">${esc(videoName(v))}</div><div class="card-meta">${last?'<strong>'+esc(last.name)+'</strong>':''}${last?C.fmt(last.start)+' → '+C.fmt(last.end):'구간 설정'}</div><div class="card-sub">저장 구간 ${v.loops.length}개</div></div><span>›</span></button>`;}).join('')
  :query?'<div class="empty-state"><strong>검색 결과가 없어요</strong><p>영상 제목이나 구간 이름으로 찾아보세요.</p></div>'
  :'<div class="empty-state"><strong>저장한 구간이 없어요</strong><p>유튜브 영상에서 공유하거나 링크를 추가하세요.</p></div>';
}
function home(){if(editorOpen)closeEditor();detailId=null;$('#homeView').classList.remove('hidden');$('#detailView').classList.add('hidden');renderHome();}
function showDetail(id) {
 const scrollTop = detailId === id ? $('#detailBookmarks')?.scrollTop ?? 0 : 0;
 detailId=id;
 const video=getVideo(id);
 if(!video)return home();
 $('#homeView').classList.add('hidden');
 $('#detailView').classList.remove('hidden');
 $('#detailView').innerHTML=`<div class="detail-tools">
  <button class="detail-back" data-action="home">${icon('back')} 돌아가기</button>
  <button class="button secondary" data-action="detailNew">+ 새 구간</button>
 </div><div class="detail-title-row"><h2 class="detail-heading">${esc(videoName(video))}</h2>
  <button class="button secondary small" data-action="renameVideo">이름 변경</button></div>
 <div id="detailBookmarks" class="saved-loop-list"></div><div id="detailSequenceControls"></div>`;
 renderBookmarkPicker(video, $('#detailBookmarks'), $('#detailSequenceControls'), true);
 $('#detailBookmarks').scrollTop = scrollTop;
}
function newDraft(ticks=600){return {name:'',start:ticks,end:ticks+100,count:null};}
function captureDraft(force=false){
 if(!current||!draft)return Promise.resolve(true);
 if(!force&&current.draftId===selectedId&&equalLoop(current.draft,draft))return saveQueue;
 current.draft={...draft};
 current.draftId=selectedId;
 return persist();
}
function openEditor(id,loopId=null,autoplay=false,fresh=false,ticks=600){
 if(explicitSaving)return;editorGeneration++;
 if(editorOpen)captureDraft();stopPlayback();lastFocus=document.activeElement;current=getVideo(id);if(!current)return;
 selectedId=fresh?null:(loopId||(current.draft?current.draftId:current.lastId));let saved=current.loops.find(l=>l.id===selectedId);if(!saved)selectedId=null;
 draft=fresh?newDraft(ticks):{...(current.draft||saved||newDraft(ticks))};
 // A named saved selection must always load its own complete settings.
 if(loopId&&saved)draft={...saved};
 if(selectedId&&!saved)selectedId=null;
 finiteCount=draft.count===null?5:draft.count;current.updated=Date.now();editorOpen=true;resetQuick();mini=false;supportedRates=null;loadedDuration=0;
 document.body.classList.remove('mini-mode');document.body.classList.add('no-scroll');$('#miniPlayer').classList.add('hidden');$('#editorOverlay').classList.remove('hidden');
 $('#playerTitle').textContent=current.title;$('#editorVideoLabel').textContent=current.title;$('#playerStatus').textContent='준비됨';
 if(playerVideo!==id){destroyPlayer();$('#playerPlaceholder').classList.remove('hidden');}
 syncForm();$('.editor-layout').scrollTop=0;renderHome();if(autoplay)startLoop();
}
function writeDigits(field,value){
 const group=$('#'+field+'Digits');
 $('#'+field+'Time').value=C.fmt(value);
 renderDigits(group,value,document.body.classList.contains('expanded'));
}
function renderDigits(group,value,hours){
 const field=group.dataset.field;
 const prefix=group.hasAttribute('data-bookmark-time') ? 'edit-'+field : field;
 group.dataset.hours=String(hours);
 const text=hours?C.fmtHours(value):C.fmt(value);
 const digits=text.replace(/[^0-9]/g,''),decimalAt=digits.length-1,colonAt=digits.length-3;group.innerHTML=[...digits].map((digit,i)=>{
 const sep=i===colonAt||hours&&i===digits.length-5?':':i===decimalAt?'.':'';
 const place=hours&&i<digits.length-5?'시':i<colonAt?'분':i<decimalAt?'초':'0.1초';
 return (sep?`<span class="digit-separator" aria-hidden="true">${sep}</span>`:'')+`<input id="${prefix}Digit${i}" class="digit-input" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="1" placeholder="0" value="${digit}" autocomplete="off" aria-label="${field==='start'?'시작':'끝'} ${place} ${i+1}번째 숫자" data-max="${i===colonAt||hours&&i===digits.length-5?5:9}">`;
 }).join('');
}
function readDigitValue(group){
 return C.timeFromDigits([...group.querySelectorAll('input')].map(input=>input.value),group.dataset.hours==='true');
}
function readDigits(group){
 if(group.hasAttribute('data-bookmark-time')){
  $('#editBookmarkError').textContent='';
  return;
 }
 const field=group.dataset.field;
 draft[field]=readDigitValue(group);
 $('#'+field+'Time').value=C.fmt(draft[field]);
 changed();
}
function syncForm(){
 $('#loopName').value=draft.name||'';writeDigits('start',draft.start);writeDigits('end',draft.end);if(draft.count!==null)finiteCount=draft.count;$('#countInput').value=finiteCount;renderPresets();renderSettings();
}

function renderPresets() {
 const select=$('#presetSelect');
 select.innerHTML='<option value="">구간 선택</option>'+current.loops.map(loop=>
  `<option value="${esc(loop.id)}">${esc(loop.name)} · ${C.fmtHours(loop.start)}</option>`).join('');
 select.value=selectedId||'';
 renderBookmarkPicker(current, $('#savedLoopList'), $('#overlaySequenceControls'), false);
}

const COUNT_CHOICES = [1, 3, 5];
const bookmarkChoices = new Map();
let activeSequence = null;
let sourceChanged = false;

function bookmarkChoice(video) {
 if (!bookmarkChoices.has(video.id)) {
  bookmarkChoices.set(video.id, { ids: new Set(video.repeatIds || []), count: video.repeatCount ?? null });
 }
 return bookmarkChoices.get(video.id);
}

function renderBookmarkPicker(video, list, controls, inLibrary) {
 const choice = bookmarkChoice(video);
 // The list stays in timeline order; the check badge shows the play order.
 const ordered = [...video.loops].sort((a, b) => a.start - b.start || a.end - b.end);
 const scrollTop = list.scrollTop;
 list.innerHTML = ordered.length ? ordered.map(loop => `
  <div class="bookmark-row">
    <button class="saved-loop bookmark-choice" data-bookmark-choice="${esc(loop.id)}"
            data-owner="${video.id}" aria-pressed="${choice.ids.has(loop.id)}">
      <span class="bookmark-check" aria-hidden="true"></span>
      <span class="bookmark-caption"><strong>${esc(loop.name)}</strong><br>${C.fmt(loop.start)} – ${C.fmt(loop.end)}</span>
    </button>
    <button class="bookmark-edit-button" data-owner="${video.id}" data-edit-bookmark="${esc(loop.id)}"
            aria-label="${esc(loop.name)} 수정">${icon('edit')} 수정</button>
  </div>`).join('') : '<p class="empty-bookmarks">이 영상에 저장한 구간이 없어요.</p>';
 list.scrollTop = scrollTop;
 paintChoiceOrder(video, list);

 if (!ordered.length) {
  controls.innerHTML = '';
  return;
 }
 controls.innerHTML = `<div class="sequence-controls">
  <div class="sequence-row">
   <p class="sequence-order"></p>
   <label class="sequence-picker"><span>반복 횟수</span><select data-sequence-count data-owner="${video.id}" aria-label="반복 횟수 (체크한 구간을 모두 한 번 들으면 1회)">
    <option value="0">무한</option>
    ${COUNT_CHOICES.map(n=>`<option value="${n}">${n}회</option>`).join('')}
    <option value="custom">직접 입력</option>
   </select></label>
  </div>
  <label class="sequence-custom hidden">횟수 <input type="number" data-custom-count
    data-owner="${video.id}" min="1" max="999" inputmode="numeric" value="${choice.count ?? 1}"></label>
  <button class="button primary full" data-repeat-bookmarks="${video.id}"></button>
 </div>`;
 const select = controls.querySelector('[data-sequence-count]');
 select.value = choice.count === null ? '0' : COUNT_CHOICES.includes(choice.count) ? String(choice.count) : 'custom';
 controls.querySelector('.sequence-custom').classList.toggle('hidden', select.value !== 'custom');
 updateBookmarkControls(video, controls, inLibrary);
}

function paintChoiceOrder(video, list) {
 const numbers = C.selectionNumbers(video, [...bookmarkChoice(video).ids]);
 for (const button of list.querySelectorAll('[data-bookmark-choice]')) {
  const n = numbers.get(button.dataset.bookmarkChoice);
  button.setAttribute('aria-pressed', String(!!n));
  button.querySelector('.bookmark-check').textContent = n ? String(n) : '';
  const name = button.querySelector('strong')?.textContent || '';
  button.setAttribute('aria-label', n ? `${n}번째로 재생: ${name}` : `${name} 선택 안 됨`);
 }
}

function updateBookmarkControls(video, controls, inLibrary) {
 const button = controls.querySelector('[data-repeat-bookmarks]');
 if (!button) return;
 const choice = bookmarkChoice(video);
 const selected = C.bookmarkSelection(video, [...choice.ids]);
 controls.querySelector('.sequence-order').textContent = selected.length
  ? selected.map((loop, i) => `${i + 1}. ${loop.name}`).join(' → ') : '누른 순서대로 재생해요';
 button.disabled = !selected.length || starting || (choice.count !== null &&
  (!Number.isInteger(choice.count) || choice.count < 1 || choice.count > 999));
 button.textContent = inLibrary ? '유튜브에서 열기' : selected.length === 1
  ? '선택한 구간 반복' : selected.length ? `선택한 ${selected.length}구간 반복` : '선택한 구간 반복';
}

function setBookmarkView(visible) {
 document.body.classList.toggle('bookmark-view', visible);
 if (visible) $('#savedLoopList').scrollTop = 0;
}

function openBookmarks() {
 if (!current || !editorOpen) return;
 if (sourceChanged) return toast('현재 유튜브 영상에서 공유 → Loopnote로 열어 주세요.');
 setExpanded(true);
 setBookmarkView(true);
}

function editTimes() {
 setBookmarkView(false);
 $('.editor-layout').scrollTop = 0;
}

async function repeatBookmarks(videoId, inLibrary) {
 const video = getVideo(videoId);
 if (!video || starting || (inLibrary ? detailId !== videoId : current !== video || sourceChanged)) return;
 const choice = bookmarkChoice(video);
 const loops = C.bookmarkSelection(video, [...choice.ids]);
 if (!loops.length) return;
 const count = choice.count;
 for (const loop of loops) {
  const error = C.validate({ ...loop, count }, inLibrary ? 0 : loadedDuration);
  if (error) return toast(error);
 }

 const generation = editorGeneration;
 const epoch = ++remoteEpoch;
 starting = true;
 const controls = inLibrary ? $('#detailSequenceControls') : $('#overlaySequenceControls');
 updateBookmarkControls(video, controls, inLibrary);
 try {
  const previousIds = video.repeatIds;
  const previousCount = video.repeatCount;
  video.repeatIds = loops.map(loop => loop.id);
  video.repeatCount = count;
  if (!await persist(video.id)) {
   video.repeatIds = previousIds;
   video.repeatCount = previousCount;
   return;
  }
  if (generation !== editorGeneration || epoch !== remoteEpoch ||
      (inLibrary ? detailId !== videoId : current !== video)) return;
  if (inLibrary) {
   if (!nativeAvailable) return toast('Android 앱에서 유튜브를 열어 주세요.');
   showActions('유튜브에서 공유 → Loopnote로 연 뒤 구간을 누르세요.', [
    {label:'유튜브 열기', run:()=>native('openYoutube',{url:'https://www.youtube.com/watch?v='+videoId})}
   ]);
   return;
  }
  activeSequence = { videoId, loops, count };
  marking = null; quickManual = false; quickNew = false;
  const snapshot = await remoteRequest('mediaStartSequence', {
   ranges: loops.map(loop => ({ startMs: loop.start * 100, endMs: loop.end * 100 })),
   count: count ?? 0
  });
  if (generation !== editorGeneration || epoch !== remoteEpoch) return;
  applyRemote(snapshot);
  setBookmarkView(false);
  setExpanded(false);
 } catch (error) {
  if (generation === editorGeneration && epoch === remoteEpoch) {
   activeSequence = null;
   engine.stop();
   remoteSnapshot = null;
   playbackMessage = error.message;
   updateSourceError(error.message);
   toast(error.message);
  }
 } finally {
  starting = false;
  if (controls.isConnected) updateBookmarkControls(video, controls, inLibrary);
  if (editorOpen) renderSettings();
 }
}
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
 $('#startButton span').textContent=engine.active?'반복 끄기':'반복 시작';$('#startButton use').setAttribute('href',engine.active?'#i-loop':'#i-play');const running = engine.active && activeSequence?.videoId === current.id;
 const range = running && activeSequence.loops[remoteSnapshot?.rangeIndex ?? 0];
 $('#sequenceCompactStatus').textContent = sourceChanged ? '현재 영상을 다시 공유해 주세요'
  : playbackMessage || remoteSnapshot?.error || (range && remoteSnapshot.confirmed
   ? `${range.name} · ${activeSequence.count === null ? remoteSnapshot.completed+'회 완료' : (remoteSnapshot.completed+1)+'/'+activeSequence.count+'회'}`
   : engine.active ? remoteSnapshot?.confirmed ? '반복 중' : '구간 이동 중'
   : remoteSnapshot?.completed ? `${remoteSnapshot.completed}회 완료` : '');
 updateMini();
 renderQuick();
}
function changed(){
 if(engine.active || starting){
  stopPlayback();
  playbackMessage='설정을 바꿨어요. 반복을 다시 시작해 주세요.';
 }
 captureDraft();
 renderSettings();
}
async function saveLoop(asNew=false){if(explicitSaving)return false;const error=C.validate(draft,loadedDuration);if(error){toast(error);return false;}const previous=JSON.stringify(current),oldSelected=selectedId,oldDraft={...draft};explicitSaving=true;$('.settings-side').inert=true;const loops=current.loops;let ok=false;let target=asNew?null:loops.find(l=>l.id===selectedId);if(!target){target={id:uid()};loops.push(target);}Object.assign(target,{name:draft.name.trim()||`구간 ${loops.length}`,start:draft.start,end:draft.end,count:draft.count,updated:Date.now()});selectedId=target.id;draft={...target};current.lastId=target.id;current.draftId=target.id;current.draft={...draft};current.updated=Date.now();const saved=await persist();explicitSaving=false;$('.settings-side').inert=false;if(!saved){Object.assign(current,JSON.parse(previous));selectedId=oldSelected;draft=oldDraft;syncForm();return false;}syncForm();renderHome();if(detailId===current.id)showDetail(detailId);toast('저장했어요.');return true;}
function closeEditor(){if(!editorOpen||explicitSaving)return;editorGeneration++;const pip=document.body.classList.contains('native-pip'),saved=captureDraft();stopPlayback();destroyPlayer();editorOpen=false;mini=false;document.body.classList.remove('no-scroll','mini-mode');$('#editorOverlay').classList.add('hidden');$('#miniPlayer').classList.add('hidden');if(detailId)showDetail(detailId);renderHome();if(lastFocus?.isConnected)lastFocus.focus();if(pip||sharePopup)saved.then(()=>native(pip?'closeMini':'closePopup'));}
let remoteSnapshot=null,remoteBusy=false,starting=false,remoteEpoch=0,playbackMessage='';
function stopPlayback(){
 remoteEpoch++;
 activeSequence=null;
 remoteSnapshot=null;
 playbackMessage='';
 engine.stop();
 playing=false;
 return nativeAvailable ? native('mediaStop') : Promise.resolve(true);
}
function destroyPlayer(){player=null;playerReady=false;remoteSnapshot=null;}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function remoteRequest(action,extra={},userAction=true){
 if(!nativeAvailable)throw Error('유튜브 원격 제어는 Android 앱에서 사용할 수 있어요.');
 const videoId=current.id;
 const generation=editorGeneration,epoch=remoteEpoch;
 // The YouTube connection is set up asynchronously; a tap right after sharing
 // used to fail with "연결 중". Retry a few times instead of surfacing it.
 for(let attempt=0;;attempt++){
  if(generation!==editorGeneration||epoch!==remoteEpoch)throw Error('현재 영상이나 반복 설정이 바뀌었어요.');
  try{
   const result=await nativeCall(action,{videoId,...extra});
   if(result===null)throw Error('유튜브 연결을 확인해 주세요.');
   return result;
  }catch(error){
   if(!userAction||attempt>=4||!/연결 중|연결 확인 중/.test(error.message))throw error;
   await wait(600);
  }
 }
}
function rememberTitle(snapshot){
 // Only trust the title when not looping: during playback YouTube may be showing an ad.
 if(!current||snapshot.active||!C.acceptTitle(current,snapshot.title))return;
 $('#playerTitle').textContent=current.title;$('#editorVideoLabel').textContent=current.title;
 persist(current.id);renderHome();
}
function applyRemote(snapshot){rememberTitle(snapshot);remoteSnapshot=snapshot;playbackMessage='';playerReady=true;playing=snapshot.playing;engine.active=snapshot.active;loadedDuration=snapshot.durationMs/1000;$('#livePosition').textContent=C.fmt(Math.round(snapshot.positionMs/100));$('#playerStatus').textContent=snapshot.error||(snapshot.active&&!snapshot.confirmed?'유튜브 이동 응답 확인 중':snapshot.active&&!snapshot.playing?'유튜브 일시정지 · 반복 대기':snapshot.active?`유튜브 반복 중 · ${snapshot.completed}회 완료`:snapshot.completed>0?`${snapshot.completed}회 완료`:'준비됨');renderSettings();}
async function startLoop(){
 if(starting)return;
 if(sourceChanged)return toast('현재 유튜브 영상에서 공유 → Loopnote로 열어 주세요.');
 // Small window, typed times: save the range right away and play it like any chip.
 if(floatingPanel&&quickManual&&!engine.active&&!document.body.classList.contains('expanded')){
  const error=C.validate(draft,loadedDuration);if(error)return toast(error);
  return recordRange(false);
 }
 const generation=editorGeneration;
 const wasActive=engine.active;
 const error=wasActive?'':C.validate(draft,loadedDuration);
 if(error)return toast(error);
 starting=true;
 const request=wasActive?stopPlayback():null;
 const epoch=++remoteEpoch;
 const stillCurrent=()=>editorOpen&&generation===editorGeneration&&epoch===remoteEpoch;
 renderSettings();
 try {
  if(wasActive){
   const stopped=await request;
   if(!stillCurrent())return;
   if(stopped!==true)throw Error(stopped===false?'반복을 시작한 창에서 꺼 주세요.':nativeError);
   playbackMessage='반복을 껐어요.';
   $('#playerStatus').textContent=playbackMessage;
   return;
  }
  const snapshot=await remoteRequest('mediaStart',{startMs:draft.start*100,endMs:draft.end*100,count:draft.count??0});
  if(!stillCurrent())return;
  activeSequence=null;
  marking=null;quickManual=false;quickNew=false;
  applyRemote(snapshot);
  const recordLast=!!selectedId&&current.lastId!==selectedId;
  if(recordLast)current.lastId=selectedId;
  captureDraft(recordLast);
 }catch(error){
  if(!stillCurrent())return;
  engine.stop();
  remoteSnapshot=null;
  playbackMessage=error.message;
  updateSourceError(error.message);
  $('#playerStatus').textContent=error.message;
  toast(error.message);
 }finally{
  starting=false;
  if(editorOpen)renderSettings();
 }
}
async function previewVideo(){try{applyRemote(await remoteRequest('mediaSnapshot'));}catch(error){$('#playerStatus').textContent=error.message;toast(error.message);}}
async function captureBoth(){
 const owner=current,generation=editorGeneration;$('#captureBothButton').disabled=true;
 try{const snapshot=await remoteRequest('mediaSnapshot');if(current!==owner||generation!==editorGeneration)return;applyRemote(snapshot);draft=C.atCurrentTime(draft,snapshot.positionMs/1000);changed();syncForm();}catch(error){$('#playerStatus').textContent=error.message;toast(error.message);}finally{$('#captureBothButton').disabled=false;}
}
function updateSourceError(message) {
 if (!floatingPanel || !/현재 영상이 달라요|영상이 바뀌어|세션이 바뀌어|현재 영상에서 공유/.test(message)) return;
 sourceChanged = true;
 activeSequence = null;
 if (editingBookmark && !editingBookmark.inLibrary && !explicitSaving) {
  $('#actionDialog').close();
  closeBookmarkEdit();
 }
 setExpanded(false);
 $('#savedLoopList').replaceChildren();
 $('#overlaySequenceControls').replaceChildren();
}

// ---- Collapsed overlay: the buttons depend on what the user can do next. ----
// Every range made here is saved at once (named by its times), so there is no
// "unsaved" state to decide about; rename or delete it later by holding its chip.
let marking=null,quickManual=false,quickNew=false;
function resetQuick(){marking=null;quickManual=false;quickNew=false;}
function quickState(){
 if(sourceChanged)return 'source';
 if(engine.active)return 'looping';
 if(marking)return 'marking';
 if(quickManual)return 'manual';
 if(current.loops.length&&!quickNew)return 'library';
 return 'new';
}
const quickButton=(action,label,primary=false)=>`<button class="button ${primary?'primary':'secondary'}" data-action="${action}">${esc(label)}</button>`;
function nowTicks(){return remoteSnapshot?Math.round(remoteSnapshot.positionMs/100):null;}
function runningHere(){return activeSequence?.videoId===current?.id?activeSequence:null;}
function playingLoop(){const run=runningHere();if(!run)return null;return run.loops[Math.min(remoteSnapshot?.rangeIndex??0,run.loops.length-1)]||null;}
// The chips in timeline order: ①② = play order, a filled chip = the one playing now.
function chipRow(){
 const ids=[...bookmarkChoice(current).ids],numbers=C.selectionNumbers(current,ids),now=engine.active&&remoteSnapshot?.confirmed?playingLoop()?.id:null;
 return `<div class="quick-chips">${[...current.loops].sort((a,b)=>a.start-b.start||a.end-b.end).map(l=>{const k=numbers.get(l.id);
  return `<button class="quick-chip${k?' on':''}${l.id===now?' playing':''}" data-quick-choice="${esc(l.id)}" aria-pressed="${!!k}" aria-label="${esc(l.name)}${k?` ${k}번째`:''}${l.id===now?' 재생 중':''}">${k?`<b aria-hidden="true">${k}</b>`:''}<span>${esc(l.name)}</span></button>`;}).join('')}</div>`;
}
const NUDGE_STEP=5;// 0.5 s
function renderQuick(){
 if(!floatingPanel||!editorOpen||!current||!draft)return;
 const state=quickState(),n=current.loops.length;
 document.body.classList.toggle('quick-manual',state==='manual');
 if(state==='manual')return;
 const problem=playbackMessage&&!/^반복을 껐어요|^설정을 바꿨어요/.test(playbackMessage)?playbackMessage:(!engine.active&&remoteSnapshot?.error)||'';
 let text='',links=[],buttons='',active=false,error=false,chips=false,ready=true,nudge='';
 if(state==='source'){text='현재 유튜브 영상에서 공유 → Loopnote로 다시 열어 주세요.';error=true;}
 else if(state==='looping'){
  active=true;
  const run=runningHere(),done=remoteSnapshot?.completed||0;
  const progress=count=>count===null?(done?` · ${done}회 완료`:''):` · ${Math.min(done+1,count)}/${count}회`;
  if(run){
   const loop=playingLoop();
   text=!remoteSnapshot?.confirmed?'구간으로 이동 중…':`${C.fmt(loop.start)}–${C.fmt(loop.end)}${progress(run.count)}`;
   links=[['restartRange','구간 처음으로']];chips=true;
   buttons=chipRow()+'<button class="button primary quick-repeat" data-action="startLoop">반복 끄기</button>';
   nudge=[['start',-1,'시작 −0.5'],['start',1,'시작 +0.5'],['end',-1,'끝 −0.5'],['end',1,'끝 +0.5']]
    .map(([f,d,label])=>`<button type="button" data-range-nudge="${f}:${d*NUDGE_STEP}">${label}</button>`).join('');
  }else{
   text=!remoteSnapshot?.confirmed?'구간으로 이동 중…':`${draft.name?draft.name+' · ':''}${C.fmt(draft.start)}–${C.fmt(draft.end)} 반복 중${progress(draft.count)}`;
   buttons=quickButton('startLoop','반복 끄기',true);
  }
 }else if(state==='marking'){
  const now=nowTicks();
  text=`${C.fmt(marking.start)}부터 · 지금 ${now===null?'—':C.fmt(now)}`;active=true;
  buttons=quickButton('markEnd','끝 찍고 반복',true)+quickButton('cancelMark','취소');
 }else if(state==='library'){
  // A·B·C are tapped right here, in play order; "반복" starts them.
  const choice=bookmarkChoice(current),picked=C.bookmarkSelection(current,[...choice.ids]);
  ready=picked.length>0;chips=true;
  text=problem||(ready?`${picked.length}개 선택 · ${countText(choice.count)} 반복`:'반복할 구간을 누르세요');error=!!problem;
  links=[['quickNew','+ 새 구간']];
  buttons=chipRow()+'<button class="button primary quick-repeat" data-action="quickRepeat">반복</button>';
 }else{
  text=problem||(n?'새 구간 만들기':'이 영상에 저장한 구간이 없어요');error=!!problem;
  if(n)links=[['quickNewBack','← 구간 목록']];
  buttons=quickButton('markStart','시작점 찍기',true)+quickButton('quickManual','시간 입력');
 }
 const status=$('#quickStatus');status.textContent=text;status.classList.toggle('active',active&&!error);status.classList.toggle('error',error);
 const linkHtml=links.map(([action,label])=>`<button class="quick-link" type="button" data-action="${action}">${esc(label)}</button>`).join('');
 const linkBox=$('#quickLinks');if(linkBox.dataset.key!==linkHtml){linkBox.innerHTML=linkHtml;linkBox.dataset.key=linkHtml;}
 // Rebuild the buttons only when they change: replacing them mid-tap would swallow the click.
 const box=$('#quickButtons');box.classList.toggle('chips-mode',chips);
 if(box.dataset.key!==buttons){const scroll=box.querySelector('.quick-chips')?.scrollLeft||0;box.innerHTML=buttons;box.dataset.key=buttons;const row=box.querySelector('.quick-chips');if(row)row.scrollLeft=scroll;}
 const nudgeBox=$('#quickNudge');nudgeBox.classList.toggle('hidden',!nudge);$('#quickBar').classList.toggle('with-nudge',!!nudge);
 if(nudgeBox.dataset.key!==nudge){nudgeBox.innerHTML=nudge;nudgeBox.dataset.key=nudge;}
 for(const b of [...box.querySelectorAll('button'),...nudgeBox.querySelectorAll('button')])b.disabled=explicitSaving||starting||(b.dataset.action==='quickRepeat'&&!ready);
 for(const b of linkBox.querySelectorAll('button'))b.disabled=starting||explicitSaving;
}
// Saves start–end as a range of this video (or finds the identical one) and returns it.
async function saveRange(video,start,end){
 const same=video.loops.find(l=>l.start===start&&l.end===end);if(same)return same;
 const loop={id:uid(),name:C.rangeName(start,end),start,end,count:null,updated:Date.now()};
 const lastId=video.lastId,updated=video.updated;
 video.loops.push(loop);video.lastId=loop.id;video.updated=loop.updated;
 if(!await persist(video.id)){
  video.loops=video.loops.filter(item=>item!==loop);
  video.lastId=lastId;video.updated=updated;
  return null;
 }
 return loop;
}
function sameEditor(video,generation,epoch){
 return editorOpen&&!sourceChanged&&current===video&&generation===editorGeneration&&epoch===remoteEpoch;
}
async function markStart(){
 if(starting||sourceChanged)return;
 const video=current,generation=editorGeneration,epoch=++remoteEpoch;
 starting=true;renderSettings();
 try{
  const snapshot=await remoteRequest('mediaSnapshot');
  if(!sameEditor(video,generation,epoch))return;
  applyRemote(snapshot);
  marking={start:Math.round(snapshot.positionMs/100)};
 }catch(error){
  if(sameEditor(video,generation,epoch)){playbackMessage=error.message;toast(error.message);}
 }finally{
  starting=false;
  if(editorOpen)renderSettings();
 }
}
async function markEnd(){
 if(marking&&!starting&&!sourceChanged)return recordRange(true);
}
async function recordRange(useCurrentEnd){
 const video=current,generation=editorGeneration,epoch=++remoteEpoch;
 const start=useCurrentEnd?marking.start:draft.start;
 let end=draft.end,saved=null;
 starting=true;renderSettings();
 try{
  if(useCurrentEnd){
   const snapshot=await remoteRequest('mediaSnapshot');
   if(!sameEditor(video,generation,epoch))return;
   applyRemote(snapshot);
   end=Math.round(snapshot.positionMs/100);
   if(end<start+5)return toast(end<start?'끝은 시작보다 뒤에서 눌러 주세요.':'구간이 너무 짧아요. 조금 더 듣고 눌러 주세요.');
  }
  const error=C.validate({start,end,count:null},loadedDuration);
  if(error)return toast(error);
  saved=await saveRange(video,start,end);
 }catch(error){
  if(sameEditor(video,generation,epoch)){playbackMessage=error.message;toast(error.message);}
 }finally{
  starting=false;
  if(editorOpen)renderSettings();
 }
 if(!saved||!sameEditor(video,generation,epoch))return;
 marking=null;quickNew=false;
 bookmarkChoice(video).ids=new Set([saved.id]);
 renderPresets();renderHome();
 return repeatBookmarks(video.id,false);
}
async function restartRange(edited=null){
 const run=runningHere();if(!engine.active||!run||starting)return;
 const editedIndex=edited?run.loops.findIndex(loop=>loop.id===edited.id):-1;
 if(edited&&editedIndex<0)return;
 const loops=edited?run.loops.map((loop,index)=>index===editedIndex?edited:loop):run.loops;
 const generation=editorGeneration,epoch=++remoteEpoch;starting=true;renderSettings();
 try{
  const snapshot=await remoteRequest('mediaRestartSequence',{ranges:loops.map(l=>({startMs:l.start*100,endMs:l.end*100})),editedIndex});
  if(generation!==editorGeneration||epoch!==remoteEpoch)return;
  activeSequence={...run,loops};applyRemote(snapshot);
 }catch(error){
  if(generation===editorGeneration&&epoch===remoteEpoch){activeSequence=null;engine.stop();remoteSnapshot=null;playbackMessage=error.message;updateSourceError(error.message);toast(error.message);}
 }finally{starting=false;if(editorOpen)renderSettings();}
}
// Commit the edit before sending the changed range to the player.
async function nudgeRange(spec){
 if(starting||sourceChanged||!engine.active)return;
 const video=current,generation=editorGeneration,epoch=++remoteEpoch;
 const live=playingLoop(),index=live?video.loops.findIndex(loop=>loop.id===live.id):-1;
 if(index<0)return;
 const loop=video.loops[index];
 const [field,delta]=spec.split(':'),next={start:loop.start,end:loop.end};next[field]+=Number(delta);
 const max=loadedDuration?Math.round(loadedDuration*10):Infinity;
 if(next.start<0||next.end>max)return toast(next.start<0?'영상 처음이에요.':'영상 끝이에요.');
 if(next.end-next.start<5)return toast('구간이 너무 짧아져요.');
 const edited={...loop,...next,updated:Date.now()};
 if(loop.name===C.rangeName(loop.start,loop.end))edited.name=C.rangeName(edited.start,edited.end);
 starting=true;renderSettings();
 video.loops[index]=edited;
 const saved=await persist(video.id);
 if(!saved)video.loops[index]=loop;
 starting=false;
 if(!sameEditor(video,generation,epoch))return;
 renderPresets();renderSettings();
 if(saved)await restartRange(edited);
}
// Holding a chip opens 이름 바꾸기 · 시간 수정 · 삭제 for that range.
function chipMenu(id){
 const loop=current?.loops.find(l=>l.id===id);if(!loop||explicitSaving||starting)return;
 showActions(`${loop.name}  (${C.fmt(loop.start)}–${C.fmt(loop.end)})`,[
  {label:'이름 바꾸기',run:()=>askText('구간 이름',loop.name,text=>renameLoop(id,text))},
  {label:'구간 편집',run:()=>openBookmarkEdit(current.id,id,false)},
 ]);
}
async function renameLoop(id,text){
 const loop=current?.loops.find(l=>l.id===id);if(!loop)return;
 const old=loop.name;loop.name=text.slice(0,40);loop.updated=Date.now();
 if(!await persist(current.id))loop.name=old;
 for(const l of runningHere()?.loops||[])if(l.id===id)l.name=loop.name;
 refreshBookmarks(current.id);renderSettings();
}
let pressTimer=null,pressFired=false;
document.addEventListener('pointerdown',e=>{const chip=e.target.closest('[data-quick-choice]');if(!chip)return;pressFired=false;clearTimeout(pressTimer);pressTimer=setTimeout(()=>{pressFired=true;chipMenu(chip.dataset.quickChoice);},550);});
for(const event of ['pointerup','pointercancel','pointerleave'])document.addEventListener(event,()=>clearTimeout(pressTimer),true);
document.addEventListener('contextmenu',e=>{if(e.target.closest('[data-quick-choice]'))e.preventDefault();});
function overlayNewLoop(){
 if(sourceChanged||explicitSaving)return;
 captureDraft();const now=nowTicks();selectedId=null;draft=newDraft(now===null?600:now);
 syncForm();setBookmarkView(false);$('.editor-layout').scrollTop=0;
}
// Without notification access Loopnote cannot see YouTube's session: offer the switch once per screen.
let accessAsked=false;
function askAccess(message){
 if(accessAsked||!nativeAvailable||$('#actionDialog').open||!/알림 접근/.test(String(message||'')))return;
 accessAsked=true;
 showActions('알림 접근을 켜 주세요',[{label:'알림 접근 설정 열기',run:()=>native('openNotificationAccess')},{label:'스위치가 회색이면: 앱 정보 → ⋮ → 제한된 설정 허용',run:()=>native('openAppDetails')},{label:'나중에',run:()=>{}}]);
}
// Only ask YouTube for its position while Loopnote is on screen. Polling while
// hidden kept touching YouTube's session in the background for no reason.
let panelVisible=true;
window.setPanelVisible=visible=>{panelVisible=!!visible;if(visible)accessAsked=false;};
setInterval(async()=>{
 if(!panelVisible||document.hidden||!editorOpen||!nativeAvailable||remoteBusy||starting||sourceChanged)return;
 remoteBusy=true;
 const id=current.id,epoch=remoteEpoch;
 const stillCurrent=()=>editorOpen&&current.id===id&&epoch===remoteEpoch&&!starting;
 try {
  const snapshot=await remoteRequest('mediaSnapshot',{},false);
  if(stillCurrent()){
   updateSourceError(snapshot.error);
   applyRemote(snapshot);
  }
 }catch(error){
  if(stillCurrent()){
   engine.stop();
   remoteSnapshot=null;
   playbackMessage=error.message;
   updateSourceError(error.message);
   askAccess(error.message);
   $('#playerStatus').textContent=error.message;
   renderSettings();
  }
 }finally{remoteBusy=false;}
},500);
function updateMini(){if(!draft)return;$('#miniTitle').textContent=draft.name||current.title;$('#miniInfo').textContent=`${C.fmt(draft.start)}–${C.fmt(draft.end)} · ${countText(draft.count)}`;}
async function minimize(){return minimizeFloatingPanel();}
function restore(){mini=false;document.body.classList.remove('mini-mode');$('#miniPlayer').classList.add('hidden');}
async function minimizeFloatingPanel(){await captureDraft();if(floatingPanel)await native('collapsePanel');else await native('showBubble');}
async function closeFloatingPanel(){stopPlayback();await captureDraft();await native('closeOverlay');}
async function retireFloatingPanel(){stopPlayback();await captureDraft();await native('retirePanel');}
window.minimizeFloatingPanel=minimizeFloatingPanel;window.closeFloatingPanel=closeFloatingPanel;window.retireFloatingPanel=retireFloatingPanel;
window.onNativePip=active=>{mini=active;document.body.classList.toggle('native-pip',active);if(active){document.body.classList.add('mini-mode');$('#miniPlayer').classList.add('hidden');document.body.classList.remove('no-scroll');}else{document.body.classList.remove('mini-mode');if(editorOpen)document.body.classList.add('no-scroll');}};
window.onNativeStop=()=>{engine.stop();$('#playerStatus').textContent='유튜브에서 영상을 재생한 뒤 다시 시도해 주세요.';if(draft)renderSettings();};
window.onNativePause=()=>{};
window.onNativeResume=async()=>{if(!nativeAvailable||!storageReady||editorOpen||explicitSaving||backupBusy)return;const generation=editorGeneration;await saveQueue;const stored=await native('load');if(editorOpen||generation!==editorGeneration)return;if(stored!==null){try{acceptLibrary(stored);renderHome();if(detailId)showDetail(detailId);}catch{toast('저장된 구간을 불러오지 못했어요.');}}};
function backFromDialog(){
 if($('#actionDialog').open){$('#actionDialog').close();return true;}
 if(bookmarkEditDialog.open){closeBookmarkEdit();return true;}
 if($('#addDialog').open){$('#addDialog').close();return true;}
 return false;
}
window.onNativeBack=()=>{if(backFromDialog())return true;if(editorOpen){closeEditor();return true;}if(detailId){home();return true;}return false;};
window.onFloatingBack=()=>{
 if(backFromDialog())return;
 const body=document.body.classList;
 if(body.contains('expanded')){if(body.contains('bookmark-view'))setExpanded(false);else openBookmarks();return;}
 if(marking||quickManual||quickNew){marking=null;quickManual=false;quickNew=false;renderSettings();return;}
 minimizeFloatingPanel();
};
// The overlay header's "크게 보기 / 작게 보기" button.
window.onHeaderExpand=()=>{
 if(!editorOpen)return;
 if(document.body.classList.contains('expanded')){backFromDialog();setExpanded(false);return;}
 if(!sourceChanged)openBookmarks();
 else{setExpanded(true);setBookmarkView(false);}
};
function setExpanded(expanded){if(!expanded)grewForDialog=false;if(!expanded)setBookmarkView(false);document.body.classList.toggle('expanded',expanded);if(draft){writeDigits('start',draft.start);writeDigits('end',draft.end);}$('#expandButton').setAttribute('aria-expanded',expanded);$('#expandButton').textContent=expanded?'⌄':'⌃';if(floatingPanel)native('panelExpanded',{expanded});}
window.setPanelExpanded=expanded=>{if(!expanded)setBookmarkView(false);document.body.classList.toggle('expanded',expanded);if(draft){writeDigits('start',draft.start);writeDigits('end',draft.end);}};
async function receiveLink(value,openSettings=true){
 const generation=++linkGeneration;const parsed=C.parseLink(value);if(!parsed){$('#urlError').textContent='YouTube 링크를 확인해 주세요.';toast('YouTube 링크를 확인해 주세요.');return false;}
 await saveQueue;if(generation!==linkGeneration)return false;if(editorOpen)await captureDraft();await saveQueue;if(generation!==linkGeneration)return false;
 const stored=nativeAvailable?await native('load'):(localStorage.getItem('loopnote.v1')||'[]');if(generation!==linkGeneration)return false;if(stored===null){toast(nativeError||'저장된 구간을 불러오지 못했어요.');return false;}
 try{acceptLibrary(stored);}catch{toast('저장된 구간을 불러오지 못했어요. 창을 닫고 다시 열어 주세요.');return false;}
 editorOpen=false;current=null;
 $('#addDialog').close();$('#actionDialog').close();closeBookmarkEdit();bookmarkChoices.delete(parsed.id);let v=getVideo(parsed.id);if(!v){v={id:parsed.id,title:'',loops:[],lastId:null,draft:null,updated:Date.now()};videos.push(v);persist(v.id);}
 if(openSettings){setExpanded(false);detailId=parsed.id;openEditor(parsed.id,null,false,false,parsed.ticks||600);}else home();$('#shareLoading').classList.add('hidden');return true;
}
window.receiveYouTubeLink=receiveLink;
window.receiveFloatingYouTubeLink=async value=>{
 remoteEpoch++;
 sourceChanged=true;
 const loading=receiveLink(value,true);
 const generation=linkGeneration;
 const opened=await loading;
 if(opened&&generation===linkGeneration){
  sourceChanged=false;
  renderSettings();
 }
 return opened;
};
// A dialog needs the big window; when it grew only for the dialog, shrink back once it is done.
let grewForDialog=false;
function fitDialog(){if(floatingPanel&&!document.body.classList.contains('expanded')){setExpanded(true);grewForDialog=true;}}
for(const dialog of $$('dialog'))dialog.addEventListener('close',()=>setTimeout(()=>{if(grewForDialog&&!$('dialog[open]')){grewForDialog=false;if(document.body.classList.contains('expanded')&&!document.body.classList.contains('bookmark-view'))setExpanded(false);}},0));
function showActions(title,actions){fitDialog();const d=$('#actionDialog');d.innerHTML=`<div class="dialog-head"><h2>${esc(title)}</h2><button class="icon-button" data-action="closeActions" aria-label="닫기">${icon('close')}</button></div>`;for(const action of actions){const b=document.createElement('button');b.className='dialog-action'+(action.danger?' danger':'');b.textContent=action.label;b.onclick=()=>{d.close();action.run();};d.appendChild(b);}d.showModal();}
function askText(title,value,onSave){fitDialog();const d=$('#actionDialog');d.innerHTML=`<form id="renameForm"><div class="dialog-head"><h2>${esc(title)}</h2><button type="button" class="icon-button" data-action="closeActions" aria-label="닫기">${icon('close')}</button></div><input id="renameInput" maxlength="160" style="width:100%;padding:13px;margin:18px 0" value="${esc(value)}" required><button class="button primary full" type="submit">저장</button></form>`;$('#renameForm').onsubmit=e=>{e.preventDefault();const text=$('#renameInput').value.trim();if(!text)return;d.close();onSave(text);};d.showModal();$('#renameInput').focus();}
async function selectBookmark(videoId,id){if(!await receiveLink('https://youtu.be/'+videoId,true))return;const video=getVideo(videoId);if(!video?.loops.some(l=>l.id===id))return toast('이 영상의 구간을 다시 확인해 주세요.');openEditor(videoId,id);setExpanded(true);}
function refreshBookmarks(videoId){renderHome();if(editorOpen&&current?.id===videoId)renderPresets();if(detailId===videoId)showDetail(videoId);}

let editingBookmark = null;
const bookmarkEditDialog = $('#bookmarkEditDialog');
const bookmarkEditForm = $('#bookmarkEditForm');

function openBookmarkEdit(videoId, id, inLibrary) {
 if (explicitSaving || starting) return;
 if (inLibrary ? detailId !== videoId : !editorOpen || current?.id !== videoId || sourceChanged) return;
 const loop = getVideo(videoId)?.loops.find(item => item.id === id);
 if (!loop) return;
 editingBookmark = { videoId, id, inLibrary };
 $('#editBookmarkName').value = loop.name;
 renderDigits($('#editStartDigits'), loop.start, true);
 renderDigits($('#editEndDigits'), loop.end, true);
 $('#editBookmarkCount').value = loop.count ?? 5;
 $('#editBookmarkInfinite').checked = loop.count === null;
 $('#editBookmarkCount').disabled = loop.count === null;
 $('#editBookmarkError').textContent = '';
 bookmarkEditDialog.showModal();
}

function closeBookmarkEdit() {
 if (explicitSaving) return;
 bookmarkEditDialog.close();
 editingBookmark = null;
}

function adjustBookmarkTime(command) {
 const [field, delta] = command.split(':');
 const group = field === 'start' ? $('#editStartDigits') : $('#editEndDigits');
 const value = readDigitValue(group);
 if (value === null) return;
 renderDigits(group, Math.max(0, value + Number(delta)), true);
 $('#editBookmarkError').textContent = '';
}

function setBookmarkEditBusy(busy) {
 explicitSaving = busy;
 bookmarkEditForm.inert = busy;
}

async function saveBookmarkEdit(event) {
 event.preventDefault();
 const editing = editingBookmark;
 if (!editing || explicitSaving) return;
 const video = getVideo(editing.videoId);
 const index = video?.loops.findIndex(loop => loop.id === editing.id) ?? -1;
 if (index === -1 || (!editing.inLibrary && sourceChanged)) {
  $('#editBookmarkError').textContent = '이 영상의 구간을 다시 열어 주세요.';
  return;
 }
 const original = video.loops[index];
 const updated = {
  ...original,
  name: $('#editBookmarkName').value.trim() || original.name,
  start: readDigitValue($('#editStartDigits')),
  end: readDigitValue($('#editEndDigits')),
  // The per-range count field is gone: how often to repeat is chosen next to 반복.
 };
 const error = C.validate(updated, current === video && !sourceChanged ? loadedDuration : 0);
 if (error) {
  $('#editBookmarkError').textContent = error;
  return;
 }
 if (equalLoop(original, updated)) return closeBookmarkEdit();

 const previous = { updated: video.updated, draft: video.draft };
 updated.updated = Date.now();
 video.loops[index] = updated;
 video.updated = updated.updated;
 if (video.draftId === updated.id) video.draft = { ...updated };
 setBookmarkEditBusy(true);
 const saved = await persist(video.id);
 setBookmarkEditBusy(false);
 if (!saved) {
  video.loops[index] = original;
  Object.assign(video, previous);
  $('#editBookmarkError').textContent = nativeError || '변경을 저장하지 못했어요. 다시 시도해 주세요.';
  return;
 }

 if (editorOpen && current === video) {
  const runningBookmark = activeSequence?.videoId === video.id
   && activeSequence.loops.some(loop => loop.id === updated.id);
  if (runningBookmark || (selectedId === updated.id && !activeSequence && engine.active)) stopPlayback();
  if (selectedId === updated.id) {
   draft = { ...updated };
   syncForm();
  } else renderSettings();
 }
 closeBookmarkEdit();
 refreshBookmarks(video.id);
 toast('구간을 수정했어요.');
}

function confirmBookmarkDelete() {
 const editing = editingBookmark;
 const loop = editing && getVideo(editing.videoId)?.loops.find(item => item.id === editing.id);
 if (!loop || explicitSaving) return;
 showActions(`‘${loop.name}’ 구간을 삭제할까요?`, [
  { label: '취소', run: () => {} },
  { label: '삭제', danger: true, run: () => {
   closeBookmarkEdit();
   deleteBookmark(editing.videoId, editing.id);
  } },
 ]);
}

bookmarkEditForm.addEventListener('submit',saveBookmarkEdit);
bookmarkEditForm.addEventListener('input',event=>{
 if(event.target.classList.contains('digit-input'))return;
 $('#editBookmarkError').textContent='';
 if(event.target.id==='editBookmarkInfinite') {
  $('#editBookmarkCount').disabled=event.target.checked;
 }
});
bookmarkEditDialog.addEventListener('cancel',event=>{
 event.preventDefault();
 closeBookmarkEdit();
});

async function deleteBookmark(videoId,id){
 if(explicitSaving)return;const video=getVideo(videoId),index=video?.loops.findIndex(l=>l.id===id);if(index===undefined||index<0)return;
 const previous=JSON.stringify(video),removed={...video.loops[index]};
 const selected=bookmarkChoice(video).ids.has(id),savedSelection=video.repeatIds?.includes(id);
 explicitSaving=true;$('.settings-side').inert=true;video.loops.splice(index,1);video.repeatIds=(video.repeatIds||[]).filter(key=>key!==id);if(video.lastId===id)video.lastId=null;if(video.draftId===id)video.draftId=null;
 if(activeSequence?.videoId===videoId&&activeSequence.loops.some(loop=>loop.id===id))stopPlayback();
 if(current?.id===videoId&&selectedId===id){selectedId=null;stopPlayback();}
 video.updated=Date.now();const ok=await persist(videoId);explicitSaving=false;$('.settings-side').inert=false;if(!ok){Object.assign(video,JSON.parse(previous));if(current?.id===videoId)selectedId=video.draftId;return refreshBookmarks(videoId);}
 bookmarkChoice(video).ids.delete(id);undoEntry={videoId,loop:removed,index,selected,savedSelection};refreshBookmarks(videoId);if(editorOpen)renderSettings();toast('구간을 삭제했어요.',true);
}
async function undoDelete(){
 const entry=undoEntry;if(!entry||explicitSaving)return;const video=getVideo(entry.videoId);if(!video||video.loops.some(l=>l.id===entry.loop.id))return;
 const previousRepeatIds=video.repeatIds;
 explicitSaving=true;$('.settings-side').inert=true;video.loops.splice(Math.min(entry.index,video.loops.length),0,{...entry.loop});
 if(entry.savedSelection)video.repeatIds=[...new Set([...(video.repeatIds||[]),entry.loop.id])];
 video.updated=Date.now();const ok=await persist(video.id);explicitSaving=false;$('.settings-side').inert=false;
 if(!ok){video.loops=video.loops.filter(l=>l.id!==entry.loop.id);video.repeatIds=previousRepeatIds;}
 else{if(entry.selected)bookmarkChoice(video).ids.add(entry.loop.id);undoEntry=null;}
 refreshBookmarks(video.id);if(ok)toast('삭제를 취소했어요.');
}
function loopMenu(videoId,id){const video=getVideo(videoId),loop=video?.loops.find(l=>l.id===id);if(!loop)return;showActions(loop.name,[{label:'수정',run:()=>selectBookmark(videoId,id)},{label:'삭제',danger:true,run:()=>deleteBookmark(videoId,id)}]);}
const actions={openBookmarks,editTimes,undoDelete,home,openSetup:()=>native('openSetup'),showBubble:()=>native('showBubble'),add:()=>{$('#urlError').textContent='';$('#addDialog').showModal();$('#urlInput').focus();},closeAdd:()=>$('#addDialog').close(),closeActions:()=>$('#actionDialog').close(),closeEditor,newLoop:()=>{captureDraft();stopPlayback();selectedId=null;draft=newDraft();syncForm();},detailNew:async()=>{const id=detailId;if(await receiveLink('https://youtu.be/'+id,true)){openEditor(id,null,false,true);setExpanded(true);}},startLoop,previewVideo,captureBoth,saveLoop:()=>saveLoop(),saveAs:()=>saveLoop(true),toggleExpanded:()=>setExpanded(!document.body.classList.contains('expanded')),infinite:()=>{draft.count=draft.count===null?finiteCount:null;changed();},finite:()=>{draft.count=finiteCount;changed();},countMinus:()=>{finiteCount=Math.max(1,finiteCount-1);draft.count=finiteCount;$('#countInput').value=finiteCount;changed();},countPlus:()=>{finiteCount=Math.min(999,finiteCount+1);draft.count=finiteCount;$('#countInput').value=finiteCount;changed();},captureStart:()=>capturePoint('start'),captureEnd:()=>capturePoint('end'),minimize,restore,closeMini:closeEditor,openYoutube:()=>{const url='https://www.youtube.com/watch?v='+current.id+'&t='+Math.floor(draft.start/10);if(nativeAvailable)native('openYoutube',{url});else window.open(url,'_blank','noopener');},renameVideo:()=>{const v=getVideo(detailId);askText('영상 이름',v.title,text=>{v.title=text;persist(v.id);showDetail(v.id);});},videoMenu:()=>{const v=getVideo(detailId);showActions('영상 관리',[{label:'영상 이름 변경',run:actions.renameVideo},{label:'영상과 저장 구간 모두 삭제',danger:true,run:()=>showActions('영상과 모든 구간을 삭제할까요?',[{label:'취소',run:()=>{}},{label:'모두 삭제',danger:true,run:()=>{if(current?.id===v.id&&editorOpen)closeEditor();videos=videos.filter(x=>x.id!==v.id);persist(v.id);home();toast('영상과 저장 구간을 삭제했어요.');}}])}]);}};
async function capturePoint(field){const owner=current,generation=editorGeneration;try{const snapshot=await remoteRequest('mediaSnapshot');if(current!==owner||generation!==editorGeneration)return;applyRemote(snapshot);draft[field]=Math.round(snapshot.positionMs/100);writeDigits(field,draft[field]);changed();}catch(error){toast(error.message);}}

document.addEventListener('click',e=>{
 const b=e.target.closest('button');
 if(!b||explicitSaving)return;
 if(b.dataset.editBookmark)return openBookmarkEdit(b.dataset.owner,b.dataset.editBookmark,!!b.closest('#detailView'));
 if(b.dataset.editNudge)return adjustBookmarkTime(b.dataset.editNudge);
 if(b.dataset.action==='closeBookmarkEdit')return closeBookmarkEdit();
 if(b.dataset.action==='confirmBookmarkDelete')return confirmBookmarkDelete();
 if (b.dataset.bookmarkChoice || b.dataset.repeatBookmarks) {
 const inLibrary = !!b.closest('#detailView');
 const id = b.dataset.owner || b.dataset.repeatBookmarks;
 const video = getVideo(id);
 if (!video || (inLibrary ? detailId !== id : current !== video)) return;
 if (b.dataset.repeatBookmarks) return repeatBookmarks(id, inLibrary);
 const choice = bookmarkChoice(video);
 const key = b.dataset.bookmarkChoice;
 if (!video.loops.some(loop => loop.id === key)) return;
 if (choice.ids.has(key)) choice.ids.delete(key); else choice.ids.add(key);
 paintChoiceOrder(video, $(inLibrary ? '#detailBookmarks' : '#savedLoopList'));
 updateBookmarkControls(video, $(inLibrary ? '#detailSequenceControls' : '#overlaySequenceControls'), inLibrary);
 return;
}if(b.dataset.rangeNudge)return nudgeRange(b.dataset.rangeNudge);
 if(b.dataset.quickChoice){if(pressFired){pressFired=false;return;}if(!editorOpen||sourceChanged||starting)return;const c=bookmarkChoice(current),k=b.dataset.quickChoice;if(!current.loops.some(l=>l.id===k))return;if(c.ids.has(k))c.ids.delete(k);else c.ids.add(k);renderPresets();renderSettings();
  // While looping, a chip tap changes what plays right away.
  if(engine.active&&runningHere()){if(c.ids.size)repeatBookmarks(current.id,false);else startLoop();}
  return;}if(b.dataset.action){actions[b.dataset.action]?.();return;}if(b.dataset.preset)return selectBookmark(b.dataset.owner,b.dataset.preset);if(b.dataset.video)return showDetail(b.dataset.video);if(b.dataset.edit)return selectBookmark(b.dataset.owner,b.dataset.edit);if(b.dataset.play)return openEditor(detailId,b.dataset.play,true);if(b.dataset.menu)return loopMenu(b.dataset.owner,b.dataset.menu);if(b.dataset.nudge)nudge(b.dataset.nudge);});
document.addEventListener('change', event => {
 const select = event.target.closest('[data-sequence-count]');
 if (!select) return;
 const video = getVideo(select.dataset.owner);
 if (!video) return;
 const controls = select.closest('.sequence-controls');
 const custom = controls.querySelector('[data-custom-count]');
 controls.querySelector('.sequence-custom').classList.toggle('hidden', select.value !== 'custom');
 bookmarkChoice(video).count = select.value === 'custom' ? Number(custom.value) : Number(select.value) || null;
 updateBookmarkControls(video, controls, !!controls.closest('#detailView'));
});
document.addEventListener('input', event => {
 const input = event.target.closest('[data-custom-count]');
 if (!input) return;
 const video = getVideo(input.dataset.owner);
 if (!video) return;
 bookmarkChoice(video).count = Number(input.value);
 const controls = input.closest('.sequence-controls');
 updateBookmarkControls(video, controls, !!controls.closest('#detailView'));
});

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
 let next=start,invalid=false;
 for(const digit of digits){
  if(next>=inputs.length)break;
  const target=inputs[next];
  if(Number(digit)>Number(target.dataset.max)){invalid=true;break;}
  target.value=digit;
  next++;
 }
 readDigits(group);
 if(invalid){
  const message='분과 초의 십의 자리는 0~5로 입력해 주세요.';
  if(group.hasAttribute('data-bookmark-time'))$('#editBookmarkError').textContent=message;
  else toast(message);
 }
 const target=inputs[Math.min(next,inputs.length-1)];target.focus();target.select();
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
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&editorOpen&&!$('dialog[open]'))closeEditor();if(e.key==='/'&&!editorOpen&&!$('dialog[open]')&&!['INPUT','TEXTAREA'].includes(document.activeElement.tagName)){e.preventDefault();$('#searchInput').focus();}});
document.addEventListener('error',event=>{if(event.target?.tagName==='IMG')event.target.style.visibility='hidden';},true);
window.addEventListener('beforeunload',()=>captureDraft());document.addEventListener('visibilitychange',()=>{if(document.hidden&&!nativeAvailable&&playerReady&&player)player.pauseVideo();});
for(const dialog of $$('dialog'))dialog.addEventListener('click',e=>{if(e.target===dialog&&!explicitSaving){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom){if(dialog===bookmarkEditDialog)closeBookmarkEdit();else dialog.close();}}});
async function initialize(){
 if(nativeAvailable)console.info('LOOPNOTE_DOM_READY:'+channelToken);
 try{
  const stored=nativeAvailable?await native('load'):(localStorage.getItem('loopnote.v1')||'[]');
  if(nativeAvailable&&stored===null)throw Error(nativeError||'앱 저장소를 연결하지 못했어요.');
  acceptLibrary(stored);storageReady=true;storageStatus('이 기기에 저장됨');
 }catch(error){storageReady=false;storageStatus('저장소 연결 실패',true);toast(error.message);$('#shareLoading').textContent='저장소를 연결하지 못했어요. 창을 닫고 다시 열어주세요.';}
 if(nativeAvailable)$('#openSetup').classList.remove('hidden');if(nativeAvailable&&!floatingPanel)$('#enableBubble').classList.remove('hidden');renderHome();window.loopnoteReady=true;if(nativeAvailable&&storageReady)await native('ready');
}
// ---- Settings, backup and error log ----
let backupBusy=false;
async function openSettings(){
 fitDialog();
 const info=await native('appInfo')||{};
 const d=$('#actionDialog');
 d.innerHTML=`<div class="dialog-head"><h2>설정</h2><button class="icon-button" data-action="closeActions" aria-label="닫기">${icon('close')}</button></div>
  <p class="settings-version">Loopnote ${esc(info.version||'')}</p>
  <button class="dialog-action" data-action="settingsPermissions">처음 설정</button>
  <button class="dialog-action" data-action="notificationAccess">유튜브 재생 감지 (알림 접근) <small>${info.access?'허용됨':'허용 필요'}</small></button>
  ${info.backup?`<button class="dialog-action" data-action="exportBackup">북마크 백업 <small>파일로 저장</small></button>
  <button class="dialog-action" data-action="importBackup">북마크 가져오기 <small>백업 파일에서 추가</small></button>`:''}
  <button class="dialog-action" data-action="copyErrorLog">오류 기록 복사 <small>${info.errors?`${info.errors}건`:'기록 없음'}</small></button>`;
 d.showModal();
}
async function exportBackup(){
 $('#actionDialog').close();
 if(backupBusy)return;
 await saveQueue;
 if(!videos.some(v=>v.loops.length))return toast('내보낼 구간이 없어요.');
 backupBusy=true;
 try{
  const date=new Date().toISOString().slice(0,10);
  await nativeCall('exportBackup',{json:JSON.stringify(C.backupFile(videos),null,1),name:`Loopnote-백업-${date}.json`});
 }catch(error){backupBusy=false;toast(error.message);}
}
window.onBackupExported=(ok,message)=>{backupBusy=false;if(ok)toast('구간을 파일로 저장했어요.');else if(message)toast(message);};
async function importBackup(){
 $('#actionDialog').close();
 if(backupBusy)return;
 if(editorOpen)closeEditor();
 backupBusy=true;
 try{await nativeCall('importBackup');}catch(error){backupBusy=false;toast(error.message);}
}
window.onBackupImported=async(ok,text)=>{
 if(!ok){backupBusy=false;if(text)toast(text);return;}
 try{
  let data;
  try{data=JSON.parse(text);}catch{throw Error('백업 파일 형식이 올바르지 않아요.');}
  await saveQueue;
  acceptLibrary(await nativeCall('load'));
  const result=C.mergeBackup(videos,data);
  if(!result.changed.length)return toast('새로 추가할 구간이 없어요. 이미 모두 들어 있어요.');
  let failed=0;
  for(const id of result.changed)if(!await persist(id))failed++;
  acceptLibrary(await nativeCall('load'));
  renderHome();if(detailId)showDetail(detailId);
  toast(failed?`영상 ${failed}개는 가져오지 못했어요. 다시 시도해 주세요.`:`영상 ${result.addedVideos}개, 구간 ${result.addedLoops}개를 추가했어요.`);
 }catch(error){
  toast(error.message);native('logError',{message:'백업 가져오기: '+error.message});
 }finally{backupBusy=false;}
};
async function copyErrorLog(){
 $('#actionDialog').close();
 try{await nativeCall('copyErrorLog');toast('오류 기록을 복사했어요. 제보할 때 붙여 넣어 주세요.');}catch(error){toast(error.message);}
}
Object.assign(actions,{markStart,markEnd,restartRange,overlayNewLoop,
 cancelMark:()=>{marking=null;renderSettings();},
 quickNew:()=>{quickNew=true;playbackMessage='';renderSettings();},
 quickNewBack:()=>{quickNew=false;renderSettings();},
 quickManual:()=>{quickManual=true;quickNew=false;playbackMessage='';renderSettings();},
 quickBack:()=>{quickManual=false;renderSettings();},
 quickRepeat:()=>{if(current)repeatBookmarks(current.id,false);},
});
Object.assign(actions,{openSettings,exportBackup,importBackup,copyErrorLog,
 settingsPermissions:()=>{$('#actionDialog').close();native('openSetup');},
 notificationAccess:()=>{$('#actionDialog').close();native('openNotificationAccess');}});

// Last-resort guard: an unexpected script error must not leave buttons stuck in a busy state.
function recoverFromUnexpectedError(){
 starting=false;remoteBusy=false;
 if(explicitSaving){explicitSaving=false;const side=$('.settings-side');if(side)side.inert=false;bookmarkEditForm.inert=false;}
 try{if(editorOpen&&draft)renderSettings();}catch{}
 toast('일시적인 오류가 발생했어요. 다시 시도해 주세요.');
}
window.addEventListener('error',event=>{if(!event.error)return;native('logError',{message:String(event.error.stack||event.message).slice(0,400)});recoverFromUnexpectedError();});
window.addEventListener('unhandledrejection',event=>{native('logError',{message:String(event.reason?.stack||event.reason).slice(0,400)});recoverFromUnexpectedError();});
initialize();





