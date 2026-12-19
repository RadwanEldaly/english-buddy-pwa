/**
 * History Study mode UI controller (Arabic RTL)
 */
import { CURRICULUM_META, SOURCES, UNITS, findLesson, allLessons } from './shared/history/curriculum.js';
import {
  loadHistoryProgress, getLessonState, setLessonStep,
  recordAnswer, markLessonComplete, scheduleFlashcard, dueFlashcards, completionStats
} from './shared/history/progress.js';
import { findTutorMatches } from './shared/history/tutor.js';

export function initHistoryMode(root) {
  let progress = loadHistoryProgress();
  let view = 'hub';
  let currentLessonId = null;
  let stepIndex = 0;
  let flashQueue = [];
  let flashIdx = 0;
  const lessons = allLessons();

  function el(html) {
    const d = document.createElement('div');
    d.innerHTML = html.trim();
    return d.firstChild;
  }

  function render() {
    progress = loadHistoryProgress();
    root.setAttribute('dir', 'rtl');
    root.lang = 'ar';
    if (view === 'hub') renderHub();
    else if (view === 'sources') renderSources();
    else if (view === 'mindmap') renderMindmap();
    else if (view === 'tutor') renderTutor();
    else if (view === 'lesson') renderLesson();
    else if (view === 'flash') renderFlash();
    else if (view === 'revise') renderRevise();
  }

  function renderHub() {
    const stats = completionStats(progress, lessons);
    const resume = progress.resume;
    let resumeHtml = '';
    if (resume && resume.lessonId) {
      const found = findLesson(resume.lessonId);
      if (found) resumeHtml = '<button class="btn primary full" data-act="resume">▶ متابعة: ' + found.lesson.title + '</button>';
    }
    const unitsHtml = UNITS.map((u) => {
      const done = u.lessons.filter((l) => getLessonState(progress, l.id).status === 'completed').length;
      return '<div class="card hist-unit"><div class="hist-unit-head"><h3>' + u.title + '</h3><span class="muted small">الجزء ' + u.part + ' · ' + done + '/' + u.lessons.length + '</span></div><div class="hist-lessons">' +
        u.lessons.map((l) => {
          const st = getLessonState(progress, l.id);
          const badge = st.status === 'completed' ? '✓' : st.status === 'in_progress' ? '…' : '○';
          return '<button class="hist-lesson-btn" data-lesson="' + l.id + '"><span class="badge">' + badge + '</span> ' + l.title + '</button>';
        }).join('') + '</div></div>';
    }).join('');
    root.innerHTML = '<header class="view-header"><h1>دراسة التاريخ</h1><button class="icon-btn" data-act="to-english" title="English">EN</button></header>' +
      '<div class="card"><p class="muted small">' + CURRICULUM_META.grade + ' · ' + CURRICULUM_META.system + ' · ' + CURRICULUM_META.year + '</p>' +
      '<div class="progress-bar" style="margin:10px 0"><div style="width:' + stats.pct + '%"></div></div>' +
      '<p class="small">' + stats.done + ' / ' + stats.total + ' درس مكتمل (' + stats.pct + '%)</p>' + resumeHtml +
      '<div class="btn-col" style="margin-top:10px">' +
      '<button class="btn secondary" data-act="sources">📚 المصادر الرسمية والمراجع</button>' +
      '<button class="btn secondary" data-act="mindmap">🗺️ خريطة الدروس</button>' +
      '<button class="btn secondary" data-act="tutor">🧭 مرشد الدراسة المحلي</button>' +
      '<button class="btn secondary" data-act="flash">🃏 بطاقات المراجعة</button>' +
      '<button class="btn secondary" data-act="revise">🔁 مراجعة سريعة</button></div></div>' +
      '<p class="muted small" style="margin:8px 12px">شرح تفاعلي خطوة بخطوة — ليس نسخة حرفية من كتاب الوزارة.</p>' + unitsHtml;
    bindHub();
  }

  function bindHub() {
    root.querySelector('[data-act="to-english"]')?.addEventListener('click', () => {
      window.dispatchEvent(new CustomEvent('eb-mode', { detail: 'gate' }));
    });
    root.querySelector('[data-act="sources"]')?.addEventListener('click', () => { view = 'sources'; render(); });
    root.querySelector('[data-act="mindmap"]')?.addEventListener('click', () => { view = 'mindmap'; render(); });
    root.querySelector('[data-act="tutor"]')?.addEventListener('click', () => { view = 'tutor'; render(); });
    root.querySelector('[data-act="flash"]')?.addEventListener('click', () => startFlash());
    root.querySelector('[data-act="revise"]')?.addEventListener('click', () => { view = 'revise'; render(); });
    root.querySelector('[data-act="resume"]')?.addEventListener('click', () => {
      if (progress.resume) openLesson(progress.resume.lessonId, progress.resume.stepIndex || 0);
    });
    root.querySelectorAll('[data-lesson]').forEach((btn) => {
      btn.addEventListener('click', () => openLesson(btn.dataset.lesson, 0));
    });
  }

  function renderSources() {
    root.innerHTML = '<header class="view-header"><button class="icon-btn" data-act="back">→</button><h1>المصادر</h1></header>' +
      '<div class="card"><p class="small">' + CURRICULUM_META.notes.join(' ') + '</p></div>' +
      SOURCES.map((s) => '<div class="card"><div class="hist-source-type">' + s.type + '</div><h3 style="font-size:15px;margin:4px 0">' + s.name + '</h3><p class="muted small">' + (s.note || '') + '</p><a class="btn secondary full" href="' + s.url + '" target="_blank" rel="noopener">فتح الرابط</a></div>').join('') +
      '<div class="card"><button class="btn primary full" data-act="refresh-note">تحديث قائمة المصادر</button><p class="muted small" id="srcNote" style="margin-top:8px"></p></div>';
    root.querySelector('[data-act="back"]')?.addEventListener('click', () => { view = 'hub'; render(); });
    root.querySelector('[data-act="refresh-note"]')?.addEventListener('click', () => {
      root.querySelector('#srcNote').textContent = 'القائمة مبنية على إعلانات الوزارة لعام 2026/2027. للتحميل الرسمي: المكتبة الإلكترونية.';
    });
  }

  function renderMindmap() {
    const parts = [...new Set(UNITS.map((unit) => unit.part))];
    const branches = parts.map((part) => {
      const units = UNITS.filter((unit) => unit.part === part);
      return '<section class="hist-map-part"><h2>الجزء ' + part + '</h2>' +
        units.map((unit) => '<div class="hist-map-unit"><h3>' + unit.title + '</h3><div class="hist-map-lessons">' +
          unit.lessons.map((lesson) => '<button class="hist-map-lesson" data-lesson="' + lesson.id + '">' + lesson.title + '</button>').join('') +
          '</div></div>').join('') + '</section>';
    }).join('');
    root.innerHTML = '<header class="view-header"><button class="icon-btn" data-act="back">→</button><h1>خريطة الدروس</h1></header>' +
      '<div class="hist-mindmap"><div class="hist-map-root">منهج التاريخ<span>' + UNITS.length + ' وحدات · ' + lessons.length + ' درس في التطبيق</span></div>' +
      branches + '</div>';
    root.querySelector('[data-act="back"]')?.addEventListener('click', () => { view = 'hub'; render(); });
    root.querySelectorAll('[data-lesson]').forEach((btn) => {
      btn.addEventListener('click', () => openLesson(btn.dataset.lesson, 0));
    });
  }

  function renderTutor() {
    root.innerHTML = '<header class="view-header"><button class="icon-btn" data-act="back">→</button><h1>مرشد الدراسة المحلي</h1></header>' +
      '<form class="card" id="tutorForm"><label for="tutorQuestion">اكتب موضوعًا أو سؤالًا للبحث في شروح التطبيق</label>' +
      '<input class="input" id="tutorQuestion" maxlength="240" autocomplete="off" required />' +
      '<button class="btn primary full" type="submit" style="margin-top:10px">ابحث في الدروس</button>' +
      '<p class="muted small" style="margin-top:10px">يبحث محليًا في محتوى التطبيق فقط، ولا يولّد إجابات. الشروح ليست نصًا رسميًا؛ راجع الكتاب الوزاري.</p></form>' +
      '<div id="tutorResults" aria-live="polite"></div>';
    root.querySelector('[data-act="back"]')?.addEventListener('click', () => { view = 'hub'; render(); });
    root.querySelector('#tutorForm')?.addEventListener('submit', (event) => {
      event.preventDefault();
      showTutorResults(root.querySelector('#tutorQuestion').value);
    });
  }

  function showTutorResults(query) {
    const results = findTutorMatches(query);
    const sourceLinks = SOURCES
      .filter((source) => ['moe-library', 'moe-history-part1', 'moe-history-part2'].includes(source.id))
      .map((source) => '<a class="btn secondary full" href="' + source.url + '" target="_blank" rel="noopener">' + source.name + '</a>')
      .join('');
    const resultHtml = results.length
      ? results.map((result) => '<article class="card hist-tutor-result"><p class="muted small">' + result.unitTitle + '</p><h2>' + result.title + '</h2>' +
        result.excerpts.map((excerpt) => '<p>' + excerpt + '</p>').join('') +
        '<button class="btn primary full" data-lesson="' + result.lessonId + '">افتح الدرس</button></article>').join('')
      : '<div class="card"><p>لم أجد تطابقًا في شروح التطبيق. راجع الكتاب الرسمي أو جرّب كلمات أخرى.</p></div>';
    root.querySelector('#tutorResults').innerHTML = resultHtml +
      '<div class="card hist-tutor-sources"><h2>المصدر الرسمي</h2>' + sourceLinks + '</div>';
    root.querySelectorAll('[data-lesson]').forEach((btn) => {
      btn.addEventListener('click', () => openLesson(btn.dataset.lesson, 0));
    });
  }

  function openLesson(lessonId, startStep) {
    currentLessonId = lessonId;
    stepIndex = startStep || 0;
    view = 'lesson';
    render();
  }

  function renderLesson() {
    const found = findLesson(currentLessonId);
    if (!found) { view = 'hub'; render(); return; }
    const { unit, lesson } = found;
    const steps = lesson.steps || [];
    if (stepIndex >= steps.length) {
      progress = markLessonComplete(progress, lesson.id);
      root.innerHTML = '<header class="view-header"><h1>أحسنت 🎉</h1></header><div class="card"><p>أكملت: <strong>' + lesson.title + '</strong></p><button class="btn primary full" data-act="hub">العودة</button><button class="btn secondary full" data-act="flash-lesson" style="margin-top:8px">بطاقات الدرس</button></div>';
      root.querySelector('[data-act="hub"]')?.addEventListener('click', () => { view = 'hub'; render(); });
      root.querySelector('[data-act="flash-lesson"]')?.addEventListener('click', () => startFlash(lesson.id));
      return;
    }
    const step = steps[stepIndex];
    progress = setLessonStep(progress, lesson.id, stepIndex);
    const pct = Math.round(((stepIndex + 1) / steps.length) * 100);
    let body = '';
    if (step.type === 'explain') {
      body = '<h2 style="font-size:17px;margin-bottom:8px">' + step.title + '</h2><p style="line-height:1.7;font-size:15px">' + step.body + '</p><button class="btn primary full" data-act="next" style="margin-top:16px">التالي</button>';
    } else {
      body = '<h2 style="font-size:17px;margin-bottom:12px">' + step.question + '</h2><div class="btn-col" id="quizOpts">' +
        step.options.map((o, i) => '<button class="btn secondary quiz-opt" data-i="' + i + '">' + o + '</button>').join('') +
        '</div><div id="quizFb" class="feedback" style="margin-top:12px"></div>';
    }
    root.innerHTML = '<header class="view-header"><button class="icon-btn" data-act="back">→</button><h1 style="font-size:15px">' + lesson.title + '</h1></header>' +
      '<div class="card"><p class="muted small">' + unit.title + ' · خطوة ' + (stepIndex + 1) + ' / ' + steps.length + '</p><div class="progress-bar"><div style="width:' + pct + '%"></div></div></div><div class="card">' + body + '</div>';
    root.querySelector('[data-act="back"]')?.addEventListener('click', () => { view = 'hub'; render(); });
    root.querySelector('[data-act="next"]')?.addEventListener('click', () => { stepIndex++; render(); });
    let answerRecorded = false;
    root.querySelectorAll('.quiz-opt').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (answerRecorded) return;
        answerRecorded = true;
        const i = +btn.dataset.i;
        const ok = i === step.answer;
        progress = recordAnswer(progress, lesson.id, ok);
        const fb = root.querySelector('#quizFb');
        fb.textContent = (ok ? '✓ صحيح. ' : '✗ خطأ. ') + (step.explain || '');
        fb.className = 'feedback ' + (ok ? 'good' : 'bad');
        root.querySelectorAll('.quiz-opt').forEach((b) => { b.disabled = true; });
        const next = el('<button class="btn primary full" data-act="next" style="margin-top:12px">متابعة</button>');
        root.querySelector('.card:last-child')?.appendChild(next);
        next.addEventListener('click', () => { stepIndex++; render(); });
      });
    });
  }

  function collectCards(filterLessonId) {
    const cards = [];
    UNITS.forEach((u) => {
      u.lessons.forEach((l) => {
        if (filterLessonId && l.id !== filterLessonId) return;
        (l.flashcards || []).forEach((fc, i) => {
          cards.push({ id: l.id + '-fc-' + i, front: fc.front, back: fc.back, lessonId: l.id });
        });
      });
    });
    return cards;
  }

  function startFlash(lessonId) {
    const all = collectCards(lessonId);
    flashQueue = dueFlashcards(progress, all);
    if (!flashQueue.length) flashQueue = all.slice(0, 12);
    flashIdx = 0;
    view = 'flash';
    render();
  }

  function renderFlash() {
    if (!flashQueue.length || flashIdx >= flashQueue.length) {
      root.innerHTML = '<header class="view-header"><h1>البطاقات</h1></header><div class="card"><p>انتهت المجموعة.</p><button class="btn primary full" data-act="hub">رجوع</button></div>';
      root.querySelector('[data-act="hub"]')?.addEventListener('click', () => { view = 'hub'; render(); });
      return;
    }
    const c = flashQueue[flashIdx];
    root.innerHTML = '<header class="view-header"><button class="icon-btn" data-act="back">→</button><h1>بطاقة ' + (flashIdx + 1) + '/' + flashQueue.length + '</h1></header>' +
      '<div class="card session-word-card" id="flashCard"><div class="big-word" style="font-size:22px">' + c.front + '</div><p class="muted small">اضغط لإظهار الخلف</p></div>' +
      '<div class="btn-col" id="flashActions" hidden><button class="btn secondary" data-q="0">نسيت</button><button class="btn secondary" data-q="1">صعب</button><button class="btn primary" data-q="2">سهل</button></div>';
    root.querySelector('[data-act="back"]')?.addEventListener('click', () => { view = 'hub'; render(); });
    root.querySelector('#flashCard').addEventListener('click', () => {
      root.querySelector('#flashCard').innerHTML = '<div class="big-word" style="font-size:20px">' + c.back + '</div>';
      root.querySelector('#flashActions').hidden = false;
    });
    root.querySelectorAll('[data-q]').forEach((btn) => {
      btn.addEventListener('click', () => {
        progress = scheduleFlashcard(progress, c.id, +btn.dataset.q);
        flashIdx++;
        render();
      });
    });
  }

  function renderRevise() {
    const weak = lessons.filter((l) => {
      const st = getLessonState(progress, l.id);
      return st.wrong > st.correct || st.status === 'in_progress';
    }).slice(0, 5);
    root.innerHTML = '<header class="view-header"><button class="icon-btn" data-act="back">→</button><h1>مراجعة</h1></header>' +
      '<div class="card"><p class="small">دروس للعودة إليها:</p>' +
      (weak.length ? weak.map((l) => '<button class="btn secondary full hist-lesson-btn" data-lesson="' + l.id + '" style="margin-top:6px">' + l.title + '</button>').join('') : '<p class="muted">ابدأ درسًا أولًا</p>') +
      '</div><div class="card"><p class="muted small">✓ ' + progress.quizStats.correct + ' / ✗ ' + progress.quizStats.wrong + '</p><button class="btn primary full" data-act="flash">البطاقات</button></div>';
    root.querySelector('[data-act="back"]')?.addEventListener('click', () => { view = 'hub'; render(); });
    root.querySelector('[data-act="flash"]')?.addEventListener('click', () => startFlash());
    root.querySelectorAll('[data-lesson]').forEach((b) => b.addEventListener('click', () => openLesson(b.dataset.lesson, 0)));
  }

  render();
  return { render, destroy() { root.innerHTML = ''; root.removeAttribute('dir'); } };
}
