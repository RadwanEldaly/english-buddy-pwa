/**
 * Shared OCR helpers – tuned for EN+AR vocabulary textbook pages
 * (two-column: word (pos) arabic | word (pos) arabic)
 */

export async function preprocessImage(file) {
  try {
    const bitmap = await createImageBitmap(file);
    const maxSide = 2200;
    let w = bitmap.width;
    let h = bitmap.height;
    if (w < 40 || h < 40) {
      bitmap.close?.();
      return file;
    }
    let scale = 1;
    if (Math.max(w, h) > maxSide) scale = maxSide / Math.max(w, h);
    else if (Math.min(w, h) < 900) scale = Math.min(2, 900 / Math.min(w, h));
    const cw = Math.round(w * scale);
    const ch = Math.round(h * scale);
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, cw, ch);
    bitmap.close?.();

    const img = ctx.getImageData(0, 0, cw, ch);
    const d = img.data;
    let min = 255, max = 0;
    for (let i = 0; i < d.length; i += 4) {
      const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      d[i] = d[i + 1] = d[i + 2] = g;
      if (g < min) min = g;
      if (g > max) max = g;
    }
    const range = Math.max(1, max - min);
    for (let i = 0; i < d.length; i += 4) {
      let v = ((d[i] - min) / range) * 255;
      v = (v - 128) * 1.25 + 128;
      v = Math.max(0, Math.min(255, v));
      d[i] = d[i + 1] = d[i + 2] = v;
    }
    ctx.putImageData(img, 0, 0);
    const blob = await new Promise((r) => canvas.toBlob((b) => r(b || file), 'image/jpeg', 0.92));
    return blob || file;
  } catch (err) {
    console.warn('preprocessImage failed', err);
    return file;
  }
}

export async function runTesseract(imageSource, options = {}) {
  if (!window.Tesseract) throw new Error('Tesseract library not loaded');
  const workerOpts = { logger: options.logger || (() => {}) };
  if (options.workerPath) workerOpts.workerPath = options.workerPath;
  if (options.corePath) workerOpts.corePath = options.corePath;
  if (options.langPath) workerOpts.langPath = options.langPath;

  let source = imageSource;
  if (options.preprocess !== false && (imageSource instanceof Blob || imageSource instanceof File)) {
    source = await preprocessImage(imageSource);
  }

  const worker = await Tesseract.createWorker('eng+ara', 1, workerOpts);
  try {
    await worker.setParameters({
      tessedit_pageseg_mode: '6',
      preserve_interword_spaces: '1'
    });
    const { data } = await worker.recognize(source);
    return {
      text: data.text || '',
      confidence: data.confidence,
      words: data.words || [],
      lines: data.lines || []
    };
  } finally {
    await worker.terminate();
  }
}

const POS_ONLY = new Set(['adj', 'n', 'v', 'adv', 'prep', 'pron', 'conj', 'npl', 'phr', 'vt', 'vi', 'ed']);
const STOP = new Set([
  'the', 'and', 'for', 'are', 'you', 'this', 'that', 'with', 'from', 'have', 'was', 'were',
  'his', 'her', 'she', 'him', 'they', 'them', 'their', 'our', 'your', 'not', 'but', 'all',
  'can', 'had', 'has', 'been', 'one', 'two', 'three', 'into', 'than', 'then', 'when',
  'what', 'which', 'who', 'how', 'why', 'unit', 'page', 'exercise', 'exercises',
  'vocabulary', 'lesson', 'chapter', 'read', 'write', 'listen', 'speak', 'match',
  'complete', 'choose', 'answer', 'true', 'false', 'yes', 'no', 'name', 'date', 'class',
  'key', 'important', 'correct', 'great', 'never', 'gave', 'showed', 'larger', 'others',
  'columns', 'hall', 'truly', 'studies', 'mariam', 'echoes', 'past', 'vocab', 'wee',
  'joo', 'any', 'far', 'eee'
]);

function cleanEnglish(w) {
  return (w || '').replace(/[^A-Za-z\-']/g, '').trim();
}
function cleanArabic(t) {
  if (!t) return '';
  return t.replace(/[^\u0600-\u06FF\s\-]/g, ' ').replace(/\s+/g, ' ').trim();
}
function isGoodWord(w) {
  const c = cleanEnglish(w);
  if (c.length < 3) return false;
  if (POS_ONLY.has(c.toLowerCase())) return false;
  if (STOP.has(c.toLowerCase())) return false;
  if (c.length <= 4 && c === c.toUpperCase() && /[A-Z]/.test(c)) return false;
  if (c.length < 5 && !/[aeiouyAEIOUY]/.test(c)) return false;
  return /^[A-Za-z][A-Za-z\-']{2,28}$/.test(c);
}

/**
 * Core: split two-column OCR by | and parse "word (pos) arabic"
 */
export function parseOcrToVocabulary(results) {
  const items = [];
  const seen = new Set();

  const add = (word, meaning, extra = {}) => {
    const w = cleanEnglish(word);
    if (!isGoodWord(w)) return;
    const key = w.toLowerCase();
    const ar = cleanArabic(meaning);
    if (seen.has(key)) {
      if (ar) {
        const ex = items.find((it) => it.word.toLowerCase() === key);
        if (ex && !ex.meaning) {
          ex.meaning = ar;
          ex.uncertain = false;
        }
      }
      return;
    }
    seen.add(key);
    items.push({
      word: w,
      meaning: ar,
      example: '',
      exampleAr: '',
      uncertain: !ar,
      confidence: extra.confidence,
      source: extra.source || 'ocr'
    });
  };

  const POS = '(?:adj|n|v|adv|prep|npl|phr\\.?v\\.?)';
  const posRe = new RegExp(
    '([A-Za-z][A-Za-z\\-\']{2,28})\\s*\\(\\s*' + POS + '\\s*\\)\\s*(.*)$',
    'i'
  );
  const edRe = new RegExp(
    '([A-Za-z]{3,22})\\s*\\(\\s*e?d\\s*\\)\\s*(?:\\(?\\s*v\\s*\\)?)?\\s*(.*)$',
    'i'
  );

  results.forEach((res) => {
    if (!res || !res.text) return;
    let text = res.text;

    for (const re of [/Exercise\s+On\s+Vocabulary/i, /Choose\s+the\s+correct\s+answer/i, /Echoes\s+of\s+the\s+Past/i]) {
      const idx = text.search(re);
      if (idx > 60) {
        text = text.slice(0, idx);
        break;
      }
    }

    text = text.replace(/[\uFF5C\u2502\u2503]/g, '|');

    const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);

    lines.forEach((line) => {
      const parts = line.split(/\s*\|\s*/);
      parts.forEach((part) => {
        part = part.trim();
        if (!part || !/[A-Za-z]/.test(part)) return;

        let m = part.match(posRe);
        if (m) {
          add(m[1], m[2], { source: 'ocr-pos' });
          return;
        }
        m = part.match(edRe);
        if (m) {
          add(m[1], m[2], { source: 'ocr-ed' });
          return;
        }
        m = part.match(/^([A-Za-z][A-Za-z\-']{2,28})\s+([\u0600-\u06FF].+)$/);
        if (m) {
          add(m[1], m[2], { source: 'ocr-pair' });
        }
      });
    });

    const scanRe = new RegExp('\\b([A-Za-z][A-Za-z\\-\']{2,28})\\s*\\(\\s*' + POS + '\\s*\\)', 'gi');
    for (const m of text.matchAll(scanRe)) {
      add(m[1], '', { source: 'ocr-pos-scan' });
    }
  });

  items.sort((a, b) => {
    if (!!a.meaning !== !!b.meaning) return a.meaning ? -1 : 1;
    return a.word.localeCompare(b.word);
  });
  return items;
}

export function joinOcrText(results) {
  return (results || [])
    .map((r, i) => {
      if (r.error) return '[Image ' + (i + 1) + '] Error: ' + r.error;
      const t = (r.text || '').trim();
      return t ? '[Image ' + (i + 1) + ']\n' + t : '[Image ' + (i + 1) + ']\n(no text recognized)';
    })
    .join('\n\n---\n\n');
}
