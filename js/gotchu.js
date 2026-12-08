/*
 * Gotchu page: the hero's phone gets hit.
 *
 * Plays the app's own baked hit animations (gotchu/fx/<item>/, made by the app's
 * web/tools/bake-frames.ts: sprite sheets plus frames.json, 450 x 600 frames) onto a
 * canvas laid over the phone, so the mess lands on its glass and spills past the
 * edges. The resting mess can be wiped off with a finger or the mouse, like the app.
 * Up to 3 hits can wait at once, as in the app.
 */
(() => {
  const play = document.querySelector(".gt-play");
  const stage = play && play.querySelector("[data-gt-stage]");
  if (!stage) return;

  const messC = stage.querySelector(".gt-mess");
  const flyC = stage.querySelector(".gt-fly");
  const phone = stage.querySelector(".gt-phone");
  const status = play.querySelector("[data-gt-status]");
  const wipeBtn = play.querySelector("[data-gt-wipe]");
  const chips = [...play.querySelectorAll("[data-gt-throw]")];
  const mctx = messC.getContext("2d", { willReadFrequently: true });
  const fctx = flyC.getContext("2d");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");

  const NAMES = {
    egg: "An egg", kiss: "A lipstick kiss", cake: "A birthday cake", slime: "Glow slime",
    giftbox: "A gift box", clover: "A lucky clover", goldenegg: "A golden egg", glitter: "A glitter bomb",
  };
  const MAX_WAITING = 3;

  /* ── Loading the baked frames ─────────────────────────── */
  const cache = new Map();
  function load(id) {
    if (!cache.has(id)) {
      const base = `gotchu/fx/${id}/`;
      const p = fetch(base + "frames.json")
        .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then((meta) => Promise.all(meta.sheets.map((s) => {
          const img = new Image();
          img.decoding = "async";
          img.src = base + s;
          return img.decode().then(() => img);
        })).then((sheets) => ({ meta, sheets })));
      p.catch(() => cache.delete(id));
      cache.set(id, p);
    }
    return cache.get(id);
  }

  /* ── Canvas size and drawing ──────────────────────────── */
  let dpr = 1, cw = 0, ch = 0;
  let hits = [];        // resting hits, redrawn after a resize
  let baseline = 0;     // opaque samples right after the last hit came to rest
  let busy = false;

  function size() {
    const r = messC.getBoundingClientRect();
    if (!r.width) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    if (w === cw && h === ch) return;
    cw = w; ch = h;
    for (const c of [messC, flyC]) { c.width = cw; c.height = ch; }
    mctx.clearRect(0, 0, cw, ch);
    for (const hit of hits) drawFrame(mctx, hit, hit.seq.meta.count - 1);
    if (hits.length) baseline = opaque();
  }

  // Where the 450 x 600 baked frame sits: a little wider than the phone, over its upper middle.
  function dest(hit) {
    const w = cw * 0.94;
    const h = (w * hit.seq.meta.height) / hit.seq.meta.width;
    return { x: (cw - w) / 2 + hit.ox * cw, y: (ch - h) / 2 - ch * 0.05 + hit.oy * ch, w, h };
  }

  function drawFrame(ctx, hit, i) {
    const f = hit.seq.meta.frames[i];
    if (!f) return;
    const [s, sx, sy, w, h, dx, dy] = f;
    const d = dest(hit);
    const k = d.w / hit.seq.meta.width;
    ctx.save();
    if (hit.flip) { ctx.translate(2 * d.x + d.w, 0); ctx.scale(-1, 1); }
    ctx.drawImage(hit.seq.sheets[s], sx, sy, w, h, d.x + dx * k, d.y + dy * k, w * k, h * k);
    ctx.restore();
  }

  // Counts opaque pixels on a sparse grid: enough to tell how much mess is left.
  function opaque() {
    if (!cw) return 0;
    const data = mctx.getImageData(0, 0, cw, ch).data;
    let n = 0;
    for (let i = 3; i < data.length; i += 4 * 9) if (data[i] > 28) n++;
    return n;
  }

  /* ── Throwing ─────────────────────────────────────────── */
  function say(text) { status.textContent = text; }
  function setBusy(on) { busy = on; if (on) play.setAttribute("data-busy", ""); else play.removeAttribute("data-busy"); }

  async function throwItem(id, first) {
    if (busy) return;
    if (hits.length >= MAX_WAITING) {
      say(`${MAX_WAITING} to clean. Wipe some off first.`);
      nudge();
      return;
    }
    setBusy(true);
    play.classList.remove("is-turn");
    let seq;
    try { seq = await load(id); } catch {
      setBusy(false);
      say("That one didn’t load. Try another.");
      return;
    }
    size();
    const hit = first
      ? { seq, flip: false, ox: 0, oy: 0 }
      : { seq, flip: Math.random() < 0.5, ox: (Math.random() - 0.5) * 0.14, oy: (Math.random() - 0.5) * 0.12 };
    if (!reduce.matches) await animate(hit);
    rest(hit, id, first);
    setBusy(false);
  }

  function animate(hit) {
    return new Promise((resolve) => {
      const { meta } = hit.seq;
      const frameMs = 1000 / meta.fps;
      let start = null, shown = -1;
      const tick = (t) => {
        if (start === null) start = t;
        const i = Math.min(meta.count - 1, Math.floor((t - start) / frameMs));
        if (i !== shown) {
          shown = i;
          fctx.clearRect(0, 0, cw, ch);
          drawFrame(fctx, hit, i);
          if (i === meta.impactFrame) impact();
        }
        if (i < meta.count - 1) requestAnimationFrame(tick);
        else { fctx.clearRect(0, 0, cw, ch); resolve(); }
      };
      requestAnimationFrame(tick);
    });
  }

  function impact() {
    // Phones that allow it get a tap of haptics, but only once the visitor has touched the page.
    const active = navigator.userActivation ? navigator.userActivation.hasBeenActive : false;
    if (active && navigator.vibrate) { try { navigator.vibrate(18); } catch { /* not allowed */ } }
    phone.animate(
      [
        { transform: "translate(0, 0)" },
        { transform: "translate(-7px, 5px) rotate(-.6deg)" },
        { transform: "translate(5px, -3px) rotate(.4deg)" },
        { transform: "translate(-2px, 2px)" },
        { transform: "translate(0, 0)" },
      ],
      { duration: 320, easing: "ease-out" },
    );
  }

  function rest(hit, id, first) {
    hits.push(hit);
    drawFrame(mctx, hit, hit.seq.meta.count - 1);
    baseline = opaque();
    stage.classList.add("is-dirty");
    wipeBtn.hidden = false;
    if (first) say("Gotchu! Now wipe it off: drag across the phone.");
    else if (hits.length >= MAX_WAITING) say(`${NAMES[id]} landed. That’s ${MAX_WAITING} to clean.`);
    else say(`${NAMES[id]} landed. Wipe it off, or throw another.`);
  }

  function nudge() {
    if (reduce.matches) return;
    wipeBtn.animate([{ transform: "scale(1)" }, { transform: "scale(1.12)" }, { transform: "scale(1)" }], { duration: 360, easing: "cubic-bezier(.34,1.56,.64,1)" });
  }

  /* ── Wiping ───────────────────────────────────────────── */
  let wiping = false, last = null, lastCheck = 0;

  function point(e) {
    const r = messC.getBoundingClientRect();
    return { x: (e.clientX - r.left) * dpr, y: (e.clientY - r.top) * dpr };
  }

  function scrub(a, b) {
    mctx.save();
    mctx.globalCompositeOperation = "destination-out";
    mctx.lineCap = "round";
    mctx.lineJoin = "round";
    mctx.lineWidth = cw * 0.2;
    mctx.beginPath();
    mctx.moveTo(a.x, a.y);
    mctx.lineTo(b.x + 0.01, b.y);
    mctx.stroke();
    mctx.restore();
  }

  function check() {
    if (!hits.length) return;
    const left = opaque();
    if (left < baseline * 0.07 || left < 30) clean();
  }

  messC.addEventListener("pointerdown", (e) => {
    if (!hits.length) return;
    e.preventDefault();
    wiping = true;
    messC.setPointerCapture(e.pointerId);
    last = point(e);
    scrub(last, last);
  });
  messC.addEventListener("pointermove", (e) => {
    if (!wiping) return;
    const p = point(e);
    scrub(last, p);
    last = p;
    const now = performance.now();
    if (now - lastCheck > 180) { lastCheck = now; check(); }
  });
  const stop = () => { if (!wiping) return; wiping = false; check(); };
  messC.addEventListener("pointerup", stop);
  messC.addEventListener("pointercancel", stop);

  // The button: a squeegee sweeps across in 450 ms.
  wipeBtn.addEventListener("click", () => {
    if (!hits.length || busy) return;
    if (reduce.matches) { clean(); return; }
    setBusy(true);
    const t0 = performance.now();
    const sweep = (t) => {
      const p = Math.min(1, (t - t0) / 450);
      const eased = 1 - Math.pow(1 - p, 3);
      mctx.clearRect(0, 0, cw * eased, ch);
      if (p < 1) requestAnimationFrame(sweep);
      else { setBusy(false); clean(); }
    };
    requestAnimationFrame(sweep);
  });

  function clean() {
    mctx.clearRect(0, 0, cw, ch);
    hits = [];
    baseline = 0;
    wiping = false;
    stage.classList.remove("is-dirty");
    wipeBtn.hidden = true;
    say("All clean. Your turn: throw one back.");
    sparkle();
    play.classList.remove("is-turn");
    void play.offsetWidth;
    play.classList.add("is-turn");
  }

  function sparkle() {
    if (reduce.matches) return;
    const spots = [[22, 24], [74, 20], [50, 38], [30, 56], [70, 52], [46, 70]];
    for (const [x, y] of spots) {
      const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      s.setAttribute("viewBox", "0 0 24 24");
      s.setAttribute("class", "gt-spark");
      s.setAttribute("aria-hidden", "true");
      s.innerHTML = '<path fill="currentColor" d="M12 0c1 6.5 5.5 11 12 12-6.5 1-11 5.5-12 12-1-6.5-5.5-11-12-12C6.5 11 11 6.5 12 0z"/>';
      s.style.left = `${x + (Math.random() - 0.5) * 8}%`;
      s.style.top = `${y + (Math.random() - 0.5) * 6}%`;
      s.style.animationDelay = `${Math.random() * 0.25}s`;
      stage.appendChild(s);
      setTimeout(() => s.remove(), 1300);
    }
  }

  /* ── Wiring ───────────────────────────────────────────── */
  for (const chip of chips) {
    chip.addEventListener("click", () => throwItem(chip.dataset.gtThrow, false));
    // Start fetching an item's frames as soon as someone shows interest in it.
    const warm = () => load(chip.dataset.gtThrow).catch(() => {});
    chip.addEventListener("pointerenter", warm, { once: true });
    chip.addEventListener("focus", warm, { once: true });
  }

  if ("ResizeObserver" in window) new ResizeObserver(() => size()).observe(messC);
  else window.addEventListener("resize", size);
  size();

  // The first hit: an egg lands on the phone shortly after the hero comes into view.
  load("egg").catch(() => {});
  let thrown = false;
  const first = () => {
    if (thrown) return;
    thrown = true;
    setTimeout(() => { if (!hits.length && !busy) throwItem("egg", true); }, reduce.matches ? 0 : 700);
  };
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { io.disconnect(); first(); }
    }, { threshold: 0.45 });
    io.observe(stage);
  } else first();
})();
