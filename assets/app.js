/* OLPARK Balance — 프로토타입 엔진
   데이터: 한국체육산업개발(주) 공개 API(실시간 주차·혼잡 예측)와 공연정보 원문, 공공데이터포털 개방 목록
   모델: 규칙 기반 v0.1 (계수는 assets/data.js 및 아래 상수, index.html '데이터·모델' 탭에 근거 표기) */
(function () {
  "use strict";

  var D = window.OLPARK_DATA;
  var CAP = D.live.capacity;              // 동2문·남2문·북2문 2,200면
  var DRIVE = 0.20;                        // 승용차 분담률(보정값)
  var OCC = 2.4;                           // 차량당 평균 재차인원
  var STEP = 30;                           // 30분 단위

  var VENUES = {
    "KSPO DOME": { cap: 14923, rate: 0.80, zone: "남2문", gate: "2-1·2-2·2-3 게이트", label: "KSPO DOME" },
    "올림픽홀": { cap: 2454, rate: 0.85, zone: "남2문", gate: "1층 1,205석·2층 1,227석", label: "올림픽홀" },
    "티켓링크 라이브 아레나": { cap: 5003, rate: 0.75, zone: "남2문", gate: "고정석 2,903·이동석 2,100", label: "티켓링크 라이브 아레나" },
    "우리금융아트홀": { cap: 1184, rate: 0.85, zone: "북2문", gate: "1,184석 뮤지컬 전문", label: "우리금융아트홀" }
  };

  /* 요일·시간대 기준선(비공연 주차 수요, %). 2단계에서 연계데이터 회귀로 대체 */
  var BASE = {
    weekday: [8, 8, 8, 8, 8, 9, 12, 18, 26, 32, 35, 36, 38, 37, 35, 34, 35, 38, 40, 37, 30, 22, 15, 10],
    sat:     [12, 10, 9, 8, 8, 10, 15, 24, 36, 48, 56, 62, 65, 66, 67, 66, 63, 60, 57, 52, 45, 36, 26, 16],
    sun:     [12, 10, 9, 8, 8, 10, 15, 23, 34, 46, 55, 60, 62, 63, 64, 63, 60, 58, 55, 50, 44, 35, 25, 16]
  };
  var ARRIVE = [[-150, 0.02], [-120, 0.05], [-90, 0.12], [-60, 0.26], [-30, 0.30], [0, 0.15], [30, 0.10]];
  var LEAVE = [[0, 0.20], [30, 0.30], [60, 0.25], [90, 0.15], [120, 0.10]];

  var START_MIN = 5 * 60, END_MIN = 24 * 60;

  /* ---------- helpers ---------- */
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function hhmm(m) { m = ((m % 1440) + 1440) % 1440; return pad(Math.floor(m / 60)) + ":" + pad(m % 60); }
  function toMin(s) { var p = String(s).split(":"); return (+p[0]) * 60 + (+p[1] || 0); }
  function num(n) { return n.toLocaleString("ko-KR"); }
  function dow(dateStr) { return new Date(dateStr + "T00:00:00").getDay(); } // 0=일
  function baseProfile(dateStr) {
    var d = dow(dateStr);
    if (d === 0) return BASE.sun;
    if (d === 6) return BASE.sat;
    return BASE.weekday;
  }
  function grade(p) {
    if (p >= 90) return { i: 4, t: "만차" };
    if (p >= 70) return { i: 3, t: "혼잡" };
    if (p >= 50) return { i: 2, t: "다소혼잡" };
    return { i: 1, t: "원활" };
  }
  function eventCars(aud, weather) {
    return Math.round(aud * DRIVE * (weather === "rain" ? 1.1 : 1) / OCC);
  }

  /* ---------- 시뮬레이션 ---------- */
  function simulate(dateStr, events, weather) {
    var prof = baseProfile(dateStr);
    var n = (END_MIN - START_MIN) / STEP;
    var series = [];
    var i, t;
    for (i = 0; i < n; i++) {
      t = START_MIN + i * STEP;
      series.push({ min: t, hour: Math.floor(t / 60), base: prof[Math.floor(t / 60)] || 0, ev: 0 });
    }
    function idx(min) { return Math.round((min - START_MIN) / STEP); }

    var detail = [];
    events.forEach(function (ev) {
      var aud = ev.aud != null ? ev.aud : Math.round(VENUES[ev.venue].cap * VENUES[ev.venue].rate);
      var cars = eventCars(aud, weather);
      var s = toMin(ev.start), e = s + (ev.dur || 120);
      var arr = new Array(n).fill(0), dep = new Array(n).fill(0);
      ARRIVE.forEach(function (w) {
        var k = idx(s + w[0]);
        if (k >= 0 && k < n) arr[k] += cars * w[1];
      });
      LEAVE.forEach(function (w) {
        var k = idx(e + w[0]);
        if (k >= 0 && k < n) dep[k] += cars * w[1];
      });
      var pos = 0;
      for (i = 0; i < n; i++) { pos += arr[i] - dep[i]; series[i].ev += Math.max(0, pos); }
      detail.push({ ev: ev, aud: aud, cars: cars, start: s, end: e });
    });

    var peak = 0, peakMin = START_MIN, windowFrom = null, windowTo = null, overMax = 0;
    series.forEach(function (r) {
      r.pct = Math.round(Math.max(0, r.base + r.ev / CAP * 100));
      if (r.pct > peak) { peak = r.pct; peakMin = r.min; }
      var over = r.base * CAP / 100 + r.ev - CAP;
      if (over > overMax) overMax = over;
      if (r.pct >= 90) { if (windowFrom === null) windowFrom = r.min; windowTo = r.min + STEP; }
    });
    return {
      series: series, peak: peak, peakMin: peakMin,
      window: windowFrom === null ? null : [windowFrom, windowTo],
      over: Math.round(overMax), detail: detail
    };
  }

  function eventsOn(dateStr) {
    return D.events.filter(function (e) { return e.date === dateStr; });
  }
  function uniqueInstances() {
    var today = D.generatedAt.slice(0, 10);
    return D.events
      .filter(function (e) { return e.date >= today; })
      .sort(function (a, b) { return (a.date + a.start) < (b.date + b.start) ? -1 : 1; });
  }

  /* ---------- 차트 ---------- */
  var W = 720, H = 250, PAD = { l: 34, r: 12, t: 14, b: 26 };
  function chartSVG(sim, opts) {
    opts = opts || {};
    var yMax = Math.max(140, Math.min(200, Math.ceil(sim.peak / 20) * 20 + 20));
    var x0 = PAD.l, x1 = W - PAD.r, y0 = PAD.t, y1 = H - PAD.b;
    var sx = function (min) { return x0 + (min - START_MIN) / (END_MIN - START_MIN) * (x1 - x0); };
    var sy = function (p) { return y1 - Math.min(1, p / yMax) * (y1 - y0); };

    var bands = [[0, 50, "#12b76a", "#eafaf1"], [50, 70, "#f5a524", "#fff8e8"], [70, 90, "#f2683c", "#fdefe8"], [90, yMax, "#b3261e", "#fbe7e5"]];
    var g = ['<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="시간대별 예상 주차 이용률">'];
    bands.forEach(function (b) {
      g.push('<rect x="' + x0 + '" y="' + sy(b[1]) + '" width="' + (x1 - x0) + '" height="' + (sy(b[0]) - sy(b[1])) + '" fill="' + b[3] + '"/>');
    });
    // grid + y labels
    [0, 50, 70, 90, 100, yMax].forEach(function (v) {
      if (v > yMax) return;
      g.push('<line x1="' + x0 + '" x2="' + x1 + '" y1="' + sy(v) + '" y2="' + sy(v) + '" stroke="#dbe3ec" stroke-width="' + (v === 100 ? 1.4 : 0.8) + '" stroke-dasharray="' + (v === 100 ? "0" : "3 4") + '"/>');
      g.push('<text x="' + (x0 - 6) + '" y="' + (sy(v) + 3.5) + '" text-anchor="end" font-size="9.5" fill="#8a97a8">' + v + '%</text>');
    });
    // x labels
    for (var h = 6; h <= 24; h += 3) {
      var xm = h * 60;
      g.push('<text x="' + sx(xm) + '" y="' + (y1 + 15) + '" text-anchor="middle" font-size="9.5" fill="#8a97a8">' + pad(h) + '시</text>');
    }
    // event markers
    var usedLabel = {};
    sim.detail.forEach(function (d) {
      g.push('<line x1="' + sx(d.start) + '" x2="' + sx(d.start) + '" y1="' + y0 + '" y2="' + y1 + '" stroke="#0b3d64" stroke-width="1" stroke-dasharray="4 3" opacity=".55"/>');
      g.push('<line x1="' + sx(d.end) + '" x2="' + sx(d.end) + '" y1="' + y0 + '" y2="' + y1 + '" stroke="#0b3d64" stroke-width="1" stroke-dasharray="2 3" opacity=".32"/>');
      if (!usedLabel[d.start]) {
        usedLabel[d.start] = true;
        var tx = Math.min(x1 - 4, Math.max(x0 + 4, sx(d.start)));
        g.push('<text x="' + tx + '" y="' + (y0 + 9) + '" font-size="9" fill="#0b3d64" text-anchor="middle">' + hhmm(d.start) + ' 시작</text>');
      }
    });
    // area
    var pts = sim.series.map(function (r) { return [sx(r.min + STEP / 2), sy(r.pct)]; });
    var line = pts.map(function (p, i) { return (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1); }).join(" ");
    var area = line + " L" + pts[pts.length - 1][0].toFixed(1) + " " + y1 + " L" + pts[0][0].toFixed(1) + " " + y1 + " Z";
    g.push('<path d="' + area + '" fill="url(#fill)" opacity=".85"/>');
    g.push('<path d="' + line + '" fill="none" stroke="#0b3d64" stroke-width="2.2" stroke-linejoin="round"/>');
    // peak dot
    var pk = sim.series.reduce(function (a, b) { return b.pct > a.pct ? b : a; });
    g.push('<circle cx="' + sx(pk.min + STEP / 2) + '" cy="' + sy(pk.pct) + '" r="4" fill="#fff" stroke="#0b3d64" stroke-width="2.4"/>');
    g.push('<text x="' + Math.min(x1 - 30, sx(pk.min + STEP / 2) + 8) + '" y="' + (sy(pk.pct) - 8) + '" font-size="10.5" font-weight="700" fill="#0b3d64">' + pk.pct + '%</text>');
    g.push('<defs><linearGradient id="fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="#7fb6d8"/><stop offset="100%" stop-color="#dceaf4"/></linearGradient></defs>');
    g.push("</svg>");
    return g.join("");
  }

  /* ---------- 관람객 탭 ---------- */
  var $ = function (id) { return document.getElementById(id); };
  var state = { instanceKey: null, weather: "clear" };

  function eventKey(e) { return [e.date, e.start, e.venue, e.title].join("|"); }

  function fillEventSelect() {
    var sel = $("eventSelect");
    var list = uniqueInstances();
    var groups = {};
    list.forEach(function (e) { (groups[e.date] = groups[e.date] || []).push(e); });
    sel.innerHTML = "";
    Object.keys(groups).sort().forEach(function (dt) {
      var og = document.createElement("optgroup");
      var d = new Date(dt + "T00:00:00");
      var dowTxt = "일월화수목금토"[d.getDay()];
      og.label = dt.slice(5).replace("-", "/") + "(" + dowTxt + ")";
      groups[dt].forEach(function (e) {
        var o = document.createElement("option");
        o.value = eventKey(e);
        o.textContent = e.start + " · " + e.venue + " · " + e.title;
        og.appendChild(o);
      });
      sel.appendChild(og);
    });
    state.instanceKey = sel.value;
  }

  function showToast(msg) {
    var t = $("toast");
    t.textContent = msg; t.hidden = false;
    clearTimeout(t._h); t._h = setTimeout(function () { t.hidden = true; }, 2600);
  }

  function renderVisitor() {
    var sel = $("eventSelect");
    var key = sel.value;
    var ev = null;
    uniqueInstances().forEach(function (e) { if (eventKey(e) === key) ev = e; });
    if (!ev) return;
    state.instanceKey = key;

    var venue = VENUES[ev.venue];
    var aud = Math.round(venue.cap * venue.rate);
    var dayEvents = eventsOn(ev.date).map(function (e) {
      return e === ev ? e : Object.assign({}, e);
    });
    var sim = simulate(ev.date, dayEvents, state.weather);
    // 이 공연 자체의 피크/구간
    var own = simulate(ev.date, [ev], state.weather);
    var g = grade(sim.peak);

    $("pickVenue").textContent = venue.label;
    $("pickTime").textContent = ev.date.slice(5).replace("-", "/") + " " + ev.start + "~" + hhmm(toMin(ev.start) + (ev.dur || 120));
    $("pickWeather").textContent = state.weather === "rain" ? "비" : "맑음";

    $("heroPct").textContent = sim.peak;
    var hg = $("heroGrade");
    hg.className = "grade g-" + g.i;
    hg.textContent = g.t;
    $("heroWindow").textContent = sim.window ? hhmm(sim.window[0]) + " ~ " + hhmm(sim.window[1]) : "만차 구간 없음";
    $("heroSub").textContent = "예상 관객 " + num(aud) + "명 · 차량 " + num(Math.round(aud * DRIVE / OCC)) + "대 유입 기준";

    // 도착 권장: 시작 30분 전까지 이용률 78% 이하인 마지막 구간
    var startMin = toMin(ev.start);
    var best = null;
    sim.series.forEach(function (r) {
      if (r.min + STEP <= startMin - 20 && r.pct <= 78) best = r;
    });
    if (best) {
      $("tipArrive").textContent = hhmm(best.min) + " ~ " + hhmm(best.min + STEP);
      $("tipArriveSub").textContent = "그 시각 예상 이용률 " + best.pct + "%. 이보다 늦으면 만차 대기 위험이 커집니다.";
    } else {
      $("tipArrive").textContent = "대중교통 권장";
      $("tipArriveSub").textContent = "공연 전 시간대가 78%를 넘습니다. 주차보다 지하철이 빠릅니다.";
    }

    // 주차구역
    var zoneHot = g.i >= 3;
    $("tipZone").textContent = zoneHot ? (venue.zone === "남2문" ? "북2문 권장" : "남2문 권장") : venue.zone + " 권장";
    $("tipZoneSub").textContent = zoneHot
      ? "공연장과 가까운 구역은 시작 1시간 전에 먼저 찹니다. 한 구역 옆으로 옮기면 대기 10~15분을 줄일 수 있습니다. 출차는 동2문(24시간 운영)이 유리합니다."
      : venue.zone + "이 가장 가깝습니다(" + venue.gate + ").";

    // 출차
    var endMin = startMin + (ev.dur || 120);
    var demand = Math.round(aud * DRIVE / OCC * 0.30);
    var waitPeak = Math.max(4, Math.min(45, Math.round(4 + 26 * Math.min(1, demand / 240))));
    var lateWait = Math.max(3, Math.round(waitPeak * 0.32));
    $("tipExit").textContent = hhmm(endMin + 40) + " 이후 출차";
    $("tipExitSub").textContent = "종료 직후엔 약 " + waitPeak + "분, 40분 뒤엔 약 " + lateWait + "분. 공원 산책이나 굿즈·카페를 이용하면 대기를 크게 줄일 수 있습니다.";

    var c = $("visitorChart");
    c.innerHTML = chartSVG(sim);
    $("chartFoot").textContent = "실선은 주차 이용률, 점선은 공연 시작·종료 시각입니다. 기준선은 요일·시간대별 비공연 수요, 행사분은 예상 관객과 도착·출차 분포로 계산했습니다.";

    // 알림
    var dDay = new Date(ev.date + "T00:00:00");
    var alerts = [
      ["3일 전", "이 공연은 예상 최대 이용률 " + sim.peak + "%(" + g.t + ")입니다. 대중교통 또는 " + (zoneHot ? "북2문" : venue.zone) + " 이용을 권장합니다."],
      ["3시간 전", "지금 실시간 주차 " + num(D.live.parking) + "대. " + (best ? hhmm(best.min) + "~" + hhmm(best.min + STEP) + " 도착이 가장 여유롭습니다." : "주차보다 지하철을 권장합니다.")],
      ["종료 30분 전", "지금 출차하면 약 " + waitPeak + "분, " + hhmm(endMin + 40) + " 이후엔 약 " + lateWait + "분입니다."]
    ];
    $("alertList").innerHTML = alerts.map(function (a) {
      return '<li><span class="when">' + a[0] + '</span><span>' + a[1] + "</span></li>";
    }).join("");
  }

  /* ---------- 시뮬레이터 ---------- */
  function initSim() {
    var vsel = $("simVenue"), ssel = $("simStart");
    Object.keys(VENUES).forEach(function (k) {
      var o = document.createElement("option");
      o.value = k; o.textContent = VENUES[k].label + " (" + num(VENUES[k].cap) + "석)";
      vsel.appendChild(o);
    });
    for (var m = 11 * 60; m <= 21 * 60; m += 30) {
      var o = document.createElement("option");
      o.value = hhmm(m); o.textContent = hhmm(m);
      if (m === 18 * 60) o.selected = true;
      ssel.appendChild(o);
    }
    vsel.value = "올림픽홀";
    $("simAud").value = 2000;
    $("simAudOut").textContent = num(2000) + "명";
  }

  function renderSim() {
    var date = $("simDate").value || "2026-12-19";
    var venue = $("simVenue").value;
    var start = $("simStart").value;
    var aud = +$("simAud").value;
    var weather = $("simWeather").value;
    $("simAudOut").textContent = num(aud) + "명";

    var existing = eventsOn(date).filter(function (e) { return !(e.venue === venue && e.start === start); });
    var cand = { date: date, start: start, venue: venue, title: "(신규 일정)", dur: 120, aud: aud };
    var sim = simulate(date, existing.concat([cand]), weather);
    var g = grade(sim.peak);

    $("simPct").textContent = sim.peak;
    var sg = $("simGrade"); sg.className = "grade g-" + g.i; sg.textContent = g.t;
    $("simWindow").textContent = sim.window ? hhmm(sim.window[0]) + "~" + hhmm(sim.window[1]) : "없음";
    $("simOver").textContent = sim.over > 0 ? num(sim.over) + "대" : "없음";
    $("simExisting").textContent = existing.length ? existing.length + "건 (" + existing.map(function (e) { return e.start; }).join(", ") + ")" : "없음";
    $("simChart").innerHTML = chartSVG(sim);

    // 대체 슬롯: 같은 날 다른 시각 + 전후 3일 같은 시각
    var cands = [];
    for (var m = 11 * 60; m <= 21 * 60; m += 60) {
      var s = hhmm(m);
      if (s === start) continue;
      cands.push({ date: date, start: s, venue: venue });
    }
    [-3, -2, -1, 1, 2, 3].forEach(function (d) {
      var dt = new Date(date + "T00:00:00");
      dt.setDate(dt.getDate() + d);
      var ds = dt.getFullYear() + "-" + pad(dt.getMonth() + 1) + "-" + pad(dt.getDate());
      cands.push({ date: ds, start: start, venue: venue });
    });
    var scored = cands.map(function (c) {
      var ex = eventsOn(c.date).filter(function (e) { return !(e.venue === c.venue && e.start === c.start); });
      var s2 = simulate(c.date, ex.concat([{ date: c.date, start: c.start, venue: c.venue, dur: 120, aud: aud }]), weather);
      return { c: c, peak: s2.peak, g: grade(s2.peak) };
    }).sort(function (a, b) { return a.peak - b.peak; }).slice(0, 4);

    $("slotList").innerHTML = scored.map(function (s, i) {
      var d = new Date(s.c.date + "T00:00:00");
      var dowTxt = "일월화수목금토"[d.getDay()];
      return '<li><span class="rank">' + (i + 1) + '</span><span class="slot-main"><b>' +
        s.c.date.slice(5).replace("-", "/") + "(" + dowTxt + ") " + s.c.start + "</b><span>" +
        (s.c.date === date ? "같은 날 시각 변경" : "날짜 변경") + " · 예상 최대 " + s.peak + "%</span></span>" +
        '<span class="pct grade g-' + s.g.i + '">' + s.g.t + "</span></li>";
    }).join("");

    var simExistingOnly = simulate(date, existing, weather);
    var k = 0, bestPct = -1;
    sim.series.forEach(function (r, i) { if (r.pct > bestPct) { bestPct = r.pct; k = i; } });
    var peakBase = sim.series[k].base;
    var existEv = simExistingOnly.series[k] ? simExistingOnly.series[k].ev : 0;
    var newEv = Math.max(0, sim.series[k].ev - existEv);
    var rows = [
      ["기준선 최대 수요(비공연)", num(Math.round(peakBase * CAP / 100)) + "대", (peakBase).toFixed(1) + "%"],
      ["기존 공연 " + existing.length + "건", num(Math.round(existEv)) + "대", "+" + (existEv / CAP * 100).toFixed(1) + "%p"],
      ["신규 행사 유입", num(Math.round(newEv)) + "대", "+" + (newEv / CAP * 100).toFixed(1) + "%p"],
      ["합계(최대 시점)", num(Math.round(peakBase * CAP / 100 + sim.series[k].ev)) + "대", sim.peak + "%"],
      ["주차면 대비 초과", sim.over > 0 ? num(sim.over) + "대" : "0대", sim.over > 0 ? "수용 초과" : "수용 범위"]
    ];
    $("calcTable").innerHTML = "<thead><tr><th>구분</th><th>값</th><th style='text-align:right'>이용률</th></tr></thead><tbody>" +
      rows.map(function (r) { return "<tr><td>" + r[0] + "</td><td>" + r[1] + "</td><td>" + r[2] + "</td></tr>"; }).join("") + "</tbody>";
  }

  /* ---------- 캘린더 ---------- */
  var calSel = null;
  function renderCalendar() {
    var y = 2026, mo = 12;
    var first = new Date(y, mo - 1, 1);
    var startDow = (first.getDay() + 6) % 7; // 월요일 시작
    var days = new Date(y, mo, 0).getDate();
    var html = ["월", "화", "수", "목", "금", "토", "일"].map(function (d) { return '<div class="dow">' + d + "</div>"; }).join("");
    for (var i = 0; i < startDow; i++) html += '<div class="cell empty"></div>';
    for (var d = 1; d <= days; d++) {
      var ds = y + "-" + pad(mo) + "-" + pad(d);
      var evs = eventsOn(ds);
      var sim = simulate(ds, evs, "clear");
      var g = grade(sim.peak);
      html += '<button type="button" class="cell lv' + g.i + (calSel === ds ? " is-sel" : "") + '" data-date="' + ds + '">' +
        '<span class="d">' + d + "</span><span class=\"p\">" + sim.peak + "%</span>" +
        (evs.length ? '<span class="e">' + evs.length + "건 · " + evs[0].start + "</span>" : '<span class="e">공연 없음</span>') +
        "</button>";
    }
    $("calendar").innerHTML = html;
    Array.prototype.forEach.call($("calendar").querySelectorAll(".cell[data-date]"), function (b) {
      b.addEventListener("click", function () { calSel = b.dataset.date; renderCalendar(); renderCalDetail(); });
    });
  }

  function renderCalDetail() {
    if (!calSel) return;
    var evs = eventsOn(calSel);
    var sim = simulate(calSel, evs, "clear");
    var g = grade(sim.peak);
    var d = new Date(calSel + "T00:00:00");
    var dowTxt = "일월화수목금토"[d.getDay()];
    var rows = evs.length ? '<ul class="alt">' + evs.map(function (e) {
      return "<li><b>" + e.start + "</b> · " + e.venue + " · " + e.title + "</li>";
    }).join("") + "</ul>" : "<p class=\"muted\">등록된 공연이 없습니다. 대관·행사 일정을 잡기에 가장 여유로운 날입니다.</p>";
    $("calDetail").innerHTML = "<h3>" + calSel.slice(5).replace("-", "/") + "(" + dowTxt + ") 예상 최대 " +
      '<span class="grade g-' + g.i + '" style="margin-left:6px">' + g.t + " " + sim.peak + "%</span></h3>" +
      (sim.window ? '<p class="muted small" style="margin:8px 0 12px">만차 예상 ' + hhmm(sim.window[0]) + "~" + hhmm(sim.window[1]) + "</p>" : '<p class="muted small" style="margin:8px 0 12px">만차 예상 구간 없음</p>') +
      rows;
  }

  /* ---------- init ---------- */
  function init() {
    $("liveParking").textContent = num(D.live.parking);
    $("dataTs").textContent = D.generatedAt;

    Array.prototype.forEach.call(document.querySelectorAll(".tab"), function (t) {
      t.addEventListener("click", function () {
        Array.prototype.forEach.call(document.querySelectorAll(".tab"), function (x) { x.classList.remove("is-active"); });
        t.classList.add("is-active");
        ["visitor", "sim", "cal", "about"].forEach(function (k) {
          $("tab-" + k).hidden = (k !== t.dataset.tab);
        });
        if (t.dataset.tab === "cal") { renderCalendar(); renderCalDetail(); }
        if (t.dataset.tab === "sim") renderSim();
      });
    });

    fillEventSelect();
    (function pickDefault() {
      var list = uniqueInstances();
      if (!list.length) return;
      var firstDate = list[0].date;
      var best = list.filter(function (e) { return e.date === firstDate; })
        .sort(function (a, b) { return VENUES[b.venue].cap - VENUES[a.venue].cap; })[0];
      if (best) $("eventSelect").value = eventKey(best);
    })();
    $("eventSelect").addEventListener("change", renderVisitor);
    renderVisitor();

    initSim();
    ["simDate", "simVenue", "simStart", "simAud", "simWeather"].forEach(function (id) {
      $(id).addEventListener("input", renderSim);
      $(id).addEventListener("change", renderSim);
    });
    renderSim();

    $("subscribeBtn").addEventListener("click", function () {
      this.classList.add("is-done");
      this.textContent = "알림 예약됨 · 3일 전부터 안내합니다 (데모)";
      showToast("알림을 예약했습니다. 실제 서비스에서는 카카오 알림톡·앱 푸시로 발송됩니다. (데모)");
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
