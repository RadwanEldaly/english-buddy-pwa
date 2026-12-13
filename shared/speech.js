/**
 * Shared speech utilities – TTS + recognition evaluation
 */

export function speakText(text, rate = 1) {
  if (!window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  u.rate = rate;
  const voices = window.speechSynthesis.getVoices();
  const preferred =
    voices.find(v => v.lang.startsWith('en') && /Google|Natural|Samantha|Daniel|Microsoft/.test(v.name)) ||
    voices.find(v => v.lang.startsWith('en'));
  if (preferred) u.voice = preferred;
  window.speechSynthesis.speak(u);
}

export function getSpeechRecognition() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return null;
  const rec = new SR();
  rec.lang = 'en-US';
  rec.interimResults = false;
  rec.maxAlternatives = 3;
  rec.continuous = false;
  return rec;
}

function levenshtein(a, b) {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

export function evaluatePronunciation(target, heard) {
  const t = (target || '').toLowerCase().replace(/[^a-z]/g, '');
  const h = (heard || '').toLowerCase().replace(/[^a-z]/g, '');
  if (!h) {
    return { score: 0, feedback: 'No speech detected. Check microphone permission and try again.' };
  }
  if (t === h) {
    return { score: 1, feedback: 'Excellent! Correct pronunciation.' };
  }
  const dist = levenshtein(t, h);
  const maxLen = Math.max(t.length, h.length) || 1;
  const ratio = 1 - dist / maxLen;

  if (ratio >= 0.85) return { score: 0.9, feedback: 'Very good! Almost perfect.' };
  if (ratio >= 0.65) {
    let hint = 'Good try! ';
    if (t.slice(-2) !== h.slice(-2)) hint += 'Focus on the ending sound. ';
    else if (t[0] !== h[0]) hint += 'Check the starting sound. ';
    else hint += 'Listen again and match the vowels. ';
    hint += 'Try again.';
    return { score: 0.6, feedback: hint };
  }
  return {
    score: 0.3,
    feedback: `Heard "${heard}". Listen carefully and repeat the word clearly.`
  };
}

export function isSpeechRecognitionAvailable() {
  return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function isSpeechSynthesisAvailable() {
  return !!window.speechSynthesis;
}
