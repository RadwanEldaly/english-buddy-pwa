/** History progress – localStorage, independent from English vocab */

const KEY = 'eb-history-progress-v1';
const FLASHCARD_INTERVAL_DAYS = [0, 1, 3, 7, 14];
const FORGOTTEN_RETRY_MS = 10 * 60 * 1000;

export function normalizeHistoryProgress(value) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const quizStats = source.quizStats && typeof source.quizStats === 'object' && !Array.isArray(source.quizStats)
    ? source.quizStats
    : {};
  return {
    ...defaultProgress(),
    ...source,
    lessons: source.lessons && typeof source.lessons === 'object' && !Array.isArray(source.lessons) ? source.lessons : {},
    flashcards: source.flashcards && typeof source.flashcards === 'object' && !Array.isArray(source.flashcards) ? source.flashcards : {},
    quizStats: { ...defaultProgress().quizStats, ...quizStats }
  };
}

export function loadHistoryProgress() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultProgress();
    return normalizeHistoryProgress(JSON.parse(raw));
  } catch {
    return defaultProgress();
  }
}

function defaultProgress() {
  return {
    lessons: {},
    flashcards: {},
    resume: null,
    quizStats: { correct: 0, wrong: 0 }
  };
}

export function saveHistoryProgress(p) {
  localStorage.setItem(KEY, JSON.stringify(normalizeHistoryProgress(p)));
}

export function resetHistoryProgress() {
  localStorage.removeItem(KEY);
}

export function getLessonState(p, lessonId) {
  return p.lessons[lessonId] || { status: 'new', stepIndex: 0, correct: 0, wrong: 0, lastAt: null };
}

export function setLessonStep(p, lessonId, stepIndex) {
  const st = getLessonState(p, lessonId);
  st.stepIndex = stepIndex;
  st.lastAt = Date.now();
  st.status = 'in_progress';
  p.lessons[lessonId] = st;
  p.resume = { lessonId, stepIndex };
  saveHistoryProgress(p);
  return p;
}

export function recordAnswer(p, lessonId, ok) {
  const st = getLessonState(p, lessonId);
  if (ok) {
    st.correct = (st.correct || 0) + 1;
    p.quizStats.correct++;
  } else {
    st.wrong = (st.wrong || 0) + 1;
    p.quizStats.wrong++;
  }
  p.lessons[lessonId] = st;
  saveHistoryProgress(p);
  return p;
}

export function markLessonComplete(p, lessonId) {
  const st = getLessonState(p, lessonId);
  st.status = 'completed';
  st.lastAt = Date.now();
  p.lessons[lessonId] = st;
  saveHistoryProgress(p);
  return p;
}

export function scheduleFlashcard(p, cardId, quality) {
  if (![0, 1, 2].includes(quality)) {
    throw new RangeError('Flashcard quality must be 0 (forgot), 1 (hard), or 2 (easy).');
  }
  const cur = p.flashcards[cardId] || { box: 0, nextReview: Date.now() };
  const box = Number.isInteger(cur.box) ? Math.min(4, Math.max(0, cur.box)) : 0;
  let delay;
  if (quality === 0) {
    cur.box = 0;
    delay = FORGOTTEN_RETRY_MS;
  } else if (quality === 1) {
    cur.box = Math.max(1, box);
    delay = FLASHCARD_INTERVAL_DAYS[cur.box] * 86400000 * 0.5;
  } else {
    cur.box = Math.min(4, box + 1);
    delay = FLASHCARD_INTERVAL_DAYS[cur.box] * 86400000;
  }
  cur.nextReview = Date.now() + delay;
  p.flashcards[cardId] = cur;
  saveHistoryProgress(p);
  return p;
}

export function dueFlashcards(p, allCards) {
  const now = Date.now();
  return allCards.filter((c) => {
    const st = p.flashcards[c.id];
    if (!st) return true;
    return st.nextReview <= now;
  });
}

export function completionStats(p, lessons) {
  let done = 0;
  lessons.forEach((l) => {
    if (getLessonState(p, l.id).status === 'completed') done++;
  });
  return { done, total: lessons.length, pct: lessons.length ? Math.round((done / lessons.length) * 100) : 0 };
}
