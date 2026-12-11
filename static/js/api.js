// Some failures arrive as plain text instead of JSON — Vercel answers an oversized upload
// with "Request Entity Too Large", and a bare resp.json() on that throws a parse error the
// student cannot read. Everything goes through here so the text becomes the message.
async function readJSON(resp) {
  const text = await resp.text();
  try {
    return JSON.parse(text);
  } catch {
    return { error: text.trim().slice(0, 300) || `Request failed (${resp.status})` };
  }
}

// The server refuses any POST/PATCH/PUT/DELETE that does not carry this token back, which
// a form on someone else's site cannot read. base.html puts it in the page for the account
// currently signed in.
const CSRF_TOKEN =
  (document.querySelector('meta[name="csrf-token"]') || {}).content || "";

function csrfHeaders(extra) {
  return Object.assign({}, extra, { "X-CSRF-Token": CSRF_TOKEN });
}

// ---------- 2.11: one submit, and a stop before anything irreversible ----------
//
// Forms here POST slowly — an account creation or a delete that is clicked twice
// either makes two accounts or destroys the wrong one. Only forms whose button carries
// data-once are touched, so the pages that talk to /api/ with their own busy state
// keep handling themselves.
document.addEventListener("submit", (ev) => {
  const form = ev.target;
  const btn = form.querySelector("[data-once]");
  if (!btn) return;
  const ask = form.dataset.confirm;
  if (ask && !window.confirm(ask)) { ev.preventDefault(); return; }
  if (form.dataset.submitting) { ev.preventDefault(); return; }
  form.dataset.submitting = "1";
  btn.setAttribute("data-busy", "true");
  btn.setAttribute("aria-busy", "true");
});

// Back-navigating from history would otherwise land on a form whose button is still spent.
window.addEventListener("pageshow", () => {
  document.querySelectorAll("form[data-submitting]").forEach((f) => { delete f.dataset.submitting; });
  document.querySelectorAll("[data-busy]").forEach((b) => {
    b.removeAttribute("data-busy"); b.removeAttribute("aria-busy");
  });
});

// ---------- glyphs for markup that is built here rather than by a template ----------
//
// templates/icons.html is the dictionary the server renders; a string assembled in
// JS cannot call it, so the handful of glyphs those strings need are repeated here,
// with the same paths and the same stroke settings. Add a glyph to both or to neither.
const SVG_GLYPHS = {"alert": "<path d=\"M235.07,189.09,147.61,37.22h0a22.75,22.75,0,0,0-39.22,0L20.93,189.09a21.53,21.53,0,0,0,0,21.72A22.35,22.35,0,0,0,40.55,222h174.9a22.35,22.35,0,0,0,19.6-11.19A21.53,21.53,0,0,0,235.07,189.09ZM224.66,204.8a10.46,10.46,0,0,1-9.21,5.2H40.55a10.46,10.46,0,0,1-9.21-5.2,9.51,9.51,0,0,1,0-9.72L118.79,43.21a10.75,10.75,0,0,1,18.42,0l87.46,151.87A9.51,9.51,0,0,1,224.66,204.8ZM122,144V104a6,6,0,0,1,12,0v40a6,6,0,0,1-12,0Zm16,36a10,10,0,1,1-10-10A10,10,0,0,1,138,180Z\"/>", "target": "<path d=\"M220.06,84a102.06,102.06,0,1,1-24.31-32.27l24-24a6,6,0,0,1,8.48,8.49l-96,96a6,6,0,1,1-8.48-8.49l29.39-29.4a42,42,0,1,0,16.78,31.24,6,6,0,1,1,12-.68A54,54,0,1,1,161.7,85.83l25.54-25.55a89.91,89.91,0,1,0,22,28.93A6,6,0,1,1,220.06,84Z\"/>", "play": "<path d=\"M231.36,116.19,87.28,28.06a14,14,0,0,0-14.18-.27A13.69,13.69,0,0,0,66,39.87V216.13a13.69,13.69,0,0,0,7.1,12.08,14,14,0,0,0,14.18-.27l144.08-88.13a13.82,13.82,0,0,0,0-23.62Zm-6.26,13.38L81,217.7a2,2,0,0,1-2.06,0,1.78,1.78,0,0,1-1-1.61V39.87a1.78,1.78,0,0,1,1-1.61A2.06,2.06,0,0,1,80,38a2,2,0,0,1,1,.31L225.1,126.43a1.82,1.82,0,0,1,0,3.14Z\"/>", "pause": "<path d=\"M200,34H160a14,14,0,0,0-14,14V208a14,14,0,0,0,14,14h40a14,14,0,0,0,14-14V48A14,14,0,0,0,200,34Zm2,174a2,2,0,0,1-2,2H160a2,2,0,0,1-2-2V48a2,2,0,0,1,2-2h40a2,2,0,0,1,2,2ZM96,34H56A14,14,0,0,0,42,48V208a14,14,0,0,0,14,14H96a14,14,0,0,0,14-14V48A14,14,0,0,0,96,34Zm2,174a2,2,0,0,1-2,2H56a2,2,0,0,1-2-2V48a2,2,0,0,1,2-2H96a2,2,0,0,1,2,2Z\"/>", "spark": "<path d=\"M174,232a6,6,0,0,1-6,6H88a6,6,0,0,1,0-12h80A6,6,0,0,1,174,232Zm40-128a85.56,85.56,0,0,1-32.88,67.64A18.23,18.23,0,0,0,174,186v6a14,14,0,0,1-14,14H96a14,14,0,0,1-14-14v-6a18,18,0,0,0-7-14.23h0a85.59,85.59,0,0,1-33-67.24C41.74,57.91,79.39,19.12,125.93,18A86,86,0,0,1,214,104Zm-12,0a74,74,0,0,0-75.79-74C86.17,31,53.78,64.34,54,104.42a73.67,73.67,0,0,0,28.4,57.87A29.92,29.92,0,0,1,94,186v6a2,2,0,0,0,2,2h64a2,2,0,0,0,2-2v-6a30.18,30.18,0,0,1,11.7-23.78A73.59,73.59,0,0,0,202,104Zm-20.08-9A55.58,55.58,0,0,0,137,50.08a6,6,0,1,0-2,11.84C152.38,64.84,167.13,79.6,170.08,97a6,6,0,0,0,5.91,5,6.87,6.87,0,0,0,1-.08A6,6,0,0,0,181.92,95Z\"/>"};
function iconSvg(name) {
  return `<svg class="ico" viewBox="0 0 256 256" width="1em" height="1em" fill="currentColor" aria-hidden="true">${SVG_GLYPHS[name]||""}</svg>`;
}

// ---------- 2.5: cached content first, refreshed in the background ----------
//
// sessionStorage rather than localStorage: a lesson belongs to whoever is signed in on
// this tab, and a student's work should not sit on a shared family phone after the tab
// is closed. A full or blocked storage is not an error — it only costs the head start.
const CACHE_TTL = 6 * 3600 * 1000;

function cacheRead(key) {
  try {
    const hit = JSON.parse(sessionStorage.getItem("bb." + key) || "null");
    return hit && Date.now() - hit.at < CACHE_TTL ? hit.value : null;
  } catch { return null; }
}

function cacheWrite(key, value) {
  try {
    sessionStorage.setItem("bb." + key, JSON.stringify({ at: Date.now(), value }));
  } catch { /* nothing cached this time */ }
}

function cacheErase(key) {
  try { sessionStorage.removeItem("bb." + key); } catch { /* already gone */ }
}

// A signed-out page must not be sitting on a tab that still holds the previous
// student's lesson boards, so every guest page sweeps them out.
if (!CSRF_TOKEN) {
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith("bb.lesson.")) sessionStorage.removeItem(key);
    }
  } catch { /* storage blocked: nothing was cached anyway */ }
}
