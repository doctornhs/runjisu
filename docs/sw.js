/* 설치형 웹앱용 서비스 워커. 한 번 연 뒤에는 인터넷 없이도 계산된다. */
const CACHE = 'run-d67515620b';
const PRECACHE = ["./", "race-pace/", "pace-chart/", "marathon-schedule/", "training-week/", "log/", "long-run-check/", "shoe-mileage/", "heart-rate-zones/", "pace-converter/", "fitness-age/", "crew-pace-groups/", "running-injuries/", "running-terms/", "gear/", "tools/", "about/", "privacy/", "terms-of-use/", "news/", "news/winter-base-spring-race-tendon-gap/", "news/daegu-marathon-2027-final-entry/", "news/finish-line-cardiac-risk/", "column/incheon-marathon-2026/", "column/my-running-routes/", "running-science/", "running-science/vo2max/", "running-science/lactate-threshold/", "running-science/running-economy/", "running-science/training-intensities/", "running-science/training-adaptation/", "running-science/heart-rate/", "running-science/heat-and-cold/", "running-science/taper/", "guide/", "guide/first-marathon-16-weeks/", "guide/half-marathon-10-weeks/", "guide/race-day/", "guide/after-the-marathon/", "guide/start-running-8-weeks/", "guide/run-walk/", "guide/choosing-running-shoes/", "guide/running-after-40/", "training-plan/", "race-analysis/", "autophagy-alarm/", "running-weather/", "marathon-schedule/region/seoul/", "marathon-schedule/region/gyeonggi/", "marathon-schedule/region/incheon/", "marathon-schedule/region/gangwon/", "marathon-schedule/region/chungbuk/", "marathon-schedule/region/chungnam/", "marathon-schedule/region/daejeon/", "marathon-schedule/region/jeonbuk/", "marathon-schedule/region/jeonnam/", "marathon-schedule/region/gwangju/", "marathon-schedule/region/gyeongbuk/", "marathon-schedule/region/gyeongnam/", "marathon-schedule/region/daegu/", "marathon-schedule/region/ulsan/", "marathon-schedule/region/busan/", "marathon-schedule/region/jeju/", "marathon-schedule/distance/full/", "marathon-schedule/distance/half/", "marathon-schedule/distance/10k/", "marathon-schedule/distance/trail/", "marathon-schedule/daegu/", "marathon-schedule/seoul/", "marathon-schedule/gunsan/", "marathon-schedule/gyeongju/", "marathon-schedule/incheon-half/", "marathon-schedule/gyeongju-cherry/", "marathon-schedule/seoul-half/", "marathon-schedule/gongju/", "marathon-schedule/seoul-race/", "marathon-schedule/chuncheon/", "marathon-schedule/jtbc/", "marathon-schedule/sonkeechung/", "marathon-schedule/mbn-seoul/", "assets/site.css?v=d67515620b", "assets/core.js?v=d67515620b", "assets/app.js?v=d67515620b", "assets/coach.js?v=d67515620b", "assets/routine.js?v=d67515620b", "manifest.webmanifest", "icons/icon-192.png"];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('run-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (req.mode === 'navigate') {                 // 페이지: 새 것을 먼저, 안 되면 저장해 둔 것
    e.respondWith(fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(hit => hit || caches.match('./'))));
    return;
  }
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {   // 그 밖: 저장해 둔 것을 먼저
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  })));
});
