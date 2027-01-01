// node test/sorted.js : Home sorted into TV shows, Movies and Other.
const { Player, clip, sleep, stopAll, suite, make, idle, page, text, shows, patch, line, OUT } = require('./lib');
const fs = require('fs'), path = require('path');
const t = suite(), since = Date.now(), V = path.join(OUT, 'sorted-videos'), at = (...n) => path.join(V, ...n);
const clean = (p, what) => t.same(p.log.split('\n').filter(l => /\[home\]|traceback/.test(l) && !/LOOKED/.test(l)).slice(0, 3), [], what + ': no errors');
const eps = (dir, name = '', n = 2) => { for (let i = 1; i <= n; i++) clip(at(dir, `${name}S01E0${i}.mkv`)); };
const has = async (p, id) => (await p.report()).hits.some(h => h.id === id);
// The titles in each part of Home.
const parts = async p => {
  const out = {}; await p.send('mouse', 640, 400); for (let i = 0; i < 20; i++) await p.key('WHEEL_UP');
  for (let i = 0, now; i < 12; i++) {
    const r = await p.report();
    for (const l of r.text.split('\n').map(l => l.trim())) { if (['TV shows', 'Movies', 'Other'].includes(l)) out[now = l] = out[l] || []; else if (now && /^(Night|Old|Blue|Loose|Holiday|Quiet|Red|Clip|Green)/.test(l) && !Object.values(out).flat().includes(l)) out[now].push(l); }
    for (let k = 0; k < 2; k++) await p.key('WHEEL_DOWN');
  }
  for (const k in out) out[k].sort(); return out;
};
(async () => {
  fs.rmSync(V, { recursive: true, force: true });
  eps('Mix/Night Train/Season 1'); eps('Mix/Night Train/Season 2'); clip(at('Mix/Old Bridge (2010)/a.mkv')); for (let i = 1; i <= 2; i++) clip(at('Mix/Holiday/IMG_204' + i + '.mkv'));
  clip(at('Mix/Loose Show S01E01.mkv')); clip(at('Mix/Loose Reel 2015.mkv')); clip(at('Mix/Loose Thing.mkv'));
  for (const n of ['a', 'b']) clip(at('My Movies/Blue Lake', n + '.mkv')); clip(at('My Movies/Quiet Sea.mkv')); eps('TV/Red Door', 'Red Door '); clip(at('TV/Green Hill/a.mkv'));
  const all = ['Mix', 'My Movies', 'TV'].map(n => at(n)), make_one = (name, more) => { const c = make(name); patch(c.dir, 'scripts/home/title.lua', 'function title.of(path, top, all, length, pending, above, around)\n', 'function title.of(path, top, all, length, pending, above, around)\n    if length == 7200 then print("LOOKED " .. path) end\n'); c.write('settings.json', { folder: all[0], folders: all, posters: false, ...more }); return c; };
  const looked = p => (p.log.match(/LOOKED/g) || []).length;
  await t.guard('sorted', async () => {
    const c = make_one('sorted-config'); let p = await idle(c.dir), r;
    t.ok(await has(p, 'home:f1:in1') && !await has(p, 'home:show:in1') && looked(p) === 0 && !fs.existsSync(c.file('kinds.json')), 'off at first: Home by folders, nothing is looked into for it');
    await page(p, 'settings'); await line(p, 'settings:sorted'); t.same(c.read('settings.json').sorted, true, 'the switch'); await p.picture('sorted-switch'); await page(p, 'home');
    await p.until(async () => !(await text(p)).includes('Sorting') && await has(p, 'home:show:in1'), 'all of it sorted');
    t.same(await parts(p), { 'TV shows': ['Green Hill', 'Loose Show S01E01.mkv', 'Night Train', 'Red Door'], Movies: ['Blue Lake', 'Loose Reel 2015.mkv', 'Old Bridge (2010)', 'Quiet Sea.mkv'], Other: ['Holiday', 'Loose Thing.mkv'] }, 'what is what');
    await page(p, 'home'); await p.until(async () => /2 seasons/.test(await text(p)), 'the counts'); await p.settled(); await sleep(1500); await p.picture('sorted-home');
    // Put right by hand: a folder and a video.
    await p.send('mouse', 640, 400); for (let i = 0; i < 20; i++) await p.key('WHEEL_DOWN'); await p.picture('sorted-home-below');
    await p.point('home:other:in1'); await p.key('MBTN_RIGHT'); await shows(p, 'This is a movie'); await p.picture('sorted-menu'); await p.click('popup:2');
    await t.soon(async () => (await parts(p))['TV shows'].includes('Holiday'), true, 'a folder to the TV shows');
    for (let i = 0; i < 20; i++) await p.key('WHEEL_DOWN'); await p.point('home:other:in1'); await p.key('MBTN_RIGHT'); await p.click('popup:2'); await t.soon(async () => (await parts(p)).Other, undefined, 'the last one of Other: that part goes'); t.ok((await parts(p)).Movies.includes('Loose Thing.mkv'), 'a video to the movies'); await p.key('HOME'); await p.picture('sorted-two');
    // Show all, and back.
    await page(p, 'home'); await p.click('home:show:all'); r = await p.report(); t.ok(r.page === 'folder' && r.text.includes('TV shows') && r.hits.filter(h => /^folder:in/.test(h.id)).length === 5, 'Show all'); await p.picture('sorted-all');
    await p.click('folder:in5'); await p.until(async () => await p.get('path') === at('Mix/Loose Show S01E01.mkv') && await p.get('time-pos') > 0, 'the video'); await p.key('h'); await p.until(async () => (await p.report()).open === 'page' && await p.get('idle-active'), 'back'); await p.settled(); r = await p.report();
    t.same([r.page, r.hot, r.text.includes('Night Train')], ['folder', 'folder:in5', true], 'a video from there leads back there');
    await p.key('ESC'); t.same((await p.report()).page, 'home', 'back to Home'); await page(p, 'folder'); t.ok(await has(p, 'folder:top3'), 'My folders keeps the real folders'); clean(p, 'sorted'); await p.stop();
    const kept = Object.values(c.read('kinds.json').kinds); t.same([kept.length, kept.filter(e => e.own).length], [7, 2], 'kept on the disk'); t.ok(!/sorted-videos|Night|Holiday/.test(fs.readFileSync(c.file('kinds.json'), 'utf8')), 'without names');
    // Another start: at once, and only what has changed is looked into.
    clip(at('Mix/Night Train/x.mkv')); p = await idle(c.dir); r = await parts(p); t.ok(r['TV shows'].includes('Night Train') && r['TV shows'].includes('Holiday') && r.Movies.includes('Loose Thing.mkv') && !(await text(p)).includes('Sorting'), 'the next start: there at once');
    await p.until(() => looked(p) === 1, 'the changed one'); await sleep(600); t.same(looked(p), 1, 'only the changed folder is looked into again');
    await page(p, 'settings'); await line(p, 'settings:sorted'); await page(p, 'home'); t.ok(await has(p, 'home:f1:in1'), 'off again: by folders'); clean(p, 'again'); await p.stop();
  });
  await t.guard('damaged, away, playing', async () => {
    const c = make_one('sorted-odd', { sorted: true, folders: [...all, 'Q:\\Away'] }); c.write('kinds.json', { kinds: { xyz: 1, ab: { kind: 'nonsense' }, cd: { kind: 'show', time: 'x', used: 'y' } } });
    let p = await idle(c.dir); await p.send('mouse', 640, 400); await p.until(async () => { await p.key('WHEEL_DOWN'); return /“Away” is not there/.test(await text(p)); }, 'the line about the missing one', 20000); t.ok((await parts(p))['TV shows'].length > 0, 'the others are there'); await p.picture('sorted-away'); clean(p, 'odd'); await p.stop();
    fs.rmSync(c.file('kinds.json'), { force: true }); p = await Player.start(c.dir, [at('Mix/Loose Thing.mkv')]); await p.until(async () => await p.get('time-pos') > 0.5, 'playing'); await sleep(1000); t.same([looked(p), fs.existsSync(c.file('kinds.json'))], [0, false], 'nothing while a video plays'); await p.stop();
  });
  await t.guard('Arabic names', async () => {
    const A = ['أفلام ومسلسلات', 'أفلام', 'مسلسلات'], own = ['شيء', 'الطريق', 'الباب']; A.forEach((a, i) => { clip(at('عربي', a, own[i], 'a.mkv')); clip(at('عربي', a, own[i], 'b.mkv')); }); clip(at('عربي', A[0], 'الموسم الأول', 'a.mkv')); clip(at('عربي', A[0], 'الحارة', 'الحلقة 1.mkv')); clip(at('عربي', A[0], 'الحارة', 'الحلقة 2.mkv'));
    const c = make('sorted-arabic'), list = A.map(a => at('عربي', a)); c.write('settings.json', { folder: list[0], folders: list, posters: false, sorted: true }); const p = await idle(c.dir); await p.until(async () => !(await text(p)).includes('Sorting') && await has(p, 'home:other:in1'), 'sorted');
    for (const [g, name, n] of [['show', 'the folder called series, episodes, and a season', 3], ['movie', 'the folder called films', 1], ['other', 'one called both says nothing', 1]]) t.same((await p.report()).hits.filter(h => h.id.startsWith('home:' + g + ':in')).length, n, name);
    await sleep(1000); await p.picture('sorted-arabic'); clean(p, 'Arabic'); await p.stop();
  });
  t.end(since);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(stopAll);
