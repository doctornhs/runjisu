/* Autophagy 알람기 시간표를 모든 설정 조합으로 확인한다: node test/routine.test.js */
const R = require('../src/routine-core.js');
let fail = 0, n = 0; const ok = (name, c, x) => { if (!c) { fail++; if (fail < 25) console.log('실패', name, x ? JSON.stringify(x) : ''); } };
const at = (L, id) => { const x = L.find(y => y.id === id); return x && x.m; };
for (let wk = 240; wk <= 660; wk += 30) for (let dn = 960; dn <= 1320; dn += 30) for (const sleep of [7, 7.5, 8, 8.5, 9]) for (const when of ['am', 'pm']) for (const fast of [12, 14, 16]) for (const safe of [true, false]) {
  const c = R.clean({ v: 1, wake: R.hm(wk), dinner: R.hm(dn), sleep, when, fast, ok: safe, days: ['off', 'run', 'str', 'run', 'str', 'run', 'run'], fdays: [1, 0, 1, 0, 1, 0, 1], off: {} });
  for (let w = 0; w < 7; w++) {
    const L = R.day(c, w), cfg = [c.wake, c.dinner, sleep, when, fast, safe, w]; n++;
    ok('안전 확인 없이는 긴 공복 없음', safe || !R.isFast(c, w), cfg);
    ok('고른 날만 긴 공복', !R.isFast(c, w) || c.fdays[w], cfg);
    if (R.isFast(c, w)) ok('긴 공복은 고른 시간, 이른 첫 식사는 기상 30분 뒤부터', R.fastLen(c, w) === fast * 60 || at(L, 'meal') === wk + 30, [cfg, R.fastLen(c, w)]);
    ok('첫 식사는 기상 뒤, 저녁 전', at(L, 'meal') > wk && at(L, 'meal') < at(L, 'dinner') - 60, cfg);
    ok('순서대로', L.every((x, i) => !i || x.m >= L[i - 1].m), cfg);
    ok('수면 시간', wk + 1440 - at(L, 'lights') === sleep * 60, cfg);
    ok('쉬는 날은 운동 없음', (at(L, 'move') === undefined) === (c.days[w] === 'off'), cfg);
    ok('점심은 첫 식사 2시간 뒤부터', at(L, 'lunch') === undefined || at(L, 'lunch') - at(L, 'meal') >= 120, cfg);
  }
}
/* 깨진 저장값 */
for (const bad of [null, {}, { v: 1, wake: '25:00', fast: 40, days: [1], ok: 'yes', sleep: 2 }, { v: 1, dinner: '23:30' }]) ok('깨진 값은 기본값으로', (c => c.wake === '06:30' && c.dinner === '19:00' && c.fast === 12 && c.ok === false && c.sleep === 8)(R.clean(bad)), bad);
/* 캘린더: 요일마다 켠 알람 수가 같고, 첫 날짜의 요일이 반복 요일에 들어 있다. 자정을 넘긴 소등은 다음 날 */
for (const wake of ['06:30', '10:00']) {
  const c = R.clean(Object.assign({}, R.DEF, { wake, ok: true, fast: 16 })), t = R.ics(c, new Date(2026, 11, 27, 22, 0), true), ev = t.replace(/\r\n /g, '').split('BEGIN:VEVENT').slice(1);
  const BY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']; let sum = 0, want = 0;
  for (let w = 0; w < 7; w++) want += R.day(c, w).filter(x => x.on).length;
  ev.forEach(e => { const m = e.match(/DTSTART;TZID=Asia\/Seoul:(\d{4})(\d\d)(\d\d)T/), by = e.match(/BYDAY=([A-Z,]+)/)[1].split(','); sum += by.length; ok('첫 날짜 요일', by.includes(BY[new Date(+m[1], m[2] - 1, +m[3]).getDay()]), e); ok('알림', /BEGIN:VALARM/.test(e)); });
  ok('알람 수', sum === want, [sum, want]);
  ok('한 줄 75바이트 이내', t.split('\r\n').every(l => Buffer.byteLength(l) <= 75));
}
ok('자정 넘긴 소등', R.day(R.clean(Object.assign({}, R.DEF, { wake: '10:00' })), 1).find(x => x.id === 'lights').m === 1560);
console.log(fail ? `실패 ${fail}건` : `통과: 하루 시간표 ${n}개`);
process.exit(fail ? 1 : 0);
