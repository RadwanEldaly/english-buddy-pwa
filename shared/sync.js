/**
 * Sync layer – local-first with optional cloud backend (Supabase-ready later)
 */
import { loadState, saveState } from './storage.js';
import { createProgress } from './models.js';

const SYNC_META_KEY = 'eb-sync-meta';

export function getSyncMeta() {
  try { return JSON.parse(localStorage.getItem(SYNC_META_KEY) || '{}'); } catch { return {}; }
}
export function setSyncMeta(meta) {
  localStorage.setItem(SYNC_META_KEY, JSON.stringify(meta));
}

export function mergeStates(local, remote) {
  if (!remote) return local;
  if (!local) return remote;
  const byId = new Map();
  (local.vocabulary || []).forEach(w => byId.set(w.id, w));
  (remote.vocabulary || []).forEach(w => {
    const existing = byId.get(w.id);
    if (!existing || (w.created || 0) > (existing.created || 0) || (w.lastReviewed || 0) > (existing.lastReviewed || 0)) {
      byId.set(w.id, { ...existing, ...w });
    }
  });
  const lp = local.progress || createProgress();
  const rp = remote.progress || createProgress();
  const progress = {
    sessionsCompleted: Math.max(lp.sessionsCompleted || 0, rp.sessionsCompleted || 0),
    streak: Math.max(lp.streak || 0, rp.streak || 0),
    lastSessionDate: (lp.lastSessionDate || '') > (rp.lastSessionDate || '') ? lp.lastSessionDate : rp.lastSessionDate,
    pronunciationAttempts: Math.max(lp.pronunciationAttempts || 0, rp.pronunciationAttempts || 0),
    correctPronunciations: Math.max(lp.correctPronunciations || 0, rp.correctPronunciations || 0),
    lastSyncAt: Date.now()
  };
  const exMap = new Map();
  (local.exercises || []).forEach(e => exMap.set(e.id, e));
  (remote.exercises || []).forEach(e => { if (!exMap.has(e.id)) exMap.set(e.id, e); });
  return { vocabulary: Array.from(byId.values()), progress, exercises: Array.from(exMap.values()) };
}

export const cloudAdapter = {
  enabled: false,
  async pull(_userId) { return null; },
  async push(_userId, _state) { return { ok: false, reason: 'Cloud sync not configured' }; },
  async signIn() { return { error: 'Auth not configured' }; },
  async signUp() { return { error: 'Auth not configured' }; },
  async signOut() { return { ok: true }; },
  async getUser() { return null; }
};

export async function syncNow(userId) {
  if (!cloudAdapter.enabled || !userId) return { ok: false, reason: 'Sync disabled or not signed in' };
  const local = await loadState();
  const remote = await cloudAdapter.pull(userId);
  const merged = mergeStates(local, remote);
  await saveState(merged);
  const pushResult = await cloudAdapter.push(userId, merged);
  setSyncMeta({ lastSyncAt: Date.now(), userId });
  return { ok: true, merged, pushResult };
}
