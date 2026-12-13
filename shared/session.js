/**
 * Shared session & progress helpers
 */

export function pickSessionWords(vocabulary, count = 5) {
  if (!vocabulary || !vocabulary.length) return [];
  const hard = vocabulary.filter(w => w.hard);
  const rest = vocabulary.filter(w => !w.hard);
  const pool = [...hard, ...rest];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.min(count, pool.length));
}

export function updateStreak(progress) {
  const today = new Date().toDateString();
  if (progress.lastSessionDate === today) {
    return progress;
  }
  const yesterday = new Date(Date.now() - 86400000).toDateString();
  if (progress.lastSessionDate === yesterday) {
    progress.streak = (progress.streak || 0) + 1;
  } else {
    progress.streak = 1;
  }
  progress.lastSessionDate = today;
  progress.sessionsCompleted = (progress.sessionsCompleted || 0) + 1;
  return progress;
}

export function applyPronunciationResult(word, progress, evaluation) {
  progress.pronunciationAttempts = (progress.pronunciationAttempts || 0) + 1;
  word.attempts = (word.attempts || 0) + 1;
  if (evaluation.score >= 0.85) {
    progress.correctPronunciations = (progress.correctPronunciations || 0) + 1;
    word.correct = (word.correct || 0) + 1;
    if (word.correct >= 2) word.status = 'learned';
  } else if (evaluation.score < 0.6) {
    word.hard = true;
  }
  word.lastReviewed = Date.now();
  return { word, progress };
}
