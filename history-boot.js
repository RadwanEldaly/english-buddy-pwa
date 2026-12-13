import { initHistoryMode } from './history-app.js';

(function () {
  const gate = document.getElementById('modeGate');
  const splash = document.getElementById('splash');
  const app = document.getElementById('app');
  const historyRoot = document.getElementById('historyRoot');
  let historyCtl = null;

  function showGate() {
    if (splash) splash.hidden = true;
    if (app) app.hidden = true;
    if (historyRoot) historyRoot.hidden = true;
    if (gate) gate.hidden = false;
  }

  function showEnglish() {
    localStorage.setItem('eb-mode', 'english');
    if (gate) gate.hidden = true;
    if (historyRoot) {
      historyRoot.hidden = true;
      if (historyCtl) { historyCtl.destroy(); historyCtl = null; }
    }
    if (app) app.hidden = false;
    document.documentElement.removeAttribute('dir');
  }

  function showHistory() {
    localStorage.setItem('eb-mode', 'history');
    if (gate) gate.hidden = true;
    if (app) app.hidden = true;
    if (historyRoot) {
      historyRoot.hidden = false;
      historyRoot.innerHTML = '';
      historyCtl = initHistoryMode(historyRoot);
    }
  }

  document.getElementById('modeEnglish')?.addEventListener('click', showEnglish);
  document.getElementById('modeHistory')?.addEventListener('click', showHistory);

  document.getElementById('dashToHistory')?.addEventListener('click', showHistory);
  document.getElementById('moreToHistory')?.addEventListener('click', showHistory);

  window.addEventListener('eb-mode', (e) => {
    if (e.detail === 'english') showEnglish();
    if (e.detail === 'gate') showGate();
    if (e.detail === 'history') showHistory();
  });

  const boot = () => {
    const saved = localStorage.getItem('eb-mode');
    if (splash) splash.hidden = true;
    if (saved === 'history') showHistory();
    else if (saved === 'english') showEnglish();
    else showGate();
  };

  if (document.readyState === 'complete') setTimeout(boot, 400);
  else window.addEventListener('load', () => setTimeout(boot, 400));
})();
