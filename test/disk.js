// node test/disk.js : files that are locked or cannot be written, a full disk, drives that sleep or answer late.
const { Player, clip, sleep, stopAll, suite, patch, hold, make, IDLE, idle, page, text, shows, plays, OUT } = require('./lib');
const fs = require('fs'), path = require('path');
const t = suite(), since = Date.now(), V = path.join(OUT, 'disk-videos');
const A = clip(path.join(V, 'A.mkv')), B = clip(path.join(V, 'B.mkv')), now = Math.floor(Date.now() / 1000);
const guard = (...a) => t.guard(...a);
const NODE = process.execPath.replace(/\\/g, '/');
// Nothing can be written to a file named in saved/full while it is there.
const full = c => patch(c.dir, 'scripts/home/store.lua', '    local f, err = io.open(new, "wb")\n', `    local full = io.open(store.path("full"))
    local what = full and full:read("*a") or ""
    if full then full:close(); print("REFUSED " .. name) end
    local f, err = nil, "made by the test"
    if not (full and name:find(what, 1, true)) then f, err = io.open(new, "wb") end\n`);
// The waits of the store, shorter.
const quick = c => patch(c.dir, 'scripts/home/store.lua', '{ 1, 5, 30 }', '{ 0.2, 0.4, 0.8 }');
const tries = (p, name) => (p.log.match(new RegExp('REFUSED ' + name, 'g')) || []).length;

(async () => {
  await guard('a locked file', async () => {
    const c = make('saved-locked');
    c.write('settings.json', { sub_size: 57 }); c.write('history.json', { items: [{ path: B, length: 20, pos: 9, time: now }] });
    const free = [await hold(c.file('settings.json')), await hold(c.file('history.json'))];
    const p = await Player.start(c.dir, [A]); await plays(p);
    await page(p, 'settings'); await p.click('settings:next'); await p.key('ESC'); await p.set('pause', true); await p.settled();
    for (const f of free) await f();
    await p.until(() => c.read('settings.json').next === false && c.read('history.json').items.length === 2, 'the kept changes', 12000);
    t.same([c.read('settings.json').sub_size, c.read('history.json').items.map(e => path.basename(e.path))], [57, ['A.mkv', 'B.mkv']], 'changes are written later, nothing is lost');
    t.same(await p.get('sub-font-size'), 57, 'and the settings that could not be read count as soon as they can');
  });
  await guard('a full disk', async () => {
    const c = make('disk-full'); full(c);
    // Damaged, and the disk is full: the good one before it must survive every attempt.
    c.write('settings.json', '{"sub'); c.write('settings.json.old', { sub_size: 57, hold: 3 }); c.write('full', 'settings');
    let p = await idle(c.dir); await page(p, 'settings');
    t.same(await p.get('sub-font-size'), 57, 'the .old one counts');
    await p.click('settings:next'); await p.click('settings:resume');
    fs.rmSync(c.file('full')); await p.until(() => fs.existsSync(c.file('settings.json')), 'saving');
    await t.soon(() => { const s = c.read('settings.json'); return [s.hold, s.next, s.resume, s.sub_size]; }, [3, false, false, 57], 'after two saves nothing is lost');
    await p.stop();
    // Only .old is there: Windows stopped halfway, or the disk was full in the last session.
    c.write('settings.json.old', { sub_size: 62 }); fs.rmSync(c.file('settings.json'));
    p = await idle(c.dir); t.same(await p.get('sub-font-size'), 62, 'a missing file with a good .old is not empty');
    await page(p, 'settings'); await p.click('settings:next'); await p.stop();
    t.same(c.read('settings.json'), { sub_size: 62, next: false }, 'nor when it is saved');
  });
  await guard('a file that can never be written', async () => {
    const c = make('disk-never'); full(c); quick(c); c.write('full', 'history');
    let p = await Player.start(c.dir, [A]); await plays(p);
    for (let i = 0; i < 8; i++) { await p.set('pause', i % 2 === 0); await sleep(300); }
    await p.until(() => /history.json cannot be saved/.test(p.log), 'giving up'); await sleep(1200); await p.set('pause', true); await sleep(300);
    t.same([tries(p, 'history'), (p.log.match(/cannot be saved/g) || []).length], [4, 1], 'tried four times, then no more, one line in the log');
    await page(p, 'history'); t.ok((await text(p)).includes('A.mkv'), 'the history works until mpv closes');
    const says = async () => (await text(p)).includes("Changes can't be saved here");
    await page(p, 'settings'); t.ok(await says(), 'Settings says it');
    await p.click('settings:next'); t.same(c.read('settings.json').next, false, 'other files are saved');
    await p.until(async () => !await says(), 'the note to go'); await page(p, 'keys'); await page(p, 'settings'); t.ok(!await says(), 'once');
    await p.key('ESC'); await p.key('h'); await p.until(says, 'the note on Home', 3000); t.ok(true, 'and Home, once');
    fs.rmSync(c.file('full')); await p.stop(); t.same(c.read('history.json').items.length, 1, 'closing tries once more');
  });
  await guard('nothing can be written', async () => {
    const c = make('disk-off'); quick(c); fs.rmdirSync(c.saved); fs.writeFileSync(c.saved, '');
    const p = await Player.start(c.dir, [A, '--msg-level=all=v']); await plays(p);
    for (let i = 0; i < 6; i++) { await p.set('pause', i % 2 === 0); await sleep(120); }
    await p.until(() => /history.json cannot be saved/.test(p.log), 'giving up');
    t.ok(!p.log.includes('cmd.exe'), 'no other program is started for it');
    await page(p, 'settings'); t.ok((await text(p)).includes("Changes can't be saved here"), 'Settings says it');
    await p.click('settings:next'); await p.key('ESC'); await page(p, 'history'); t.ok((await text(p)).includes('A.mkv'), 'the history still works until mpv closes');
  });
  await guard('a drive that is asked again', async () => {
    const c = make('disk-again');
    // C: counts as another drive here. It answers after 0.7 s; each answer holds for 1 s.
    patch(c.dir, 'scripts/home/drives.lua', 'local own = root_of(store.path())', 'local own = "none"');
    patch(c.dir, 'scripts/home/drives.lua', 'KEEP = 3, 30, 60', 'KEEP = 3, 30, 1');
    fs.writeFileSync(path.join(c.dir, 'slow.js'), "setTimeout(() => {}, 700)");
    patch(c.dir, 'scripts/home/drives.lua', '"icacls.exe"', `"${NODE}", "${c.dir.replace(/\\/g, '/')}/slow.js"`);
    // Every picture of the page, to see cards come and go.
    patch(c.dir, 'scripts/home/ui.lua', '    self.osd:update()\n    ui.draws', '    if self.name == "page" and pages_seen and not self.osd.data:find("A.mkv") then print("FLICKER") end\n    if self.osd.data:find("A.mkv") then pages_seen = true end\n    self.osd:update()\n    ui.draws');
    c.write('settings.json', { folder: V }); c.write('history.json', { items: [{ path: A, length: 20, pos: 9, time: now }] });
    let p = await idle(c.dir); await shows(p, 'B.mkv'); const cards = (await p.report()).hits.length;
    await sleep(1300); await page(p, 'home'); t.same((await p.report()).hits.length, cards, 'asked again: the cards stay'); await sleep(900);
    t.ok(!p.log.includes('FLICKER'), 'and never leave');
    await sleep(1300); await p.click('home:in2'); await p.until(async () => await p.get('path') === B, 'the first click to open it', 600); t.ok(true, 'the first click after the minute opens the video'); await p.stop();
    // No answer yet: the click counts as soon as there is one.
    const first = () => c.write('history.json', { items: [{ path: A, length: 20, pos: 9, time: now }] }); first();
    p = await Player.start(c.dir, IDLE); await p.click('nav:history'); await p.until(async () => (await p.report()).hits.some(h => h.id === 'history:1'), 'the row');
    await p.click('history:1'); t.ok((await text(p)).includes('Waiting for the drive') || await p.get('path') === A, 'a click before the answer: ' + (await text(p)).slice(-80));
    await p.until(async () => await p.get('path') === A, 'the video', 3000); t.ok(true, 'opens with the answer'); await p.stop();
    fs.writeFileSync(path.join(c.dir, 'slow.js'), "setTimeout(() => {}, 2000)"); first();
    p = await Player.start(c.dir, IDLE); await p.click('nav:history'); await p.click('history:1'); await p.key('DOWN'); await sleep(2500);
    t.same(await p.get('idle-active'), true, 'not when the owner did something else meanwhile');
  });
  await guard('a drive that does not answer', async () => {
    const c = make('saved-drive');
    // Everything on Q: takes 4 s here, as on a drive that is asleep or gone.
    patch(c.dir, 'scripts/home/main.lua', 'local files = require "files"', `local U = require "mp.utils"
for _, n in ipairs { "file_info", "readdir" } do local was = U[n]; U[n] = function(p, ...)
    if p:match("^[Qq]:") then print("TOUCHED " .. p); local e = os.clock() + 4; while os.clock() < e do end end
    return was(p, ...) end end
local files = require "files"`);
    patch(c.dir, 'scripts/home/drives.lua', '"icacls.exe"', `"${process.execPath.replace(/\\/g, '/')}", "${path.join(__dirname, 'asleep.js').replace(/\\/g, '/')}"`);
    c.write('settings.json', { folder: 'Q:\\Films' });
    c.write('history.json', { items: [{ path: 'Q:\\Films\\Far.mkv', length: 5400, pos: 900, time: now }, { path: A, length: 20, pos: 9, time: now - 9 }] });
    const p = await Player.start(c.dir, IDLE, { wait: false }); await p.until(() => p.get('user-data').then(() => true), 'mpv');
    let at = Date.now(); await shows(p, 'A.mkv', 15000); const first = Date.now() - at;
    t.ok(first < 1500, 'Home is there at once: ' + first + ' ms');
    await shows(p, 'its drive is not connected', 6000); const said = Date.now() - at;
    t.ok(said > 2000 && said < 5000, 'after the time limit it says so: ' + said + ' ms');
    at = Date.now(); for (const n of ['history', 'home', 'history']) await page(p, n); await shows(p, 'Not found');
    t.ok(Date.now() - at < 2000, 'and remembers it: ' + (Date.now() - at) + ' ms for three pages');
    t.ok(!p.log.includes('TOUCHED'), 'the drive itself is left alone');
    await p.click('history:1'); t.ok(/Waiting for the drive|is not there any more/.test(await text(p)), 'a click says so too: ' + (await text(p)).slice(-90));
  });
  await guard('the subtitle search and a drive that does not answer', async () => {
    const start = async (name, helper) => {
      const c = make(name);
      patch(c.dir, 'scripts/home/drives.lua', 'local own = root_of(store.path())', 'local own = "none"');
      fs.writeFileSync(path.join(c.dir, 'slow.js'), helper);
      patch(c.dir, 'scripts/home/drives.lua', '"icacls.exe"', `"${NODE}", "${c.dir.replace(/\\/g, '/')}/slow.js"`);
      // Signed in, but without a key: no site is asked. Reading the video takes 3 s, as from a drive that is waking up.
      patch(c.dir, 'scripts/subtitles/engine.lua', 'return site.ready(secrets.get(site.id)) end', 'return true end');
      patch(c.dir, 'scripts/subtitles/hash.lua', 'return function(path)\n', 'return function(path)\n    print("READS"); local e = os.clock() + 3; while os.clock() < e do end\n');
      const p = await Player.start(c.dir, [A, '--loop-file=inf']); await plays(p); return p;
    };
    const there = async p => (await p.get('input-bindings')).some(b => b.priority >= 0 && b.cmd.includes('subtitles/subtitles-key'));
    let p = await start('disk-search', 'setTimeout(() => {}, 9000)'), at = Date.now();
    await p.send('keypress', 'Ctrl+d'); await p.until(() => there(p), 'the window'); let took = Date.now() - at; t.ok(took < 700, 'the window is there at once: ' + took + ' ms');
    at = Date.now(); await p.send('loadfile', B); await p.until(async () => await p.get('path') === B && await p.get('time-pos') > 0, 'the next video'); took = Date.now() - at;
    t.ok(took < 1500, 'and so is the next video: ' + took + ' ms');
    await sleep(3500); t.ok(!p.log.includes('READS'), 'no answer: the video is not read');
    await p.send('keypress', 'Ctrl+d'); await sleep(3500); t.ok(await there(p) && !p.log.includes('READS'), 'nor when the window stays open'); await p.stop();
    p = await start('disk-search-2', 'setTimeout(() => {}, 600)');
    await p.send('keypress', 'Ctrl+d'); await p.until(() => there(p), 'the window'); await sleep(200); t.ok(!p.log.includes('READS'), 'not before the drive has answered');
    await p.until(() => p.log.includes('READS'), 'reading', 2500); t.ok(true, 'then it is');
  });
  t.end(since);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(stopAll);
