/* Autophagy 알람기 계산: 기상·저녁·수면·단식 설정에서 요일별 시간표와 캘린더 파일을 만든다. 화면과 시험이 함께 쓴다. */
const Routine = (() => {
  'use strict';
  const BY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  const DEF = { v: 1, wake: '06:30', dinner: '19:00', sleep: 8, when: 'am', days: ['off', 'off', 'run', 'off', 'str', 'off', 'run'], fast: 12, fdays: [0, 0, 1, 0, 0, 1, 0], ok: false, off: { coffee: 1, dinner: 1 } };
  const isT = s => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
  const mn = t => +t.slice(0, 2) * 60 + +t.slice(3);
  const hm = m => { m = ((m % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  const dur = m => { m = Math.max(0, Math.floor(m)); const h = Math.floor(m / 60), r = m % 60; return (h ? h + '시간' : '') + (h && r ? ' ' : '') + (r || !h ? r + '분' : ''); };
  const range = (t, a, b) => isT(t) && mn(t) >= mn(a) && mn(t) <= mn(b);
  /* 저장된 값이 깨졌거나 범위를 벗어나면 기본값으로 */
  function clean(c) {
    c = c && c.v === 1 ? c : {};
    const arr = (a, f) => Array.isArray(a) && a.length === 7 && a.every(f);
    return {
      v: 1, wake: range(c.wake, '04:00', '11:00') ? c.wake : DEF.wake, dinner: range(c.dinner, '16:00', '22:00') ? c.dinner : DEF.dinner,
      sleep: [7, 7.5, 8, 8.5, 9].includes(c.sleep) ? c.sleep : DEF.sleep, when: c.when === 'pm' ? 'pm' : 'am',
      days: arr(c.days, x => ['run', 'str', 'off'].includes(x)) ? c.days.slice() : DEF.days.slice(),
      fast: [12, 14, 16].includes(c.fast) ? c.fast : 12, fdays: arr(c.fdays, x => x === 0 || x === 1) ? c.fdays.slice() : DEF.fdays.slice(),
      ok: c.ok === true, off: Object.assign({}, c.off && typeof c.off === 'object' ? c.off : DEF.off),
    };
  }
  /* 12시간보다 긴 단식은 안전 확인을 한 사람에게만 */
  const isFast = (c, w) => c.ok && c.fast > 12 && !!c.fdays[w];
  const endMin = c => mn(c.dinner) + 30;
  const firstMin = (c, w) => isFast(c, w) ? Math.max(endMin(c) + c.fast * 60 - 1440, mn(c.wake) + 30) : mn(c.wake) + 60;
  const fastLen = (c, w) => 1440 - endMin(c) + firstMin(c, w);
  /* 그 요일의 알람. m 은 그날 0시부터의 분이며, 자정을 넘긴 소등은 1440 이상이다 */
  function day(c, w) {
    const wk = mn(c.wake), end = endMin(c), lights = wk + 1440 - c.sleep * 60, f = isFast(c, w), first = firstMin(c, w), n = (w + 1) % 7, L = [];
    const add = (id, m, label, detail) => L.push({ id, m, t: hm(m), label, detail, on: !c.off[id] });
    add('wake', wk, '기상', '물 한 잔');
    if (c.days[w] !== 'off') {
      const run = c.days[w] === 'run';
      add('move', c.when === 'am' ? wk + 15 : mn(c.dinner) - 75, run ? '달리기' : '근력 운동',
        run ? (f && c.when === 'am' ? '빈속에는 짧고 편하게. 1시간 넘게 달릴 날은 먹고 나가세요' : '대화가 되는 편한 속도로') : f ? '첫 식사에 단백질을 챙기세요' : '끝나면 단백질이 든 식사');
    }
    add('meal', first, f ? '첫 식사' : '아침 식사', f ? '공복 ' + dur(fastLen(c, w)) + ' 끝. 단백질부터 천천히' : '단백질을 곁들여서');
    if (first <= 630) add('lunch', 750, '점심 식사', '거르지 말고 제때');
    add('coffee', lights - 540, '커피 마감', '소등 9시간 전');
    add('dinner', mn(c.dinner), '저녁 식사', '배고프지 않을 만큼 충분히');
    add('end', end, '식사 마치기', '내일 첫 식사 ' + hm(firstMin(c, n)) + '까지 공복 ' + dur(fastLen(c, n)));
    add('phone', lights - 45, '휴대폰 내려놓기', '조명도 낮추세요');
    add('lights', lights, '소등', '침대에서 ' + dur(c.sleep * 60) + ', 내일 ' + c.wake + ' 기상');
    return L.sort((a, b) => a.m - b.m);
  }
  const key = d => d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
  /* 켜 둔 알람을 매주 반복 일정으로. seoul 이 거짓이면 휴대폰의 현지 시각을 따른다 */
  function ics(c, now, seoul) {
    const g = new Map();
    for (let i = 0; i < 7; i++) {
      const d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1 + i);
      for (const x of day(c, d0.getDay())) {
        if (!x.on) continue;
        const d = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + Math.floor(x.m / 1440)), k = [x.t, x.label, x.detail].join('|');
        if (!g.has(k)) g.set(k, { x, d, by: [] });
        const q = g.get(k); q.by.push(d.getDay()); if (d < q.d) q.d = d;
      }
    }
    const f = s => String(s).replace(/\\/g, '\\\\').replace(/[,;]/g, m => '\\' + m);
    const fold = l => { let o = '', n = 0; for (const ch of l) { const p = ch.codePointAt(0), b = p < 128 ? 1 : p < 2048 ? 2 : p < 65536 ? 3 : 4; if (n + b > 74) { o += '\r\n '; n = 1; } o += ch; n += b; } return o; };
    const stamp = now.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z', tz = seoul ? ';TZID=Asia/Seoul' : '';
    const out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//runjisu//routine//KO', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Autophagy 알람기'];
    if (seoul) out.push('BEGIN:VTIMEZONE', 'TZID:Asia/Seoul', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0900', 'TZOFFSETTO:+0900', 'TZNAME:KST', 'END:STANDARD', 'END:VTIMEZONE');
    g.forEach(({ x, d, by }) => {
      const days = by.map(b => BY[b]);
      out.push('BEGIN:VEVENT', 'UID:' + x.id + '-' + days.join('') + '-' + stamp + '@runjisu.com', 'DTSTAMP:' + stamp, 'DTSTART' + tz + ':' + key(d) + 'T' + x.t.replace(':', '') + '00', 'DURATION:PT5M',
        'RRULE:FREQ=WEEKLY;BYDAY=' + days.join(','), 'SUMMARY:' + f(x.label), 'DESCRIPTION:' + f(x.detail), 'TRANSP:TRANSPARENT', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT0M', 'DESCRIPTION:' + f(x.label), 'END:VALARM', 'END:VEVENT');
    });
    return out.concat('END:VCALENDAR').map(fold).join('\r\n') + '\r\n';
  }
  return { DEF, clean, day, isFast, endMin, firstMin, fastLen, ics, hm, mn, dur };
})();
if (typeof module !== 'undefined') module.exports = Routine;
