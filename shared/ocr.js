/**
 * Shared OCR helpers – Tesseract.js + client-side image prep
 * Tuned for bilingual (EN + AR) vocabulary textbook pages.
 */

export async function preprocessImage(file) {
  try {
    const bitmap = await createImageBitmap(file);
    const maxSide = 2000;
    let w = bitmap.width;
    let h = bitmap.height;
    if (w < 40 || h < 40) {
      bitmap.close?.();
      return file;
    }
    const minSide = Math.min(w, h);
    let scale = 1;
    if (minSide < 800) scale = Math.min(2.5, 800 / minSide);
    if (Math.max(w, h) * scale > maxSide) {
      scale = maxSide / Math.max(w, h);
    }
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
    let min = 255;
    let max = 0;
    for (let i = 0; i < d.length; i += 4) {
      const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      d[i] = d[i + 1] = d[i + 2] = g;
      if (g < min) min = g;
      if (g > max) max = g;
    }
    const range = Math.max(1, max - min);
    const contrast = 1.35;
    for (let i = 0; i < d.length; i += 4) {
      let v = ((d[i] - min) / range) * 255;
      v = (v - 128) * contrast + 128;
      v = Math.max(0, Math.min(255, v));
      d[i] = d[i + 1] = d[i + 2] = v;
    }
    ctx.putImageData(img, 0, 0);

    const blob = await new Promise((resolve) =>
      canvas.toBlob((b) => resolve(b || file), 'image/png', 0.95)
    );
    return blob || file;
  } catch (err) {
    console.warn('preprocessImage failed, using original', err);
    return file;
  }
}

export async function runTesseract(imageSource, options = {}) {
  if (!window.Tesseract) {
    throw new Error('Tesseract library not loaded');
  }

  const workerOpts = {
    logger: options.logger || (() => {})
  };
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

const POS_ONLY = new Set([
  'adj', 'n', 'v', 'adv', 'prep', 'pron', 'conj', 'interj', 'npl', 'phr', 'vt', 'vi'
]);

const STOP = new Set([
  'the', 'and', 'for', 'are', 'you', 'this', 'that', 'with', 'from', 'have', 'was',
  'were', 'his', 'her', 'she', 'him', 'they', 'them', 'their', 'our', 'your',
  'not', 'but', 'all', 'can', 'had', 'has', 'been', 'one', 'two', 'three',
  'into', 'than', 'then', 'when', 'what', 'which', 'who', 'how', 'why',
  'unit', 'page', 'exercise', 'exercises', 'vocabulary', 'lesson', 'chapter',
  'read', 'write', 'listen', 'speak', 'match', 'complete', 'choose', 'answer',
  'true', 'false', 'yes', 'no', 'name', 'date', 'class', 'key', 'important',
  'correct', 'following', 'below', 'above', 'great', 'never', 'gave', 'showed',
  'larger', 'others', 'columns', 'hall', 'truly', 'studies', 'mariam', 'echoes',
  'past', 'vocab', 'wee', 'joo', 'aac', 'acl', 'ago', 'ais', 'ary', 'auld',
  'any', 'far'
]);

function isArabicText(t) {
  return /[\u0600-\u06FF]/.test(t || '');
}

function cleanEnglish(w) {
  return (w || '').replace(/[^A-Za-z\-']/g, '').trim();
}

function cleanArabic(t) {
  if (!t) return '';
  return t
    .replace(/[^\u0600-\u06FF\s\-\u060C\u061B]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isGoodEnglishWord(w) {
  const c = cleanEnglish(w);
  if (c.length < 3) return false;
  if (POS_ONLY.has(c.toLowerCase())) return false;
  if (STOP.has(c.toLowerCase())) return false;
  if (c.length <= 4 && c === c.toUpperCase() && c !== c.toLowerCase()) return false;
  if (c.length < 5 && !/[aeiouyAEIOUY]/.test(c)) return false;
  return /^[A-Za-z][A-Za-z\-']{2,28}$/.test(c);
}

export function parseOcrToVocabulary(results) {
  const items = [];
  const seen = new Set();

  const add = (word, meaning, extra = {}) => {
    const w = cleanEnglish(word);
    if (!isGoodEnglishWord(w)) return;
    const key = w.toLowerCase();
    if (seen.has(key)) {
      const ar = cleanArabic(meaning);
      if (ar) {
        const existing = items.find((it) => it.word.toLowerCase() === key);
        if (existing && !existing.meaning) {
          existing.meaning = ar;
          existing.uncertain = false;
        }
      }
      return;
    }
    seen.add(key);
    const ar = cleanArabic(meaning);
    items.push({
      word: w,
      meaning: ar,
      example: extra.example || '',
      exampleAr: '',
      uncertain: extra.uncertain != null ? extra.uncertain : !ar,
      confidence: extra.confidence,
      source: extra.source || 'ocr'
    });
  };

  results.forEach((res) => {
    if (!res || !res.text) return;
    let text = res.text;

    const cutMarkers = [
      /Exercise\s+On\s+Vocabulary/i,
      /Choose\s+the\s+correct\s+answer/i,
      /Echoes\s+of\s+the\s+Past/i
    ];
    for (const re of cutMarkers) {
      const m = text.search(re);
      if (m > 80) {
        text = text.slice(0, m);
        break;
      }
    }

    const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);

    lines.forEach((line) => {
      if (line.length < 3) return;
      if (!/[A-Za-z]/.test(line)) return;

      let m = line.match(
        /\b([A-Za-z][A-Za-z\-']{2,28})\s*\(\s*(?:adj|n|v|adv|prep|npl|phr\.?v\.?)\s*\)\s*([\u0600-\u06FF][\u0600-\u06FF\s\-]{0,40})?/i
      );
      if (m) {
        add(m[1], m[2] || '', { uncertain: !m[2], source: 'ocr-pos' });
        const rest = line.slice(m.index + m[0].length);
        const m2 = rest.match(
          /\b([A-Za-z][A-Za-z\-']{2,28})\s*\(\s*(?:adj|n|v|adv|prep|npl|phr\.?v\.?)\s*\)\s*([\u0600-\u06FF][\u0600-\u06FF\s\-]{0,40})?/i
        );
        if (m2) add(m2[1], m2[2] || '', { uncertain: !m2[2], source: 'ocr-pos' });
        return;
      }

      m = line.match(
        /\b([A-Za-z]{3,20})\s*\(\s*e?d\s*\)\s*\(?\s*(?:v|adj)?\s*\)?\s*([\u0600-\u06FF][\u0600-\u06FF\s\-]{0,40})?/i
      );
      if (m && isGoodEnglishWord(m[1])) {
        add(m[1], m[2] || '', { uncertain: !m[2], source: 'ocr-ed' });
        return;
      }

      m = line.match(
        /^([A-Za-z][A-Za-z\-']{2,28})\s+([\u0600-\u06FF][\u0600-\u06FF\s\-]{1,40})$/
      );
      if (m) {
        add(m[1], m[2], { uncertain: false, source: 'ocr-pair' });
        return;
      }

      m = line.match(/^([A-Za-z][A-Za-z\-']{2,28})\s*[-–—:]\s*(.+)$/);
      if (m && isArabicText(m[2])) {
        add(m[1], m[2], { uncertain: false, source: 'ocr-dash' });
        return;
      }

      m = line.match(/^\d+[\.\)\-]\s*([A-Za-z][A-Za-z\-']{2,28})\b/);
      if (m) {
        if (/\((?:adj|n|v)\)/i.test(line) || isArabicText(line)) {
          add(m[1], cleanArabic(line), { uncertain: true, source: 'ocr-num' });
        }
        return;
      }
    });

    const globalPos = text.matchAll(
      /\b([A-Za-z][A-Za-z\-']{2,28})\s*\(\s*(adj|n|v|adv|prep|npl)\s*\)/gi
    );
    for (const gm of globalPos) {
      add(gm[1], '', { uncertain: true, source: 'ocr-pos-scan' });
    }

    if (res.words && res.words.length) {
      res.words.forEach((w) => {
        const t = cleanEnglish(w.text);
        const conf = w.confidence || 0;
        if (conf >= 80 && t.length >= 6 && isGoodEnglishWord(t)) {
          add(t, '', { uncertain: true, confidence: conf, source: 'ocr-word' });
        }
      });
    }
  });

  items.sort((a, b) => {
    const am = a.meaning ? 0 : 1;
    const bm = b.meaning ? 0 : 1;
    if (am !== bm) return am - bm;
    return a.word.localeCompare(b.word);
  });

  return items;
}

export function joinOcrText(results) {
  return (results || [])
    .map((r, i) => {
      if (r.error) return `[Image ${i + 1}] Error: ${r.error}`;
      const t = (r.text || '').trim();
      return t ? `[Image ${i + 1}]\n${t}` : `[Image ${i + 1}]\n(no text recognized)`;
    })
    .join('\n\n---\n\n');
}
