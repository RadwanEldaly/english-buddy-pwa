/**
 * Shared data models for English Buddy
 * Used by both Chrome Extension and PWA
 */

export function createWord({
  id,
  word,
  meaning = '',
  example = '',
  exampleAr = '',
  status = 'new',
  hard = false,
  uncertain = false,
  created = Date.now(),
  attempts = 0,
  correct = 0,
  source = 'manual'
} = {}) {
  return {
    id: id || 'w_' + Date.now() + Math.random().toString(36).slice(2, 8),
    word: String(word || '').trim(),
    meaning: String(meaning || '').trim(),
    example: String(example || '').trim(),
    exampleAr: String(exampleAr || '').trim(),
    status,
    hard: !!hard,
    uncertain: !!uncertain,
    created,
    attempts,
    correct,
    source,
    lastReviewed: null
  };
}

export function createProgress(overrides = {}) {
  return {
    sessionsCompleted: 0,
    streak: 0,
    lastSessionDate: null,
    pronunciationAttempts: 0,
    correctPronunciations: 0,
    lastSyncAt: null,
    ...overrides
  };
}

export function createExercise({ id, text = '', answers = '', date = new Date().toISOString() } = {}) {
  return {
    id: id || Date.now(),
    text,
    answers,
    date
  };
}

export function emptyState() {
  return {
    vocabulary: [],
    progress: createProgress(),
    exercises: [],
    version: 1
  };
}
