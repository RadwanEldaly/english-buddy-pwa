import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';

test('precache stores the History stylesheet and isolates individual failures', async () => {
  const source = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
  const handlers = {};
  const cached = new Set();
  const warnings = [];
  let skippedWaiting = false;
  const context = {
    self: {
      addEventListener: (name, handler) => { handlers[name] = handler; },
      skipWaiting: async () => { skippedWaiting = true; }
    },
    caches: {
      open: async () => ({
        add: async (url) => {
          if (url === '/app.js') throw new Error('simulated unavailable asset');
          cached.add(url);
        }
      })
    },
    console: { warn: (...args) => warnings.push(args) },
    Promise
  };
  vm.runInNewContext(source, context);

  let installPromise;
  handlers.install({ waitUntil: (promise) => { installPromise = promise; } });
  await installPromise;

  assert.equal(cached.has('/history-styles.css'), true);
  assert.equal(cached.has('/index.html'), true);
  assert.equal(skippedWaiting, true);
  assert.equal(warnings.some(([message]) => message.includes('/app.js')), true);
});
