{
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)], root = document.documentElement;
  const nf = n => Math.round(n).toLocaleString('en');

  // Motion stops when the device asks for less of it, or when the visitor presses "Pause motion"
  const sea = typeof Dive === 'object' ? Dive : {}, still = sea.still || { matches: false }, pause = $('#motion'), setStill = on => {
    still.paused = on; root.classList.toggle('paused', on); pause.lastElementChild.textContent = on ? 'Play motion' : 'Pause motion'; sea.refresh?.();
    try { on ? sessionStorage.setItem('still', 1) : sessionStorage.removeItem('still'); } catch { /* the choice then lasts for this page only */ }
  };
  let kept = null; try { kept = sessionStorage.getItem('still'); } catch { /* storage is switched off */ }
  if (pause) { if (kept) setStill(true); pause.onclick = () => setStill(!still.paused); }

  /* Section navigation */
  const marks = $$('[data-nav]'), list = $('#rail ul');
  list.innerHTML = marks.map(s => `<li><a href="#${s.id}">${s.dataset.nav}</a></li>`).join('');
  const menu = $('#menu'), rail = $('#rail'), setMenu = on => { rail.classList.toggle('open', on); menu.setAttribute('aria-expanded', on); menu.textContent = on ? 'Close' : 'Menu'; };
  menu.onclick = () => setMenu(!rail.classList.contains('open'));
  list.onclick = () => setMenu(false);
  addEventListener('keydown', e => { if (e.key === 'Escape' && rail.classList.contains('open')) { setMenu(false); menu.focus(); } });

  /* The HyDAI LK stages */
  const stages = [
    ['Plan', 'plan', 'Draw the survey area and let the platform lay the lines.', ['Survey lines set by sonar, depth and IHO S-44 order', 'A go, caution or no-go score from sea and weather', 'A simulator that replays the plan hour by hour'], 'Plan panel with the five IHO S-44 orders and a GEBCO depth check'],
    ['Field', 'field', 'Quick answers while the boat is moving.', ['Seven-day marine forecast and live hazard feed', 'Sound velocity casts compared on one plot', 'Offline calculators for swath, spacing and line time'], 'Calculator showing a swath width of 103.92 metres at 30 metres depth and 120 degrees'],
    ['QC', 'qc', 'Find the problem before the client does.', ['Messy files read and cleaned by an import wizard', 'Coverage checked cell by cell against S-44', 'Main and check lines compared at every crossing'], 'IHO S-44 wizard asking where the survey area is'],
    ['Analyse', 'analyse', 'Turn soundings into numbers someone can act on.', ['Volumes and dredge change from a TIN surface', 'Cross sections drawn straight on the map', 'Satellite-derived bathymetry with blocked validation'], 'Satellite-derived bathymetry panel'],
    ['Deliver', 'deliver', 'Hand over work that explains itself.', ['Print-ready plan sheets with contours and title block', 'DXF drawings opened in the browser', 'A handoff certificate that checks the data is really there'], 'Plan sheet panel with map templates'],
  ];
  const pics = f => `img/hydai-${f}-420.webp 420w, img/hydai-${f}.webp 838w`;
  const tabs = $('#stages'), panel = $('#stage'), shot = $('#shot');
  tabs.innerHTML = stages.map((s, i) => `<button role="tab" id="tab-${s[1]}" aria-controls="stage" data-i="${i}">${s[0]}</button>`).join('');
  const show = i => {
    [...tabs.children].forEach((b, j) => { b.setAttribute('aria-selected', i === j); b.tabIndex = i === j ? 0 : -1; });
    const [n, f, line, pts, alt] = stages[i]; panel.setAttribute('aria-labelledby', 'tab-' + f);
    panel.innerHTML = `<p>${line}</p><ul>${pts.map(p => `<li>${p}</li>`).join('')}</ul>`; shot.srcset = pics(f); shot.src = `img/hydai-${f}.webp`; shot.alt = `HyDAI LK, ${n} stage: ${alt}`;
  };
  tabs.onclick = e => e.target.dataset.i && show(+e.target.dataset.i);
  tabs.onkeydown = e => { const k = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (k) { const i = (+document.activeElement.dataset.i + k + 5) % 5; show(i); tabs.children[i].focus(); } };
  show(0);

  /* First screen: the project being built now, shown stage by stage. Runs through twice, then rests; hovering holds it. */
  const nowCard = $('.now'), nowShot = $('.now-shot'), nowRow = $('.now-stages'); let step = 0;
  nowRow.innerHTML = stages.map(s => `<span>${s[0]}</span>`).join('');
  const mark = i => [...nowRow.children].forEach((e, j) => e.classList.toggle('on', i === j)); mark(0);
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const turn = setInterval(async () => {
      if (still.matches || document.hidden || scrollY > innerHeight * .6 || nowCard.matches(':hover,:focus-visible') || !root.matches('.ready,.flat') && performance.now() < 15e3) return; // the sea loads first
      const i = ++step % 5, im = new Image(838, 1520); im.alt = ''; im.sizes = nowShot.lastElementChild.sizes; im.srcset = pics(stages[i][1]); im.src = `img/hydai-${stages[i][1]}.webp`; if (step >= 10) clearInterval(turn);
      try { await im.decode(); } catch { return; }
      const old = nowShot.lastElementChild; nowShot.append(im); im.animate([{ opacity: 0 }, { opacity: 1 }], 500).onfinish = () => old.remove(); mark(i);
    }, 2600);
  }

  /* Plan a survey: swath = 2 x depth x tan(angle / 2) */
  const fan = $('#fan'), fx = fan.getContext('2d');
  let S = {}, t0 = 0, busy = false, fanSeen = false;
  const calc = () => {
    const d = +$('#d').value, a = +$('#a').value, o = +$('#o').value, swath = 2 * d * Math.tan(a * Math.PI / 360), gap = swath * (1 - o / 100), n = Math.max(1, Math.ceil((1000 - swath) / gap - 1e-9) + 1);
    S = { d, a, o, swath, gap, n }; $('#dO').textContent = d + ' m'; $('#aO').textContent = a + '°'; $('#oO').textContent = o + '%';
    $('#plan').innerHTML = `Each pass covers <b>${nf(swath)} m</b>. One square kilometre takes <b>${n} line${n > 1 ? 's' : ''}</b>, about ${nf(n)} km of sailing.`;
    t0 = performance.now(); if (!busy) { busy = true; requestAnimationFrame(paint); }
  };
  const paint = now => {
    const w = fan.clientWidth, h = fan.clientHeight, r = Math.min(devicePixelRatio || 1, 2); if (!w) { busy = false; return; }
    if (fan.width !== w * r | 0) { fan.width = w * r; fan.height = h * r; } fx.setTransform(r, 0, 0, r, 0, 0); fx.clearRect(0, 0, w, h);
    const top = h * .4, k = w / 1000, { d, swath, gap, n } = S, T = still.matches ? 1 : Math.min(1, (now - t0) / 3800), pos = T * n, cur = Math.min(n - 1, pos | 0), f = T >= 1 ? 1 : pos - cur;
    const lx = i => n === 1 ? 500 : Math.min(swath / 2 + i * gap, 1000 - swath / 2);
    // side view at true scale, zoomed so the whole beam fits: the angle you set is the angle you see
    const sea = 34, room = top - sea - 34, z = Math.min(w * .86 / swath, room / d), bed = sea + d * z, vx = w / 2, hs = swath / 2 * z, half = swath / 2 * k;
    fx.fillStyle = '#0c5a66'; fx.fillRect(0, sea, w, bed - sea); fx.fillStyle = '#d9c58a'; fx.fillRect(0, bed, w, top - bed - 8);
    const g = fx.createLinearGradient(0, sea, 0, bed); g.addColorStop(0, '#ffd0e8'); g.addColorStop(1, '#ff9fd066'); fx.fillStyle = g; fx.beginPath(); fx.moveTo(vx, sea + 3); fx.lineTo(vx - hs, bed); fx.lineTo(vx + hs, bed); fx.fill();
    fx.fillStyle = '#b3246f'; fx.fillRect(vx - hs, bed, hs * 2, 5);
    fx.fillStyle = '#fff'; fx.beginPath(); fx.moveTo(vx - 14, sea - 6); fx.lineTo(vx + 14, sea - 6); fx.lineTo(vx + 8, sea + 6); fx.lineTo(vx - 8, sea + 6); fx.fill(); fx.fillRect(vx - 5, sea - 16, 10, 10);
    // plan view: one kilometre across, strips painted as the boat runs them
    const H = h - top; fx.save(); fx.beginPath(); fx.rect(0, top, w, H); fx.clip(); fx.fillStyle = '#07303c'; fx.fillRect(0, top, w, H);
    for (let i = 0; i <= cur; i++) { const p = i < cur ? 1 : f, X = lx(i) * k, len = H * p, y = i % 2 ? top : top + H - len; fx.fillStyle = 'rgba(95,205,200,.42)'; fx.fillRect(X - half, y, half * 2, len); }
    for (let i = 0; i <= cur; i++) { const p = i < cur ? 1 : f, X = lx(i) * k, len = H * p, y = i % 2 ? top : top + H - len; fx.fillStyle = '#ff9fd0'; fx.fillRect(X - .75, y, 1.5, len); }
    if (T < 1) { const X = lx(cur) * k, Y = cur % 2 ? top + H * f : top + H * (1 - f), s = cur % 2 ? 1 : -1; fx.fillStyle = '#fff'; fx.beginPath(); fx.moveTo(X, Y + s * 9); fx.lineTo(X - 5, Y - s * 6); fx.lineTo(X + 5, Y - s * 6); fx.fill(); }
    fx.restore(); fx.fillStyle = '#fff'; fx.font = '600 14px Archivo, Arial'; fx.fillText('Seen from behind the boat', 10, 20); fx.fillText('Seen from above, 1 km across', 10, h - 12);
    if (T < 1) requestAnimationFrame(paint); else busy = false;
  };
  for (const id of ['d', 'a', 'o']) $('#' + id).oninput = calc; calc();
  new IntersectionObserver(([e]) => { if (e.isIntersecting && !fanSeen) { fanSeen = true; calc(); } }, { threshold: .4 }).observe(fan);
  addEventListener('resize', () => { if (!busy) { busy = true; requestAnimationFrame(paint); } });

  /* Services: the sample chart is surveyed into view, strip by strip, the first time it is seen. Without motion it is simply there. */
  const plot = $('#plot');
  if (!still.matches && 'IntersectionObserver' in window) {
    const c = document.createElement('canvas'), g = c.getContext('2d'); c.setAttribute('aria-hidden', 'true'); plot.append(c);
    const draw = T => {
      const w = plot.clientWidth, h = plot.clientHeight, r = Math.min(devicePixelRatio || 1, 2), n = Math.max(4, Math.round(w / 80)), s = w / n; if (c.width !== Math.round(w * r)) c.width = Math.round(w * r); if (c.height !== Math.round(h * r)) c.height = Math.round(h * r); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h);
      const pos = Math.min(T * n, n), i = Math.min(n - 1, pos | 0), f = pos - i, down = i % 2 === 0, y = down ? f * h : h - f * h;
      g.fillStyle = '#e4f1f0'; g.fillRect((i + 1) * s, 0, w, h); g.fillRect(i * s, down ? y : 0, s + 1, down ? h - y : y);
      g.strokeStyle = '#0b2b3538'; g.lineWidth = 1; g.setLineDash([6, 7]); g.beginPath(); for (let k = i; k < n; k++) { g.moveTo((k + .5) * s, k === i && down ? y : 0); g.lineTo((k + .5) * s, k === i && !down ? y : h); } g.stroke(); g.setLineDash([]);
      if (T < 1) { const x = (i + .5) * s, d = down ? 1 : -1; g.fillStyle = '#ff9fd088'; g.beginPath(); g.moveTo(x, y + d * 2); g.lineTo(x - s / 2, y - d * 10); g.lineTo(x + s / 2, y - d * 10); g.fill(); g.fillStyle = '#b3246f'; g.fillRect(i * s, y - 1.5, s, 3); g.beginPath(); g.moveTo(x, y + d * 20); g.lineTo(x - 7, y + d * 5); g.lineTo(x - 7, y - d * 9); g.lineTo(x + 7, y - d * 9); g.lineTo(x + 7, y + d * 5); g.fill(); }
    };
    draw(0); let t1 = 0; const go = now => { t1 ||= now; const T = Math.min(1, (now - t1) / 6500); if (T >= 1 || still.matches) { c.remove(); return; } draw(T); requestAnimationFrame(go); };
    const see = new IntersectionObserver(([e]) => { if (e.isIntersecting) { see.disconnect(); requestAnimationFrame(go); } }, { threshold: .3 }); see.observe(plot); const fit = new ResizeObserver(() => { if (!t1) draw(0); }); fit.observe(plot);
  }

  /* Contact: the chosen need fills in the email */
  const needs = ['A bathymetric map', 'Custom GIS software', 'A web map or dashboard', 'A survey partner', 'A demo of HyDAI LK', 'Something else'];
  $('#needs').innerHTML = needs.map((n, i) => `<label><input type="radio" name="need" id="need-${i}" value="${n}"><span>${n}</span></label>`).join('');
  const mail = () => { const n = $('#needs input:checked')?.value; $('#mail').href = 'mailto:sjpjanitha@gmail.com' + (n ? `?subject=${encodeURIComponent(n)}&body=${encodeURIComponent(`Hello Janitha,\n\nI'm looking for: ${n.toLowerCase().replace('gis', 'GIS').replace('hydai lk', 'HyDAI LK')}\nLocation of the site:\nData I already have:\nWhen I need it:\n\n`)}` : ''); };
  $('#needs').onchange = mail;
  $$('[data-need]').forEach(a => a.addEventListener('click', () => { $(`#need-${needs.indexOf(a.dataset.need)}`).checked = true; mail(); }));
  $('#copy').onclick = async e => { const b = e.currentTarget; try { await navigator.clipboard.writeText('sjpjanitha@gmail.com'); b.textContent = 'Address copied'; } catch { getSelection().selectAllChildren($('.address')); b.textContent = 'Address selected, now copy it'; } setTimeout(() => b.textContent = 'Copy my address', 2500); };

  /* The dive */
  const stops = $$('[data-cam]'), sheet = $('.sheet'), depth = $('#depth');
  const spots = [['Ports and harbours', 79.85, 6.95, 'colombo'], ['Coastal planning', 81.23, 8.57, 'trincomalee'], ['Depth from space', 79.91, 8.98, 'mannar'], ['Farms and plantations', 80.9, 6.37, 'sevanagala'], ['Land surveys', 80.77, 6.71, 'belihuloya'], ['Gulf of Mannar', 78.72, 7.75, 'w'], ['Indian Ocean', 80.9, 5.35, 'w'], ['Bay of Bengal', 81.6, 9.7, 'w']];
  const tags = spots.map(s => { const e = document.createElement('span'); e.textContent = s[0]; if (s[3] === 'w') e.className = 'water'; $('#places').append(e); return e; });
  let lastY = scrollY, spans = [], tops = [], sheetAt = [0, 0], stale = true, now = null, current = null, live = false;
  const measure = () => { const v = innerHeight; spans = stops.map(e => { const r = e.getBoundingClientRect(), t = r.top + scrollY, m = t + r.height / 2, pad = Math.min(v * .38, r.height / 2); return { e, a: Math.min(m, t + pad), b: Math.max(m, t + r.height - pad) }; });
    tops = marks.map(m => m.getBoundingClientRect().top + scrollY); const r = sheet.getBoundingClientRect(); sheetAt = [r.top + scrollY, r.bottom + scrollY]; stale = true; };
  const scroll = () => {
    const mid = scrollY + innerHeight / 2; let i = 0; while (i < spans.length - 1 && mid > spans[i + 1].a) i++;
    const A = spans[i], B = spans[Math.min(i + 1, spans.length - 1)], f = mid <= A.b || A === B ? 0 : Math.min(1, (mid - A.b) / (B.a - A.b));
    if (live) { const box = e => Math.max(-1, Math.min(1, (mid - (e.a + e.b) / 2) / innerHeight * 1.4)); Dive.setView(A.e.dataset.cam, B.e.dataset.cam, f, +A.e.dataset.side, +B.e.dataset.side, box(A) * (1 - f) + box(B) * f); Dive.hurry(Math.abs(scrollY - lastY) / 30); } lastY = scrollY;
    const near = (f > .5 ? B : A).e; if (near !== current) { current = near; root.classList.toggle('away', near !== stops[0]); arrive(near); }
    let nav = marks[0]; marks.forEach((m, i) => { if (tops[i] - scrollY < innerHeight * .5) nav = m; });
    if (nav !== now) { now = nav; list.querySelectorAll('a').forEach(a => a.hash === '#' + nav.id ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')); }
    const r = { top: sheetAt[0] - scrollY, bottom: sheetAt[1] - scrollY }; root.classList.toggle('onsheet', r.top < innerHeight * .45 && r.bottom > innerHeight * .55);
    if (live) Dive.run(!document.hidden && !(r.top <= 0 && r.bottom >= innerHeight));
  };
  const AUTO = { contact: [80.56, 5.45] };
  const pinged = new Set();
  const arrive = e => { const c = e.dataset.cam, p = AUTO[c]; if (!live || !p || pinged.has(c)) return; pinged.add(c); setTimeout(() => { if (current === e) Dive.ping(Dive.x(p[0]), Dive.z(p[1])); }, c === 'surface' ? 900 : 700); };

  const box = $('#sounding'); let hit = null, timer;
  addEventListener('click', e => {
    if (!live || e.target.closest('a,button,input,label,header,nav,footer,#echo,#greet,.stop,.sheet,.about,canvas#fan,[role=tabpanel]') || String(getSelection())) return;
    const p = Dive.pick(e.clientX, e.clientY); if (!p) return; const m = Dive.ping(p.x, p.z); if (m === null) return; hit = { ...p, m };
    box.innerHTML = m < 0 ? `<b>${nf(-m)} m deep</b>The echo is back in ${(-m * 2 / 1500).toFixed(1)} s` : `<b>${nf(m)} m high</b>That is dry land. Try the sea.`;
    box.classList.add('on'); clearTimeout(timer); timer = setTimeout(() => { box.classList.remove('on'); hit = null; }, 5000);
  });

  /* A tag rides with the boat, satellite or drone: what it is doing, the real height or depth below it, and the ground it has just crossed. */
  const tag = $('#track'), tagT = tag.children[0], tagV = tag.children[1], trace = tag.children[2], tx = trace.getContext('2d'); let path = [], run = '', tick = 0, tagW = 164, tagH = 90, tagBox = null;
  const WHAT = { boat: 'Multibeam', drone: 'Drone survey', pin: 'Field mapping' };
  const plotTrace = () => {
    const lo = Math.min(-20, ...path), hi = Math.max(20, ...path), W = 140, H = 34, yy = v => 3 + (hi - v) / (hi - lo) * (H - 7); tx.clearRect(0, 0, W, H);
    if (lo < -20) { tx.fillStyle = '#bfe3e0'; tx.fillRect(0, yy(0), W, H - yy(0)); }
    if (path.length > 1) { tx.beginPath(); tx.moveTo(0, H); path.forEach((v, i) => tx.lineTo(i / 63 * W, yy(v))); tx.lineTo((path.length - 1) / 63 * W, H); tx.fillStyle = '#d9c58a'; tx.fill(); tx.beginPath(); path.forEach((v, i) => tx[i ? 'lineTo' : 'moveTo'](i / 63 * W, yy(v))); tx.strokeStyle = '#b3246f'; tx.lineWidth = 2; tx.stroke(); }
  };
  const follow = (go, clear) => {
    if (!go?.kind || !go.w) { tag.style.opacity = 0; if (!go) path = []; return; }
    if (run !== go.name || !go.busy && path.line !== go.line) { run = go.name; path = []; path.line = go.line; }
    const fresh = path.length === 0; if (go.busy && ++tick % 3 === 0) { path.push(go.e || 0); if (path.length > 64) path.shift(); }
    const t = go.kind === 'sat' ? `Satellite pass ${go.line} of ${go.n}` : `${WHAT[go.kind]}, ${go.kind === 'boat' ? 'line' : go.kind === 'pin' ? 'row' : 'strip'} ${go.line} of ${go.n}`; if (tagT.textContent !== t) tagT.textContent = t;
    if (tick % 9 === 0) tagV.textContent = go.e < 0 ? `${nf(-go.e)} m deep` : `${nf(go.e || 0)} m high`;
    if (fresh || go.busy && tick % 3 === 0) plotTrace();
    const q = Dive.project(go.x, go.y, go.z); let on = false; if (q) for (const [dx, dy] of [[18, -tagH - 12], [-tagW - 18, -tagH - 12], [18, 16], [-tagW - 18, 16]]) { const X = q[0] + dx, Y = q[1] + dy; if (Y > 62 && Y + tagH < innerHeight - 8 && clear(X, Y, tagW, tagH)) { on = true; tagBox = { left: X, right: X + tagW, top: Y, bottom: Y + tagH }; tag.style.transform = `translate(${X.toFixed(1)}px,${Y.toFixed(1)}px)`; break; } }
    tag.style.opacity = on ? 1 : 0;
  };

  // Reading positions back from the page is slow, so it happens a few times a second; in between, whatever scrolls is moved by the distance scrolled.
  const words = $$('#surface h1, #surface .lead, main > section :is(h2, h3, p, ul, label, .btn, figure, canvas, fieldset, dl)'), solid = $$('#surface .text > *, .about, .stop, .hydai, .swath, .kit, #contact .text, #toolkit > *'), pinned = $$('#depth, #ask, #greet, #echo, #hail');
  let L = { at: 0, edge: 0, solid: [], words: [], pinned: [], tags: [] };
  const look = () => {
    const t = performance.now(); if (!stale && t - L.at < 250) return; stale = false;
    const Y = scrollY, page = e => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top + Y, bottom: r.bottom + Y }; }, some = r => r.right > r.left;
    L = { at: t, edge: rail.offsetWidth < 300 ? rail.getBoundingClientRect().left : innerWidth, solid: solid.map(page).filter(some), words: words.map(page).filter(some), pinned: pinned.map(e => e.getBoundingClientRect()).filter(some), tags: tags.map(e => [e.offsetWidth, e.offsetHeight]) };
    tagW = tag.offsetWidth; tagH = tag.offsetHeight;
  };
  const onScreen = list => { const Y = scrollY, H = innerHeight, out = []; for (const r of list) if (r.bottom > Y && r.top < Y + H) out.push({ left: r.left, right: r.right, top: r.top - Y, bottom: r.bottom - Y }); return out; };
  let shown = '', up = false;
  const frame = s => {
    look();
    if (!up) { up = true; requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('ready'))); } // swap the still picture for the live sea once it has really been drawn
    const txt = s.under ? `<span>${nf(s.depth / 10) * 1 ? nf(Math.round(s.depth / 10) * 10) : 0} m</span><small>${s.floor < 0 ? `seabed at ${nf(-s.floor)} m` : ''}</small>` : '<span>Surface</span><small>0 m</small>';
    if (txt !== shown) depth.innerHTML = shown = txt;
    const c = current?.dataset.cam;
    // a map label never sits on top of text, a card or the depth rail
    const edge = L.edge, blocks = [...onScreen(L.solid), ...L.pinned];
    const clear = (x, y, w, h) => x > 4 && x + w < edge - 6 && !blocks.some(r => x - 10 < r.right && x + w > r.left && y < r.bottom && y + h > r.top);
    follow(s.go, clear); if (+tag.style.opacity) blocks.push(tagBox); // place names give way to the tag
    if (s.go) { const g = s.go, q = Dive.project(g.x, g.y, g.z), m = innerWidth < 761 ? 26 : 44; Dive.job.shy = !!q && onScreen(L.words).some(r => q[0] + m > r.left && q[0] - m < r.right && q[1] + m * .6 > r.top && q[1] - m * .6 < r.bottom); }
    spots.forEach(([, lo, la, k], i) => {
      const el = tags[i], home = c === 'surface' && innerWidth > 760; let on = !s.under && (k === 'w' ? home : c === k || home && k !== 'belihuloya');
      if (on) { const X = Dive.x(lo), Z = Dive.z(la), q = Dive.project(X, Math.max(0, Dive.elevation(X, Z) || 0) * Dive.K, Z); on = !!q && clear(q[0], q[1] - 12, ...L.tags[i]); if (q) el.style.transform = `translate(${q[0].toFixed(1)}px,${(q[1] - 12).toFixed(1)}px)`; }
      el.style.opacity = on ? 1 : 0;
    });
    if (hit) { const q = Dive.project(hit.x, s.under ? hit.m * Dive.K : Math.max(0, hit.m * Dive.K), hit.z); if (q) box.style.transform = `translate(${Math.min(Math.max(8, q[0] + 14), edge - box.offsetWidth - 8)}px,${Math.max(70, q[1] - box.offsetHeight - 10)}px)`; }
  };
  addEventListener('scroll', scroll, { passive: true }); addEventListener('resize', () => { measure(); scroll(); }); document.addEventListener('visibilitychange', scroll);
  new ResizeObserver(() => { measure(); scroll(); }).observe(document.body);
  measure(); scroll();
  const hint = $('.hint'), hintText = hint.textContent; Dive.onFrame = frame;
  new Promise(go => { requestAnimationFrame(() => setTimeout(go)); setTimeout(go, 400); }).then(() => Dive.init($('#sea'), () => { live = true; current = null; root.classList.remove('flat'); hint.textContent = hintText; measure(); scroll(); })).catch(e => { console.warn('The 3D sea could not start:', e.message); root.classList.add('flat'); hint.textContent = 'Scroll to dive.'; });
}
