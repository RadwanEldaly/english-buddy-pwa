import { UNITS } from './curriculum.js';

const STOP_WORDS = new Set([
  'في', 'من', 'على', 'ما', 'ماذا', 'هل', 'كيف', 'عن', 'مع', 'الى', 'إلى', 'الي', 'هو', 'هي', 'و',
  'the', 'a', 'an', 'is', 'are', 'was', 'were', 'of', 'to', 'in', 'on', 'at', 'for', 'with',
  'what', 'how', 'who', 'when', 'where'
]);

function normalizeText(value) {
  return String(value || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0));
}

function tokenize(value) {
  return normalizeText(value)
    .split(/[^a-z0-9\u0600-\u06FF]+/g)
    .filter((token) => (token.length > 1 || /^\d+$/.test(token)) && !STOP_WORDS.has(token));
}

function stepText(step) {
  if (step.type === 'explain') return [step.title, step.body].join(' ');
  const answer = step.options?.[step.answer] || '';
  return [step.question, answer, step.explain].join(' ');
}

function countMatches(terms, tokens) {
  return terms.reduce((count, term) => count + (tokens.has(term) ? 1 : 0), 0);
}

export function findTutorMatches(query, limit = 3) {
  const terms = [...new Set(tokenize(query))];
  if (!terms.length) return [];

  return UNITS.flatMap((unit) => unit.lessons.map((lesson) => {
    const titleTokens = new Set(tokenize(lesson.title));
    const topicTokens = new Set(tokenize(lesson.topics.join(' ')));
    const steps = lesson.steps.map((step) => ({ step, text: stepText(step), tokens: new Set(tokenize(stepText(step))) }));
    const contentTokens = new Set(steps.flatMap((entry) => [...entry.tokens]));
    const score = countMatches(terms, titleTokens) * 5 +
      countMatches(terms, topicTokens) * 3 +
      countMatches(terms, contentTokens);
    if (!score) return null;

    const excerpts = steps
      .map((entry) => ({
        text: entry.text,
        score: countMatches(terms, entry.tokens)
      }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 2)
      .map((entry) => entry.text);
    return {
      lessonId: lesson.id,
      title: lesson.title,
      unitTitle: unit.title,
      score,
      excerpts
    };
  }))
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
    .slice(0, Math.max(1, limit));
}
