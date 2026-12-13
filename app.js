/**
 * English Buddy PWA – main application (mobile-first)
 */
import { createWord, createProgress } from './shared/models.js';
import { loadState, saveState, exportJSON, importJSON } from './shared/storage.js';
import { saveHistoryProgress, resetHistoryProgress } from './shared/history/progress.js';
import { speakText, getSpeechRecognition, evaluatePronunciation, isSpeechRecognitionAvailable } from './shared/speech.js';
import { runTesseract, parseOcrToVocabulary, joinOcrText } from './shared/ocr.js';
import { pickSessionWords, updateStreak, applyPronunciationResult } from './shared/session.js';

(function () {
  'use strict';
  const state = {
    images: [], exerciseImages: [], vocabulary: [], progress: createProgress(), exercises: [],
    session: { words: [], index: 0 }, speaking: { words: [], index: 0 },
    listening: { words: [], index: 0 }, modalZoom: 1, deferredInstall: null
  };
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => document.querySelectorAll(s);
  const escapeHtml = (str) => !str ? '' : String(str).replace(/&/g,'&').replace(/</g,'<').replace(/>/g,'>').replace(/"/g,'"');

  function showView(name) {
    $$('.view').forEach(v => v.classList.remove('active'));
    $$('.nav-btn').forEach(b => b.classList.remove('active'));
    const view = $(`#view-${name}`);
    if (view) view.classList.add('active');
    const nav = $(`.nav-btn[data-view="${name}"]`);
    if (nav) nav.classList.add('active');
    if (['vocabulary','listening','exercises','progress'].includes(name)) {
      const more = $('.nav-btn[data-view="more"]');
      if (more) more.classList.add('active');
    }
    if (name === 'dashboard') renderDashboard();
    if (name === 'vocabulary') renderVocabulary();
    if (name === 'progress') renderProgress();
  }
  $$('.nav-btn').forEach(btn => btn.addEventListener('click', () => showView(btn.dataset.view)));
  $$('[data-goto]').forEach(btn => btn.addEventListener('click', () => showView(btn.dataset.goto)));

  $('#themeToggle')?.addEventListener('click', () => {
    const html = document.documentElement;
    const next = html.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    html.setAttribute('data-theme', next);
    localStorage.setItem('eb-theme', next);
  });
  const savedTheme = localStorage.getItem('eb-theme');
  if (savedTheme) document.documentElement.setAttribute('data-theme', savedTheme);

  function renderDashboard() {
    const hard = state.vocabulary.filter(w => w.hard).length;
    $('#dash-words').textContent = state.vocabulary.length;
    $('#dash-hard').textContent = hard;
    $('#dash-sessions').textContent = state.progress.sessionsCompleted || 0;
    $('#dash-streak').textContent = state.progress.streak || 0;
    const recent = state.vocabulary.slice(-8).reverse();
    const list = $('#recent-words-list');
    list.innerHTML = recent.length ? recent.map(w => `<span class="chip">${escapeHtml(w.word)}</span>`).join('') : '<span class="muted small">No words yet. Upload a page.</span>';
  }

  const uploadZone = $('#uploadZone');
  const fileInput = $('#fileInput');
  const cameraInput = $('#cameraInput');
  uploadZone.addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    fileInput.click();
  });
  $('#pickGalleryBtn')?.addEventListener('click', (e) => { e.stopPropagation(); fileInput.click(); });
  $('#takePhotoBtn')?.addEventListener('click', (e) => { e.stopPropagation(); cameraInput?.click(); });
  uploadZone.addEventListener('dragover', e => { e.preventDefault(); uploadZone.classList.add('dragover'); });
  uploadZone.addEventListener('dragleave', () => uploadZone.classList.remove('dragover'));
  uploadZone.addEventListener('drop', e => { e.preventDefault(); uploadZone.classList.remove('dragover'); handleFiles(e.dataTransfer.files, 'vocab'); });
  fileInput.addEventListener('change', () => { handleFiles(fileInput.files, 'vocab'); fileInput.value = ''; });
  cameraInput?.addEventListener('change', () => { handleFiles(cameraInput.files, 'vocab'); cameraInput.value = ''; });

  function handleFiles(fileList, type) {
    const files = Array.from(fileList).filter(f => {
      if (f.type && f.type.startsWith('image/')) return true;
      return /\.(jpe?g|png|webp|gif|bmp|heic|heif|tiff?|avif|svg)$/i.test(f.name || '');
    });
    files.forEach(file => {
      const id = Date.now() + Math.random().toString(36).slice(2, 7);
      const url = URL.createObjectURL(file);
      const item = { id, file, url, name: file.name };
      if (type === 'vocab') state.images.push(item); else state.exerciseImages.push(item);
    });
    renderPreviews(type);
  }

  function renderPreviews(type) {
    const container = type === 'vocab' ? $('#imagePreviews') : $('#exercisePreviews');
    const images = type === 'vocab' ? state.images : state.exerciseImages;
    const runBtn = type === 'vocab' ? $('#runOcrBtn') : $('#runExerciseOcrBtn');
    const clearBtn = type === 'vocab' ? $('#clearImagesBtn') : null;
    container.innerHTML = images.map(img => `<div class="preview-item" data-id="${img.id}"><img src="${img.url}" alt="" /><button class="remove" data-id="${img.id}">×</button></div>`).join('');
    container.querySelectorAll('.preview-item').forEach(el => {
      el.addEventListener('click', e => { if (e.target.classList.contains('remove')) return; openModal(images.find(i => i.id === el.dataset.id).url); });
    });
    container.querySelectorAll('.remove').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        if (type === 'vocab') state.images = state.images.filter(i => i.id !== btn.dataset.id);
        else state.exerciseImages = state.exerciseImages.filter(i => i.id !== btn.dataset.id);
        renderPreviews(type);
      });
    });
    runBtn.disabled = images.length === 0;
    if (clearBtn) clearBtn.disabled = images.length === 0;
  }

  $('#clearImagesBtn')?.addEventListener('click', () => {
    state.images.forEach(i => URL.revokeObjectURL(i.url));
    state.images = [];
    renderPreviews('vocab');
    $('#ocrResultsCard').hidden = true;
    $('#ocrStatus').textContent = '';
  });

  function openModal(url) {
    $('#modalImg').src = url;
    state.modalZoom = 1;
    $('#modalImg').style.transform = 'scale(1)';
    $('#imgModal').classList.add('open');
  }
  $('#closeModal')?.addEventListener('click', () => $('#imgModal').classList.remove('open'));
  $('#imgModal')?.addEventListener('click', e => { if (e.target.id === 'imgModal') $('#imgModal').classList.remove('open'); });
  $('#zoomIn')?.addEventListener('click', () => { state.modalZoom = Math.min(3, state.modalZoom + 0.25); $('#modalImg').style.transform = `scale(${state.modalZoom})`; });
  $('#zoomOut')?.addEventListener('click', () => { state.modalZoom = Math.max(0.5, state.modalZoom - 0.25); $('#modalImg').style.transform = `scale(${state.modalZoom})`; });
  $('#zoomReset')?.addEventListener('click', () => { state.modalZoom = 1; $('#modalImg').style.transform = 'scale(1)'; });

  async function doOcr(images, statusEl) {
    statusEl.textContent = 'Starting OCR… (first run may download language data)';
    statusEl.className = 'status-msg';
    const results = [];
    for (let i = 0; i < images.length; i++) {
      statusEl.textContent = `Processing image ${i + 1}/${images.length}…`;
      try {
        const data = await runTesseract(images[i].file, {
          workerPath: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js',
          corePath: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1/tesseract-core.wasm.js',
          logger: (m) => { if (m.status === 'recognizing text') statusEl.textContent = `Recognizing… ${Math.round((m.progress || 0) * 100)}%`; }
        });
        results.push({ text: data.text, confidence: data.confidence, words: data.words });
      } catch (err) {
        console.error(err);
        results.push({ text: '', error: err.message });
        statusEl.textContent = 'OCR error: ' + err.message;
        statusEl.className = 'status-msg error';
      }
    }
    statusEl.textContent = 'OCR complete. Review below.';
    statusEl.className = 'status-msg success';
    return results;
  }

  $('#runOcrBtn')?.addEventListener('click', async () => {
    const results = await doOcr(state.images, $('#ocrStatus'));
    const extracted = parseOcrToVocabulary(results);
    const raw = joinOcrText(results);
    const rawEl = $('#ocrRawText');
    if (rawEl) {
      rawEl.textContent = raw || '(empty)';
      rawEl.parentElement.hidden = false;
    }
    renderOcrResults(extracted);
    $('#ocrResultsCard').hidden = false;
    window._lastExtracted = extracted;
    if (!extracted.length && raw && !/no text recognized/i.test(raw)) {
      $('#ocrStatus').textContent = 'OCR read text, but no clear word list. Review raw text below and add words manually.';
      $('#ocrStatus').className = 'status-msg';
    } else if (!extracted.length) {
      $('#ocrStatus').textContent = 'Could not read clear text. Try a clearer, brighter photo of the page.';
      $('#ocrStatus').className = 'status-msg error';
    } else {
      $('#ocrStatus').textContent = `Found ${extracted.length} candidate word(s). Review and save.`;
      $('#ocrStatus').className = 'status-msg success';
    }
  });

  function renderOcrResults(items) {
    const container = $('#ocrResults');
    if (!items.length) {
      container.innerHTML = '<p class="muted">No structured vocabulary detected. Check <b>OCR raw text</b> below — you can still type words manually in a new row.</p><button type="button" class="btn secondary" id="addEmptyRowBtn" style="margin-top:8px">+ Add word manually</button>';
      setTimeout(() => $('#addEmptyRowBtn')?.addEventListener('click', () => {
        items.push({ word: '', meaning: '', example: '', uncertain: true });
        renderOcrResults(items);
        window._lastExtracted = items;
      }), 0);
      return;
    }
    container.innerHTML = items.map((it, idx) => `
      <div class="ocr-word-row" data-idx="${idx}">
        <input type="text" class="ocr-en" value="${escapeHtml(it.word)}" placeholder="English" style="width:120px" />
        <input type="text" class="ocr-ar" value="${escapeHtml(it.meaning)}" placeholder="Arabic" style="width:120px;direction:rtl" />
        <input type="text" class="ocr-ex" value="${escapeHtml(it.example||'')}" placeholder="Example" style="flex:1;min-width:100px" />
        ${it.uncertain ? '<span class="uncertain-tag">uncertain</span>' : ''}
        <button type="button" class="ocr-remove" data-idx="${idx}">✕</button>
      </div>`).join('');
    container.querySelectorAll('.ocr-remove').forEach(btn => {
      btn.addEventListener('click', () => { items.splice(+btn.dataset.idx, 1); renderOcrResults(items); window._lastExtracted = items; });
    });
  }

  $('#saveVocabBtn')?.addEventListener('click', async () => {
    const rows = $$('#ocrResults .ocr-word-row');
    let added = 0;
    rows.forEach(row => {
      const word = row.querySelector('.ocr-en').value.trim();
      const meaning = row.querySelector('.ocr-ar').value.trim();
      const example = row.querySelector('.ocr-ex').value.trim();
      if (!word) return;
      if (state.vocabulary.some(v => v.word.toLowerCase() === word.toLowerCase())) return;
      state.vocabulary.push(createWord({ word, meaning, example, uncertain: !!row.querySelector('.uncertain-tag'), source: 'ocr' }));
      added++;
    });
    await saveState(state);
    $('#ocrStatus').textContent = `Saved ${added} words.`;
    $('#ocrStatus').className = 'status-msg success';
    renderDashboard();
  });

  function renderVocabulary() {
    const q = ($('#vocabSearch')?.value || '').toLowerCase();
    const filter = $('#vocabFilter')?.value || 'all';
    let list = state.vocabulary.slice().reverse();
    if (q) list = list.filter(w => w.word.toLowerCase().includes(q) || (w.meaning || '').includes(q));
    if (filter === 'hard') list = list.filter(w => w.hard);
    if (filter === 'new') list = list.filter(w => w.status === 'new');
    if (filter === 'learned') list = list.filter(w => w.status === 'learned');
    const container = $('#vocabList');
    if (!list.length) { container.innerHTML = '<p class="muted">No words yet.</p>'; return; }
    container.innerHTML = list.map(w => `
      <div class="vocab-item ${w.hard?'hard':''}" data-id="${w.id}">
        <div><div class="word">${escapeHtml(w.word)}</div><div class="ar">${escapeHtml(w.meaning||'—')}</div>
        ${w.example ? `<div class="example">${escapeHtml(w.example)}</div>` : ''}<div class="meta">${w.status}${w.hard?' · difficult':''}</div></div>
        <div class="actions"><button data-action="speak">🔊</button><button data-action="hard">${w.hard?'★':'☆'}</button><button data-action="delete">🗑</button></div>
      </div>`).join('');
    container.querySelectorAll('[data-action]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.closest('.vocab-item').dataset.id;
        const item = state.vocabulary.find(v => v.id === id);
        if (!item) return;
        if (btn.dataset.action === 'speak') speakText(item.word);
        if (btn.dataset.action === 'hard') { item.hard = !item.hard; await saveState(state); renderVocabulary(); }
        if (btn.dataset.action === 'delete') { state.vocabulary = state.vocabulary.filter(v => v.id !== id); await saveState(state); renderVocabulary(); }
      });
    });
  }
  $('#vocabSearch')?.addEventListener('input', renderVocabulary);
  $('#vocabFilter')?.addEventListener('change', renderVocabulary);

  function renderSessionCard() {
    const w = state.session.words[state.session.index];
    if (!w) return;
    $('#sessionCard').innerHTML = `<div class="big-word">${escapeHtml(w.word)}</div><div class="ar-meaning">${escapeHtml(w.meaning||'—')}</div>
      ${w.example ? `<div class="example">“${escapeHtml(w.example)}”</div>` : ''}
      <button class="btn secondary" id="sessionSpeakBtn" style="margin-top:12px;width:auto">🔊 Hear</button>`;
    $('#sessionSpeakBtn')?.addEventListener('click', () => speakText(w.word));
    const total = state.session.words.length, cur = state.session.index + 1;
    $('#sessionCounter').textContent = `${cur} / ${total}`;
    $('#sessionBar').style.width = `${(cur/total)*100}%`;
  }
  $('#startSessionBtn')?.addEventListener('click', () => {
    if (!state.vocabulary.length) { alert('Add vocabulary first.'); return; }
    state.session.words = pickSessionWords(state.vocabulary, 5);
    state.session.index = 0;
    $('#sessionSetup').hidden = true; $('#sessionDone').hidden = true; $('#sessionActive').hidden = false;
    renderSessionCard();
  });
  $('#sessionNextBtn')?.addEventListener('click', async () => {
    const w = state.session.words[state.session.index];
    if (w) { w.attempts = (w.attempts||0)+1; if (w.status === 'new') w.status = 'learning'; }
    if (state.session.index >= state.session.words.length - 1) {
      state.progress = updateStreak(state.progress);
      await saveState(state);
      $('#sessionActive').hidden = true; $('#sessionDone').hidden = false;
      $('#sessionSummary').textContent = `Reviewed ${state.session.words.length} words. Streak: ${state.progress.streak}`;
    } else { state.session.index++; renderSessionCard(); await saveState(state); }
  });
  $('#sessionPrevBtn')?.addEventListener('click', () => { if (state.session.index > 0) { state.session.index--; renderSessionCard(); } });
  $('#sessionAgainBtn')?.addEventListener('click', () => { $('#sessionDone').hidden = true; $('#sessionSetup').hidden = false; });

  function renderSpeakCard() {
    const w = state.speaking.words[state.speaking.index];
    if (!w) { $('#speakWordArea').innerHTML = '<p class="muted">No words.</p>'; return; }
    $('#speakWordArea').innerHTML = `<div class="big-word">${escapeHtml(w.word)}</div><div class="ar-meaning">${escapeHtml(w.meaning||'')}</div><p class="muted small">Listen, then press Record</p>`;
    $('#speakPlayBtn').disabled = false; $('#speakRecordBtn').disabled = false; $('#speakNextBtn').disabled = false;
    $('#speakFeedback').textContent = ''; $('#speakFeedback').className = 'feedback';
  }
  $('#speakStartSetBtn')?.addEventListener('click', () => {
    if (!state.vocabulary.length) { alert('Add vocabulary first.'); return; }
    if (!isSpeechRecognitionAvailable()) $('#speakStatus').textContent = 'Speech recognition not available. Use Chrome.';
    state.speaking.words = pickSessionWords(state.vocabulary, 5); state.speaking.index = 0; renderSpeakCard();
  });
  $('#speakPlayBtn')?.addEventListener('click', () => { const w = state.speaking.words[state.speaking.index]; if (w) speakText(w.word); });
  $('#speakRecordBtn')?.addEventListener('click', () => {
    const rec = getSpeechRecognition();
    if (!rec) { $('#speakFeedback').textContent = 'Speech recognition unavailable.'; $('#speakFeedback').className = 'feedback info'; return; }
    const w = state.speaking.words[state.speaking.index]; if (!w) return;
    $('#speakFeedback').textContent = 'Listening…'; $('#speakFeedback').className = 'feedback info'; $('#speakRecordBtn').disabled = true;
    rec.onresult = async (event) => {
      const transcript = event.results[0][0].transcript;
      const evaluation = evaluatePronunciation(w.word, transcript);
      applyPronunciationResult(w, state.progress, evaluation);
      await saveState(state);
      $('#speakFeedback').textContent = evaluation.feedback + (transcript ? ` (heard: “${transcript}”)` : '');
      $('#speakFeedback').className = evaluation.score >= 0.85 ? 'feedback good' : 'feedback bad';
      $('#speakRecordBtn').disabled = false;
    };
    rec.onerror = (e) => {
      let msg = e.error === 'not-allowed' ? 'Microphone permission denied.' : (e.error === 'no-speech' ? 'No speech detected.' : (e.error || 'error'));
      $('#speakFeedback').textContent = msg; $('#speakFeedback').className = 'feedback bad'; $('#speakRecordBtn').disabled = false;
    };
    rec.onend = () => { $('#speakRecordBtn').disabled = false; };
    try { rec.start(); } catch (err) { $('#speakFeedback').textContent = 'Mic error: ' + err.message; $('#speakFeedback').className = 'feedback bad'; $('#speakRecordBtn').disabled = false; }
  });
  $('#speakNextBtn')?.addEventListener('click', () => {
    if (state.speaking.index < state.speaking.words.length - 1) { state.speaking.index++; renderSpeakCard(); }
    else { $('#speakWordArea').innerHTML = '<p class="muted">Set complete.</p>'; $('#speakPlayBtn').disabled = true; $('#speakRecordBtn').disabled = true; $('#speakNextBtn').disabled = true; }
  });

  function renderListenCard() {
    $('#listenAnswer').hidden = true;
    const w = state.listening.words[state.listening.index];
    if (!w) { $('#listenArea').innerHTML = '<p class="muted">No words.</p>'; return; }
    $('#listenArea').innerHTML = `<p class="muted">Audio only – understand before revealing</p><div style="font-size:40px;margin:12px 0">🎧</div>`;
    $('#listenPlayBtn').disabled = false; $('#listenRevealBtn').disabled = false; $('#listenNextBtn').disabled = false;
  }
  $('#listenStartSetBtn')?.addEventListener('click', () => {
    if (!state.vocabulary.length) { alert('Add vocabulary first.'); return; }
    state.listening.words = pickSessionWords(state.vocabulary, 5); state.listening.index = 0; renderListenCard();
  });
  $('#playbackSpeed')?.addEventListener('input', e => { $('#speedLabel').textContent = e.target.value + '×'; });
  $('#listenPlayBtn')?.addEventListener('click', () => {
    const w = state.listening.words[state.listening.index];
    if (w) speakText(w.word, parseFloat($('#playbackSpeed').value) || 1);
  });
  $('#listenRevealBtn')?.addEventListener('click', () => {
    const w = state.listening.words[state.listening.index]; if (!w) return;
    $('#listenAnswer').hidden = false;
    $('#listenAnswer').innerHTML = `<div class="big-word" style="font-size:22px">${escapeHtml(w.word)}</div><div class="ar-meaning">${escapeHtml(w.meaning||'—')}</div>`;
  });
  $('#listenNextBtn')?.addEventListener('click', () => {
    if (state.listening.index < state.listening.words.length - 1) { state.listening.index++; renderListenCard(); }
    else { $('#listenArea').innerHTML = '<p class="muted">Listening set complete.</p>'; $('#listenPlayBtn').disabled = true; $('#listenRevealBtn').disabled = true; $('#listenNextBtn').disabled = true; $('#listenAnswer').hidden = true; }
  });

  const exZone = $('#exerciseUploadZone');
  const exInput = $('#exerciseFileInput');
  const exCam = $('#exerciseCameraInput');
  exZone?.addEventListener('click', (e) => { if (e.target.closest('button')) return; exInput?.click(); });
  $('#exGalleryBtn')?.addEventListener('click', (e) => { e.stopPropagation(); exInput?.click(); });
  $('#exCameraBtn')?.addEventListener('click', (e) => { e.stopPropagation(); exCam?.click(); });
  exInput?.addEventListener('change', () => { handleFiles(exInput.files, 'exercise'); exInput.value = ''; });
  exCam?.addEventListener('change', () => { handleFiles(exCam.files, 'exercise'); exCam.value = ''; });
  $('#runExerciseOcrBtn')?.addEventListener('click', async () => {
    const results = await doOcr(state.exerciseImages, $('#exerciseStatus'));
    $('#exerciseText').textContent = results.map(r => r.text || '').join('\n\n---\n\n') || '(No text)';
    $('#exerciseResultCard').hidden = false;
  });
  $('#saveExerciseBtn')?.addEventListener('click', async () => {
    state.exercises.push({ id: Date.now(), text: $('#exerciseText').textContent, answers: $('#myAnswers').value, date: new Date().toISOString() });
    await saveState(state);
    $('#exerciseStatus').textContent = 'Saved locally.'; $('#exerciseStatus').className = 'status-msg success';
  });

  function renderProgress() {
    const hard = state.vocabulary.filter(w => w.hard);
    $('#prog-words').textContent = state.vocabulary.length;
    $('#prog-hard').textContent = hard.length;
    $('#prog-sessions').textContent = state.progress.sessionsCompleted || 0;
    $('#prog-pron').textContent = state.progress.pronunciationAttempts || 0;
    $('#hardWordsList').innerHTML = hard.length ? hard.map(w => `<span class="chip">${escapeHtml(w.word)}</span>`).join('') : '<span class="muted small">None yet.</span>';
  }
  $('#exportDataBtn')?.addEventListener('click', async () => {
    const json = await exportJSON(state);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    a.download = 'english-buddy-export.json'; a.click();
  });
  $('#importDataBtn')?.addEventListener('click', () => $('#importFile').click());
  $('#importFile')?.addEventListener('change', async () => {
    const file = $('#importFile').files[0]; if (!file) return;
    try {
      const imported = await importJSON(await file.text());
      imported.vocabulary.forEach(w => { if (!state.vocabulary.some(v => v.id === w.id || v.word.toLowerCase() === w.word.toLowerCase())) state.vocabulary.push(w); });
      state.progress = Object.assign(state.progress, imported.progress || {});
      state.exercises = [...(state.exercises||[]), ...(imported.exercises||[])];
      if (imported.historyProgress) saveHistoryProgress(imported.historyProgress);
      await saveState(state); alert('Import complete.'); renderDashboard();
    } catch (e) { alert('Import failed: ' + e.message); }
  });
  $('#resetDataBtn')?.addEventListener('click', async () => {
    if (!confirm('Delete all data on this device?')) return;
    state.vocabulary = []; state.progress = createProgress(); state.exercises = [];
    resetHistoryProgress();
    await saveState(state); renderProgress(); renderDashboard();
  });

  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); state.deferredInstall = e; $('#installCard').hidden = false; });
  $('#installBtn')?.addEventListener('click', async () => {
    if (!state.deferredInstall) return;
    state.deferredInstall.prompt();
    const { outcome } = await state.deferredInstall.userChoice;
    if (outcome === 'accepted') $('#installCard').hidden = true;
    state.deferredInstall = null;
  });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(err => console.warn('SW register failed', err));
  }

  async function init() {
    const data = await loadState();
    state.vocabulary = data.vocabulary;
    state.progress = data.progress;
    state.exercises = data.exercises || [];
    if (window.speechSynthesis) {
      window.speechSynthesis.getVoices();
      window.speechSynthesis.onvoiceschanged = () => window.speechSynthesis.getVoices();
    }
    setTimeout(() => {
      $('#splash')?.classList.add('hide');
      $('#app').hidden = false;
      setTimeout(() => $('#splash')?.remove(), 400);
    }, 500);
    showView('dashboard');
  }
  init();
})();
