#!/usr/bin/env python3
"""Build assets/data.js for the OLPARK Balance prototype from real KSPONCO snapshots.

Inputs (downloads/ksponco-data-2026/snapshot/):
  parking.json      실시간 주차현황 API   (/online/main/parkingorsApi.do)
  today.json        시간대별 방문객 예측   (/online/prediction/today.do)
  week.json         7일 예측               (/online/prediction/week.do)
  now.json          현재 예측 요약         (/online/prediction/now.do)
  events_202611.json, events_202612.json   공연정보 (eventInfoListAjax.es)
  parking_page.html 주차장 예상 이용률 표 (server-rendered)
"""
import json, re, html, os, datetime

BASE = os.path.join(os.path.dirname(__file__), "..", "..", "..", "downloads", "ksponco-data-2026", "snapshot")
OUT = os.path.join(os.path.dirname(__file__), "..", "assets", "data.js")

def load(name):
    with open(os.path.join(BASE, name), encoding="utf-8") as f:
        return f.read()

parking = json.loads(load("parking.json"))[0]["parking_sum"]
today = json.loads(load("today.json"))
week = json.loads(load("week.json"))
now = json.loads(load("now.json"))["result"]

# 주차장 예상 이용률 표 (오늘, 30분 단위)
with open(os.path.join(BASE, "..", "parking_page.html"), encoding="utf-8") as f:
    page = f.read()
seg = page[page.find("parking_prediction"): page.find("parking_prediction") + 8000]
pf = []
for r in re.findall(r"<tr[^>]*>(.*?)</tr>", seg, re.S):
    ths = [html.unescape(re.sub(r"<[^>]+>", "", x)).strip() for x in re.findall(r"<th[^>]*>(.*?)</th>", r, re.S)]
    tds = [html.unescape(re.sub(r"<[^>]+>", "", x)).strip() for x in re.findall(r"<td[^>]*>(.*?)</td>", r, re.S)]
    if ths and tds and re.match(r"\d{4}-\d{2}-\d{2}", ths[0]):
        tm = ths[0].replace("\xa0", " ").split()[-1][:5]
        pf.append({"time": tm, "pct": int(tds[0].replace("%", ""))})

# ---- 공연 목록: 공연정보 API 원문에서 회차 정리 ---------------------------------
V = {"02": "KSPO DOME", "01": "올림픽홀", "03": "티켓링크 라이브 아레나", "04": "우리금융아트홀"}

events = []
def add(date, start, venue, title, dur=120):
    events.append({"date": date, "start": start, "venue": venue, "title": title, "dur": dur})

# 11/29 (주차장 예상 이용률 서비스의 오늘 공연 표 + 공연정보 API)
add("2026-11-29", "14:00", "우리금융아트홀", "최현우 30주년 기념 공연 – LEGACY")
add("2026-11-29", "17:00", "KSPO DOME", "[서울] 2026 조용필 & 위대한탄생 콘서트")
add("2026-11-29", "17:00", "올림픽홀", "2026 다이나믹 듀오 단독 콘서트 〈가끔씩 오래 보자〉")

# 12월 (events_202612.json 의 공연별 회차)
dec = [
    ("2026-12-04", "19:00", "KSPO DOME", "[서울] 2026 이승철 40주년 콘서트 [THE VOICE]"),
    ("2026-12-05", "16:00", "KSPO DOME", "[서울] 2026 이승철 40주년 콘서트 [THE VOICE]"),
    ("2026-12-06", "16:00", "KSPO DOME", "[서울] 2026 이승철 40주년 콘서트 [THE VOICE]"),
    ("2026-12-05", "18:00", "올림픽홀", "2026 비(RAIN) CONCERT [THE SMOKE]"),
    ("2026-12-06", "17:00", "올림픽홀", "2026 비(RAIN) CONCERT [THE SMOKE]"),
    ("2026-12-11", "19:00", "올림픽홀", "2026 박지현 팬콘서트 〈멤버쉽 시즌2〉"),
    ("2026-12-12", "17:00", "올림픽홀", "2026 박지현 팬콘서트 〈멤버쉽 시즌2〉"),
    ("2026-12-13", "16:00", "올림픽홀", "2026 박지현 팬콘서트 〈멤버쉽 시즌2〉"),
    ("2026-12-12", "18:00", "KSPO DOME", "2026 DAVICHI CONCERT 〈IN OUR SCENES〉"),
    ("2026-12-13", "17:00", "KSPO DOME", "2026 DAVICHI CONCERT 〈IN OUR SCENES〉"),
    ("2026-12-18", "20:00", "올림픽홀", "자우림 단독 콘서트 [MIDNIGHT EXPRESS 2026-2027]"),
    ("2026-12-19", "18:00", "올림픽홀", "자우림 단독 콘서트 [MIDNIGHT EXPRESS 2026-2027]"),
    ("2026-12-20", "17:00", "올림픽홀", "자우림 단독 콘서트 [MIDNIGHT EXPRESS 2026-2027]"),
    ("2026-12-18", "19:00", "KSPO DOME", "2026 DAY6 Special Concert ‘The Present’"),
    ("2026-12-19", "18:00", "KSPO DOME", "2026 DAY6 Special Concert ‘The Present’"),
    ("2026-12-20", "17:00", "KSPO DOME", "2026 DAY6 Special Concert ‘The Present’"),
    ("2026-12-18", "19:30", "티켓링크 라이브 아레나", "2026 XIA Musical Concert with Orchestra"),
    ("2026-12-19", "18:00", "티켓링크 라이브 아레나", "2026 XIA Musical Concert with Orchestra"),
    ("2026-12-20", "17:00", "티켓링크 라이브 아레나", "2026 XIA Musical Concert with Orchestra"),
    ("2026-12-24", "20:00", "올림픽홀", "2026 박진영 콘서트 〈WET〉"),
    ("2026-12-25", "17:00", "올림픽홀", "2026 박진영 콘서트 〈WET〉"),
    ("2026-12-26", "18:00", "올림픽홀", "2026 박진영 콘서트 〈WET〉"),
    ("2026-12-24", "19:30", "KSPO DOME", "2026 THE BOYZ CONCERT : ZENERATION III"),
    ("2026-12-25", "18:00", "KSPO DOME", "2026 THE BOYZ CONCERT : ZENERATION III"),
    ("2026-12-26", "17:00", "KSPO DOME", "2026 THE BOYZ CONCERT : ZENERATION III"),
    ("2026-12-27", "16:00", "KSPO DOME", "2026 THE BOYZ CONCERT : ZENERATION III"),
    ("2026-12-25", "18:30", "티켓링크 라이브 아레나", "2026 CRUSH CONCERT [CRUSH H♥UR]"),
    ("2026-12-26", "18:00", "티켓링크 라이브 아레나", "2026 CRUSH CONCERT [CRUSH H♥UR]"),
    ("2026-12-27", "17:00", "티켓링크 라이브 아레나", "2026 CRUSH CONCERT [CRUSH H♥UR]"),
    ("2026-12-31", "21:00", "KSPO DOME", "2026 성시경 연말 콘서트 〈성시경〉"),
]
for d, s, v, t in dec:
    add(d, s, v, t)

# 최현우 LEGACY: 11/28~2027-01-03, 수목금 19:30 / 토 15:00·19:00 / 일 14:00
d = datetime.date(2026, 11, 30)
while d <= datetime.date(2026, 12, 31):
    wd = d.weekday()  # Mon=0
    times = {2: ["19:30"], 3: ["19:30"], 4: ["19:30"], 5: ["15:00", "19:00"], 6: ["14:00"]}.get(wd, [])
    for t in times:
        add(d.isoformat(), t, "우리금융아트홀", "최현우 30주년 기념 공연 – LEGACY")
    d += datetime.timedelta(days=1)

events.sort(key=lambda e: (e["date"], e["start"]))

data = {
    "generatedAt": now["currentDateTime"],
    "sources": {
        "parkingApi": "https://www.ksponco.or.kr/online/main/parkingorsApi.do?apiKey=PARKING21803504",
        "predictionApi": "https://www.ksponco.or.kr/online/main/prediction.do",
        "parkingForecast": "https://www.ksponco.or.kr/online/main/parking.do",
        "eventApi": "https://www.ksponco.or.kr/olympicpark/eventInfo/eventInfoList?mid=a20301010100",
        "dataPortal": "https://www.data.go.kr/data/3037877/openapi.do",
    },
    "live": {"parking": parking, "capacity": 2200},
    "now": now,
    "todayHourly": today["hours"],
    "week": week["days"],
    "parkingForecastToday": pf,
    "events": events,
}
os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, "w", encoding="utf-8") as f:
    f.write("// 자동 생성: tools/build_data.py (한국체육산업개발 공개 API·공연정보 원문)\n")
    f.write("window.OLPARK_DATA = ")
    json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    f.write(";\n")
print("events", len(events), "parkingForecast", len(pf), "parking", parking, "->", OUT)
