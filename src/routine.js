/* Autophagy 알람기 화면. app.js 다음에 불러오고, 한국어 화면에만 들어간다. */
(() => {
  'use strict';
  const RJ = window.RJ, app = document.getElementById('rt-app');
  if (!RJ || !app) return;
  const { store, track } = RJ, R = Routine, DOW = ['일', '월', '화', '수', '목', '금', '토'], ORDER = [1, 2, 3, 4, 5, 6, 0];
  const $ = s => document.querySelector(s), esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let c = R.clean(store.get('routine', null)), sel = new Date().getDay(), sound = false, ctx = null, beep = 0, queue = [], snoozed = [], last = Date.now(), minute = '', stopAt = 0;
  const now = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60; };
  const today = () => new Date().getDay();

  /* ───────── 24시간 시계 ───────── */
  const pt = (m, r) => { const a = m / 720 * Math.PI - Math.PI / 2; return [(150 + r * Math.cos(a)).toFixed(1), (150 + r * Math.sin(a)).toFixed(1)]; };
  const arc = (a, b, r) => { const l = ((b - a) % 1440 + 1440) % 1440; return `M${pt(a, r)}A${r} ${r} 0 ${l > 720 ? 1 : 0} 1 ${pt(b, r)}`; };
  function dial() {
    const w = sel, live = w === today(), end = R.endMin(c), first = R.firstMin(c, w), wk = R.mn(c.wake), n = now();
    let h = '<circle cx="150" cy="150" r="112" class="rd-bg"/>';
    for (let i = 0; i < 24; i += 6) { const [x, y] = pt(i * 60, 141); h += `<text x="${x}" y="${+y + 5}">${i}</text>`; }
    h += `<path d="${arc(end, first, 112)}" class="rd-fast"/><path d="${arc(wk - c.sleep * 60 + 1440, wk, 86)}" class="rd-sleep"/>`;
    R.day(c, w).forEach(x => { if (x.on) { const [a, b] = pt(x.m, 112); h += `<circle cx="${a}" cy="${b}" r="4.5" class="rd-dot"/>`; } });
    if (live) { const [a, b] = pt(n, 97), [p, q] = pt(n, 127); h += `<path d="M${a} ${b}L${p} ${q}" class="rd-now"/>`; }
    h += `<text x="150" y="142" class="rd-l">공복</text><text x="150" y="168" class="rd-v">${R.dur(R.fastLen(c, w))}</text>`;
    $('#rt-dial').innerHTML = h;
  }
  /* ───────── 다음 알람과 지금 상태 ───────── */
  function status() {
    const w = today(), n = now(), A = R.day(c, w), end = R.endMin(c), first = R.firstMin(c, w);
    const prev = R.day(c, (w + 6) % 7).filter(x => x.m >= 1440).map(x => Object.assign({}, x, { m: x.m - 1440 }));
    const next = prev.concat(A).filter(x => x.on && x.m > n).sort((a, b) => a.m - b.m)[0] || R.day(c, (w + 1) % 7).filter(x => x.on).map(x => Object.assign({}, x, { m: x.m + 1440 }))[0];
    $('#rt-next').innerHTML = next ? `${esc(next.label)}` : '켜 둔 알람이 없습니다';
    $('#rt-when').textContent = next ? `${next.m >= 1440 ? '내일 ' : ''}${next.t} · ${R.dur(Math.ceil(next.m - n))} 뒤` : '';
    $('#rt-state').textContent = n < first ? `공복 ${R.dur(1440 - end + n)}째. 첫 식사까지 ${R.dur(Math.ceil(first - n))} 남았습니다.`
      : n >= end ? `공복 ${R.dur(n - end)}째. 내일 ${R.hm(R.firstMin(c, (w + 1) % 7))}에 첫 식사입니다.` : `식사 시간대입니다. ${R.hm(end)}에 마치세요.`;
  }
  function list() {
    $('#rt-days').innerHTML = ORDER.map(w => `<button type="button" data-day="${w}" aria-pressed="${w === sel}">${DOW[w]}</button>`).join('');
    const n = now(), live = sel === today();
    $('#rt-list').innerHTML = R.day(c, sel).map(x => `<li class="${live && x.m <= n ? 'past' : ''}"><b class="num">${x.t}</b><div><strong>${esc(x.label)}</strong><small>${x.m >= 1440 ? '자정을 넘긴 시각. ' : ''}${esc(x.detail)}</small></div><button type="button" class="btn ghost small" data-bell="${x.id}" aria-pressed="${x.on}" aria-label="${esc(x.label)} 알람">${x.on ? '켜짐' : '꺼짐'}</button></li>`).join('');
    $('#rt-dayname').textContent = DOW[sel] + '요일' + (live ? ' (오늘)' : '');
  }
  function form() {
    $('#rt-wake').value = c.wake; $('#rt-dinner').value = c.dinner; $('#rt-sleep').value = String(c.sleep); $('#rt-when-sel').value = c.when;
    $('#rt-ex').innerHTML = ORDER.map(w => `<label>${DOW[w]}<select data-ex="${w}" id="rt-ex${w}">${[['run', '달리기'], ['str', '근력'], ['off', '쉼']].map(([v, l]) => `<option value="${v}"${c.days[w] === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`).join('');
    document.querySelectorAll('[name="rt-fast"]').forEach(r => { r.checked = +r.value === c.fast; });
    const long = c.fast > 12;
    $('#rt-safe').hidden = !long; $('#rt-ok').checked = c.ok; $('#rt-fbox').hidden = !(long && c.ok); $('#rt-wait').hidden = !long || c.ok;
    $('#rt-fdays').innerHTML = ORDER.map(w => `<button type="button" data-fd="${w}" aria-pressed="${!!c.fdays[w]}">${DOW[w]}</button>`).join('');
    $('#rt-gap').hidden = R.mn(c.wake) + 1440 - c.sleep * 60 - R.endMin(c) >= 120;
  }
  const draw = () => { status(); dial(); list(); };
  const save = () => { store.set('routine', c); draw(); form(); };

  app.addEventListener('change', e => {
    const t = e.target, d = t.dataset;
    if (t.id === 'rt-wake' || t.id === 'rt-dinner') {
      const k = t.id === 'rt-wake' ? 'wake' : 'dinner', v = R.clean(Object.assign({}, c, { [k]: t.value })), good = v[k] === t.value;
      $('#rt-err').textContent = good ? '' : k === 'wake' ? '기상은 04:00에서 11:00 사이로 넣어 주세요.' : '저녁은 16:00에서 22:00 사이로 넣어 주세요.'; $('#rt-err').hidden = good;
      if (!good) return; c = v;
    } else if (t.id === 'rt-sleep') c.sleep = +t.value;
    else if (t.id === 'rt-when-sel') c.when = t.value;
    else if (d.ex) c.days[+d.ex] = t.value;
    else if (t.name === 'rt-fast') c.fast = +t.value;
    else if (t.id === 'rt-ok') c.ok = t.checked;
    else return;
    save();
  });
  app.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.day) { sel = +d.day; draw(); const f = $(`[data-day="${sel}"]`); if (f) f.focus(); }
    else if (d.bell) { if (c.off[d.bell]) delete c.off[d.bell]; else c.off[d.bell] = 1; save(); const f = $(`[data-bell="${d.bell}"]`); if (f) f.focus(); }
    else if (d.fd) { c.fdays[+d.fd] = c.fdays[+d.fd] ? 0 : 1; save(); const f = $(`[data-fd="${d.fd}"]`); if (f) f.focus(); }
  });
  $('#rt-form').addEventListener('submit', e => e.preventDefault());

  /* ───────── 화면 알람 ───────── */
  function tone() {
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    [660, 880, 1100].forEach((hz, i) => { const o = ctx.createOscillator(), g = ctx.createGain(), s = t + i * 0.22; o.frequency.value = hz; g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(0.35, s + 0.02); g.gain.exponentialRampToValueAtTime(0.001, s + 0.5); o.connect(g); g.connect(ctx.destination); o.start(s); o.stop(s + 0.55); });
  }
  const box = $('#rt-ring'), title = document.title;
  function show() {
    clearInterval(beep); const x = queue[0];
    if (!x) { if (box.open) box.close(); document.title = title; return; }
    $('#rt-rt').textContent = x.t; $('#rt-rl').textContent = x.label; $('#rt-rd').textContent = x.detail; document.title = '알람: ' + x.label;
    if (!box.open) box.showModal();
    if (sound) { stopAt = Date.now() + 60000; tone(); beep = setInterval(() => { if (Date.now() > stopAt) clearInterval(beep); else tone(); }, 2000); }
  }
  const ring = x => { queue.push(x); if (queue.length === 1) show(); };
  const done = later => { const x = queue.shift(); if (later && x) snoozed.push({ x, at: Date.now() + 300000 }); show(); };
  $('#rt-okbtn').addEventListener('click', () => done(false));
  $('#rt-snooze').addEventListener('click', () => done(true));
  box.addEventListener('cancel', e => { e.preventDefault(); done(false); });
  $('#rt-sound').addEventListener('click', async e => {
    const b = e.currentTarget; sound = !sound;
    if (sound) { try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); await ctx.resume(); tone(); track('routine_sound'); } catch (x) { sound = false; } }
    b.setAttribute('aria-pressed', sound); b.textContent = sound ? '소리 켜짐' : '화면 알람 소리 켜기';
  });
  function tick() {
    const t = Date.now(), d = new Date();
    [-1, 0].forEach(o => { const z = new Date(d.getFullYear(), d.getMonth(), d.getDate() + o); R.day(c, z.getDay()).forEach(x => { const at = z.getTime() + x.m * 60000; if (x.on && at > last && at <= t && t - at < 600000) ring(x); }); });
    snoozed = snoozed.filter(s => { if (s.at > t) return true; ring(s.x); return false; });
    last = t;
    const m = d.getDay() + R.hm(d.getHours() * 60 + d.getMinutes());
    if (m !== minute) { if (minute && minute[0] !== m[0] && sel === +minute[0]) sel = d.getDay(); minute = m; status(); dial(); if (!app.contains(document.activeElement)) list(); }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (ctx && sound) ctx.resume().catch(() => {}); tick(); } });

  /* ───────── 캘린더 파일과 설치 ───────── */
  $('#rt-ics').addEventListener('click', () => {
    let seoul = true; try { seoul = Intl.DateTimeFormat().resolvedOptions().timeZone === 'Asia/Seoul'; } catch (e) { /* 모르면 한국 시각 */ }
    const u = URL.createObjectURL(new Blob([R.ics(c, new Date(), seoul)], { type: 'text/calendar;charset=utf-8' })), l = document.createElement('a');
    l.href = u; l.download = 'autophagy-alarm.ics'; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
    $('#rt-icsmsg').hidden = false; track('ics_download', { kind: 'routine' });
  });
  let deferred = null; const ins = $('#rt-install');
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; ins.hidden = false; });
  ins.addEventListener('click', () => { if (!deferred) return; deferred.prompt(); deferred = null; ins.hidden = true; track('install', { outcome: 'routine' }); });
  if (RJ.inApp || (window.matchMedia && matchMedia('(display-mode: standalone)').matches)) $('#rt-get').hidden = true;

  app.hidden = false; $('#rt-load').hidden = true;
  form(); draw(); tick(); setInterval(tick, 1000);
})();
