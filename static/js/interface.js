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

// Show preparation during network and server time, before the player can paint.
(() => {
  const template = document.getElementById("lesson-transition");
  if (!template) return;
  let pending, timeout;
  function clear() {
    clearTimeout(timeout);
    pending?.remove();
    pending = null;
  }
  document.addEventListener("click", (event) => {
    const link = event.target.closest('a[href]');
    if (!link || event.defaultPrevented || event.button !== 0 ||
        event.metaKey || event.ctrlKey || event.altKey || event.shiftKey ||
        link.target || link.hasAttribute("download") || link.origin !== location.origin ||
        !link.pathname.startsWith("/lesson/")) return;
    if (pending) return event.preventDefault();
    pending = template.content.firstElementChild.cloneNode(true);
    document.body.append(pending);
    timeout = setTimeout(clear, 30000);
  });
  window.addEventListener("pageshow", clear);
  window.addEventListener("pagehide", clear);
  window.addEventListener("keydown", e => { if (e.key === "Escape") clear(); });
})();

document.addEventListener("click", (event) => {
  if (event.target.closest("[data-enable-motion]")) ConceptMotion.setLessonMotion(true);
});
