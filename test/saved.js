// node test/saved.js : what is kept in saved/: damaged files, two windows, streams with a key, bad entries, pictures.
const { Player, clip, sleep, stopAll, suite, patch, make, idle, page, text, shows, plays, line, OUT } = require('./lib');
const fs = require('fs'), path = require('path'), http = require('http');
const t = suite(), since = Date.now(), V = path.join(OUT, 'saved-videos');
const A = clip(path.join(V, 'A.mkv')), B = clip(path.join(V, 'B.mkv')), now = Math.floor(Date.now() / 1000);
const guard = (...a) => t.guard(...a);

(async () => {
  await guard('a stream without a length', async () => {
    const c = make('saved-stream');
    c.write('history.json', { items: [{ path: 'http://127.0.0.1:9/one', title: 'News, live', pos: 40, time: now - 50 }, { path: 'http://127.0.0.1:9/zero', title: 'Zero', pos: 40, length: 0, time: now - 60 },
      { path: A, length: 20, pos: 9, time: now - 100 }, { path: B, length: 20, pos: 9, time: 1e300 }] });
    const p = await idle(c.dir);
    await shows(p, 'A.mkv'); await page(p, 'history');
    const s = await text(p);
    t.ok(s.includes('News, live') && s.includes('Zero') && s.includes('A.mkv') && s.includes('B.mkv'), 'history with a stream shows every entry: ' + JSON.stringify(s.slice(-200)));
    await page(p, 'home'); t.ok((await text(p)).includes('Continue watching'), 'and Home works after it');
  });
  await guard('streams with a key', async () => {
    const c = make('saved-keys'), clear = [], server = http.createServer((q, a) => {
      const n = fs.statSync(A).size, from = +(/bytes=(\d+)/.exec(q.headers.range || '') || [0, 0])[1];
      a.writeHead(q.headers.range ? 206 : 200, { 'Accept-Ranges': 'bytes', 'Content-Length': n - from, 'Content-Range': `bytes ${from}-${n - 1}/${n}` });
      q.method === 'HEAD' ? a.end() : fs.createReadStream(A, { start: from }).pipe(a);
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const at = `127.0.0.1:${server.address().port}`;
    try {
      // An old file with such entries, and one of a stream that mpv called by the end of its address.
      c.write('history.json', { items: [{ path: 'https://x.test/a.mkv?api_key=OLDKEY', title: 'OLDTITLE', pos: 40, length: 90, time: now }, { path: 'https://me:OLDKEY@x.test/b.mkv', pos: 40, length: 90, time: now },
        { path: 'https://x.test/Old%20one.mkv?dir=y/END', title: 'END', pos: 40, length: 90, time: now }, { path: 'https://x.test/live', title: 'Own title', pos: 40, length: 90, time: now }] });
      const local = clip(path.join(OUT, 'saved-token=1&key', 'a token.mkv'));
      const p = await idle(c.dir); await shows(p, 'Old one.mkv'); await page(p, 'history');
      let s = await text(p); t.ok(s.includes('Own title') && !/END|OLD/.test(s), 'an old file: entries with a key are not shown, and no end of an address');
      const play = async a => { await p.send('loadfile', a); await p.until(async () => await p.get('path') === a && await p.get('time-pos') > 0, a); await p.set('pause', true); await p.until(async () => !await p.get('core-idle') || await p.get('pause'), 'pause'); await p.settled(); await p.set('pause', false); await p.settled(); };
      const secret = ['http://me:SECRET@' + at + '/a.mkv', 'http://SECRET@' + at + '/a.mkv', ...['key', 'api_key', 'apiKey', 'TOKEN', 'x-token', 'auth', 'Access', 'sig', 'X-Amz-Signature', 'password', 'pass', 'api%5Fkey', 'accesstoken', 'authkey', 'streamkey', 'jwt', 'hdnts', 'auth.token', 'user[password]', 'user%5Bpassword%5D'].map(n => `http://${at}/a.mkv?x=1&${n}=y/SECRET`),
        `http://${at}/a.mkv?url=http%3A%2F%2Fx.test%2Fb%3Ftoken%3DSECRET`, `http://${at}/a.mkv?url=http%253A%252F%252Fme%253ASECRET%2540x.test%252Fb`, `http://${at}/get/http%3A%2F%2Fx.test%2Fb%3Fsig%3DSECRET`,
        ...['live/me/SECRET/1.mkv', 'Movie/me/SECRET/1.mkv', 'series/me/SECRET/1.mkv', 'live/a&b/SECRET/123', 'me/SECRET/1234', 'x/timeshift/me/SECRET/60/2026-01-01:10-00/7.mkv'].map(n => `http://${at}/${n}`),
        `http://${at}/a.mkv?url=http%3A%2F%2Fx.test%2Flive%2Fme%2FSECRET%2F1.ts&x=1`, `http://${at}/a.mkv?url=http://x.test/me/SECRET/1234&x=1`];
      for (const a of secret) await play(a);
      t.same(c.read('history.json').items.length, 4, 'an address with a key is not saved, in ' + secret.length + ' forms');
      const open = [`http://${at}/My%20film.mkv?monkey=y/PART`, `http://${at}/${encodeURIComponent('فيلم')}.mkv?tokens=2#PART`, `http://${at}/?pages=PART`, `http://${at}/pass/key.mkv`, `http://${at}/live/news/turkey.mkv?donkey=PART&from=a@b`,
        ...['live/channel/720p/index.mkv', 'series/Friends/Season%201/e1.mkv', 'movie/Title/Disc%201/x.mkv', 'films/2026/12/part.mkv'].map(n => `http://${at}/${n}`)];
      for (const a of open) await play(a);
      await play(local); await p.send('stop'); await shows(p, 'Continue watching'); await page(p, 'history');
      s = await text(p); await p.key('END'); s += await text(p);
      t.ok(['My film.mkv', 'فيلم.mkv', at, 'key.mkv', 'turkey.mkv', 'index.mkv', 'e1.mkv', 'x.mkv', 'part.mkv', 'a token.mkv'].every(n => s.includes(n)) && !/PART|SECRET/.test(s), 'others are, by the name in their address; and a local path with such words: ' + JSON.stringify(s.slice(-400)));
      const items = c.read('history.json').items;
      t.same(items.map(e => e.path), [local, ...open.slice().reverse(), 'https://x.test/Old%20one.mkv?dir=y/END', 'https://x.test/live'], 'the whole address is kept to play it again');
      t.same(items.map(e => e.title).filter(Boolean), ['Own title'], 'only a title of its own is saved');
      await p.stop();
      const kept = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? kept(path.join(d, e.name)) : [e.name, fs.readFileSync(path.join(d, e.name), 'latin1')]).join();
      t.ok(!/SECRET|OLDKEY|OLDTITLE/.test(kept(c.saved)), 'nothing of it is left in saved/');
      t.ok(!/^\[home\].*SECRET/m.test(p.log), 'nor in our lines of the log');
      // At once, not only after the second time.
      c.write('history.json', { items: [{ path: 'https://x.test/a?token=OLDKEY', pos: 1, time: now }] }); c.write('history.json.old', { items: [{ path: 'https://x.test/a?token=OLDKEY', pos: 1, time: now }] });
      const q = await Player.start(c.dir, [A]); await plays(q); await q.until(() => c.read('history.json').items[0].path === A, 'the next save', 4000);
      t.ok(!/OLDKEY/.test(kept(c.saved)), 'written once: the old key is gone, also from the copy kept as .old');
    } finally { server.close(); server.closeAllConnections(); }
  });
  await guard('what a stream is called on the screen', async () => {
    const server = http.createServer((q, a) => { a.writeHead(200, { 'Content-Length': fs.statSync(A).size }); q.method === 'HEAD' ? a.end() : fs.createReadStream(A).pipe(a); });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const at = `http://127.0.0.1:${server.address().port}`;
    try {
      const p = await Player.start(make('saved-names').dir, ['--msg-level=all=trace', '--loop-file=inf', A]); await plays(p);
      const title = async () => (await p.send('expand-text', await p.get('title'))).data, said = from => p.log.slice(from).split('\n').filter(l => /Run command: osd-overlay/.test(l)).join('\n').replace(/\u2060/g, '');
      t.same(await title(), 'A.mkv', 'the window title of a file');
      await p.send('script-message-to', 'modernz', 'osc-visibility', 'always', 'no-osd');
      for (const [n, address] of [`${at}/film%20one.mkv?token=SECRET`, `${at}/film%20one.mkv?a=1&token=y/SECRET#z/SECRET`].entries()) {
        const from = p.log.length;
        await p.send('loadfile', address); await p.until(async () => await p.get('path') === address && await p.get('time-pos') > 0, address);
        t.ok((await p.get('media-title')).includes('SECRET'), 'mpv itself takes the key for a title');
        t.same(await title(), 'film one.mkv', 'the window title');
        await p.send('audio-add', address, 'select'); await p.until(async () => ((await p.get('current-tracks/audio')) || {})['external-filename'], 'the second sound');
        await p.key('i'); await p.until(() => said(from).includes('Audio'), 'the info'); await p.until(async () => (await p.get('input-bindings')).some(b => b.key === '5' && /stats/.test(b.cmd)), 'its keys'); await p.key('5'); for (let i = 0; i < 30 && !said(from).includes('film%20one.mkv'); i++) await p.key('DOWN');
        t.ok(said(from).includes('film%20one.mkv'), 'the file of a track');
        await sleep(300); await p.key('ESC');
        const all = said(from);
        t.ok(all.split('film one.mkv').length > 6, 'the bar, the title above and the info have the name');
        t.ok(!all.includes('SECRET'), 'nothing on the screen has the key, form ' + (n + 1) + ': ' + (all.match(/.{60}SECRET/) || ''));
      }
      const from = p.log.length;
      await p.set('force-media-title', 'Own title'); await p.key('i'); await p.until(() => /Own title/.test(said(from)), 'its own title'); t.ok(true, 'a title of its own is shown');
      await p.send('loadfile', A); await p.until(async () => await p.get('path') === A, 'a file'); await t.soon(title, 'A.mkv', 'then a file again');
    } finally { server.close(); server.closeAllConnections(); }
  });
  await guard('one entry that cannot be drawn', async () => {
    const c = make('saved-bad');
    patch(c.dir, 'scripts/home/files.lua', 'function files.length(secs)', 'function files.length(secs)\n    if secs == 77 then error("made by the test") end');
    c.write('history.json', { items: [{ path: A, length: 20, pos: 9, time: now }, { path: B, length: 87, pos: 10, time: now - 5 }] });
    const p = await idle(c.dir);
    await shows(p, 'A.mkv');
    t.ok(!(await text(p)).includes('B.mkv'), 'Home leaves the bad entry out');
    await page(p, 'history'); const s = await text(p); t.ok(s.includes('A.mkv') && !s.includes('B.mkv'), 'History too');
    t.ok(p.log.includes('made by the test'), 'and it is in the log');
  });
  await guard('a damaged file', async () => {
    const c = make('saved-damaged');
    c.write('settings.json', { sub_size: 52 });
    let p = await idle(c.dir); await page(p, 'settings'); await p.click('settings:next'); await p.stop();
    t.same([c.read('settings.json.old'), c.names()], [{ sub_size: 52 }, ['settings.json', 'settings.json.old']], 'the file before is kept as .old, nothing else is left');
    c.write('settings.json', '{"sub'); c.write('settings.json.broken', 'first');
    p = await idle(c.dir);
    t.same(await p.get('sub-font-size'), 52, 'damaged: the .old one counts');
    t.same([fs.readFileSync(c.file('settings.json.broken'), 'utf8'), c.read('settings.json')], ['first', { sub_size: 52 }], 'an earlier .broken stays');
    t.ok(c.names().some(n => n !== 'settings.json.broken' && n.includes('.broken') && fs.readFileSync(c.file(n), 'utf8') === '{"sub'), 'the damaged one is kept too: ' + c.names());
  });
  await guard('two windows', async () => {
    const c = make('saved-two');
    const p = await Player.start(c.dir, [A]), q = await Player.start(c.dir, [B]); await plays(p); await plays(q);
    await page(p, 'keys'); await page(q, 'keys');
    await line(p, 'keys:faster'); await p.key('k'); await line(q, 'keys:mute'); await q.key('n');
    t.same(Object.entries(c.read('settings.json').keys).sort(), [['faster', 'k'], ['mute', 'n']], 'keys of both are kept');
    await p.key('ESC'); await q.key('ESC');
    for (let i = 0; i < 12; i++) await Promise.all([p, q].map(async (x, n) => { await x.send('seek', 1 + i + n / 2, 'absolute', 'exact'); await sleep(60); await x.send('cycle', 'pause'); await x.send('cycle', 'pause'); }));
    await sleep(300);
    t.same(c.read('history.json').items.map(e => path.basename(e.path)).sort(), ['A.mkv', 'B.mkv'], 'both in the history after 24 saves at once');
    t.same(c.names(), ['history.json', 'history.json.old', 'settings.json', 'settings.json.old'], 'nothing half done is left');
  });
  await guard('forgetting', async () => {
    const c = make('saved-forget'), later = path.join(c.dir, 'watch_later');
    // mpv also leaves marks for the folders above; those hold no place.
    const places = () => fs.existsSync(later) ? fs.readdirSync(later).filter(f => /^start=/m.test(fs.readFileSync(path.join(later, f), 'utf8'))).length : 0;
    for (const f of [A, B]) {
      const p = await Player.start(c.dir, [f.replace(/\\/g, '/')]); await plays(p); await p.set('pause', true); await p.send('seek', 11, 'absolute', 'exact'); await p.until(async () => Math.abs(await p.get('time-pos') - 11) < 0.3, 'the seek'); await p.stop();
    }
    t.same(places(), 2, 'mpv remembered both');
    const p = await idle(c.dir); await page(p, 'history'); await p.click('history:1x');
    t.same(places(), 1, 'removed from the list: mpv forgets it too');
    const old = () => fs.existsSync(c.file('history.json.old')) ? fs.readFileSync(c.file('history.json.old'), 'utf8') : '', gone = c.read('history.json').items[0].path === A ? 'B.mkv' : 'A.mkv';
    t.ok(!old().includes(gone), 'nor does it stay in the copy kept as .old');
    await p.click('history:clear'); await p.key('ENTER'); await p.until(() => c.read('history.json').items.length === 0, 'an empty history');
    t.same(places(), 0, 'clear all: both'); t.ok(!old().includes('.mkv'), 'and nothing stays in the .old');
    await p.send('loadfile', A); await plays(p); t.ok(await p.get('time-pos') < 3, 'and it starts at the beginning: ' + await p.get('time-pos'));
  });
  await guard('pictures', async () => {
    const c = make('saved-pictures'), pics = path.join(c.saved, 'pictures'), index = path.join(pics, 'index.json');
    const all = () => { try { return JSON.parse(fs.readFileSync(index, 'utf8')); } catch { return {}; } }, raws = () => fs.readdirSync(pics).filter(n => n.endsWith('.raw')).length;
    c.write('settings.json', { folder: V });
    let p = await idle(c.dir);
    await p.until(() => Object.keys(all()).length === 2 && raws() === 2, 'two pictures');
    const [x, y] = Object.keys(all());
    fs.writeFileSync(index, JSON.stringify({ ...all(), abcd: { length: 5, used: now } }));
    await page(p, 'folder'); await p.stop();
    t.same(Object.keys(all()).sort(), [x, y, 'abcd'].sort(), 'what another window added to the index stays');
    fs.writeFileSync(index, JSON.stringify({ [x]: { none: now - 100, used: now }, [y]: { none: now - 90000, used: now } }));
    for (const n of [x, y]) fs.rmSync(path.join(pics, n + '.raw'));
    p = await idle(c.dir); await p.until(() => raws() === 1, 'the second try'); await sleep(500);
    t.same(fs.readdirSync(pics).filter(n => n !== 'index.json.old').sort(), [y + '.raw', 'index.json'].sort(), 'a picture that failed is tried again another day, not at once');
  });
  t.end(since);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(stopAll);
