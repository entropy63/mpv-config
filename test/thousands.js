// node test/thousands.js : sorted Home over 2000 folders: nothing stands still, and the next start draws it at once.
const { sleep, stopAll, suite, make, idle, page, text, patch, OUT, plays, clip } = require('./lib');
const fs = require('fs'), path = require('path');
const t = suite(), since = Date.now(), V = path.join(OUT, 'thousands-videos'), N = Number(process.env.MANY || 2000);
// Writes down how long the longest piece of work, sorting and drawing took: user-data/times.
const timed = dir => {
  const wrap = (name, call) => `local a = mp.get_time()\n    local r = ${call}\n    TIMES = TIMES or {}; local o = TIMES["${name}"] or { n = 0, most = 0, all = 0 }; TIMES["${name}"] = o; local d = (mp.get_time() - a) * 1000; o.n, o.most, o.all = o.n + 1, math.max(o.most, d), o.all + d\n    return r\n`;
  patch(dir, 'scripts/home/kinds.lua', 'local function work()\n', `local work, work_\nfunction work()\n    ${wrap('tick', 'work_()')}end\nfunction work_()\n`);
  patch(dir, 'scripts/home/pages.lua', 'local function groups()\n', `local groups_\nlocal function groups()\n    if seen.groups and seen.groups.version == kinds_of.version then return seen.groups end\n    ${wrap('sort', 'groups_()')}end\nfunction groups_()\n`);
  patch(dir, 'scripts/home/ui.lua', 'function Panel:show()\n', `function Panel:show()\n    ${wrap('draw', 'self:show_()')}end\nfunction Panel:show_()\n`);
  patch(dir, 'scripts/home/inside.lua', 'local function work()\n', `local work, work_\nfunction work()\n    ${wrap('look inside', 'work_()')}end\nfunction work_()\n`);
  patch(dir, 'scripts/home/main.lua', 'mp.register_script_message("report-keys"', 'mp.register_script_message("times", function(clear) mp.set_property_native("user-data/times", { now = TIMES or {} }); if clear then TIMES = {} end end)\nmp.register_script_message("report-keys"');
};
const times = async (p, clear) => { await p.set('user-data/times', {}); await p.send('script-message-to', 'home', 'times', ...(clear ? ['yes'] : [])); return (await p.until(async () => { const v = await p.get('user-data/times'); return v && v.now && v; }, 'the times')).now; };
const show = o => Object.entries(o).map(([k, v]) => `${k} ${v.n}x, longest ${v.most.toFixed(1)} ms, all ${v.all.toFixed(0)} ms`).join('; ');
const sorted = async p => !(await text(p)).includes('Sorting') && (await p.report()).hits.some(h => h.id === 'home:show:in1');
(async () => {
  fs.rmSync(V, { recursive: true, force: true });
  for (let i = 0; i < N; i++) { const k = i % 4, d = path.join(V, k === 0 ? `Old Film ${i} (${1950 + i % 70})` : k === 1 ? 'Holiday ' + i : 'Show ' + i); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, k > 1 ? 'S01E01.mkv' : 'a.mkv'), ''); }
  clip(path.join(V, 'Loose S01E01.mkv'));
  await t.guard('thousands', async () => {
    const start = async sorting => { const c = make('thousands-config'); timed(c.dir); c.write('settings.json', { folder: V, posters: false, sorted: sorting }); return c; };
    let c = await start(false), p = await idle(c.dir), a = p.began; await p.until(async () => (await p.report()).hits.some(h => h.id === 'home:in1'), 'Home'); const plain = Date.now() - a; await p.stop();
    c = await start(true); p = await idle(c.dir); await p.until(() => sorted(p), 'all sorted', 300000); const first = Date.now() - p.began; let m = await times(p, true);
    console.log(`first time, all sorted: ${first} ms; ${show(m)}`);
    t.ok(first < 30000 && m.tick.most < 800 && m.draw.most < 800 && m.sort.most < 800, 'no piece of work holds up the page: ' + show(m));
    // Keys go on at once, and nothing goes on by itself.
    await sleep(1500); const d = (await p.report()).draws; await sleep(1500); t.ok((await p.report()).draws - d <= 2, 'then it rests'); const k = Date.now(); for (let i = 0; i < 10; i++) await p.key('DOWN'); console.log(`ten keys: ${Date.now() - k} ms`);
    await page(p, 'folder'); await page(p, 'home'); await p.click('home:show:all'); t.ok((await p.report()).hits.some(h => h.id === 'folder:in1'), 'Show all');
    await p.stop(); const size = fs.statSync(c.file('kinds.json')).size;
    // The next start, from the file.
    p = await idle(c.dir); await p.until(() => sorted(p), 'Home from the file'); const next = Date.now() - p.began; m = await times(p, true); console.log(`from the file (${size} bytes): ${next} ms, without sorting ${plain} ms; ${show(m)}`);
    t.ok(next - plain < 1500, `drawn from the file ${next} ms after the start, without sorting after ${plain} ms`);
    await sleep(4000); m = await times(p, true); console.log('looking at the change times: ' + show(m)); t.ok(!m.tick || m.tick.most < 300, 'in small pieces'); await sleep(1500); m = await times(p, true); t.ok(!m.tick && !m['look inside'], 'then nothing: ' + show(m));
    // And nothing at all while a video plays.
    await p.send('loadfile', path.join(V, 'Loose S01E01.mkv')); await plays(p); await sleep(500); await times(p, true); await sleep(1500); m = await times(p); t.same(Object.keys(m), [], 'nothing while a video plays'); await p.stop();
  });
  fs.rmSync(V, { recursive: true, force: true }); t.end(since);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(stopAll);
