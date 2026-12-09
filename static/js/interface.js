// Small interface actions: curriculum changes immediately; fullscreen keeps all lesson controls.
(() => {
  const curriculum = document.getElementById('study-curriculum');
  if (curriculum) curriculum.addEventListener('change', () => {
    if (curriculum.form.dataset.submitting) return;
    curriculum.form.dataset.submitting = '1';
    curriculum.form.requestSubmit();
  });
  const stage = document.getElementById('lesson-stage');
  const button = document.getElementById('btn-fullscreen');
  if (!stage || !button) return;
  const expanded = () => document.fullscreenElement === stage || stage.classList.contains('expanded-lesson');
  const paint = () => {
    button.textContent = expanded() ? 'Exit fullscreen' : 'Fullscreen';
    button.setAttribute('aria-pressed', String(expanded()));
    document.body.classList.toggle('lesson-expanded', expanded());
  };
  button.addEventListener('click', async () => {
    if (button.disabled) return;
    button.disabled = true;
    try {
      if (document.fullscreenElement === stage) await document.exitFullscreen();
      else if (stage.classList.contains('expanded-lesson')) stage.classList.remove('expanded-lesson');
      else {
        try {
          if (!stage.requestFullscreen) throw new Error('Fullscreen unavailable');
          await stage.requestFullscreen();
        } catch (_) { stage.classList.add('expanded-lesson'); }
      }
    } finally { button.disabled = false; paint(); }
  });
  document.addEventListener('fullscreenchange', paint);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && stage.classList.contains('expanded-lesson')) {
      stage.classList.remove('expanded-lesson'); paint(); button.focus();
    }
  });
})();
