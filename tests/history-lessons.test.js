import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { findLesson } from '../shared/history/curriculum.js';
import { initHistoryMode } from '../history-app.js';

const PROGRESS_KEY = 'eb-history-progress-v1';

class FakeElement {
  constructor(dataset = {}) {
    this.dataset = dataset;
    this.handlers = {};
    this.disabled = false;
    this.children = [];
  }

  addEventListener(name, handler) {
    this.handlers[name] = handler;
  }

  dispatch(name) {
    this.handlers[name]?.();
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
