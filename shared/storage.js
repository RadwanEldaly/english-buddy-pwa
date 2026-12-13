/**
 * Storage adapter – local-first
 * Extension: chrome.storage.local
 * PWA: IndexedDB (preferred) + localStorage fallback
 */

import { emptyState, createProgress } from './models.js';
import { loadHistoryProgress, normalizeHistoryProgress } from './history/progress.js';

const DB_NAME = 'english-buddy';
const DB_VERSION = 1;
const STORE = 'appdata';

function isExtension() {
  return typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;
}

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE);
      }
    };
  });
}

async function idbGet(key) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbSet(key, value) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const req = tx.objectStore(STORE).put(value, key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function loadState() {
  if (isExtension()) {
    return new Promise((resolve) => {
      chrome.storage.local.get(['vocabulary', 'progress', 'exercises'], (data) => {
        resolve({
          vocabulary: data.vocabulary || [],
          progress: Object.assign(createProgress(), data.progress || {}),
          exercises: data.exercises || []
        });
      });
    });
  }
  try {
    const stored = await idbGet('state');
    if (stored) {
      return {
        vocabulary: stored.vocabulary || [],
        progress: Object.assign(createProgress(), stored.progress || {}),
        exercises: stored.exercises || []
      };
    }
  } catch (e) {
    console.warn('IndexedDB read failed, falling back to localStorage', e);
  }
  try {
    const raw = localStorage.getItem('eb-state');
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        vocabulary: parsed.vocabulary || [],
        progress: Object.assign(createProgress(), parsed.progress || {}),
        exercises: parsed.exercises || []
      };
    }
  } catch (_) {}
  return emptyState();
}

export async function saveState(state) {
  const payload = {
    vocabulary: state.vocabulary || [],
    progress: state.progress || createProgress(),
    exercises: state.exercises || [],
    updatedAt: Date.now()
  };
  if (isExtension()) {
    return new Promise((resolve) => {
      chrome.storage.local.set({
        vocabulary: payload.vocabulary,
        progress: payload.progress,
        exercises: payload.exercises
      }, resolve);
    });
  }
  try { await idbSet('state', payload); } catch (e) { console.warn('IndexedDB write failed', e); }
  try { localStorage.setItem('eb-state', JSON.stringify(payload)); } catch (_) {}
}

export async function exportJSON(state) {
  return JSON.stringify({
    vocabulary: state.vocabulary || [],
    progress: state.progress || createProgress(),
    exercises: state.exercises || [],
    historyProgress: loadHistoryProgress(),
    exportedAt: new Date().toISOString(),
    version: 1
  }, null, 2);
}

export async function importJSON(jsonString) {
  const data = JSON.parse(jsonString);
  return {
    vocabulary: data.vocabulary || [],
    progress: Object.assign(createProgress(), data.progress || {}),
    exercises: data.exercises || [],
    historyProgress: data.historyProgress == null ? null : normalizeHistoryProgress(data.historyProgress)
  };
}
