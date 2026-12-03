const test=require('node:test'),assert=require('node:assert/strict'),C=require('../app/src/main/assets/core.js');
test('시 분 초와 축소 분 초는 같은 0.1초 정수 값을 유지한다',()=>{for(const n of [0,1,599,600,35999,36000,37234,599999]){assert.equal(C.parseTime(C.fmtHours(n)),n);assert.equal(C.parseTime(C.fmt(n)),n);assert.equal(C.timeFromDigits([...C.fmtHours(n).replace(/[^0-9]/g,'')],true),n);}assert.equal(C.timeFromDigits(['','','','','','',''],true),0);assert.equal(C.timeFromDigits(['0','1','6','0','0','0','0'],true),null);});
test('A/B의 동일한 이름·구간 ID도 영상 ID별로 보존한다',()=>{const input=['aqz-KE-bpKQ','M7lc1UVf-VE'].map((id,i)=>({id,rev:i+4,lastId:'same',draftId:'same',draft:{name:'후렴',start:i*100,end:i*100+50,rate:1,count:null},loops:[{id:'same',name:'후렴',start:i*100,end:i*100+50,rate:1,count:null}]}));const clean=C.cleanLibrary(input);assert.equal(clean.length,2);assert.equal(clean[0].loops[0].start,0);assert.equal(clean[1].loops[0].start,100);assert.equal(clean[0].rev,4);assert.equal(clean[1].rev,5);assert.equal(clean[0].draftId,'same');});

test('기존 북마크 배속 값은 버리고 시간·이름·횟수는 유지한다',()=>{const v=C.cleanLibrary([{id:'aqz-KE-bpKQ',draft:{start:10,end:100,rate:0,count:3},loops:[{id:'old',name:'후렴',start:10,end:100,rate:1.3,count:3}]}])[0];assert.equal(v.loops.length,1);assert.equal('rate' in v.loops[0],false);assert.equal('rate' in v.draft,false);assert.equal(v.loops[0].count,3);assert.equal(v.loops[0].name,'후렴');});

test('선택한 북마크만 현재 영상에서 체크한 순서로 반복한다', () => {
  const [song, lecture] = C.cleanLibrary([
    { id: 'aqz-KE-bpKQ', repeatIds: ['C', 'A'], repeatCount: 3, loops: [
      { id: 'C', start: 17400, end: 18000, count: null },
      { id: 'B', start: 2400, end: 8400, count: 1 },
      { id: 'A', start: 600, end: 1200, count: 5 },
    ] },
    { id: 'M7lc1UVf-VE', loops: [{ id: 'A', start: 100, end: 200, count: null }] },
  ]);
  assert.deepEqual(C.bookmarkSelection(song, song.repeatIds).map(loop => loop.id), ['C', 'A']);
  assert.deepEqual(C.bookmarkSelection(song, ['A', 'C']).map(loop => loop.id), ['A', 'C']);
  assert.deepEqual(C.bookmarkSelection(song, ['B', 'C', 'A']).map(loop => loop.id), ['B', 'C', 'A']);
  assert.deepEqual(C.bookmarkSelection(song, ['B', 'B', 'deleted']).map(loop => loop.id), ['B']);
  assert.equal(song.repeatCount, 3);
  assert.deepEqual(lecture.repeatIds, []);
  assert.deepEqual(C.bookmarkSelection(lecture, lecture.repeatIds), []);
  assert.equal(C.bookmarkSelection(lecture, ['A'])[0].start, 100);
});
