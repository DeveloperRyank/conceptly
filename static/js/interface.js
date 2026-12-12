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

document.addEventListener('pointerdown',event=>{
  const key=event.target.closest('button,.btn,.opt-pill,.segments a');
  if(!key||key.disabled||key.closest('#motion-guide'))return;
  const bounds=key.getBoundingClientRect();
  key.style.setProperty('--px',(event.clientX-bounds.left)+'px');
  key.style.setProperty('--py',(event.clientY-bounds.top)+'px');
  key.classList.add('ignited');
  setTimeout(()=>key.classList.remove('ignited'),220);
  if(event.pointerType==='touch'&&!matchMedia('(prefers-reduced-motion: reduce)').matches)navigator.vibrate?.(8);
});
for(const group of document.querySelectorAll('.segments')){
  function move(){
    const selected=group.querySelector('.active');
    if(!selected)return;
    group.style.setProperty('--left',selected.offsetLeft+'px');
    group.style.setProperty('--width',selected.offsetWidth+'px');
  }
  new ResizeObserver(move).observe(group);
  group.addEventListener('click',event=>{
    const a=event.target.closest('a');
    if(!a||event.metaKey||event.ctrlKey)return;
    group.querySelector('.active')?.classList.remove('active');
    a.classList.add('active');move();
  });
}
