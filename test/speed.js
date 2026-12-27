// node test/speed.js [pop | slider | bar | cost] : the pop-up of the speed button, its slider, and the button itself.
const { Player, clip, sleep, stopAll, suite, make, rival, bar_places, bar_takes_clicks, OUT } = require('./lib');
const fs = require('fs'), path = require('path');
const t = suite(), since = Date.now(), only = process.argv[2], V = path.join(OUT, 'speed-videos'), film = clip(path.join(V, 'One.mkv'), { hue: 70, secs: 60 });
const part = async (name, what, fn) => { if (!only || only === name) await t.guard(what, fn); };
const config = name => { const c = make(name); bar_places(c.dir); return c; };
const start = async (c, args = [], o) => { const p = await Player.start(c.dir, ['--pause', '--loop-file=inf', ...args, film], o); await p.until(async () => await p.get('time-pos') != null, 'the video'); return p; };
const speed = async p => +(await p.get('speed')).toFixed(3);
const mouse = async (p, x, y) => { await p.send('mouse', Math.round(x) + 1, Math.round(y)); await p.send('mouse', Math.round(x), Math.round(y)); await p.settled(); };
const places = async p => { await p.set('user-data/places', {}); await p.send('script-message-to', 'modernz', 'bar-places'); await p.settled(); return await p.get('user-data/places') || {}; };
async function over(p, name) {
  const { w, h } = await p.get('osd-dimensions');
  // Right after the start the bar still moves its buttons: wait until this one stands still.
  let last; const at = await p.until(async () => { const b = (await places(p))[name], same = b && last && Math.abs(b.x - last.x) < 0.1; last = b; if (!same) { await mouse(p, w / 2 + Math.random() * 20, h - 8); await sleep(b ? 120 : 30); } return same && b; }, 'the button ' + name, 6000);
  await mouse(p, at.x + at.w / 2, at.y + at.h / 2); await sleep(60); await bar_takes_clicks(p);
  // Moved meanwhile, as right after the start: once more.
  const now = (await places(p))[name]; if (!now || Math.abs(now.x - at.x) > 0.5) return over(p, name);
  return at;
}
const press = async (p, key, ms = 20) => { await p.send('keydown', key); await sleep(ms); await p.send('keyup', key); await p.settled(); };
const open = async p => (await p.report()).open;
const pops = async p => { const at = await over(p, 'tog_speed'); await press(p, 'MBTN_LEFT'); await p.until(async () => await open(p) === 'speed', 'the pop-up', 4000); return at; };
const hit = async (p, id) => { const h = (await p.report()).hits.find(h => h.id === id); if (!h) throw new Error('no ' + id); return h; };
const box = r => ({ x: Math.min(...r.walls.map(w => w[0])), y: Math.min(...r.walls.map(w => w[1])), right: Math.max(...r.walls.map(w => w[2])), bottom: Math.max(...r.walls.map(w => w[3])) });
const errors = p => t.same(p.log.split('\n').filter(l => /\[home\]|\[modernz\]|stack traceback|Lua error/.test(l)).slice(0, 3), [], 'no errors');
// The track: its place in pixels, and where a speed lies on it.
const track = async p => { const h = await hit(p, 'slider'), s = (await p.report()).s, x0 = h.x + 8 * s, w = h.w - 16 * s; return { x0, w, y: h.y + h.h / 2, s, h: h.h, at: v => x0 + w * (v <= 1 ? (v - 0.1) / 0.9 / 2 : 0.5 + (v - 1) / 6) }; };
const PICKS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 3];
// How often a script sets the speed: the property is counted where it is set.
const sets = p => p.log.split('\n').filter(l => /Set property: speed/.test(l)).length;

(async () => {
  await part('pop', 'the pop-up', async () => {
    const c = config('speed-pop'), p = await start(c);
    const at = await pops(p); let r = await p.report(), b = box(r);
    t.ok(b.x >= 0 && b.right <= 1280 && b.y >= 0 && b.bottom <= at.y - 7 && b.bottom > at.y - 9 && b.x < at.x && b.right > at.x + at.w, 'just above the button: ' + JSON.stringify([b, at]));
    t.same([await speed(p), await p.get('pause'), r.text.includes('1x')], [1, true, true], 'a click alone changes nothing'); await p.picture('speed-1x');
    t.same(r.hits.filter(h => /^pick:/.test(h.id || '')).map(h => +h.id.slice(5)), PICKS, 'the usual speeds'); t.ok(r.text.includes('Normal'), '"Normal"');
    // Plus and minus by 0.1, on tenths from any value.
    const steps = async (from, id, to) => { await p.set('speed', from); await p.click(id); await t.soon(() => speed(p), to, `${id} from ${from}`, 1500); };
    for (const [from, up, down] of [[1, 1.1, 0.9], [1.25, 1.3, 1.2], [0.1, 0.2, 0.1], [0.3, 0.4, 0.2], [2.7, 2.8, 2.6], [3.95, 4, 3.9], [4, 4, 3.9], [6, 6, 4], [0.33, 0.4, 0.3]]) { await steps(from, 'plus', up); await steps(from, 'minus', down); }
    t.same(await open(p), 'speed', 'it stays open'); await p.set('speed', 1); await p.point('plus'); await press(p, 'MBTN_LEFT', 1150); const held = await speed(p); t.ok(held >= 1.4 && held <= 2.2, 'holding repeats: ' + held); await sleep(400); t.same(await speed(p), held, 'and ends when let go');
    for (const v of PICKS) { await p.click('pick:' + v); await t.soon(() => speed(p), v, 'pick ' + v, 1500); } await p.click('pick:1.5'); await p.point('minus'); await p.picture('speed-1.5x'); r = await p.report(); t.ok(r.text.includes('1.5x'), 'the number');
    // From outside, while it is open: nothing is held back.
    await p.set('speed', 1.75); await p.until(async () => (await p.report()).text.split('\n').filter(x => x === '1.75x').length === 2, 'the number follows'); await p.set('speed', 5); await p.until(async () => (await p.report()).text.includes('5x'), 'above the end'); t.same(await speed(p), 5, 'left alone'); await p.key('ESC'); t.same([await open(p), await speed(p)], ['', 5], 'Escape closes');
    await pops(p); await sleep(200); t.same(await speed(p), 5, 'opening it does not change a speed above the end'); await p.picture('speed-5x'); await p.set('speed', 1.25);
    // Every way to close it, and nothing else happens.
    await over(p, 'tog_speed').catch(() => { }); await mouse(p, at.x + at.w / 2, at.y + at.h / 2); await press(p, 'MBTN_LEFT'); await sleep(150); t.same([await open(p), await speed(p)], ['', 1.25], 'the button again closes it');
    for (const button of ['MBTN_LEFT', 'MBTN_MID']) { await pops(p); await mouse(p, 400, 200); await press(p, button); await sleep(80); t.same([await open(p), await p.get('pause'), await speed(p), await p.get('user-data/open')], ['', true, 1.25, ''], button + ' beside it'); }
    await pops(p); await mouse(p, 400, 200); await press(p, 'MBTN_RIGHT'); await t.soon(() => open(p), 'menu', 'a right click beside it: the menu there'); await p.key('ESC');
    const other = await rival(p); await other.give(); await pops(p); await other.take(); await t.soon(() => open(p), '', 'another window'); await other.give(); other.end();
    await p.set('pause', false); await pops(p); await p.click('pick:2'); await sleep(200); t.same([await p.get('pause'), await speed(p)], [false, 2], 'it goes on playing'); await p.key('ESC');
    await pops(p); await p.key('F2'); await t.soon(() => open(p), 'page', 'a page takes its place'); await p.key('ESC'); await p.until(async () => !await open(p), 'the video');
    // Holding the right button: 2x, and back to what was chosen here.
    await pops(p); await p.click('pick:1.25'); await p.key('ESC'); await p.send('keydown', 'MBTN_RIGHT'); await t.soon(() => speed(p), 2, 'held: 2x'); await p.send('keyup', 'MBTN_RIGHT'); await t.soon(() => speed(p), 1.25, 'let go: as chosen in the pop-up');
    // The same speeds in the menu, with Slower and Faster.
    await p.send('script-message-to', 'home', 'list', 'speed'); await p.until(async () => await open(p) === 'menu', 'the list'); r = await p.report(); t.same(['Slower', 'Faster', '0.5x', 'Normal', '3x'].filter(w => !r.text.includes(w)), [], 'the list in the menu'); await p.picture('speed-menu');
    const rows = r.hits.filter(h => /^list:/.test(h.id || '')).map(h => h.id); await p.click(rows.at(-1)); await t.soon(() => speed(p), 1.3, 'Faster'); await p.click(rows.at(-2)); await p.click(rows.at(-2)); await t.soon(() => speed(p), 1.1, 'Slower, twice'); t.same(await open(p), 'menu', 'the list stays');
    errors(p); await p.stop();
    for (const [size, scale] of [['420x300', 0], ['320x200', 0], ['960x540', 0], ['2560x1440', 0]]) { const q = await start(c, [], { size }); await q.send('script-message-to', 'home', 'list', 'speed', ...(await (async () => { const { w, h } = await q.get('osd-dimensions'); return [w * 0.8, w * 0.82, h - 30].map(n => n.toFixed(1)); })())); await q.until(async () => await open(q) === 'speed', 'the pop-up at ' + size); const [w, h] = size.split('x').map(Number), rr = await q.report(), bb = box(rr); t.ok(bb.x >= 0 && bb.y >= 0 && bb.right <= w && bb.bottom <= h, `${size}: inside ${JSON.stringify(bb)}`); t.ok(['slider', 'plus', 'minus'].every(id => rr.hits.some(x => x.id === id)), size + ': slider and buttons are there'); await q.picture('speed-' + size); errors(q); await q.stop(); }
  });

  await part('slider', 'the slider', async () => {
    const c = config('speed-slider'), p = await start(c, ['--msg-level=cplayer=debug']); const other = await rival(p); await other.give(); await pops(p); let k = await track(p);
    t.ok(k.h >= 28 * k.s, 'high enough to hit: ' + k.h);
    // Every step there and back: a press on its place gives it, and the knob stands there.
    const wrong = []; for (let v = 0.1; v < 4.001; v += 0.05) { v = +v.toFixed(2); await p.set('speed', v > 2 ? 0.1 : 4); await p.until(async () => { const kn = await hit(p, 'knob'); return Math.abs(kn.x + kn.w / 2 - k.at(v > 2 ? 0.1 : 4)) < 1; }, 'the knob far away'); const x = k.at(v), near = Math.abs(x - k.at(1)) <= 6 * k.s; await p.send('mouse', Math.round(x), Math.round(k.y)); await press(p, 'MBTN_LEFT'); const is = await speed(p), one = 3 / (k.w / 2); if (near ? is !== 1 : Math.abs(is - v) > Math.max(0.026, (v > 1 ? one : one / 3) * 0.51 + 0.026)) wrong.push([v, is]); if (Math.abs(is * 20 - Math.round(is * 20)) > 0.001) wrong.push([v, is, 'no step']); }
    t.same(wrong, [], 'the whole range, by a press on the track');
    for (const v of [0.1, 0.55, 1, 1.25, 1.75, 2.5, 4]) { await p.set('speed', v); await t.soon(async () => { const kn = await hit(p, 'knob'); return Math.abs(kn.x + kn.w / 2 - k.at(v)) < 1; }, true, 'the knob for ' + v, 1500); }
    // It catches at 1x.
    for (const d of [-6, -3, 3, 6]) { await p.set('speed', 2); await p.send('mouse', Math.round(k.at(1) + d * k.s * 0.98), Math.round(k.y)); await press(p, 'MBTN_LEFT'); t.same(await speed(p), 1, `${d} from the middle is 1x`); }
    // Dragging, out of the pop-up and out of the window, and let go there. The speed follows; mpv is not flooded.
    await p.set('speed', 1); await sleep(100); const n0 = sets(p); await other.move(k.at(1), k.y); await other.down(k.at(1), k.y); await p.until(async () => (await p.report()).dragging, 'taking the knob'); t.same(await p.get('input-builtin-dragging'), false, 'the window is not moved'); const seen = new Set(); let moves = 0, last = 0;
    for (let x = k.at(1); x < k.at(3.2); x += 1) { await other.move(last = Math.round(x), Math.round(k.y), true); moves++; if (moves % 10 === 0) seen.add(await speed(p)); }
    let end = -1; for (let now = await speed(p); now !== end;) { end = now; await sleep(150); now = await speed(p); } t.ok(Math.abs(end - 3.2) < 0.11, 'dragged: ' + end); t.ok(seen.size > 4, 'it changes while one drags: ' + [...seen].join(' ')); const n = sets(p) - n0; t.ok(n <= 44 && n > 8, `set ${n} times in ${moves} movements`); console.log(`a drag from 1x to 3.2x: ${moves} movements, set ${n} times`);
    await other.move(last, 30, true); await sleep(60); { const now = await speed(p); t.ok(Math.abs(now - end) < 0.051 && await open(p) === 'speed', 'far above it: it holds on, give or take the last movement: ' + now); } await other.move(-400, -300, true); await t.soon(() => speed(p), 0.1, 'outside of the window'); await other.up(-400, -300); await sleep(80); await other.move(Math.round(k.at(2)), Math.round(k.y)); await sleep(150); t.same([await speed(p), await open(p), await p.get('pause')], [0.1, 'speed', true], 'let go there: no stuck drag, it stays open');
    // A press on the knob beside its middle does not move it. The focus goes while one drags.
    await p.set('speed', 2); await sleep(350); await p.report(); await other.move(Math.round(k.at(2) + 5 * k.s), k.y | 0); await other.down(Math.round(k.at(2) + 5 * k.s), k.y | 0); await sleep(80); t.same(await speed(p), 2, 'taking the knob does not move it'); await other.move(Math.round(k.at(2.5) + 5 * k.s), k.y | 0, true); await t.soon(() => speed(p), 2.5, 'and it goes along');
    await other.take(); await t.soon(() => open(p), '', 'the focus goes: closed'); await other.give(); await other.move(Math.round(k.at(3.5)), k.y | 0); await sleep(150); t.same(await speed(p), 2.5, 'and the drag is over'); t.same(await p.get('input-builtin-dragging'), true, 'the window can be moved again'); await other.up(300, 300);
    // Double click, wheel, keys.
    await pops(p); k = await track(p); await p.set('speed', 1.8); await p.report(); await mouse(p, k.at(1.8), k.y); await sleep(350); for (const _ of [1, 2]) await press(p, 'MBTN_LEFT', 5); await t.soon(() => speed(p), 1, 'a double click on the knob: normal'); await p.send('mouse', Math.round(k.at(1)) + 30, Math.round(k.y)); await sleep(100); t.same(await speed(p), 1, 'and it does not stick');
    await sleep(350); for (const v of [3, 3.4]) { await p.send('mouse', Math.round(k.at(v)), Math.round(k.y)); await press(p, 'MBTN_LEFT', 5); } await sleep(80); t.ok(Math.abs(await speed(p) - 3.4) < 0.051, 'two quick presses in two places are no double click: ' + await speed(p)); await sleep(350); await p.set('speed', 1); await p.report();
    await p.key('WHEEL_UP'); await t.soon(() => speed(p), 1.05, 'the wheel over it'); await p.key('WHEEL_DOWN'); await p.key('WHEEL_DOWN'); await t.soon(() => speed(p), 0.95, 'and back');
    await p.key('ESC'); await pops(p); await mouse(p, k.at(1.5), k.y - 60); for (let i = 0; i < 12 && (await p.report()).hot !== 'slider'; i++) await p.key(i ? 'RIGHT' : 'DOWN'); t.same((await p.report()).hot, 'slider', 'reached by the arrow keys'); await p.set('speed', 1);
    for (const [key, v] of [['RIGHT', 1.05], ['RIGHT', 1.1], ['LEFT', 1.05], ['LEFT', 1], ['LEFT', 0.95], ['HOME', 0.1], ['LEFT', 0.1], ['END', 4], ['RIGHT', 4]]) { await p.key(key); await t.soon(() => speed(p), v, key, 1500); } await p.set('speed', 1.5); await p.picture('speed-keys');
    await p.set('speed', 6); await p.key('RIGHT'); t.same(await speed(p), 6, 'further than the end: left alone'); await p.key('LEFT'); await t.soon(() => speed(p), 4, 'and back into the range');
    errors(p); other.end();
  });

  await part('bar', 'the button of the bar', async () => {
    const c = config('speed-bar'), p = await start(c); const before = await over(p, 'tog_speed'), all = await places(p); await p.picture('speed-bar-1x');
    for (const [from, up, down] of [[1, 1.1, 0.9], [1.25, 1.3, 1.2], [4, 4, 3.9], [0.1, 0.2, 0.1], [7, 7, 4]]) for (const [key, to] of [['WHEEL_UP', up], ['WHEEL_DOWN', down]]) { await p.set('speed', from); await over(p, 'tog_speed'); await p.key(key); await t.soon(() => speed(p), to, `${key} on the button from ${from}`, 1500); }
    await p.set('speed', 1.5); await over(p, 'tog_speed'); await sleep(150); await p.picture('speed-bar-1.5x'); await p.set('speed', 1.25); await sleep(150); await p.picture('speed-bar-1.25x'); const now = await places(p); t.same(Object.entries(now).filter(([k, b]) => all[k] && /tog_|settings|full/.test(k) && Math.abs(all[k].x - b.x) > 0.5).map(x => x[0]), [], 'nothing moves'); t.ok(before, 'it is there');
    await over(p, 'tog_speed'); await press(p, 'MBTN_RIGHT'); await t.soon(() => speed(p), 1, 'right click: normal'); errors(p);
  });

  // What drawing costs during a long drag: node test/speed.js cost
  if (only === 'cost') await t.guard('cost', async () => {
    const c = config('speed-cost'), p = await start(c), other = await rival(p); await other.give(); await pops(p); const k = await track(p), cpu = async () => Number(require('child_process').execFileSync('powershell.exe', ['-NoProfile', '-Command', `(Get-Process -Id ${await p.get('pid')}).TotalProcessorTime.TotalMilliseconds.ToString([Globalization.CultureInfo]::InvariantCulture)`]).toString());
    for (const what of ['still', 'dragging', 'still', 'dragging']) { const a = await cpu(), d = (await p.report()).draws, from = Date.now(); if (what === 'dragging') { await other.move(k.at(1), k.y); await other.down(k.at(1), k.y); } while (Date.now() - from < 4000) { const x = k.x0 + k.w * (0.5 + 0.5 * Math.sin((Date.now() - from) / 300)); if (what === 'dragging') await other.move(Math.round(x), Math.round(k.y), true); await sleep(8); } const ms = Date.now() - from, b = await cpu();  if (what === 'dragging') await other.up(k.at(1), k.y); console.log(`${what}: ${((b - a) / ms * 100).toFixed(1)} % of one core, ${(await p.report()).draws - d} drawings in ${(ms / 1000).toFixed(1)} s`); }
    other.end();
  });
  await stopAll(); t.end(since);
})();
