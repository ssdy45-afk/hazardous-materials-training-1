export function shuffleQuestion(question) {
  // OX 문항은 표준 순서(O, X)를 유지한다.
  if (question?.format === "ox" || question?.options?.length === 2) {
    return { ...question, options: [...question.options] };
  }
  const pairs = question.options.map((opt, idx) => ({
    text: opt,
    isCorrect: idx === question.answer
  }));
  for (let i = pairs.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pairs[i], pairs[j]] = [pairs[j], pairs[i]];
  }
  const newAnswer = pairs.findIndex(p => p.isCorrect);
  return {
    ...question,
    options: pairs.map(p => p.text),
    answer: newAnswer
  };
}

// 정규 과정: 10개 단원(0~9)에서 1문항씩 총 10문항 무작위 출제 (OX 1~2문항 보장)
export function createRandomQuiz(bank = []) {
  const selected = [];
  const seenIds = new Set();
  const seenQuestions = new Set();
  const isOx = question => question?.format === "ox" || question?.options?.length === 2;

  for (let unit = 0; unit < 10; unit++) {
    const pool = bank.filter(q => q.unit === unit && !seenQuestions.has(q.question));
    if (pool.length > 0) {
      const picked = pool[Math.floor(Math.random() * pool.length)];
      selected.push(picked);
      seenIds.add(picked.id);
      seenQuestions.add(picked.question);
    }
  }

  if (selected.length < 10) {
    const remaining = bank.filter(q => !seenIds.has(q.id) && !seenQuestions.has(q.question));
    while (selected.length < 10 && remaining.length > 0) {
      const idx = Math.floor(Math.random() * remaining.length);
      const picked = remaining.splice(idx, 1)[0];
      selected.push(picked);
      seenIds.add(picked.id);
      seenQuestions.add(picked.question);
    }
  }

  const oxIndexes = selected
    .map((question, index) => (isOx(question) ? index : -1))
    .filter(index => index >= 0);

  if (oxIndexes.length === 0) {
    const oxPool = bank.filter(isOx);
    if (oxPool.length > 0) {
      const replacement = oxPool[Math.floor(Math.random() * oxPool.length)];
      const selectedIndex = selected.findIndex(question => question.unit === replacement.unit);
      if (selectedIndex >= 0) selected[selectedIndex] = replacement;
    }
  } else if (oxIndexes.length > 2) {
    for (const selectedIndex of oxIndexes.slice(2)) {
      const current = selected[selectedIndex];
      const alternatives = bank.filter(question => question.unit === current.unit && !isOx(question));
      if (alternatives.length > 0) {
        selected[selectedIndex] = alternatives[Math.floor(Math.random() * alternatives.length)];
      }
    }
  }

  for (let i = selected.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [selected[i], selected[j]] = [selected[j], selected[i]];
  }

  return selected.map(q => shuffleQuestion(q));
}

// 일일 근무자 과정: 4개 핵심 영역(0~3)에서 고르게 10문항 무작위 출제 (OX 1~2문항 보장)
export function createDailyWorkerQuiz(bank = []) {
  const isOx = q => q?.format === "ox" || q?.options?.length === 2;
  const mcqsByUnit = [0, 1, 2, 3].map(u => bank.filter(q => q.unit === u && !isOx(q)));
  const oxPool = [...bank.filter(isOx)];

  const selected = [];
  const usedIds = new Set();

  // Pick 2 MCQs from each of the 4 units = 8 MCQs
  for (let u = 0; u < 4; u++) {
    const pool = [...mcqsByUnit[u]];
    for (let k = 0; k < 2 && pool.length > 0; k++) {
      const idx = Math.floor(Math.random() * pool.length);
      const picked = pool.splice(idx, 1)[0];
      selected.push(picked);
      usedIds.add(picked.id);
    }
  }

  // Pick 1 or 2 OX questions
  const targetOxCount = oxPool.length >= 2 && Math.random() < 0.5 ? 2 : 1;
  for (let k = 0; k < targetOxCount && oxPool.length > 0; k++) {
    const idx = Math.floor(Math.random() * oxPool.length);
    const picked = oxPool.splice(idx, 1)[0];
    selected.push(picked);
    usedIds.add(picked.id);
  }

  // Fill remaining slots up to 10 from unused MCQs
  const remainingMcqs = bank.filter(q => !isOx(q) && !usedIds.has(q.id));
  while (selected.length < 10 && remainingMcqs.length > 0) {
    const idx = Math.floor(Math.random() * remainingMcqs.length);
    const picked = remainingMcqs.splice(idx, 1)[0];
    selected.push(picked);
    usedIds.add(picked.id);
  }

  for (let i = selected.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [selected[i], selected[j]] = [selected[j], selected[i]];
  }

  return selected.map(q => shuffleQuestion(q));
}
