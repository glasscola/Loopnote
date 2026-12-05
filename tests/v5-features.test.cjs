const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../app/src/main/assets/core.js');

const SONG = 'aqz-KE-bpKQ';
const LECTURE = 'M7lc1UVf-VE';
const loop = (id, start, end, name = id) => ({ id, name, start, end, count: null });
const library = () => C.cleanLibrary([
  { id: SONG, title: '라이브 영상', loops: [loop('A', 600, 1200), loop('B', 2400, 8400), loop('C', 17400, 18000)] },
]);

test('체크한 순서가 재생 번호가 되고, 지운 구간은 번호에서 빠진다', () => {
  const [song] = library();
  const numbers = C.selectionNumbers(song, ['C', 'deleted', 'A']);
  assert.deepEqual([...numbers], [['C', 1], ['A', 2]]);
  assert.equal(C.orderLabel(1), '①');
  assert.equal(C.orderLabel(3), '③');
  assert.equal(C.orderLabel(25), '25.');
});

test('유튜브 제목은 비어 있을 때만 채우고 사용자가 바꾼 이름은 유지한다', () => {
  const untitled = { title: '' };
  assert.equal(C.acceptTitle(untitled, '  공식 뮤직비디오  '), true);
  assert.equal(untitled.title, '공식 뮤직비디오');
  const renamed = { title: '내가 붙인 이름' };
  assert.equal(C.acceptTitle(renamed, '다른 제목'), false);
  assert.equal(renamed.title, '내가 붙인 이름');
  assert.equal(C.acceptTitle({ title: '' }, ''), false);
});

test('백업 파일은 rev 없이 저장되고 그대로 다시 읽힌다', () => {
  const file = C.backupFile(library(), '2026-12-03T00:00:00Z');
  assert.equal(file.app, 'Loopnote');
  assert.equal('rev' in file.videos[0], false);
  const empty = [];
  const result = C.mergeBackup(empty, JSON.parse(JSON.stringify(file)));
  assert.deepEqual(result, { changed: [SONG], addedVideos: 1, addedLoops: 3 });
  assert.equal(empty[0].title, '라이브 영상');
});

test('가져오기는 합치기만 한다: 중복은 건너뛰고 기존 구간을 바꾸지 않는다', () => {
  const videos = library();
  videos[0].loops[0].name = '내가 고친 이름';
  const backup = C.backupFile(C.cleanLibrary([
    { id: SONG, title: '다른 제목', loops: [loop('A', 1, 2, '백업의 A'), loop('B', 2400, 8400), loop('D', 20000, 21000)] },
    { id: LECTURE, title: '강의', loops: [loop('A', 100, 200)] },
    { id: 'bad', loops: [loop('X', 1, 2)] },
  ]));
  const result = C.mergeBackup(videos, backup);
  assert.deepEqual(result, { changed: [SONG, LECTURE], addedVideos: 1, addedLoops: 2 });
  const song = videos.find(v => v.id === SONG);
  assert.deepEqual(song.loops.map(l => l.id), ['A', 'B', 'C', 'D']);
  assert.equal(song.loops[0].name, '내가 고친 이름');
  assert.equal(song.title, '라이브 영상');
  // The lecture's bookmark "A" must not mix with the song's "A".
  assert.equal(videos.find(v => v.id === LECTURE).loops[0].start, 100);
});

test('같은 백업을 두 번 가져와도 아무것도 늘지 않는다', () => {
  const videos = library();
  const backup = C.backupFile(library());
  assert.deepEqual(C.mergeBackup(videos, backup), { changed: [], addedVideos: 0, addedLoops: 0 });
});

test('Loopnote 백업이 아닌 파일은 거부한다', () => {
  assert.throws(() => C.mergeBackup([], { hello: 'world' }), /백업 파일이 아니에요/);
  assert.throws(() => C.mergeBackup([], null), /백업 파일이 아니에요/);
});

test('예전 버전이 저장한 "제목 없는 영상"은 빈 제목으로 본다', () => {
  const [video] = C.cleanLibrary([{ id: SONG, title: '제목 없는 영상', loops: [] }]);
  assert.equal(video.title, '');
  assert.equal(C.acceptTitle(video, '진짜 제목'), true);
});

test('v8: new ranges are named by their times', () => {
  assert.equal(C.rangeName(724, 1015), '1:12~1:41');
  assert.equal(C.rangeName(0, 95), '0:00~0:09');
  assert.equal(C.rangeName(37230, 37530), '1:02:03~1:02:33');
});
