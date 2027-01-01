// node test/kinds.js [loop] [season] [two] [many] [away] : the sorted Home: a drive that is gone, seasons, two windows.
const { Player, clip, sleep, stopAll, suite, make, idle, page, text, patch, OUT } = require('./lib');
const fs = require('fs'), path = require('path');
const t = suite(), since = Date.now(), given = process.argv.slice(2), part = n => !given.length || given.includes(n), V = path.join(OUT, 'kinds-videos'), at = (...n) => path.join(V, ...n);
const eps = (dir, n = 2) => { for (let i = 1; i <= n; i++) clip(at(dir, `S01E0${i}.mkv`)); };
const conf = (name, ...list) => { const c = make(name); c.write('settings.json', { folder: at(list[0]), folders: list.map(n => at(n)), posters: false, sorted: true }); return c; };
const done = p => p.until(async () => !(await text(p)).includes('Sorting') && (await p.report()).hits.some(h => /^home:(show|movie|other):in/.test(h.id)), 'sorted');
const kept = c => { try { return c.read('kinds.json').kinds; } catch { return {}; } };
(async () => {
  fs.rmSync(V, { recursive: true, force: true }); eps('Mix/Night Train'); eps('Mix/Red Door'); for (let i = 1; i <= 3; i++) eps('Blue Lake/Season ' + i);
  if (part('loop')) await t.guard('a drive that is gone', async () => {
    const c = conf('kinds-loop', 'Mix'); patch(c.dir, 'scripts/home/kinds.lua', 'drives.state(job.path', '(function() return "no" end)(job.path');
    const p = await idle(c.dir); await sleep(1500); const a = (await p.report()).draws; await sleep(2000); const b = (await p.report()).draws; t.ok(b - a <= 2, 'drawn again in 2 s: ' + (b - a)); await p.stop();
  });
  if (part('season')) await t.guard('seasons of a chosen folder', async () => {
    const p = await idle(conf('kinds-season', 'Blue Lake').dir); await done(p); t.same((await p.report()).hits.map(h => h.id).filter(i => /^home:\w+:in/.test(i)), ['home:show:in1', 'home:show:in2', 'home:show:in3'], 'they are TV shows'); await p.stop();
  });
  if (part('two')) await t.guard('two windows', async () => {
    const c = conf('kinds-two', 'Mix'), p = await idle(c.dir); await done(p); await p.until(() => Object.keys(kept(c)).length === 2, 'the file');
    // Another window says "movie" for both; then this one looks into them again, because they have changed.
    const all = kept(c); for (const k in all) all[k] = { kind: 'movie', own: true, used: all[k].used }; c.write('kinds.json', { kinds: all });
    eps('Mix/Night Train', 3); eps('Mix/Red Door', 3); await p.send('loadfile', at('Mix/Red Door/S01E01.mkv')); await p.until(async () => (await p.report()).open !== 'page', 'playing'); await p.key('h'); await p.until(async () => (await p.report()).open === 'page', 'Home'); await sleep(1500);
    t.same(Object.values(kept(c)).map(e => [e.kind, e.own]), [['movie', true], ['movie', true]], "the owner's word in the other window stays"); await t.soon(async () => (await p.report()).hits.filter(h => /^home:movie:in/.test(h.id)).length, 2, 'and counts here too'); await p.stop();
  });
  if (part('many')) await t.guard('a full list', async () => {
    const c = conf('kinds-many', 'Mix'), all = {}; for (let i = 0; i < 3000; i++) all[(0xabc0000 + i).toString(16)] = { kind: 'movie', own: true, used: 2e9 }; c.write('kinds.json', { kinds: all });
    const p = await idle(c.dir); await done(p); await sleep(1200); t.ok(!(await text(p)).includes('Sorting') && (await p.report()).hits.filter(h => /^home:show:in/.test(h.id)).length === 2, 'what has no place in the file is sorted all the same');
    const a = (await p.report()).draws; await sleep(1000); t.ok((await p.report()).draws - a <= 2, 'once'); await p.stop(); t.same([Object.keys(kept(c)).length, Object.values(kept(c)).every(e => e.own)], [3000, true], "3000 in the file, the owner's own word stays");
  });
  if (part('away')) await t.guard('a chosen folder that is missing', async () => {
    const c = conf('kinds-away', 'Mix', 'Gone A', 'Gone B'), p = await idle(c.dir), left = () => c.read('settings.json').folders.map(f => path.basename(f)); await p.until(async () => /“Gone B” is not there/.test(await text(p)), 'its line'); await done(p);
    await p.point('home:away2'); await p.key('MBTN_RIGHT'); await p.until(async () => /Remove from Home/.test(await text(p)), 'the list'); await p.picture('sorted-away-menu'); await p.key('ESC'); t.same([(await p.report()).open, left()], ['page', ['Mix', 'Gone A', 'Gone B']], 'Escape closes it only');
    await p.point('home:away2'); await p.key('MBTN_RIGHT'); await p.click('popup:1'); await p.until(async () => /Nothing is deleted/.test(await text(p)), 'the note'); t.same([left(), fs.existsSync(at('Mix/Night Train/S01E01.mkv'))], [['Mix', 'Gone A'], true], 'removed, the files stay'); await p.picture('sorted-away-removed');
    for (let i = 0; i < 12 && (await p.report()).hot !== 'home:away1'; i++) await p.key('DOWN'); t.same((await p.report()).hot, 'home:away1', 'the arrow keys reach it'); await p.key('MENU'); await p.until(async () => (await p.report()).hits.some(h => h.id === 'popup:1'), 'the menu key'); await p.key('ENTER'); t.same(left(), ['Mix'], 'and by keys');
    t.same([(await text(p)).includes('is not there'), (await p.report()).page], [false, 'home'], 'the line has gone'); await p.stop();
  });
  t.end(since);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(stopAll);
