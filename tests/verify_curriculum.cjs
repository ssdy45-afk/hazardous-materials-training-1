/* Run with: node tests/verify_curriculum.cjs (zero network required) */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const root = path.resolve(__dirname, '..');
const data = JSON.parse(fs.readFileSync(path.join(root, 'bundle_data_36.json'), 'utf8'));
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'data/catalog.json'), 'utf8'));
const dailyWorker = JSON.parse(fs.readFileSync(path.join(root, 'data/daily_worker.json'), 'utf8'));
const publicIndex = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

// 1. Public build & sensitive-info masking check
assert.ok(!publicIndex.includes('babel.min.js'), 'Public index.html must not use @babel/standalone');
for (const pat of ['21-0108-140324', '23명', '승인권자가 확인해야 합니다']) {
  const pubBundleFiles = fs.readdirSync(path.join(root, 'assets')).filter(f => f.endsWith('.js'));
  for (const jf of pubBundleFiles) {
    const js = fs.readFileSync(path.join(root, 'assets', jf), 'utf8');
    assert.ok(!js.includes(pat), `Sensitive string "${pat}" leaked in public bundle ${jf}`);
  }
}

// 2. Sync between data/ split JSONs and bundle_data_36.json
assert.equal(catalog.courses.length, 36);
assert.deepEqual(catalog.courses, data.courses, 'catalog.json and bundle_data_36.json courses diverged');
for (const c of catalog.courses) {
  const padded = String(c.id).padStart(2, '0');
  const detail = JSON.parse(fs.readFileSync(path.join(root, 'data/courses', `course_${padded}.json`), 'utf8'));
  assert.deepEqual(detail.basicTopics, data.basicTopicsByCourse[String(c.id)]);
  assert.deepEqual(detail.trainingUnits, data.trainingUnitsByCourse[String(c.id)]);
  assert.deepEqual(detail.questionBank, data.questionBankAll[String(c.id)]);
  assert.ok(detail.dualVideo?.accident?.fallbackYoutubeIds?.length >= 1, `Course ${c.id} missing accident fallbacks`);
  assert.ok(detail.dualVideo?.lecture?.fallbackYoutubeIds?.length >= 1, `Course ${c.id} missing lecture fallbacks`);
}

// 3. Psychometric, prose (~다.), distractor uniqueness, and scenario checks across 36 courses (1,080 Qs)
const politeRe = /(습니다|입니다|됩니다|합니다|세요|까요|나요)/;
const daEndRe = /다\.$/;
let totalMcq = 0, strictLongest = 0;

for (const course of data.courses) {
  const cid = String(course.id);
  const units = data.trainingUnitsByCourse[cid];
  const bank = data.questionBankAll[cid];
  assert.equal(units.length, 10, `Course ${cid}: 10 trainingUnits required`);
  assert.equal(bank.length, 30, `Course ${cid}: 30 questions required`);
  assert.equal(new Set(bank.map(q => q.id)).size, 30);
  assert.equal(new Set(bank.map(q => q.question)).size, 30, `Course ${cid}: duplicate stems`);

  if (course.id <= 12 || course.id >= 25) {
    for (const u of units) {
      const joined = `${u.topic} ${u.context} ${u.safeAction} ${u.unsafeAction} ${u.reason}`;
      assert.ok(!joined.includes('관련 비정상 상태나 불일치가 감지되었습니다'), `Course ${cid}: template unit remains`);
      assert.ok(!politeRe.test(joined), `Course ${cid}: polite unit text`);
      for (const f of ['context', 'safeAction', 'unsafeAction', 'reason']) {
        assert.ok(daEndRe.test(u[f].trim()), `Course ${cid}: unit.${f} must end in ~다.`);
      }
    }
  }

  const oxQs = bank.filter(q => q.format === 'ox');
  const mcqQs = bank.filter(q => q.format === 'multiple-choice');
  assert.equal(oxQs.length, 4, `Course ${cid}: 4 OX required`);
  assert.equal(mcqQs.length, 26, `Course ${cid}: 26 MCQ required`);

  const courseDistractors = new Set();
  for (const q of oxQs) {
    assert.deepEqual(q.options, ['O', 'X']);
    assert.ok(/다\.\s*\(O\/X\)$/.test(q.question.trim()), `${q.id}: OX stem format`);
    assert.ok(!politeRe.test(q.question) && !politeRe.test(q.rationale), `${q.id}: polite speech`);
  }
  for (const q of mcqQs) {
    assert.equal(new Set(q.options).size, 4, `${q.id}: duplicate options`);
    assert.ok(!politeRe.test(q.question) && !politeRe.test(q.rationale), `${q.id}: polite speech`);
    assert.ok(daEndRe.test(q.rationale.trim()), `${q.id}: rationale must end in ~다.`);
    if (course.id >= 13 && course.id <= 24) {
      assert.equal(q.learningTopic, data.basicTopicsByCourse[cid][Math.floor(q.unit / 2)].title, q.id);
    }
    q.options.forEach((opt, i) => {
      assert.ok(daEndRe.test(opt.trim()) && !politeRe.test(opt), `${q.id} opt[${i}] style: ${opt}`);
      if (i !== q.answer) {
        assert.ok(!courseDistractors.has(opt), `Course ${cid} (${q.id}): repeated distractor "${opt}"`);
        courseDistractors.add(opt);
      }
    });
    const lens = q.options.map(o => o.length);
    const maxL = Math.max(...lens);
    if (lens[q.answer] === maxL && lens.filter(l => l === maxL).length === 1) strictLongest++;
    totalMcq++;
  }
}

const longestPct = (strictLongest / totalMcq) * 100;
assert.ok(longestPct >= 20 && longestPct <= 32, `Longest-answer ratio ${longestPct.toFixed(1)}% out of [20%..32%]`);

// 4. Mandatory regression anchors & 39 record-keeping questions & Daily Worker bank
const q4 = data.questionBankAll['4'].find(q => q.id === '4-1-B');
assert.ok(q4.options[q4.answer].includes('20kg') && q4.options[q4.answer].includes('위험등급 I'));
for (const [cid, qid, val] of [['13','13-3-B','1.1배'], ['13','13-4-B','1.1배'], ['29','29-3-B','1.2배'], ['24','24-1-B','0.8배']]) {
  const q = data.questionBankAll[cid].find(x => x.id === qid);
  assert.ok(q.options[q.answer].includes(val), `${qid} missing ${val}`);
}
const allQuestions = Object.values(data.questionBankAll).flat();
const records = allQuestions.filter(q => q.question.includes('가장 충분한 기록은?'));
assert.equal(records.length, 39);
assert.ok(records.every(q => q.options[q.answer].includes('완료 확인')));
assert.equal(dailyWorker.questionBank.length, 20);
assert.equal(dailyWorker.safetyPledge.length, 8);
assert.ok(dailyWorker.videos.accident.fallbackYoutubeIds.length >= 1);
assert.ok(dailyWorker.videos.lecture.fallbackYoutubeIds.length >= 1);
const c16Acc = data.dualVideosByCourse['16'].accident.youtubeId;
const c16Lec = data.dualVideosByCourse['16'].lecture.youtubeId;
assert.notEqual(c16Acc, 'VNQDOdc9RY4', 'Course 16 old personal video must be replaced');
assert.notEqual(c16Lec, 'WmThWsRNu2w', 'Course 16 mismatched video must be replaced');

// 5. Audio revision & SHA-256 verification
const audioManifest = JSON.parse(fs.readFileSync(path.join(root, 'audio_web/narration_revision_20260921.json'), 'utf8'));
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
assert.equal(audioManifest.dataset_sha256, sha(Buffer.from(JSON.stringify(data), 'utf8')));
for (const [name, record] of Object.entries(audioManifest.files)) {
  assert.equal(sha(fs.readFileSync(path.join(root, 'audio_web', name))), record.sha256, `Audio changed: ${name}`);
}

console.log(JSON.stringify({
  courses: 36,
  questions: allQuestions.length,
  dailyWorkerQuestions: dailyWorker.questionBank.length,
  strictlyLongestCorrectPct: `${longestPct.toFixed(1)}%`,
  intraCourseDistractorRepeats: 0,
  politeSpeechGiveaways: 0,
  audioVerified: Object.keys(audioManifest.files).length,
  result: 'PASS'
}));
