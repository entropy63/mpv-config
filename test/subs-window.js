// Part of test/subs.js: the panel and the sign-in page in a window.
const {fs, path, net, crypto, spawnSync, sites, ROOT, OUT, LOG, CONFIG, VIDEOS, TEMP, wait, same, check, secrets, token, every, secret, Player, hashOf, line, names, arabic1256, video, beside, count, run} = require('./subs-lib.js');

run(async (w, keys) => {
  const episode = video('Night.Train.S01E03.1080p.WEB.x264-GRP.mkv');
  const dpi = Number(process.env.TEST_SCALE || 1), size = await w.get('osd-dimensions');
  w.scale = dpi * Math.max(0.85, Math.min(1.6, Math.min(size.w / 1280, size.h / 720) / dpi));
  const W = size.w / w.scale, H = size.h / w.scale, left = W - 24 - 560;
  const open = () => w.send('script-message-to', 'subtitles', 'open');
  open(); await wait(300);
  check('panel: no video, no panel', !w.screen().includes('Find subtitles'));
  await w.open(episode);
  open(); await wait(400);
  check('panel: asks to sign in', await w.sees(/Sign in to a subtitle site first/) && sites.log.length === 0, w.screen());
  await w.picture('panel-signin');
  await w.click(left + 60, 24 + 104 + 17);
  check('panel: the button opens the sites', await w.sees(/Subtitle sites/), w.screen());
  await w.picture('sites-empty');
  const px = (W - 680) / 2 + 22, top = (H - Math.min(652, H - 40)) / 2 + 82, second = top + 220;
  await w.click(px + 200, second + 107);
  await w.type('wrong1'); await w.keys('ENTER'); await wait(400);
  check('panel: a wrong key is refused', await w.sees(/key was not accepted/) && !fs.existsSync(CONFIG + '/saved/sites.dat'), w.screen());
  check('panel: typed keys are drawn as dots', w.screen().includes('••••••') && !w.screen().includes('wrong1'));
  await w.keys('HOME', 'DEL', 'DEL', 'END', 'BS', 'BS', 'BS', 'BS');
  const real = sites.keys.subdl; sites.keys.subdl = {key: 'typedkey42'};
  await w.type('typezdkey4'); await w.keys('LEFT', 'LEFT', 'LEFT', 'LEFT', 'LEFT', 'BS', 'END'); await w.type('2'); await w.keys('ENTER'); await wait(500);
  check('panel: a good key is kept', await w.sees(/It works/, /Signed in/) && (await w.ask('kept', {site: 'subdl'})).key, [w.screen(), sites.log.slice(-1)[0]?.headers.authorization]);
  // Known limit, not checked: at trace level mpv itself logs every key that is pressed, letter by letter,
  // so a typed key can be put together from such a log. A pasted one cannot:
  sites.keys.subdl = {key: 'pastedkey42'};
  fs.writeFileSync(CONFIG + '/clipboard.txt', 'pastedkey42\r\n');
  await w.keys('Ctrl+v'); await w.sees(/•{11}/); const dots = w.screen(); await w.keys('ENTER');
  check('panel: a pasted key is kept, without its line end', /•{11}(?!•)/.test(dots) && await w.sees(/It works/, /API key, saved/) && sites.log.pop().headers.authorization === 'Bearer pastedkey42', dots);
  check('panel: a pasted key is not in the log', !fs.readFileSync(w.log, 'utf8').includes('pastedkey42'));
  await w.picture('sites-one');
  sites.keys.subdl = real;
  await w.keys('ESC'); await wait(300);
  check('panel: Escape goes back to the search', await w.sees(/Find subtitles/), w.screen());
  await w.keys('ESC');

  // from the sign-in page to the search. Ctrl+V itself is not pressed there: the kit would read the owner's clipboard.
  const paste = async () => (await w.get('input-bindings')).filter(b => b.key === 'Ctrl+v' && b.priority >= 0).sort((a, b) => b.priority - a.priority).map(b => b.cmd);
  w.send('script-message-to', 'subtitles', 'open-sites'); await w.sees(/Subtitle sites/); await wait(100);
  check('panel: the sign-in page has its own paste', /subtitles-paste/.test((await paste())[0]), await paste());
  await w.keys('Ctrl+d'); await w.sees(/Find subtitles/);
  check('panel: Ctrl+D from the sign-in page, paste is the search field\'s', !/subtitles-paste/.test(await paste()) && /subtitles\//.test((await paste())[0]), [await paste(), w.screen()]);
  await w.keys('ESC');

  await w.ask('keep', {path: keys, sites: ['opensubtitles', 'subdl', 'subsource']});
  sites.mode.names = ['{\\b1\\fs90}Night "Train" S01E03 \\N 🎬', 'قطار الليل S01E03 1080p', 'Night.Train.S01E03.' + 'A.very.long.name.'.repeat(12)];
  open(); await wait(900);
  check('panel: list, count and credit', await w.sees(/Fits this file/, /3 sites answered\. OpenSubtitles: 18 of 20 downloads left today/, /Subtitles provided by OpenSubtitles\.com/), w.screen());
  check('panel: the field shows what was read', await w.sees(/Night Train S01E03/));
  await w.picture('panel-list');
  // The subtitle shown now, once it is the one that was asked for; the PC may be busy.
  const shows = async name => { let now; for (let i = 0; i < 160; i++) { now = await w.get('current-tracks/sub'); if (name.test(now?.['external-filename'])) break; await wait(50) } return now };
  await w.keys('ENTER');
  let track = await shows(/x264-GRP\.ar\.srt$/);
  check('panel: Enter loads the best one', /x264-GRP\.ar\.srt$/.test(track?.['external-filename']) && await w.sees(/Shown now/), [track, w.screen()]);
  await w.click(left + 200, 24 + 164 + 56 + 28);
  track = await shows(/x264-GRP\.en\.srt$/);
  check('panel: a click loads that row', /x264-GRP\.en\.srt$/.test(track?.['external-filename']), track);
  await w.picture('panel-shown');
  let before = sites.log.length;
  await w.click(left + 60, 24 + 116 + 17);
  check('panel: a language off, nobody asked', await w.sees(/^(?!.*Arabic, from).*English, from/) && sites.log.length === before, w.screen());
  await w.click(left + 60, 24 + 116 + 17);
  check('panel: and on again', sites.log.length === before && await w.sees(/Arabic, from/));
  await w.click(left + 300, 24 + 62 + 21); await w.keys('END', '`'); check('panel: the key of mpv\'s console is a letter here', await w.sees(/S01E03`/), w.screen());
  await w.keys('BS', 'BS', 'BS'); await w.type('04'); await w.keys('ENTER'); await wait(500);
  check('panel: other words, other list', await w.sees(/^(?!.*S01E03\.720p).*S01E04\.1080p/), w.screen());
  await w.click(left + 300, 24 + 62 + 21); await w.keys('END', 'BS', 'BS', 'BS', 'BS', 'BS', 'BS'); await w.type('x y'); await wait(100);
  check('panel: a space can be typed', await w.sees(/Night Train? ?x y/), w.screen());
  await w.keys('ESC');

  sites.mode = {subdl: '429', subsource: '500'};
  await w.open(video('Reef 2.mkv')); open(); await wait(700);
  check('panel: a line for each site in trouble', await w.sees(/SubDL: too many questions/, /SubSource: has trouble/, /1 site answered/), w.screen());
  await w.picture('panel-trouble');
  await w.click(left + 290, 24 + 116 + 17);
  check('panel: other languages', await w.sees(/Japanese/), w.screen());
  await w.picture('panel-languages');
  await w.keys('ESC', 'ESC');
  sites.mode = {};
  w.send('script-message-to', 'subtitles', 'open-sites'); await wait(300); await w.picture('sites-all');
  await w.keys('ESC');

  sites.mode = {searchSlow: 600}; sites.log.length = 0;
  await w.open(video('Forest walk.mkv')); open(); const asking = await w.sees(/Asking \d sites?/); await w.keys('ESC');
  const drawn = (fs.readFileSync(w.log, 'utf8').match(/Run command: osd-overlay/g) || []).length; await wait(900);
  check('panel: closed while searching, nothing more happens', asking && (fs.readFileSync(w.log, 'utf8').match(/Run command: osd-overlay/g) || []).length === drawn && count('subsource', '/subtitles') === 0, sites.log.map(l => l.path));

  sites.mode = {downloadSlow: 700}; sites.left = 18;
  const e3 = video('Old town S01E03.mkv'), e4 = video('Old town S01E04.mkv');
  await w.open(e3); open(); await w.sees(/3 sites answered/); await w.keys('ENTER'); await w.sees(/Loading/);
  await w.open(e4); await wait(1500); // the panel stays closed: opening it would tell it of the new video
  check('panel: a late subtitle does not land on the next video', (await w.get('track-list')).every(t => t.type !== 'sub') && beside(e3).filter(f => f.startsWith('Old town S01E03')).length === 1, [await w.get('track-list'), beside(e3)]);
  sites.mode = {};

  const lines = () => fs.readFileSync(w.log, 'utf8').split('Run command: osd-overlay').length;
  w.send('set_property', 'pause', false); await wait(200); before = lines(); const asked = sites.log.length; await wait(1000);
  check('panel: closed, nothing is drawn or asked', lines() === before && sites.log.length === asked, lines() - before);

  w.send('set_property', 'pause', true);
  await w.open(episode);
  for (const [name, x, y] of [['small', 960, 540], ['large', 2560, 1440]]) {
    w.send('set_property', 'geometry', x + 'x' + y); await wait(500);
    open(); await wait(700); await w.picture('panel-' + name); await w.keys('ESC');
    w.send('script-message-to', 'subtitles', 'open-sites'); await wait(300); await w.picture('sites-' + name); await w.keys('ESC');
  }
  // --- together with Home and Settings
  w.send('set_property', 'geometry', '1280x720');
  fs.writeFileSync(CONFIG + '/saved/settings.json', JSON.stringify({subs: ['English', 'French', 'Arabic']}));
  await w.open(video('Night Train S01E03.mkv'));
  await w.keys('Ctrl+d');
  check('panel: Ctrl+D, languages in the order of the settings', await w.sees(/English \| French \| Arabic \| Other languages.*Night\.Train\.S01E03\.1080p\.WEB\.x264-GRP \| English/), w.screen());
  await w.keys('Ctrl+d'); await wait(200);
  await w.keys('F2'); await w.sees(/Subtitle language/);
  w.send('script-message-to', 'subtitles', 'open-sites');
  check('panel: the sites over the settings page', await w.sees(/Your own free accounts/), w.screen());
  const heights = [...fs.readFileSync(w.log, 'utf8').matchAll(/z="(\d+)", hidden="no", compute_bounds="no"/g)].map(m => Number(m[1]));
  check('panel: and really on top of it', heights.pop() === Math.max(...heights, 1201), heights.slice(-3));
  await wait(200); await w.click(px + 200, top + 107); await w.type('abc');
  check('panel: typing goes to the field there', await w.sees(/•••/), w.screen());
  await w.picture('sites-over-settings');
  await w.keys('ESC'); await w.keys('DOWN');
  check('panel: Escape goes back to the settings page', await w.sees(/Subtitle language/), w.screen());

  const errors = fs.readFileSync(w.log, 'utf8').split('\n').filter(l => /\[[ef]\]\[subtitles\]/.test(l));
  check('panel: no errors in the log', errors.length === 0, errors);
}, ['--force-window=yes', '--geometry=1280x720', '--auto-window-resize=no', '--no-border', '--osc=no', '--input-cursor=no']);
