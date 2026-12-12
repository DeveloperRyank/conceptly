(() => {
  const { Bloom, Halo, Ring, SlidingPill, SpringToggle } = ConceptMotion;
  const seen = new WeakSet(),
    rings = new Map();
  const cards =
    ".mode-chip,.wt-qcard,.subject-choice,.topic-row:not(.locked),.topic-pick,.rec-card,.job-row,.rail-item,.choice";
  const controls =
    "button,.btn,summary,.drawer-actions a,.opt-pill,.site-nav a:not(.brand),.link-btn,[role=button]";
  const selector = [
    cards,
    controls,
    ".segments",
    "input[type=checkbox]",
    ".bar>div",
    ".ring-wrap",
  ].join(",");
  const inView = new IntersectionObserver((entries) => {
    for (const entry of entries)
      if (entry.isIntersecting) {
        entry.target.classList.remove("cm-await");
        entry.target.classList.add("cm-fill");
        inView.unobserve(entry.target);
      }
  });
  function setup(el) {
    if (seen.has(el) || el.closest("#motion-guide")) return;
    seen.add(el);
    if (el.matches(".segments")) {
      el.querySelectorAll("a").forEach((a) =>
        a.setAttribute("aria-label", a.title || a.textContent),
      );
      el.querySelector(".active")?.setAttribute("aria-current", "page");
      SlidingPill(el);
    } else if (el.matches(".bar>div,.ring-wrap")) {
      if (parseFloat(el.style.width) >= 70)
        el.closest(".concept-row,.topic-row")?.classList.add("cm-mastered");
      el.classList.add("cm-await");
      inView.observe(el);
    } else if (el.matches(cards)) Halo(el);
    else if (el.matches("input[type=checkbox]")) {
      if (el.parentElement.matches("label")) SpringToggle(el);
    } else if (el.closest(".calc-keys,.equation-keys"))
      el.classList.add("cm-key");
    else if (el.id !== "orb") Bloom(el);
    if (el.matches(".orb-key,.mode-chip,.choice,.opt-pill,[data-tool],#orb"))
      rings.set(el, Ring(el));
  }
  function scan(root) {
    if (root.nodeType !== 1) return;
    if (root.matches(selector)) setup(root);
    root.querySelectorAll(selector).forEach(setup);
  }
  scan(document.body);
  new MutationObserver((records) => {
    for (const r of records) {
      r.addedNodes.forEach(scan);
      for (const node of r.removedNodes)
        if (node.nodeType === 1 && !node.isConnected) {
          if (node.matches(".bar>div,.ring-wrap,.cm-fill"))
            inView.unobserve(node);
          node
            .querySelectorAll(".bar>div,.ring-wrap")
            .forEach((el) => inView.unobserve(el));
        }
    }
    for (const [el, stop] of rings)
      if (!el.isConnected) {
        stop();
        rings.delete(el);
        seen.delete(el);
      }
  }).observe(document.body, { childList: true, subtree: true });
})();
// Keep icon labels visible to keyboard users, including in fullscreen.
(() => {
  const tip = document.createElement("span");
  tip.setAttribute("role", "tooltip");
  tip.className = "cm-tip";
  tip.setAttribute("aria-hidden", "true");
  let timer, owner;
  function hide() {
    clearTimeout(timer);
    if (owner) {
      if (!owner.title) owner.title = tip.textContent;
      owner = null;
    }
    tip.setAttribute("aria-hidden", "true");
  }
  function show(e) {
    if (e.pointerType === "touch") return;
    const key = e.target.closest(".orb-key,#orb,.segments a");
    if (!key || key === owner || !key.title) return;
    hide();
    owner = key;
    tip.textContent = key.title;
    key.removeAttribute("title");
    timer = setTimeout(() => {
      (
        key.closest("dialog[open]") ||
        document.fullscreenElement ||
        document.body
      ).append(tip);
      const b = key.getBoundingClientRect();
      tip.style.left =
        Math.max(
          8,
          Math.min(
            innerWidth - tip.offsetWidth - 8,
            b.left + (b.width - tip.offsetWidth) / 2,
          ),
        ) + "px";
      tip.style.top =
        (b.top > tip.offsetHeight + 18
          ? b.top - tip.offsetHeight - 12
          : b.bottom + 10) + "px";
      tip.setAttribute("aria-hidden", "false");
    }, 350);
  }
  for (const name of ["pointerover", "focusin"])
    document.addEventListener(name, show);
  for (const name of ["pointerout", "focusout"])
    document.addEventListener(name, (e) => {
      if (owner?.contains(e.target) && !owner.contains(e.relatedTarget)) hide();
    });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") hide();
  });
  document.addEventListener("pointerdown", hide);
  document.addEventListener("scroll", hide, true);
  window.addEventListener("resize", hide);
})();
