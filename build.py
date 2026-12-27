#!/usr/bin/env python3
"""한 벌의 소스(src/)에서 두 가지를 만든다.
  docs/                    도구마다 주소가 따로 있는 배포용 사이트(PWA, sitemap 포함). GitHub Pages가 이 폴더를 내보낸다
                           한국어는 맨 위, 영어는 docs/en/, 일본어는 docs/ja/ (번역 사전: src/i18n/, 엔진: i18n.py)
  out/artifact/index.html  한 장짜리 미리보기(화면을 # 주소로 전환). 저장소에는 올리지 않는다
설정은 site.config.json 한 곳에서 바꾼다.  실행: python3 build.py
"""
import urllib.parse
import datetime, hashlib, html, json, math, os, re, shutil, subprocess, sys
from urllib.parse import urlparse
import i18n
from i18n import T, CUR, META, LANGS, brand

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, 'src')
OUT = os.path.join(ROOT, 'out')

def read(*p):
    with open(os.path.join(*p), encoding='utf-8') as f:
        return f.read()

def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        f.write(text)

cfg = {
    'brand': '런지수', 'brandLatin': 'RUNJISU', 'siteUrl': '', 'contactEmail': '',
    'indexNowKey': '', 'ga4Id': '', 'adsenseClient': '', 'adSlots': {}, 'adSlotDefault': '', 'partnerLinks': {}, 'privacyDate': '2026-11-12', 'adfit': {}, 'termsDate': '2026-11-21',
    'googleVerification': '', 'naverVerification': '',
    'indexTranslations': True, 'indexGoalPages': True, 'indexNewsHub': True,
}
cfg.update(json.loads(read(ROOT, 'site.config.json')))
cfg['siteUrl'] = cfg['siteUrl'].rstrip('/')
BRAND = cfg['brand']
META['ko']['brand'] = BRAND

# 화면 목록: id, 주소, 메뉴 이름(없으면 메뉴에 안 나옴), 제목, 설명
VIEWS = [
    ('home', '', '홈', '러닝 페이스 계산기: 마라톤 예상 기록과 훈련 페이스 | {brand}',
     '5K, 10K, 하프, 풀코스 기록 하나를 넣으면 {brand}와 E·M·T·I·R 훈련 페이스, 거리별 예상 기록을 계산합니다. 오늘 달리기 날씨와 미세먼지, 다가오는 대회도 한 화면에서 확인하세요. 정형외과 전문의가 만든 무료 러닝 계산기.'),
    ('race', 'race-pace', '대회 계획', '마라톤 페이스 계산기: 목표 기록별 5km 구간 통과 시각',
     '목표 기록을 넣으면 km당 페이스와 5km 구간별 통과 시각을 계산합니다. 후반 가속 전략과, 목표가 지금 실력에 맞는지도 함께 확인하세요.'),
    ('goals', 'pace-chart', '목표 페이스', '마라톤 페이스표: 서브3·서브4, 하프 2시간, 10km 50분 목표별 km당 페이스',
     '풀코스 서브3·서브4, 하프 2시간, 10km 50분 등 목표 기록별로 km당 페이스와 400m 트랙 기록, 러닝머신 속도를 한 표에 정리했습니다. 목표마다 구간 통과 시각과 필요한 실력도 확인하세요.'),
    ('calendar', 'marathon-schedule', '대회 일정', '전국 마라톤 대회 일정 2026·2027: 이번 주 대회부터 서울·춘천·JTBC 접수까지',
     '이번 주말 열리는 대회부터 2027년 봄·가을 대회까지, 전국 마라톤 대회 일정을 종목과 지역으로 골라 봅니다. 서울마라톤, 춘천마라톤, JTBC, 대구마라톤 등 주요 대회의 접수 시기와 공식 사이트도 함께 정리했습니다.'),
    ('plan', 'training-week', '주간 훈련표', '러닝 훈련표 만들기: 주간 거리와 목표 대회에 맞춘 마라톤 훈련 계획',
     '주간 거리와 달리는 날 수, 목표 대회를 고르면 내 페이스에 맞춘 요일별 훈련표를 짜 드립니다. 이지 런, 역치 훈련, 인터벌, 장거리 분량까지.'),
    ('log', 'log', '달리기 기록', '달리기 기록장: 주간 거리와 신발 누적 거리',
     '날짜와 거리만 적으면 주간 거리, 최근 30일 최장 거리, 신발 누적 거리를 계산합니다. 가입 없이 쓰고 기록은 내 기기에만 저장됩니다.'),
    ('spike', 'long-run-check', '거리 급증', '장거리 얼마까지 늘려도 될까: 러닝 부상 위험 체크',
     '최근 30일 최장 거리와 이번에 달릴 거리를 넣으면 과사용 부상이 늘어나는 구간인지 알려 드립니다. 러너 5,205명 추적 연구 기준.'),
    ('shoes', 'shoe-mileage', '신발', '러닝화 교체 시기 계산기: 신발별 누적 거리와 수명',
     '러닝화마다 누적 거리를 기록하고 교체 시기를 확인합니다. 쿠션화, 레이싱화, 트레일화별 교체 구간과 눈으로 확인할 점검 항목.'),
    ('heart', 'heart-rate-zones', '심박 존', '러닝 심박수 존 계산기: 나이·최대 심박으로 강도별 심박 구간',
     '나이나 실제 최대심박을 넣으면 이지, 마라톤, 역치, 인터벌 강도별 심박 범위를 계산합니다.'),
    ('pace', 'pace-converter', '페이스 변환', '페이스 계산기: 러닝머신 속도와 km 페이스 변환',
     '러닝머신 속도(km/h)를 km당 페이스로, 페이스를 5K·10K·하프·풀코스 완주 기록으로 바꿉니다.'),
    ('fitage', 'fitness-age', '체력 나이', '체력 나이 계산기: 달리기와 걷기로 보는 VO2max',
     '달리기 기록, 12분 달리기, 1.6km 빨리 걷기로 유산소 체력(VO2max)을 추정하고 또래 가운데 어디쯤인지, 체력 나이가 몇 살인지 보여 드립니다.'),
    ('crew', 'crew-pace-groups', '크루 페이스', '러닝 크루 페이스 그룹 나누기: 멤버 기록으로 그룹런 페이스 정하기',
     '멤버 기록을 한 줄에 한 사람씩 붙여 넣으면 실력이 비슷한 사람끼리 그룹을 나누고, 그룹마다 모두가 따라올 수 있는 이지 페이스를 정해 드립니다.'),
    ('injury', 'running-injuries', '러닝 부상', '러닝 부상 가이드: 무릎·정강이·발 통증, 부위별 원인과 대처',
     '달릴 때 무릎 바깥쪽이 아픈 장경인대 증후군부터 정강이 통증, 족저근막염, 아킬레스건, 피로골절까지. 러너에게 흔한 부상의 증상과 원인, 스스로 할 수 있는 대처, 진료가 필요한 신호를 정리했습니다.'),
    ('terms', 'running-terms', '러닝 용어', '러닝 용어 사전: LSD, 빌드업, 서브4, 케이던스 뜻 정리',
     'LSD, 빌드업, 인터벌, 템포런, 네거티브 스플릿, 서브4, DNF, 케이던스, 힐 드롭까지. 달리기를 시작하면 만나는 러닝·마라톤 용어를 쉬운 말로 풀었습니다.'),
    ('gear', 'gear', '장비', '러닝 장비 고르는 법: 러닝화 유형과 폼롤러, 워치',
     '데일리 쿠션화, 안정화, 레이싱화는 어떤 러너에게 맞을까. 제품이 아니라 유형으로 고르는 러닝 장비 안내.'),
    ('tools', 'tools', '전체 도구', '러닝 계산기와 안내 모음',
     '{brand}의 러닝 계산기와 부상·장비 안내를 한곳에 모았습니다. 훈련표, 구간표, 심박 존, 체력 나이, 신발 교체 시기까지 가입 없이 무료로 씁니다.'),
    ('about', 'about', '근거·FAQ', '계산 근거와 자주 묻는 질문',
     '{brand}의 계산식과 참고한 연구, 자주 묻는 질문을 정리했습니다.'),
    ('privacy', 'privacy', None, '개인정보처리방침', '{brand}가 저장하는 정보와 쿠키, 광고, 제휴 링크 안내.'),
    ('tos', 'terms-of-use', None, '이용약관', '{brand} 이용약관: 계산 결과의 한계, 대회 정보, 광고와 제휴 링크, 저작권 안내.'),
]
IDS = [v[0] for v in VIEWS]

JOSA = {'는': ('는', '은'), '가': ('가', '이'), '를': ('를', '을'), '와': ('와', '과'), '로': ('로', '으로')}
def josa(word, key):
    c = ord(word[-1]); a, b = JOSA[key]
    if not (0xAC00 <= c <= 0xD7A3):
        return word + a
    jong = (c - 0xAC00) % 28
    return word + (a if (jong == 0 or (key == '로' and jong == 8)) else b)

host = urlparse(cfg['siteUrl']).netloc if cfg['siteUrl'] else ''
partners = bool(cfg['partnerLinks'])
FLAGS = {
    'partners': partners, 'contact': bool(cfg['contactEmail']), 'ga4': bool(cfg['ga4Id']), 'adsense': bool(cfg['adsenseClient']),
    'adfit': bool((cfg.get('adfit') or {}).get('mobile') or (cfg.get('adfit') or {}).get('desktop')),
    'none': not (partners or cfg['ga4Id'] or cfg['adsenseClient'] or (cfg.get('adfit') or {}).get('mobile') or (cfg.get('adfit') or {}).get('desktop')),
}
VARS = {
    'brand': BRAND, 'brandLatin': cfg['brandLatin'], 'contactEmail': cfg['contactEmail'], 'privacyDate': cfg['privacyDate'],
    'sourceName': f'{BRAND}, {host}' if host else BRAND,
}

# ───────── 언어별 날짜·시간 표기 ─────────
def L():
    return CUR['lang']

WD = {'ko': '월화수목금토일', 'ja': '月火水木金土日', 'en': ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']}
MON_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
MONTH_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

def weekday(y, m, d):
    return WD[L()][datetime.date(y, m, d).weekday()]

def kdate(d, year=True):
    y, m, dd = map(int, d.split('-'))
    w = weekday(y, m, dd)
    if L() == 'en':
        return f'{w}, {MON_EN[m - 1]} {dd}' + (f', {y}' if year else '')
    if L() == 'ja':
        return (f'{y}年' if year else '') + f'{m}月{dd}日({w})'
    return (f'{y}년 ' if year else '') + f'{m}월 {dd}일({w})'

def ymd(y, m, d):
    return {'en': f'{MON_EN[m - 1]} {d}, {y}', 'ja': f'{y}年{m}月{d}日'}.get(L(), f'{y}년 {m}월 {d}일')

def month_label(m, y=None):
    if L() == 'en':
        return MONTH_EN[m - 1] + (f' {y}' if y else '')
    if L() == 'ja':
        return (f'{y}年' if y else '') + f'{m}月'
    return (f'{y}년 ' if y else '') + f'{m}월'

def ev_txt(ev):
    """'풀 · 하프 · 10km' 같은 종목 문자열을 조각마다 옮긴다."""
    return ' · '.join(T(tok) for tok in ev.split(' · '))

# ───────── 대회 일정: src/data/races.json 을 화면으로 ─────────
RACE_DATA = json.loads(read(SRC, 'data', 'races.json'))

SHOP = {'cushion': ('쿠팡에서 쿠션 러닝화 보기', '쿠션 러닝화'), 'racing': ('쿠팡에서 경량 레이싱화 보기', '경량 레이싱화'),
        'race': ('쿠팡에서 배번 벨트 보기', '러닝 배번 벨트'), 'watch': ('쿠팡에서 러닝 워치 보기', '러닝 워치')}
def shop_link(key):
    label, q = SHOP[key]
    return f'<a class="shop" data-shop="{key}" target="_blank" rel="noopener" href="https://www.coupang.com/np/search?q={urllib.parse.quote(q)}">{html.escape(T(label))}</a>'

# 계산 결과 바로 아래에 놓는 맞춤 준비물 카드 (한국어 화면, 파트너스 링크가 있는 항목만)
PICKS = {'cushion': ('👟', '쿠션 러닝화', '주 3회 이상 달리거나 장거리를 늘리는 시기에. 신었을 때 편한 것이 첫 기준입니다.'),
         'stability': ('🦶', '안정화', '발이 안쪽으로 많이 무너지고 무릎 안쪽·정강이가 자주 아픈 러너에게.'),
         'racing': ('⚡', '경량 레이싱화', '목표 기록에 도전하는 대회용. 장거리 훈련에서 한두 번 신어 본 뒤 대회에.'),
         'watch': ('⌚', '러닝 워치', '구간표대로 달리려면 km당 페이스가 달리는 중에 보여야 합니다.'),
         'roller': ('🧘', '폼롤러', '달린 뒤 종아리·허벅지를 부위당 1~2분. 아픈 자리를 세게 누르지는 마세요.'),
         'race': ('🎽', '배번 벨트', '옷에 구멍 내지 않고 배번을 고정. 에너지젤 고리가 있으면 보급이 편합니다.'),
         'gel': ('🍯', '에너지젤', '하프 이상이면 레이스 중 보급용. 대회 날 처음 먹지 말고 장거리 훈련에서 먼저 먹어 보세요.'),
         'socks': ('🧦', '러닝 양말', '면 대신 땀이 빨리 마르는 소재로. 물집이 자주 생기면 발가락 양말도 방법입니다.'),
         'belt': ('👝', '러닝 벨트', '휴대폰과 열쇠를 허리에 붙여 흔들림 없이. 손에 들고 달리면 팔 흔들기가 어색해집니다.'),
         'cap': ('🧢', '러닝 모자', '햇볕과 비를 가리고 땀이 눈에 들어가는 것을 막습니다. 가볍고 통기성 좋은 것으로.')}
PICK_SETS = {'race': ('대회 날 준비물', ['gel', 'race', 'socks', 'racing'], ''),
             'goals': ('목표 기록에 필요한 장비', ['watch', 'gel', 'racing'], ''),
             'plan': ('훈련을 꾸준히 이어 가게 돕는 장비', ['cushion', 'socks', 'belt', 'roller'], ''),
             'injury': ('회복과 예방에 쓰는 장비', ['roller', 'cushion', 'stability', 'socks'], '통증이 뚜렷하거나 오래가면 장비보다 진료가 먼저입니다.'),
             'spike': ('거리를 늘리는 시기에', ['cushion', 'roller', 'socks'], ''),
             'gear': ('그 밖에 자주 찾는 준비물', ['gel', 'socks', 'belt', 'cap'], ''),
             'racepage': ('대회 날 챙길 것', ['gel', 'race', 'racing', 'cap'], '대회 날 처음 쓰는 물건은 없어야 합니다. 신발과 벨트는 장거리 훈련에서 한 번 이상 써 보세요.')}
def picks_html(ctx, hid=None):
    if L() != 'ko' or not CUR.get('site'):
        return ''
    title, keys, note = PICK_SETS[ctx]
    keys = [k for k in keys if cfg['partnerLinks'].get(k)]
    if not keys:
        return ''
    e = html.escape; hid = hid or f'pk-{ctx}'
    items = ''.join(f'<li><a class="shop pick" data-shop="{k}" data-from="{ctx}" href="{e(cfg["partnerLinks"][k])}" target="_blank" rel="noopener sponsored nofollow">'
                    f'<span class="pick-ic" aria-hidden="true">{PICKS[k][0]}</span><b>{e(PICKS[k][1])}</b><small>{e(PICKS[k][2])}</small><i>쿠팡에서 보기 ›</i></a></li>' for k in keys)
    return (f'  <section class="panel picks" aria-labelledby="{hid}">\n    <h2 id="{hid}">{e(title)}<small>정형외과 전문의가 정한 고르는 기준</small></h2>\n'
            + (f'    <p class="note">{e(note)}</p>\n' if note else '')
            + f'    <ul class="picks-list">{items}</ul>\n    <p class="note pick-disc">이 사이트는 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.' + ('' if ctx == 'gear' else ' <a href="#gear">유형별로 고르는 법 →</a>') + '</p>\n  </section>\n')

PICK_AT = {'race': '  <aside class="ad" data-ad="race-1">', 'plan': '  <aside class="ad" data-ad="plan-1">',
           'injury': '  <p class="note">이 안내는 일반 정보', 'spike': '  <div class="cta"><span>달린 날을'}

def reg_reminder(r):
    """접수 달이 알려진 날짜 미발표 대회: 다음 접수 달 1일. 지난 달이면 내년"""
    m = re.match(r'(\d+)', r.get('regMonth') or '')
    if r.get('date') or not m: return None
    month, today = int(m.group(1)), datetime.date.fromisoformat(RACE_DATA['checked'])
    y = today.year if month > today.month else today.year + 1
    return f'{y}-{month:02d}-01'

def ics_button(r, small=True):
    e = html.escape
    cls = 'btn ghost small ics' if small else 'btn ghost ics'
    if r.get('date'):
        return (f'<button type="button" class="{cls}" data-ics="race" data-ics-date="{r["date"]}" data-ics-title="{e(r["name"])}" '
                f'data-ics-url="{e(r["url"])}">{e(T("캘린더에 추가"))}</button>')
    rem = reg_reminder(r)
    if rem:
        return (f'<button type="button" class="{cls}" data-ics="reg" data-ics-date="{rem}" data-ics-title="{e(r["name"])}" '
                f'data-ics-url="{e(r["url"])}">{e(T("접수 시기 알림 받기"))}</button>')
    return ''

def race_card(r, site=False):
    e = html.escape
    if r.get('date'):
        head = f'<div class="race-date"><b>{kdate(r["date"])}</b><span class="pill" data-dday hidden></span></div>'
        attrs = f' data-date="{r["date"]}"'
    else:
        last = ' · ' + T('2026년은 {date}', date=kdate(r['last'], False)) if r.get('last') else ''
        head = f'<div class="race-date tba"><b>{e(T(r["season"]))}</b><span>{e(T("2027년 날짜 미발표"))}{e(last)}</span></div>'
        attrs = ''
    goal = f'<button type="button" class="btn ghost small" data-goal>{e(T("목표 대회로 정하기"))}</button>' if r.get('date') else ''
    return (f'      <li class="race" data-id="{e(r["id"])}" data-name="{e(r["name"])}" data-dist="{r["dist"]}"{attrs}>\n'
            f'        {head}\n'
            f'        <h3 lang="ko">{e(r["name"])}</h3>\n'
            f'        <p class="race-meta">{e(T(r["events"]))} · {e(T(r["place"]))}</p>\n'
            f'        <p class="race-reg"><b>{e(T("접수"))}</b> {e(T(r["reg"]))}</p>\n'
            f'        <div class="acts"><a class="out" href="{e(r["url"])}" target="_blank" rel="noopener">{e(T(r["link"]))} ↗</a>{goal}{ics_button(r)}</div>\n'
            + (f'        <a class="race-more" href="{e(r["id"])}/">{e(T("코스·부상 주의점·5km 페이스표"))} →</a>\n' if site else '')
            + 
            f'      </li>')

RACE_LIST = json.loads(read(SRC, 'data', 'race_list.json'))
REGIONS = ['서울', '경기', '인천', '강원', '충북', '충남', '대전', '세종', '전북', '전남', '광주', '경북', '경남', '대구', '울산', '부산', '제주']
EV_LABEL = {'full': '풀', 'half': '하프', '10k': '10K', '5k': '5K', 'trail': '트레일'}
EV_DIST = {'full': 42195, 'half': 21097.5, '10k': 10000, '5k': 5000}

def rc_item(r, i):
    """전국 대회 목록의 한 줄. 다가오는 대회는 남은 날과 '목표' 버튼, 작년 대회는 2026년 개최일"""
    e = html.escape
    y, m, d = map(int, r['d'].split('-'))
    wd = weekday(y, m, d)
    tags = ''.join(f'<i data-t="{f}">{e(T(EV_LABEL[f]))}</i>' for f in r['f']) or f'<i>{e(T("기타"))}</i>'
    rg, ev = T(r['rg']), ev_txt(r['ev'])
    q = re.sub(r'\s+', '', (r['n'] + r['rg'] + r['ev'] + (rg + ev if L() != 'ko' else '')).lower())
    common = f'data-ev="{" ".join(r["f"]) or "etc"}" data-region="{e(r["rg"])}" data-q="{e(q)}" data-m="{m}"'
    if r['u']:
        link = f'<a class="rc-go" href="{e(r["u"])}" target="_blank" rel="noopener" aria-label="{e(T("{name} 공식 사이트(새 창)", name=r["n"]))}">{e(T("공식"))} ↗</a>'
    else:
        nq = urllib.parse.quote(r['n'])
        url = f'https://search.naver.com/search.naver?query={nq}' if L() == 'ko' else f'https://www.google.com/search?q={nq}'
        link = f'<a class="rc-go find" href="{url}" target="_blank" rel="noopener" aria-label="{e(T("{name} 검색(새 창)", name=r["n"]))}">{e(T("검색"))} ↗</a>'
    name = f'<h3 lang="ko">{e(r["n"])}</h3>'
    if r['k'] == 'up':
        dist = max([EV_DIST[f] for f in r['f'] if f in EV_DIST] or [0])
        on, off = T('★ 목표'), T('☆ 목표')
        goal = (f'<button type="button" class="rc-goal" data-goal data-on="{e(on)}" data-off="{e(off)}" '
                f'aria-label="{e(T("목표 대회로 정하기: {name}", name=r["n"]))}">{e(off)}</button>') if dist else ''
        cal = (f'<button type="button" class="rc-ics" data-ics="race" data-ics-date="{r["d"]}" data-ics-title="{e(r["n"])}" data-ics-url="{e(r["u"])}" '
               f'aria-label="{e(T("캘린더에 추가"))}: {e(r["n"])}" title="{e(T("캘린더에 추가"))}"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4M12 13v5M9.5 15.5h5"/></svg></button>')
        return (f'      <li class="rc race" data-id="l{i}" data-name="{e(r["n"])}" data-dist="{dist}" data-date="{r["d"]}" {common}>'
                f'<div class="rc-d"><b>{m}.{d}</b><span>{wd}</span></div>'
                f'<div class="rc-b">{name}<p><span class="rc-t">{tags}</span><span class="rc-rg">{e(rg)}</span><span class="rc-ev">{e(ev)}</span></p></div>'
                f'<div class="rc-r"><span class="pill" data-dday hidden></span><span class="rc-lk">{link}{cal}</span>{goal}</div></li>')
    return (f'      <li class="rc" {common}>'
            f'<div class="rc-d last"><b>{m}.{d}</b><span>{wd}</span></div>'
            f'<div class="rc-b">{name}<p><span class="rc-t">{tags}</span><span class="rc-rg">{e(rg)}</span><span class="rc-ev">{e(ymd(y, m, d))} · {e(ev)}</span></p></div>'
            f'<div class="rc-r">{link}</div></li>')

TODAY = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).date().isoformat()

def rc_list(kind):
    rows, cur = [], None
    items = sorted([(r, i) for i, r in enumerate(RACE_LIST['races']) if r['k'] == kind and not (kind == 'up' and r['d'] < TODAY)], key=lambda x: x[0]['d'])
    for r, i in items:
        mk = r['d'][:7]
        if mk != cur:
            cur = mk; y, m = map(int, mk.split('-'))
            label = month_label(m, y) if kind == 'up' else f'{month_label(m)} <small>{html.escape(T("2026년 개최"))}</small>'
            rows.append(f'      <li class="rc-m" data-month="{m}" aria-hidden="true">{label}</li>')
        rows.append(rc_item(r, i))
    return '\n'.join(rows)

REG_ORDER = ['12월', '1월', '4월', '4~6월', '5월', '7월', '10월']

REGION_SLUG = {'서울': 'seoul', '경기': 'gyeonggi', '인천': 'incheon', '강원': 'gangwon', '충북': 'chungbuk', '충남': 'chungnam', '대전': 'daejeon',
               '세종': 'sejong', '전북': 'jeonbuk', '전남': 'jeonnam', '광주': 'gwangju', '경북': 'gyeongbuk', '경남': 'gyeongnam', '대구': 'daegu',
               '울산': 'ulsan', '부산': 'busan', '제주': 'jeju'}
DIST_HUB = [('full', '풀코스', '풀코스 마라톤', 42195), ('half', '하프', '하프 마라톤', 21097.5), ('10k', '10km', '10km 마라톤', 10000), ('trail', '트레일', '트레일 러닝', 0)]

def hub_regions():
    from collections import Counter
    n = Counter(r['rg'] for r in RACE_LIST['races'])
    return [g for g in REGIONS if g in REGION_SLUG and n[g] >= 3]

def home_hubs():
    if L() != 'ko':
        return ''
    reg = ''.join(f'<a href="marathon-schedule/region/{REGION_SLUG[g]}/">{html.escape(g)}</a>' for g in hub_regions())
    dist = ''.join(f'<a href="marathon-schedule/distance/{k}/">{html.escape(lab)}</a>' for k, _s, lab, _m in DIST_HUB)
    return f'    <p class="hub-links" aria-label="지역별 대회 일정">{reg}</p>\n    <p class="hub-links" aria-label="종목별 대회 일정">{dist}</p>\n'

def rl_hubs():
    """대회 일정 쪽 아래: 지역별·종목별 쪽으로 가는 길(한국어판만)"""
    if L() != 'ko':
        return ''
    reg = ''.join(f'<a href="region/{REGION_SLUG[g]}/">{html.escape(g)}</a>' for g in hub_regions())
    dist = ''.join(f'<a href="distance/{k}/">{html.escape(lab)}</a>' for k, _s, lab, _m in DIST_HUB)
    return (f'  <section class="panel hubs" aria-labelledby="rl-hubs-h">\n    <h2 id="rl-hubs-h">지역별·종목별로 보기</h2>\n'
            f'    <p class="hub-links" aria-label="지역">{reg}</p>\n    <p class="hub-links" aria-label="종목">{dist}</p>\n  </section>\n')

def list_page(kind, key):
    """지역별(kind='region') 또는 종목별(kind='distance') 대회 쪽. 한국어판만 만든다"""
    e = html.escape
    rows = [(r, i) for i, r in enumerate(RACE_LIST['races'])]
    if kind == 'region':
        g = key; slug = REGION_SLUG[g]; pick = [(r, i) for r, i in rows if r['rg'] == g]
        label = g; h1 = f'{g} 마라톤 대회 일정'; what = f'{g}에서 열리는'
    else:
        slug, short, label, meters = next(x for x in DIST_HUB if x[0] == key)
        pick = [(r, i) for r, i in rows if key in r['f']]
        h1 = f'{label} 대회 일정'; what = f'{short} 종목이 있는'
    pick = [x for x in pick if not (x[0]['k'] == 'up' and x[0]['d'] < TODAY)]     # 끝난 대회는 뺀다
    up = sorted([x for x in pick if x[0]['k'] == 'up' and x[0]['d'] >= TODAY], key=lambda x: x[0]['d'])
    last = sorted([x for x in pick if x[0]['k'] == 'last'], key=lambda x: x[0]['d'])
    majors = [r for r in RACE_DATA['races'] if (kind == 'region' and r['place'].startswith(key)) or
              (kind == 'distance' and ((key == 'full' and r['dist'] > 30000) or (key == 'half' and 20000 < r['dist'] < 30000)))]
    def lst(items):
        out, cur = [], None
        for r, i in items:
            mk = r['d'][:7]
            if mk != cur:
                cur = mk; y, m = map(int, mk.split('-'))
                out.append(f'      <li class="rc-m" aria-hidden="true">{month_label(m, y) if r["k"] == "up" else month_label(m) + " <small>2026년 개최</small>"}</li>')
            out.append(rc_item(r, i))
        return '\n'.join(out)
    maj = ''.join(f'<a href="../../{r["id"]}/"><b lang="ko">{e(r["name"])}</b><span>{e(kdate(r["date"]) if r.get("date") else r["season"])}</span><i>코스·페이스표 →</i></a>' for r in majors[:6])
    if kind == 'region':
        others = ''.join(f'<a href="../{REGION_SLUG[x]}/"{" aria-current=page" if x == key else ""}>{e(x)}</a>' for x in hub_regions())
        cross = ''.join(f'<a href="../../distance/{k}/">{e(lab)}</a>' for k, _s, lab, _m in DIST_HUB)
    else:
        others = ''.join(f'<a href="../{k}/"{" aria-current=page" if k == key else ""}>{e(lab)}</a>' for k, _s, lab, _m in DIST_HUB)
        cross = ''.join(f'<a href="../../region/{REGION_SLUG[x]}/">{e(x)}</a>' for x in hub_regions())
    tool = ''
    if kind == 'distance' and DIST_HUB[[x[0] for x in DIST_HUB].index(key)][3]:
        tool = f'<div class="cta"><span>{e(label)} 목표 기록, 구간마다 몇 분에 지나야 할까</span><a href="#race?rd={DIST_HUB[[x[0] for x in DIST_HUB].index(key)][3]:g}&goal={14400 if key == "full" else 7200 if key == "half" else 3300}">구간표 만들기 →</a></div>'
    else:
        tool = '<div class="cta"><span>목표 기록, 구간마다 몇 분에 지나야 할까</span><a href="#race">구간표 만들기 →</a></div>'
    body = f"""<section class="view" data-view="race-hub">
  <nav class="crumb" aria-label="현재 위치"><a href="#home">{e(brand())}</a> › <a href="#calendar">대회 일정</a> › <span>{e(label)}</span></nav>
  <div class="view-head">
    <h1>{e(h1)}<br><small>2026·2027</small></h1>
    <p>{e(what)} 대회 {len(pick)}개를 날짜순으로 모았습니다. 다가오는 대회 {len(up)}개, 2027년 날짜가 아직 나오지 않아 2026년 개최일로 적은 대회 {len(last)}개입니다. 종목과 날짜는 바뀔 수 있으니 접수 전에 공식 사이트에서 확인하세요.</p>
  </div>
  <p class="basis" id="goal-box"></p>
  <p class="hub-links" aria-label="같은 종류의 다른 목록">{others}</p>
  {('<section class="panel"><h2>주요 대회 안내</h2><nav class="next three" aria-label="주요 대회">' + maj + '</nav></section>') if maj else ''}
  <section class="panel rl" aria-labelledby="hub-up">
    <h2 id="hub-up">다가오는 대회 <small>{len(up)}개</small></h2>
    {('<ul class="rl-list">' + chr(10) + lst(up) + chr(10) + '    </ul>') if up else '<p class="note">지금은 일정이 잡힌 다가오는 대회가 없습니다. 아래 2026년 개최일을 보고 내년 시기를 가늠해 보세요.</p>'}
  </section>
  {tool}
  <section class="panel rl" aria-labelledby="hub-last">
    <h2 id="hub-last">2027 예상 <small>2026년 개최일 기준</small></h2>
    <p class="note">대부분 해마다 비슷한 시기에 열립니다. 2027년 날짜가 발표되면 대회 일정에 반영합니다.</p>
    {('<ul class="rl-list">' + chr(10) + lst(last) + chr(10) + '    </ul>') if last else '<p class="note">목록에 없습니다.</p>'}
  </section>
  <aside class="ad" data-ad="racehub-1">광고 자리 · 애드센스 승인 뒤 표시</aside>
  <section class="panel hubs"><h2>다른 목록</h2><p class="hub-links">{cross}</p></section>
</section>
"""
    path = f'marathon-schedule/{kind}/{slug}'
    lds = []
    if cfg['siteUrl']:
        base = cfg['siteUrl'] + '/'
        lds.append({'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
            {'@type': 'ListItem', 'position': 1, 'name': brand(), 'item': base},
            {'@type': 'ListItem', 'position': 2, 'name': '대회 일정', 'item': base + 'marathon-schedule/'},
            {'@type': 'ListItem', 'position': 3, 'name': label, 'item': base + path + '/'}]})
    title = f'{h1} 2026·2027: {len(pick)}개 대회 날짜와 종목 모음'
    desc = f'{what} 마라톤 대회 {len(pick)}개의 날짜, 종목, 공식 사이트를 날짜순으로 정리했습니다. 2027년 날짜가 나오지 않은 대회는 2026년 개최일로 시기를 가늠할 수 있습니다.'
    return {'path': path, 'body': body, 'lds': lds, 'title': title, 'desc': desc}

def race_blocks(site=False):
    races = RACE_DATA['races']
    fixed = sorted([r for r in races if r.get('date')], key=lambda r: r['date'])
    tba = sorted([r for r in races if not r.get('date')], key=lambda r: r.get('sort') or r['last'][5:])
    rows = []
    for m in REG_ORDER:
        names = [f'<span lang="ko">{html.escape(r["name"])}</span>' + html.escape(' ' + T('(추첨)') if r['id'] == 'jtbc' else ' ' + T('(기록 제출 후 접수)') if r['id'] == 'seoul' else '')
                 for r in races if r.get('regMonth') == m]
        if names:
            rows.append(f'            <tr><td>{html.escape(T(m))}</td><td>{", ".join(names)}</td></tr>')
    regions = [g for g in REGIONS if any(r['rg'] == g for r in RACE_LIST['races'])]
    return {'race_fixed': '\n'.join(race_card(r, site) for r in fixed), 'race_tba': '\n'.join(race_card(r, site) for r in tba),
            'race_reg_rows': '\n'.join(rows), 'racesChecked': kdate(RACE_DATA['checked']),
            'rl_up': rc_list('up'), 'rl_last': rc_list('last'), 'rlChecked': kdate(RACE_LIST['checked']), 'rl_hubs': rl_hubs() if site else '',
            'rl_regions': '\n'.join(f'          <option value="{g}">{html.escape(T(g))}</option>' for g in regions),
            'rlTotal': str(len(RACE_LIST['races']) + len(RACE_DATA['races']))}

# ───────── 목표 기록별 페이스: 검색으로 들어오는 입구. 숫자는 core.js 로 계산한다 ─────────
GOAL_DISTS = {   # 이름, 거리(m), 짧은 이름, 구간표에 넣을 지점(km)
    'full': ('풀코스', 42195, '풀', [5, 10, 15, 20, 21.0975, 25, 30, 35, 40, 42.195]),
    'half': ('하프', 21097.5, '하프', [5, 10, 15, 20, 21.0975]),
    '10k': ('10km', 10000, '10K', list(range(1, 11))),
    '5k': ('5km', 5000, '5K', list(range(1, 6))),
}
GOALS = [        # 거리, 목표(분), 주소, 풀코스 서브 표기 여부
    ('full', 180, 'sub-3-marathon', True), ('full', 195, 'sub-315-marathon', True), ('full', 210, 'sub-330-marathon', True),
    ('full', 225, 'sub-345-marathon', True), ('full', 240, 'sub-4-marathon', True), ('full', 270, 'sub-430-marathon', True),
    ('full', 300, 'sub-5-marathon', True), ('full', 330, 'sub-530-marathon', True),
    ('half', 90, 'half-marathon-1-30', False), ('half', 105, 'half-marathon-1-45', False), ('half', 120, 'half-marathon-2-00', False),
    ('half', 135, 'half-marathon-2-15', False), ('half', 150, 'half-marathon-2-30', False),
    ('10k', 40, '10k-40-minutes', False), ('10k', 45, '10k-45-minutes', False), ('10k', 50, '10k-50-minutes', False),
    ('10k', 55, '10k-55-minutes', False), ('10k', 60, '10k-60-minutes', False), ('10k', 70, '10k-70-minutes', False),
    ('5k', 20, '5k-20-minutes', False), ('5k', 25, '5k-25-minutes', False), ('5k', 30, '5k-30-minutes', False), ('5k', 35, '5k-35-minutes', False),
]
def f_pace(sec):
    x = int(round(sec)); return f'{x // 60}:{x % 60:02d}'
def f_time(sec):
    x = int(round(sec)); h, m = x // 3600, x % 3600 // 60
    return f'{h}:{m:02d}:{x % 60:02d}' if h else f'{m}:{x % 60:02d}'
def k_time(mins):
    h, m = divmod(int(mins), 60)
    if L() == 'en':
        return ' '.join(t for t in (f'{h} hour' + ('s' if h > 1 else '') if h else '', f'{m} minutes' if m else '') if t)
    if L() == 'ja':
        return (f'{h}時間' if h else '') + (f'{m}分' if m else '')
    return ' '.join(t for t in (f'{h}시간' if h else '', f'{m}분' if m else '') if t)
def k_pace(sec):
    if L() == 'en':
        return f_pace(sec)
    if L() == 'ja':
        return f'{sec // 60}分' + (f'{sec % 60}秒' if sec % 60 else '')
    return f'{sec // 60}분' + (f' {sec % 60}초' if sec % 60 else '')

def nick(mins):
    h, m = divmod(mins, 60)
    t = f'{h}' + (f':{m:02d}' if m else '')
    return {'en': f'Sub-{t}', 'ja': f'サブ{t}'}.get(L(), f'서브{t}' if not m else f'서브 {t}')

def gname(g):
    if g['sub']:
        return T('풀코스 {nick}', nick=nick(g['mins']))
    if L() == 'en':
        return f'{T(g["dname"])} in {k_time(g["mins"])}'
    return f'{T(g["dname"])} {k_time(g["mins"])}'

def gshort(g):
    return nick(g['mins']) if g['sub'] else k_time(g['mins'])

def gcourse(g):
    km = f'{g["meters"] / 1000:g}km'
    return T('{dist} {km}', dist=T(g['dname']), km=km) if g['dist'] in ('full', 'half') else km

_goal_cache = None
def goals():
    # 목표마다 페이스·구간·필요한 실력을 계산해 둔다(node 로 src/core.js 를 그대로 쓴다)
    global _goal_cache
    if _goal_cache is not None:
        return _goal_cache
    js = ("const C=require(process.argv[1]),G=JSON.parse(process.argv[2]);"
          "console.log(JSON.stringify(G.map(g=>{const i=C.runIndex(g[0],g[1]);return{idx:i,z:C.paces(i),pr:C.predictions(i).map(p=>[p.id,p.label,p.minutes])}})))")
    res = subprocess.run(['node', '-e', js, os.path.join(SRC, 'core.js'), json.dumps([[GOAL_DISTS[g[0]][1], g[1]] for g in GOALS])],
                         check=True, capture_output=True, text=True)
    out = []
    for (dist, mins, slug, sub), calc in zip(GOALS, json.loads(res.stdout)):
        dname, meters, dshort, marks = GOAL_DISTS[dist]
        pace = int(mins * 60 // (meters / 1000))                 # 이 페이스면 목표 안쪽으로 들어온다
        finish = pace * meters / 1000
        out.append({
            'dist': dist, 'mins': mins, 'slug': slug, 'dname': dname, 'meters': meters, 'sub': sub,
            'pace': pace, 'finish': finish, 'exact': abs(finish - mins * 60) < 0.5,
            'lap': pace * 0.4, 'kmh': math.ceil(3600 / pace * 10 - 1e-9) / 10,
            'splits': [('하프' if abs(k - 21.0975) < 0.01 and dist == 'full' else '완주' if abs(k * 1000 - meters) < 1 else f'{k}km', pace * k) for k in marks],
            'idx': calc['idx'], 'z': calc['z'], 'pr': [(i, l, m) for i, l, m in calc['pr'] if i != dist],
        })
    _goal_cache = out
    return out

def goal_tables(site):
    e = html.escape
    blocks = []
    for dist, (dname, meters, _s, _m) in GOAL_DISTS.items():
        rows = []
        for g in [x for x in goals() if x['dist'] == dist]:
            label = f'{e(gshort(g))} <small>{f_time(g["mins"] * 60)}</small>'
            if site:
                label = f'<a href="{g["slug"]}/">{label}</a>'
            rows.append(f'          <tr><th scope="row">{label}</th><td>{f_pace(g["pace"])}</td><td>{f_pace(g["lap"])}</td><td>{g["kmh"]:.1f}km/h</td></tr>')
        km = f'{meters / 1000:g}km'
        blocks.append(f'''  <section class="panel" aria-labelledby="gt-{dist}">
    <h2 id="gt-{dist}">{e(T(dname))} <small>{km}</small></h2>
    <div class="tbl-wrap">
      <table class="goal-table">
        <thead><tr><th scope="col">{e(T("목표"))}</th><th scope="col">{e(T("km당"))}</th><th scope="col">400m</th><th scope="col">{e(T("러닝머신"))}</th></tr></thead>
        <tbody>
{chr(10).join(rows)}
        </tbody>
      </table>
    </div>
  </section>''')
    return '\n'.join(blocks)

CARE = {
    'full': ['풀코스 준비에서 부상은 대회 날보다 훈련 중에 생깁니다. 한 번에 달리는 거리를 최근 30일 최장 거리보다 10% 넘게 늘리면 과사용 부상이 늘어난다는 추적 연구가 있어, 장거리주는 조금씩 늘리는 편이 안전합니다.',
             '훈련 대부분은 옆 사람과 대화가 되는 이지 페이스로 채우고, 목표 페이스는 장거리주 후반에 일부만 넣습니다.',
             '정강이나 발등처럼 뼈 위를 누르면 아프고 달릴수록 심해지는 통증은 쉬는 것이 먼저이고, 며칠 쉬어도 그대로면 진료가 필요합니다.'],
    'half': ['하프는 주말 장거리주를 꾸준히 늘려야 후반이 버텨집니다. 한 번에 달리는 거리는 최근 30일 최장 거리보다 10% 넘게 늘리지 않는 편이 안전합니다.',
             '훈련 대부분은 대화가 되는 이지 페이스로 채우고, 역치 훈련은 한 번에 주간 거리의 10% 안쪽으로 둡니다.',
             '달리는 중에 한 지점이 콕 집어 아프고 달릴수록 심해지면 그날은 멈추는 것이 맞습니다.'],
    '10k': ['10km 기록을 당기려고 인터벌을 갑자기 늘리면 종아리와 아킬레스건에 부담이 몰립니다. 인터벌은 한 번에 주간 거리의 8% 안쪽으로 둡니다.',
            '빠른 훈련은 주 1~2회면 충분하고, 나머지는 대화가 되는 이지 페이스로 채웁니다.',
            '아침 첫걸음에 발꿈치나 아킬레스건이 뻣뻣하고 아픈 날이 이어지면 빠른 훈련부터 줄입니다.'],
    '5k': ['5km 기록은 짧고 빠른 훈련으로 당기지만, 반복 훈련은 한 번에 주간 거리의 5% 안쪽으로 두고 달린 시간의 2~3배를 쉽니다.',
           '빠른 훈련 전에는 10~15분 가볍게 달려 몸을 덥힙니다. 주 1~2회면 충분하고, 나머지는 이지 페이스로 채웁니다.',
           '허벅지 뒤나 종아리가 뜨끔하면 그날 빠른 훈련은 접는 것이 맞습니다.'],
}

def goal_page(g, prev, nxt):
    e = html.escape
    name, pace, idx = gname(g), f_pace(g['pace']), f'{g["idx"]:.1f}'
    tk = k_time(g['mins'])
    if g['exact']:
        lead = T('{course}를 {time}에 달리려면 km당 {pace} 페이스가 필요합니다.', course=gcourse(g), time=tk, pace=k_pace(g['pace']))
    else:
        lead = T('{course}를 {time} 안에 들어오려면 km당 {pace} 페이스가 필요합니다.', course=gcourse(g), time=tk, pace=k_pace(g['pace']))
    lead += ' ' + T('이 페이스로 처음부터 끝까지 고르게 달리면 {finish}에 들어옵니다.', finish=f_time(g['finish']))
    if g['exact']:
        lead += ' ' + T('{time} 벽을 깨려면 km당 1초씩만 더 당기면 됩니다.', time=tk)
    stats = ''.join(f'\n      <div class="stat"><span class="k">{e(k)}</span><span class="big">{v}</span><span class="cap">{e(c)}</span></div>' for k, v, c in [
        (T('km당 페이스'), pace, T('이보다 느려지면 목표를 넘깁니다')), (T('400m 트랙'), f_pace(g['lap']), T('한 바퀴 기록')),
        (T('러닝머신'), f'{g["kmh"]:.1f}<small>km/h</small>', T('이 속도 이상')), (T('필요한 {brand}'), idx, T('이 기록에 해당하는 수준'))])
    rows = '\n'.join(f'          <tr><th scope="row">{e(T(k))}</th><td>{f_time(t)}</td></tr>' for k, t in g['splits'])
    eq = '\n'.join(f'          <tr><th scope="row">{e(T(l))}</th><td>{f_time(m * 60)}</td></tr>' for _i, l, m in g['pr'])
    z = g['z']
    zrows = '\n'.join(f'          <tr><th scope="row">{e(T(k))}</th><td>{v}</td></tr>' for k, v in [
        ('E 이지', f'{f_pace(z["eFast"])}~{f_pace(z["eSlow"])}'), ('M 마라톤', f_pace(z['m'])), ('T 역치', f_pace(z['t'])), ('I 인터벌', f_pace(z['i'])), ('R 반복', f_pace(z['r']))])
    others = ', '.join(T('{label} 약 {time}', label=T(l), time=f_time(m * 60)) for _i, l, m in g['pr'])
    if g['dist'] in ('full', 'half'):
        q3 = (T('{name} 목표라면 10km는 몇 분에 뛰어야 하나요?', name=name),
              T('같은 수준의 유산소 능력으로 보면 {others}입니다. 다만 짧은 거리 기록이 좋아도 장거리 훈련이 부족하면 후반에 페이스가 떨어집니다.', others=others))
    else:
        q3 = (T('{name} 기록이면 하프와 풀코스는 얼마나 나올까요?', name=name),
              T('같은 수준의 유산소 능력으로 보면 {others}입니다. 그 거리를 충분히 준비했을 때의 값이라, 장거리 훈련이 부족하면 이보다 느리게 나옵니다.', others=others))
    faq = [(T('{name} 페이스는 km당 몇 분인가요?', name=name),
            T('km당 {kpace}({pace})입니다. 이 페이스로 고르게 달리면 {finish}에 들어옵니다. 400m 트랙으로는 한 바퀴 {lap}입니다.',
              kpace=k_pace(g['pace']), pace=pace, finish=f_time(g['finish']), lap=f_pace(g['lap']))),
           (T('러닝머신으로는 시속 몇 km에 맞춰야 하나요?'),
            T('시속 {kmh}km 이상입니다. 러닝머신은 바람 저항이 없어 같은 속도라도 야외보다 조금 편하게 느껴질 수 있습니다.', kmh=f'{g["kmh"]:.1f}')), q3]
    faq_html = '\n'.join(f'      <div><h3>{e(q)}</h3><p>{e(a)}</p></div>' for q, a in faq)
    care = '\n'.join(f'      <li>{e(T(t))}</li>' for t in CARE[g['dist']])
    def near(x, word):
        if not x:
            return ''
        sub = T('km당 {pace} · 러닝머신 {kmh}km/h', pace=f_pace(x['pace']), kmh=f"{x['kmh']:.1f}")
        return f'<a href="../{x["slug"]}/"><b>{e(gname(x))}</b><span>{e(sub)}</span><i>{e(word)} →</i></a>'
    body = f'''<section class="view" data-view="goal">
  <nav class="crumb" aria-label="{e(T('현재 위치'))}"><a href="#home">{e(brand())}</a> › <a href="#goals">{e(T('목표 페이스표'))}</a> › <span>{e(name)}</span></nav>
  <div class="view-head">
    <h1>{e(T('{name} 페이스', name=name))}<br>{e(T('km당 {pace}', pace=pace))}</h1>
    <p>{e(lead)}</p>
  </div>
  <section class="panel" aria-label="{e(T('핵심 숫자'))}">
    <div class="gates">{stats}
    </div>
  </section>
  <div class="two">
    <section class="panel" aria-labelledby="g-split">
      <h2 id="g-split">{e(T('구간별 통과 시각'))}</h2>
      <div class="tbl-wrap">
        <table class="goal-table">
          <thead><tr><th scope="col">{e(T('지점'))}</th><th scope="col">{e(T('통과 시각'))}</th></tr></thead>
          <tbody>
{rows}
          </tbody>
        </table>
      </div>
      <div class="cta"><span>{e(T('전반을 아끼는 후반 가속 구간표는'))}</span><a href="#race">{e(T('대회 계획에서 만들기'))} →</a></div>
    </section>
    <div class="stack">
      <section class="panel" aria-labelledby="g-eq">
        <h2 id="g-eq">{e(T('이 목표, 지금 실력으로 될까'))}</h2>
        <p>{e(T('{name} 기록은 {brand} {idx} 수준입니다. 같은 수준이면 다른 거리에서는 아래 기록이 나옵니다. 최근 기록이 이보다 빠르면 사정권입니다.', name=name, idx=idx))}</p>
        <div class="tbl-wrap">
          <table class="goal-table">
            <thead><tr><th scope="col">{e(T('거리'))}</th><th scope="col">{e(T('같은 수준의 기록'))}</th></tr></thead>
            <tbody>
{eq}
            </tbody>
          </table>
        </div>
        <div class="cta"><span>{e(T('내 기록으로 {brand} 확인'))}</span><a href="#home">{e(T('계산하기'))} →</a></div>
      </section>
      <section class="panel" aria-labelledby="g-zone">
        <h2 id="g-zone">{e(T('이 기록을 내는 러너의 훈련 페이스'))}</h2>
        <div class="tbl-wrap">
          <table class="goal-table">
            <thead><tr><th scope="col">{e(T('강도'))}</th><th scope="col">{e(T('km당'))}</th></tr></thead>
            <tbody>
{zrows}
            </tbody>
          </table>
        </div>
        <p class="note">{e(T('훈련 페이스는 목표가 아니라 지금 기록에 맞춥니다. 아직 이 기록이 아니라면 최근 기록으로 계산한 페이스로 훈련하세요.'))}</p>
      </section>
    </div>
  </div>
  <section class="panel" aria-labelledby="g-care">
    <h2 id="g-care">{e(T('다치지 않고 준비하려면'))}</h2>
    <ul class="prose">
{care}
    </ul>
    <div class="cta"><span>{e(T('이번 장거리, 얼마까지 늘려도 될까'))}</span><a href="#spike">{e(T('거리 급증 체크'))} →</a></div>
  </section>
  <section class="panel" aria-labelledby="g-faq">
    <h2 id="g-faq">{e(T('자주 묻는 질문'))}</h2>
    <div class="faq">
{faq_html}
    </div>
  </section>
  <aside class="ad" data-ad="goalpage-1">광고 자리 · 애드센스 승인 뒤 표시</aside>
  <nav class="next three" aria-label="{e(T('다른 목표'))}">
    {near(nxt, T('한 단계 위 목표'))}{near(prev, T('한 단계 아래 목표'))}<a href="#goals"><b>{e(T('목표 기록별 페이스표'))}</b><span>{e(T('풀코스, 하프, 10km, 5km 목표를 한 표에서 봅니다.'))}</span><i>{e(T('전체 표'))} →</i></a>
  </nav>
</section>
'''
    path = 'pace-chart/' + g['slug']
    lds = [{'@context': 'https://schema.org', '@type': 'FAQPage', 'mainEntity': [
        {'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in faq]}]
    if cfg['siteUrl']:
        base = cfg['siteUrl'] + '/' + META[L()]['prefix']
        lds.append({'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
            {'@type': 'ListItem', 'position': 1, 'name': brand(), 'item': base},
            {'@type': 'ListItem', 'position': 2, 'name': T('목표 페이스표'), 'item': base + 'pace-chart/'},
            {'@type': 'ListItem', 'position': 3, 'name': name, 'item': base + path + '/'}]})
    return {'path': path, 'body': body, 'lds': lds,
            'title': T('{name} 페이스표: km당 {pace}, 구간별 통과 시각', name=name, pace=pace),
            'desc': lead + ' ' + T('구간별 통과 시각과 러닝머신 속도, 같은 수준의 다른 거리 기록, 훈련 페이스까지 정리했습니다.')}

# ───────── 러닝 용어, 러닝 부상, 첫 화면의 다가오는 대회 ─────────
TERMS = json.loads(read(SRC, 'data', 'terms.json'))
INJURIES = json.loads(read(SRC, 'data', 'injuries.json'))
SCIENCE = json.loads(read(SRC, 'data', 'science.json'))
RUNGUIDE = json.loads(read(SRC, 'data', 'runguide.json'))   # 러닝 가이드(대회 준비·처음 달리는 러너, 한국어만)
NEWS = json.loads(read(SRC, 'data', 'news.json'))
COLUMNS = json.loads(read(SRC, 'data', 'columns.json'))
for _c in COLUMNS['items']:
    NEWS['items'].append({'kind': 'column', 'id': _c['id'], 'date': _c['date'], 'tag': '칼럼', 'title': _c['title'],
                          'dek': _c['desc'], 'url': (cfg['siteUrl'] + '/column/' + _c['id'] + '/') if cfg['siteUrl'] else ''})
NEWS['items'].sort(key=lambda x: x['date'], reverse=True)
GUIDES = json.loads(read(SRC, 'data', 'guides.json'))
VIDEOS = json.loads(read(SRC, 'data', 'videos.json'))

VCAT = dict(VIDEOS['cats'])
VCAT_ICON = {'science': '🧪', 'injury': '🦴', 'safety': '❤️', 'life': '👟', 'quiz': '🩻'}

def short_card(k, v, lazy_label='러닝 쇼츠'):
    """쇼츠 한 편: 9:16 포스터 버튼. 누르기 전에는 유튜브를 부르지 않는다"""
    e = html.escape
    cat = v.get('cat', 'science')
    img = f'<img src="/{e(v["poster"])}" alt="" loading="lazy" decoding="async" width="540" height="960">' if v.get('poster') else ''
    return (f'<button type="button" class="yt-play sp sp-{e(cat)}{" has-img" if img else ""}" data-yt="{e(v["yt"])}" data-title="{e(v["title"])}" aria-label="EP{v.get("ep", "")} {e(v["title"])} 영상 재생">'
            f'{img}<span class="sp-ep" aria-hidden="true"><small>EP</small>{v.get("ep", "")}</span>'
            f'<span class="sp-cat">{VCAT_ICON.get(cat, "🏃")} {e(VCAT.get(cat, ""))}</span>'
            f'<b>{e(v["title"])}</b><span class="yt-ic" aria-hidden="true">▶</span><small class="sp-by">{e(lazy_label)} · 1분</small></button>')

def video_html(key):
    """러닝 쇼츠: 누르기 전에는 유튜브를 부르지 않는 카드(한국어 사이트만)"""
    ks = VIDEOS['at'].get(key)
    if not ks or L() != 'ko' or not CUR.get('site'):
        return ''
    e = html.escape; hid = 'vd-' + re.sub(r'[^\w-]', '-', key)
    cards = ''.join(
        f'<figure class="yt">{short_card(k, VIDEOS["videos"][k])}'
        f'<figcaption><a href="https://www.youtube.com/shorts/{e(VIDEOS["videos"][k]["yt"])}" target="_blank" rel="noopener">유튜브에서 보기 ↗</a></figcaption></figure>'
        for k in ks)
    return (f'  <section class="panel vids" aria-labelledby="{hid}">\n    <h2 id="{hid}">영상으로 보기</h2>\n'
            f'    <div class="yt-row">{cards}</div>\n  </section>\n')

def video_read(k):
    """쇼츠 한 편에 이어 읽을 글: 그 쇼츠를 띄우는 글 쪽(러닝 과학 → 부상 → 칼럼 → 뉴스 순)"""
    pre = {'science:': '/running-science/', 'injury:': '/running-injuries/', 'column:': '/column/', 'news:': '/news/'}
    for kind, root in pre.items():
        for key, ks in VIDEOS['at'].items():
            if key.startswith(kind) and k in ks:
                return root + key[len(kind):] + '/'
    return ''

def shorts_home():
    """첫 화면 러닝 쇼츠: 분류 칩과 가로로 넘기는 포스터 줄, 누르면 창에서 재생(한국어 사이트만)"""
    if L() != 'ko' or not CUR.get('site'):
        return ''
    e = html.escape
    vs = sorted(VIDEOS['videos'].items(), key=lambda kv: -kv[1].get('ep', 0))
    have = [c for c, _l in VIDEOS['cats'] if any(v.get('cat') == c for _k, v in vs)]
    chips = '<button type="button" class="chip on" data-scat="" aria-pressed="true">전체</button>' + ''.join(
        f'<button type="button" class="chip" data-scat="{c}" aria-pressed="false">{VCAT_ICON.get(c, "")} {e(VCAT[c])}</button>' for c in have)
    def read(k):
        u = video_read(k)
        return f'<a class="sp-read" href="{e(u)}">글로 읽기 →</a>' if u else ''
    cards = ''.join(f'<li data-scat="{e(v.get("cat", ""))}">{short_card(k, v)}{read(k)}</li>' for k, v in vs)
    return f"""  <section class="panel shorts" id="shorts" aria-labelledby="shorts-h">
    <div class="shorts-head">
      <div>
        <p class="eyebrow">RUNJISU SHORTS</p>
        <h2 id="shorts-h">1분 러닝 쇼츠</h2>
        <p class="note">정형외과 전문의가 러닝 과학과 부상을 1분 안에 풀어 드립니다. 누르면 이 자리에서 바로 재생됩니다.</p>
      </div>
      <div class="shorts-nav" aria-hidden="true"><button type="button" class="sn" data-snav="-1" tabindex="-1">‹</button><button type="button" class="sn" data-snav="1" tabindex="-1">›</button></div>
    </div>
    <p class="hub-links shorts-cats" role="group" aria-label="쇼츠 분류">{chips}</p>
    <ul class="shorts-row" id="shorts-row">{cards}</ul>
    <div class="cta"><span>새 편은 유튜브 채널에 먼저 올라옵니다</span><a href="{e(VIDEOS['channel'])}" target="_blank" rel="noopener">유튜브에서 전체 보기 ↗</a></div>
  </section>
"""

COACH_ICON = '<path d="M5 4h14v16H5z"/><path d="m8.5 12.5 2.5 2.5 4.5-5.5"/>'
ALARM_ICON = '<circle cx="12" cy="13.5" r="7"/><path d="M12 9.8v3.9l2.6 1.6M4 6.8 7 4.2M20 6.8l-3-2.6"/>'
def alarm_banner():
    """첫 화면 맨 위: Autophagy 알람기로 가는 큰 띠"""
    return (f'  <a class="alarm-bn" href="#routine"><svg viewBox="0 0 24 24" aria-hidden="true">{ALARM_ICON}</svg>'
            '<span><b>Autophagy 알람기</b><small>먹고, 달리고, 자는 시간을 알려 드립니다</small></span><i>알람 맞추기</i></a>\n')
def home_show():
    """첫 화면 맨 위: 소개, 바로 가기 버튼, 숫자 몇 개, 최신 쇼츠 한 편(한국어 사이트만)"""
    if L() != 'ko' or not CUR.get('site'):
        return ''
    e = html.escape
    fk = VIDEOS.get('featured') or max(VIDEOS['videos'], key=lambda k: VIDEOS['videos'][k].get('ep', 0))
    fv = VIDEOS['videos'][fk]
    n_tools = sum(1 for v in VIEWS if v[2] and v[0] not in ('home', 'tools', 'about', 'terms', 'injury', 'gear')) + len(KO_APPS)
    stats = [(f'{n_tools}', '계산 도구'), (f'{len(VIDEOS["videos"])}', '러닝 쇼츠'), (f'{len(SCIENCE["articles"])}', '러닝 과학 글'), (f'{len(INJURIES)}', '부상 가이드')]
    dl = ''.join(f'<div><dt>{e(l)}</dt><dd class="num">{e(n)}</dd></div>' for n, l in stats)
    tiles = [('routine', '알람기', ALARM_ICON),
             ('goals', '목표 페이스', '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5V9.5M9.5 2.8h5M18.5 6.5l1.5-1.5"/>'),
             ('calendar', '대회 일정', '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
             ('coach', '훈련 코치', COACH_ICON),
             ('autopsy', '레이스 해부', '<path d="M4 20V11M9.5 20V5M15 20v-7M20.5 20v-4"/>'),
             ('race', '대회 구간표', '<path d="M5 20V4M5 4h11l-2 3.5 2 3.5H5"/>'),
             ('injury', '러닝 부상', '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M12 8v8M8 12h8"/>'),
             ('heart', '심박 존', '<path d="M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.6 4.2 4.2 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/><path d="M6 12h3l1.5-2.5 2 4.5 1.5-2h4"/>'),
             ('news', '마라톤 뉴스', NEWS_ICON)]
    tl = ''.join(f'<a href="#{v}" class="tile"><svg viewBox="0 0 24 24" aria-hidden="true">{ic}</svg><span>{e(lab)}</span></a>' for v, lab, ic in tiles)
    return alarm_banner() + coach_slot() + f"""  <section class="show" aria-labelledby="show-h">
    <div class="show-track" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
    <div class="show-copy">
      <p class="show-eye"><span class="live" aria-hidden="true"></span>정형외과 전문의가 만든 러닝 계산기</p>
      <p class="show-h" id="show-h">기록은 숫자로,<br><em>몸은 과학으로.</em></p>
      <p class="show-lead">대회를 고르면 그날까지 매일 뭘 뛸지 알려 드립니다. 아프면 계획도 바뀝니다. 가입 없이 무료로 씁니다.</p>
      <div class="show-cta"><a class="btn big" href="#coach">내 훈련 계획 만들기</a><a class="btn ghost big" href="#calc">내 {e(brand())} 계산하기</a></div>
      <dl class="show-stats">{dl}</dl>
    </div>
    <figure class="show-phone">
      <div class="phone">{short_card(fk, fv, '새 쇼츠')}</div>
      <figcaption><span class="new">NEW</span> EP{fv.get('ep', '')} · {e(VCAT.get(fv.get('cat'), ''))}</figcaption>
    </figure>
  </section>
  <nav class="tiles" aria-label="자주 쓰는 도구">{tl}</nav>
{season_banner()}"""

NEWS_TAG = {'칼럼': ('✍️', '#334155', '#8193b2'), '안전': ('❤️', '#d93a54', '#ff8a96'), '대회': ('🏁', '#1f47e6', '#6f8cff'), '기록': ('⏱️', '#087a5c', '#36cfa0'),
            '정책': ('🏛️', '#5b3fd0', '#a38bff'), '이슈': ('📣', '#b85e0c', '#ffb35c'), '엘리트': ('🥇', '#8a6a00', '#f0c541')}

def news_thumb(x):
    ic, c1, c2 = NEWS_TAG.get(x['tag'], ('🏃', '#1f47e6', '#6f8cff'))
    return f'<span class="nthumb" style="--c1:{c1};--c2:{c2}" aria-hidden="true"><i>{ic}</i><b>{html.escape(x["tag"])}</b></span>'

def news_item(x):
    """뉴스 카드 한 장. 런지수 정리 글은 그 쪽으로, 스크랩은 눌러서 요약과 원문 링크를 편다"""
    e = html.escape
    own = x['kind'] in ('brief', 'column')
    src = ('런지수 칼럼' if x['kind'] == 'column' else '런지수 정리') if own else x['source']
    meta = f'<small class="nmeta">{e(src)} | {e(x["date"].replace("-", "."))}</small>'
    text = e(' '.join([x['title'], x.get('orig', ''), src, x['tag'], x.get('sum', x.get('dek', ''))]))
    head = f'{news_thumb(x)}<span class="nbody"><b class="ntitle"><em class="nbadge{"" if own else " ai"}">{("칼럼" if x["kind"] == "column" else "런지수 정리") if own else "요약"}</em> {e(x["title"])}</b>'
    if own:
        return f'<li class="nitem" data-tag="{e(x["tag"])}" data-text="{text}"><a class="ncard" href="#{"column" if x["kind"] == "column" else "news"}/{x["id"]}">{head}<span class="norig">{e(x["dek"])}</span>{meta}</span></a></li>'
    orig = f'<span class="norig">{e(x["orig"])}</span>' if x.get('orig') else ''
    more = f'<a class="btn ghost small" href="#{x["link"][0]}">{e(x["link"][1])} →</a>' if x.get('link') else ''
    return (f'<li class="nitem" data-tag="{e(x["tag"])}" data-id="{e(x["id"])}" data-text="{text}"><details class="ncard-d"><summary class="ncard">{head}{orig}{meta}</span></summary>'
            f'<div class="nmore"><p>{e(x["sum"])}</p>' + (f'<p class="nnote"><b>런지수 해설</b> {e(x["note"])}</p>' if x.get('note') else '') + f'<p class="nacts"><a class="btn small" href="{e(x["url"])}" target="_blank" rel="noopener">원문 보기 · {e(x["source"])} ↗</a>{more}</p></div></details></li>')

def news_list(items):
    return '<ul class="nlist">' + ''.join(news_item(x) for x in items) + '</ul>'

def news_home():
    items = NEWS['items'] if cfg['indexNewsHub'] else [x for x in NEWS['items'] if x['kind'] in ('brief', 'column')]
    if L() != 'ko' or not items:
        return ''
    return (f'  <section class="panel" aria-labelledby="news-h">\n    <h2 id="news-h">마라톤 뉴스</h2>\n'
            f'    {news_list(items[:4])}\n'
            f'    <div class="cta"><span>러너가 알아야 할 소식 {len(NEWS["items"])}건</span><a href="#news">뉴스 전체 보기 →</a></div>\n  </section>\n')

def news_index():
    e = html.escape
    tags = [t for t in NEWS_TAG if any(x['tag'] == t for x in NEWS['items'])]
    chips = '<button type="button" class="chip on" data-ntag="">전체</button>' + ''.join(f'<button type="button" class="chip" data-ntag="{e(t)}">{NEWS_TAG[t][0]} {e(t)}</button>' for t in tags)
    body = f"""<section class="view" data-view="news">
  <nav class="crumb" aria-label="현재 위치"><a href="#home">{e(brand())}</a> › <span>마라톤 뉴스</span></nav>
  <div class="view-head">
    <h1>마라톤 뉴스<br><small>러너가 알아야 할 소식</small></h1>
    <p>{e(NEWS['intro'])}</p>
  </div>
  <div class="nsearch" role="search">
    <h2>뉴스 목록 <small>{e(NEWS.get('updated', NEWS['items'][0]['date']).replace('-', '.'))} 업데이트</small></h2>
    <input type="search" id="news-q" placeholder="뉴스 검색" aria-label="뉴스 검색" autocomplete="off">
  </div>
  <p class="hub-links ntags" role="group" aria-label="분류">{chips}</p>
  <div id="news-list">{news_list(NEWS['items'])}</div>
  <p class="note" id="news-empty" hidden>찾는 뉴스가 없습니다. 다른 낱말로 찾아보세요.</p>
  <p class="note">'요약'은 기사 내용을 {e(brand())}가 새로 요약한 것입니다. 정확한 내용과 사진은 원문에서 확인하세요.</p>
  <aside class="ad" data-ad="news-0">광고 자리 · 애드센스 승인 뒤 표시</aside>
</section>
"""
    title = '마라톤 뉴스: 러너가 알아야 할 대회·기록·안전 소식'
    desc = '러너가 알아야 할 마라톤 대회, 기록, 안전, 정책 소식을 런지수가 골라 요약하고 원문 링크를 답니다. 뉴스 검색과 분류별 보기를 지원합니다.'
    lds = []
    if cfg['siteUrl']:
        lst = [y for y in NEWS['items'] if y.get('url') or y['kind'] == 'brief']
        lds.append({'@context': 'https://schema.org', '@type': 'ItemList', 'name': '마라톤 뉴스', 'itemListElement': [
            {'@type': 'ListItem', 'position': n, 'name': x['title'],
             'url': (cfg['siteUrl'] + '/news/' + x['id'] + '/') if x['kind'] == 'brief' else x['url']} for n, x in enumerate(lst, 1)]})
    return {'path': 'news', 'body': body, 'lds': lds, 'title': title, 'desc': desc}

def news_page(x):
    e = html.escape
    pts = ''.join(f'    <h2>{e(p["h"])}</h2>\n    <p>{e(p["p"])}</p>\n' for p in x['points'])
    take = ''.join(f'<p>{e(t)}</p>' for t in x['take'])
    links = ''.join(f'<a href="#{v}"><b>{e(t)}</b><i>→</i></a>' for v, t in x['links'])
    rel = ''.join(f'<li><a href="{e(u)}" target="_blank" rel="noopener">{e(t)} ↗</a></li>' for t, u in x.get('related', []))
    others = [y for y in NEWS['items'] if y['id'] != x['id']][:4]
    more = news_list(others) if others else ''
    src = x['source']
    body = f"""<section class="view" data-view="news">
  <nav class="crumb" aria-label="현재 위치"><a href="#home">{e(brand())}</a> › <a href="#news">마라톤 뉴스</a> › <span>{e(x["short"])}</span></nav>
  <article class="sci news">
    <div class="view-head">
      <p class="kicker">마라톤 뉴스 · {e(x["tag"])} · {e(kdate(x["date"]))} 정리</p>
      <h1>{e(x["title"])}</h1>
      <p class="lead">{e(x["dek"])}</p>
      <p class="news-src">출처: {e(src["name"])} <a class="btn ghost small" href="{e(src["url"])}" target="_blank" rel="noopener">{e(src["label"])} ↗</a></p>
    </div>
    <section class="panel prose sci-body" aria-label="핵심 내용">
{pts}    </section>
{video_html('news:' + x['id'])}    <section class="panel warn" aria-labelledby="news-take-h">
      <h2 id="news-take-h">{e(brand())}가 덧붙이면</h2>
      {take}
    </section>
    <section class="panel" aria-labelledby="news-try-h">
      <h2 id="news-try-h">{e(brand())}에서 해 보기</h2>
      <nav class="sci-tools" aria-label="관련 도구와 글">{links}</nav>
    </section>
    <aside class="ad" data-ad="news-1">광고 자리 · 애드센스 승인 뒤 표시</aside>
    <section class="panel sci-refs" aria-labelledby="news-ref-h">
      <h2 id="news-ref-h">원문과 관련 보도</h2>
      <ol><li><a href="{e(src["url"])}" target="_blank" rel="noopener">{e(src["name"])} ↗</a></li>{rel}</ol>
      <p class="note">이 글은 원문의 내용을 {e(brand())}가 요약·정리한 것으로, 발언 내용은 출연자의 의견입니다. 정확한 내용은 원문에서 확인하세요. 일반적인 건강 정보이며 개인의 진단이나 치료를 대신하지 않습니다. 가슴 통증, 실신, 심한 어지럼이 있으면 바로 진료를 받으세요.</p>
    </section>
    {('<section class="panel" aria-labelledby="news-more-h"><h2 id="news-more-h">다른 마라톤 뉴스</h2>' + more + '</section>') if more else ''}
  </article>
</section>
"""
    path = 'news/' + x['id']
    lds = []
    if cfg['siteUrl']:
        url = cfg['siteUrl'] + '/' + path + '/'
        lds.append({'@context': 'https://schema.org', '@type': 'NewsArticle', 'headline': x['title'], 'description': x['dek'], 'inLanguage': 'ko',
                    'mainEntityOfPage': url, 'datePublished': x['date'], 'isBasedOn': src['url'],
                    'author': {'@type': 'Organization', 'name': brand(), 'url': cfg['siteUrl'] + '/'},
                    'publisher': {'@type': 'Organization', 'name': brand(), 'url': cfg['siteUrl'] + '/'}})
        lds.append({'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
            {'@type': 'ListItem', 'position': 1, 'name': brand(), 'item': cfg['siteUrl'] + '/'},
            {'@type': 'ListItem', 'position': 2, 'name': '마라톤 뉴스', 'item': cfg['siteUrl'] + '/news/'},
            {'@type': 'ListItem', 'position': 3, 'name': x['short'], 'item': url}]})
    return {'path': path, 'body': body, 'lds': lds, 'title': x['title'], 'desc': x['dek']}
SCI_FOR = {'home': 'training-intensities', 'goals': 'training-intensities', 'race': 'taper', 'plan': 'training-intensities',
           'spike': 'training-adaptation', 'heart': 'heart-rate', 'fitage': 'vo2max', 'injury': 'training-adaptation',
           'shoes': 'running-economy', 'pace': 'running-economy', 'calendar': 'heat-and-cold', 'crew': 'training-intensities'}

# 계산 결과 바로 밑 '이 결과로 읽어 볼 글' 자리(한국어 사이트). 고르는 규칙은 app.js의 각 계산기에 있다.
RN_AFTER = {'home': ('class="carry"', '</nav>'), 'race': ('id="race-res"', '</section>'), 'plan': ('id="plan-res"', '</section>'),
            'spike': ('id="spike-res"', '</section>'), 'fitage': ('id="fit-res"', '</section>'), 'crew': ('aria-labelledby="crew-out-h"', '</section>'),
            'heart': ('aria-labelledby="hr-tbl-h"', '</section>'), 'pace': ('aria-labelledby="pace-tbl-h"', '</section>'),
            'shoes': ('aria-labelledby="closet-h"', '</section>')}

def _clip(t, n=72):
    t = re.sub(r'\s+', ' ', t).strip()
    return t if len(t) <= n else t[:n].rstrip(' ,.·') + '…'

def reads_map():
    """계산기 결과 밑에 띄울 글 목록: 키 → 제목·한 줄 소개·주소"""
    m = {}
    for a in SCIENCE['articles']:
        m['sci:' + a['id']] = {'t': a['title'].split(':')[0], 'd': _clip(a['desc']), 'u': '/running-science/' + a['id'] + '/'}
    for c in COLUMNS['items']:
        t, _, d = c['title'].partition(':')
        m['col:' + c['id']] = {'t': t.strip(), 'd': _clip(d or c['desc']), 'u': '/column/' + c['id'] + '/'}
    for x in NEWS['items']:
        if x['kind'] == 'brief':
            m['news:' + x['id']] = {'t': x['title'].split(':')[0], 'd': _clip(x['dek']), 'u': '/news/' + x['id'] + '/'}
    for x in INJURIES:
        m['inj:' + x['slug']] = {'t': x['name'], 'd': _clip(x['tail']), 'u': '/running-injuries/' + x['slug'] + '/'}
    return m

def rn_slot(vid, body):
    """결과 블록 바로 뒤에 빈 '읽어 볼 글' 자리를 넣는다(채우는 것은 app.js)"""
    if vid not in RN_AFTER:
        return body
    a, close = RN_AFTER[vid]
    i = body.find(a)
    if i < 0:
        return body
    j = body.find(close, i)
    if j < 0:
        return body
    j += len(close)
    return body[:j] + '\n    <div class="panel readnext" data-rn hidden></div>' + body[j:]

# 부상 글과 러닝 과학 글을 서로 잇는 목록(한국어만). 부상 → 이어 읽을 과학 글
INJ_SCI = {
    'stress-fracture': ['training-adaptation', 'training-intensities'],
    'shin-splints': ['training-adaptation', 'running-economy'],
    'runners-knee': ['running-economy', 'training-adaptation'],
    'it-band-syndrome': ['training-adaptation', 'running-economy'],
    'plantar-fasciitis': ['training-adaptation', 'running-economy'],
    'achilles-tendinopathy': ['training-adaptation', 'running-economy'],
    'hamstring-strain': ['training-intensities', 'running-economy'],
    'ankle-sprain': ['training-adaptation'],
    'knee-osteoarthritis': ['training-adaptation', 'running-economy'],
    'meniscus-tear': ['training-adaptation'],
    'gluteal-tendinopathy': ['training-adaptation', 'training-intensities'],
    'calf-strain': ['training-adaptation', 'running-economy'],
    'hip-groin-pain': ['training-adaptation', 'training-intensities'],
    'low-back-pain': ['training-adaptation', 'running-economy'],
    'patellar-tendinopathy': ['training-adaptation', 'training-intensities'],
    'mortons-neuroma': ['running-economy'],
    'big-toe-pain': ['running-economy'],
}

def read_panel(keys, title, hid):
    """정해 둔 글 몇 편을 '읽기 →' 카드로 보여 주는 칸(한국어 쪽에서만 부른다)"""
    rm = reads_map(); e = html.escape
    cards = ''.join(f'<a href="{rm[k]["u"]}"><b>{e(rm[k]["t"])}</b><span>{e(rm[k]["d"])}</span><i>읽기 →</i></a>' for k in keys if k in rm)
    if not cards:
        return ''
    return (f'  <section class="panel readnext" aria-labelledby="{hid}">\n    <h2 id="{hid}">{e(title)}</h2>\n'
            f'    <nav class="next" aria-label="{e(title)}">{cards}</nav>\n  </section>\n')

def sci_by_id(i):
    return next(a for a in SCIENCE['articles'] if a['id'] == i)

def sci_cta(vid):
    """도구 쪽에서 관련 과학 글로 가는 줄(한국어 사이트만)"""
    if vid not in SCI_FOR:
        return ''
    a = sci_by_id(SCI_FOR[vid])
    return f'  <div class="cta sci-cta"><span>왜 그럴까: {html.escape(a["short"])}</span><a href="#science/{a["id"]}">러닝 과학 읽기 →</a></div>\n'

def sci_home():
    if L() != 'ko':
        return ''
    cards = ''.join(f'<a href="#science/{a["id"]}"><b>{html.escape(a["title"].split(":")[0])}</b><span>{html.escape(a["desc"])}</span><i>읽기 →</i></a>'
                    for a in SCIENCE['articles'][:4])
    return (f'  <section class="panel" aria-labelledby="sci-h">\n    <h2 id="sci-h">러닝 과학</h2>\n'
            f'    <p class="note">계산기 숫자 뒤에 있는 몸의 원리를 정형외과 전문의의 눈으로 풀었습니다.</p>\n'
            f'    <nav class="next" aria-label="러닝 과학">{cards}</nav>\n'
            f'    <div class="cta"><span>VO2max부터 테이퍼링까지 8편</span><a href="#science">연재 전체 보기 →</a></div>\n  </section>\n')

def sci_index():
    e = html.escape
    cards = ''.join(f'<a href="{a["id"]}/"><b><small>{n:02d}</small> {e(a["title"])}</b><span>{e(a["desc"])}</span><i>읽기 →</i></a>'
                    for n, a in enumerate(SCIENCE['articles'], 1))
    body = f"""<section class="view" data-view="science">
  <nav class="crumb" aria-label="현재 위치"><a href="#home">{e(brand())}</a> › <span>러닝 과학</span></nav>
  <div class="view-head">
    <h1>러닝 과학<br><small>숫자 뒤에 있는 몸의 원리</small></h1>
    <p>{e(SCIENCE['intro'])}</p>
  </div>
  <nav class="next sci-list" aria-label="러닝 과학 글">{cards}</nav>
{guide_html('science')}  <aside class="ad" data-ad="science-0">광고 자리 · 애드센스 승인 뒤 표시</aside>
  <p class="note">이 연재는 일반적인 건강 정보이며 개인의 진단이나 치료를 대신하지 않습니다.</p>
</section>
"""
    title = '러닝 과학: VO2max, 젖산 역치, 러닝 이코노미, 훈련 강도와 테이퍼링'
    desc = '잭 다니엘스의 훈련 원리를 생리학으로 풀고 정형외과 전문의의 부상 이야기를 덧붙인 8편 연재. VO2max, 젖산 역치, 러닝 이코노미, 훈련 강도, 적응과 회복, 심박수, 더위와 추위, 테이퍼링.'
    lds = []
    if cfg['siteUrl']:
        lds.append({'@context': 'https://schema.org', '@type': 'ItemList', 'name': '러닝 과학', 'itemListElement': [
            {'@type': 'ListItem', 'position': n, 'url': cfg['siteUrl'] + '/running-science/' + a['id'] + '/', 'name': a['title']} for n, a in enumerate(SCIENCE['articles'], 1)]})
    lds += guide_lds('science')
    return {'path': 'running-science', 'body': body, 'lds': lds, 'title': title, 'desc': desc}

# ───────── 글쓴이·날짜(한국어 글): 누가 언제 썼고 언제 고쳤는지 ─────────
INJURY_DATE = '2026-11-13'
SCIENCE_DATE = '2026-11-23'

def kdot(d):
    return d.replace('-', '.')

def byline_top(pub, upd=None):
    if L() != 'ko':
        return ''
    when = f'<time datetime="{pub}">{kdot(pub)}</time>' + (f' · 수정 <time datetime="{upd}">{kdot(upd)}</time>' if upd and upd != pub else '')
    return f'    <p class="byline">정형외과 전문의 작성 · {when}</p>\n'

def author_box(pub, upd=None):
    if L() != 'ko':
        return ''
    e = html.escape
    upd_html = f' · 수정 <time datetime="{upd}">{kdot(upd)}</time>' if upd and upd != pub else ''
    return (f'  <aside class="panel author" aria-label="글쓴이">\n'
            f'    <span class="author-av" aria-hidden="true">{e(brand()[:1])}</span>\n'
            f'    <div>\n'
            f'      <b>{e(brand())} 운영자 · 정형외과 전문의</b>\n'
            f'      <p>정형외과 진료를 하며 풀코스 대회를 직접 달리는 러너가 쓰고 검토했습니다.</p>\n'
            f'      <p class="author-d">작성 <time datetime="{pub}">{kdot(pub)}</time>{upd_html} · <a href="#about">누가 쓰나, 계산 근거 →</a></p>\n'
            f'    </div>\n'
            f'  </aside>\n')

def author_ld():
    return {'@type': 'Person', 'name': brand() + ' 운영자', 'jobTitle': '정형외과 전문의', 'url': cfg['siteUrl'] + '/about/'}

def sci_page(n, a):
    e = html.escape
    arts = SCIENCE['articles']
    secs = '\n'.join(f'    <h2>{e(x["h"])}</h2>\n' + ''.join(f'    <p>{e(p)}</p>\n' for p in x['p']) for x in a['sections'])
    tools = ''.join(f'<a href="#{v}"><b>{e(t)}</b><i>→</i></a>' for v, t in a['tools'])
    refs = ''.join(f'<li>{e(r)}</li>' for r in a['refs'])
    near = [arts[(n - 2) % len(arts)], arts[n % len(arts)]]
    nav = ''.join(f'<a href="../{x["id"]}/"><b>{e(x["title"])}</b><span>{e(x["desc"])}</span><i>{lab} →</i></a>' for x, lab in zip(near, ('이전 글', '다음 글')))
    body = f"""<section class="view" data-view="science">
  <nav class="crumb" aria-label="현재 위치"><a href="#home">{e(brand())}</a> › <a href="#science">러닝 과학</a> › <span>{e(a["short"])}</span></nav>
  <article class="sci">
    <div class="view-head">
      <p class="kicker">러닝 과학 {n:02d} / {len(arts):02d}</p>
      <h1>{e(a["title"])}</h1>
      <p class="lead">{e(a["lead"])}</p>
{byline_top(a.get("date", SCIENCE_DATE), a.get("updated"))}    </div>
    <section class="panel prose sci-body">
{secs}    </section>
{video_html('science:' + a['id'])}    <section class="panel warn" aria-labelledby="sci-ortho-h">
      <h2 id="sci-ortho-h">정형외과 전문의의 한마디</h2>
      <p>{e(a["ortho"])}</p>
    </section>
    <section class="panel" aria-labelledby="sci-try-h">
      <h2 id="sci-try-h">{e(brand())}에서 해 보기</h2>
      <nav class="sci-tools" aria-label="관련 도구">{tools}</nav>
    </section>
{read_panel(['inj:' + k for k, v in INJ_SCI.items() if a['id'] in v][:4], '이 원리와 이어지는 러닝 부상', 'sci-inj-h')}{author_box(a.get("date", SCIENCE_DATE), a.get("updated"))}    <aside class="ad" data-ad="science-1">광고 자리 · 애드센스 승인 뒤 표시</aside>
    <section class="panel sci-refs" aria-labelledby="sci-ref-h">
      <h2 id="sci-ref-h">참고 문헌</h2>
      <ol>{refs}</ol>
      <p class="note">이 글은 『Daniels' Running Formula』를 비롯한 위 자료의 개념을 바탕으로 {e(brand())}가 새로 쓴 글이며, 책의 문장과 표를 옮기지 않았습니다. 일반적인 건강 정보로, 개인의 진단과 치료를 대신하지 않습니다.</p>
    </section>
    <nav class="next" aria-label="다른 글">{nav}</nav>
  </article>
</section>
"""
    path = 'running-science/' + a['id']
    lds = []
    if cfg['siteUrl']:
        url = cfg['siteUrl'] + '/' + path + '/'
        lds.append({'@context': 'https://schema.org', '@type': 'Article', 'headline': a['title'], 'description': a['desc'], 'inLanguage': 'ko',
                    'mainEntityOfPage': url, 'author': author_ld(),
                    'publisher': {'@type': 'Organization', 'name': brand(), 'url': cfg['siteUrl'] + '/'},
                    'datePublished': a.get('date', SCIENCE_DATE), 'dateModified': a.get('updated') or a.get('date', SCIENCE_DATE),
                    'citation': a['refs']})
        lds.append({'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
            {'@type': 'ListItem', 'position': 1, 'name': brand(), 'item': cfg['siteUrl'] + '/'},
            {'@type': 'ListItem', 'position': 2, 'name': '러닝 과학', 'item': cfg['siteUrl'] + '/running-science/'},
            {'@type': 'ListItem', 'position': 3, 'name': a['short'], 'item': url}]})
    return {'path': path, 'body': body, 'lds': lds, 'title': a['title'], 'desc': a['desc']}


# ───────── 러닝 가이드(한국어만): src/data/runguide.json ─────────
def guide_href(v):
    return '/running-weather/' if v == 'weather' else '#' + v

def guide_home():
    """첫 화면·전체 도구에 넣는 러닝 가이드 칸"""
    if L() != 'ko':
        return ''
    e = html.escape
    cards = ''.join(f'<a href="/guide/{a["id"]}/"><b>{e(a["title"].split(":")[0])}</b><span>{e(_clip(a["desc"]))}</span><i>읽기 →</i></a>'
                    for a in RUNGUIDE['articles'][:4])
    return (f'  <section class="panel" aria-labelledby="rg-h">\n    <h2 id="rg-h">러닝 가이드</h2>\n'
            f'    <p class="note">대회 준비와 처음 달리기, 훈련 순서와 안전 기준을 정형외과 전문의가 정리했습니다.</p>\n'
            f'    <nav class="next" aria-label="러닝 가이드">{cards}</nav>\n'
            f'    <div class="cta"><span>첫 풀코스부터 러닝화 고르기까지 {len(RUNGUIDE["articles"])}편</span><a href="/guide/">가이드 전체 보기 →</a></div>\n  </section>\n')

def guide_index():
    e = html.escape
    groups = ''
    for gid, gname in RUNGUIDE['groups']:
        arts = [a for a in RUNGUIDE['articles'] if a['group'] == gid]
        cards = ''.join(f'<a href="{a["id"]}/"><b>{e(a["title"])}</b><span>{e(a["desc"])}</span><i>읽기 →</i></a>' for a in arts)
        groups += f'  <section class="panel" aria-labelledby="rg-{gid}">\n    <h2 id="rg-{gid}">{e(gname)}</h2>\n    <nav class="next sci-list" aria-label="{e(gname)}">{cards}</nav>\n  </section>\n'
    body = f"""<section class="view" data-view="guide">
  <nav class="crumb" aria-label="현재 위치"><a href="#home">{e(brand())}</a> › <span>러닝 가이드</span></nav>
  <div class="view-head">
    <h1>러닝 가이드<br><small>대회 준비와 처음 달리는 러너를 위해</small></h1>
    <p>{e(RUNGUIDE['intro'])}</p>
  </div>
{groups}  <aside class="ad" data-ad="guide-0">광고 자리 · 애드센스 승인 뒤 표시</aside>
  <p class="note">이 가이드는 일반적인 건강 정보이며 개인의 진단이나 치료를 대신하지 않습니다.</p>
</section>
"""
    title = '러닝 가이드: 첫 풀코스, 하프 준비, 대회 날, 회복, 처음 달리기, 러닝화'
    desc = '정형외과 전문의가 정리한 러닝 가이드. 첫 풀코스 16주, 하프 10주 준비, 대회 전날과 당일, 완주 뒤 회복, 달리기 시작 첫 8주, 걷기·달리기 섞기, 러닝화 고르기, 40대 이후 시작.'
    lds = []
    if cfg['siteUrl']:
        lds.append({'@context': 'https://schema.org', '@type': 'ItemList', 'name': '러닝 가이드', 'itemListElement': [
            {'@type': 'ListItem', 'position': n, 'url': cfg['siteUrl'] + '/guide/' + a['id'] + '/', 'name': a['title']} for n, a in enumerate(RUNGUIDE['articles'], 1)]})
    return {'path': 'guide', 'body': body, 'lds': lds, 'title': title, 'desc': desc}

def guide_page(n, a):
    e = html.escape
    arts = RUNGUIDE['articles']
    out = []
    for x in a['sections']:
        out.append(f'    <h2>{e(x["h"])}</h2>\n')
        out += [f'    <p>{e(t)}</p>\n' for t in x.get('p', [])]
        if x.get('list'):
            out.append('    <ul>' + ''.join(f'<li>{e(t)}</li>' for t in x['list']) + '</ul>\n')
        if x.get('table'):
            t = x['table']
            out.append('    <div class="tbl-wrap"><table class="goal-table"><thead><tr>' + ''.join(f'<th scope="col">{e(h)}</th>' for h in t['head']) + '</tr></thead><tbody>'
                       + ''.join('<tr>' + ''.join(f'<td>{e(c)}</td>' for c in r) + '</tr>' for r in t['rows']) + '</tbody></table></div>\n')
        out += [f'    <p>{e(t)}</p>\n' for t in x.get('after', [])]
    secs = ''.join(out)
    tools = ''.join(f'<a href="{guide_href(v)}"><b>{e(t)}</b><i>→</i></a>' for v, t in a['tools'])
    faq = ''.join(f'    <details><summary>{e(q)}</summary><p>{e(ans)}</p></details>\n' for q, ans in a['faq'])
    near = [arts[(n - 2) % len(arts)], arts[n % len(arts)]]
    nav = ''.join(f'<a href="../{x["id"]}/"><b>{e(x["title"])}</b><span>{e(_clip(x["desc"]))}</span><i>{lab} →</i></a>' for x, lab in zip(near, ('이전 글', '다음 글')))
    gname = dict(RUNGUIDE['groups'])[a['group']]
    body = f"""<section class="view" data-view="guide">
  <nav class="crumb" aria-label="현재 위치"><a href="#home">{e(brand())}</a> › <a href="/guide/">러닝 가이드</a> › <span>{e(a["short"])}</span></nav>
  <article class="sci">
    <div class="view-head">
      <p class="kicker">러닝 가이드 · {e(gname)}</p>
      <h1>{e(a["title"])}</h1>
      <p class="lead">{e(a["lead"])}</p>
{byline_top(a["date"], a.get("updated"))}    </div>
    <section class="panel prose sci-body">
{secs}    </section>
    <section class="panel warn" aria-labelledby="rg-ortho-h">
      <h2 id="rg-ortho-h">정형외과 전문의 메모</h2>
      <p>{e(a["ortho"])}</p>
    </section>
    <section class="panel" aria-labelledby="rg-try-h">
      <h2 id="rg-try-h">{e(brand())}에서 이어 보기</h2>
      <nav class="sci-tools" aria-label="관련 도구와 글">{tools}</nav>
    </section>
    <aside class="ad" data-ad="guide-1">광고 자리 · 애드센스 승인 뒤 표시</aside>
    <section class="panel faq" aria-labelledby="rg-faq-h">
      <h2 id="rg-faq-h">자주 묻는 질문</h2>
{faq}    </section>
{author_box(a["date"], a.get("updated"))}    <p class="note">일반적인 건강 정보이며 개인의 진단이나 치료를 대신하지 않습니다. 가슴 통증, 실신, 심한 어지럼이 있으면 바로 진료를 받으세요.</p>
    <nav class="next" aria-label="다른 글">{nav}</nav>
  </article>
</section>
"""
    path = 'guide/' + a['id']
    lds = []
    if cfg['siteUrl']:
        url = cfg['siteUrl'] + '/' + path + '/'
        lds.append({'@context': 'https://schema.org', '@type': 'Article', 'headline': a['title'], 'description': a['desc'], 'inLanguage': 'ko',
                    'mainEntityOfPage': url, 'author': author_ld(),
                    'publisher': {'@type': 'Organization', 'name': brand(), 'url': cfg['siteUrl'] + '/'},
                    'datePublished': a['date'], 'dateModified': a.get('updated') or a['date']})
        lds.append({'@context': 'https://schema.org', '@type': 'FAQPage', 'mainEntity': [
            {'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': ans}} for q, ans in a['faq']]})
        lds.append({'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
            {'@type': 'ListItem', 'position': 1, 'name': brand(), 'item': cfg['siteUrl'] + '/'},
            {'@type': 'ListItem', 'position': 2, 'name': '러닝 가이드', 'item': cfg['siteUrl'] + '/guide/'},
            {'@type': 'ListItem', 'position': 3, 'name': a['short'], 'item': url}]})
    return {'path': path, 'body': body, 'lds': lds, 'title': a['title'], 'desc': a['desc']}

# ───────── 러닝 날씨 쪽(한국어만): 지금 점수, 옷차림, 좋은 시간, 이번 주 ─────────
WEATHER_FAQ = [
    ('러닝 점수는 어떻게 매기나요?', '100점에서 시작해 체감 온도가 7도보다 낮거나 15도보다 높을수록, 이슬점이 높아 후텁지근할수록, 바람이 초속 5m를 넘을수록, 비나 눈이 올수록, 미세먼지 예보가 나쁠수록, 해가 진 뒤일수록 점수를 뺍니다. 천둥·번개나 미세먼지 매우 나쁨이면 10점 아래로 내립니다.'),
    ('달리기 가장 좋은 기온은 몇 도인가요?', '대부분의 러너는 체감 7~15도에서 기록이 가장 잘 나옵니다. 달리기 시작하면 몸에서 열이 많이 나기 때문에 서 있을 때 살짝 쌀쌀한 날이 달리기에는 알맞습니다.'),
    ('옷은 어떻게 입어야 하나요?', '서 있을 때보다 10도쯤 따뜻하다고 생각하고 한 단계 가볍게 입으세요. 처음 5분이 살짝 춥게 느껴지면 알맞게 입은 것입니다. 손, 귀, 목은 작은 장비로 따로 가리면 조절하기 쉽습니다.'),
    ('더운 날은 페이스를 얼마나 늦춰야 하나요?', '기온과 이슬점을 화씨로 바꿔 더한 값이 120을 넘으면 늦추기 시작합니다. 130이면 1~2%, 150이면 3~4.5%, 170이면 6~8% 정도이고, 180을 넘으면 페이스 훈련은 쉬는 편이 좋습니다. 경험에서 나온 대략의 규칙이어서 몸 상태에 따라 더 늦춰도 됩니다.'),
    ('미세먼지가 나쁜 날도 달려도 되나요?', '나쁨이면 인터벌처럼 숨이 차는 훈련은 미루고 짧고 가볍게만 달리세요. 매우 나쁨이면 실내로 옮기거나 쉬는 편이 좋습니다. 이 쪽의 미세먼지는 예보 모델 값이어서 에어코리아 측정소 값과 함께 보세요.'),
]

def weather_page():
    e = html.escape
    outfit_rows = [('22도 이상', '민소매나 반팔', '반바지', '모자, 선크림, 물'), ('15~22도', '반팔', '반바지', ''),
                   ('9~15도', '반팔이나 얇은 긴팔', '반바지', ''), ('3~9도', '긴팔 기능성 티', '반바지나 얇은 타이츠', '얇은 장갑'),
                   ('-2~3도', '긴팔 + 얇은 바람막이', '긴 타이츠', '장갑, 귀 덮는 머리띠'), ('-8~-2도', '기모 긴팔 + 바람막이', '기모 타이츠', '장갑, 비니, 넥워머'),
                   ('-8도 아래', '세 겹(땀 빼는 속옷, 보온층, 바람막이)', '기모 타이츠', '두꺼운 장갑, 비니, 넥워머')]
    trs = ''.join(f'<tr><th scope="row">{a}</th><td>{b}</td><td>{c}</td><td>{d or "–"}</td></tr>' for a, b, c, d in outfit_rows)
    faq = ''.join(f'<details><summary>{e(q)}</summary><p>{e(a)}</p></details>' for q, a in WEATHER_FAQ)
    body = f"""<section class="view" data-view="weather">
  <nav class="crumb" aria-label="현재 위치"><a href="#home">{e(brand())}</a> › <a href="#tools">전체 도구</a> › <span>러닝 날씨</span></nav>
  <div class="view-head">
    <h1>러닝 날씨<br><small>지금 달리기 점수, 옷차림, 좋은 시간</small></h1>
    <p>기온만 보면 놓치는 것들, 체감 온도와 습기, 바람, 비, 미세먼지, 어두운 시간을 한데 묶어 0~100점으로 보여 줍니다. 앞으로 24시간 가운데 가장 달리기 좋은 시간과 이번 주 날별 점수도 함께 봅니다.</p>
  </div>
  <section class="panel rw" id="rw" aria-labelledby="rw-h">
    <div class="wx-head">
      <h2 id="rw-h">지금 러닝 점수</h2>
      <div class="wx-pick">
        <label class="sr" for="rw-city">지역</label>
        <select id="rw-city"></select>
        <button type="button" class="btn ghost small" id="rw-here">내 위치</button>
      </div>
    </div>
    <div class="rw-now" id="rw-score" aria-live="polite"><p>불러오는 중…</p></div>
    <div class="rw-block">
      <h3>지금 입을 옷</h3>
      <ul class="rw-outfit" id="rw-outfit"></ul>
    </div>
    <div class="rw-block">
      <h3>앞으로 24시간</h3>
      <p class="rw-best" id="rw-best"></p>
      <ol class="rw-hours" id="rw-hours" aria-label="시간별 러닝 점수"></ol>
    </div>
    <div class="rw-block">
      <h3>이번 주 날별 점수</h3>
      <p class="note">그날 아침 6시부터 밤 9시 사이 가장 좋은 시간의 점수입니다. 사흘 뒤부터는 6시간 간격 예보여서 덜 정확합니다.</p>
      <ol class="rw-days" id="rw-days"></ol>
    </div>
    <div class="rw-block">
      <h3>더위 페이스 보정</h3>
      <div id="rw-heat"></div>
    </div>
    <p class="note" id="rw-note"></p>
  </section>
  <aside class="ad" data-ad="weather-1">광고 자리 · 애드센스 승인 뒤 표시</aside>
  <section class="panel prose" aria-labelledby="rw-how-h">
    <h2 id="rw-how-h">점수는 이렇게 매깁니다</h2>
    <p>100점에서 시작해 달리기를 힘들게 하거나 위험하게 만드는 것만큼 뺍니다. 85점 이상은 최고, 70점 이상은 좋음, 50점 이상은 보통, 30점 이상은 주의, 그 아래는 미루기입니다.</p>
    <ul>
      <li><b>체감 온도:</b> 7~15도는 깎지 않고, 그보다 춥거나 더울수록 1도마다 2.5점씩 뺍니다. 영하 10도 아래와 25도 위는 더 많이 뺍니다.</li>
      <li><b>습기:</b> 기온이 18도를 넘고 이슬점이 16도를 넘으면 땀이 잘 마르지 않아 이슬점 1도마다 3점을 뺍니다.</li>
      <li><b>바람:</b> 초속 5m를 넘는 바람은 1m/s마다 4점을 뺍니다.</li>
      <li><b>비와 눈:</b> 비가 오면 15점에 비의 양만큼 더 빼고, 눈이면 10점을 더 뺍니다. 천둥·번개가 치면 10점 아래로 내립니다.</li>
      <li><b>미세먼지:</b> 예보가 보통이면 5점, 나쁨이면 30점을 빼고, 매우 나쁨이면 10점 아래로 내립니다.</li>
      <li><b>어둠:</b> 해가 뜨기 전과 진 뒤에는 8점을 뺍니다. 밝은 옷과 라이트를 챙기세요.</li>
    </ul>
    <p class="note">점수는 건강한 성인을 기준으로 한 참고값입니다. 심장이나 호흡기 질환이 있거나 임신 중이라면 점수와 별개로 담당 의사와 상의하세요.</p>
  </section>
  <section class="panel" aria-labelledby="rw-wear-h">
    <h2 id="rw-wear-h">체감 온도별 러닝 옷차림</h2>
    <p class="note">달리면 몸이 금방 데워지므로 서 있을 때보다 한 단계 가볍게 입습니다. 비가 오면 얇은 방수 재킷과 챙 있는 모자, 어두울 때는 반사띠와 라이트를 더하세요.</p>
    <div class="tbl-wrap"><table><thead><tr><th scope="col">체감</th><th scope="col">상의</th><th scope="col">하의</th><th scope="col">더 챙길 것</th></tr></thead><tbody>{trs}</tbody></table></div>
  </section>
  <section class="panel prose" aria-labelledby="rw-safe-h">
    <h2 id="rw-safe-h">추운 날, 더운 날 안전하게</h2>
    <p><b>추운 날</b>에는 근육과 힘줄이 굳어 있어 처음 10분을 평소보다 천천히 시작하세요. 얼어붙은 길에서는 보폭을 줄이고, 땀이 식으면 체온이 빨리 떨어지므로 달린 뒤에는 바로 마른 옷으로 갈아입으세요.</p>
    <p><b>더운 날</b>에는 같은 페이스도 심박이 더 오릅니다. 페이스보다 느낌이나 심박을 기준으로 달리고, 한낮을 피해 이른 아침에 달리세요. 어지럽거나 소름이 돋거나 두통이 오면 바로 멈추고 그늘에서 쉬어야 합니다.</p>
    <p>더위와 추위가 몸에 어떤 일을 하는지는 <a href="#science/heat-and-cold">러닝 과학: 더위와 추위</a>에 정리했습니다.</p>
  </section>
  <section class="panel faq" aria-labelledby="rw-faq-h">
    <h2 id="rw-faq-h">자주 묻는 질문</h2>
    {faq}
  </section>
  <nav class="next" aria-label="함께 쓰면 좋은 도구"><a href="#pace"><b>페이스 변환</b><span>km당 페이스와 시속을 바로 바꿉니다</span><i>열기 →</i></a><a href="#heart"><b>심박 구간</b><span>더운 날은 페이스보다 심박으로</span><i>열기 →</i></a></nav>
</section>
"""
    title = '러닝 날씨: 오늘 달리기 점수, 옷차림, 좋은 시간'
    desc = '체감 온도, 습기, 바람, 비, 미세먼지, 어두운 시간을 묶은 0~100점 러닝 점수. 지금 입을 옷, 앞으로 24시간 가장 좋은 시간, 이번 주 날별 점수, 더위 페이스 보정까지 한 번에 봅니다.'
    lds = [{'@context': 'https://schema.org', '@type': 'FAQPage', 'mainEntity': [
        {'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in WEATHER_FAQ]}]
    if cfg['siteUrl']:
        lds.append({'@context': 'https://schema.org', '@type': 'WebApplication', 'name': title, 'description': desc, 'inLanguage': 'ko',
                    'url': cfg['siteUrl'] + '/running-weather/', 'applicationCategory': 'HealthApplication', 'operatingSystem': 'All',
                    'offers': {'@type': 'Offer', 'price': '0', 'priceCurrency': 'KRW'}})
    return {'path': 'running-weather', 'body': body, 'lds': lds, 'title': title, 'desc': desc}

def terms_html():
    e = html.escape; out = []
    for g in TERMS:
        rows = []
        for t in g['items']:
            name = T(t['t'])
            gloss = t.get('en', '')
            key = re.sub(r'[\s·]+', '', (name + gloss + t.get('k', '') + (t['t'].replace('{brand}', META['ko']['brand']) if L() != 'ko' else '')).lower())
            en = f'<small>{e(gloss)}</small>' if gloss and gloss.lower() != name.lower() else ''
            link = f' <a href="#{t["to"]}">{e(T(t["toLabel"]))} →</a>' if t.get('to') else ''
            rows.append(f'      <div data-term="{e(key)}"><dt>{e(name)}{en}</dt><dd>{e(T(t["d"]))}{link}</dd></div>')
        out.append(f'  <section class="panel" data-term-group aria-label="{e(T(g["group"]))}">\n    <h2>{e(T(g["group"]))}</h2>\n    <dl class="terms">\n' + '\n'.join(rows) + '\n    </dl>\n  </section>')
    return '\n'.join(out)

# ───────── 도구별 해설(한국어): src/data/guides.json ─────────
def guide_html(vid):
    g = GUIDES.get(vid)
    if not g or L() != 'ko' or not CUR.get('site'):
        return ''
    e = html.escape; vid = vid.replace(':', '-')
    out = [f'  <section class="panel prose guide" aria-labelledby="gd-{vid}">\n    <h2 id="gd-{vid}">{e(g["h"])}</h2>\n'] if g.get('h') else []
    if g.get('list'):
        out.append('    <ul class="guide-list">' + ''.join(f'<li><a href="#{v}"><b>{e(t)}</b></a> {e(d)}</li>' for v, t, d in g['list']) + '</ul>\n')
    out += [f'    <p>{e(x)}</p>\n' for x in g.get('p', [])]
    if g.get('points'):
        out.append('    <h3>알아 둘 점</h3>\n    <ul>' + ''.join(f'<li>{e(x)}</li>' for x in g['points']) + '</ul>\n')
    for k, sec in enumerate(g.get('sections', [])):   # 부상 글 보강: 헷갈리는 통증, 복귀 단계 같은 소제목 묶음
        tag = 'ol' if sec.get('ol') else 'ul'
        out.append(f'    <h3 id="gd-{vid}-s{k}">{e(sec["h"])}</h3>\n' + ''.join(f'    <p>{e(x)}</p>\n' for x in sec.get('p', []))
                   + (f'    <{tag}>' + ''.join(f'<li><b>{e(b)}</b> {e(t)}</li>' if b else f'<li>{e(t)}</li>' for b, t in sec['items']) + f'</{tag}>\n' if sec.get('items') else ''))
    if g.get('links'):
        out.append('    <p class="guide-links">' + ''.join(f'<a href="#{v}">{e(t)} →</a>' for v, t in g['links']) + '</p>\n')
    if g.get('h'):
        out.append('  </section>\n')
    if g.get('doc'):
        out.append(f'  <section class="panel warn" aria-labelledby="gd-{vid}-doc">\n    <h2 id="gd-{vid}-doc">정형외과 전문의 메모</h2>\n    <p>{e(g["doc"])}</p>\n  </section>\n')
    if g.get('faq'):
        out.append(f'  <section class="panel faq" aria-labelledby="gd-{vid}-faq">\n    <h2 id="gd-{vid}-faq">자주 묻는 질문</h2>\n'
                   + ''.join(f'    <details><summary>{e(q)}</summary><p>{e(a)}</p></details>\n' for q, a in g['faq']) + '  </section>\n')
    return ''.join(out)

def guide_lds(vid):
    g = GUIDES.get(vid)
    if not g or not g.get('faq') or L() != 'ko':
        return []
    return [{'@context': 'https://schema.org', '@type': 'FAQPage', 'mainEntity': [
        {'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in g['faq']]}]

# ───────── 러너 칼럼(한국어): src/data/columns.json ─────────
def _sec(t):
    h, m, x = (int(v) for v in t.split(':')); return h * 3600 + m * 60 + x

def split_chart(splits):
    W, H, l, r, t, b = 640, 240, 44, 14, 14, 30
    lo, hi = 270, 420
    X = lambda km: l + (W - l - r) * km / 42.195
    Y = lambda sec: t + (H - t - b) * (sec - lo) / (hi - lo)
    pace = lambda p: int(p.split(':')[0]) * 60 + int(p.split(':')[1])
    pts, prev = [], 0.0
    for _lab, km, _tm, pc, _rk in splits:
        y = Y(pace(pc)); pts += [(X(prev), y), (X(km), y)]; prev = km
    total = _sec(splits[-1][2]); avg = total / 42.195
    grid = ''.join(f'<line x1="{l}" x2="{W - r}" y1="{Y(v):.1f}" y2="{Y(v):.1f}" class="g"/><text x="{l - 6}" y="{Y(v) + 4:.1f}" text-anchor="end">{v // 60}:{v % 60:02d}</text>' for v in range(270, 421, 30))
    xt = ''.join(f'<text x="{X(k):.1f}" y="{H - 10}" text-anchor="middle">{k}km</text>' for k in (0, 10, 20, 30, 40))
    path = 'M' + ' L'.join(f'{x:.1f},{y:.1f}' for x, y in pts)
    a = Y(avg)
    return (f'<svg class="split-chart" viewBox="0 0 {W} {H}" role="img" aria-label="구간별 km당 페이스 그래프. 위가 빠르고 아래가 느립니다.">'
            f'{grid}{xt}<line x1="{l}" x2="{W - r}" y1="{a:.1f}" y2="{a:.1f}" class="avg"/>'
            f'<text x="{W - r}" y="{a - 6:.1f}" text-anchor="end" class="avg-t">전체 평균 {int(avg) // 60}:{int(avg) % 60:02d}</text>'
            f'<path d="{path}" class="ln"/></svg>')

def column_page(c):
    e = html.escape
    href = lambda v: v if v.startswith('/') else '#' + v
    links = ''.join(f'<a href="{href(v)}">{e(t)} →</a>' for v, t in c['links'])
    if c.get('splits'):                                # 레이스 리포트: 구간 기록지와 분석
        rows = ''.join(f'<tr><th scope="row">{e(lab)}</th><td>{e(tm)}</td><td>{e(pc)}</td><td>{rk:,}</td></tr>' for lab, _km, tm, pc, rk in c['splits'])
        mid = f"""    <section class="panel" aria-labelledby="col-split-h">
      <h2 id="col-split-h">구간 기록지</h2>
      {split_chart(c["splits"])}
      <div class="table-wrap"><table class="split-table"><thead><tr><th scope="col">지점</th><th scope="col">통과 시각</th><th scope="col">구간 페이스</th><th scope="col">남자부 순위</th></tr></thead><tbody>{rows}</tbody></table></div>
      <p class="note">{e(c["split_note"])}</p>
    </section>
    <section class="panel prose" aria-labelledby="col-an-h">
      <h2 id="col-an-h">런지수 구간 분석</h2>
      <ul>{''.join(f'<li>{e(x)}</li>' for x in c["analysis"])}</ul>
      <p class="guide-links">{links}</p>
    </section>
    <section class="panel warn" aria-labelledby="col-wall-h">
      <h2 id="col-wall-h">사점은 왜 30km 전후에 오나</h2>
      <p>{e(c["wall"])}</p>
    </section>
{picks_html('race', 'col-kit')}"""
    else:                                              # 그 밖의 칼럼: 소제목 묶음과 전문의 메모
        secs = ''.join(f'    <section class="panel prose" aria-labelledby="col-s{k}">\n      <h2 id="col-s{k}">{e(x["h"])}</h2>\n'
                       + ''.join(f'      <p>{e(t)}</p>\n' for t in x['p'])
                       + (f'      <p class="note">{e(x["src"])}</p>\n' if x.get('src') else '') + '    </section>\n'
                       for k, x in enumerate(c.get('sections', [])))
        tip = (f'    <section class="panel warn" aria-labelledby="col-tip-h">\n      <h2 id="col-tip-h">{e(c["tip"]["h"])}</h2>\n'
               + f'      <ul>{"".join(f"<li>{e(t)}</li>" for t in c["tip"]["items"])}</ul>\n    </section>\n') if c.get('tip') else ''
        mid = secs + tip + f'    <section class="panel" aria-labelledby="col-more-h">\n      <h2 id="col-more-h">이어 읽기</h2>\n      <p class="guide-links">{links}</p>\n    </section>\n'
    body = f"""<section class="view" data-view="column">
  <nav class="crumb" aria-label="현재 위치"><a href="#home">{e(brand())}</a> › <a href="#news">마라톤 뉴스</a> › <span>{e(c["short"])}</span></nav>
  <article class="sci column">
    <div class="view-head">
      <p class="kicker">{e(c["kicker"])}</p>
      <h1>{e(c["title"])}</h1>
      <p class="byline">{e(c["byline"])} · {e(c["date"].replace("-", "."))}</p>
    </div>
    <section class="panel prose sci-body col-body">
{''.join(f'      <p>{e(x)}</p>{chr(10)}' for x in c["body"])}    </section>
{video_html('column:' + c['id'])}{mid}{author_box(c["date"], c.get("updated"))}    <aside class="ad" data-ad="column-1">광고 자리 · 애드센스 승인 뒤 표시</aside>
    <p class="note">{e(c.get("disclaimer", "개인의 레이스 기록과 경험을 바탕으로 한 글이며, 훈련과 건강에 관한 내용은 일반 정보로 개인의 진단과 치료를 대신하지 않습니다."))}</p>
  </article>
</section>
"""
    path = 'column/' + c['id']
    lds = []
    if cfg['siteUrl']:
        url = cfg['siteUrl'] + '/' + path + '/'
        lds.append({'@context': 'https://schema.org', '@type': 'Article', 'headline': c['title'], 'description': c['desc'], 'inLanguage': 'ko',
                    'mainEntityOfPage': url, 'datePublished': c['date'], 'dateModified': c.get('updated') or c['date'],
                    'author': author_ld(),
                    'publisher': {'@type': 'Organization', 'name': brand(), 'url': cfg['siteUrl'] + '/'}})
        lds.append({'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
            {'@type': 'ListItem', 'position': 1, 'name': brand(), 'item': cfg['siteUrl'] + '/'},
            {'@type': 'ListItem', 'position': 2, 'name': '마라톤 뉴스', 'item': cfg['siteUrl'] + '/news/'},
            {'@type': 'ListItem', 'position': 3, 'name': c['short'], 'item': url}]})
    return {'path': path, 'body': body, 'lds': lds, 'title': c['title'], 'desc': c['desc']}

def view_lds(vid):
    if vid == 'terms':
        return [{'@context': 'https://schema.org', '@type': 'DefinedTermSet', 'name': T('러닝 용어 사전'), 'inLanguage': L(),
                 'hasDefinedTerm': [{'@type': 'DefinedTerm', 'name': T(t['t']), 'description': T(t['d'])} for g in TERMS for t in g['items']]}]
    return ()

def injury_cards(site):
    e = html.escape; out = []
    for x in INJURIES:
        if x.get('ko_only') and L() != 'ko':     # 한국어로만 쓴 부상 글은 영어·일본어판 목록에서 뺀다
            continue
        inner = f'<span class="where">{e(T(x["area"]))} · {e(T(x["where"]))}</span><b>{e(T(x["name"]))}</b><span>{e(T(x["tail"]))}</span>'
        out.append(f'    <a class="inj" href="{x["slug"]}/">{inner}<i>{e(T("증상과 대처 보기"))} →</i></a>' if site else f'    <div class="inj">{inner}</div>')
    return '\n'.join(out)

def injury_page(x, others):
    e = html.escape
    def ul(items):
        return '\n'.join(f'        <li>{e(T(t))}</li>' for t in items)
    name = T(x['name'])
    alias = ' · ' + T('다른 이름 {alias}', alias=T(x['alias'])) if x.get('alias') else ''
    near = ''.join(f'<a href="../{o["slug"]}/"><b>{e(T(o["name"]))}</b><span>{e(T(o["tail"]))}</span><i>{e(T("증상과 대처"))} →</i></a>' for o in others)
    body = f'''<section class="view" data-view="injury-page">
  <nav class="crumb" aria-label="{e(T('현재 위치'))}"><a href="#home">{e(brand())}</a> › <a href="#injury">{e(T('러닝 부상'))}</a> › <span>{e(name)}</span></nav>
  <div class="view-head">
    <h1>{e(name)}</h1>
    <p class="inj-where">{e(T('아픈 곳 · {where}', where=T(x['where'])))}{e(alias)}</p>
    <p>{e(T(x["lead"]))}</p>
{byline_top(x.get("date", INJURY_DATE), x.get("updated"))}  </div>
  <div class="two">
    <section class="panel" aria-labelledby="ij-feel">
      <h2 id="ij-feel">{e(T('이런 느낌이면'))}</h2>
      <ul class="prose">
{ul(x["feel"])}
      </ul>
    </section>
    <section class="panel" aria-labelledby="ij-why">
      <h2 id="ij-why">{e(T('왜 생기나'))}</h2>
      <ul class="prose">
{ul(x["why"])}
      </ul>
    </section>
  </div>
  <div class="two">
    <section class="panel" aria-labelledby="ij-do">
      <h2 id="ij-do">{e(T('스스로 할 수 있는 것'))}</h2>
      <ul class="prose">
{ul(x["do"])}
      </ul>
      <div class="cta"><span>{e(T('다시 늘릴 때, 이번 거리는 괜찮을까'))}</span><a href="#spike">{e(T('거리 급증 체크'))} →</a></div>
    </section>
    <section class="panel warn" aria-labelledby="ij-see">
      <h2 id="ij-see">{e(T('이럴 때는 진료를'))}</h2>
      <ul class="prose">
{ul(x["see"])}
      </ul>
    </section>
  </div>
{read_panel(['sci:' + k for k in INJ_SCI.get(x['slug'], [])], '왜 생기는지 더 깊이: 러닝 과학', 'ij-sci-h') if L() == 'ko' else ''}{video_html('injury:' + x['slug'])}{guide_html('injury:' + x['slug'])}{author_box(x.get("date", INJURY_DATE), x.get("updated"))}  <p class="note">{e(T('이 안내는 일반 정보이며 진단을 대신하지 않습니다. 같은 자리의 통증도 원인이 다를 수 있으니, 증상이 뚜렷하거나 오래가면 진료를 받으세요.'))}</p>
  <aside class="ad" data-ad="injurypage-1">광고 자리 · 애드센스 승인 뒤 표시</aside>
  <nav class="next three" aria-label="{e(T('다른 부상'))}">
    {near}<a href="#injury"><b>{e(T('러닝 부상 전체'))}</b><span>{e(T('무릎, 정강이, 발, 허벅지 부상을 한눈에 봅니다.'))}</span><i>{e(T('전체 보기'))} →</i></a>
  </nav>
</section>
'''
    path = 'running-injuries/' + x['slug']
    lds = []
    if cfg['siteUrl']:
        base = cfg['siteUrl'] + '/' + META[L()]['prefix']
        if L() == 'ko':
            pub = x.get('date', INJURY_DATE)
            lds.append({'@context': 'https://schema.org', '@type': 'Article', 'headline': f'{name}: {T(x["tail"])}', 'description': T(x['lead']), 'inLanguage': 'ko',
                        'mainEntityOfPage': base + path + '/', 'author': author_ld(),
                        'publisher': {'@type': 'Organization', 'name': brand(), 'url': cfg['siteUrl'] + '/'},
                        'datePublished': pub, 'dateModified': x.get('updated') or pub})
        lds.append({'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
            {'@type': 'ListItem', 'position': 1, 'name': brand(), 'item': base},
            {'@type': 'ListItem', 'position': 2, 'name': T('러닝 부상'), 'item': base + 'running-injuries/'},
            {'@type': 'ListItem', 'position': 3, 'name': name, 'item': base + path + '/'}]})
    lds += guide_lds('injury:' + x['slug'])
    return {'path': path, 'body': body, 'lds': lds, 'title': f'{name}: {T(x["tail"])}',
            'desc': T(x['lead']) + ' ' + T('증상과 원인, 스스로 할 수 있는 대처, 진료가 필요한 신호를 정리했습니다.')}

RACE_GOALS = {42195: [180, 210, 240, 270, 300], 21097.5: [90, 105, 120, 135, 150]}
RACE_MARKS = {42195: [5, 10, 15, 20, 21.0975, 25, 30, 35, 40, 42.195], 21097.5: [5, 10, 15, 20, 21.0975]}

def race_name(r):
    return r['name'] if L() == 'ko' else r.get(L(), r['name'])

# 글마다 공유 이미지(1200×630): 카톡·SNS 미리보기에 제목이 보이게
OG_JOBS = []

def _tw(t):
    """글자 폭 어림(em): 한글 1, 영문·숫자 0.58, 띄어쓰기 0.3"""
    return sum(0.3 if c == ' ' else 0.58 if ord(c) < 0x1100 else 1.0 for c in t)

def _wrap(t, em, lines):
    out, cur = [], ''
    for w in t.split(' '):
        nxt = (cur + ' ' + w).strip()
        if _tw(nxt) <= em or not cur: cur = nxt
        else: out.append(cur); cur = w
    out.append(cur)
    if len(out) > lines:
        out = out[:lines]; out[-1] = out[-1].rstrip(' ,.') + '…'
    return out

def card_svg(kicker, title, sub):
    e = html.escape
    fs = 92 if _tw(title) <= 11 else 76 if _tw(title) <= 13.5 else 62
    tl = _wrap(title, 1040 / fs, 2)
    y = 150 + 34
    rows = [f'<text x="80" y="150" font-family="Noto Sans CJK KR" font-weight="700" font-size="34" fill="#9fb4ff">{e(kicker)}</text>']
    for ln in tl:
        y += fs + 6
        rows.append(f'<text x="76" y="{y}" font-family="Noto Sans CJK KR" font-weight="900" font-size="{fs}" fill="#ffffff">{e(ln)}</text>')
    y += 24
    for ln in _wrap(sub, 1040 / 40, 2):
        y += 56
        rows.append(f'<text x="80" y="{y}" font-family="Noto Sans CJK KR" font-weight="500" font-size="40" fill="#d6defa">{e(ln)}</text>')
    body = '\n  '.join(rows)
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0f1b3d"/><stop offset="1" stop-color="#1f47e6"/></linearGradient></defs>
  <rect width="1200" height="630" fill="url(#g)"/>
  {body}
  <rect x="0" y="520" width="1200" height="110" fill="#0b1430" fill-opacity="0.55"/>
  <text x="80" y="585" font-family="Noto Sans CJK KR" font-weight="700" font-size="32" fill="#ffffff">정형외과 전문의가 쓴 러닝 글</text>
  <text x="1120" y="585" text-anchor="end" font-family="DejaVu Sans Condensed" font-weight="700" font-size="30" fill="#9fb4ff">runjisu.com</text>
</svg>"""

def article_og(path, kicker, title, sub):
    """공유 이미지를 만들 목록에 올리고 그 주소를 돌려준다"""
    OG_JOBS.append((path, kicker, title, sub))
    return cfg['siteUrl'] + '/' + path + '/og.png' if cfg['siteUrl'] else None

def article_images(site_dir):
    for path, kicker, title, sub in OG_JOBS:
        d = os.path.join(site_dir, path); os.makedirs(d, exist_ok=True)
        svg = os.path.join(OUT, 'og-' + path.replace('/', '_') + '.svg')
        write(svg, card_svg(kicker, title, sub))
        try:
            subprocess.run(['rsvg-convert', '-w', '1200', '-h', '630', svg, '-o', os.path.join(d, 'og.png')], check=True)
        except (OSError, subprocess.CalledProcessError) as err:
            print('  글 공유 이미지를 만들지 못했습니다:', err, file=sys.stderr); os.remove(svg); return
        os.remove(svg)

EVENT_SIZES = (('16x9', 1200, 675), ('4x3', 1200, 900), ('1x1', 1200, 1200))

def event_svg(r, w, h):
    e = html.escape
    name = r['name']; fs = max(60, min(120, int(1000 / max(len(name), 1))))
    when = (kdate(r['date']) if r.get('date') else f"2027년 일정 미발표 · {r['season']}")
    top = max(110, int((h - 110 - (fs + 250)) / 2) + 34)     # 세로로 가운데쯤
    y = lambda v: top + v - 120
    place = r['place'] if len(r['place']) <= 34 else r['place'][:33] + '…'
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0f1b3d"/><stop offset="1" stop-color="#1f47e6"/></linearGradient></defs>
  <rect width="{w}" height="{h}" fill="url(#g)"/>
  <text x="80" y="{y(120)}" font-family="Noto Sans CJK KR" font-weight="700" font-size="34" fill="#9fb4ff">{e(r['date'][:4] if r.get('date') else '2027')} 대회 안내</text>
  <text x="76" y="{y(120) + fs + 30}" font-family="Noto Sans CJK KR" font-weight="900" font-size="{fs}" fill="#ffffff">{e(name)}</text>
  <text x="80" y="{y(120) + fs + 110}" font-family="Noto Sans CJK KR" font-weight="700" font-size="48" fill="#ffffff">{e(when)}</text>
  <text x="80" y="{y(120) + fs + 175}" font-family="Noto Sans CJK KR" font-weight="500" font-size="34" fill="#d6defa">{e(r['events'])}</text>
  <text x="80" y="{y(120) + fs + 228}" font-family="Noto Sans CJK KR" font-weight="500" font-size="30" fill="#b8c6f5">{e(place)}</text>
  <rect x="0" y="{h - 110}" width="{w}" height="110" fill="#0b1430" fill-opacity="0.55"/>
  <text x="80" y="{h - 45}" font-family="Noto Sans CJK KR" font-weight="700" font-size="32" fill="#ffffff">코스 · 부상 주의점 · 목표 기록별 5km 페이스표</text>
  <text x="{w - 80}" y="{h - 45}" text-anchor="end" font-family="DejaVu Sans Condensed" font-weight="700" font-size="30" fill="#9fb4ff">runjisu.com</text>
</svg>"""

def event_images(site_dir):
    """주요 대회마다 이미지 세 장. rsvg-convert 가 없으면 건너뛴다"""
    for r in RACE_DATA['races']:
        d = os.path.join(site_dir, 'marathon-schedule', r['id']); os.makedirs(d, exist_ok=True)
        for tag, w, h in EVENT_SIZES:
            svg = os.path.join(OUT, f'ev-{r["id"]}-{tag}.svg')
            write(svg, event_svg(r, w, h))
            try:
                subprocess.run(['rsvg-convert', '-w', str(w), '-h', str(h), svg, '-o', os.path.join(d, f'event-{tag}.png')], check=True)
            except (OSError, subprocess.CalledProcessError) as err:
                print('  대회 이미지를 만들지 못했습니다:', err, file=sys.stderr); os.remove(svg); return
            os.remove(svg)

def band_html(r, name, year, goals):
    """대회 쪽: 목표별 페이스 밴드 이미지 저장과 같이 준비하는 사람에게 공유(한국어 사이트만)"""
    e = html.escape; dist = r['dist']; title = f'{name} {year}'
    btns = ''.join(f'<button type="button" class="btn small ghost" data-band-goal="{g * 60}" data-band-dist="{dist:g}" data-band-name="{e(title)}">{f_time(g * 60)}</button>' for g in goals)
    share = f'{title} 목표 기록별 5km 통과 시각과 페이스 밴드'
    return (f'    <div class="band-box">\n      <p><b>페이스 밴드 이미지</b> 목표 기록을 누르면 통과 시각을 담은 이미지가 휴대폰에 저장됩니다. 손목밴드로 인쇄하거나 잠금 화면에 두고 달리세요.</p>\n'
            f'      <div class="band-btns">{btns}<a class="btn small" href="#race?rd={dist:g}&goal={goals[2] * 60}">다른 목표로 만들기 →</a></div>\n'
            f'      <p class="band-share"><button type="button" class="linkish" data-share-page data-share-text="{e(share)}">같이 준비하는 사람에게 이 쪽 보내기</button></p>\n    </div>\n')

def coach_cta(r):
    return f'    <div class="cta"><span><b>D-day까지 훈련 계획</b> 요일별로 짜 드립니다</span><a href="#coach?race={r["id"]}">이 대회 훈련 짜기 →</a></div>'

def season_banner():
    """첫 화면: 가장 가까운 주요 대회(코스 정리된 곳) 두 곳의 D-day와 구간표 바로가기"""
    if L() != 'ko' or not CUR.get('site'):
        return ''
    e = html.escape
    rs = sorted((r for r in RACE_DATA['races'] if r.get('date') and r.get('course') and r['date'] >= TODAY), key=lambda r: r['date'])[:2]
    if not rs:
        return ''
    items = ''.join(f'<a class="season-item" href="#rp:{r["id"]}"><span class="pill" data-dday-date="{r["date"]}">{kdate(r["date"], False)}</span>'
                    f'<b>{e(r["name"])} {r["date"][:4]}</b><span>목표별 구간표 · 페이스 밴드 →</span></a>' for r in rs)
    return f'  <nav class="season" aria-label="다가오는 주요 대회">{items}</nav>\n'

def race_page(r, others):
    e = html.escape
    dist = r['dist']; full = dist > 30000; total = dist / 1000
    name = race_name(r)
    year = r['date'][:4] if r.get('date') else '2027'
    when = kdate(r['date']) if r.get('date') else T(r['season']) + ' · ' + T('2027년 날짜 미발표') + (' · ' + T('2026년은 {date}', date=kdate(r['last'], False)) if r.get('last') else '')
    sub = f'<p class="race-ko" lang="ko">{e(r["name"])}</p>' if L() != 'ko' else ''
    goals = RACE_GOALS[dist]
    head = ''.join(f'<th scope="col"><a href="#race?rd={dist:g}&goal={g * 60}">{f_time(g * 60)}</a></th>' for g in goals)
    rows = []
    for k in RACE_MARKS[dist]:
        last = abs(k - total) < 0.01
        label = T('완주') if last else (T('하프') if abs(k - 21.0975) < 0.01 else f'{k:g}km')
        rows.append(f'          <tr><th scope="row">{e(label)}</th>' + ''.join(f'<td>{f_time(g * 60 * k / total)}</td>' for g in goals) + '</tr>')
    course = r.get('course')
    if course:
        course_html = '\n'.join(f'        <li>{e(T(t))}</li>' for t in course)
        course_html = f'      <ul class="prose">\n{course_html}\n      </ul>\n      <p class="note">{e(T("코스 설명은 대회 공지와 언론 보도, 공개된 코스 분석을 바탕으로 정리했습니다. 코스는 해마다 바뀔 수 있으니 공식 사이트의 코스도와 고도표를 확인하세요."))}</p>'
    else:
        course_html = f'      <p>{e(T(r["place"]))}</p>\n      <p class="note">{e(T("이 대회의 코스 고도 자료는 아직 정리하지 못했습니다. 공식 사이트의 코스 안내를 확인하세요."))}</p>'
    care = [T(t) for t in r.get('care', [])] + [T(t) for t in CARE['full' if full else 'half']]
    care_html = '\n'.join(f'        <li>{e(t)}</li>' for t in care)
    pg = 'full' if full else 'half'
    near = ''.join(f'<a href="../{o["id"]}/"><b{" lang=ko" if L() == "ko" else ""}>{e(race_name(o))}</b><span>{e(kdate(o["date"]) if o.get("date") else T(o["season"]))}</span><i>{e(T("대회 안내"))} →</i></a>' for o in others)
    goal_btn = f'<button type="button" class="btn ghost" data-goal>{e(T("목표 대회로 정하기"))}</button>' if r.get('date') else ''
    attrs = f' data-id="{e(r["id"])}" data-name="{e(r["name"])}" data-dist="{dist}"' + (f' data-date="{r["date"]}"' if r.get('date') else '')
    body = f"""<section class="view" data-view="race-page">
  <nav class="crumb" aria-label="{e(T('현재 위치'))}"><a href="#home">{e(brand())}</a> › <a href="#calendar">{e(T('대회 일정'))}</a> › <span>{e(name)}</span></nav>
  <div class="view-head">
    <h1>{e(name)} {year}</h1>
    {sub}
    <p class="race-when"><b>{e(when)}</b> · {e(T(r["events"]))}</p>
    <p>{e(T(r["place"]))}</p>
  </div>
  <section class="panel race-facts" aria-labelledby="rp-reg">
    <div class="races"><div class="race"{attrs}>
      <div class="race-date"><h2 id="rp-reg">{e(T('접수'))}</h2><span class="pill" data-dday hidden></span></div>
      <p>{e(T(r["reg"]))}</p>
      <div class="acts"><a class="btn" href="{e(r["url"])}" target="_blank" rel="noopener">{e(T(r["link"]))} ↗</a>{ics_button(r, False)}{goal_btn}</div>
    </div></div>
    {'<p class="basis" id="goal-box"></p>' if r.get('date') else ''}
  </section>
  <div class="two">
    <section class="panel" aria-labelledby="rp-course">
      <h2 id="rp-course">{e(T('코스'))}</h2>
{course_html}
    </section>
    <section class="panel warn" aria-labelledby="rp-care">
      <h2 id="rp-care">{e(T('정형외과 전문의의 부상 주의점'))}</h2>
      <ul class="prose">
{care_html}
      </ul>
      <div class="cta"><span>{e(T('이번 장거리, 얼마까지 늘려도 될까'))}</span><a href="#spike">{e(T('거리 급증 체크'))} →</a></div>
    </section>
  </div>
  <section class="panel" aria-labelledby="rp-split">
    <h2 id="rp-split">{e(T('목표 기록별 5km 통과 시각'))}</h2>
    <p class="note">{e(T('고르게 달렸을 때의 통과 시각입니다. 목표 기록을 누르면 그 목표로 구간표를 만들어 드립니다.'))}</p>
    <div class="tbl-wrap">
      <table class="goal-table race-split">
        <thead><tr><th scope="col">{e(T('지점'))}</th>{head}</tr></thead>
        <tbody>
{chr(10).join(rows)}
        </tbody>
      </table>
    </div>
{band_html(r, name, year, goals) if L() == 'ko' and CUR.get('site') else ''}{coach_cta(r) if L() == 'ko' and CUR.get('site') and r.get('date') and r['date'] > TODAY else f'''    <div class="cta"><span>{e(T('이 대회를 준비하는 한 주 훈련표'))}</span><a href="#plan?pg={pg}">{e(T('주간 훈련표 만들기'))} →</a></div>'''}
  </section>
  {picks_html('racepage', 'rp-kit') or f'''<section class="panel" aria-labelledby="rp-kit">
    <h2 id="rp-kit">{e(T('대회 날 챙길 것'))}</h2>
    <p class="note">{e(T('대회 날 처음 쓰는 물건은 없어야 합니다. 신발과 벨트는 장거리 훈련에서 한 번 이상 써 보세요.'))}</p>
    <p class="shop-row">{shop_link('race')}{shop_link('racing')}<a class="btn ghost small" href="#gear">{e(T('유형별로 고르는 법'))} →</a></p>
    {('<p class="note">' + e(T('이 사이트는 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.')) + '</p>') if cfg['partnerLinks'] else ''}
  </section>'''}
{read_panel(['sci:taper', 'col:incheon-marathon-2026'] if full else ['sci:taper', 'sci:lactate-threshold'], '대회 준비에 읽을 글', 'rp-read-h') if L() == 'ko' else ''}{video_html('race-page:full' if full else 'race-page:half')}  <aside class="ad" data-ad="racepage-1">광고 자리 · 애드센스 승인 뒤 표시</aside>
  <nav class="next three" aria-label="{e(T('다른 주요 대회'))}">
    {near}
  </nav>
</section>
"""
    path = 'marathon-schedule/' + r['id']
    lds = []
    if r.get('date'):
        imgs = [f"{cfg['siteUrl']}/marathon-schedule/{r['id']}/event-{tag}.png" for tag, _w, _h in EVENT_SIZES] if cfg['siteUrl'] else []
        official = 'search.naver.com' not in r['url']
        hosts = [x.strip() for x in r['host'].replace('·', ',').split(',') if x.strip()]
        ev = {'@context': 'https://schema.org', '@type': 'SportsEvent', 'name': name,
              'description': T('{name} {year}: {events}. {place}. 접수: {reg}', name=name, year=year, events=T(r['events']), place=T(r['place']), reg=T(r['reg'])),
              'startDate': r['date'], 'endDate': r['date'], 'eventStatus': 'https://schema.org/EventScheduled',
              'eventAttendanceMode': 'https://schema.org/OfflineEventAttendanceMode', 'sport': 'Marathon',
              'location': {'@type': 'Place', 'name': T(r['place']), 'address': {'@type': 'PostalAddress', 'addressRegion': r['place'].split()[0], 'addressCountry': 'KR'}},
              'organizer': [dict({'@type': 'Organization', 'name': hname}, **({'url': r['url']} if official and i == 0 else {})) for i, hname in enumerate(hosts)],
              'performer': {'@type': 'PerformingGroup', 'name': T('{name} 참가 러너', name=name)},
              'offers': {'@type': 'Offer', 'url': r['url'], 'priceCurrency': 'KRW'},
              'url': r['url']}
        if imgs: ev['image'] = imgs
        lds.append(ev)
    if cfg['siteUrl']:
        base = cfg['siteUrl'] + '/' + META[L()]['prefix'].lstrip('/')
        lds.append({'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
            {'@type': 'ListItem', 'position': 1, 'name': brand(), 'item': base},
            {'@type': 'ListItem', 'position': 2, 'name': T('대회 일정'), 'item': base + 'marathon-schedule/'},
            {'@type': 'ListItem', 'position': 3, 'name': name, 'item': base + path + '/'}]})
    title = T('{name} {year}: 코스, 부상 주의점, 목표 기록별 5km 페이스표', name=name, year=year)
    desc = T('{name} {year} 일정과 접수, 코스 특징, 정형외과 전문의가 짚은 부상 주의점, 목표 기록별 5km 통과 시각을 정리했습니다.', name=name, year=year)
    og = f"{cfg['siteUrl']}/marathon-schedule/{r['id']}/event-16x9.png" if cfg['siteUrl'] else None
    return {'path': path, 'body': body, 'lds': lds, 'title': title, 'desc': desc, 'og': og}

def race_next():
    e = html.escape
    fixed = [{'date': r['date'], 'name': r['name'], 'events': T(r['events']), 'place': T(r['place'])} for r in RACE_DATA['races'] if r.get('date')]
    fixed += [{'date': r['d'], 'name': r['n'], 'events': ' · '.join(T(EV_LABEL[f]) for f in r['f']) or ev_txt(r['ev']), 'place': T(r['rg'])}
              for r in RACE_LIST['races'] if r['k'] == 'up' and set(r['f']) & {'full', 'half', '10k'}]
    fixed = sorted((r for r in fixed if r['date'] >= TODAY), key=lambda r: r['date'])[:40]
    return '\n'.join(f'      <li data-date="{r["date"]}"><span class="dday" data-dday></span><div><b lang="ko">{e(r["name"])}</b><span>{kdate(r["date"])} · {e(r["events"])} · {e(r["place"])}</span></div></li>' for r in fixed)

def race_major():
    """첫 화면: 코스·페이스표 쪽이 있는 주요 대회 바로가기(가까운 순, 사이트에서만)"""
    e = html.escape
    md = TODAY[5:]
    def key(r):
        if r.get('date'):
            return (0, r['date'])
        if not r.get('last'):
            return (2, r['id'])
        d = r['last'][5:]
        return (1, ('0' if d >= md else '1') + d)
    rs = sorted((r for r in RACE_DATA['races'] if r.get('course') and (not r.get('date') or r['date'] >= TODAY)), key=key)[:6]
    if not rs:
        return ''
    def when(r):
        return kdate(r['date'], False) if r.get('date') else T(r['season'])
    items = ''.join(f'<li{" data-date=" + chr(34) + r["date"] + chr(34) if r.get("date") else ""}><a href="#rp:{r["id"]}"><b>{e(race_name(r))}</b>'
                    f'<span>{e(when(r))}{"" if not r.get("date") else " · <i data-dday></i>"}</span></a></li>' for r in rs)
    return (f'    <h3 class="hmaj-h">{e(T("주요 대회 코스와 목표 페이스표"))}</h3>\n'
            f'    <ul class="hmaj" id="home-majors">{items}</ul>\n')

# ───────── 훈련 코치와 레이스 해부(한국어만): src/ko/*.html, src/coach*.js ─────────
KO_APPS = {
    'coach': ('training-plan', '마라톤 훈련 계획표: 대회 날까지 매일 뭘 뛸지 짜 주는 런지수 코치',
              '대회와 최근 기록, 달릴 수 있는 요일을 고르면 대회 날까지의 마라톤·하프·10K 훈련 계획을 페이스까지 짜 드립니다. 못 뛰거나 아픈 날을 누르면 계획이 바뀝니다. 가입 없이 무료.',
              '런지수 코치', '대회 날까지, 오늘 뭘 뛸지'),
    'autopsy': ('race-analysis', '마라톤 기록 분석: 5km 구간 기록으로 보는 레이스 해부',
                '마라톤·하프·10K 통과 시각을 붙여 넣으면 페이스가 꺾인 지점, 레이스 유형, 가장 힘들었던 구간과 다음 대회 출발 페이스를 알려 드립니다. 가입 없이 무료.',
                '레이스 해부', '어디서 무너졌고, 다음엔 어떻게 뛸까'),
    'routine': ('autophagy-alarm', 'Autophagy 알람기: 간헐적 단식·운동·수면 시간표와 알람',
                '기상과 저녁 시각을 넣으면 공복, 운동, 커피 마감, 소등 시각을 요일별로 짜고 알려 드립니다. 캘린더 알림으로 저장하고 앱처럼 설치해 쓰세요. 정형외과 전문의가 만든 무료 도구.',
                'Autophagy 알람기', '잠, 운동, 공복 시간을 하루 시간표로'),
}
KO_FAQ = {
    'coach': [('계획대로 못 뛴 날은 어떻게 하나요?', '그냥 넘기면 됩니다. 다음 날에 몰아서 넣지 않습니다. 열흘 넘게 비었다면 코치가 지금 몸에 맞춰 다시 짜자고 묻습니다.'),
              ('비가 오거나 너무 추운 날은요?', '러닝머신에서 같은 페이스로 달려도 됩니다. 요일을 하루 옮길 때는 강도 훈련과 장거리가 붙지 않게만 해 주세요.'),
              ('기록은 어디에 저장되나요?', '이 기기의 브라우저에만 저장되고 서버로 보내지 않습니다. 브라우저 기록을 지우면 계획도 지워지니, 계획 화면의 옮길 링크를 메모장에 남겨 두면 안전합니다.'),
              ('풀코스인데 30km 훈련이 없습니다.', '장거리를 150분에서 멈추기 때문입니다. 그보다 길면 회복에 드는 시간이 커져 다음 주 훈련을 망치기 쉽습니다. 대신 일부 장거리의 마지막을 대회 페이스로 달려 후반을 연습합니다.')],
    'autopsy': [('어떤 기록을 붙여 넣나요?', '출발부터 잰 누적 통과 시각입니다. "10km 00:46:59"처럼 거리와 시간이 함께 있으면 읽습니다. 한 줄에 시각이 여럿이면 맨 앞 것을 씁니다.'),
                ('시계 기록으로도 되나요?', '됩니다. 5km마다의 누적 시간을 칸에 적으세요. GPS 거리는 실제 코스보다 길게 나오기 쉬워 대회 표지판 기준이 더 정확합니다.'),
                ('넣은 기록이 공개되나요?', '아니요. 이 기기 안에서만 계산하고 저장합니다. 이미지로 저장해 직접 공유할 때만 밖으로 나갑니다.')],
    'routine': [('16시간 공복이 더 좋은가요?', '길수록 좋다는 근거는 아직 부족합니다. 기본 시간표로 잠과 식사 시각부터 고르게 맞추고, 긴 공복은 안전 항목을 확인한 뒤 일주일에 며칠만 해 보세요.'),
                ('공복에 달려도 되나요?', '건강한 성인이 짧고 편하게 달리는 정도라면 대개 괜찮습니다. 강도 높은 훈련이나 1시간이 넘는 달리기는 먹고 나가세요.'),
                ('찬물 샤워는 왜 없나요?', '갑작스러운 찬물은 혈압과 심박을 급히 올릴 수 있어 누구에게나 권하지 않습니다. 짧은 찬물 샤워가 사람의 오토파지를 늘린다는 근거도 충분하지 않아 뺐습니다.'),
                ('잠을 못 잤거나 계획이 틀어졌어요.', '그날은 공복과 강한 운동을 쉬고 제때 자는 것부터 챙기세요. 놓친 것을 다음 날 몰아서 하지 않아도 됩니다.'),
                ('시간표는 어디에 저장되나요?', '이 기기의 브라우저에만 저장되고 서버로 보내지 않습니다. 브라우저 기록을 지우면 시간표도 지워집니다.')],
}
def ko_app_html(k):
    faq = ''.join(f'    <details><summary>{html.escape(q)}</summary><p>{html.escape(a)}</p></details>\n' for q, a in KO_FAQ[k])
    return read(SRC, 'ko', k + '.html').replace('{{faq}}', faq.rstrip('\n'))
def ko_app_races():
    """코치가 고를 수 있는 대회: 날짜가 정해진 앞으로의 주요 대회"""
    out = []
    for r in sorted((r for r in RACE_DATA['races'] if r.get('date') and r['date'] > TODAY), key=lambda r: r['date']):
        ev = r['events']; m = [v for t, v in (('풀', 42195), ('하프', 21097.5), ('10km', 10000), ('5km', 5000)) if t in ev.split(' · ')]
        if m: out.append({'id': r['id'], 'name': r['name'] + ' ' + r['date'][:4], 'date': r['date'], 'm': m})
    return out
def ko_app_links(root, site=True):
    g = lambda p: root + p + '/'
    d = {'start': g('guide/start-running-8-weeks'), 'after': g('guide/after-the-marathon'), 'raceday': g('guide/race-day'), 'injury': g('running-injuries')}
    if site: d.update({'coach': g('training-plan'), 'autopsy': g('race-analysis'), 'race': g('race-pace')})
    return d
def coach_slot():
    """첫 화면 맨 위: 계획이 있으면 '오늘의 훈련'이 들어올 자리(없으면 비어 있다)"""
    return ("  <div id=\"coach-home\" hidden></div>\n  <script>try{var c=localStorage.getItem('rj:coach');if(c&&c!=='null')document.documentElement.classList.add('has-coach')}catch(e){}</script>\n")

def hub_html(flags):
    out = render(i18n.tr_html(read(SRC, 'views', '_hub.html'), L()), flags).rstrip()
    if L() == 'ko' and flags.get('site'):          # 러닝 날씨 쪽은 한국어 사이트에만 있다
        card = ('<a href="/running-weather/"><b>오늘 몇 시에 달리면 좋을까</b><span>체감 온도, 습기, 바람, 비, 미세먼지를 묶은 러닝 점수와 옷차림, '
                '앞으로 24시간 좋은 시간을 봅니다.</span><i>러닝 날씨 →</i></a>'
                '<a href="#coach"><b>대회 날까지 오늘 뭘 뛸까</b><span>대회와 기록을 고르면 훈련을 요일별로 짜고, 못 뛰거나 아픈 날에 맞춰 바꿉니다.</span><i>런지수 코치 →</i></a>'
                '<a href="#autopsy"><b>어디서 페이스가 꺾였을까</b><span>통과 시각을 붙여 넣으면 레이스 유형과 다음 출발 페이스를 짚어 드립니다.</span><i>레이스 해부 →</i></a>'
                '<a href="#routine"><b>몇 시에 먹고 달리고 잘까</b><span>공복, 운동, 커피 마감, 소등 시각을 요일별로 짜고 알려 드립니다.</span><i>Autophagy 알람기 →</i></a>')
        out = out.replace('<nav class="next three" aria-label="그 밖의 도구">', '<nav class="next three" aria-label="그 밖의 도구">' + card, 1)
    return out

RAW_KEYS = ('home_show', 'shorts_home', 'news_home', 'sci_home', 'sci_hub', 'home_hubs', 'rl_hubs', 'rl_up', 'rl_last', 'rl_regions', 'tabbar', 'langs', 'foot_news', 'head_extra', 'styles', 'nav', 'views', 'scripts', 'race_fixed', 'race_tba', 'race_reg_rows', 'goal_tables', 'hub', 'race_next', 'race_major', 'terms_html', 'injury_cards')

def page_vars():
    b = brand()
    return {'brand': b, 'brandLatin': cfg['brandLatin'], 'contactEmail': cfg['contactEmail'], 'privacyDate': cfg['privacyDate'], 'termsDate': kdate(cfg['termsDate']),
            'sourceName': f'{b}, {host}' if host else b, 'lang': L()}

def render(text, flags, extra=None):
    """<!--if:KEY-->…<!--endif:KEY--> 블록과 {{변수}}, {{brand:는}} 을 채운다."""
    def cond(m):
        return m.group(2) if flags.get(m.group(1)) else ''
    text = re.sub(r'<!--if:(\w+)-->\n?(.*?)<!--endif:\1-->\n?', cond, text, flags=re.S)
    text = re.sub(r'\{\{brand:(.)\}\}', lambda m: html.escape(josa(brand(), m.group(1)) if L() == 'ko' else brand()), text)
    v = page_vars(); v.update(extra or {})
    return re.sub(r'\{\{(\w+)\}\}', lambda m: v[m.group(1)] if m.group(1) in RAW_KEYS else html.escape(str(v[m.group(1)])), text)

def view_html(vid, flags):
    extra = None
    if vid == 'calendar': extra = race_blocks(flags.get('site'))
    elif vid == 'goals': extra = {'goal_tables': goal_tables(flags.get('site'))}
    elif vid == 'home': extra = {'hub': hub_html(flags), 'race_next': race_next(), 'race_major': race_major() if flags.get('site') else '', 'home_hubs': home_hubs() if flags.get('site') else '', 'sci_home': (sci_home() + guide_home()) if flags.get('site') else '', 'news_home': news_home() if flags.get('site') else '', 'home_show': home_show() if flags.get('site') else coach_slot(), 'shorts_home': shorts_home() if flags.get('site') else ''}
    elif vid == 'tools': extra = {'hub': hub_html(flags), 'sci_hub': (sci_home() + guide_home()) if flags.get('site') else ''}
    elif vid == 'terms': extra = {'terms_html': terms_html()}
    elif vid == 'injury': extra = {'injury_cards': injury_cards(flags.get('site'))}
    out = render(i18n.tr_html(read(SRC, 'views', vid + '.html'), L()), flags, extra).rstrip() + '\n'
    if vid in PICK_SETS and flags.get('site') and L() == 'ko':
        pk = picks_html(vid)
        if vid in PICK_AT and PICK_AT[vid] in out:
            out = out.replace(PICK_AT[vid], pk + PICK_AT[vid], 1)
        elif out.endswith('</section>\n'):
            out = out[:-len('</section>\n')] + pk + '</section>\n'
    if vid in VIDEOS['at'] and flags.get('site') and L() == 'ko' and out.endswith('</section>\n'):
        out = out[:-len('</section>\n')] + video_html(vid) + '</section>\n'
    if vid in GUIDES and flags.get('site') and L() == 'ko' and out.endswith('</section>\n'):
        out = out[:-len('</section>\n')] + guide_html(vid) + '</section>\n'
    return out

# 메뉴에는 자주 쓰는 화면만 두고, 나머지는 '전체 도구'에 모은다
PRIMARY = ['home', 'goals', 'calendar', 'plan', 'injury', 'terms', 'tools']
TABS = [('home', '홈', '<path d="M4 10.5 12 4l8 6.5V20h-5.5v-5.5h-5V20H4z"/>'),
        ('calendar', '대회', '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
        ('goals', '페이스', '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5V9.5M9.5 2.8h5M18.5 6.5l1.5-1.5"/>'),
        ('injury', '부상', '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M12 8v8M8 12h8"/>'),
        ('tools', '전체', '<rect x="4" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6"/>')]
NEWS_ICON = '<rect x="3.5" y="4.5" width="13" height="15.5" rx="2"/><path d="M16.5 8.5h2.5a1.5 1.5 0 0 1 1.5 1.5v8a2 2 0 0 1-2 2H6M7 8.5h6M7 12h6M7 15.5h4"/>'
def tabbar_html(current=None):
    ids = [t[0] for t in TABS]
    others = [v[0] for v in VIEWS if v[2] and v[0] not in ids]
    cur = current if current in ids else 'tools' if current in others else None
    rows = []
    tabs = list(TABS)
    if L() == 'ko':                                   # 한국어: 페이스 자리에 매일 여는 훈련 코치
        tabs[2] = ('coach', '코치', COACH_ICON); tabs.insert(3, ('routine', '알람', ALARM_ICON)); ids = [t[0] for t in tabs]; others.append('goals'); others.append('autopsy')
        cur = current if current in ids else 'tools' if current in others else None
    if L() == 'ko' and CUR.get('site') and cfg['indexNewsHub']:
        tabs.insert(2, ('news', '뉴스', NEWS_ICON)); ids.append('news')
        if current == 'news': cur = 'news'
    for vid, label, icon in tabs:
        also = f' data-also="{" ".join(others)}"' if vid == 'tools' else ''
        on = ' aria-current="page"' if vid == cur else ''
        rows.append(f'    <a href="#{vid}" data-nav="{vid}"{also}{on}><svg viewBox="0 0 24 24" aria-hidden="true">{icon}</svg><span>{html.escape(label if vid in ("news", "coach", "routine") else T(label))}</span></a>')
    return '\n'.join(rows)
def nav_html(current=None):
    label = {v[0]: v[2] for v in VIEWS}
    others = [v[0] for v in VIEWS if v[2] and v[0] not in PRIMARY]
    cur = current if current in PRIMARY else 'tools' if current in others else None
    rows = []
    for vid in PRIMARY:
        also = f' data-also="{" ".join(others)}"' if vid == 'tools' else ''
        on = ' aria-current="page"' if vid == cur else ''
        rows.append(f'      <a href="#{vid}" data-nav="{vid}"{also}{on}>{html.escape(T(label[vid]))}</a>')
        if vid == 'home' and L() == 'ko':
            on = ' aria-current="page"' if current == 'coach' else ''
            rows.append(f'      <a href="#coach" data-nav="coach"{on}>훈련 코치</a>')
            on = ' aria-current="page"' if current == 'routine' else ''
            rows.append(f'      <a href="#routine" data-nav="routine"{on}>알람기</a>')
        if vid == 'calendar' and L() == 'ko' and CUR.get('site') and cfg['indexNewsHub']:   # 검색 제외 중에는 아래쪽 링크로만
            on = ' aria-current="page"' if current == 'news' else ''
            rows.append(f'      <a href="#news" data-nav="news"{on}>마라톤 뉴스</a>')
    return '\n'.join(rows)

def i18n_catalog():
    """번역이 필요한 한국어 문장 전부: 화면 틀, 스크립트, 빌드 코드의 T('…'), 데이터."""
    CUR['lang'] = 'ko'
    keys = []
    for f in sorted(os.listdir(os.path.join(SRC, 'views'))):
        keys += [('view:' + f[:-5], k) for k in i18n.html_keys(read(SRC, 'views', f))]
    keys += [('shell', k) for k in i18n.html_keys(shell)]
    keys += [('core.js', k) for k in i18n.js_keys(core_js)] + [('app.js', k) for k in i18n.js_keys(app_js)]
    me = read(ROOT, 'build.py')
    for m in re.finditer(r"""\bT\(\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")""", me):
        keys.append(('build', m.group(1) or m.group(2)))
    for v in VIEWS:
        keys += [('views', v[2] or ''), ('views', v[3]), ('views', v[4])]
    keys += [('tabs', t[1]) for t in TABS] + [('care', t) for ts in CARE.values() for t in ts]
    keys += [('goal', d[0]) for d in GOAL_DISTS.values()] + [('goal', l) for g in goals() for _i, l, _m in g['pr']] + [('goal', k) for g in goals() for k, _t in g['splits']]
    keys += [('goal', k) for k in ('E 이지', 'M 마라톤', 'T 역치', 'I 인터벌', 'R 반복')]
    for g in TERMS:
        keys.append(('terms', g['group']))
        for t in g['items']:
            keys += [('terms', t['t']), ('terms', t['d'])] + ([('terms', t['toLabel'])] if t.get('toLabel') else [])
    for x in (y for y in INJURIES if not y.get('ko_only')):
        keys += [('injury', x[k]) for k in ('name', 'alias', 'area', 'where', 'tail', 'lead') if x.get(k)]
        keys += [('injury', t) for k in ('feel', 'why', 'do', 'see') for t in x[k]]
    for r in RACE_DATA['races']:
        keys += [('races', r[k]) for k in ('season', 'events', 'place', 'reg', 'link') if r.get(k)]
        keys += [('races', t) for k in ('course', 'care') for t in r.get(k, [])]
    keys += [('races', m) for m in REG_ORDER] + [('races', g) for g in REGIONS] + [('races', l) for l in EV_LABEL.values()]
    for r in RACE_LIST['races']:
        keys += [('races', r['rg'])] + [('races', tok) for tok in r['ev'].split(' · ')]
    return keys

FAVICON = "data:image/svg+xml," + (
    "%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%231f47e6'/%3E"
    "%3Crect x='12' y='15' width='40' height='34' rx='4' fill='%23fbfaf5'/%3E"
    "%3Crect x='18' y='22' width='12' height='4' rx='2' fill='%230f8f68'/%3E%3Crect x='18' y='30' width='20' height='4' rx='2' fill='%23b57f00'/%3E"
    "%3Crect x='18' y='38' width='28' height='4' rx='2' fill='%23c81d57'/%3E%3C/svg%3E")

css = read(SRC, 'styles.css')
core_js = read(SRC, 'core.js')
app_js = read(SRC, 'app.js')
coach_js = read(SRC, 'coach-core.js') + read(SRC, 'coach.js')
routine_js = read(SRC, 'routine-core.js') + read(SRC, 'routine.js')
shell = read(SRC, 'shell.html')

def site_json(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')

# ───────── 1. 한 장짜리 미리보기(한국어) ─────────
def build_artifact():
    CUR['lang'] = 'ko'; CUR['site'] = False
    flags = dict(FLAGS, site=False, artifact=True)
    site = {'mode': 'artifact', 'lang': 'ko', 'brand': brand(), 'siteUrl': cfg['siteUrl'], 'partnerLinks': cfg['partnerLinks'], 'paths': None, 'pwa': False, 'races': ko_app_races(), 'links': ko_app_links(cfg['siteUrl'] + '/', False)}
    page = render(shell, flags, {
        'title': T('{brand} 러닝 계산기'),
        'description': T(VIEWS[0][4]),
        'head_extra': f'<link rel="icon" href="{FAVICON}">',
        'styles': '<style>\n' + css + '</style>',
        'nav': nav_html(), 'tabbar': tabbar_html(), 'langs': '', 'foot_news': '',
        'views': '\n'.join([view_html(v, flags) for v in IDS] + [re.sub(r'<aside class="ad".*?</aside>\n?', '', ko_app_html(k), flags=re.S).replace(f'data-view="{k}"', f'data-view="{k}" hidden') for k in KO_APPS]),
        'scripts': f'<script>window.SITE={site_json(site)};</script>\n<script>\n{core_js}</script>\n<script>\n{app_js}</script>\n<script>\n{coach_js}</script>\n<script>\n{routine_js}</script>',
    })
    write(os.path.join(OUT, 'artifact', 'index.html'), page)
    return page

# ───────── 2. 배포용 사이트: 한국어는 맨 위, 영어는 /en/, 일본어는 /ja/ ─────────
def digest(*texts):
    h = hashlib.sha256()
    for t in texts:
        h.update(t.encode('utf-8'))
    return h.hexdigest()[:10]

def page_url(path):
    return cfg['siteUrl'] + '/' + (path + '/' if path else '')

def faq_items(about):
    return [(re.sub(r'<[^>]+>', '', q), re.sub(r'<[^>]+>', '', a)) for q, a in re.findall(r'<div><h3>(.*?)</h3><p>(.*?)</p></div>', about, flags=re.S)]

def ad_block(m):
    # 자리 이름이 adSlots 에 있으면 그 번호(빈 문자열이면 그 자리만 끈다), 없으면 adSlotDefault 하나로 모든 자리를 켠다
    name = m.group(1)
    slot = cfg['adSlots'][name] if name in cfg['adSlots'] else cfg.get('adSlotDefault', '')
    fit = cfg.get('adfit') or {}
    if not (cfg['adsenseClient'] and slot):
        if fit.get('mobile') or fit.get('desktop'):     # 카카오 애드핏: 화면 폭에 맞는 단위는 app.js 가 고른다
            return f'<div class="ad-live ad-fit" data-m="{html.escape(fit.get("mobile", ""))}" data-d="{html.escape(fit.get("desktop", ""))}"></div>\n'
        return ''
    return (f'<div class="ad-live"><ins class="adsbygoogle" style="display:block" data-ad-client="{html.escape(cfg["adsenseClient"])}" '
            f'data-ad-slot="{html.escape(str(slot))}" data-ad-format="auto" data-full-width-responsive="true"></ins>'
            '<script>(adsbygoogle=window.adsbygoogle||[]).push({});</script></div>')

def full_path(lang, path):
    return (META[lang]['prefix'] + path).rstrip('/')

def page_404():
    """찾는 쪽이 없을 때: 주소로 짐작한 갈래, 사이트 검색, 자주 찾는 곳(검색 제외)"""
    b = html.escape(BRAND)
    css = ('*{box-sizing:border-box}body{margin:0;min-height:100vh;background:#edf0f4;color:#101a2b;font:16px/1.7 "Apple SD Gothic Neo","Malgun Gothic",sans-serif;padding:32px 18px}'
           'main{max-width:560px;margin:0 auto}h1{font-size:26px;line-height:1.3;margin:8px 0 6px}a{color:#1f47e6;font-weight:700;text-decoration:none}a:hover{text-decoration:underline}'
           '.k{font-size:13px;font-weight:700;letter-spacing:.08em;color:#5b6b82}.box{background:#fff;border:1px solid #d3dae5;border-radius:14px;padding:16px;margin:18px 0}'
           '.guess{font-weight:700}label{display:block;font-size:14px;font-weight:700;margin-bottom:6px}input{width:100%;font:inherit;padding:11px 13px;border:1px solid #b9c3d3;border-radius:10px;background:#f7f9fc;color:inherit}'
           'ul{list-style:none;margin:10px 0 0;padding:0;display:grid;gap:8px}#r a{display:block;padding:10px 12px;border-radius:10px;background:#f2f5f9}#r small{display:block;color:#5b6b82;font-weight:400}'
           '.go{display:flex;flex-wrap:wrap;gap:8px}.go a{padding:8px 12px;border-radius:999px;background:#f2f5f9;font-size:14px}.f{font-size:14px;color:#5b6b82}'
           '@media (prefers-color-scheme:dark){body{background:#0a111e;color:#e9eef6}a{color:#7d97ff}.box{background:#121b2c;border-color:#26334b}input{background:#0a111e;border-color:#33425e}#r a,.go a{background:#1a2538}.k,#r small,.f{color:#9aa8be}}')
    go = [('/', '런지수 계산기'), ('/marathon-schedule/', '대회 일정'), ('/pace-chart/', '목표 페이스표'), ('/running-injuries/', '러닝 부상'),
          ('/running-science/', '러닝 과학'), ('/news/', '마라톤 뉴스'), ('/tools/', '전체 도구')]
    golinks = ''.join(f'<a href="{u}">{html.escape(t)}</a>' for u, t in go)
    js = r"""(function(){var G={'running-injuries':['러닝 부상','/running-injuries/'],'running-science':['러닝 과학','/running-science/'],'marathon-schedule':['대회 일정','/marathon-schedule/'],'news':['마라톤 뉴스','/news/'],'column':['마라톤 뉴스','/news/'],'pace-chart':['목표 페이스표','/pace-chart/'],'guide':['러닝 가이드','/guide/']};
var seg=location.pathname.split('/').filter(Boolean),i=(seg[0]==='en'||seg[0]==='ja')?1:0,g=G[seg[i]],el=document.getElementById('g');
if(g){el.innerHTML='찾던 곳이 여기일 수 있습니다: <a href="'+(i?'/'+seg[0]:'')+g[1]+'">'+g[0]+' 전체 →</a>';el.hidden=false;}
var q=document.getElementById('q'),r=document.getElementById('r'),data=null,esc=function(t){return String(t).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});};
function show(){var w=q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);if(!w.length||!data){r.innerHTML='';return;}
var hits=data.map(function(x){var t=x.t.toLowerCase(),d=(x.d||'').toLowerCase(),s=0;for(var j=0;j<w.length;j++){if(t.indexOf(w[j])>=0)s+=3;else if(d.indexOf(w[j])>=0)s+=1;else return null;}return [s,x];}).filter(Boolean).sort(function(a,b){return b[0]-a[0];}).slice(0,8);
r.innerHTML=hits.length?hits.map(function(h){return '<li><a href="'+esc(h[1].u)+'">'+esc(h[1].t)+'<small>'+esc(h[1].k)+'</small></a></li>';}).join(''):'<li class="f">맞는 페이지가 없습니다. 다른 말로 찾아보세요.</li>';}
q.addEventListener('input',function(){if(data){show();return;}fetch('/search.json').then(function(x){return x.json();}).then(function(d){data=d;show();}).catch(function(){r.innerHTML='<li class="f">검색을 불러오지 못했습니다.</li>';});});})();"""
    return ('<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8">'
            '<meta http-equiv="Content-Security-Policy" content="upgrade-insecure-requests; object-src \'none\'; base-uri \'self\'; form-action \'self\'">'
            '<meta name="referrer" content="strict-origin-when-cross-origin">'
            '<meta name="viewport" content="width=device-width, initial-scale=1">'
            f'<title>페이지를 찾을 수 없습니다 | {b}</title><meta name="robots" content="noindex"><link rel="icon" href="/icons/favicon.svg" type="image/svg+xml"><style>{css}</style></head>'
            f'<body><main><p class="k">404 · {b}</p><h1>코스를 벗어났습니다</h1><p>찾는 페이지가 없거나 주소가 바뀌었습니다.</p>'
            '<p class="guess" id="g" hidden></p>'
            '<div class="box"><form role="search" onsubmit="return false"><label for="q">사이트에서 찾기</label>'
            '<input id="q" type="search" placeholder="예: 무릎, 서울마라톤, 서브4" autocomplete="off"></form><ul id="r" aria-live="polite"></ul></div>'
            f'<p><b>자주 찾는 곳</b></p><nav class="go" aria-label="자주 찾는 곳">{golinks}</nav>'
            '<p class="f" lang="en">Page not found. <a href="/en/">Runjisu in English →</a></p><p class="f" lang="ja">ページが見つかりません。<a href="/ja/">日本語版へ →</a></p>'
            f'</main><script>{js}</script></body></html>\n')

def build_site():
    site_dir = os.path.join(ROOT, 'docs')
    shutil.rmtree(site_dir, ignore_errors=True)
    flags = dict(FLAGS, site=True, artifact=False)
    scripts = {}
    for lang in LANGS:
        CUR['lang'] = lang; CUR['site'] = True
        scripts[lang] = (i18n.tr_js(core_js, lang), i18n.tr_js(app_js, lang))
    ver = digest(css, coach_js, routine_js, *[a + b for a, b in scripts.values()], json.dumps(cfg, sort_keys=True))
    write(os.path.join(site_dir, 'assets', 'site.css'), css)
    for lang, (cj, aj) in scripts.items():
        sfx = '' if lang == 'ko' else '.' + lang
        write(os.path.join(site_dir, 'assets', f'core{sfx}.js'), cj)
        write(os.path.join(site_dir, 'assets', f'app{sfx}.js'), aj)

    write(os.path.join(site_dir, 'assets', 'coach.js'), coach_js)
    write(os.path.join(site_dir, 'assets', 'routine.js'), routine_js)
    pages, meta = [], {}
    leftovers = {}
    def emit(lang, vid, path, title, desc, body=None, lds=(), nav=None, ko_only=False, og=None, noindex=False):
        full = full_path(lang, path)
        root = '../' * (full.count('/') + 1) if full else ''
        lroot = root + META[lang]['prefix']
        paths = {v[0]: (lroot + v[1] + '/' if v[1] else (lroot or './')) for v in VIEWS}
        if body is None:
            body = view_html(vid, flags).replace(f'data-view="{vid}" hidden', f'data-view="{vid}"')
            if lang == 'ko' and vid in SCI_FOR:
                if '<aside class="ad"' in body:
                    body = body.replace('<aside class="ad"', sci_cta(vid) + '  <aside class="ad"', 1)
                else:
                    k = body.rfind('</section>'); body = body[:k] + sci_cta(vid) + body[k:]
        rn = lang == 'ko' and body is not None and vid in RN_AFTER and 'data-rn' not in body
        if rn: body = rn_slot(vid, body)
        if lang == 'ko':
            sroot = lroot + 'running-science/'
            body = re.sub(r'href="#science(?:/([\w-]+))?"', lambda m: f'href="{sroot}{m.group(1) + "/" if m.group(1) else ""}"', body)
            croot = lroot + 'column/'
            body = re.sub(r'href="#column/([\w-]+)"', lambda m: f'href="{croot}{m.group(1)}/"', body)
            nroot = lroot + 'news/'
            body = re.sub(r'href="#news(?:/([\w-]+))?"', lambda m: f'href="{nroot}{m.group(1) + "/" if m.group(1) else ""}"', body)
        body = re.sub(r'<aside class="ad" data-ad="([\w-]+)">.*?</aside>\n?', ad_block, body, flags=re.S)
        full_title = title if vid == 'home' else f'{title} | {brand()}'
        sfx = '' if lang == 'ko' else '.' + lang
        # 검색 제외: 번역이 덜 된 영어·일본어판, 목표별 페이스표 쪽(설정으로 켜고 끈다)
        if lang != 'ko' and not cfg['indexTranslations']: noindex = True
        if vid == 'goal' and not cfg['indexGoalPages']: noindex = True
        head = ['<meta name="robots" content="noindex,follow">'] if noindex else []
        if cfg['siteUrl']:
            url = page_url(full)
            head += [f'<link rel="canonical" href="{url}">', f'<meta property="og:url" content="{url}">',
                     f'<meta property="og:image" content="{og or (cfg["siteUrl"] + "/og.png")}">', '<meta name="twitter:card" content="summary_large_image">']
            alt_langs = ('ko',) if ko_only or not cfg['indexTranslations'] else LANGS
            head += [f'<link rel="alternate" hreflang="{lx}" href="{page_url(full_path(lx, path))}">' for lx in alt_langs]
            head.append(f'<link rel="alternate" hreflang="x-default" href="{page_url(full_path("ko", path))}">')
        head += [
            f'<meta property="og:title" content="{html.escape(full_title)}">',
            f'<meta property="og:description" content="{html.escape(desc)}">',
            '<meta property="og:type" content="website">', f'<meta property="og:site_name" content="{html.escape(brand())}">',
            f'<meta property="og:locale" content="{META[lang]["og"]}">',
            '<meta name="theme-color" content="#edf0f4" media="(prefers-color-scheme: light)">',
            '<meta name="theme-color" content="#0a111e" media="(prefers-color-scheme: dark)">',
            f'<link rel="manifest" href="{root}manifest{sfx}.webmanifest">',
            f'<link rel="icon" href="{root}icons/favicon.svg" type="image/svg+xml">',
            f'<link rel="apple-touch-icon" href="{root}icons/apple-touch-icon.png">',
            '<meta name="apple-mobile-web-app-capable" content="yes">', f'<meta name="apple-mobile-web-app-title" content="{html.escape(brand())}">',
        ]
        if vid == 'routine':                          # 이 쪽에서 설치하면 알람기가 바로 열리는 앱이 된다
            head = [h.replace(f'manifest{sfx}.webmanifest', 'manifest.routine.webmanifest').replace('icons/apple-touch-icon.png', 'icons/routine-180.png')
                    .replace(f'app-title" content="{html.escape(brand())}"', 'app-title" content="Autophagy 알람기"') for h in head]
        if lang == 'ko':
            head.append(f'<link rel="alternate" type="application/rss+xml" title="{html.escape(BRAND)}" href="{root}feed.xml">')
        if lang == 'ko' and vid == 'home' and cfg['googleVerification']:
            head.append(f'<meta name="google-site-verification" content="{html.escape(cfg["googleVerification"])}">')
        if lang == 'ko' and vid == 'home' and cfg['naverVerification']:
            head.append(f'<meta name="naver-site-verification" content="{html.escape(cfg["naverVerification"])}">')
        ld = None
        if vid == 'home':
            ld = {'@context': 'https://schema.org', '@type': 'WebSite', 'name': brand(), 'description': desc, 'inLanguage': lang}
        elif vid == 'about':
            ld = {'@context': 'https://schema.org', '@type': 'FAQPage', 'mainEntity': [
                {'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in faq_items(body)]}
        elif vid in ('race', 'plan', 'log', 'spike', 'shoes', 'heart', 'pace', 'fitage', 'crew', 'coach', 'autopsy', 'routine'):
            ld = {'@context': 'https://schema.org', '@type': 'WebApplication', 'name': title, 'description': desc, 'inLanguage': lang,
                  'applicationCategory': 'HealthApplication', 'operatingSystem': 'All',
                  'offers': {'@type': 'Offer', 'price': '0', 'priceCurrency': 'KRW'}}
        if ld:
            if cfg['siteUrl']:
                ld['url'] = page_url(full)
            head.append('<script type="application/ld+json">' + site_json(ld) + '</script>')
        for x in lds:
            head.append('<script type="application/ld+json">' + site_json(x) + '</script>')
        if cfg['ga4Id']:
            gid = html.escape(cfg['ga4Id'])
            head.append(f'<script async src="https://www.googletagmanager.com/gtag/js?id={gid}"></script>\n'
                        f"<script>window.dataLayer=window.dataLayer||[];function gtag(){{dataLayer.push(arguments);}}gtag('js',new Date());gtag('config','{gid}');</script>")
        if cfg['adsenseClient']:
            head.append(f'<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client={html.escape(cfg["adsenseClient"])}" crossorigin="anonymous"></script>')
        lpath = lambda lx: full_path(lx, ('tools' if vid in ('science', 'news', 'column', 'weather', 'guide', 'coach', 'autopsy', 'routine') else 'marathon-schedule') if ko_only and lx != 'ko' else path)
        langs = '' if not cfg['indexTranslations'] else ''.join(
            f'<a href="{(root + lpath(lx) + "/") if lpath(lx) else (root or "./")}" hreflang="{lx}" lang="{lx}"'
            f'{" aria-current=" + chr(34) + "true" + chr(34) if lx == lang else ""} title="{META[lx]["label"]}">{META[lx]["short"]}</a>' for lx in LANGS)
        site = {'mode': 'site', 'lang': lang, 'brand': brand(), 'siteUrl': cfg['siteUrl'], 'partnerLinks': cfg['partnerLinks'], 'paths': paths, 'pwa': True, 'sw': root + 'sw.js'}
        has_coach = lang == 'ko' and vid in ('home', 'coach', 'autopsy')
        if has_coach: site['links'] = ko_app_links(root)
        if vid == 'coach': site['races'] = ko_app_races()
        if rn and 'data-rn' in body: site['reads'] = reads_map()
        page = render(i18n.tr_html(shell, lang), flags, {
            'title': full_title, 'description': desc, 'head_extra': '\n'.join(head),
            'styles': f'<link rel="stylesheet" href="{root}assets/site.css?v={ver}">',
            'nav': nav_html(nav or vid), 'tabbar': tabbar_html(nav or vid), 'langs': langs, 'views': body,
            'foot_news': '<a href="#news">마라톤 뉴스</a>' if lang == 'ko' and not cfg['indexNewsHub'] else '',
            'scripts': f'<script>window.SITE={site_json(site)};</script>\n<script src="{root}assets/core{sfx}.js?v={ver}" defer></script>\n<script src="{root}assets/app{sfx}.js?v={ver}" defer></script>' + (f'\n<script src="{root}assets/coach.js?v={ver}" defer></script>' if has_coach else '') + (f'\n<script src="{root}assets/routine.js?v={ver}" defer></script>' if vid == 'routine' else ''),
        })
        page = re.sub(r'href="#rp:([\w-]+)"', lambda m: f'href="{paths["calendar"]}{m.group(1)}/"', page)
        if lang == 'ko': page = re.sub(r'href="#(coach|autopsy|routine)(\?[^"#]*)?"', lambda m: f'href="{lroot}{KO_APPS[m.group(1)][0]}/{m.group(2) or ""}"', page)
        page = re.sub(r'href="#(' + '|'.join(IDS) + r')(\?[^"#]*)?"', lambda m: f'href="{paths[m.group(1)]}{(m.group(2) or "").replace("&", "&amp;")}"', page)
        if lang == 'ko': page = page.replace('href="#news"', f'href="{lroot}news/"')
        if lang != 'ko':
            left = [s for s in i18n.leftover(page) if i18n.HANGUL.search(s)]
            if left:
                leftovers.setdefault(lang, {}).update({s: full for s in left})
        write(os.path.join(site_dir, full, 'index.html'), page)
        pages.append(full)
        stable = re.sub(r'\?v=[0-9a-f]+', '', page)
        meta[full] = {'h': hashlib.sha1(stable.encode('utf-8')).hexdigest()[:16], 'title': full_title, 'desc': desc, 'lang': lang, 'noindex': noindex, 'vid': vid}

    for lang in LANGS:
        CUR['lang'] = lang
        for vid, path, _label, title, desc in VIEWS:
            emit(lang, vid, path, T(title), T(desc), lds=list(view_lds(vid)) + guide_lds(vid))
        for dist in GOAL_DISTS:                      # 목표별 쪽: 같은 거리 안에서 앞뒤 목표를 잇는다
            group = [g for g in goals() if g['dist'] == dist]
            for i, g in enumerate(group):
                gp = goal_page(g, group[i + 1] if i + 1 < len(group) else None, group[i - 1] if i else None)
                emit(lang, 'goal', gp['path'], gp['title'], gp['desc'], body=gp['body'], lds=gp['lds'], nav='goals')
        majors = sorted(RACE_DATA['races'], key=lambda r: r.get('date') or ('9' + (r.get('last') or '')))
        if lang == 'ko':                             # 마라톤 뉴스(한국어만)
            npg = news_index()
            emit(lang, 'news', npg['path'], npg['title'], npg['desc'], body=npg['body'], lds=npg['lds'], nav='news', ko_only=True,
                 noindex=not cfg['indexNewsHub'])   # 다른 매체 기사 요약 목록이라 애드센스 재심사 동안 검색 제외
            for x in (y for y in NEWS['items'] if y['kind'] == 'brief'):
                npg = news_page(x)
                t, _, sub = x['title'].partition(':')
                emit(lang, 'news', npg['path'], npg['title'], npg['desc'], body=npg['body'], lds=npg['lds'], nav='news', ko_only=True,
                     og=article_og(npg['path'], '마라톤 뉴스 · 정리', t.strip(), sub.strip() or x.get('short', '')))
        if lang == 'ko':                             # 러너 칼럼(한국어만)
            for c in COLUMNS['items']:
                cp = column_page(c)
                t, _, sub = c['title'].partition(':')
                emit(lang, 'column', cp['path'], cp['title'], cp['desc'], body=cp['body'], lds=cp['lds'], nav='news', ko_only=True,
                     og=article_og(cp['path'], '러너 칼럼', t.strip(), sub.strip()))
        if lang == 'ko':                             # 러닝 과학 연재(한국어만)
            sp = sci_index()
            emit(lang, 'science', sp['path'], sp['title'], sp['desc'], body=sp['body'], lds=sp['lds'], nav='tools', ko_only=True)
            for n, a in enumerate(SCIENCE['articles'], 1):
                sp = sci_page(n, a)
                t, _, sub = a['title'].partition(':')
                emit(lang, 'science', sp['path'], sp['title'], sp['desc'], body=sp['body'], lds=sp['lds'], nav='tools', ko_only=True,
                     og=article_og(sp['path'], f'러닝 과학 {n}편', t.strip(), sub.strip()))
        if lang == 'ko':                             # 러닝 가이드(한국어만)
            gp = guide_index()
            emit(lang, 'guide', gp['path'], gp['title'], gp['desc'], body=gp['body'], lds=gp['lds'], nav='tools', ko_only=True)
            for n, a in enumerate(RUNGUIDE['articles'], 1):
                gp = guide_page(n, a)
                t, _, sub = a['title'].partition(':')
                emit(lang, 'guide', gp['path'], gp['title'], gp['desc'], body=gp['body'], lds=gp['lds'], nav='tools', ko_only=True,
                     og=article_og(gp['path'], '러닝 가이드', t.strip(), sub.strip() or a['short']))
        if lang == 'ko':                             # 훈련 코치·레이스 해부(한국어만)
            for k, (path, title, desc, short, sub) in KO_APPS.items():
                faq = [{'@context': 'https://schema.org', '@type': 'FAQPage', 'mainEntity': [{'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in KO_FAQ[k]]}]
                emit(lang, k, path, title, desc, body=ko_app_html(k), lds=faq, nav=k if k in ('coach', 'routine') else 'tools', ko_only=True, og=article_og(path, '무료 러닝 도구', short, sub))
        if lang == 'ko':                             # 러닝 날씨(한국어만)
            wp = weather_page()
            emit(lang, 'weather', wp['path'], wp['title'], wp['desc'], body=wp['body'], lds=wp['lds'], nav='tools', ko_only=True,
                 og=article_og(wp['path'], '러닝 날씨', '오늘 달리기 점수', '옷차림 · 좋은 시간 · 이번 주'))
        if lang == 'ko':                             # 지역별·종목별 대회 쪽(한국어만)
            for g in hub_regions():
                hp = list_page('region', g)
                emit(lang, 'race-hub', hp['path'], hp['title'], hp['desc'], body=hp['body'], lds=hp['lds'], nav='calendar', ko_only=True, noindex=True)
            for k, *_x in DIST_HUB:
                hp = list_page('distance', k)
                emit(lang, 'race-hub', hp['path'], hp['title'], hp['desc'], body=hp['body'], lds=hp['lds'], nav='calendar', ko_only=True, noindex=True)
        for i, r in enumerate(majors):               # 주요 대회별 쪽
            rp = race_page(r, [majors[(i + k) % len(majors)] for k in (1, 2, 3)])
            emit(lang, 'race-page', rp['path'], rp['title'], rp['desc'], body=rp['body'], lds=rp['lds'], nav='calendar', og=rp['og'],
                 noindex=not r.get('course'))      # 코스 설명이 아직 없는 대회 쪽은 검색 제외
        inj = [y for y in INJURIES if lang == 'ko' or not y.get('ko_only')]
        for i, x in enumerate(inj):                  # 부상별 쪽(한국어로만 쓴 글은 한국어판에만)
            ip = injury_page(x, [inj[(i + k) % len(inj)] for k in (1, 2)])
            emit(lang, 'injury-page', ip['path'], ip['title'], ip['desc'], body=ip['body'], lds=ip['lds'], nav='injury', ko_only=bool(x.get('ko_only')),
                 og=article_og(ip['path'], '러닝 부상', x['name'], x['tail']) if lang == 'ko' else None)
    CUR['lang'] = 'ko'

    # src/static/ 안의 파일은 그대로 사이트 맨 위에 복사한다(검색 엔진 소유 확인 파일 등)
    static = os.path.join(SRC, 'static')
    if os.path.isdir(static):
        for name in sorted(os.listdir(static)):
            src, dst = os.path.join(static, name), os.path.join(site_dir, name)
            shutil.copytree(src, dst, dirs_exist_ok=True) if os.path.isdir(src) else shutil.copy(src, dst)
    # src/media/ 는 사이트의 /media/ 로 그대로 옮긴다(쇼츠 포스터 등 직접 둔 그림)
    media = os.path.join(SRC, 'media')
    if os.path.isdir(media):
        shutil.copytree(media, os.path.join(site_dir, 'media'), dirs_exist_ok=True)

    # 설치형 웹앱: 언어마다 시작 화면이 다르다
    for lang in LANGS:
        CUR['lang'] = lang
        sfx = '' if lang == 'ko' else '.' + lang
        start = META[lang]['prefix'] or './'
        manifest = {
            'name': T('{brand} 러닝 계산기'), 'short_name': brand(), 'description': T(VIEWS[0][4]), 'lang': lang,
            'start_url': start, 'scope': './', 'display': 'standalone', 'background_color': '#edf0f4', 'theme_color': '#1f47e6',
            'icons': [
                {'src': 'icons/icon-192.png', 'sizes': '192x192', 'type': 'image/png'},
                {'src': 'icons/icon-512.png', 'sizes': '512x512', 'type': 'image/png'},
                {'src': 'icons/maskable-512.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'maskable'},
            ],
            'shortcuts': [{'name': T(v[2]), 'url': META[lang]['prefix'] + v[1] + '/'} for v in VIEWS if v[0] in ('race', 'plan', 'calendar', 'log')],
        }
        write(os.path.join(site_dir, f'manifest{sfx}.webmanifest'), json.dumps(manifest, ensure_ascii=False, indent=2))
    CUR['lang'] = 'ko'
    rp_path, _t, rp_desc, rp_name, _s = KO_APPS['routine']
    write(os.path.join(site_dir, 'manifest.routine.webmanifest'), json.dumps({
        'id': f'/{rp_path}/', 'name': rp_name, 'short_name': rp_name, 'description': rp_desc, 'lang': 'ko', 'start_url': rp_path + '/', 'scope': './',
        'display': 'standalone', 'background_color': '#edf0f4', 'theme_color': '#13265e',
        'icons': [{'src': f'icons/routine-{n}.png', 'sizes': f'{n}x{n}', 'type': 'image/png', 'purpose': p} for n, p in ((192, 'any'), (512, 'any'), (512, 'maskable'))],
    }, ensure_ascii=False, indent=2))
    view_pages = [p for p in pages if not p.startswith(('en', 'ja', 'pace-chart/', 'running-injuries/'))]
    precache = ['./'] + [p + '/' for p in view_pages if p] + [f'assets/site.css?v={ver}', f'assets/core.js?v={ver}', f'assets/app.js?v={ver}', f'assets/coach.js?v={ver}', f'assets/routine.js?v={ver}', 'manifest.webmanifest', 'icons/icon-192.png']
    precache = list(dict.fromkeys(precache))       # 같은 주소가 두 번 있으면 서비스 워커 설치가 통째로 실패한다
    write(os.path.join(site_dir, 'sw.js'), read(SRC, 'pwa', 'sw.js').replace('__VERSION__', ver).replace('__PRECACHE__', json.dumps(precache)))

    # 아이콘과 공유 이미지
    icons = os.path.join(site_dir, 'icons'); os.makedirs(icons, exist_ok=True)
    shutil.copy(os.path.join(SRC, 'pwa', 'icon.svg'), os.path.join(icons, 'favicon.svg'))
    og_svg = os.path.join(OUT, 'og.svg')
    write(og_svg, read(SRC, 'pwa', 'og.svg').replace('{{brand}}', html.escape(BRAND)).replace('{{brandLatin}}', html.escape(cfg['brandLatin'])))
    jobs = [('icon.svg', 'icons/icon-192.png', 192), ('icon.svg', 'icons/icon-512.png', 512), ('icon.svg', 'icons/apple-touch-icon.png', 180), ('icon-maskable.svg', 'icons/maskable-512.png', 512)]
    jobs += [('routine-icon.svg', f'icons/routine-{n}.png', n) for n in (180, 192, 512)]
    try:
        for src, dst, size in jobs:
            subprocess.run(['rsvg-convert', '-w', str(size), '-h', str(size), os.path.join(SRC, 'pwa', src), '-o', os.path.join(site_dir, dst)], check=True)
        subprocess.run(['rsvg-convert', '-w', '1200', '-h', '630', og_svg, '-o', os.path.join(site_dir, 'og.png')], check=True)
    except (OSError, subprocess.CalledProcessError) as e:
        print('  아이콘 PNG를 만들지 못했습니다(rsvg-convert 필요). 이전에 만든 PNG를 icons/에 넣어 주세요:', e, file=sys.stderr)
    os.remove(og_svg)
    CUR['lang'] = 'ko'
    event_images(site_dir)
    article_images(site_dir)

    # 검색 엔진과 호스팅
    robots = 'User-agent: *\nAllow: /\n'
    if cfg['siteUrl']:
        robots += f'Sitemap: {cfg["siteUrl"]}/sitemap.xml\n'
        # 내용이 바뀐 날만 새 날짜로(src/data/lastmod.json 에 지문과 날짜를 남긴다)
        lm_path = os.path.join(ROOT, 'src', 'data', 'lastmod.json')
        try: old = json.load(open(lm_path, encoding='utf-8'))
        except (OSError, ValueError): old = {}
        today = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).date().isoformat()
        lm = {p: ({'h': meta[p]['h'], 'd': old[p]['d']} if p in old and old[p].get('h') == meta[p]['h'] else {'h': meta[p]['h'], 'd': today}) for p in pages}
        with open(lm_path, 'w', encoding='utf-8') as f:
            json.dump(lm, f, ensure_ascii=False, indent=0, sort_keys=True); f.write('\n')
        urls = ''.join(f'  <url><loc>{page_url(p)}</loc><lastmod>{lm[p]["d"]}</lastmod></url>\n' for p in pages if not meta[p].get('noindex'))
        # 네이버 서치어드바이저에 내는 RSS: 한국어 쪽, 최근 바뀐 순
        ko = sorted((p for p in pages if meta[p]['lang'] == 'ko' and not meta[p].get('noindex')), key=lambda p: (lm[p]['d'], p), reverse=True)[:80]
        def rfc(d):
            return datetime.datetime.strptime(d, '%Y-%m-%d').strftime('%a, %d %b %Y 09:00:00 +0900')
        items = ''.join(f'  <item><title>{html.escape(meta[p]["title"])}</title><link>{page_url(p)}</link><guid>{page_url(p)}</guid>'
                        f'<description>{html.escape(meta[p]["desc"])}</description><pubDate>{rfc(lm[p]["d"])}</pubDate></item>\n' for p in ko)
        write(os.path.join(site_dir, 'feed.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel>\n'
              f'  <title>{html.escape(BRAND)}</title><link>{cfg["siteUrl"]}/</link><description>{html.escape(BRAND)} 러닝 계산기와 마라톤 대회 일정, 부상 안내</description><language>ko</language>\n'
              + items + '</channel></rss>\n')
        if cfg.get('indexNowKey'):              # IndexNow(네이버·빙) 소유 확인 파일
            write(os.path.join(site_dir, cfg['indexNowKey'] + '.txt'), cfg['indexNowKey'])
        # 사이트 검색 목록(한국어): 검색에 공개한 쪽과 대회 쪽. 목표별 페이스표와 지역·거리 목록은 뺀다
        KIND = (('marathon-schedule/', '대회'), ('running-injuries/', '러닝 부상'), ('running-science/', '러닝 과학'), ('news/', '마라톤 뉴스'), ('column/', '칼럼'), ('guide/', '러닝 가이드'))
        def kind(p):
            return next((k for pre, k in KIND if p.startswith(pre)), '계산기·안내')
        sidx = []
        for p in pages:
            m = meta[p]
            if m['lang'] != 'ko' or m['vid'] in ('goal', 'race-hub') or p in ('privacy', 'terms-of-use') or (m['noindex'] and m['vid'] != 'race-page'):
                continue
            t = re.sub(r'\s*\|\s*' + re.escape(brand()) + r'$', '', m['title'])
            sidx.append({'t': t, 'd': _clip(m['desc'], 90), 'u': '/' + (p + '/' if p else ''), 'k': kind(p)})
        write(os.path.join(site_dir, 'search.json'), json.dumps(sidx, ensure_ascii=False, separators=(',', ':')))
        write(os.path.join(site_dir, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls + '</urlset>\n')
        if host and not host.endswith('github.io'):
            write(os.path.join(site_dir, 'CNAME'), host + '\n')
    write(os.path.join(site_dir, 'robots.txt'), robots)
    if cfg['adsenseClient']:
        write(os.path.join(site_dir, 'ads.txt'), f'google.com, {cfg["adsenseClient"].replace("ca-", "")}, DIRECT, f08c47fec0942fa0\n')
    write(os.path.join(site_dir, '.nojekyll'), '')
    write(os.path.join(site_dir, '404.html'), page_404())
    return pages, ver, leftovers

if __name__ == '__main__':
    a = build_artifact()
    pages, ver, leftovers = build_site()
    print(f'미리보기  out/artifact/index.html  {len(a.encode("utf-8")) / 1024:.0f} KB')
    print(f'사이트    docs/  {len(pages)}쪽  버전 {ver}' + ('' if cfg['siteUrl'] else '  (siteUrl 미설정: canonical·sitemap 생략)'))
    for lang in ('en', 'ja'):
        miss = i18n.MISSING.get(lang, {})
        left = leftovers.get(lang, {})
        if miss or left:
            print(f'  {lang}: 번역 없는 문장 {len(miss)}개, 화면에 남은 한글 {len(left)}곳 (python3 i18n.py 로 목록 확인)')
