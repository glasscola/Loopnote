const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname,'../app/src/main/assets/app.js'),'utf8');

function section(start,end) {
  const offset=source.indexOf(start);
  assert.ok(offset>=0,start);
  return source.slice(offset,source.indexOf(end,offset));
}

function harness() {
  const loop={id:'A',start:100,end:150,name:'A',count:null};
  const video={id:'song',loops:[loop]};
  const run={videoId:video.id,count:3,loops:[loop]};
  const commands=[];
  const state=vm.createContext({
    current:video, draft:{start:500,end:600,count:null}, marking:null,
    loadedDuration:100, editorOpen:true, sourceChanged:false, starting:false,
    editorGeneration:1, remoteEpoch:1, engine:{active:true}, activeSequence:run,
    renderPresets(){}, renderSettings(){}, renderHome(){}, toast(){},
    C:{rangeName:()=>'',validate:()=>''}, uid:()=> 'new',
    runningHere:()=>run, playingLoop:()=>loop, applyRemote(){},
    remoteRequest: async (action,data)=>{commands.push({action,data});return {};},
    bookmarkChoice:()=>({}), repeatBookmarks:(id)=>commands.push({action:'repeat',id}),
  });
  vm.runInContext(section('async function saveRange(', '// Holding a chip'),state);
  return {state,video,commands};
}

test('반복 다시 듣기는 새 반복을 시작하는 대신 진행 중인 목록을 이어 쓴다', async()=>{
  const {state,commands}=harness();
  await state.restartRange();
  assert.equal(commands[0].action,'mediaRestartSequence');
  assert.equal(commands[0].data.editedIndex,-1);
  assert.equal(Object.hasOwn(commands[0].data,'count'),false);
});

test('미세 조정 저장이 실패하면 원래 시간으로 돌아가고 재생 명령을 보내지 않는다', async()=>{
  const {state,video,commands}=harness();
  state.persist=async()=>false;
  await state.nudgeRange('end:5');
  assert.equal(video.loops[0].end,150);
  assert.deepEqual(commands,[]);
});

test('미세 조정 저장 성공 후에만 수정한 구간을 플레이어에 적용한다', async()=>{
  const {state,video,commands}=harness();
  let finish;
  state.persist=()=>new Promise(resolve=>{finish=resolve;});
  const edit=state.nudgeRange('end:5');
  assert.equal(commands.length,0);
  finish(true);
  await edit;
  assert.equal(video.loops[0].end,155);
  assert.equal(commands[0].action,'mediaRestartSequence');
  assert.equal(commands[0].data.ranges[0].endMs,15500);
});

test('저장 도중 화면이 바뀌면 다른 영상에서 선택이나 재생을 시작하지 않는다', async()=>{
  const {state,video,commands}=harness();
  let finish;
  state.persist=()=>new Promise(resolve=>{finish=resolve;});
  const saving=state.recordRange(false);
  state.current={id:'lecture',loops:[]};
  state.editorGeneration++;
  finish(true);
  await saving;
  assert.equal(video.loops.at(-1).start,500);
  assert.deepEqual(state.current.loops,[]);
  assert.deepEqual(commands,[]);
});
