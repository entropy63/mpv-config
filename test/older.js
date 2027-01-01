// node test/older.js : the version before (1.0.0: one folder) starts with a settings file that this one has written, and keeps what it does not know.
const { clip, stopAll, suite, make, idle, page, text, line, OUT, ROOT } = require('./lib');
const { execFileSync } = require('child_process'), fs = require('fs'), path = require('path');
const t = suite(), since = Date.now(), V = path.join(OUT, 'older-videos'), at = (...n) => path.join(V, ...n);
(async () => {
  fs.rmSync(V, { recursive: true, force: true }); for (const d of ['One/Alpha', 'Two/Beta']) clip(at(d, 'a.mkv'));
  await t.guard('the version before', async () => {
    // Written by this version, by its own pages.
    const c = make('older-new'); c.write('settings.json', { folder: at('One'), folders: [at('One'), at('Two')], hold: 3, posters: false }); let p = await idle(c.dir); await page(p, 'settings'); await line(p, 'settings:sorted'); await page(p, 'home'); await p.until(async () => (await p.report()).hits.some(h => h.id === 'home:movie:in2') && !(await text(p)).includes('Sorting'), 'sorted'); await p.stop();
    const was = c.read('settings.json'); t.same([was.sorted, was.folders.length, was.folder, c.names().includes('kinds.json')], [true, 2, at('One'), true], 'what this version writes');
    const old = path.join(OUT, 'older-config'); fs.rmSync(old, { recursive: true, force: true }); fs.mkdirSync(old, { recursive: true });
    execFileSync('C:/Windows/System32/tar.exe', ['-xf', '-', '-C', old], { input: execFileSync('git', ['archive', '--format=tar', '1232ff2', 'config'], { cwd: ROOT, maxBuffer: 1 << 28 }) });
    process.env.TEST_CONFIG = path.join(old, 'config'); const o = make('older-old'); delete process.env.TEST_CONFIG; t.ok(!fs.existsSync(path.join(o.dir, 'scripts/home/kinds.lua')), 'really the one before');
    for (const f of c.names()) fs.cpSync(c.file(f), o.file(f), { recursive: true });
    p = await idle(o.dir); const r = await p.report(); t.ok(r.text.includes('My folder') && r.text.includes('Alpha') && r.hits.some(h => h.id === 'home:in1'), 'it starts, with the first folder');
    await page(p, 'settings'); await p.click('settings:posters'); const now = o.read('settings.json'); t.same([now.posters, now.folders, now.sorted, now.hold], [true, was.folders, true, 3], 'it saves, and keeps the list and the switch');
    t.same(p.log.split('\n').filter(l => /\[home\]|traceback/.test(l)).slice(0, 3), [], 'no errors'); await p.stop();
  });
  fs.rmSync(V, { recursive: true, force: true }); t.end(since);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(stopAll);
