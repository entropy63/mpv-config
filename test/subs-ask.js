// Part of test/subs.js: names, sign-ins, searching, sites in trouble.
const {spawn} = require('child_process');
const {fs, path, net, crypto, spawnSync, sites, ROOT, OUT, LOG, CONFIG, VIDEOS, TEMP, wait, same, check, secrets, token, every, secret, Player, hashOf, line, names, arabic1256, video, beside, count, run} = require('./subs-lib.js');

run(async (p, keys) => {
  const episode = video('Night.Train.S01E03.1080p.WEB.x264-GRP.mkv');
  // --- names and hashes
  const table = JSON.parse(fs.readFileSync(ROOT + '/test/names.json'));
  const got = await p.ask('names', {path: ROOT + '/test/names.json'});
  table.forEach((t, i) => check('name ' + t[0], same(got[i], [t[2], t[3] || false, t[4] || false, t[5] || false, t[6] || false]), got[i]));
  check('hash of a video', (await p.ask('hash', {path: episode})).hash === hashOf(episode));
  const large = OUT + '/large.bin', small = OUT + '/small.bin';
  fs.writeFileSync(large, ''); spawnSync('fsutil', ['sparse', 'setflag', large]);
  const f = fs.openSync(large, 'r+'); fs.writeSync(f, Buffer.alloc(65536, 0xff), 0, 65536, 0); fs.writeSync(f, crypto.randomBytes(65536), 0, 65536, 5e9); fs.closeSync(f);
  check('hash of a file over 4 GB, sums that overflow', (await p.ask('hash', {path: large})).hash === hashOf(large));
  fs.rmSync(large);
  fs.writeFileSync(small, 'x'); check('no hash for a tiny file', (await p.ask('hash', {path: small})).hash === false);
  check('only https addresses', same(await p.ask('allowed', {urls: ['https://a.example/x', 'http://a.example/x', 'http://127.0.0.1:1/x', 'file:///C:/x', 'https://a.example/"x', 'https://a.example/x\ny', 'https://user@a.example/']}), [true, false, false, false, false, false, false]));
  check('a body stays with the first server', same(await p.ask('may_ask', {list: [['https://api.site.example/x', true], ['https://other.example/x', true], ['https://api.site.example:444/x', true],
    ['http://api.site.example/x', true], ['https://api.site.example.evil.example/x', true], ['https://other.example/x', false], ['http://other.example/x', false]]}), [true, false, false, false, false, true, false]));
  for (const code of [301, 302, 307, 308]) {
    sites.log.length = 0; sites.mode = {login: {code, to: `http://127.0.0.1:${sites.other}/elsewhere`}};
    const r = await p.ask('check', {site: 'opensubtitles', path: keys});
    check(`login sent on with ${code} goes nowhere`, /not safe/.test(r.line) && count('elsewhere', '') === 0 && count('opensubtitles', '/login') === 1, [r, sites.log.length]);
  }
  sites.log.length = 0; sites.mode = {login: {code: 303, to: `http://127.0.0.1:${sites.other}/elsewhere`}};
  await p.ask('check', {site: 'opensubtitles', path: keys});
  check('login sent on with 303 takes no body or key along', !secret(JSON.stringify(sites.log.filter(l => l.site === 'elsewhere'))) && !sites.log.some(l => l.site === 'elsewhere' && l.body));
  sites.mode = {}; sites.log.length = 0;
  const stuck = await p.ask('stuck');
  check('curl that never takes its settings is given up', stuck.err === 'slow' && stuck.seconds < 6, stuck);

  // --- signing in
  await p.open(episode);
  let r = await p.ask('search');
  check('nobody signed in: no site, no request', r.sites?.length === 0 && sites.log.length === 0, r);
  r = await p.ask('check', {site: 'subdl', path: keys, as: 'wrong'});
  check('test of a wrong key', /key was not accepted/.test(r.line), r);
  r = await p.ask('check', {site: 'opensubtitles', path: keys, as: 'badlogin'});
  check('test of a wrong password', /user name or password/.test(r.line), r);
  for (const id of ['opensubtitles', 'subdl', 'subsource']) check('test of a good sign-in ' + id, (await p.ask('check', {site: id, path: keys})).line === false);
  check('sign-ins kept', same(await p.ask('keep', {path: keys, sites: ['opensubtitles', 'subdl', 'subsource']}), [true, true, true]));
  const dat = CONFIG + '/saved/sites.dat', raw = fs.readFileSync(dat);
  check('sites.dat shows nothing', every.every(s => !raw.includes(s) && !raw.includes(Buffer.from(s, 'utf16le'))));
  const undone = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
    'Add-Type -AssemblyName System.Security; $b=[IO.File]::ReadAllBytes($env:SITES); [Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect($b,$null,"CurrentUser"))'], {env: {...process.env, SITES: dat}});
  check('Windows itself opens sites.dat for this user', undone.stdout.includes(secrets.subdl.key));

  // --- one search, one list
  sites.log.length = 0;
  r = await p.ask('search', {fresh: true, after: 0.6});
  check('three sites answered', r.sites?.length === 3 && r.sites.every(s => s.state === 'ok'), r.sites);
  check('order of the list', same(names(r), [
    'Night.Train.S01E03.1080p.WEB.x264-GRP ar opensubtitles+subsource', 'Night.Train.S01E03.1080p.WEB.x264-GRP en opensubtitles',
    'Night.Train.S01.1080p.WEB.x264-GRP ar subdl', 'Night.Train.S01E03.1080p.BluRay.x264-DISC en subsource',
    'Night.Train.S01E03.720p.HDTV.x264-OTHER en opensubtitles+subdl', 'Night.Train.S01E03.720p.HDTV.x264-OTHER ar opensubtitles']), names(r));
  check('fits this file only by hash', same(r.rows?.map(x => x.same), [true, true, false, false, false, false]));
  check('other episodes and seasons left out', r.left_out === 2, r.left_out);
  check('downloads left', r.rest?.left === 18 && r.rest.total === 20, r.rest);
  check('one search per site', count('opensubtitles', '/subtitles') === 1 && count('subdl', 'search') === 1 && count('subsource', '/movies') === 1 && count('subsource', '/subtitles') === 1);
  const asked = sites.log.find(l => l.site === 'opensubtitles' && l.path.endsWith('/subtitles'));
  check('what OpenSubtitles was asked', same(asked?.query, {episode_number: '3', languages: 'ar,en', moviehash: sites.hash, query: 'night train', season_number: '1'}), asked?.query);
  check('login once', count('opensubtitles', '/login') === 1);
  check('token kept', (await p.ask('kept', {site: 'opensubtitles'})).token === true);
  const before = sites.log.length;
  r = await p.ask('search');
  check('same search again asks nobody', sites.log.length === before && r.rows?.length === 6, r);
  r = await p.ask('search', {text: 'Night Train S01E04'});
  check('typed search', r.rows?.[0]?.name.includes('S01E04') && r.rows.every(x => !/E03/.test(x.name)), names(r));

  sites.log.length = 0; await p.ask('search', {text: 'Mountain Trip 2019'}); await p.ask('search', {text: 'Night Train 2019 S01E03'});
  const years = sites.log.filter(l => l.site === 'opensubtitles' && l.path.endsWith('/subtitles')).map(l => l.query.year);
  check('the year of a film is sent, of a series not', same(years, ['2019', undefined]), years);

  // --- more than one thing at a time
  sites.mode = {searchSlow: 400}; sites.log.length = 0;
  r = await p.ask('twice', {first: 'Night Train S01E06', second: 'Night Train S01E04'});
  check('two searches: only the second counts', r.first < 1000 && r.rows?.[0]?.name.includes('S01E04') && r.sites.every(s => s.state === 'ok'), [r.first, names(r)]);
  r = await p.ask('cancel', {text: 'Night Train S01E07', after: 0.9});
  check('a search that is given up says no more', r.before === 3 && r.now === 3, r);
  sites.mode = {loginSlow: 500}; sites.log.length = 0;
  await p.ask('keep', {path: keys, sites: ['opensubtitles']});
  r = await p.ask('search'); const both = await Promise.all([p.ask('download', {row: 1}), p.ask('download', {row: 2})]);
  check('one login for all who wait', both.every(d => d.path) && count('opensubtitles', '/login') === 1, [both, count('opensubtitles', '/login')]);
  sites.mode = {};
  const nameless = video('tv/new/videos/1080p.mkv'); await p.open(nameless); sites.log.length = 0;
  sites.hash = 'none'; r = await p.ask('search'); sites.hash = hashOf(episode);
  check('no title: only the site that knows files is asked', count('subdl', '') === 0 && count('subsource', '') === 0 && count('opensubtitles', '/subtitles') === 1 && r.sites.filter(s => s.state === 'skipped').length === 2, r.sites);
  await p.open(episode);

  // --- every site in trouble, the others go on
  const troubles = {401: /key was not accepted/, 403: /key was not accepted/, 406: /no downloads left/, 429: /wait 7 seconds/, 500: /trouble right now/, 402: /paid account/,
    odd: /could not read/, oddshape: /could not read/, html: /could not read/, empty: /could not read/, big: /far too much/, cut: /cannot be reached/, unsafe: /not safe/};
  const ids = ['opensubtitles', 'subdl', 'subsource'];
  Object.assign(troubles, {html403: /has trouble/});
  for (const [mode, says] of Object.entries(troubles)) for (const id of ids) {
    sites.mode = {[id]: mode};
    r = await p.ask('search', {fresh: true});
    check(`${id} ${mode}`, says.test(line(r, id)) && r.rows?.length >= 2 && r.sites.filter(s => s.state === 'ok').length === 2, [line(r, id), r.crash, r.rows?.length]);
  }
  sites.mode = {subdl: '429'}; await p.ask('search', {fresh: true}); sites.log.length = 0;
  r = await p.ask('search', {text: 'Night Train S01E05'});
  check('a site that said wait is left alone', count('subdl', '') === 0 && /wait \d seconds/.test(line(r, 'subdl')), line(r, 'subdl'));
  sites.mode = {subdl: 'limit'}; r = await p.ask('search', {fresh: true}); sites.mode = {}; sites.log.length = 0;
  check('a limit is not "nothing found"', /limit of your account/.test(line(r, 'subdl')), r.sites);
  r = await p.ask('search');
  check('and is asked again', count('subdl', '') === 1 && count('opensubtitles', '/subtitles') === 0 && !line(r, 'subdl'), sites.log.map(l => l.path));
  sites.mode = {subdl: 'nothing'}; r = await p.ask('search', {fresh: true});
  check('no such title is no error', r.sites?.every(s => s.state === 'ok') && r.rows.length === 5, r);
  sites.mode = {subdl: 'away'}; sites.log.length = 0; await p.ask('search', {fresh: true});
  const away = sites.log.find(l => l.path === '/elsewhere');
  check('keys do not follow to another server', away && !every.some(s => JSON.stringify(away.headers).includes(s)));
  sites.mode = {subdl: 'loop'}; r = await p.ask('search', {fresh: true});
  check('endless redirects end', /not safe/.test(line(r, 'subdl')), line(r, 'subdl'));

  sites.mode = {subsource: 'never'};
  const started = Date.now(), slow = p.ask('search', {fresh: true});
  await wait(1500);
  const running = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Get-CimInstance Win32_Process -Filter "name=\'curl.exe\'" | % CommandLine'], {encoding: 'utf8'}).stdout;
  check('curl was running, its command line shows only the pipe', /-q -K \\\\\.\\pipe\\mpv-[0-9a-f]{32}/.test(running) && !every.some(s => running.includes(s)), running);
  r = await slow;
  check('a slow site is given up after 12 s, the others were shown at once', /too long/.test(line(r, 'subsource')) && Date.now() - started < 14500 && r.steps.includes(1) && r.rows.length > 0, [Date.now() - started, r.steps, line(r, 'subsource')]);

  sites.mode = {}; r = await p.ask('fault');
  check('an answer that the list cannot be made of: said so, counted once, the other sites are listed', /could not read/.test(line(r, 'opensubtitles')) && r.asking === 0 && r.rows.length > 0, r);
  check('and one that breaks the code behind it comes back as odd', same(r.answers, [404, 'odd']), r.answers);

  // --- forgetting, a damaged file
  check('remove a sign-in', same(await p.ask('forget', {site: 'subdl'}), [true]) && (await p.ask('kept', {site: 'subdl'})).key === false && (await p.ask('kept', {site: 'subsource'})).key === true);
  check('a copied sign-in is cleaned', (r = await p.ask('keep_as', {site: 'opensubtitles', as: 'copied', path: keys})).line === false && r.kept && same(Object.values(await p.ask('same_kept', {site: 'opensubtitles', path: keys})), [true, true, true]), r);
  fs.writeFileSync(dat, 'damaged');
  r = await p.ask('search');
  check('a damaged sites.dat means signed out', r.sites?.length === 0, r);
  await p.ask('keep', {path: keys, sites: ['subdl']});
  const aside = fs.readdirSync(path.dirname(dat)).filter(f => f.startsWith('sites.dat.'));
  check('and is put aside, not written over', aside.length === 1 && fs.readFileSync(path.dirname(dat) + '/' + aside[0], 'utf8') === 'damaged' && (await p.ask('kept', {site: 'subdl'})).key, aside);
  const held = spawn('powershell.exe', ['-NoProfile', '-Command', "$f=[IO.File]::Open($env:DAT,'Open','Read','None'); 'held'; Start-Sleep 20"], {env: {...process.env, DAT: dat}});
  const old = fs.readFileSync(dat); await new Promise(done => held.stdout.once('data', done));
  r = await p.ask('keep', {path: keys, sites: ['subsource']});
  held.kill(); await new Promise(done => held.on('exit', done));
  check('a sites.dat that is held by a program is left alone', same(r, [false]) && old.equals(fs.readFileSync(dat)), r);
  const q = new Player();
  try {
    await q.start('ask2', [], OUT + '/second.log');
    const [a, b] = await Promise.all([p.ask('often', {site: 'subdl', path: keys, times: 60}), q.ask('often', {site: 'subsource', path: keys, times: 60})]);
    await Promise.all([p.ask('forget', {site: 'opensubtitles'}), q.ask('often', {site: 'subsource', path: keys, times: 1})]);
    check('two mpv windows keep each other\'s sign-ins', a.fails === 0 && b.fails === 0 && (await p.ask('kept', {site: 'subdl'})).key && (await p.ask('kept', {site: 'subsource'})).key, [a, b]);
  } finally { await q.stop() }
});
