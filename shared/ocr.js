/**
 * Shared OCR helpers – Tesseract.js + client-side image prep
 */

/**
 * Preprocess image for better OCR: scale up small images, grayscale, boost contrast.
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

const STOP = new Set([
  'the', 'and', 'for', 'are', 'you', 'this', 'that', 'with', 'from', 'have', 'was',
  'were', 'his', 'her', 'she', 'him', 'they', 'them', 'their', 'our', 'your',
  'not', 'but', 'all', 'can', 'had', 'has', 'been', 'one', 'two', 'three',
  'into', 'than', 'then', 'when', 'what', 'which', 'who', 'how', 'why',
  'unit', 'page', 'exercise', 'exercises', 'vocabulary', 'lesson', 'chapter',
  'read', 'write', 'listen', 'speak', 'match', 'complete', 'choose', 'answer',
  'true', 'false', 'yes', 'no', 'name', 'date', 'class'
]);

function isEnglishWord(t) {
  return /^[A-Za-z][A-Za-z\-']{1,24}$/.test(t);
}

function isArabic(t) {
  return /[\u0600-\u06FF]/.test(t);
}

export function parseOcrToVocabulary(results) {
  const items = [];
  const seen = new Set();

  const add = (word, meaning, extra = {}) => {
    const w = (word || '').trim();
    if (!w || w.length < 2) return;
    const key = w.toLowerCase();
    if (seen.has(key)) return;
    if (STOP.has(key)) return;
    if (!isEnglishWord(w) && !/^[A-Za-z]/.test(w)) return;
    const clean = w.replace(/[^A-Za-z\-']/g, '');
    if (clean.length < 2) return;
    seen.add(key);
    items.push({
      word: clean.length >= 2 ? clean : w,
      meaning: (meaning || '').trim(),
      example: extra.example || '',
      exampleAr: '',
      uncertain: extra.uncertain !== false,
      confidence: extra.confidence,
      source: extra.source || 'ocr'
    });
  };

  results.forEach((res) => {
    if (!res || (!res.text && !(res.words && res.words.length))) return;
    const lines = (res.text || '').split(/\n+/).map((l) => l.trim()).filter(Boolean);

    lines.forEach((line) => {
      if (line.length < 2) return;

      let m = line.match(/^([A-Za-z][A-Za-z\s\-']{1,32})\s+([\u0600-\u06FF][\u0600-\u06FF\s]{1,40})$/);
      if (m) {
        add(m[1], m[2], { uncertain: false, source: 'ocr-pair' });
        return;
      }

      m = line.match(/^([A-Za-z][A-Za-z\s\-']{1,32})\s*[-–—:|]\s*(.+)$/);
      if (m) {
        add(m[1], m[2], { uncertain: !isArabic(m[2]), source: 'ocr-dash' });
        return;
      }

      m = line.match(/^\d+[\.\)\-]\s*([A-Za-z][A-Za-z\-']{1,24})(?:\s+(.+))?$/);
      if (m) {
        add(m[1], m[2] || '', { uncertain: !m[2], source: 'ocr-num' });
        return;
      }

      m = line.match(/^[\u2022\*\-•]\s*([A-Za-z][A-Za-z\-']{1,24})(?:\s+(.+))?$/);
      if (m) {
        add(m[1], m[2] || '', { uncertain: !m[2], source: 'ocr-bullet' });
        return;
      }

      m = line.match(/^([A-Za-z][A-Za-z\-']{2,24})$/);
      if (m) {
        add(m[1], '', { uncertain: true, source: 'ocr-single' });
        return;
      }

      const tokens = line.split(/[\s,;\/\\|]+/);
      tokens.forEach((tok) => {
        const t = tok.replace(/^[^A-Za-z]+|[^A-Za-z']+$/g, '');
        if (isEnglishWord(t) && t.length >= 3) {
          add(t, '', { uncertain: true, source: 'ocr-token' });
        }
      });
    });

    if (res.words && res.words.length) {
      res.words.forEach((w) => {
        const t = (w.text || '').trim();
        if (!t) return;
        const conf = w.confidence || 0;
        if (conf >= 55 && isEnglishWord(t) && t.length >= 3) {
          add(t, '', {
            uncertain: conf < 80,
            confidence: conf,
            source: 'ocr-word'
          });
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
