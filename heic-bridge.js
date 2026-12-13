/**
 * Runs after app.js: re-binds gallery/camera inputs to convert HEIC first.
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

    // Replace files with converted JPEGs, then let app.js change handler run
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  waitForApp(() => {
    const bind = (btnId, inputId, which, useCaptureInput) => {
      const btn = document.getElementById(btnId);
      const input = document.getElementById(useCaptureInput || inputId);
      if (!btn || !input) return;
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

    // Also intercept native zone click → gallery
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

    console.log('[English Buddy] HEIC bridge active');
  });
})();
