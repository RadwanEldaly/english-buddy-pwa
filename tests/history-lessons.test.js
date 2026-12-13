import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { File } from 'node:buffer';
import { findLesson, SOURCES } from '../shared/history/curriculum.js';
import { findTutorMatches } from '../shared/history/tutor.js';
import { initHistoryMode } from '../history-app.js';
import { parseOcrToVocabulary } from '../shared/ocr.js';
import { importJSON, exportJSON } from '../shared/storage.js';
import {
  dueFlashcards, loadHistoryProgress, resetHistoryProgress, saveHistoryProgress, scheduleFlashcard
} from '../shared/history/progress.js';

const PROGRESS_KEY = 'eb-history-progress-v1';

class FakeElement {
  constructor(dataset = {}) {
    this.dataset = dataset;
    this.handlers = {};
    this.disabled = false;
    this.hidden = false;
    this.children = [];
  }

  addEventListener(name, handler) {
    this.handlers[name] = handler;
  }

  dispatch(name, event) {
    this.handlers[name]?.(event);
  }

  appendChild(child) {
    this.children.push(child);
  }

  set innerHTML(value) {
    this.html = value;
    const action = value.match(/data-act="([^"]+)"/)?.[1];
    this.firstChild = new FakeElement(action ? { act: action } : {});
  }
}

class FakeRoot extends FakeElement {
  set innerHTML(value) {
    this.html = value;
    this.elements = new Map();
    this.card = new FakeElement();
  }

  querySelector(selector) {
    if (selector === '#quizFb') return new FakeElement();
    if (selector === '.card:last-child') return this.card;
    if (selector.startsWith('#')) {
      const id = selector.slice(1);
      if (!this.html.includes(`id="${id}"`)) return null;
      if (!this.elements.has(selector)) {
        const element = new FakeElement();
        const markup = this.html.match(new RegExp(`<[^>]*\\bid="${id}"[^>]*>`))?.[0] || '';
        element.hidden = /\shidden(?:\s|>|\/)/.test(markup);
        this.elements.set(selector, element);
      }
      return this.elements.get(selector);
    }
    const action = selector.match(/^\[data-act="([^"]+)"\]$/)?.[1];
    if (!action) return null;
    if (!this.html.includes(`data-act="${action}"`)) {
      return this.card.children.find((child) => child.dataset.act === action) || null;
    }
    if (!this.elements.has(selector)) this.elements.set(selector, new FakeElement());
    return this.elements.get(selector);
  }

  querySelectorAll(selector) {
    if (this.elements.has(selector)) return this.elements.get(selector);
    if (selector === '.quiz-opt') {
      const elements = [...this.html.matchAll(/class="[^"]*quiz-opt[^"]*" data-i="(\d+)"/g)]
        .map((match) => new FakeElement({ i: match[1] }));
      this.elements.set(selector, elements);
      return elements;
    }
    if (selector === '[data-lesson]') {
      const elements = [...this.html.matchAll(/data-lesson="([^"]+)"/g)]
        .map((match) => new FakeElement({ lesson: match[1] }));
      this.elements.set(selector, elements);
      return elements;
    }
    if (selector === '[data-q]') {
      const elements = [...this.html.matchAll(/<button\b[^>]*data-q="([^"]+)"[^>]*>/g)]
        .map((match) => new FakeElement({ q: match[1] }));
      this.elements.set(selector, elements);
      return elements;
    }
    return [];
  }

  setAttribute() {}

  removeAttribute() {}
}

afterEach(() => {
  delete globalThis.document;
  delete globalThis.localStorage;
});

test('a lesson completes only after its final step, and a quiz answer counts once', () => {
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  };
  globalThis.document = {
    createElement: () => new FakeElement()
  };

  const { lesson } = findLesson('u1-l1');
  const root = new FakeRoot();
  const app = initHistoryMode(root);
  root.querySelectorAll('[data-lesson]')[0].dispatch('click');

  let quizzes = 0;
  lesson.steps.forEach((step, index) => {
    const progress = () => JSON.parse(values.get(PROGRESS_KEY));
    if (index === lesson.steps.length - 1) {
      assert.equal(progress().lessons[lesson.id].status, 'in_progress');
    }

    if (step.type === 'explain') {
      root.querySelector('[data-act="next"]').dispatch('click');
      return;
    }

    quizzes++;
    const answer = root.querySelectorAll('.quiz-opt')[step.answer];
    answer.dispatch('click');
    answer.dispatch('click');
    assert.equal(progress().quizStats.correct, quizzes);
    assert.equal(progress().lessons[lesson.id].correct, quizzes);
    if (index === lesson.steps.length - 1) {
      assert.equal(progress().lessons[lesson.id].status, 'in_progress');
    }
    root.querySelector('[data-act="next"]').dispatch('click');
  });

  assert.equal(JSON.parse(values.get(PROGRESS_KEY)).lessons[lesson.id].status, 'completed');
  app.destroy();
});

test('the mind map uses curriculum branches and opens its lessons', () => {
  globalThis.localStorage = {
    getItem: () => null,
    setItem: () => {}
  };
  const root = new FakeRoot();
  const app = initHistoryMode(root);

  root.querySelector('[data-act="mindmap"]').dispatch('click');
  assert.match(root.html, /hist-map-root/);
  assert.match(root.html, /مصر بين الماضي والحاضر/);
  const lesson = root.querySelectorAll('[data-lesson]')[0];
  const lessonId = lesson.dataset.lesson;
  lesson.dispatch('click');
  assert.match(root.html, new RegExp(findLesson(lessonId).lesson.title));

  app.destroy();
});

test('official curriculum source IDs are unique and link to both student-book parts', () => {
  const ids = SOURCES.map((source) => source.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(SOURCES.some((source) => source.id === 'moe-history-part1' && source.url.endsWith('EgyptianHistory-Ar-EB-part1.pdf')));
  assert.ok(SOURCES.some((source) => source.id === 'moe-history-part2' && source.url.endsWith('EgyptianHistory-Ar-EB-part2.pdf')));
});

test('offline tutor ranks matching lessons, normalizes Arabic spelling, and rejects stop-word-only input', () => {
  const results = findTutorMatches('الثورة ٢٣ يوليو');
  assert.ok(results.some((result) => result.lessonId === 'u2-l2'));
  assert.ok(findTutorMatches('١٩٥٢').some((result) => result.lessonId === 'u2-l2'));
  assert.deepEqual(findTutorMatches('في من على'), []);
  assert.deepEqual(findTutorMatches('unknown-topic-xyz'), []);
});

test('local tutor UI searches on-device and links the official books', () => {
  globalThis.localStorage = {
    getItem: () => null,
    setItem: () => {}
  };
  const root = new FakeRoot();
  const app = initHistoryMode(root);
  root.querySelector('[data-act="tutor"]').dispatch('click');
  root.querySelector('#tutorQuestion').value = 'ثورة ٢٣ يوليو';
  root.querySelector('#tutorForm').dispatch('submit', { preventDefault() {} });

  const results = root.querySelector('#tutorResults').html;
  assert.match(results, /data-lesson="u2-l2"/);
  assert.match(results, /EgyptianHistory-Ar-EB-part1\.pdf/);
  assert.match(root.html, /لا يولّد إجابات/);
  app.destroy();
});

test('English OCR parsing extracts unique bilingual vocabulary entries', () => {
  const words = parseOcrToVocabulary([{
    text: 'avenue (n) طريق - ممر | brilliant (adj) رائع\navenue (n) شارع'
  }]);

  assert.deepEqual(words.map((item) => item.word).sort(), ['avenue', 'brilliant']);
  assert.equal(words.find((item) => item.word === 'avenue').meaning, 'طريق - ممر');
  assert.equal(words.find((item) => item.word === 'brilliant').meaning, 'رائع');
});

test('JSON backups include History progress, older backups preserve it, and reset clears it', async () => {
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key)
  };
  const historyProgress = {
    lessons: { 'u1-l1': { status: 'completed', stepIndex: 4, correct: 2, wrong: 0 } },
    flashcards: { 'u1-l1-fc-0': { box: 2, nextReview: 12345 } },
    resume: { lessonId: 'u1-l1', stepIndex: 4 },
    quizStats: { correct: 2, wrong: 0 }
  };
  saveHistoryProgress(historyProgress);

  const backup = await exportJSON({ vocabulary: [], progress: {}, exercises: [] });
  const restored = await importJSON(backup);
  assert.deepEqual(restored.historyProgress, historyProgress);

  const olderBackup = await importJSON(JSON.stringify({ vocabulary: [], progress: {}, exercises: [] }));
  assert.equal(olderBackup.historyProgress, null);
  assert.deepEqual(loadHistoryProgress(), historyProgress);

  resetHistoryProgress();
  assert.deepEqual(loadHistoryProgress(), {
    lessons: {},
    flashcards: {},
    resume: null,
    quizStats: { correct: 0, wrong: 0 }
  });
});

test('JSON backups omit transient uploaded Files and blob URLs', async () => {
  const uploadedFile = new File(['image data'], 'page.jpg', { type: 'image/jpeg' });
  const backup = JSON.parse(await exportJSON({
    vocabulary: [],
    progress: {},
    exercises: [],
    images: [{ file: uploadedFile, url: 'blob:temporary-url' }],
    exerciseImages: [{ file: uploadedFile, url: 'blob:temporary-url' }],
    session: { words: [], index: 0 }
  }));

  assert.equal(Object.hasOwn(backup, 'images'), false);
  assert.equal(Object.hasOwn(backup, 'exerciseImages'), false);
  assert.equal(Object.hasOwn(backup, 'session'), false);
  assert.equal(JSON.stringify(backup).includes('temporary-url'), false);
  assert.equal(JSON.stringify(backup).includes('page.jpg'), false);
});

test('flashcard ratings use distinct, bounded review intervals', () => {
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  };
  const makeProgress = () => ({
    lessons: {},
    flashcards: {},
    resume: null,
    quizStats: { correct: 0, wrong: 0 }
  });
  const cases = [
    { quality: 0, box: 0, delay: 10 * 60 * 1000 },
    { quality: 1, box: 1, delay: 12 * 60 * 60 * 1000 },
    { quality: 2, box: 1, delay: 24 * 60 * 60 * 1000 }
  ];

  cases.forEach(({ quality, box, delay }) => {
    const progress = makeProgress();
    const before = Date.now();
    scheduleFlashcard(progress, 'card', quality);
    const after = Date.now();
    assert.equal(progress.flashcards.card.box, box);
    assert.ok(progress.flashcards.card.nextReview >= before + delay);
    assert.ok(progress.flashcards.card.nextReview <= after + delay);
  });

  const progress = makeProgress();
  progress.flashcards.card = { box: 3, nextReview: Date.now() };
  scheduleFlashcard(progress, 'card', 1);
  assert.equal(progress.flashcards.card.box, 3);
  assert.ok(progress.flashcards.card.nextReview >= Date.now() + 3.5 * 86400000 - 10);
  scheduleFlashcard(progress, 'card', 2);
  assert.equal(progress.flashcards.card.box, 4);
  assert.throws(() => scheduleFlashcard(progress, 'card', 3), RangeError);
  assert.equal(dueFlashcards(progress, [{ id: 'unseen' }]).length, 1);
});

test('flashcard ratings stay hidden until reveal and persist all rating choices', () => {
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  };
  globalThis.document = {
    createElement: () => new FakeElement()
  };

  const root = new FakeRoot();
  const app = initHistoryMode(root);
  root.querySelector('[data-act="flash"]').dispatch('click');

  [0, 1, 2].forEach((quality, index) => {
    assert.equal(root.querySelector('#flashActions').hidden, true);
    root.querySelector('#flashCard').dispatch('click');
    assert.equal(root.querySelector('#flashActions').hidden, false);

    const rating = root.querySelectorAll('[data-q]').find((button) => button.dataset.q === String(quality));
    assert.ok(rating);
    rating.dispatch('click');

    const saved = JSON.parse(values.get(PROGRESS_KEY));
    assert.equal(Object.keys(saved.flashcards).length, index + 1);
    assert.ok(Object.values(saved.flashcards).every((state) => state.nextReview > Date.now()));
  });

  app.destroy();
});
