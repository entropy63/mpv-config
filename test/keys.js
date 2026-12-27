// node test/keys.js [all | change | time <config>] : no key that does something is missing on the Keys page; the folded section "Advanced".
const { Player, config, clip, sleep, stopAll, suite, read_json, line, OUT } = require('./lib');
const fs = require('fs'), path = require('path');
const t = suite(), since = Date.now(), only = process.argv[2], film = clip(path.join(OUT, 'keys-videos', 'Film.mkv'), { secs: 60 });
const part = async (name, what, fn) => { if (!only || only === name) await t.guard(what, fn); };
const start = async (dir, args = [], o) => { const p = await Player.start(dir, ['--pause', ...args, film], o); await p.until(async () => await p.get('time-pos') != null, 'the video'); await p.until(async () => (await p.get('input-bindings')).some(b => b.cmd.includes('skip_intro/')), 'all scripts'); return p; };
const page = async p => { await p.key('F1'); await p.until(async () => (await p.report()).page === 'keys', 'the page'); };
const rows = async p => { await p.send('script-message-to', 'home', 'report-keys'); return JSON.parse(await p.until(() => p.get('user-data/report-keys'), 'the rows')); };
const advanced = async p => { await p.key('END'); await p.click('keys:advanced'); };
const shown = async p => (await p.report()).hits.some(h => h.id === 'keys:key:.');
const errors = p => t.same(p.log.split('\n').filter(l => /\[home\]|stack traceback|Lua error/.test(l)).slice(0, 3), [], 'no errors');

// Left out on purpose. Everything else that a key does has to be on the page.
const LEFT_OUT = [
  [/^ignore$/, 'does nothing'],
  [/^script-message test-mark$/, 'the test itself'],
  [/^script-binding modernz\/__keybinding/, 'the bar, while the pointer is on it'],
  [/^script-binding home\/(page|menu|speed|ask|next)-key/, 'an open page, menu or card'],
];
// What holds for each key now, as mpv decides it: the highest priority, the later one of two.
function holding(all) {
  const best = {};
  for (const b of all) if (b.priority >= 0 && !(b.owner === 'home' && /forced/.test(b.section)) && (!best[b.key] || b.priority >= best[b.key].priority)) best[b.key] = b;
  return Object.values(best).map(b => ({ key: b.key, cmd: b.cmd.replace(/^nonscalable /, '') })).filter(b => !LEFT_OUT.some(([r]) => r.test(b.cmd)));
}

(async () => {
  await part('all', 'every key', async () => {
    const dir = config('keys-all'), p = await start(dir), all = holding(await p.get('input-bindings')); await page(p);
    await p.picture('keys-top'); await p.key('END'); let r = await p.report(); t.ok(/\nAdvanced/.test(r.text) && !r.text.includes('Next frame'), 'Advanced is folded'); await p.picture('keys-folded');
    const list = await rows(p), on_page = new Set(list.flatMap(x => x.keys));
    t.ok(all.length > 150, 'keys that do something: ' + all.length); t.same(all.filter(b => !on_page.has(b.key)).map(b => b.key + ' ' + b.cmd), [], 'none is missing');
    t.same(list.filter(x => x.raw).map(x => x.words), [], 'all of them in words'); const lines = list.filter(x => x.group !== 'With the mouse').map(x => x.words); t.same(lines.filter((w, i) => lines.indexOf(w) !== i), [], 'no two lines say the same');
    const twice = list.flatMap(x => x.keys); t.same(twice.filter((k, i) => twice.indexOf(k) !== i), [], 'no key stands in two lines'); t.same(lines.filter(w => /[{}$;]|script-|cycle|\bset\b|video-|sub-/.test(w)), [], 'no command names');
    const adv = list.filter(x => x.group === 'Advanced'); console.log(`${all.length} keys do something: ${list.length} lines, ${adv.length} of them (${adv.flatMap(x => x.keys).length} keys) in Advanced`);
    if (process.argv[3] === 'list') for (const x of list) console.log([x.group, x.words, x.keys.join('  ')].join(' | '));
    // One click opens it, and it stays as left.
    await advanced(p); await p.until(() => shown(p), 'open'); r = await p.report(); t.same(adv.filter(x => x.id && !r.hits.some(h => h.id === 'keys:' + x.id)).map(x => x.words), [], 'all of it is there');
    for (let i = 0; i < 6; i++) await p.key('PGDWN'); await p.picture('keys-advanced'); await p.key('END'); await p.picture('keys-advanced-end');
    await p.key('ESC'); await page(p); t.ok(await shown(p), 'still open'); await p.stop();
    const q = await start(dir); await page(q); t.ok(await shown(q), 'and after a restart');
    // By keyboard alone: every line can be reached, in both columns, and is seen then.
    const seen = new Set(); await q.key('DOWN'); for (let i = 0; i < 140; i++) { const s = await q.report(); seen.add(s.hot); await q.key('DOWN'); const n = await q.report(); if (n.hot === s.hot) break; }
    t.ok(seen.size > 30, 'down through the page: ' + seen.size); const last = (await q.report()).hits.find(h => h.id === [...seen].at(-1)); t.ok(last && last.y >= 0 && last.y + last.h <= 720, 'the last one is seen');
    for (let i = 0; i < 140 && (await q.report()).hot !== 'keys:advanced'; i++) await q.key('UP'); t.same((await q.report()).hot, 'keys:advanced', 'up to the heading'); await q.key('ENTER'); t.ok(!await shown(q), 'Enter folds it'); errors(q); await q.stop();
    const s = await start(dir, [], { size: '420x300' }); await page(s); await advanced(s); await s.key('PGDWN'); await s.picture('keys-small'); errors(s); await s.stop();
    // A line of the person's own that nobody has words for: shown as it is, not left out.
    fs.appendFileSync(path.join(dir, 'input.conf'), '\nCtrl+F6 af-command one two three\nF10 script-message something-of-mine\n'); const o = await start(dir), mine = await (await page(o), rows(o));
    t.same(mine.filter(x => x.raw).map(x => [x.group, x.words]), [['Advanced', 'af-command one two three'], ['Advanced', 'script-message something-of-mine']], 'without words: the command itself'); errors(o); await o.stop();
  });

  await part('change', 'changing them', async () => {
    const dir = config('keys-change'), saved = () => read_json(path.join(dir, 'saved/settings.json')).keys; let p = await start(dir); await page(p); await advanced(p);
    const of = async id => (await rows(p)).find(x => x.id === id).keys;
    // An advanced one, as the others; also with a key that is in use.
    await line(p, 'keys:key:.'); await p.key('k'); t.same(saved(), { 'key:.': 'k' }, 'saved'); await line(p, 'keys:key:,'); await p.key('S'); let r = await p.report(); t.ok(r.text.includes('already in use'), 'a used key asks: ' + r.text.slice(-120)); await p.picture('keys-clash'); await p.key('ENTER');
    t.same(saved(), { 'key:.': 'k', 'key:,': 'S', 'key:S': '' }, 'taken'); await p.key('ESC'); const at = await p.get('time-pos'); await p.key('k'); await p.until(async () => await p.get('time-pos') > at, 'K: the next frame'); const n = await p.get('time-pos'); await p.key('.'); await sleep(150); t.same(await p.get('time-pos'), n, 'the old key does nothing');
    // The second key of a line can be taken without the first.
    await page(p); t.same(await of('play'), ['SPACE', 'p', 'PLAY', 'PAUSE', 'PLAYPAUSE'], 'one line with all its keys'); await line(p, 'keys:mute'); await p.picture('keys-wait'); await p.key('p'); await p.picture('keys-further'); t.ok((await p.report()).text.includes('P is already in use'), 'P asks'); await p.key('ENTER');
    await t.soon(async () => [(await of('play'))[0], (await of('play')).includes('p'), (await of('mute'))[0]], ['SPACE', false, 'p'], 'only P has gone'); await p.key('ESC'); await p.set('mute', false); await p.key('p'); t.same([await p.get('mute'), await p.get('pause')], [true, true], 'P: the sound'); await p.key('SPACE'); t.same(await p.get('pause'), false, 'Space goes on working'); await p.key('SPACE');
    // A sequence, and a letter that differs only in its size.
    t.same([await of('key:g-t'), (await of('key:g-S'))], [['g-t'], ['g-S']], 'two keys in a row'); await p.stop();
    p = await start(dir); await p.set('mute', false); await p.key('p'); t.same(await p.get('mute'), true, 'after a restart'); await page(p); await line(p, 'keys:mute:reset'); t.ok((await of('play')).includes('p'), 'reset gives P back'); t.same(Object.keys(saved()).sort(), ['key:,', 'key:.', 'key:S'], 'only that one'); await p.click('keys:all'); await p.key('ENTER'); t.same(Object.keys(saved() || {}), [], 'reset all'); await p.key('ESC'); const b = await p.get('time-pos'); await p.key('.'); await p.until(async () => await p.get('time-pos') > b, 'the first key again'); errors(p); await p.stop();
    // Saved by the version before, for the second key of what is one line now.
    fs.writeFileSync(path.join(dir, 'input.conf'), fs.readFileSync(path.join(dir, 'input.conf'), 'utf8') + '\nCtrl+8 add volume 2\n'); fs.writeFileSync(path.join(dir, 'saved/settings.json'), JSON.stringify({ keys: { 'key:Ctrl+8': 'Ctrl+9' } })); p = await start(dir); await p.set('volume', 50); await p.key('Ctrl+9'); t.same(await p.get('volume'), 52, 'an older change still holds'); await p.key('Ctrl+8'); t.same(await p.get('volume'), 52, 'and its old key is free'); errors(p);
  });

  // From F1 to the drawing: node test/keys.js time [another config]
  if (only === 'time') await t.guard('time', async () => {
    const mids = {}; for (const [name, cfg] of [['now', ''], ['before', process.argv[3]], ['before', process.argv[3]], ['now', '']]) { if (name === 'before' && !cfg) continue; process.env.TEST_CONFIG = cfg || ''; if (!cfg) delete process.env.TEST_CONFIG; const dir = config('keys-time'), f = path.join(dir, 'scripts/home/main.lua');
      let s = fs.readFileSync(f, 'utf8'); s += `\nmp.register_script_message("time-keys", function() local a = mp.get_time(); keys = keys or require "keys"; show("keys"); local b = mp.get_time(); pages.panel:show(); mp.set_property_native("user-data/took", { (b - a) * 1000, (mp.get_time() - a) * 1000 }); end)\n`; fs.writeFileSync(f, s);
      const p = await start(dir), all = []; for (let i = 0; i < 12; i++) { await p.set('user-data/took', ''); await p.send('script-message-to', 'home', 'time-keys'); all.push((await p.until(() => p.get('user-data/took'), 'took'))[1]); await p.key('ESC'); await sleep(60); } (mids[name] = mids[name] || []).push(...all.slice(1)); console.log(name, all.map(x => x.toFixed(1)).join(' ')); if (name === 'now') { await page(p); await advanced(p); await p.key('ESC'); const o = []; for (let i = 0; i < 8; i++) { await p.set('user-data/took', ''); await p.send('script-message-to', 'home', 'time-keys'); o.push((await p.until(() => p.get('user-data/took'), 'took'))[1]); await p.key('ESC'); await sleep(60); } console.log('now, Advanced open', o.map(x => x.toFixed(1)).join(' ')); } await p.stop(); }
    for (const k in mids) console.log(k, 'in the middle', mids[k].sort((a, b) => a - b)[mids[k].length >> 1].toFixed(1), 'ms');
  });
  await stopAll(); t.end(since);
})();
