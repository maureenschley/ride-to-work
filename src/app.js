(function () {
  'use strict';

  var root = document.getElementById('app');
  function renderError(msg) {
    root.textContent = '';
    var p = document.createElement('p');
    p.className = 'error';
    p.textContent = 'Live query unavailable: ' + msg;
    root.appendChild(p);
  }

  /* ---------------------------------------------------------------- helpers */
  var NS = 'http://www.w3.org/2000/svg';
  var C = {
    ink: '#1d2b2f', muted: '#6a685c', grid: '#e4dccb', paper: '#f4eee0', card: '#fffaf0',
    purple: '#8a5a9e', green: '#17785a', greenDk: '#0f5a43', greenLt: '#e3eedf', orange: '#d9622b', blue: '#2f6f95', gray: '#b3ab98',
    winter: '#5f86a0', spring: '#7aa95c', summer: '#e8a33d', fall: '#c4533a'
  };
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var MONTHS_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) { e.className = cls; }
    if (text != null) { e.textContent = text; }
    return e;
  }
  function sv(tag, attrs, text) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) { if (Object.prototype.hasOwnProperty.call(attrs, k)) { e.setAttribute(k, attrs[k]); } }
    if (text != null) { e.textContent = text; }
    return e;
  }
  function niceTicks(max) {
    var raw = max / 4, mag = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), st = mag;
    [1, 2, 5, 10].forEach(function (k) { if (st === mag && raw <= k * mag) { st = k * mag; } });
    var t = []; for (var v = 0; v <= max; v += st) { t.push(v); }
    return t;
  }
  function lin(d0, d1, r0, r1) { return function (v) { return r0 + (v - d0) / (d1 - d0) * (r1 - r0); }; }
  function n0(v) { return Math.round(v).toLocaleString('en-US'); }
  function n1(v) { return (Math.round(v * 10) / 10).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }); }
  function sum(a, f) { var s = 0; a.forEach(function (r) { s += f(r); }); return s; }
  function avg(a, f) { return a.length ? sum(a, f) / a.length : 0; }
  function monthYear(d) { return MONTHS[d.getMonth()] + ' ' + d.getFullYear(); }
  function lerpColor(a, b, t) {
    function p(h) { return [parseInt(h.substr(1, 2), 16), parseInt(h.substr(3, 2), 16), parseInt(h.substr(5, 2), 16)]; }
    var x = p(a), y = p(b), o = [];
    for (var i = 0; i < 3; i++) { o.push(Math.round(x[i] + (y[i] - x[i]) * t)); }
    return 'rgb(' + o.join(',') + ')';
  }
  function svgBase(W, H, label) {
    return sv('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': label, 'class': 'chart' });
  }
  function txt(parent, x, y, s, o) {
    o = o || {};
    parent.appendChild(sv('text', {
      x: x, y: y, 'text-anchor': o.anchor || 'start', 'font-size': o.size || 12,
      fill: o.fill || C.muted, 'font-weight': o.weight || 400, 'font-family': o.serif ? 'Georgia, serif' : 'inherit'
    }, s));
  }
  function line(parent, x1, y1, x2, y2, color, w, dash) {
    var a = { x1: x1, y1: y1, x2: x2, y2: y2, stroke: color, 'stroke-width': w || 1 };
    if (dash) { a['stroke-dasharray'] = dash; }
    parent.appendChild(sv('line', a));
  }
  function chartCard(title, sub, node, note, wide) {
    var c = el('section', 'card' + (wide ? ' wide' : ''));
    c.appendChild(el('h3', 'card-title', title));
    if (sub) { c.appendChild(el('p', 'card-sub', sub)); }
    c.appendChild(node);
    if (note) { c.appendChild(el('p', 'card-note', note)); }
    return c;
  }
  function stat(value, label, sub, color) {
    var s = el('div', 'stat');
    var v = el('div', 'stat-v', value);
    if (color) { v.style.color = color; }
    s.appendChild(v);
    s.appendChild(el('div', 'stat-l', label));
    if (sub) { s.appendChild(el('div', 'stat-s', sub)); }
    return s;
  }
  function legend(items) {
    var l = el('div', 'legend');
    items.forEach(function (it) {
      var s = el('span', 'lg');
      var sw = el('i', 'sw'); sw.style.background = it[1];
      s.appendChild(sw); s.appendChild(document.createTextNode(it[0]));
      l.appendChild(s);
    });
    return l;
  }

  /* ---------------------------------------------------------------- data */
  function prepare(data) {
    var rows = [];
    data.forEach(function (d) {
      var n = Math.max(1, Math.round(Number(d['Rides']) || 1));
      var ds = String(d['Date']).slice(0, 10).split('-');
      for (var i = 0; i < n; i++) {
        rows.push({
          date: new Date(+ds[0], +ds[1] - 1, +ds[2]), y: +d['Year'], m: +d['Month'], type: d['Ride Type'],
          commute: +d['Is Commute'] === 1, mi: +d['Miles'], min: +d['Minutes'], mph: +d['Mph'],
          ok: +d['Speed Valid'] === 1, bike: d['Bike'], era: d['Era'], season: d['Season'],
          wd: d['Weekday'], wdn: +d['Weekday Num'], ap: d['Am Pm']
        });
      }
    });
    rows.sort(function (a, b) { return a.date - b.date; });
    return rows;
  }

  /* ---------------------------------------------------------------- charts */
  function yearStack(rows, years) {
    var W = 640, H = 330, L = 44, B = 36, T = 40, R = 12;
    var svg = svgBase(W, H, 'Rides per year, split into commute, recreation and trail, and errands and transit');
    var cats = [
      ['Commute', C.green, function (r) { return r.commute; }],
      ['Recreation & trail', C.blue, function (r) { return r.type === 'REC' || r.type === 'MTB'; }],
      ['Errands & transit', C.gray, function (r) { return r.type === 'ERR' || r.type === 'TRA' || r.type === 'TMT'; }]
    ];
    var tot = years.map(function (y) { return rows.filter(function (r) { return r.y === y; }).length; });
    var max = Math.max.apply(null, tot) * 1.08;
    var Y = lin(0, max, H - B, T), bw = (W - L - R) / years.length * 0.58, step = (W - L - R) / years.length;
    [0, 50, 100, 150, 200].forEach(function (g) {
      if (g > max) { return; }
      line(svg, L, Y(g), W - R, Y(g), C.grid, 1);
      txt(svg, L - 8, Y(g) + 4, g, { anchor: 'end', size: 11 });
    });
    years.forEach(function (yr, i) {
      var x = L + step * i + (step - bw) / 2, base = 0;
      cats.forEach(function (c) {
        var v = rows.filter(function (r) { return r.y === yr && c[2](r); }).length;
        if (!v) { return; }
        var y0 = Y(base + v), h = Y(base) - y0;
        svg.appendChild(sv('rect', { x: x, y: y0, width: bw, height: h, fill: c[1], rx: 2, 'class': 'bar' }));
        if (h > 17) { txt(svg, x + bw / 2, y0 + h / 2 + 4, v, { anchor: 'middle', size: 12, fill: c[1] === C.gray ? C.ink : '#fff', weight: 700 }); }
        base += v;
      });
      txt(svg, x + bw / 2, Y(tot[i]) - 8, tot[i] + ' rides', { anchor: 'middle', size: 12, fill: C.ink, weight: 700 });
      txt(svg, x + bw / 2, H - 12, yr, { anchor: 'middle', size: 13, fill: C.ink, weight: 600 });
    });
    return svg;
  }

  function monthGrid(commuteRows, years, newJob, hiColor, caption) {
    hiColor = hiColor || C.greenDk;
    var W = 640, L = 52, T = 30, cw = (W - L - 8) / 12, ch = 44, H = T + ch * years.length + 30;
    var svg = svgBase(W, H, 'Commute rides per month, by year, as a heat grid');
    var counts = {}, max = 0;
    commuteRows.forEach(function (r) { var k = r.y + '-' + r.m; counts[k] = (counts[k] || 0) + 1; if (counts[k] > max) { max = counts[k]; } });
    MONTHS.forEach(function (mn, i) { txt(svg, L + cw * i + cw / 2, T - 10, mn, { anchor: 'middle', size: 11 }); });
    years.forEach(function (yr, j) {
      txt(svg, L - 10, T + ch * j + ch / 2 + 5, yr, { anchor: 'end', size: 13, fill: C.ink, weight: 600 });
      for (var m = 1; m <= 12; m++) {
        var v = counts[yr + '-' + m] || 0, x = L + cw * (m - 1), y = T + ch * j;
        var fill = v ? lerpColor(hiColor === C.greenDk ? '#d6e7d0' : '#d9e6ee', hiColor, Math.min(1, v / max)) : '#efe8d8';
        svg.appendChild(sv('rect', { x: x + 2, y: y + 2, width: cw - 4, height: ch - 4, rx: 4, fill: fill }));
        txt(svg, x + cw / 2, y + ch / 2 + 5, v ? v : '', { anchor: 'middle', size: 13, fill: v / max > 0.5 ? '#fff' : C.ink, weight: 700 });
        if (yr === newJob.getFullYear() && m === newJob.getMonth() + 1) {
          svg.appendChild(sv('rect', { x: x + 1, y: y + 1, width: cw - 2, height: ch - 2, rx: 5, fill: 'none', stroke: C.orange, 'stroke-width': 3 }));
        }
      }
    });
    txt(svg, L, H - 8, caption || ('Orange outline = first month at the new job (' + monthYear(newJob) + ').  Blank = no commute rides logged.'), { size: 11 });
    return svg;
  }

  function minutesScatter(gtw, firstEbike, newJob) {
    var W = 640, H = 340, L = 44, B = 34, T = 34, R = 14;
    var svg = svgBase(W, H, 'Minutes to get to work, every ride, colored by whether it was on an e-bike');
    var d0 = new Date(2022, 3, 1), d1 = new Date(2026, 0, 1), X = lin(d0, d1, L, W - R), Y = lin(30, 60, H - B, T);
    [30, 40, 50, 60].forEach(function (g) { line(svg, L, Y(g), W - R, Y(g), C.grid, 1); txt(svg, L - 8, Y(g) + 4, g + '', { anchor: 'end', size: 11 }); });
    [2022, 2023, 2024, 2025].forEach(function (yr) {
      var x = X(new Date(yr, 0, 1));
      if (x >= L) { line(svg, x, T, x, H - B, C.grid, 1); }
      txt(svg, Math.max(L, x) + 4, H - 12, yr, { size: 12, fill: C.ink, weight: 600 });
    });
    txt(svg, L, T - 16, 'minutes, one dot per trip to work (axis starts at 30)', { size: 11 });
    gtw.forEach(function (r) {
      svg.appendChild(sv('circle', { cx: X(r.date), cy: Y(r.min), r: 3.6, fill: r.bike === 'E-bike' ? C.green : C.orange, 'fill-opacity': 0.78 }));
    });
    if (firstEbike) {
      var xe = X(firstEbike);
      line(svg, xe, T, xe, H - B, C.ink, 1, '4 4');
      txt(svg, xe - 6, H - B - 22, 'E-bike arrives', { anchor: 'end', size: 11, fill: C.ink, weight: 700 });
      txt(svg, xe - 6, H - B - 9, monthYear(firstEbike), { anchor: 'end', size: 11 });
    }
    var xn = X(newJob);
    line(svg, xn, T, xn, H - B, C.orange, 1.5, '4 4');
    txt(svg, xn + 6, H - B - 22, 'New job', { size: 11, fill: C.orange, weight: 700 });
    txt(svg, xn + 6, H - B - 9, monthYear(newJob), { size: 11 });
    return svg;
  }

  function simpleBars(items, opt) {
    opt = opt || {};
    var W = 640, H = opt.H || 280, L = 40, B = 40, T = 32, R = 12;
    var svg = svgBase(W, H, opt.label || 'Bar chart');
    var max = opt.max || Math.max.apply(null, items.map(function (i) { return i.v; })) * 1.15;
    var Y = lin(0, max, H - B, T), step = (W - L - R) / items.length, bw = Math.min(70, step * 0.62);
    var ticks = opt.ticks || niceTicks(max);
    ticks.forEach(function (g) {
      line(svg, L, Y(g), W - R, Y(g), g === 0 ? C.ink : C.grid, g === 0 ? 1.2 : 1);
      txt(svg, L - 8, Y(g) + 4, (opt.axisFmt || n0)(g), { anchor: 'end', size: 11 });
    });
    items.forEach(function (it, i) {
      var x = L + step * i + (step - bw) / 2;
      svg.appendChild(sv('rect', { x: x, y: Y(it.v), width: bw, height: Y(0) - Y(it.v), fill: it.color, rx: 3, 'class': 'bar' }));
      txt(svg, x + bw / 2, Y(it.v) - 7, (opt.fmt || n0)(it.v), { anchor: 'middle', size: 13, fill: C.ink, weight: 700 });
      txt(svg, x + bw / 2, H - 20, it.label, { anchor: 'middle', size: 12, fill: C.ink, weight: 600 });
      if (it.sub) { txt(svg, x + bw / 2, H - 6, it.sub, { anchor: 'middle', size: 10.5 }); }
    });
    if (opt.axisTitle) { txt(svg, L, T - 14, opt.axisTitle, { size: 11 }); }
    return svg;
  }

  function cumulative(cm, newJob) {
    var W = 640, H = 340, L = 52, B = 34, T = 34, R = 20;
    var svg = svgBase(W, H, 'Cumulative commute miles over time');
    var d0 = new Date(2022, 3, 1), d1 = new Date(2026, 0, 1), X = lin(d0, d1, L, W - R);
    var total = sum(cm, function (r) { return r.mi; }), max = Math.ceil(total / 1000) * 1000 + 200, Y = lin(0, max, H - B, T);
    for (var g = 0; g <= max; g += 1000) {
      line(svg, L, Y(g), W - R, Y(g), g === 0 ? C.ink : C.grid, g === 0 ? 1.2 : 1);
      txt(svg, L - 8, Y(g) + 4, n0(g), { anchor: 'end', size: 11 });
    }
    [2022, 2023, 2024, 2025].forEach(function (yr) {
      var x = X(new Date(yr, 0, 1));
      if (x >= L) { line(svg, x, T, x, H - B, C.grid, 1); }
      txt(svg, Math.max(L, x) + 4, H - 12, yr, { size: 12, fill: C.ink, weight: 600 });
    });
    var pts = [[X(cm[0].date), Y(0)]], cum = 0, miles = {};
    cm.forEach(function (r) {
      pts.push([X(r.date), Y(cum)]);
      cum += r.mi;
      pts.push([X(r.date), Y(cum)]);
      [1000, 2000, 3000].forEach(function (m) { if (!miles[m] && cum >= m) { miles[m] = r.date; } });
    });
    pts.push([X(d1), Y(cum)]);
    var path = pts.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' ');
    svg.appendChild(sv('path', { d: path + ' L' + X(d1).toFixed(1) + ' ' + Y(0) + ' L' + pts[0][0].toFixed(1) + ' ' + Y(0) + ' Z', fill: C.green, 'fill-opacity': 0.14, 'class': 'fade' }));
    svg.appendChild(sv('path', { d: path, fill: 'none', stroke: C.green, 'stroke-width': 3, 'stroke-linejoin': 'round', 'class': 'draw' }));
    [1000, 2000, 3000].forEach(function (m) {
      if (!miles[m]) { return; }
      var x = X(miles[m]), y = Y(m);
      svg.appendChild(sv('circle', { cx: x, cy: y, r: 5.5, fill: '#fff', stroke: C.green, 'stroke-width': 3 }));
      txt(svg, x - 10, y - 8, n0(m) + ' mi · ' + monthYear(miles[m]), { anchor: 'end', size: 11.5, fill: C.ink, weight: 700 });
    });
    var xn = X(newJob);
    line(svg, xn, T, xn, H - B, C.orange, 1.5, '4 4');
    txt(svg, xn + 6, H - B - 8, 'New job', { size: 11, fill: C.orange, weight: 700 });
    txt(svg, W - R, Y(cum) - 10, n0(cum) + ' mi', { anchor: 'end', size: 14, fill: C.greenDk, weight: 700 });
    txt(svg, L, T - 16, 'cumulative commute miles', { size: 11 });
    return svg;
  }

  function monthMiles(rows) {
    var W = 640, H = 300, L = 44, B = 36, T = 30, R = 10;
    var svg = svgBase(W, H, 'Total miles ridden in each month of the year across all four years');
    var by = []; for (var m = 1; m <= 12; m++) { by.push(sum(rows.filter(function (r) { return r.m === m; }), function (r) { return r.mi; })); }
    var max = Math.max.apply(null, by) * 1.12, Y = lin(0, max, H - B, T), step = (W - L - R) / 12, bw = step * 0.7;
    [0, 250, 500, 750, 1000].forEach(function (g) {
      if (g > max) { return; }
      line(svg, L, Y(g), W - R, Y(g), g === 0 ? C.ink : C.grid, g === 0 ? 1.2 : 1);
      txt(svg, L - 8, Y(g) + 4, n0(g), { anchor: 'end', size: 11 });
    });
    function seasonOf(m) { return (m === 12 || m <= 2) ? C.winter : m <= 5 ? C.spring : m <= 8 ? C.summer : C.fall; }
    by.forEach(function (v, i) {
      var x = L + step * i + (step - bw) / 2;
      svg.appendChild(sv('rect', { x: x, y: Y(v), width: bw, height: Y(0) - Y(v), fill: seasonOf(i + 1), rx: 2, 'class': 'bar' }));
      if (v > 0) { txt(svg, x + bw / 2, Y(v) - 6, n0(v), { anchor: 'middle', size: 11, fill: C.ink, weight: 700 }); }
      txt(svg, x + bw / 2, H - 16, MONTHS[i], { anchor: 'middle', size: 11.5, fill: C.ink });
    });
    txt(svg, L, T - 14, 'total miles, all rides, 2022–2025 combined', { size: 11 });
    return { svg: svg, by: by };
  }

  function monthMinutes(gtwE) {
    var W = 640, H = 316, L = 44, B = 52, T = 34, R = 14;
    var svg = svgBase(W, H, 'Average minutes to work by month of year, e-bike rides only');
    var by = {};
    gtwE.forEach(function (r) { (by[r.m] = by[r.m] || []).push(r.min); });
    var Y = lin(34, 50, H - B, T), step = (W - L - R) / 12;
    [34, 38, 42, 46, 50].forEach(function (g) { line(svg, L, Y(g), W - R, Y(g), C.grid, 1); txt(svg, L - 8, Y(g) + 4, g + '', { anchor: 'end', size: 11 }); });
    for (var m = 1; m <= 12; m++) { txt(svg, L + step * (m - 1) + step / 2, H - 30, MONTHS[m - 1], { anchor: 'middle', size: 11.5, fill: C.ink }); }
    var pts = [];
    for (var k = 1; k <= 12; k++) {
      if (by[k] && by[k].length >= 1) {
        var a = by[k].reduce(function (s, v) { return s + v; }, 0) / by[k].length;
        pts.push({ m: k, v: a, n: by[k].length, x: L + step * (k - 1) + step / 2, y: Y(a) });
      }
    }
    svg.appendChild(sv('path', { d: pts.map(function (p, i) { return (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1); }).join(' '), fill: 'none', stroke: C.green, 'stroke-width': 2.5, 'class': 'draw' }));
    pts.forEach(function (p) {
      var thin = p.n < 5;
      svg.appendChild(sv('circle', { cx: p.x, cy: p.y, r: 6, fill: thin ? '#fff' : C.green, stroke: C.green, 'stroke-width': 2.5 }));
      txt(svg, p.x, p.y - 13, Math.round(p.v) + '', { anchor: 'middle', size: 12, fill: C.ink, weight: 700 });
      txt(svg, p.x, H - 14, 'n=' + p.n, { anchor: 'middle', size: 9.5 });
    });
    txt(svg, L, T - 16, 'avg minutes to work, e-bike trips, 2024–2025 (axis starts at 34)', { size: 11 });
    return svg;
  }

  /* ---------------------------------------------------------------- panels */
  function buildModel(rows) {
    var m = {};
    m.rows = rows;
    m.years = [2022, 2023, 2024, 2025];
    m.cm = rows.filter(function (r) { return r.commute; });
    m.gtw = rows.filter(function (r) { return r.type === 'GTW' && r.ok; });
    m.newJob = new Date(2025, 4, 1);
    m.byYear = {};
    m.years.forEach(function (y) { m.byYear[y] = m.cm.filter(function (r) { return r.y === y; }); });
    var eb = m.gtw.filter(function (r) { return r.bike === 'E-bike'; });
    m.firstEbike = eb.length ? eb[0].date : null;
    var matched = m.gtw.filter(function (r) { return r.y >= 2024 && r.mi >= 8.9 && r.mi <= 9.6; });
    var mE = matched.filter(function (r) { return r.bike === 'E-bike'; }), mN = matched.filter(function (r) { return r.bike !== 'E-bike'; });
    m.ebikeMin = avg(mE, function (r) { return r.min; });
    m.noEbikeMin = avg(mN, function (r) { return r.min; });
    m.ebikeMph = avg(mE, function (r) { return r.mph; });
    m.noEbikeMph = avg(mN, function (r) { return r.mph; });
    m.mE = mE.length; m.mN = mN.length;
    m.mphYear = {}; m.minYear = {};
    m.years.forEach(function (y) {
      var g = m.gtw.filter(function (r) { return r.y === y; });
      m.mphYear[y] = avg(g, function (r) { return r.mph; });
      m.minYear[y] = avg(g, function (r) { return r.min; });
    });
    return m;
  }

  function panelShift(m) {
    var p = el('div', 'panel');
    var c22 = m.byYear[2022].length, c25 = m.byYear[2025].length;
    p.appendChild(headline('1 · The shift', 'Commute rides went from ' + c22 + ' a year to ' + c25 + ' in four years.',
      'The new job in May 2025 didn’t just add rides. It turned riding into the default way to get to work.'));
    var tiles = el('div', 'stats');
    tiles.appendChild(stat((c25 / c22).toFixed(1) + '×', 'more commute rides', 'in 2025 than in 2022 (' + c22 + ' → ' + c25 + ')', C.green));
    function mn(y) { return m.byYear[y].filter(function (r) { return r.m >= 5 && r.m <= 11; }).length; }
    tiles.appendChild(stat(mn(2025) + ' vs ' + mn(2024), 'May–Nov commute rides', '2025 vs 2024, same months', C.green));
    var share = m.byYear[2025].length / m.rows.filter(function (r) { return r.y === 2025; }).length;
    tiles.appendChild(stat(Math.round(share * 100) + '%', 'of 2025 rides were commutes', 'up from ' + Math.round(m.byYear[2022].length / m.rows.filter(function (r) { return r.y === 2022; }).length * 100) + '% in 2022', C.ink));
    p.appendChild(tiles);
    var grid = el('div', 'grid');
    var s1 = el('div'); s1.appendChild(legend([['Commute', C.green], ['Recreation & trail', C.blue], ['Errands & transit', C.gray]])); s1.appendChild(yearStack(m.rows, m.years));
    grid.appendChild(chartCard('Every year, more of the riding is a commute', 'Rides logged per year by purpose. Tracking began April 2022.', s1,
      'Mountain biking fell from ' + m.rows.filter(function (r) { return r.y === 2022 && r.type === 'MTB'; }).length + ' rides (2022) to ' + m.rows.filter(function (r) { return r.y === 2025 && r.type === 'MTB'; }).length + ' (2025) as commuting took over the calendar. See tab 5.'));
    grid.appendChild(chartCard('Where the new job shows up', 'Commute rides per month. Darker green = more rides.', monthGrid(m.cm, m.years, m.newJob),
      'Read across a row to see a riding season; read down a column to compare the same month across years.'));
    p.appendChild(grid);
    return p;
  }

  function panelCommute(m) {
    var p = el('div', 'panel');
    var saved = m.noEbikeMin - m.ebikeMin;
    p.appendChild(headline('2 · The commute', 'The e-bike gave back about ' + n1(saved) + ' minutes each way.',
      'On the same ~9-mile route, trips on the e-bike were faster. The ride to work is now one of the most predictable parts of the day.'));
    var tiles = el('div', 'stats');
    tiles.appendChild(stat(n1(saved) + ' min', 'saved per trip to work', 'e-bike ' + n1(m.ebikeMin) + ' vs ' + n1(m.noEbikeMin) + ' min on 9-mile trips (n=' + m.mE + ' vs ' + m.mN + ')', C.green));
    tiles.appendChild(stat(n1(m.mphYear[2022]) + ' → ' + n1(m.mphYear[2025]), 'average mph to work', '2022 vs 2025', C.green));
    var all = m.gtw.filter(function (r) { return r.y === 2025; });
    var mu = avg(all, function (r) { return r.min; });
    var sd = Math.sqrt(avg(all, function (r) { return Math.pow(r.min - mu, 2); }));
    tiles.appendChild(stat('±' + n1(sd) + ' min', 'trip-time variation in 2025', 'average trip: ' + n1(mu) + ' min (n=' + all.length + ')', C.ink));
    p.appendChild(tiles);
    var grid = el('div', 'grid');
    var s1 = el('div'); s1.appendChild(legend([['E-bike', C.green], ['Non e-bike', C.orange]])); s1.appendChild(minutesScatter(m.gtw, m.firstEbike, m.newJob));
    grid.appendChild(chartCard('Every trip to work, 2022–2025', 'Each dot is one morning ride. Lower is faster.', s1,
      'Orange dots (no e-bike) mostly sit at 40–55 minutes; green dots mostly at 35–45. The shorter route length (about 9 miles vs 10.5+) also helped, and began before the new job.', true));
    var items = m.years.map(function (y) { return { label: '' + y, v: m.mphYear[y], color: y >= 2024 ? C.green : C.gray, sub: m.gtw.filter(function (r) { return r.y === y; }).length + ' trips' }; });
    grid.appendChild(chartCard('Average speed to work', 'Miles per hour, valid trips only.', simpleBars(items, { max: 18, ticks: [0, 6, 12, 18], fmt: n1, label: 'Average speed to work by year', axisTitle: 'mph' }),
      'Bars start at zero. The step up comes in 2024, the first year with the e-bike.'));
    var wd = [1, 2, 3, 4, 5].map(function (d) {
      var names = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
      return { label: names[d], v: m.cm.filter(function (r) { return r.type === 'GTW' && r.wdn === d; }).length, color: C.green };
    });
    grid.appendChild(chartCard('Which days it happens', 'Trips to work by weekday, all years.', simpleBars(wd, { label: 'Trips to work by weekday', axisTitle: 'trips' }),
      'Tuesday through Thursday carry the commute; Mondays and especially Fridays are lighter.'));
    p.appendChild(grid);
    return p;
  }

  function panelImpact(m) {
    var p = el('div', 'panel');
    var miles = sum(m.cm, function (r) { return r.mi; });
    var hours = sum(m.cm, function (r) { return r.min; }) / 60;
    var kg = miles * 0.404;
    var tons = kg / 907.185;
    var milestone = '', run = 0;
    m.cm.forEach(function (r) { run += r.mi; if (!milestone && run >= 1000) { milestone = monthYear(r.date); } });
    p.appendChild(headline('3 · The impact', n0(miles) + ' miles commuted by bike.',
      'Each of these ' + n0(m.cm.length) + ' commute rides is a car trip that never happened. Miles that add up to roughly a drive from New York to Los Angeles.'));
    var tiles = el('div', 'stats');
    tiles.appendChild(stat(n0(miles), 'commute miles by bike', n0(hours) + ' hours in the saddle', C.green));
    tiles.appendChild(stat(n1(tons) + ' tons', 'CO₂ not emitted', '≈ ' + n0(kg) + ' kg, at 404 g per car-mile (EPA average)', C.green));
    tiles.appendChild(stat(n0(m.cm.length), 'car trips replaced', 'one per commute ride', C.ink));
    p.appendChild(tiles);
    var grid = el('div', 'grid');
    grid.appendChild(chartCard('The odometer of a commuter', 'Cumulative commute miles. Flat stretches are winter.', cumulative(m.cm, m.newJob),
      'The first 1,000 commute miles took until ' + milestone + '. 2025 alone added ' + n0(sum(m.byYear[2025], function (r) { return r.mi; })) + '.', true));
    var items = m.years.map(function (y) { return { label: '' + y, v: sum(m.byYear[y], function (r) { return r.mi; }), color: y === 2025 ? C.green : C.gray, sub: m.byYear[y].length + ' rides' }; });
    var early = sum(m.byYear[2022], function (r) { return r.mi; }) + sum(m.byYear[2023], function (r) { return r.mi; });
    grid.appendChild(chartCard('Commute miles per year', 'Going-to-work plus coming-from-work.', simpleBars(items, { label: 'Commute miles per year', axisTitle: 'miles' }),
      '2025 added more commute miles than 2022 and 2023 combined (' + n0(early) + ').'));
    var box = el('section', 'card note-card');
    box.appendChild(el('h3', 'card-title', 'How the CO₂ figure is built'));
    var ul = el('ul', 'method');
    ['Commute miles × 0.404 kg CO₂ per mile (EPA average passenger car, tailpipe).',
      'Assumes every commute mile would otherwise have been driven alone.',
      'Not netted: e-bike electricity (small) and the manufacturing of either vehicle.',
      'Non-commute rides are excluded, so the figure leans conservative.'].forEach(function (t) { ul.appendChild(el('li', null, t)); });
    box.appendChild(ul);
    grid.appendChild(box);
    p.appendChild(grid);
    return p;
  }

  function panelSeasons(m) {
    var p = el('div', 'panel');
    var mm = monthMiles(m.rows);
    var tot = mm.by.reduce(function (s, v) { return s + v; }, 0);
    var warm = 0; for (var i = 4; i <= 9; i++) { warm += mm.by[i]; }
    p.appendChild(headline('4 · The seasons', Math.round(warm / tot * 100) + '% of all miles come between May and October.',
      'Summer rides are the baseline. What changes in 2025 is how much of the colder shoulder season gets ridden anyway.'));
    var tiles = el('div', 'stats');
    var long = m.rows.slice().sort(function (a, b) { return b.mi - a.mi; })[0];
    tiles.appendChild(stat(n1(long.mi) + ' mi', 'longest single ride', MONTHS_FULL[long.date.getMonth()] + ' ' + long.date.getDate() + ', ' + long.date.getFullYear() + ' (' + (long.type === 'REC' ? 'recreational' : 'ride') + ')', C.green));
    var fast = m.gtw.slice().sort(function (a, b) { return b.mph - a.mph; })[0];
    tiles.appendChild(stat(n1(fast.mph) + ' mph', 'fastest trip to work', MONTHS_FULL[fast.date.getMonth()] + ' ' + fast.date.getDate() + ', ' + fast.date.getFullYear(), C.green));
    var nov = m.byYear[2025].filter(function (r) { return r.m === 11; }).length;
    tiles.appendChild(stat(nov, 'commute rides in Nov 2025', 'vs ' + m.byYear[2024].filter(function (r) { return r.m === 11; }).length + ' in Nov 2024', C.ink));
    p.appendChild(tiles);
    var grid = el('div', 'grid');
    var s1 = el('div'); s1.appendChild(legend([['Winter', C.winter], ['Spring', C.spring], ['Summer', C.summer], ['Fall', C.fall]])); s1.appendChild(mm.svg);
    grid.appendChild(chartCard('A riding year, month by month', 'Total miles in each calendar month, all four years combined.', s1,
      'Years are stacked into one calendar, so a tall bar means that month was ridden often across the whole data set.'));
    grid.appendChild(chartCard('Cold months are slower', 'Average trip-to-work time by month, e-bike only.', monthMinutes(m.gtw.filter(function (r) { return r.bike === 'E-bike'; })),
      'A pattern, not proof: there is no weather data here. Hollow dots mean fewer than 5 trips, so read them lightly.'));
    p.appendChild(grid);
    return p;
  }

  /* ---------------------------------------------------------------- animation + new views */
  var reduce = false;
  try { reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { reduce = false; }
  var tl = null;
  function stopTimelapse() { if (tl) { tl.stop(); tl = null; } }

  function animateIn(container) {
    if (reduce) { return; }
    var bars = container.querySelectorAll('rect.bar');
    for (var i = 0; i < bars.length; i++) { bars[i].style.animationDelay = (i % 14) * 55 + 'ms'; }
    var paths = container.querySelectorAll('path.draw');
    for (var j = 0; j < paths.length; j++) {
      var len = paths[j].getTotalLength ? paths[j].getTotalLength() : 0;
      if (len) {
        paths[j].style.strokeDasharray = len + ' ' + len;
        paths[j].style.strokeDashoffset = len;
        paths[j].getBoundingClientRect();
        paths[j].style.transition = 'stroke-dashoffset 2.2s cubic-bezier(.3,.6,.3,1) ' + (j * 0.25) + 's';
        paths[j].style.strokeDashoffset = 0;
      }
    }
  }

  var CAT = { commute: C.green, rec: C.blue, mtb: C.purple, util: C.gray };
  function catOf(r) {
    if (r.commute) { return 'commute'; }
    if (r.type === 'REC') { return 'rec'; }
    if (r.type === 'MTB') { return 'mtb'; }
    return 'util';
  }

  function panelTimelapse(m) {
    var p = el('div', 'panel');
    p.appendChild(headline('Time-lapse', 'Watch four years of riding fill in.',
      'Every dot is one logged ride, stacked in the month it happened. Press play and watch the green, the commutes, take over.'));

    var board = el('div', 'board');
    var dateBox = el('div', 'bd bd-date');
    var dateEl = el('div', 'bd-date-v', 'Apr 2022');
    dateBox.appendChild(dateEl);
    dateBox.appendChild(el('div', 'bd-l', 'the playhead'));
    board.appendChild(dateBox);
    function counter(label, color) {
      var b = el('div', 'bd');
      var v = el('div', 'bd-v', '0'); if (color) { v.style.color = color; }
      b.appendChild(v); b.appendChild(el('div', 'bd-l', label));
      board.appendChild(b);
      return v;
    }
    var vRides = counter('rides logged', '#f4eee0');
    var vCommute = counter('commute rides', '#7fd1ae');
    var vMiles = counter('miles ridden', '#f4eee0');
    var vCo2 = counter('kg CO₂ not emitted', '#7fd1ae');
    p.appendChild(board);

    var rows = m.rows;
    var W = 900, L = 30, R = 12, NM = 45, mw = (W - L - R) / NM;
    var tStart = new Date(2022, 3, 1).getTime(), tEnd = new Date(2026, 0, 1).getTime();
    function mIdx(d) { return (d.getFullYear() - 2022) * 12 + d.getMonth() - 3; }
    var slots = {}, maxSlots = 0;
    rows.forEach(function (r) { var k = mIdx(r.date); slots[k] = (slots[k] || 0) + 1; if (slots[k] > maxSlots) { maxSlots = slots[k]; } });
    var rowH = Math.min(9, mw / 2 - 1), H = 56 + Math.ceil(maxSlots / 2) * rowH + 50, baseY = H - 46;
    var svg = svgBase(W, H, 'Time-lapse of every logged ride, stacked by month');
    function xOf(t) {
      var d = new Date(t), dim = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      var f = mIdx(d) + (d.getDate() - 1) / dim;
      return L + Math.max(0, Math.min(NM, f)) * mw;
    }
    var rad = Math.min(mw / 4 - 0.8, rowH / 2 - 0.6);
    // year bands
    [2022, 2023, 2024, 2025].forEach(function (yr, i) {
      var x0 = xOf(Math.max(tStart, new Date(yr, 0, 1).getTime())), x1 = xOf(Math.min(tEnd, new Date(yr + 1, 0, 1).getTime()));
      if (i % 2 === 0) { svg.appendChild(sv('rect', { x: x0, y: 0, width: x1 - x0, height: baseY + 1, fill: '#efe6d3', 'fill-opacity': 0.55 })); }
      txt(svg, (x0 + x1) / 2, H - 22, yr, { anchor: 'middle', size: 14, fill: C.ink, weight: 700 });
    });
    line(svg, L, baseY + 1, W - R, baseY + 1, C.ink, 1.4);
    // event markers
    var ebike = null;
    for (var q = 0; q < rows.length; q++) { if (rows[q].bike === 'E-bike') { ebike = rows[q].date; break; } }
    var events = [];
    if (ebike) { events.push({ t: ebike.getTime(), label: 'E-bike arrives', color: C.ink, big: 'The e-bike arrives. Trips to work get faster.' }); }
    events.push({ t: m.newJob.getTime(), label: 'New job', color: C.orange, big: 'New job. Commuting becomes the default.' });
    events.forEach(function (ev, i) {
      var x = xOf(ev.t);
      line(svg, x, 20, x, baseY, ev.color, 1.2, '3 4');
      txt(svg, x + (i === 0 ? -5 : 5), 14, ev.label, { anchor: i === 0 ? 'end' : 'start', size: 11.5, fill: ev.color, weight: 700 });
    });
    // dots
    var counts = {}, dots = [];
    var cumR = [0], cumC = [0], cumM = [0], cumCM = [0];
    rows.forEach(function (r) {
      var k = mIdx(r.date), s = counts[k] || 0; counts[k] = s + 1;
      var col = s % 2, row = Math.floor(s / 2);
      var cx = L + k * mw + (col + 0.5) * (mw / 2), cy = baseY - (row + 0.5) * rowH - 2;
      var c = sv('circle', { cx: cx.toFixed(1), cy: cy.toFixed(1), r: rad.toFixed(2), fill: CAT[catOf(r)], 'class': 'dot' });
      svg.appendChild(c);
      dots.push({ el: c, t: r.date.getTime() });
      var n = cumR.length - 1;
      cumR.push(cumR[n] + 1); cumC.push(cumC[n] + (r.commute ? 1 : 0)); cumM.push(cumM[n] + r.mi); cumCM.push(cumCM[n] + (r.commute ? r.mi : 0));
    });
    var head = sv('line', { x1: L, y1: 20, x2: L, y2: baseY, stroke: C.ink, 'stroke-width': 2.5, 'stroke-linecap': 'round' });
    svg.appendChild(head);
    var capG = sv('text', { x: W / 2, y: 40, 'text-anchor': 'middle', 'font-size': 17, 'font-weight': 700, fill: C.ink, 'font-family': 'Georgia, serif', opacity: 0, 'class': 'cap', stroke: '#fffaf0', 'stroke-width': 7, 'paint-order': 'stroke', 'stroke-linejoin': 'round' });
    svg.appendChild(capG);
    var handle = sv('circle', { cx: L, cy: 20, r: 10, fill: C.orange, stroke: '#fff', 'stroke-width': 3, 'class': 'handle' });
    svg.appendChild(handle);
    var hit = sv('rect', { x: L - 6, y: 0, width: W - L - R + 12, height: baseY + 4, fill: 'transparent', 'class': 'scrubzone', style: 'touch-action: pan-y' });
    svg.appendChild(hit);

    var wrap = el('section', 'card wide');
    var lg = legend([['Commute', C.green], ['Recreational', C.blue], ['Mountain bike', C.purple], ['Errands & transit', C.gray]]);
    wrap.appendChild(lg);
    wrap.appendChild(svg);

    var ctl = el('div', 'ctl');
    var btn = el('button', 'btn', '⏸ Pause'); btn.type = 'button';
    var rst = el('button', 'btn ghost', '↻ Restart'); rst.type = 'button';
    var slider = document.createElement('input'); slider.type = 'range'; slider.min = '0'; slider.max = '1000'; slider.value = '0'; slider.className = 'scrub';
    slider.setAttribute('aria-label', 'Scrub through time');
    var spd = document.createElement('select'); spd.className = 'spd'; spd.setAttribute('aria-label', 'Playback speed');
    [['1×', 1], ['2×', 2], ['4×', 4]].forEach(function (o) { var op = document.createElement('option'); op.value = o[1]; op.textContent = o[0]; spd.appendChild(op); });
    spd.value = '2';
    ctl.appendChild(btn); ctl.appendChild(rst); ctl.appendChild(slider); ctl.appendChild(spd);
    wrap.appendChild(ctl);
    wrap.appendChild(el('p', 'card-note', 'Each column is one month, April 2022 to December 2025. Dots stack in the order the rides happened. Drag the orange handle (or click anywhere on the chart) to scrub through time.'));
    p.appendChild(wrap);

    var DUR = 40000, tNow = tStart, playing = false, last = 0, raf = 0, idx = 0, speed = 2;
    function bs(t) { var lo = 0, hi = dots.length; while (lo < hi) { var mid = (lo + hi) >> 1; if (dots[mid].t <= t) { lo = mid + 1; } else { hi = mid; } } return lo; }
    function update() {
      var n = bs(tNow);
      if (n !== idx) {
        for (var i = idx; i < n; i++) { dots[i].el.setAttribute('class', 'dot on'); }
        for (var j = idx - 1; j >= n; j--) { dots[j].el.setAttribute('class', 'dot'); }
        idx = n;
        vRides.textContent = n0(cumR[n]); vCommute.textContent = n0(cumC[n]);
        vMiles.textContent = n0(cumM[n]); vCo2.textContent = n0(cumCM[n] * 0.404);
      }
      var x = xOf(tNow); head.setAttribute('x1', x); head.setAttribute('x2', x); handle.setAttribute('cx', x);
      dateEl.textContent = monthYear(new Date(Math.min(tNow, tEnd - 1)));
      slider.value = String(Math.round((tNow - tStart) / (tEnd - tStart) * 1000));
      var msg = '';
      events.forEach(function (ev) { if (tNow >= ev.t && tNow < ev.t + 70 * 86400000) { msg = ev.big; } });
      if (!msg && tNow < tStart + 45 * 86400000 && tNow > tStart) { msg = 'April 2022: the first logged rides.'; }
      capG.textContent = msg; capG.setAttribute('opacity', msg ? 1 : 0);
    }
    function frame(ts) {
      if (!playing) { return; }
      if (!last) { last = ts; }
      var dt = ts - last; last = ts;
      tNow += dt * (tEnd - tStart) / DUR * speed;
      if (tNow >= tEnd) { tNow = tEnd; update(); pause(); btn.textContent = '↻ Replay'; return; }
      update();
      raf = requestAnimationFrame(frame);
    }
    function play() {
      if (tNow >= tEnd) { tNow = tStart; update(); }
      playing = true; last = 0; btn.textContent = '⏸ Pause';
      raf = requestAnimationFrame(frame);
    }
    function pause() { playing = false; cancelAnimationFrame(raf); btn.textContent = '▶ Play'; }
    btn.addEventListener('click', function () { if (playing) { pause(); } else { play(); } });
    rst.addEventListener('click', function () { tNow = tStart; update(); play(); });
    slider.addEventListener('input', function () {
      tNow = tStart + (Number(slider.value) / 1000) * (tEnd - tStart); update(); if (playing) { last = 0; }
    });
    spd.addEventListener('change', function () { speed = Number(spd.value) || 1; });

    function tFromX(clientX) {
      var rc = svg.getBoundingClientRect();
      var f = ((clientX - rc.left) / rc.width * W - L) / (W - L - R);
      f = Math.max(0, Math.min(1, f));
      if (f >= 1) { return tEnd; }
      var fm = f * NM, k = Math.floor(fm), yr = 2022 + Math.floor((k + 3) / 12), mo = (k + 3) % 12;
      var dim = new Date(yr, mo + 1, 0).getDate();
      return new Date(yr, mo, 1).getTime() + (fm - k) * dim * 86400000;
    }
    var dragging = false, wasPlaying = false;
    hit.addEventListener('pointerdown', function (e) {
      dragging = true; wasPlaying = playing;
      if (playing) { pause(); }
      try { hit.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      tNow = tFromX(e.clientX); update(); e.preventDefault();
    });
    hit.addEventListener('pointermove', function (e) { if (dragging) { tNow = tFromX(e.clientX); update(); } });
    function endDrag(e) {
      if (!dragging) { return; }
      dragging = false;
      try { hit.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      if (wasPlaying && tNow < tEnd) { play(); } else if (tNow >= tEnd) { btn.textContent = '↻ Replay'; }
    }
    hit.addEventListener('pointerup', endDrag);
    hit.addEventListener('pointercancel', endDrag);

    var ctrl = { stop: function () { playing = false; cancelAnimationFrame(raf); } };
    tl = ctrl;
    if (reduce) { tNow = tEnd; update(); btn.textContent = '↻ Replay'; }
    else { update(); btn.textContent = '▶ Play'; setTimeout(function () { if (tl === ctrl && !playing && tNow === tStart) { play(); } }, 700); }
    return p;
  }

  function lineChart(series, years, label) {
    var W = 640, H = 330, L = 44, R = 120, B = 40, T = 34;
    var svg = svgBase(W, H, label);
    var max = 0; series.forEach(function (s) { s.vals.forEach(function (v) { if (v > max) { max = v; } }); });
    var ticks = niceTicks(max * 1.1), top = ticks[ticks.length - 1] * 1.04;
    var Y = lin(-14, top, H - B, T), X = lin(0, years.length - 1, L + 18, W - R);
    ticks.forEach(function (g) { line(svg, L, Y(g), W - R + 8, Y(g), g === 0 ? C.ink : C.grid, g === 0 ? 1.2 : 1); txt(svg, L - 8, Y(g) + 4, g + '', { anchor: 'end', size: 11 }); });
    years.forEach(function (yr, i) { txt(svg, X(i), H - 16, yr, { anchor: 'middle', size: 13, fill: C.ink, weight: 600 }); });
    txt(svg, L, T - 16, 'rides per year', { size: 11 });
    series.forEach(function (s, si) {
      var d = s.vals.map(function (v, i) { return (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1); }).join(' ');
      svg.appendChild(sv('path', { d: d, fill: 'none', stroke: s.color, 'stroke-width': 3.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'class': 'draw' }));
      s.vals.forEach(function (v, i) {
        svg.appendChild(sv('circle', { cx: X(i), cy: Y(v), r: 5, fill: '#fffaf0', stroke: s.color, 'stroke-width': 3 }));
        var others = series.slice(1).filter(function (o) { return o !== s; });
        var above = si === 0 || v >= Math.max.apply(null, others.map(function (o) { return o.vals[i]; }));
        txt(svg, X(i), above ? Y(v) - 11 : Y(v) + 21, v + '', { anchor: 'middle', size: 12, fill: s.color, weight: 700 });
      });
      var end = s.vals[s.vals.length - 1];
      txt(svg, X(s.vals.length - 1) + 14, Y(end) + 4, s.name, { size: 12.5, fill: s.color, weight: 700 });
    });
    return svg;
  }

  function stackChart(rows, years, cats, measure, label, axisTitle) {
    var W = 640, H = 330, L = 48, B = 36, T = 40, R = 12;
    var svg = svgBase(W, H, label);
    var totals = years.map(function (y) { return sum(rows.filter(function (r) { return r.y === y; }), measure); });
    var ticks = niceTicks(Math.max.apply(null, totals) * 1.1), top = ticks[ticks.length - 1] * 1.05;
    var Y = lin(0, top, H - B, T), step = (W - L - R) / years.length, bw = step * 0.58;
    ticks.forEach(function (g) { line(svg, L, Y(g), W - R, Y(g), g === 0 ? C.ink : C.grid, g === 0 ? 1.2 : 1); txt(svg, L - 8, Y(g) + 4, n0(g), { anchor: 'end', size: 11 }); });
    txt(svg, L, T - 22, axisTitle, { size: 11 });
    years.forEach(function (yr, i) {
      var x = L + step * i + (step - bw) / 2, base = 0;
      cats.forEach(function (c) {
        var v = sum(rows.filter(function (r) { return r.y === yr && c[2](r); }), measure);
        if (!v) { return; }
        var y0 = Y(base + v), h = Y(base) - y0;
        svg.appendChild(sv('rect', { x: x, y: y0, width: bw, height: h, fill: c[1], rx: 2, 'class': 'bar' }));
        if (h > 18) { txt(svg, x + bw / 2, y0 + h / 2 + 4, n0(v), { anchor: 'middle', size: 11.5, fill: c[1] === C.gray ? C.ink : '#fff', weight: 700 }); }
        base += v;
      });
      txt(svg, x + bw / 2, Y(totals[i]) - 8, n0(totals[i]), { anchor: 'middle', size: 12.5, fill: C.ink, weight: 700 });
      txt(svg, x + bw / 2, H - 14, yr, { anchor: 'middle', size: 13, fill: C.ink, weight: 600 });
    });
    return svg;
  }

  function panelTradeoff(m) {
    var p = el('div', 'panel');
    function cnt(y, t) { return m.rows.filter(function (r) { return r.y === y && r.type === t; }).length; }
    function miles(y, f) { return sum(m.rows.filter(function (r) { return r.y === y && f(r); }), function (r) { return r.mi; }); }
    var mtb22 = cnt(2022, 'MTB'), mtb25 = cnt(2025, 'MTB'), rec24 = cnt(2024, 'REC'), rec25 = cnt(2025, 'REC');
    var nc = function (r) { return !r.commute; };
    var nc24 = miles(2024, nc), nc25 = miles(2025, nc);
    var fun0 = m.rows.filter(function (r) { return r.type === 'REC' || r.type === 'MTB'; });
    var funAfter = fun0.filter(function (r) { return r.date >= m.newJob; }).length;
    var funBefore = fun0.filter(function (r) { return r.y === 2024 && r.m >= 5; }).length;
    p.appendChild(headline('5 · The trade-off', 'Trail rides nearly vanished: ' + mtb22 + ' in 2022, ' + mtb25 + ' in 2025.',
      'Road recreation peaked in 2024 (' + rec24 + ' rides) and fell to ' + rec25 + '. Commuting grew while both shrank, and since the new job there have been far fewer fun rides. That is a pattern worth noticing, but this data cannot show that one caused the other.'));
    var tiles = el('div', 'stats');
    tiles.appendChild(stat(mtb22 + ' → ' + mtb25, 'mountain bike rides', '2022 vs 2025', C.purple));
    tiles.appendChild(stat(rec24 + ' → ' + rec25, 'recreational rides', '2024 peak vs 2025', C.blue));
    tiles.appendChild(stat(n0(nc24) + ' → ' + n0(nc25), 'non-commute miles', '2024 vs 2025: fun and errand riding, in miles', C.ink));
    p.appendChild(tiles);
    var grid = el('div', 'grid');
    var series = [
      { name: 'Commute', color: C.green, vals: m.years.map(function (y) { return m.byYear[y].length; }) },
      { name: 'Recreational', color: C.blue, vals: m.years.map(function (y) { return cnt(y, 'REC'); }) },
      { name: 'Mountain bike', color: C.purple, vals: m.years.map(function (y) { return cnt(y, 'MTB'); }) }
    ];
    var s1 = el('div'); s1.appendChild(lineChart(series, m.years, 'Rides per year by purpose: commute, recreational and mountain bike'));
    grid.appendChild(chartCard('Three kinds of riding, four years', 'Rides per year by purpose.', s1,
      'Commuting climbs every year. Trail riding drops in 2023, rebounds in 2024, then falls away in 2025.', true));
    var cats = [
      ['Commute', C.green, function (r) { return r.commute; }],
      ['Recreational', C.blue, function (r) { return r.type === 'REC'; }],
      ['Mountain bike', C.purple, function (r) { return r.type === 'MTB'; }],
      ['Errands & transit', C.gray, function (r) { return r.type === 'ERR' || r.type === 'TRA' || r.type === 'TMT'; }]
    ];
    var s2 = el('div'); s2.appendChild(legend(cats.map(function (c) { return [c[0], c[1]]; })));
    s2.appendChild(stackChart(m.rows, m.years, cats, function (r) { return r.mi; }, 'Miles per year by purpose', 'miles per year'));
    grid.appendChild(chartCard('Where the miles went', 'Miles per year by purpose.', s2,
      'From 2024 to 2025, commute miles rose from ' + n0(miles(2024, function (r) { return r.commute; })) + ' to ' + n0(miles(2025, function (r) { return r.commute; })) + ' while fun and errand miles fell from ' + n0(nc24) + ' to ' + n0(nc25) + '.'));
    var fun = m.rows.filter(function (r) { return r.type === 'REC' || r.type === 'MTB'; });
    grid.appendChild(chartCard('When the fun rides happen', 'Recreational and mountain bike rides per month. Darker blue = more rides.',
      monthGrid(fun, m.years, m.newJob, C.blue, 'Orange outline = first month at the new job (' + monthYear(m.newJob) + ').  Blank = no such rides logged.'),
      'Since the new job (May–Dec 2025): ' + funAfter + ' recreational and mountain bike rides, against ' + funBefore + ' in the same months of 2024.'));
    p.appendChild(grid);
    return p;
  }

  function headline(kicker, title, sub) {
    var h = el('header', 'headline');
    h.appendChild(el('p', 'kicker', kicker));
    h.appendChild(el('h2', null, title));
    h.appendChild(el('p', 'lede', sub));
    return h;
  }

  function render(rows) {
    root.textContent = '';
    var m = buildModel(rows);
    var wrap = el('div', 'wrap');
    var top = el('div', 'top');
    var brand = el('div', 'brand');
    brand.appendChild(el('p', 'eyebrow', 'RIDE TO WORK'));
    brand.appendChild(el('h1', null, 'Four years of a bike commuter'));
    brand.appendChild(el('p', 'dek', n0(rows.length) + ' logged rides · ' + n0(sum(rows, function (r) { return r.mi; })) + ' miles · April 2022 – December 2025'));
    top.appendChild(brand);
    wrap.appendChild(top);
    var tabs = [['▶  Time-lapse', panelTimelapse], ['1  The shift', panelShift], ['2  The commute', panelCommute], ['3  The impact', panelImpact], ['4  The seasons', panelSeasons], ['5  The trade-off', panelTradeoff]];
    var nav = el('nav', 'tabs'); nav.setAttribute('role', 'tablist');
    var stage = el('main', 'stage');
    var btns = [];
    function show(i) {
      btns.forEach(function (b, j) { b.setAttribute('aria-selected', j === i ? 'true' : 'false'); b.className = 'tab' + (j === i ? ' on' : ''); });
      stopTimelapse();
      stage.textContent = '';
      stage.appendChild(tabs[i][1](m));
      animateIn(stage);
    }
    tabs.forEach(function (t, i) {
      var b = el('button', 'tab', t[0]);
      b.setAttribute('role', 'tab'); b.type = 'button';
      b.addEventListener('click', function () { show(i); });
      btns.push(b); nav.appendChild(b);
    });
    wrap.appendChild(nav);
    wrap.appendChild(stage);
    wrap.appendChild(el('p', 'foot', 'Data: one commuter’s ride log, cleaned (1 date typo, 1 mislabeled AM/PM). “Commute” = going to / coming from work. Speeds exclude one implausible record.'));
    root.appendChild(wrap);
    show(0);
  }

  function boot() {
    if (!root) { return; }
    var data = window.RIDE_DATA;
    if (!data || !data.length) { renderError('ride data failed to load'); return; }
    try { render(prepare(data)); } catch (err) { renderError((err && err.message) || String(err)); }
  }

  boot();
})();
