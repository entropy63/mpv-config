// Part of test/subs.js: downloading, unpacking, saving, loading.
const {fs, path, net, crypto, spawnSync, sites, MPV, ROOT, OUT, LOG, CONFIG, VIDEOS, TEMP, wait, same, check, secrets, token, every, secret, Player, hashOf, line, names, arabic1256, video, beside, count, run} = require('./subs-lib.js');

run(async (p, keys) => {
  const episode = video('Night.Train.S01E03.1080p.WEB.x264-GRP.mkv');
  await p.ask('keep', {path: keys, sites: ['opensubtitles', 'subdl', 'subsource']});
  await p.open(episode);
  let r;
  // --- downloads
  sites.mode = {};
  r = await p.ask('search', {fresh: true}); sites.log.length = 0;
  let d = await p.ask('download', {row: 1});
  const target = VIDEOS + '/Night.Train.S01E03.1080p.WEB.x264-GRP.ar.srt';
  check('saved beside the video and shown', d.path === target && d.beside === true && d.shown?.replace(/\\/g, '/') === target && d.language === 'ar', d);
  check('files are fetched without keys', !every.some(s => JSON.stringify(sites.log.find(l => l.site === 'elsewhere').headers).includes(s)));
  check('no second login', count('opensubtitles', '/login') === 0);
  d = await p.ask('download', {row: 1});
  check('never over an existing file', same(beside(episode), ['Night.Train.S01E03.1080p.WEB.x264-GRP.2.ar.srt', 'Night.Train.S01E03.1080p.WEB.x264-GRP.ar.srt']), beside(episode));
  sites.mode.token = 'old'; sites.log.length = 0;
  d = await p.ask('download', {row: 1});
  check('an old token is renewed once', d.path && count('opensubtitles', '/login') === 1, d);
  sites.left = 0;
  d = await p.ask('download', {row: 2});
  check('nothing left today', /no downloads left today, new ones at \d\d:00/.test(d.line), d);
  sites.file.s302 = sites.zip([{name: 'Night.Train.S01E03.ar.srt', data: sites.srt('from SubSource')}]);
  d = await p.ask('download', {row: 1});
  check('the same subtitle from the next site', d.path && fs.readFileSync(d.path, 'utf8').includes('from SubSource'), d);
  sites.left = 18;

  const pack = [1, 2, 3, 4].map(n => ({name: `Season 1/Night.Train.S01E0${n}.1080p.srt`, data: sites.srt('episode ' + n)}));
  const text = async (data, row = 3) => { sites.file.n202 = data; const d = await p.ask('download', {row}); return d.path ? fs.readFileSync(d.path, 'utf8') : d.line || d.crash };
  check('zip: right episode of a season', /episode 3/.test(await text(sites.zip([{name: 'read me.txt', data: 'x'}, {name: 'run.exe', data: 'MZ'}, ...pack]))));
  check('zip: episodes named by number only', /episode 3/.test(await text(sites.zip([1, 2, 3, 4].map(n => ({name: `0${n}.SRT`, data: sites.srt('episode ' + n)}))))));
  check('zip: episode missing', /not in the packed file/.test(await text(sites.zip(pack.filter(x => !/E03/.test(x.name))))));
  check('zip: the other language is not taken', /episode ar/.test(await text(sites.zip([{name: 'S01E03.en.srt', data: sites.srt('episode en')}, {name: 'S01E03.ar.srt', data: sites.srt('episode ar')}]))));
  check('zip: names nobody can place', /not in the packed file/.test(await text(sites.zip([{name: 'a.srt', data: sites.srt('a')}, {name: 'b.srt', data: sites.srt('b')}]))));
  check('zip: Arabic, quotes, brackets in names', /episode 3/.test(await text(sites.zip([{name: "[مجموعة] قطار 'الليل' - 03 [1080p].srt", data: sites.srt('episode 3')}]))));
  check('zip: Arabic names tell the episode', /episode 3/.test(await text(sites.zip([2, 3, 4].map(n => ({name: `قطار الليل/الحلقة ${n}.srt`, data: sites.srt('episode ' + n)}))))));
  check('rar 5: an Arabic name beside the right one', /episode 3/.test(await text(sites.rar5([{name: 'اقرأ.txt', data: 'x'}, ...pack]))));
  check('rar 4', /episode 3/.test(await text(sites.rar4(pack.map(x => ({...x, name: path.basename(x.name)}))))));
  check('rar 5', /episode 3/.test(await text(sites.rar5(pack.map(x => ({...x, name: path.basename(x.name)}))))));
  const evil = 'evil' + process.pid + '.S01E03.srt';
  await text(sites.zip([{name: '../../../' + evil, data: sites.srt('evil')}, {name: 'C:/Users/Public/' + evil, data: sites.srt('evil')}]));
  const temp = TEMP;
  check('zip: no path gets outside', ![temp, path.dirname(temp), path.dirname(path.dirname(temp)), process.env.TEMP, 'C:/Users/Public'].some(x => fs.existsSync(path.join(x, evil))));
  check('zip: links refused', /could not be opened/.test(await text(sites.zip([{name: 'S01E03.srt', data: 'C:/Windows/win.ini', link: true}]))));
  check('zip: too much inside refused', /could not be opened/.test(await text(sites.zip([{name: 'S01E03.srt', data: sites.srt('x'), size: 2e9}]))));
  check('zip: more than 2000 entries refused', /could not be opened/.test(await text(sites.zip([...Array(2001)].map((_, n) => ({name: n ? n + '.txt' : 'S01E03.srt', data: sites.srt('x')}))))));
  check('zip: 2000 entries are fine', /only one/.test(await text(sites.zip([...Array(2000)].map((_, n) => ({name: n ? n + '.txt' : 'S01E03.srt', data: sites.srt('only one')}))))));
  const two = (a, b) => sites.zip([{name: a, data: sites.srt('first')}, {name: b, data: sites.srt('second')}]);
  check('zip: HI is no language', /first/.test(await text(two('S01E03.HI.srt', 'S01E04.srt'))));
  check('zip: the language before SDH, CC, forced', /second/.test(await text(two('S01E03.en.sdh.srt', 'S01E03.ar.cc.srt'))));
  check('zip: No is no language', /first/.test(await text(two('Dr.S01E03.No.srt', 'S01E04.srt'))));
  check('zip: a lone file is taken whatever it is called', /alone/.test(await text(sites.zip([{name: 'Night.Train.It.srt', data: sites.srt('alone')}]))));
  check('zip: but not for another episode', /not in the packed file/.test(await text(sites.zip([{name: 'S01E04.srt', data: sites.srt('alone')}]))));
  const pick = async (language, ...files) => {
    fs.writeFileSync(OUT + '/pick.zip', sites.zip(files.map(f => ({name: f, data: sites.srt('from ' + f)}))));
    return (await p.ask('pick', {path: OUT + '/pick.zip', text: 'Show S01E03', language})).text || '';
  };
  for (const [language, right, ...others] of [['ar', 'Show.S01E03.ar.srt', 'Show.S01E03.HI.srt'], ['ar', 'Show.S01E03.ar.srt', 'Show.S01E03.1080p.No.srt', 'Show.S01E03.en.srt'],
    ['ar', 'Show.S01E03.ar.HI.srt', 'Show.S01E03.HI.srt', 'Show.S01E03.srt'], ['hi', 'Show.S01E03.hi.srt', 'Show.S01E03.SDH.srt', 'Show.S01E03.en.hi.srt', 'Show.S01E03.No.srt'],
    ['hi', 'Show.S01E03.hi.sdh.srt', 'Show.S01E03.cc.srt'], ['no', 'Show.S01E03.no.srt', 'Show.S01E03.HI.srt', 'Show.S01E03.en.srt'], ['no', 'Show.S01E03.Norwegian.srt', 'Show.S01E03.HI.srt'],
    ['ar', 'Show.S01E03.srt', 'Show.S01E04.ar.srt']]) check(`zip: ${right} for ${language}`, (await pick(language, right, ...others)).includes('from ' + right));
  check('zip: damaged', /could not be opened/.test(await text(sites.zip(pack).subarray(0, 90))));
  check('nothing left in the temp folder', fs.readdirSync(temp).filter(x => x.startsWith('mpv-subtitles-')).length === 0);
  check('an error page is no subtitle', /not a subtitle/.test(await text('<html><body>00:00:01,000 --> 00:00:02,000</body></html>')));
  check('an empty file', /not a subtitle/.test(await text('')));
  check('over 10 MB', /far too much/.test(await text(Buffer.alloc(10.5 * 1024 * 1024, 65))));
  const words = 'قطار الليل وصل';
  check('Windows-1256 Arabic', (await text(Buffer.concat([Buffer.from('1\r\n00:00:01,000 --> 00:00:02,000\r\n'), arabic1256(words)]))).includes(words));
  check('UTF-16 Arabic', (await text(Buffer.concat([Buffer.from([255, 254]), Buffer.from(sites.srt(words), 'utf16le')]))).includes(words));
  check('ASS keeps its kind', (await text('[Script Info]\nScriptType: v4.00+\n[Events]\nDialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,x\n')).startsWith('[Script Info]') && beside(episode).some(x => x.endsWith('.ar.ass')));
  check('no unfinished files', beside(episode).every(x => !x.endsWith('.part')));

  // --- links with signs that curl would read as a pattern
  for (const [link, asked] of [['/link/[Grp]x.srt'], ['/link/x[1080p].srt'], ['/link/x{a,b}.srt'], ['/link/a b.srt', '/link/a%20b.srt'], ['/link/ليل.srt', encodeURI('/link/ليل.srt')]]) {
    sites.mode.link = link; sites.log.length = 0; sites.left = 18;
    d = await p.ask('download', {row: 2});
    check('one request for ' + link, d.path && same(sites.log.filter(l => l.site === 'elsewhere').map(l => l.path), [asked || link]), [d, sites.log.map(l => l.path)]);
  }
  sites.mode = {download: '429'};
  d = await p.ask('download', {row: 3}); sites.log.length = 0;
  const again = await p.ask('download', {row: 3});
  check('a site that says wait on a download is left alone', /SubDL: too many questions/.test(d.line) && /wait \d seconds/.test(again.line) && sites.log.length === 0, [d, again, sites.log.length]);
  r = await p.ask('search', {text: 'Night Train S01E08'});
  check('also by searches', count('subdl', '') === 0 && /wait \d seconds/.test(line(r, 'subdl')), r.sites);
  sites.mode = {};

  // --- what an mpv that was killed left behind
  const x32 = c => 'mpv-subtitles-' + c.repeat(32), age = (f, hours) => fs.utimesSync(TEMP + '/' + f, new Date(), new Date(Date.now() - hours * 36e5));
  const outside = OUT + '/outside'; fs.mkdirSync(outside); fs.writeFileSync(outside + '/mine.txt', 'x');
  for (const f of [x32('a'), x32('b'), 'mpv-subtitles-notes']) { fs.mkdirSync(TEMP + '/' + f + '/out', {recursive: true}); fs.writeFileSync(TEMP + '/' + f + '/out/1.srt', 'x') }
  fs.symlinkSync(outside, TEMP + '/' + x32('a') + '/out/link', 'junction');
  age(x32('a'), 25); age(x32('b'), 23); age('mpv-subtitles-notes', 99);
  await p.stop(); await p.start('take2', [], OUT + '/later.log'); await p.open(episode);
  await p.ask('search'); await text(sites.zip(pack));
  check('old folders of ours are cleared, others not, links not followed', same(fs.readdirSync(TEMP).sort(), [x32('b'), 'mpv-subtitles-notes']) && fs.existsSync(outside + '/mine.txt'), fs.readdirSync(TEMP));

  // --- a stream
  sites.stream = fs.readFileSync(episode);
  const address = `http://127.0.0.1:${sites.other}/stream/Night.Train.S01E03.mkv?token=streamtoken`;
  await p.open(address); r = await p.ask('search'); d = await p.ask('download', {row: 1});
  const index = fs.readFileSync(CONFIG + '/saved/subtitles/index.json', 'utf8');
  check('a stream: name without its token, address not written down', d.path === `${CONFIG}/saved/subtitles/Night.Train.S01E03.mkv.${d.language}.srt` && !/streamtoken|127\.0/.test(index) && !sites.log.some(l => l.site !== 'elsewhere' && JSON.stringify(l).includes('streamtoken')), [d, index]);
  await p.open(episode); await p.open(address); await wait(150);
  check('and its subtitle is found again', (await p.get('track-list')).some(t => t.type === 'sub' && t['external-filename']?.includes('saved')));

  // mpv makes a title out of the address: %20 is a blank there, and with ?path=x/key the title is the key alone
  sites.left = 1e6;
  const host = '127.0.0.1:' + sites.other, hidden = /streamkey|streamuser|streampass/;
  for (const [address, file] of [
    [`http://${host}/stream/My%20Show%20S01E03.mkv?api_key=streamkey`, 'My Show S01E03.mkv'],
    [`http://${host}/stream/${encodeURIComponent('قطار الليل')}%20S01E03.mkv?api_key=streamkey`, 'قطار الليل S01E03.mkv'],
    [`http://${host}/stream/Night%20Train%20S01E03.mkv?path=x/streamkey`, 'Night Train S01E03.mkv'],
    [`http://${host}/stream/Day%20Train%20S01E03.mkv#a/streamkey`, 'Day Train S01E03.mkv'],
    [`http://${host}/stream/Who%3F%20S01E03.mkv?a=1&k=streamkey`, 'Who_ S01E03.mkv'],
    [`http://streamuser:streampass@${host}/stream/Old%20Train%20S01E03.mkv?k=streamkey`, 'Old Train S01E03.mkv'],
  ]) {
    sites.log.length = 0;
    await p.open(address); r = await p.ask('search'); d = await p.ask('download', {row: 1});
    check('stream ' + file, d.path === `${CONFIG}/saved/subtitles/${file}.${d.language}.srt` && !hidden.test(r.text), [d, r.text]);
    check('stream: nothing private in a request', sites.log.some(l => l.site === 'subdl') && !sites.log.some(l => !l.path.startsWith('/stream/') && hidden.test(JSON.stringify(l))));
  }
  for (const address of [`http://${host}/stream/?k=streamkey`, `http://streamuser:streampass@${host}/stream/`]) {
    sites.log.length = 0; await p.open(address); r = await p.ask('search');
    check('a stream without a name', !hidden.test(r.text) && !sites.log.some(l => l.site !== 'elsewhere' && (hidden.test(JSON.stringify(l)) || l.query?.query)), [r.text, sites.log.map(l => l.path)]);
  }
  spawnSync(MPV, ['--no-config', '--ovc=mpeg4', '--no-audio', '--oset-metadata=title="Who? What # S01E03"', '--o=' + OUT + '/titled.mkv', episode]);
  sites.stream = fs.readFileSync(OUT + '/titled.mkv');
  await p.open(`http://${host}/stream/a.mkv?k=streamkey`); d = await p.ask('search').then(() => p.ask('download', {row: 1}));
  check('a real title with ? and # stays whole', d.path === `${CONFIG}/saved/subtitles/Who_ What # S01E03.${d.language}.srt`, d);
  check('nothing private in the index or a file name', !hidden.test(fs.readFileSync(CONFIG + '/saved/subtitles/index.json', 'utf8') + fs.readdirSync(CONFIG + '/saved/subtitles')));
  const ours = fs.readFileSync(p.log, 'utf8').split('\n').filter(l => /\]\[(subtitles|drive)\]|Run command: (?!loadfile)/.test(l) && hidden.test(l));
  check('nothing private in our log lines', ours.length === 0, ours.map(l => l.slice(0, 300)));

  // --- odd names, folders without write access
  const strange = video("Night Train 'x' {\\b1} 🎬 رحلة - S01E03 & %PATH%.mkv".replace('\\', ''));
  await p.open(strange); r = await p.ask('search');
  d = await p.ask('download', {row: 1});
  check('quotes, braces, emoji, Arabic', d.path === strange.replace(/mkv$/, d.language + '.srt') && fs.existsSync(d.path), [d, r.text]);
  const locked = video('locked/Night Train S01E03.mkv'), user = process.env.USERNAME;
  spawnSync('icacls', [path.dirname(locked), '/deny', user + ':(WD,AD)']);
  try {
    await p.open(locked); await p.ask('search'); d = await p.ask('download', {row: 1});
    check('no write access: kept in saved/subtitles', d.path === `${CONFIG}/saved/subtitles/Night Train S01E03.${d.language}.srt` && d.beside === false && d.shown, d);
    await p.open(episode); await p.open(locked); await wait(150);
    check('and loaded again next time', (await p.get('track-list')).some(t => t.type === 'sub' && t['external-filename']?.includes('saved')));
  } finally { spawnSync('icacls', [path.dirname(locked), '/remove:d', user]) }

  // --- SubDL without v2, a slow site
  await p.open(episode);
  sites.mode = {subdl: 'v2gone'}; sites.log.length = 0;
  r = await p.ask('search', {fresh: true});
  check('SubDL v1 when v2 does not exist', line(r, 'subdl') === undefined && names(r)?.some(x => x.endsWith('subdl')) && count('subdl', '/v1/') === 1, r.sites);
  sites.file.n202 = sites.zip(pack);
  const at = r.rows?.findIndex(x => x.from === 'subdl') + 1;
  d = await p.ask('download', {row: at});
  check('SubDL v1 download', d.path && /episode 3/.test(fs.readFileSync(d.path, 'utf8')), d);

});
