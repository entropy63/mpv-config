// node test/added.js [keep | choice | hard | store | list | time <config>] : subtitles that a person adds are there again.
// mpv runs "sub-add <file>" for a subtitle that is dropped into its window, and the menu and other programs do the same:
// so do these tests. A real drop needs the pointer.
const { Player, clip, sleep, stopAll, suite, make, hold, patch, OUT } = require('./lib');
const fs = require('fs'), path = require('path'), http = require('http'), { spawnSync } = require('child_process');
const t = suite(), since = Date.now(), only = process.argv[2], V = path.join(OUT, 'added-' + (only || 'all'), 'videos'), D = path.join(V, '../Downloads ملفات');
const part = async (name, what, fn) => { if (!only || only === name) { for (const d of [V, D]) { fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true }); } await t.guard(what, fn); } };
fs.rmSync(path.join(V, '..'), { recursive: true, force: true }); fs.mkdirSync(V, { recursive: true }); fs.mkdirSync(D, { recursive: true });
const film = (name, dir = V) => clip(path.join(dir, name), { hue: 70 });
const srt = (says = 'Hello') => `1\n00:00:00,000 --> 00:00:19,000\n${says}\n`;
const file = (name, text = srt(name), dir = D) => { const f = path.join(dir, name); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(f, text); return f; };
const INDEX = 'subtitles/index.json';
const index = c => { try { return c.read(INDEX); } catch { return {}; } };
const entry = (c, video) => Object.entries(index(c)).find(([k]) => k.toLowerCase() === video.replace(/\\/g, '/').toLowerCase())?.[1];
const copies = c => { try { return fs.readdirSync(c.file('subtitles')).filter(n => !/^index\.json/.test(n)).sort(); } catch { return []; } };
const loaded = p => p.until(async () => await p.get('time-pos') != null && await p.get('seekable') != null, 'the video');
const start = async (c, video, ...args) => { const p = await Player.start(c.dir, ['--pause', '--msg-level=subtitles=v,cplayer=trace', ...args, video]); await loaded(p); return p; };
const subs = async p => (await p.get('track-list')).filter(x => x.type === 'sub');
const list = async p => (await subs(p)).map(x => [x.title, x.lang || '', x.selected]);
const names = async p => (await subs(p)).map(x => (x.selected ? '*' : '') + x.title);
const add = async (p, f, ...more) => { const r = await p.send('sub-add', f, ...more); if (r.error !== 'success') throw new Error('sub-add: ' + r.error); };
const says = async p => { await p.until(async () => await p.get('sub-text'), 'the words', 4000).catch(() => { }); return p.get('sub-text'); };
const kept = (c, video, n, what = 'kept') => t.soon(() => entry(c, video)?.files?.length || 0, n, what);
const shown = (p, words) => p.until(() => p.log.includes(words), 'the line ' + words, 5000).then(() => true, () => false);
const errors = p => t.same(p.log.split('\n').filter(l => /\[home\].*(rror|\.lua:)|\[subtitles\].*(rror|\.lua:)|stack traceback|Lua error/.test(l)).slice(0, 3), [], 'no errors');
// Ends an mpv of our own at once, as when the PC stops.
const crash = async p => { spawnSync('taskkill', ['/pid', String(p.child.pid), '/t', '/f']); await p.gone; };
const plays = (p, v) => p.until(async () => (await p.get('path')) === v && await p.get('time-pos') != null, 'the video ' + path.basename(v));

(async () => {
  await part('keep', 'added and there again', async () => {
    const c = make('added-keep'), v = film('One.mkv'), a = file('حلقة مترجمة.ar.srt', srt('مرحبا'));
    let p = await start(c, v); await add(p, a); await kept(c, v, 1, 'written when it is added');
    t.same(copies(c), ['حلقة مترجمة.ar.srt'], 'a copy');
    await p.set('sub-delay', -1.5); await sleep(2400); await crash(p); fs.rmSync(a);
    p = await start(c, v); t.same(await list(p), [['حلقة مترجمة.ar.srt', 'ar', true]], 'after a crash and without the original: there, chosen, title and language');
    t.same([await says(p), await p.get('sub-delay')], ['مرحبا', -1.5], 'its words and its timing'); errors(p); await p.stop();
    p = await start(c, v); t.same(await list(p), [['حلقة مترجمة.ar.srt', 'ar', true]], 'and once more, no double'); t.same(copies(c).length, 1, 'one copy');
    // Another video has nothing of it, also in the same mpv; coming back it is there.
    const two = film('Two.mkv'); await p.send('loadfile', two); await plays(p, two); t.same(await list(p), [], 'not in another video');
    await p.send('loadfile', v); await plays(p, v); await t.soon(() => names(p), ['*حلقة مترجمة.ar.srt'], 'back in the same mpv'); errors(p); await p.stop();

    // Title and language that whoever added it gave; a name with spaces, quotes and braces; a very long path.
    const w = film("What's {this} [x] 'n' that.mkv"), odd = file("it's {b1} a name [with] %20 & spaces.srt"), deep = file('deep.srt', srt('deep'), path.join(D, ...Array(5).fill('a folder with a long name '.repeat(3).trim())));
    t.ok(deep.length > 300, 'a long path: ' + deep.length);
    p = await start(c, w); await add(p, odd, 'select', 'My own title', 'de'); await kept(c, w, 1); await add(p, deep); await kept(c, w, 2, 'the long path'); await p.stop(); fs.rmSync(odd);
    p = await start(c, w); t.same(await list(p), [['My own title', 'de', false], ['deep.srt', '', true]], 'title and language as given, the last one on'); t.same(await says(p), 'deep', 'words of the long path'); errors(p); await p.stop();

    // The same one twice, also by another spelling, and a second download of the same.
    const d = film('Double.mkv'), s = file('same.srt'), s2 = file('same (1).srt', srt('same.srt'));
    p = await start(c, d); await add(p, s); await kept(c, d, 1); await add(p, s.replace(/\\/g, '/')); await t.soon(() => names(p), ['*same.srt'], 'twice: once in the list'); await add(p, s2); await t.soon(async () => (await names(p)).length, 1, 'the same words under another name: once');
    await add(p, s, 'auto'); await t.soon(async () => (await names(p)).length, 1, 'added without choosing it: once'); await t.soon(async () => (await subs(p))[0].selected, true, 'and still on'); await p.stop();
    p = await start(c, d); t.same((await names(p)).length, 1, 'and once the next time'); await add(p, s2); await t.soon(async () => (await names(p)).length, 1, 'added again to its copy: once'); t.same((await subs(p))[0].selected, true, 'on'); t.same(entry(c, d).files.length, 1, 'one entry'); await p.stop();

    // Corrected by the person: the new one counts. Older or gone: the copy.
    const n = film('Newer.mkv'), o = file('words.srt', srt('first')); p = await start(c, n); await add(p, o); await kept(c, n, 1); await p.stop();
    fs.writeFileSync(o, srt('corrected')); fs.utimesSync(o, new Date(), new Date(Date.now() + 5000)); const at = fs.statSync(o).mtimeMs;
    p = await start(c, n); t.same([await says(p), await names(p)], ['corrected', ['*words.srt']], 'a newer original is taken'); await p.stop(); t.same([fs.readFileSync(o, 'utf8'), fs.statSync(o).mtimeMs], [srt('corrected'), at], 'the original is as it was');
    fs.writeFileSync(o, srt('an old one')); fs.utimesSync(o, new Date(), new Date(Date.now() - 1e8)); p = await start(c, n); t.same(await says(p), 'corrected', 'an older one is not'); await p.stop();
    fs.rmSync(o); p = await start(c, n); t.same(await says(p), 'corrected', 'gone: the copy'); errors(p); await p.stop();

    // What mpv finds itself beside the video is not copied; another name in the same folder is.
    const b = film('Beside.mkv'), own = file('Beside.en.srt', srt('own'), V), other = file('another.srt', srt('other'), V);
    p = await start(c, b); t.same(await names(p), ['*en.srt'], 'found by mpv'); const n0 = copies(c).length; await add(p, own); await t.soon(async () => (await names(p)).length, 1, 'the found one added by hand: once'); await sleep(300); t.same([entry(c, b), copies(c).length], [undefined, n0], 'nothing kept');
    await add(p, other); await kept(c, b, 1, 'another name'); await p.stop();
    p = await start(c, b); t.same((await names(p)).length, 2, 'both, no double'); t.same((await subs(p)).find(x => x.selected).title, 'another.srt', 'the added one on'); await p.stop();
    // Later the person puts it beside the video under its name: mpv finds it, the copy is not needed any more.
    fs.renameSync(other, path.join(V, 'Beside.ar.srt')); p = await start(c, b); t.same((await subs(p)).map(x => [x.lang, x.selected]).sort(), [['ar', true], ['en', false]], 'put beside it later: once, and on'); await p.stop();
    const z = film('Now.mkv'); p = await start(c, z); const beside = file('Now.ar.srt', srt('now'), V); await add(p, beside); await sleep(400); t.same(entry(c, z), undefined, 'saved beside it while it plays: mpv will find it'); await p.stop();
    p = await start(c, z); t.same((await names(p)).length, 1, 'once'); errors(p); await p.stop();
  });

  await part('choice', 'which one is on', async () => {
    const c = make('added-choice'), v = film('One.mkv'), [a, b, d] = ['a.srt', 'b.srt', 'd.srt'].map(n => file(n)); file('One.en.srt', srt('own'), V);
    let p = await start(c, v); for (const f of [a, b, d]) await p.send('sub-add', f); await kept(c, v, 3, 'three at once'); await p.stop();
    p = await start(c, v); t.same(await names(p), ['en.srt', 'a.srt', 'b.srt', '*d.srt'], 'all there, the last one on');
    await p.set('sid', 3); await sleep(1500); await crash(p); p = await start(c, v); t.same(await names(p), ['en.srt', 'a.srt', '*b.srt', 'd.srt'], 'another one chosen, then a crash');
    await p.set('sid', 1); await p.stop(); p = await start(c, v); t.same(await names(p), ['*en.srt', 'a.srt', 'b.srt', 'd.srt'], 'the one of the video chosen');
    await p.set('sid', 'no'); await p.stop(); p = await start(c, v); t.same([await names(p), await p.get('sid')], [['en.srt', 'a.srt', 'b.srt', 'd.srt'], false], 'none chosen: none, and all in the list');
    // A number from mpv's own file must not point to another track: one more is found beside the video now.
    await p.set('sid', 2); await p.stop(); file('One.ar.srt', srt('new'), V); p = await start(c, v); t.same((await subs(p)).filter(x => x.selected).map(x => x.title), ['a.srt'], 'one more beside it: still the same one on'); await p.stop(); fs.rmSync(path.join(V, 'One.ar.srt'));
    p = await start(c, v); t.same(await names(p), ['en.srt', '*a.srt', 'b.srt', 'd.srt'], 'and one less'); await p.stop();
    // The command line goes first. Not with the switch of "go on where I stopped" either.
    p = await start(c, v, '--sid=1'); t.same((await names(p))[0], '*en.srt', '--sid'); await p.stop();
    p = await start(c, v, '--no-resume-playback', '--no-save-position-on-quit'); await p.set('sid', 4); await p.stop(); p = await start(c, v, '--no-resume-playback'); t.same(await names(p), ['en.srt', 'a.srt', 'b.srt', '*d.srt'], 'kept without going on'); await p.stop();
    p = await start(c, v, '--sub-file=' + b); t.same((await names(p)).map(n => n.replace('*', '')).sort(), ['a.srt', 'b.srt', 'd.srt', 'en.srt'], 'one of them on the command line: once'); await p.stop();
    // The next video in the same mpv is as if there had been none.
    const w = film('Two.mkv'); file('Two.en.srt', srt('two'), V); file('Two.xx.srt', srt('twoo'), V); p = await start(c, w); const alone = await names(p); await p.stop();
    p = await start(c, v); await p.send('loadfile', w); await plays(p, w); t.same((await names(p)).filter(n => n[0] === '*').length, 1, 'the next video has its own on'); t.same((await names(p)).length, alone.length, 'and only its own'); errors(p); await p.stop();
    // A key pressed as soon as it is there.
    const e = film('Early.mkv'); p = await start(c, e); await add(p, a); await p.stop(); p = await Player.start(c.dir, ['--pause', e]); await p.until(async () => (await p.get('track-list') || []).some(x => x.selected && x.type === 'sub'), 'the track'); await p.set('sid', 'no'); await p.stop(); p = await start(c, e); t.same([await p.get('sid'), (await subs(p)).length], [false, 1], 'added and closed at once, and a choice at once'); errors(p); await p.stop();
  });

  await part('hard', 'what goes wrong, and odd files', async () => {
    const c = make('added-hard'), v = film('One.mkv');
    // .idx and .sub belong together.
    const pack = i => { const b = Buffer.alloc(2048); Buffer.from([0, 0, 1, 0xba, 0x44, 0, 4, 0, 4, 1, 0, 0, 3, 0xf8]).copy(b); const l = 2048 - 20; Buffer.from([0, 0, 1, 0xbd, l >> 8, l & 255, 0x81, 0x80, 5, 0x21, 0, 1, 0, 1, 0x20 + i]).copy(b, 14); return b; };
    const idx = file('dvd.idx', '# VobSub index file, v7 (do not modify this line!)\nsize: 640x360\npalette: 000000, ffffff, 000000, 000000, 000000, 000000, 000000, 000000, 000000, 000000, 000000, 000000, 000000, 000000, 000000, 000000\nid: en, index: 0\ntimestamp: 00:00:01:000, filepos: 000000000\nid: ar, index: 1\ntimestamp: 00:00:02:000, filepos: 000000800\n');
    file('dvd.sub', Buffer.concat([pack(0), pack(1)]));
    let p = await start(c, v); await add(p, idx); t.same((await list(p)).length, 2, 'two languages in it'); await kept(c, v, 1); await p.set('sid', 2); await p.stop(); t.same(copies(c), ['dvd.idx', 'dvd.sub'], 'both files');
    fs.rmSync(idx); fs.rmSync(path.join(D, 'dvd.sub')); p = await start(c, v); t.same((await subs(p)).map(x => x.selected), [false, true], 'both languages, the second one on'); errors(p); await p.stop();
    // Larger than 20 MB: only where it lies.
    const g = film('Large.mkv'), big = file('large.srt', srt('large') + '\n'.repeat(21 * 1024 * 1024)); p = await start(c, g); await add(p, big); await kept(c, g, 1); t.same(copies(c).includes('large.srt'), false, 'no copy of a large one'); t.same(p.log.split('\n').filter(l => /be kept for|is no longer there/.test(l)), [], 'without a word'); await p.stop();
    p = await start(c, g); await t.soon(() => names(p), ['*large.srt'], 'a large one is there again'); await p.stop(); fs.rmSync(big);
    p = await start(c, g); t.ok(await shown(p, '“large.srt” is no longer there'), 'and when it is gone, a line says so'); t.same(await names(p), [], 'nothing in the list'); await p.stop(); p = await start(c, g); await sleep(500); t.ok(!p.log.includes('no longer there'), 'only once'); errors(p); await p.stop();
    // The copy is gone: from the original again.
    const l = film('Lost.mkv'), f = file('lost.srt'); p = await start(c, l); await add(p, f); await kept(c, l, 1); await p.stop(); fs.rmSync(c.file('subtitles/lost.srt'), { force: true }); p = await start(c, l); t.same(await names(p), ['*lost.srt'], 'the copy was deleted: from the original'); await p.stop(); t.ok(copies(c).includes('lost.srt'), 'and copied again');
    fs.rmSync(c.file('subtitles/lost.srt'), { force: true }); fs.rmSync(f); p = await start(c, l); t.ok(await shown(p, '“lost.srt” is no longer there'), 'both gone: a line'); errors(p); await p.stop();
    // From a folder that cannot be written to, and a file that cannot: the copy can be taken away all the same.
    const r = film('Read only.mkv'), ro = file('locked.srt', srt('locked'), path.join(D, 'read only')); fs.chmodSync(ro, 0o444); spawnSync('icacls', [path.dirname(ro), '/deny', '*S-1-1-0:(WD,AD,DC)']);
    try { p = await start(c, r); await add(p, ro); await kept(c, r, 1, 'from a read-only folder'); await p.send('script-message-to', 'subtitles', 'take-away', '1'); await kept(c, r, 0, 'and away'); t.same(copies(c).includes('locked.srt'), false, 'its copy as well'); t.ok(fs.existsSync(ro), 'the original stays'); await p.stop(); } finally { spawnSync('icacls', [path.dirname(ro), '/remove:d', '*S-1-1-0']); fs.chmodSync(ro, 0o666); }
    // It cannot be written: it is shown now, and one line says it.
    const bad = make('added-full'), h = film('Full.mkv'), s = file('full.srt'); bad.write('subtitles', 'a file where the folder should be');
    p = await start(bad, h); await add(p, s); t.ok(await shown(p, 'could not be kept'), 'no room: one line'); t.same([await names(p), await says(p)], [['*full.srt'], 'full.srt'], 'and it is shown'); await p.stop();
    const full = make('added-full-2'); patch(full.dir, 'scripts/subtitles/kept.lua', 'local written = file:write(data)', 'local written = file:write(data:sub(1, 3)) and nil'); p = await start(full, h); await add(p, s); t.ok(await shown(p, 'could not be kept'), 'the disk is full in the middle: one line'); await p.stop(); t.same(copies(full), [], 'and no half a file stays');
    // Nothing of an address with a key, neither of a video nor of a subtitle; a video on the web is known by its hash alone.
    const web = http.createServer((q, a) => { const u = q.url.split('?')[0]; if (/\.mkv$/.test(u)) { const b = fs.readFileSync(v), m = /bytes=(\d+)-/.exec(q.headers.range || ''), from = m ? +m[1] : 0; a.writeHead(m ? 206 : 200, { 'Content-Length': b.length - from, 'Accept-Ranges': 'bytes', ...(m && { 'Content-Range': `bytes ${from}-${b.length - 1}/${b.length}` }) }); return a.end(b.subarray(from)); } a.end(srt('from the web')); });
    await new Promise(z => web.listen(0, '127.0.0.1', z)); const W = `http://127.0.0.1:${web.address().port}`; const net = make('added-web'); fs.appendFileSync(path.join(net.dir, 'script-opts/subtitles.conf'), `\ntest_server=127.0.0.1:${web.address().port}\n`);
    p = await start(net, W + '/film.mkv'); await add(p, W + '/words.ar.srt'); await t.soon(() => copies(net), ['words.ar.srt'], 'a copy of a web address'); await p.stop();
    t.ok(!/film/.test(JSON.stringify(index(net))), 'the address of the video is not written down'); p = await start(net, W + '/film.mkv'); t.same([(await subs(p)).map(x => [x.lang, x.selected]), await says(p)], [[['ar', true]], 'from the web'], 'there again for a stream'); await add(p, W + '/secret.srt?token=abc123'); await sleep(800); await p.stop();
    t.ok(!JSON.stringify(index(net)).includes('abc123') && copies(net).length === 1, 'nothing of a subtitle with a key'); p = await start(net, W + '/film.mkv?token=xyz789'); await add(p, s); await sleep(500); errors(p); await p.stop(); t.same([Object.keys(index(net)).length, copies(net).length], [1, 1], 'nothing for a video with a key'); web.close();
  });

  await part('store', 'the store: limits, forgetting, damage, moving', async () => {
    const c = make('added-store'), v = film('One.mkv'), a = file('a.srt'), key = v.replace(/\\/g, '/');
    // The index of the version before: names only.
    fs.mkdirSync(c.file('subtitles')); fs.writeFileSync(c.file('subtitles/old.ar.srt'), srt('old')); c.write(INDEX, { [key]: ['old.ar.srt', '../../mpv.conf', 5, 'index.json'] });
    let p = await start(c, v); t.same((await subs(p)).map(x => x.lang), ['ar'], 'found by the version before'); await add(p, a); await kept(c, v, 2); await p.stop(); p = await start(c, v); t.same((await subs(p)).length, 2, 'both'); errors(p); await p.stop();
    // Two mpv at once add to different videos.
    const two = [film('Two.mkv'), film('Three.mkv')], both = [await start(c, two[0]), await start(c, two[1])]; await Promise.all(both.map((q, i) => add(q, file(`at once ${i}.srt`)))); for (const x of two) await kept(c, x, 1, 'two mpv at once'); for (const q of both) await q.stop();
    // Moved to another folder: the same name and size.
    const m = film('Moved.mkv'); p = await start(c, m); await add(p, file('m.srt')); await kept(c, m, 1); await p.stop(); const to = path.join(V, 'elsewhere', 'Moved.mkv'); fs.mkdirSync(path.dirname(to)); fs.renameSync(m, to);
    p = await start(c, to); t.same(await names(p), ['*m.srt'], 'moved: it comes along'); await p.stop(); await kept(c, to, 1, 'under its new place'); t.same(entry(c, m), undefined, 'not under the old one');
    fs.copyFileSync(to, m); p = await start(c, m); t.same(await names(p), [], 'a second one of the same name while the first is there: its own'); await p.stop();
    // Forgotten in the history: the copies go with it, and are not left in the .old one.
    const history = async fn => { p = await Player.start(c.dir, ['--idle', '--force-window=yes']); await p.until(async () => (await p.report()).open === 'page', 'Home'); await p.send('script-message-to', 'home', 'page', 'history'); await p.settled(); await fn(p); errors(p); await p.stop(); };
    const had = copies(c).length; await history(q => q.click('history:1x')); t.same(copies(c).length, had, 'the newest had none of its own');
    await history(q => q.click('history:1x')); t.same([entry(c, to), copies(c).includes('m.srt')], [undefined, false], 'forgotten: the copy is gone'); t.ok(!fs.existsSync(c.file(INDEX + '.old')) || !fs.readFileSync(c.file(INDEX + '.old'), 'utf8').includes('m.srt'), 'also from the one before');
    await history(async q => { await q.click('history:clear'); const r = await q.report(); t.ok(/subtitles you added|subtitles[\s\S]*added/.test(r.text), 'the question tells of the subtitles'); await q.picture('added-clear'); await q.click('ask1'); }); t.same([copies(c), Object.keys(index(c))], [[], []], 'the whole history: nothing left'); t.ok(fs.existsSync(a), 'the originals stay');
    // Limits: 500 videos and 300 MB, the longest unused go first.
    fs.mkdirSync(c.file('subtitles'), { recursive: true });
    const many = {}; for (let i = 0; i < 500; i++) { fs.writeFileSync(c.file(`subtitles/n${i}.srt`), srt()); many[`C:/nowhere/${i}.mkv`] = { files: [{ file: `n${i}.srt`, size: 40 }], used: 1000 + (i + 250) % 500 }; } c.write(INDEX, many);
    p = await start(c, v); await add(p, a); await kept(c, v, 1); await p.stop(); t.same([Object.keys(index(c)).length, copies(c).includes('n250.srt'), copies(c).includes('n251.srt'), copies(c).length], [500, false, true, 500], '500 videos, the longest unused went');
    const large = {}; for (let i = 0; i < 4; i++) large[`C:/nowhere/l${i}.mkv`] = { files: [{ file: `n${i}.srt`, size: 99e6 }], used: 2000 + i }; c.write(INDEX, large); p = await start(c, v); await add(p, a); await kept(c, v, 1); await p.stop(); t.same(Object.keys(index(c)).filter(k => /nowhere/.test(k)).sort(), ['C:/nowhere/l1.mkv', 'C:/nowhere/l2.mkv', 'C:/nowhere/l3.mkv'], '300 MB: the longest unused went');
    // Damaged, or held by another program.
    fs.rmSync(c.file(INDEX + '.old'), { force: true }); c.write(INDEX, '{"C:/x.mkv": {"fil'); p = await start(c, two[0]); await add(p, a); await kept(c, two[0], 1, 'after a damaged index'); errors(p); await p.stop();
    c.write(INDEX, { [key]: { files: [{ file: '..\\..\\mpv.conf' }, { file: 'nul:' }, 7, { from: 9 }], on: 5, used: 'x' }, other: 3 }); p = await start(c, v); t.same(await names(p), [], 'nonsense in it'); errors(p); await p.stop();
    c.write(INDEX, {}); p = await start(c, v); await add(p, a); await kept(c, v, 1); const free = await hold(c.file(INDEX)); await add(p, file('held.srt')); await sleep(700); await free(); await kept(c, v, 2, 'held by another program: written later'); errors(p); await p.stop();
  });

  await part('list', 'taking one away in the list', async () => {
    const c = make('added-list'), v = film('One.mkv'), [a, b] = [file('The first one with a rather long name that has to be cut somewhere.srt'), file('second.ar.srt')]; file('One.en.srt', srt('own'), V);
    let p = await start(c, v); const opens = async () => { await p.send('script-message-to', 'home', 'list', 'subs'); await p.until(async () => (await p.report()).open === 'menu', 'the list'); return p.report(); };
    let r = await opens(); t.ok(!r.hits.some(h => /x$/.test(h.id || '')), 'nothing to take away yet'); await p.key('ESC'); await add(p, a); await add(p, b); await kept(c, v, 2);
    r = await opens(); t.same(r.hits.filter(h => /x$/.test(h.id || '')).map(h => h.id), ['list:2x', 'list:3x'], 'only the added ones have the cross'); await p.picture('added-list'); await p.point('list:2x'); await p.picture('added-list-cross');
    await p.key('MBTN_LEFT'); await t.soon(() => names(p), ['en.srt', '*second.ar.srt'], 'the cross takes it away'); await kept(c, v, 1, 'for good'); t.same([copies(c), (await p.report()).open], [['second.ar.srt'], 'menu'], 'its copy too, and the list stays open'); await p.until(async () => !(await p.report()).text.includes('The first one'), 'the list without it'); await p.picture('added-list-after');
    // The Delete key, only on an added one.
    t.same((await p.report()).hot, 'list:2x', 'the pointer is on the next cross'); await p.key('HOME'); t.same((await p.report()).hot, 'list:1', 'the first'); await p.key('DEL'); await sleep(200); t.same((await names(p)).length, 2, 'Delete does nothing to the one of the video'); await p.key('DOWN'); await p.key('DEL'); await t.soon(async () => (await names(p)).length, 1, 'Delete takes the added one away'); await kept(c, v, 0, 'nothing left'); await t.soon(() => names(p), ['*en.srt'], 'and the one of the video is on');
    t.ok(fs.existsSync(a) && fs.existsSync(b), 'the originals stay'); t.same(copies(c), [], 'no copies'); await p.key('ESC'); await p.stop(); p = await start(c, v); t.same(await names(p), ['*en.srt'], 'next time the own one again');
    // In the list beside the menu as well, and in a small window.
    await add(p, a); await kept(c, v, 1); await p.key('MENU'); await p.key('RIGHT'); await p.until(async () => (await p.report()).hits.some(h => h.id === 'under:2x'), 'the cross beside the menu'); await p.picture('added-list-menu'); await p.click('under:2x'); await kept(c, v, 0, 'away beside the menu'); errors(p); await p.stop();
    p = await Player.start(c.dir, ['--pause', v], { size: '420x300' }); await loaded(p); await add(p, a); await kept(c, v, 1); await opens(); await p.picture('added-list-small'); errors(p); await p.stop();
  });
  // node test/added.js time <folder of another version's config>: until the first picture, here and there, by turns. Not in all.js.
  if (only === 'time') {
    const c = make('added-time'), there = make('added-time-there'), v = film('One.mkv'), w = film('Two.mkv'), took = {};
    for (const f of ['scripts', 'mpv.conf', 'input.conf', 'script-opts']) { fs.rmSync(path.join(there.dir, f), { recursive: true, force: true }); fs.cpSync(path.join(process.argv[3], f), path.join(there.dir, f), { recursive: true }); }
    require('./lib').fixed_scale(there.dir);
    const full = {}; for (let i = 0; i < 499; i++) full[`C:/a folder/another folder/a video with a name of the usual length ${i}.mkv`] = { files: [{ file: `n${i}.srt`, size: 40, from: `C:/Users/somebody/Downloads/a name ${i}.srt`, time: 1, title: 'a title' }], used: 1000 + i };
    for (const what of ['nothing kept', '500 videos kept', 'three files for this one']) {
      if (what[0] === '5') for (const x of [c, there]) { fs.mkdirSync(x.file('subtitles')); x.write(INDEX, full); }
      if (what[0] === 't') { const p = await start(c, v); for (const n of ['a.srt', 'b.srt', 'd.srt']) await p.send('sub-add', file(n, srt(n).repeat(900))); await kept(c, v, 3); await p.stop(); }
      for (let i = 0; i < 24; i++) {
        const x = i % 2 ? there : c, p = await Player.start(x.dir, ['--pause', v], { wait: false }); await p.until(async () => await p.get('time-pos') != null && await p.get('vo-configured'), 'the first picture'); const first = Date.now() - p.began;
        await p.send('loadfile', w); await plays(p, w); await sleep(150); const from = Date.now(); await p.send('loadfile', v); await plays(p, v); if (i > 3) (took[what + (i % 2 ? ', before' : ', now')] ||= []).push([first, Date.now() - from]); await p.stop();
      }
    }
    const mid = a => a.sort((x, y) => x - y)[a.length >> 1]; for (const [k, a] of Object.entries(took)) console.log(k + ': start to picture ' + mid(a.map(x => x[0])) + ' ms, from another video ' + mid(a.map(x => x[1])) + ' ms');
  }
  await stopAll(); t.end(since);
})();
