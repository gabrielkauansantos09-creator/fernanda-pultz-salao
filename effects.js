/* =========================================================
   Efeitos Originkit portados para canvas puro
   1) Bezier Anchor Type — letras vetorizadas, nós arrastáveis
   2) Signature — o nome se assina, traço por traço
   ========================================================= */

(function () {
  "use strict";

  var reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  /* ── util ── */
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var smooth = function (e0, e1, x) {
    var u = clamp((x - e0) / (e1 - e0), 0, 1);
    return u * u * (3 - 2 * u);
  };
  var easeOut = function (u) { return 1 - Math.pow(1 - clamp(u, 0, 1), 3); };
  var easeIn = function (u) { return Math.pow(clamp(u, 0, 1), 2.2); };
  var releaseEase = function (u) {
    var v = Math.pow(clamp(u, 0, 1), 1.25);
    return v * v * v * (v * (v * 6 - 15) + 10);
  };

  function rgbOf(hex) {
    var h = (hex || "#000").replace("#", "");
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function mix(a, b, k) {
    var A = rgbOf(a), B = rgbOf(b);
    return (
      "rgb(" +
      Math.round(A[0] + (B[0] - A[0]) * k) + "," +
      Math.round(A[1] + (B[1] - A[1]) * k) + "," +
      Math.round(A[2] + (B[2] - A[2]) * k) + ")"
    );
  }

  /* ── recorte do glifo: desenha o texto num canvas e devolve o alpha ── */
  function renderMask(o) {
    var dpr = o.dpr || 1;
    var probe = document.createElement("canvas").getContext("2d");
    var fontOf = function (px) {
      return (o.style || "normal") + " " + (o.weight || 400) + " " + px + "px " + o.family;
    };
    var base = 200;
    probe.font = fontOf(base);
    var m0 = probe.measureText(o.text);
    var tw0 = Math.max(1, m0.width);
    var h0 = (m0.actualBoundingBoxAscent || base * 0.7) + (m0.actualBoundingBoxDescent || base * 0.2);
    var size = Math.max(8, base * Math.min((o.maxW * dpr) / tw0, (o.maxH * dpr) / h0));

    probe.font = fontOf(size);
    var m = probe.measureText(o.text);
    var asc = m.actualBoundingBoxAscent || size * 0.7;
    var desc = m.actualBoundingBoxDescent || size * 0.2;
    var pad = Math.ceil(size * 0.08);
    var cw = Math.ceil(m.width + pad * 2);
    var ch = Math.ceil(asc + desc + pad * 2);

    var c = document.createElement("canvas");
    c.width = Math.max(1, cw);
    c.height = Math.max(1, ch);
    var g = c.getContext("2d", { willReadFrequently: true });
    g.font = fontOf(size);
    g.fillStyle = "#fff";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(o.text, cw / 2, pad + asc * 0.5 + (asc + desc) * 0.25 - desc * 0.2);

    // A máscara é branca; quando ela vai ser desenhada direto (assinatura),
    // é repintada com a cor da tinta mantendo o alfa do glifo.
    if (o.paint) {
      g.globalCompositeOperation = "source-in";
      g.fillStyle = o.paint;
      g.fillRect(0, 0, c.width, c.height);
      g.globalCompositeOperation = "source-over";
    }

    var data = g.getImageData(0, 0, c.width, c.height).data;
    var alpha = new Float32Array(c.width * c.height);
    for (var i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3] / 255;
    return { canvas: c, alpha: alpha, w: c.width, h: c.height, fontPx: size / dpr };
  }

  /* ── marching squares: contornos fechados do alpha ── */
  function traceLoops(a, w, h, step) {
    var nx = Math.ceil(w / step) + 3;
    var ny = Math.ceil(h / step) + 3;
    var val = new Float32Array(nx * ny);
    var h0 = step >> 1;
    for (var y = 0; y < h; y++) {
      var row = (((y + h0) / step) | 0) + 1;
      for (var x = 0; x < w; x++) val[row * nx + (((x + h0) / step) | 0) + 1] += a[y * w + x];
    }
    var inv = 1 / (step * step);
    for (var k = 0; k < val.length; k++) val[k] *= inv;
    var c0 = step / 2 - h0;
    var HV = nx * ny;
    var NE = HV * 2;
    var nb = new Int32Array(NE * 2).fill(-1);
    var link = function (e1, e2) {
      if (nb[e1 * 2] < 0) nb[e1 * 2] = e2;
      else nb[e1 * 2 + 1] = e2;
      if (nb[e2 * 2] < 0) nb[e2 * 2] = e1;
      else nb[e2 * 2 + 1] = e1;
    };
    for (var j = 0; j < ny - 1; j++) {
      for (var i = 0; i < nx - 1; i++) {
        var tl = val[j * nx + i] > 0.5;
        var tr = val[j * nx + i + 1] > 0.5;
        var br = val[(j + 1) * nx + i + 1] > 0.5;
        var bl = val[(j + 1) * nx + i] > 0.5;
        var cc = (tl ? 8 : 0) | (tr ? 4 : 0) | (br ? 2 : 0) | (bl ? 1 : 0);
        if (cc === 0 || cc === 15) continue;
        var T = j * nx + i;
        var B = (j + 1) * nx + i;
        var L = HV + j * nx + i;
        var R = HV + j * nx + i + 1;
        switch (cc) {
          case 1: case 14: link(L, B); break;
          case 2: case 13: link(B, R); break;
          case 3: case 12: link(L, R); break;
          case 4: case 11: link(T, R); break;
          case 5: link(T, L); link(R, B); break;
          case 6: case 9: link(T, B); break;
          case 7: case 8: link(T, L); break;
          case 10: link(T, R); link(L, B); break;
        }
      }
    }
    var pos = function (e, out) {
      if (e < HV) {
        var i2 = e % nx, j2 = (e / nx) | 0;
        var a0 = val[e], a1 = val[e + 1];
        var t = clamp((0.5 - a0) / (a1 - a0 || 1e-6), 0, 1);
        out.push((i2 - 1 + t) * step + c0, (j2 - 1) * step + c0);
      } else {
        var kk = e - HV;
        var i3 = kk % nx, j3 = (kk / nx) | 0;
        var b0 = val[kk], b1 = val[kk + nx];
        var t2 = clamp((0.5 - b0) / (b1 - b0 || 1e-6), 0, 1);
        out.push((i3 - 1) * step + c0, (j3 - 1 + t2) * step + c0);
      }
    };
    var seen = new Uint8Array(NE);
    var loops = [];
    for (var e = 0; e < NE; e++) {
      if (seen[e] || nb[e * 2] < 0) continue;
      var pts = [];
      var prev = -1;
      var cur = e;
      while (cur >= 0 && !seen[cur]) {
        seen[cur] = 1;
        pos(cur, pts);
        var n0 = nb[cur * 2], n1 = nb[cur * 2 + 1];
        var nxt = n0 !== prev ? n0 : n1;
        prev = cur;
        cur = nxt;
      }
      if (pts.length >= 16) loops.push(pts);
    }
    return loops;
  }

  function sampleA(a, w, h, x, y) {
    var xi = Math.round(x), yi = Math.round(y);
    return xi < 0 || yi < 0 || xi >= w || yi >= h ? 0 : a[yi * w + xi];
  }

  /* ── suaviza o contorno, marca a direção e escolhe os nós ── */
  function makeLoop(raw, passes, a, w, h, step, minD, cornerCos) {
    var n = raw.length / 2;
    var pts = Float32Array.from(raw);
    for (var s = 0; s < passes; s++) {
      var nx = new Float32Array(pts.length);
      for (var i = 0; i < n; i++) {
        var a0 = ((i - 1 + n) % n) * 2, a1 = i * 2, a2 = ((i + 1) % n) * 2;
        nx[a1] = pts[a0] * 0.25 + pts[a1] * 0.5 + pts[a2] * 0.25;
        nx[a1 + 1] = pts[a0 + 1] * 0.25 + pts[a1 + 1] * 0.5 + pts[a2 + 1] * 0.25;
      }
      pts = nx;
    }
    var P = function (i2) { return (((i2 % n) + n) % n) * 2; };
    var K = 2;
    var up = new Float32Array(n);
    var tx = new Float32Array(n);
    var ty = new Float32Array(n);
    var off = 2.5 * step;
    for (var j = 0; j < n; j++) {
      var p0 = P(j - K), p2 = P(j + K);
      var dx = pts[p2] - pts[p0], dy = pts[p2 + 1] - pts[p0 + 1];
      var l = Math.hypot(dx, dy) || 1;
      dx /= l; dy /= l;
      tx[j] = dx; ty[j] = dy;
      var nX = dy, nY = -dx;
      var x0 = pts[j * 2], y0 = pts[j * 2 + 1];
      var sA = sampleA(a, w, h, x0 + nX * off, y0 + nY * off);
      var sB = sampleA(a, w, h, x0 - nX * off, y0 - nY * off);
      if (sA > sB) { nX = -nX; nY = -nY; }
      up[j] = smooth(0.1, 0.55, -nY);
    }
    var cand = [];
    var K2 = Math.max(2, Math.round((minD * 0.4) / Math.max(1, step)));
    if (n > K2 * 2 + 2) {
      var turn = new Float32Array(n);
      for (var q = 0; q < n; q++) {
        var q0 = P(q - K2), q1 = q * 2, q2 = P(q + K2);
        var v1x = pts[q1] - pts[q0], v1y = pts[q1 + 1] - pts[q0 + 1];
        var v2x = pts[q2] - pts[q1], v2y = pts[q2 + 1] - pts[q1 + 1];
        var ll = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y) || 1;
        turn[q] = (v1x * v2x + v1y * v2y) / ll;
      }
      for (var r = 0; r < n; r++) {
        if (turn[r] >= cornerCos) continue;
        var isMin = true;
        for (var d = 1; d <= K2 && isMin; d++) {
          if (turn[(r + d) % n] < turn[r] || turn[(r - d + n) % n] < turn[r]) isMin = false;
        }
        if (isMin) cand.push({ i: r, pri: 0 });
      }
    }
    [tx, ty].forEach(function (dir) {
      var start = -1;
      for (var i2 = 0; i2 < n; i2++) if (Math.abs(dir[i2]) > 0.35) { start = i2; break; }
      if (start < 0) return;
      var sign = Math.sign(dir[start]);
      var lastStrong = start;
      for (var j2 = 1; j2 <= n; j2++) {
        var idx = (start + j2) % n;
        var v = dir[idx];
        if (Math.abs(v) <= 0.35) continue;
        var sg = Math.sign(v);
        if (sg !== sign) {
          var span = (idx - lastStrong + n) % n;
          cand.push({ i: (lastStrong + Math.round(span / 2)) % n, pri: 1 });
          sign = sg;
        }
        lastStrong = idx;
      }
    });
    cand.sort(function (p, q2) { return p.pri - q2.pri; });
    var anchors = [];
    cand.forEach(function (c) {
      var cx = pts[c.i * 2], cy = pts[c.i * 2 + 1];
      var ok = true;
      for (var m = 0; m < anchors.length; m++) {
        var k = anchors[m];
        if (Math.hypot(pts[k * 2] - cx, pts[k * 2 + 1] - cy) < minD) { ok = false; break; }
      }
      if (ok) anchors.push(c.i);
    });
    anchors.sort(function (p, q2) { return p - q2; });
    var m = anchors.length;
    var seg = new Int32Array(n);
    var segU = new Float32Array(n);
    for (var kk = 0; kk < m; kk++) {
      var aa = anchors[kk], bb = anchors[(kk + 1) % m];
      var span2 = (bb - aa + n) % n || n;
      for (var dd = 0; dd < span2; dd++) {
        var jj = (aa + dd) % n;
        seg[jj] = kk;
        segU[jj] = dd / span2;
      }
    }
    return {
      pts: pts, up: up, lw: new Float32Array(n), anchors: anchors, seg: seg, segU: segU,
      off: new Float32Array(m * 2), vel: new Float32Array(m * 2)
    };
  }

  function insidePoly(pts, x, y) {
    var c = false;
    var n = pts.length / 2;
    for (var i = 0, j = n - 1; i < n; j = i++) {
      var xi = pts[i * 2], yi = pts[i * 2 + 1], xj = pts[j * 2], yj = pts[j * 2 + 1];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  }

  var DISP = new Float32Array(2);
  function nodeDisp(l, j) {
    var m = l.anchors.length;
    DISP[0] = 0; DISP[1] = 0;
    if (m === 0) return DISP;
    var k = l.seg[j], u = l.segU[j];
    if (m === 1) {
      var wgt = 0.5 + 0.5 * Math.cos(2 * Math.PI * u);
      DISP[0] = l.off[0] * wgt;
      DISP[1] = l.off[1] * wgt;
      return DISP;
    }
    var k2 = (k + 1) % m;
    var e = 0.5 - 0.5 * Math.cos(Math.PI * u);
    DISP[0] = l.off[k * 2] * (1 - e) + l.off[k2 * 2] * e;
    DISP[1] = l.off[k * 2 + 1] * (1 - e) + l.off[k2 * 2 + 1] * e;
    return DISP;
  }

  function pickNode(letters, px, py, r) {
    var best = r * r;
    var out = null;
    for (var li = 0; li < letters.length; li++) {
      var loops = letters[li].loops;
      for (var lo = 0; lo < loops.length; lo++) {
        var l = loops[lo];
        for (var q = 0; q < l.anchors.length; q++) {
          var ai = l.anchors[q];
          var x = l.pts[ai * 2] + l.off[q * 2];
          var y = l.pts[ai * 2 + 1] + l.off[q * 2 + 1];
          var d2 = (x - px) * (x - px) + (y - py) * (y - py);
          if (d2 < best) { best = d2; out = { li: li, lo: lo, q: q, gx: px - x, gy: py - y }; }
        }
      }
    }
    return out;
  }

  /* =========================================================
     1) BEZIER ANCHOR TYPE
     ========================================================= */
  var THEME = {
    bg: "#17130F",
    fill: "#241B14",
    stroke: "#6B5F50",
    node: "#B7A78E",
    nodeFill: "#100C09",
    accent: "#CE7B54"
  };

  function beatK(s, on, inS, off, outS, linear) {
    if (s < on) return 0;
    if (s < on + inS) {
      var u = (s - on) / Math.max(1e-3, inS);
      return linear ? u : easeOut(u);
    }
    if (s < off) return 1;
    if (s < off + outS) return 1 - easeOut((s - off) / Math.max(1e-3, outS));
    return 0;
  }

  function pullLift(s, at, rise, hold, rel) {
    if (s < at) return 0;
    if (s < at + rise) return easeIn((s - at) / Math.max(1e-3, rise));
    if (s < at + rise + hold) return 1;
    if (s < at + rise + hold + rel) return 1 - releaseEase((s - at - rise - hold) / Math.max(1e-3, rel));
    return 0;
  }

  function initBezier(canvas) {
    var stage = canvas.parentElement;
    var ctx = canvas.getContext("2d");
    var word = canvas.dataset.text || "corte";
    var st = {
      canvas: canvas, ctx: ctx, W: 0, H: 0, dpr: 1, fontDev: 1,
      letters: [], order: [], mask: null,
      hoverK: [], drag: [], dragLetter: -1, wasDown: false,
      grab: null, cursor: "", last: 0,
      pointer: { x: 0, y: 0, over: 0, down: false }
    };
    var visible = false;
    var raf = 0;

    function bake() {
      var dpr = st.dpr;
      var mask = renderMask({
        text: word,
        family: '"Cormorant Garamond", Georgia, serif',
        weight: 600,
        maxW: st.W * 0.9,
        maxH: st.H * 0.62,
        dpr: dpr
      });
      mask.x = Math.round((canvas.width - mask.w) / 2);
      mask.y = Math.round((canvas.height - mask.h) / 2 + canvas.height * 0.03);
      st.mask = mask;
      st.fontDev = mask.fontPx * dpr;

      var fontDev = st.fontDev;
      var step = Math.max(1, Math.round(fontDev / 170));
      var minD = Math.max(4, 0.05 * fontDev);
      var cornerCos = Math.cos((42 * Math.PI) / 180);
      var minArea = Math.pow(fontDev * 0.02, 2);

      var infos = [];
      traceLoops(mask.alpha, mask.w, mask.h, step).forEach(function (raw) {
        var l = makeLoop(raw, 2, mask.alpha, mask.w, mask.h, step, minD, cornerCos);
        var n = l.pts.length / 2;
        var x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, area = 0;
        for (var i = 0, j = n - 1; i < n; j = i++) {
          var x = l.pts[i * 2], y = l.pts[i * 2 + 1];
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
          area += l.pts[j * 2] * y - x * l.pts[j * 2 + 1];
        }
        area = Math.abs(area) / 2;
        if (area < minArea) return;
        infos.push({ l: l, x0: x0, x1: x1, y0: y0, y1: y1, area: area, depth: 0 });
      });

      var contains = function (b, a) {
        return b !== a && b.x0 <= a.x0 && b.x1 >= a.x1 && b.y0 <= a.y0 && b.y1 >= a.y1 &&
          insidePoly(b.l.pts, a.l.pts[0], a.l.pts[1]);
      };
      infos.forEach(function (a) {
        infos.forEach(function (b) { if (contains(b, a)) a.depth++; });
      });

      var groups = infos.filter(function (i) { return i.depth % 2 === 0; })
        .map(function (o) { return { o: o, loops: [o.l] }; });
      infos.forEach(function (hole) {
        if (hole.depth % 2 === 0) return;
        var best = null;
        groups.forEach(function (g) {
          if (g.o.depth !== hole.depth - 1 || !contains(g.o, hole)) return;
          if (!best || g.o.area < best.o.area) best = g;
        });
        if (best) best.loops.push(hole.l);
      });

      var letters = groups.map(function (g) {
        var o = g.o;
        var topX = o.x0, topY = Infinity;
        var n = o.l.pts.length / 2;
        for (var i = 0; i < n; i++) {
          var y = o.l.pts[i * 2 + 1];
          if (y < topY) { topY = y; topX = o.l.pts[i * 2]; }
        }
        return { loops: g.loops, x0: o.x0, x1: o.x1, y0: o.y0, y1: o.y1, topX: topX, topY: topY };
      });
      letters.sort(function (a, b) { return a.x0 - b.x0; });

      // pesos do domo: só o trecho contínuo de contorno que passa pelo topo sobe
      letters.forEach(function (L) {
        var l = L.loops[0];
        var n = l.pts.length / 2;
        var hw = Math.max(1, (L.x1 - L.x0) * 0.5);
        var reach = Math.max(1, 0.3 * fontDev);
        var raw = new Float32Array(n);
        var top = 0;
        for (var j = 0; j < n; j++) {
          var x = l.pts[j * 2], y = l.pts[j * 2 + 1];
          if (y < l.pts[top * 2 + 1]) top = j;
          var u = Math.abs(x - L.topX) / hw;
          var v = 1 - (y - L.topY) / reach;
          raw[j] = u >= 1 || v <= 0 ? 0 : Math.pow(1 - u, 1) * l.up[j] * smooth(0, 1, v);
        }
        var at = function (d) { return (((top + d) % n) + n) % n; };
        [1, -1].forEach(function (dir) {
          var len = 0;
          while (len < n && raw[at(dir * len)] > 0) len++;
          for (var d = 0; d < len; d++) l.lw[at(dir * d)] = raw[at(dir * d)] * smooth(0, 0.25, (len - d) / len);
        });
        var tmp = new Float32Array(n);
        for (var s2 = 0; s2 < 2; s2++) {
          for (var j2 = 0; j2 < n; j2++) {
            tmp[j2] = l.lw[(j2 - 1 + n) % n] * 0.25 + l.lw[j2] * 0.5 + l.lw[(j2 + 1) % n] * 0.25;
          }
          l.lw.set(tmp);
        }
      });

      var N = letters.length;
      st.letters = letters;
      st.hoverK = new Float32Array(N);
      st.drag = new Float32Array(N);
      st.dragLetter = -1;
      st.grab = null;
      st.order = [0.8, 0.35, 0.15, 0].map(function (f) {
        return clamp(Math.round(f * (N - 1)), 0, Math.max(0, N - 1));
      });
    }

    function resize() {
      st.W = stage.clientWidth;
      st.H = stage.clientHeight;
      st.dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(st.W * st.dpr));
      canvas.height = Math.max(1, Math.round(st.H * st.dpr));
      bake();
    }

    function draw(now) {
      var ctx2 = ctx;
      var dpr = st.dpr;
      var letters = st.letters;
      var N = letters.length;
      var fontDev = st.fontDev;
      var mask = st.mask;
      if (!mask) return;

      var dt = st.last ? Math.min(0.05, (now - st.last) / 1000) : 0;
      st.last = now;
      var tSec = now / 1000;
      var cycle = 9;
      var s = reduce ? -1 : tSec % cycle;

      var lit = new Float32Array(N);
      var lift = new Float32Array(N);
      var order = st.order;
      var beats = [
        { on: 0.10, off: 1.00, pull: null, linear: true },
        { on: 2.20, off: 2.90, pull: 2.72, linear: false },
        { on: 3.90, off: 4.60, pull: 4.42, linear: false },
        { on: 5.60, off: 6.90, pull: null, linear: false }
      ];
      if (s >= 0 && N > 0) {
        beats.forEach(function (b, i) {
          var idx = order[i];
          if (idx === undefined) return;
          var k = beatK(s, b.on, 0.18, b.off, 0.24, b.linear);
          var l = b.pull === null ? 0 : pullLift(s, b.pull, 0.3, 0.3, 0.7);
          lit[idx] = Math.max(lit[idx], k);
          lift[idx] = Math.max(lift[idx], l);
        });
      }

      var p = st.pointer;
      var px = p.x * dpr - mask.x;
      var py = p.y * dpr - mask.y;
      var hovered = -1;
      if (p.over > 0.01) {
        var best = Infinity;
        for (var i = 0; i < N; i++) {
          var L = letters[i];
          if (py < L.y0 - fontDev * 0.45 || py > L.y1 + fontDev * 0.3) continue;
          var d = px < L.x0 ? L.x0 - px : px > L.x1 ? px - L.x1 : 0;
          if (d < best && d < fontDev * 0.15) { best = d; hovered = i; }
        }
      }

      var nodeR = clamp(0.011 * fontDev, 2 * dpr, 5 * dpr);
      var pickR = Math.max(nodeR * 3.4, 14 * dpr);

      // nós: mola com elástico, volta com balanço
      var subs = Math.max(1, Math.ceil(dt / 0.008));
      var hStep = dt / subs;
      var warped = new Uint8Array(N);
      var grab = st.grab;
      for (var li = 0; li < N; li++) {
        var loops = letters[li].loops;
        for (var lo = 0; lo < loops.length; lo++) {
          var loop = loops[lo];
          for (var q = 0; q < loop.anchors.length; q++) {
            var tx = 0, ty = 0, held = false;
            if (grab && grab.li === li && grab.lo === lo && grab.q === q) {
              held = true;
              var ai = loop.anchors[q];
              var rx = px - grab.gx - loop.pts[ai * 2];
              var ry = py - grab.gy - loop.pts[ai * 2 + 1];
              var band = 1 / (1 + Math.hypot(rx, ry) / Math.max(1, 0.28 * fontDev));
              tx = rx * band;
              ty = ry * band;
            }
            var ks = held ? 1600 : 180;
            var damping = 2 * Math.sqrt(ks) * (held ? 0.9 : 0.22);
            var o = q * 2;
            for (var s2 = 0; s2 < subs; s2++) {
              loop.vel[o] += (ks * (tx - loop.off[o]) - damping * loop.vel[o]) * hStep;
              loop.vel[o + 1] += (ks * (ty - loop.off[o + 1]) - damping * loop.vel[o + 1]) * hStep;
              loop.off[o] += loop.vel[o] * hStep;
              loop.off[o + 1] += loop.vel[o + 1] * hStep;
            }
            if (!held && Math.abs(loop.off[o]) + Math.abs(loop.off[o + 1]) < 0.05 &&
              Math.abs(loop.vel[o]) + Math.abs(loop.vel[o + 1]) < 0.5) {
              loop.off[o] = 0; loop.off[o + 1] = 0; loop.vel[o] = 0; loop.vel[o + 1] = 0;
            }
            if (loop.off[o] || loop.off[o + 1]) warped[li] = 1;
          }
        }
      }

      var near = !grab && p.over > 0.5 && pickNode(letters, px, py, pickR) !== null;
      var cur = grab ? "grabbing" : near ? "grab" : "default";
      if (cur !== st.cursor) { canvas.style.cursor = cur; st.cursor = cur; }

      var ah = 1 - Math.exp(-10 * dt);
      for (var h = 0; h < N; h++) {
        var isHot = h === hovered || (grab && grab.li === h);
        var target = isHot ? p.over : 0;
        st.hoverK[h] += (target - st.hoverK[h]) * ah;
      }

      var pullDev = 0.2 * fontDev;
      ctx2.setTransform(1, 0, 0, 1, 0, 0);
      ctx2.clearRect(0, 0, canvas.width, canvas.height);
      ctx2.setTransform(1, 0, 0, 1, mask.x, mask.y);
      ctx2.lineJoin = "round";
      ctx2.lineCap = "round";

      for (var li2 = 0; li2 < N; li2++) {
        var L2 = letters[li2];
        var k2 = clamp(Math.max(lit[li2], st.hoverK[li2]), 0, 1);
        var liftPx = Math.max(lift[li2] * pullDev, 0);
        var moving = liftPx > 0.4 || warped[li2] === 1 || k2 > 0.01;
        var path = new Path2D();
        for (var l3 = 0; l3 < L2.loops.length; l3++) {
          var lp = L2.loops[l3];
          var m = lp.pts.length / 2;
          for (var j = 0; j < m; j++) {
            var dd = nodeDisp(lp, j);
            var xx = lp.pts[j * 2] + dd[0];
            var yy = lp.pts[j * 2 + 1] - (moving ? liftPx * lp.lw[j] : 0) + dd[1];
            if (j === 0) path.moveTo(xx, yy);
            else path.lineTo(xx, yy);
          }
          path.closePath();
        }
        ctx2.fillStyle = mix(THEME.fill, THEME.accent, k2 * 0.9);
        ctx2.fill(path, "evenodd");
        ctx2.lineWidth = Math.max(1, 1.05 * dpr);
        ctx2.strokeStyle = mix(THEME.stroke, THEME.accent, k2);
        ctx2.stroke(path);

        ctx2.beginPath();
        for (var l4 = 0; l4 < L2.loops.length; l4++) {
          var ln = L2.loops[l4];
          for (var q4 = 0; q4 < ln.anchors.length; q4++) {
            var a4 = ln.anchors[q4];
            var nx2 = ln.pts[a4 * 2] + ln.off[q4 * 2];
            var ny2 = ln.pts[a4 * 2 + 1] - (moving ? liftPx * ln.lw[a4] : 0) + ln.off[q4 * 2 + 1];
            ctx2.moveTo(nx2 + nodeR, ny2);
            ctx2.arc(nx2, ny2, nodeR, 0, Math.PI * 2);
          }
        }
        ctx2.fillStyle = mix(THEME.nodeFill, THEME.accent, k2);
        ctx2.fill();
        ctx2.lineWidth = Math.max(1, 1.1 * dpr);
        ctx2.strokeStyle = mix(THEME.node, THEME.accent, k2);
        ctx2.stroke();
      }
    }

    function frame(now) {
      if (!visible) { raf = 0; st.last = 0; return; }
      raf = requestAnimationFrame(frame);
      draw(now);
    }

    /* ponteiro */
    var toLocal = function (e) {
      var r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    canvas.addEventListener("pointermove", function (e) {
      var pt = toLocal(e);
      st.pointer.x = pt.x;
      st.pointer.y = pt.y;
      st.pointer.over = 1;
    });
    canvas.addEventListener("pointerenter", function (e) {
      var pt = toLocal(e);
      st.pointer.x = pt.x;
      st.pointer.y = pt.y;
    });
    canvas.addEventListener("pointerleave", function () {
      st.pointer.over = 0;
      st.pointer.down = false;
      st.grab = null;
    });
    canvas.addEventListener("pointerdown", function (e) {
      st.pointer.down = true;
      var pt = toLocal(e);
      st.pointer.x = pt.x;
      st.pointer.y = pt.y;
      st.pointer.over = 1;
      var px = pt.x * st.dpr - st.mask.x;
      var py = pt.y * st.dpr - st.mask.y;
      var nodeR = clamp(0.011 * st.fontDev, 2 * st.dpr, 5 * st.dpr);
      st.grab = pickNode(st.letters, px, py, Math.max(nodeR * 3.4, 14 * st.dpr));
      if (st.grab && canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId);
    });
    var up = function () { st.pointer.down = false; st.grab = null; };
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);

    var ro = new ResizeObserver(function () { resize(); });
    ro.observe(stage);
    resize();

    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
        if (visible && !raf) { st.last = 0; raf = requestAnimationFrame(frame); }
      }, { threshold: 0.05 }).observe(canvas);
    } else {
      visible = true;
      raf = requestAnimationFrame(frame);
    }
  }

  /* =========================================================
     2) SIGNATURE
     ========================================================= */
  function initSignature(canvas) {
    var ctx = canvas.getContext("2d");
    var stage = canvas.parentElement;
    var text = canvas.dataset.text || "Fernanda Pultz";
    var DUR = 3.1;
    var mask = null;
    var cols = null;
    var started = 0;
    var playing = false;
    var endedAt = 0;
    var visible = false;
    var raf = 0;
    var W = 0, H = 0, dpr = 1;

    function bake() {
      W = stage.clientWidth;
      H = stage.clientHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(W * dpr));
      canvas.height = Math.max(1, Math.round(H * dpr));
      mask = renderMask({
        text: text,
        family: '"Mrs Saint Delafield", "Cormorant Garamond", cursive',
        weight: 400,
        maxW: W * 0.9,
        maxH: H * 0.86,
        paint: "#17130F",
        dpr: dpr
      });
      mask.x = Math.round((canvas.width - mask.w) / 2);
      mask.y = Math.round((canvas.height - mask.h) / 2);

      var top = new Int32Array(mask.w).fill(-1);
      var bot = new Int32Array(mask.w).fill(-1);
      for (var x = 0; x < mask.w; x++) {
        for (var y = 0; y < mask.h; y++) {
          if (mask.alpha[y * mask.w + x] > 0.22) {
            if (top[x] < 0) top[x] = y;
            bot[x] = y;
          }
        }
      }
      cols = { top: top, bot: bot };
    }

    function nibY(localX) {
      var xi = clamp(Math.round(localX), 0, mask.w - 1);
      for (var d = 0; d < 26; d++) {
        var a = clamp(xi - d, 0, mask.w - 1);
        var b = clamp(xi + d, 0, mask.w - 1);
        if (cols.top[a] >= 0) return (cols.top[a] + cols.bot[a]) / 2;
        if (cols.top[b] >= 0) return (cols.top[b] + cols.bot[b]) / 2;
      }
      return mask.h * 0.6;
    }

    function render(now) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (!mask) return;

      var p = 1;
      var nib = 0;
      if (playing) {
        p = clamp((now - started) / (DUR * 1000), 0, 1);
        nib = 1 - smooth(0.94, 1, p);
        if (p >= 1) { playing = false; endedAt = now; }
      } else if (endedAt) {
        nib = 1 - smooth(0, 0.6, (now - endedAt) / 900);
      }

      var xCut = mask.w * p;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, mask.x + xCut, canvas.height);
      ctx.clip();
      ctx.drawImage(mask.canvas, mask.x, mask.y);
      ctx.restore();

      if (nib > 0.01 && p < 1) {
        var nx = mask.x + xCut;
        var ny = mask.y + nibY(xCut);
        var r = Math.max(2.2, 3.4 * dpr);
        var g = ctx.createRadialGradient(nx, ny, 0, nx, ny, r * 4.5);
        g.addColorStop(0, "rgba(23,19,15,0.22)");
        g.addColorStop(1, "rgba(23,19,15,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(nx, ny, r * 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#17130F";
        ctx.beginPath();
        ctx.arc(nx, ny, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function frame(now) {
      if (!visible) { raf = 0; return; }
      // Depois da caneta sair, um último quadro e o loop para (nada de rAF eterno).
      if (!playing && endedAt && now - endedAt > 900) {
        endedAt = 0;
        render(now);
        raf = 0;
        return;
      }
      raf = requestAnimationFrame(frame);
      if (playing || endedAt) render(now);
    }

    function play() {
      if (reduce) { playing = false; endedAt = 0; render(performance.now()); return; }
      started = performance.now();
      playing = true;
      endedAt = 0;
      if (!raf) raf = requestAnimationFrame(frame);
    }

    canvas.addEventListener("click", play);
    canvas.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); play(); }
    });

    new ResizeObserver(function () {
      bake();
      if (!playing) render(performance.now());
    }).observe(stage);
    bake();
    render(performance.now());

    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
        if (visible) {
          if (!started) play();
          if (!raf) raf = requestAnimationFrame(frame);
        }
      }, { threshold: 0.35 }).observe(canvas);
    } else {
      visible = true;
      play();
    }
  }

  /* ── boot ── */
  function boot() {
    var wire = document.querySelector("[data-bezier]");
    if (wire) initBezier(wire);
    var sig = document.querySelector("[data-signature]");
    if (sig) initSignature(sig);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
