// node tools/icons.js : turns the drawing's SVG line icons into filled shapes for ASS.
// ASS cannot draw an open line, so every line becomes the outline of a 1.7 wide pen with round ends.
const fs = require('fs'), path = require('path');
const UNIT = 16, PEN = 1.7 / 2;
const P = {
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  file: '<path d="M6 3h8l4 4v14H6zM14 3v4h4"/>',
  gear: '<path d="M12.220 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.730l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.730.73l-.22.38a2 2 0 0 0 .73 2.730l.15.1a2 2 0 0 1 1 1.720v.51a2 2 0 0 1-1 1.740l-.15.09a2 2 0 0 0-.73 2.730l.22.38a2 2 0 0 0 2.730.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.730V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.730l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.730-.73l.22-.39a2 2 0 0 0-.73-2.730l-.15-.08a2 2 0 0 1-1-1.740v-.5a2 2 0 0 1 1-1.740l.15-.09a2 2 0 0 0 .73-2.730l-.22-.38a2 2 0 0 0-2.730-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.730V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  sub: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 14h4M13 14h4M7 11h7"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.500-4.500"/>',
  home: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>',
  hist: '<path d="M3 12a9 9 0 1 0 3-6.700L3 8M3 3v5h5M12 8v4l3 2"/>',
  key: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M11 10h.01M15 10h.01M8 14h8"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  audio: '<path d="M4 10v4h3l5 4V6l-5 4zM16 9a4 4 0 0 1 0 6"/>',
  pic: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 16l5-5 4 4 3-3 6 6"/>',
  speed: '<path d="M4 18a9 9 0 1 1 16 0M12 14l4-5"/>',
  cam: '<path d="M4 8h4l2-3h4l2 3h4v11H4z"/><circle cx="12" cy="13" r="3"/>',
  next: '<path d="M6 5l9 7-9 7zM18 5v14"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  chev: '<path d="M9 5l7 7-7 7"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  tick: '<path d="M5 12l5 5 9-10"/>',
  down: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
  list: '<path d="M4 6h16M4 12h8M4 18h8M16 12.5l5 3-5 3z"/>',
  marks: '<path d="M4 6h.01M4 12h.01M4 18h.01M9 6h11M9 12h11M9 18h11"/>',
};

function arc(x1, y1, rx, ry, big, sweep, x2, y2) {
  const mx = (x1 - x2) / 2, my = (y1 - y2) / 2;
  const grow = Math.sqrt(Math.max(1, mx * mx / (rx * rx) + my * my / (ry * ry)));
  rx *= grow; ry *= grow;
  const d = rx * rx * my * my + ry * ry * mx * mx;
  const k = (big === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - d) / d));
  const ox = k * rx * my / ry, oy = -k * ry * mx / rx;
  const a = Math.atan2((my - oy) / ry, (mx - ox) / rx);
  let turn = Math.atan2((-my - oy) / ry, (-mx - ox) / rx) - a;
  if (sweep && turn < 0) turn += 2 * Math.PI;
  if (!sweep && turn > 0) turn -= 2 * Math.PI;
  const n = Math.max(2, Math.ceil(Math.abs(turn) * Math.sqrt(rx) * 2.2)), out = [];
  for (let i = 1; i <= n; i++) {
    const t = a + turn * i / n;
    out.push([ox + (x1 + x2) / 2 + rx * Math.cos(t), oy + (y1 + y2) / 2 + ry * Math.sin(t)]);
  }
  return out;
}

function lines(d) {
  const t = d.match(/[a-zA-Z]|-?(?:\d*\.\d+|\d+)/g), all = [];
  let i = 0, c, x = 0, y = 0, cur;
  const num = () => parseFloat(t[i++]);
  while (i < t.length) {
    if (/[a-zA-Z]/.test(t[i])) c = t[i++];
    const r = c === c.toLowerCase(), bx = r ? x : 0, by = r ? y : 0;
    switch (c.toUpperCase()) {
      case 'M': x = bx + num(); y = by + num(); cur = { p: [[x, y]] }; all.push(cur); c = r ? 'l' : 'L'; break;
      case 'L': x = bx + num(); y = by + num(); cur.p.push([x, y]); break;
      case 'H': x = bx + num(); cur.p.push([x, y]); break;
      case 'V': y = by + num(); cur.p.push([x, y]); break;
      case 'A': {
        const rx = num(), ry = num(); num();
        const big = num(), sweep = num(), ex = bx + num(), ey = by + num();
        cur.p.push(...arc(x, y, rx, ry, big, sweep, ex, ey)); x = ex; y = ey; break;
      }
      case 'Z': cur.closed = true; [x, y] = cur.p[0]; break;
      default: throw new Error('path letter ' + c);
    }
  }
  return all;
}

function shapes(svg) {
  const out = [];
  for (const [, tag, rest] of svg.matchAll(/<(\w+)([^>]*)\/>/g)) {
    const a = Object.fromEntries([...rest.matchAll(/(\w+)="([^"]*)"/g)].map(m => [m[1], m[1] === 'd' ? m[2] : +m[2]]));
    if (tag === 'path') out.push(...lines(a.d));
    if (tag === 'circle') out.push(...lines(`M${a.cx - a.r} ${a.cy}a${a.r} ${a.r} 0 1 1 ${2 * a.r} 0a${a.r} ${a.r} 0 1 1 ${-2 * a.r} 0z`));
    if (tag === 'rect') {
      const { x, y, width: w, height: h, rx: r } = a, q = `a${r} ${r} 0 0 1 `;
      out.push(...lines(`M${x + r} ${y}h${w - 2 * r}${q}${r} ${r}v${h - 2 * r}${q}${-r} ${r}h${2 * r - w}${q}${-r} ${-r}v${2 * r - h}${q}${r} ${-r}z`));
    }
  }
  return out;
}

// One side of the pen along the points; outer corners get a small round, inner ones fold inside the ink.
function side(pts, closed) {
  const n = pts.length, out = [], segs = closed ? n : n - 1;
  const dir = i => { const [a, b] = [pts[i % n], pts[(i + 1) % n]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  for (let i = 0; i < segs; i++) {
    const d = dir(i), a = pts[i], b = pts[(i + 1) % n];
    out.push([a[0] + d[1] * PEN, a[1] - d[0] * PEN], [b[0] + d[1] * PEN, b[1] - d[0] * PEN]);
    if (!closed && i === segs - 1) break;
    const e = dir(i + 1), turn = Math.atan2(d[0] * e[1] - d[1] * e[0], d[0] * e[0] + d[1] * e[1]);
    if (turn > 0.3) round(out, b, Math.atan2(-d[0], d[1]), turn);
  }
  return out;
}
function round(out, c, from, turn) {
  const n = Math.max(2, Math.ceil(turn / 0.5));
  for (let i = 1; i < n; i++) out.push([c[0] + PEN * Math.cos(from + turn * i / n), c[1] + PEN * Math.sin(from + turn * i / n)]);
}

function ass(svg) {
  const rings = [];
  for (const { p, closed } of shapes(svg)) {
    let pts = p.filter((q, i) => !i || Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) > 1e-3);
    if (closed && Math.hypot(pts[0][0] - pts.at(-1)[0], pts[0][1] - pts.at(-1)[1]) < 1e-3) pts = pts.slice(0, -1);
    const back = [...pts].reverse();
    if (closed) { rings.push(side(pts, true), side(back, true)); continue; }
    const ring = side(pts, false), end = (a, b, c) => round(ring, c, Math.atan2(-(b[0] - a[0]), b[1] - a[1]), Math.PI);
    end(pts.at(-2), pts.at(-1), pts.at(-1));
    ring.push(...side(back, false));
    end(pts[1], pts[0], pts[0]);
    rings.push(ring);
  }
  const f = ([x, y]) => `${Math.round(x * UNIT)} ${Math.round(y * UNIT)}`;
  return rings.map(r => {
    const q = r.map(f).filter((s, i, a) => s !== a[i - 1]);
    return `m ${q[0]} l ${q.slice(1).join(' ')}`;
  }).join(' ');
}

const out = '-- Made by tools/icons.js. Shapes on a 24 x 24 field, 16 steps to one unit (ASS \\p5).\nreturn {\n'
  + Object.entries(P).map(([k, v]) => `    ${k} = "${ass(v)}",`).join('\n') + '\n}\n';
fs.writeFileSync(path.join(__dirname, '../config/scripts/home/icons.lua'), out);
console.log('icons', Object.keys(P).length, 'bytes', out.length);
