/**
 * Shared OCR helpers – Tesseract.js
 */

export async function runTesseract(imageSource, options = {}) {
  if (!window.Tesseract) {
    throw new Error('Tesseract library not loaded');
  }
  const workerOpts = { logger: options.logger || (() => {}) };
  if (options.workerPath) workerOpts.workerPath = options.workerPath;
  if (options.corePath) workerOpts.corePath = options.corePath;
  if (options.langPath) workerOpts.langPath = options.langPath;
  const worker = await Tesseract.createWorker('eng+ara', 1, workerOpts);
  try {
    const { data } = await worker.recognize(imageSource);
    return { text: data.text || '', confidence: data.confidence, words: data.words || [] };
  } finally {
    await worker.terminate();
  }
}

export function parseOcrToVocabulary(results) {
  const items = [];
  const seen = new Set();
  results.forEach(res => {
    if (!res.text) return;
    const lines = res.text.split(/\n+/).map(l => l.trim()).filter(Boolean);
    lines.forEach(line => {
      if (line.length < 2) return;
      const mix = line.match(/^([A-Za-z][A-Za-z\s\-']{1,30})\s+([\u0600-\u06FF\s]{2,40})$/);
      if (mix) {
        const word = mix[1].trim();
        const meaning = mix[2].trim();
        if (!seen.has(word.toLowerCase())) {
          seen.add(word.toLowerCase());
          items.push({ word, meaning, example: '', exampleAr: '', uncertain: false, source: 'ocr' });
        }
        return;
      }
      const dash = line.match(/^([A-Za-z][A-Za-z\s\-']{1,30})\s*[-–:]\s*(.+)$/);
      if (dash) {
        const word = dash[1].trim();
        const meaning = dash[2].trim();
        if (!seen.has(word.toLowerCase())) {
          seen.add(word.toLowerCase());
          items.push({ word, meaning, example: '', exampleAr: '', uncertain: /[^\w\s\-']/.test(word) || word.length < 2, source: 'ocr' });
        }
        return;
      }
      const single = line.match(/^([A-Za-z][A-Za-z\-']{2,20})$/);
      if (single) {
        const word = single[1];
        if (!seen.has(word.toLowerCase())) {
          seen.add(word.toLowerCase());
          items.push({ word, meaning: '', example: '', exampleAr: '', uncertain: true, source: 'ocr' });
        }
      }
    });
    if (res.words && res.words.length) {
      const stop = new Set(['the','and','for','are','you','this','that','with','from','have','was','were']);
      res.words.forEach(w => {
        if (w.confidence > 70 && /^[A-Za-z]{3,20}$/.test(w.text) && !seen.has(w.text.toLowerCase()) && !stop.has(w.text.toLowerCase())) {
          seen.add(w.text.toLowerCase());
          items.push({ word: w.text, meaning: '', example: '', exampleAr: '', uncertain: w.confidence < 85, confidence: w.confidence, source: 'ocr-word' });
        }
      });
    }
  });
  return items;
}
