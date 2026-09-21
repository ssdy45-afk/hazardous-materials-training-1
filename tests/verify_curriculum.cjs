/* Run with node tests/verify_curriculum.cjs. No dependencies or network. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const data = JSON.parse(fs.readFileSync(path.join(root, 'bundle_data_36.json'), 'utf8'));
const embedded = html.split('const data = ')[1].split(/;\r?\n/)[0].trim();
assert.deepEqual(JSON.parse(embedded), data, 'Embedded and standalone content diverged');
assert.equal(data.courses.length, 36);
assert.equal(data.contentRevision.version, '20260921');
const originalSnapshot = JSON.stringify(data.questionBankAll);
let seed = 2192026;
const seededMath = Object.create(Math);
seededMath.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
const context = {questionBankAll: data.questionBankAll, Math: seededMath};
vm.createContext(context);
vm.runInContext(html.slice(html.indexOf('function shuffleQuestion('), html.indexOf('function Icon(')), context);
let trials = 0;
for (const course of data.courses) {
  const id = String(course.id);
  const bank = data.questionBankAll[id];
  assert.equal(bank.length, 30, `Course ${id}: bank size`);
  assert.equal(data.basicTopicsByCourse[id].length, 5);
  assert.equal(data.trainingUnitsByCourse[id].length, 10);
  assert.equal(new Set(bank.map(q => q.id)).size, 30);
  assert.equal(new Set(bank.map(q => q.question)).size, 30);
  for (const q of bank) {
    assert.ok(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length, q.id);
    assert.equal(new Set(q.options).size, q.options.length, q.id);
    assert.ok(q.rationale && q.question, q.id);
    if (course.id >= 13 && course.id <= 24) {
      assert.equal(q.learningTopic, data.basicTopicsByCourse[id][Math.floor(q.unit / 2)].title, q.id);
    }
  }
  const lookup = new Map(bank.map(q => [q.id, q]));
  for (let trial = 0; trial < 100; trial++) {
    const quiz = context.createRandomQuiz(course.id);
    assert.equal(quiz.length, 10);
    assert.equal(new Set(quiz.map(q => q.id)).size, 10);
    assert.equal(new Set(quiz.map(q => q.unit)).size, 10);
    const ox = quiz.filter(q => q.format === 'ox' || q.options.length === 2).length;
    assert.ok(ox >= 1 && ox <= 2, `Course ${id}: OX count ${ox}`);
    for (const q of quiz) {
      const original = lookup.get(q.id);
      assert.equal(q.options[q.answer], original.options[original.answer], `${q.id}: shuffled answer changed`);
    }
    trials++;
  }
}
assert.equal(JSON.stringify(data.questionBankAll), originalSnapshot, 'Quiz mutated the bank');
const q4 = data.questionBankAll['4'].find(q => q.id === '4-1-B');
assert.equal(q4.options[q4.answer], '20kg·위험등급 I');
for (let cid = 6; cid <= 24; cid++) {
  const basicText = JSON.stringify(data.basicTopicsByCourse[String(cid)]);
  assert.ok(!basicText.includes('초기 진압 실패 시: 비상 경보'), `Course ${cid}: late alarm`);
  assert.ok(!basicText.includes('초기 30초:'), `Course ${cid}: unconditional suppression`);
}
for (const [cid, qid, correct] of [['13','13-3-B','1.1배'], ['13','13-4-B','1.1배'], ['29','29-3-B','1.2배'], ['24','24-1-B','0.8배']]) {
  const q = data.questionBankAll[cid].find(q => q.id === qid);
  assert.equal(q.options[q.answer], correct);
}
const allQuestions = Object.values(data.questionBankAll).flat();
const records = allQuestions.filter(q => q.question.includes('가장 충분한 기록은?'));
assert.equal(records.length, 39);
assert.ok(records.every(q => q.options[q.answer].includes('완료 확인')));
assert.equal(allQuestions.filter(q => q.format === 'ox').length, 144);
assert.equal(allQuestions.length, 1080);
// An iframe can exist before YouTube attaches its methods. Polling must wait.
const pollBody = html.split('pollRef.current = window.setInterval(() => {')[1].split('}, 1000);')[0];
const poll = new Function('playerRef', 'document', 'YT', 'trackerRef', 'publishProgress', pollBody);
let published = 0;
const tracker = {current: {watched: new Set(), lastTime: 0, lastAllowedTime: 0, duration: 60}};
for (const player of [null, {}, {getPlayerState: () => 1}]) {
  assert.doesNotThrow(() => poll({current: player}, {visibilityState: 'visible'}, {PlayerState: {PLAYING: 1}}, tracker, () => published++));
}
assert.equal(published, 0);
poll({current: {getPlayerState: () => 1, getCurrentTime: () => 1}}, {visibilityState: 'visible'}, {PlayerState: {PLAYING: 1}}, tracker, () => published++);
assert.equal(published, 1);
assert.ok(tracker.current.watched.has(1));
const audioManifest = JSON.parse(fs.readFileSync(path.join(root, 'audio_web/narration_revision_20260921.json'), 'utf8'));
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
assert.equal(audioManifest.dataset_sha256, sha(Buffer.from(JSON.stringify(data), 'utf8')), 'Narration dataset revision mismatch');
assert.equal(Object.keys(audioManifest.files).length, 139);
for (const [name, record] of Object.entries(audioManifest.files)) {
  assert.equal(sha(fs.readFileSync(path.join(root, 'audio_web', name))), record.sha256, `Audio changed: ${name}`);
  assert.ok(record.text.length > 0 && record.duration_s > 1);
}
console.log(JSON.stringify({courses: 36, questions: 1080, randomizedQuizTrials: trials, recordQuestions: 39, result: 'PASS'}));
