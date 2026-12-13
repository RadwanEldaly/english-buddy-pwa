/**
 * Runs after app.js: HEIC conversion + extra UI helpers.
 */
import { normalizeImageFile } from './shared/images.js';

(function () {
  function $(s) { return document.querySelector(s); }

  function waitForApp(cb) {
    if (document.getElementById('app') && !document.getElementById('app').hidden) {
      cb();
      return;
    }
    setTimeout(() => waitForApp(cb), 200);
  }

  async function onPicked(fileList, which) {
    const files = Array.from(fileList || []).filter((f) => {
      if (f.type && f.type.startsWith('image/')) return true;
      return /\.(jpe?g|png|webp|gif|bmp|heic|heif|tiff?|avif)$/i.test(f.name || '');
    });
    if (!files.length) return;

    const status = which === 'exercise' ? $('#exerciseStatus') : $('#ocrStatus');
    if (status) {
      status.textContent = 'Preparing image(s)…';
      status.className = 'status-msg';
    }

    const dt = new DataTransfer();
    for (const file of files) {
      try {
        const normalized = await normalizeImageFile(file);
        dt.items.add(normalized);
      } catch (err) {
        console.error(err);
        if (status) {
          status.textContent = 'Could not open image: ' + (err.message || err);
          status.className = 'status-msg error';
        }
      }
    }

    if (!dt.files.length) return;

    const inputId = which === 'exercise' ? 'exerciseFileInput' : 'fileInput';
    const input = document.getElementById(inputId);
    if (!input) return;

    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  waitForApp(() => {
    const bind = (btnId, inputId, which, useCaptureInput) => {
      const btn = document.getElementById(btnId);
      if (!btn) return;
      btn.addEventListener(
        'click',
        (e) => {
          e.preventDefault();
          e.stopImmediatePropagation();
          const picker = document.createElement('input');
          picker.type = 'file';
          picker.accept = 'image/*';
          picker.multiple = true;
          if (useCaptureInput === 'cameraInput' || useCaptureInput === 'exerciseCameraInput') {
            picker.setAttribute('capture', 'environment');
          }
          picker.addEventListener('change', () => onPicked(picker.files, which));
          picker.click();
        },
        true
      );
    };

    bind('pickGalleryBtn', 'fileInput', 'vocab');
    bind('takePhotoBtn', 'fileInput', 'vocab', 'cameraInput');
    bind('exGalleryBtn', 'exerciseFileInput', 'exercise');
    bind('exCameraBtn', 'exerciseFileInput', 'exercise', 'exerciseCameraInput');

    const zone = document.getElementById('uploadZone');
    zone?.addEventListener(
      'click',
      (e) => {
        if (e.target.closest('button')) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        document.getElementById('pickGalleryBtn')?.click();
      },
      true
    );

    // Remove uncertain OCR rows
    document.getElementById('clearUncertainBtn')?.addEventListener('click', () => {
      const items = (window._lastExtracted || []).filter((it) => !it.uncertain);
      window._lastExtracted = items;
      const container = document.getElementById('ocrResults');
      if (!container) return;
      if (!items.length) {
        container.innerHTML = '<p class="muted">No certain words left. Re-run OCR or add manually.</p>';
        return;
      }
      // Trigger re-render by dispatching a soft refresh: rebuild rows simply
      container.innerHTML = items
        .map(
          (it, idx) =>
            `<div class="ocr-word-row" data-idx="${idx}">
        <input type="text" class="ocr-en" value="${(it.word || '').replace(/"/g, '&quot;')}" placeholder="English" style="width:120px" />
        <input type="text" class="ocr-ar" value="${(it.meaning || '').replace(/"/g, '&quot;')}" placeholder="Arabic" style="width:120px;direction:rtl" />
        <input type="text" class="ocr-ex" value="${(it.example || '').replace(/"/g, '&quot;')}" placeholder="Example" style="flex:1;min-width:100px" />
        <button type="button" class="ocr-remove" data-idx="${idx}">✕</button>
      </div>`
        )
        .join('');
      container.querySelectorAll('.ocr-remove').forEach((btn) => {
        btn.addEventListener('click', () => {
          const i = +btn.dataset.idx;
          items.splice(i, 1);
          window._lastExtracted = items;
          document.getElementById('clearUncertainBtn')?.click();
        });
      });
    });

    console.log('[English Buddy] HEIC bridge active');
  });
})();
