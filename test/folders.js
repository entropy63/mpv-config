// node test/folders.js [list] [home] [cards] [away] [small] [twelve] [large] : several chosen folders.
const { Player, clip, sleep, stopAll, suite, make, idle, page, text, shows, patch, line, OUT, ROOT } = require('./lib');
const fs = require('fs'), path = require('path');
const t = suite(), since = Date.now(), given = process.argv.slice(2), part = n => !given.length || given.includes(n);
const V = path.join(OUT, 'folders-in-' + (given[0] || 'all')), at = (...n) => path.join(V, ...n);
const clean = (p, what) => t.same(p.log.split('\n').filter(l => /\[home\]|traceback/.test(l) && !/is damaged|READ /.test(l)).slice(0, 3), [], what + ': no errors');

(async () => {
  if (part('list')) await t.guard('the list', async () => {
    const c = make('folders-list');
    const start = async s => { if (s) c.write('settings.json', s); const p = await Player.start(c.dir, ['--idle', '--load-scripts=no', '--vo=null', '--script=' + path.join(__dirname, 'folders-drive.lua')], { wait: false });
      p.say = async (...a) => { await p.set('user-data/said', ''); await p.send('script-message', 'do', JSON.stringify(a)); return JSON.parse(await p.until(() => p.get('user-data/said'), 'an answer'))[0]; };
      await sleep(200); return p; };
    const file = () => { const s = c.read('settings.json'); return [s.folder, s.folders]; };
    let p = await start({ folder: 'C:\\Films', hold: 3 });
    t.same([await p.say('get', 'folders'), await p.say('get', 'folder')], [['C:\\Films'], 'C:\\Films'], 'the one folder of an old file carries over');
    for (const again of ['c:\\films\\', 'C:/FILMS', 'C:\\Films']) t.same(await p.say('add', again), 'there', 'refused: ' + again);
    await p.say('add', 'D:\\'); await p.say('add', 'C:\\Films\\Series\\');
    t.same(file(), ['C:\\Films', ['C:\\Films', 'D:\\', 'C:\\Films\\Series\\']], 'added, one inside another too; the first one also as folder');
    t.same(c.read('settings.json').hold, 3, 'the rest of the file stays');
    const tops = { 'C:\\Films\\a.mkv': 'C:\\Films', 'c:/films/series/X/S01': 'C:\\Films\\Series\\', 'C:\\Films\\Series': 'C:\\Films\\Series\\', 'C:\\Films\\Series 2': 'C:\\Films', 'D:\\x': 'D:\\', 'D:\\': 'D:\\', 'C:\\Films': 'C:\\Films', 'C:\\Films2': 'nothing', 'C:\\': 'nothing' };
    for (const [k, v] of Object.entries(tops)) t.same(await p.say('top', k), v, 'the top of ' + k);
    t.same([await p.say('name', 'D:\\'), await p.say('name', 'C:\\Films\\Series\\')], ['D:', 'Series'], 'names');
    await p.say('move', 'D:\\', -1); t.same(file(), ['D:\\', ['D:\\', 'C:\\Films', 'C:\\Films\\Series\\']], 'up');
    await p.say('move', 'D:\\', -1); await p.say('move', 'C:\\Films\\Series', 1); t.same(file()[1].length, 3, 'not past the ends');
    await p.say('move', 'd:', 1); t.same(file()[1], ['C:\\Films', 'D:\\', 'C:\\Films\\Series\\'], 'down');
    await p.say('replace', 'E:\\Neu'); t.same(file()[1], ['E:\\Neu', 'D:\\', 'C:\\Films\\Series\\'], 'another in place of the first');
    // Another window has added one meanwhile.
    c.write('settings.json', { ...c.read('settings.json'), folders: ['E:\\Neu', 'D:\\', 'C:\\Films\\Series\\', 'F:\\Late'] });
    await p.say('remove', 'D:'); t.same(file(), ['E:\\Neu', ['E:\\Neu', 'C:\\Films\\Series\\', 'F:\\Late']], 'removed, and what another window added stays');
    for (let i = 0; i < 9; i++) await p.say('add', 'G:\\' + i);
    t.same([await p.say('add', 'G:\\x'), (await p.say('get', 'folders')).length], ['full', 12], 'at most 12');
    { const twelve = await p.say('get', 'folders'); await p.say('remove', 'G:\\0'); c.write('settings.json', { ...c.read('settings.json'), folders: twelve }); t.same(await p.say('add', 'G:\\y'), 'full', 'another window has filled it: said too'); }
    for (const f of await p.say('get', 'folders')) await p.say('remove', f);
    t.same([file(), await p.say('get', 'folder'), c.read('settings.json').hold], [[undefined, undefined], 'nothing', 3], 'all removed');
    clean(p, 'list'); await p.stop();
    // The version before this one has changed `folder` in a file of this one.
    p = await start({ folder: 'X:\\', folders: ['A:\\', 'B:\\'] }); t.same(await p.say('get', 'folders'), ['X:\\', 'A:\\', 'B:\\'], 'what an old version chose comes first'); await p.stop();
    p = await start({ folder: 'b:', folders: ['A:\\', 'B:\\', 7, '', 'a:'] }); t.same(await p.say('get', 'folders'), ['B:\\', 'A:\\'], 'damaged entries and doubles are left out'); await p.stop();
    p = await start({ folder: 5, folders: 'x' }); t.same(await p.say('get', 'folder'), 'nothing', 'no list at all'); clean(p, 'damaged'); await p.stop();
  });
  // Five folders: Films has folders and videos, Series only folders, Clips only videos, Empty nothing, Late many folders.
  if (given.length !== 1 || given[0] !== 'list') {
    fs.rmSync(V, { recursive: true, force: true });
    for (const n of ['Alpha', 'Beta']) clip(at('Films', n, n + '.mkv')); clip(at('Films/One.mkv')); clip(at('Films/Two.mkv'));
    for (let i = 1; i <= 9; i++) clip(at('Series/Show ' + i, 'a.mkv')); clip(at('Series/Show 1/Deep/Deeper/b.mkv'));
    for (let i = 1; i <= 7; i++) clip(at('Clips/Clip ' + i + '.mkv')); fs.mkdirSync(at('Empty')); clip(at('Late/Last/z.mkv'));
  }
  const all5 = ['Films', 'Series', 'Clips', 'Empty', 'Late'].map(n => at(n)), hits = async p => (await p.report()).hits.map(h => h.id), has = async (p, id) => (await hits(p)).includes(id);
  // The file dialog answers with what is in answer.txt.
  const answers = c => { fs.writeFileSync(path.join(c.dir, 'scripts/home/pick.ps1'), '[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false; [Console]::Out.Write([IO.File]::ReadAllText("$PSScriptRoot/../../answer.txt"))'); return v => fs.writeFileSync(path.join(c.dir, 'answer.txt'), v); };

  if (part('home')) await t.guard('Home', async () => {
    const c = make('folders-home'); c.write('settings.json', { folder: all5[0], folders: all5 });
    // Says which folder is read.
    patch(c.dir, 'scripts/home/files.lua', 'function files.list(dir)\n', 'function files.list(dir)\n    print("READ " .. dir)\n');
    let p = await idle(c.dir); await p.settled(); const reads = n => p.log.includes('READ ' + at(n) + '\r') || p.log.includes('READ ' + at(n) + '\n');
    let r = await p.report();
    t.ok(r.text.includes('Films') && r.text.includes('folders-in-home') && !/My folder(?!s)/.test(r.text) && r.text.includes('My folders'), 'the headline is the name of the folder, its path at the right');
    t.ok(await has(p, 'home:f1:in1') && await has(p, 'home:f1:in3'), 'folders and videos of the first');
    t.same([reads('Films'), reads('Clips'), reads('Late')], [true, false, false], 'only what is on the screen is read'); await p.picture('folders-home-5');
    for (let i = 0; i < 40; i++) await p.key('DOWN');
    r = await p.report(); t.ok(r.hot && r.hot.startsWith('home:f5:') && reads('Late'), 'the arrow keys go through all of them: ' + r.hot); await p.picture('folders-home-end');
    t.ok(await has(p, 'home:f5:in1') && r.text.includes('There are no videos in this folder.'), 'an empty one says so');
    await p.click('home:f5:folder'); r = await p.report(); t.ok(r.page === 'folder' && r.text.includes('Last') && !r.hits.some(h => h.id === 'folder:choose'), 'the headline opens it under My folders'); await p.picture('folders-inside');
    await p.key('ESC'); r = await p.report(); t.ok(r.hits.some(h => h.id === 'folder:top5'), 'back: all of them side by side');
    await p.key('ESC'); t.same((await p.report()).page, 'home', 'and then Home');
    clean(p, 'home'); await p.stop();
    c.write('settings.json', { folder: all5[0] }); p = await idle(c.dir); r = await p.report();
    t.ok(r.text.includes('My folder') && !r.text.includes('My folders') && await has(p, 'home:in1') && await has(p, 'home:folder'), 'one folder: as before'); await p.picture('folders-home-1'); await p.stop();
    c.write('settings.json', { folders: all5.slice(0, 2), folder: all5[0] }); p = await idle(c.dir); await p.until(async () => (await p.report()).pictures > 2, 'pictures'); await p.picture('folders-home-2'); await p.stop();
  });

  if (part('cards')) await t.guard('My folders', async () => {
    const c = make('folders-cards'), answer = answers(c); c.write('settings.json', { folder: all5[0], folders: all5.slice(0, 3) });
    let p = await idle(c.dir), r; const saved = () => c.read('settings.json').folders.map(f => path.basename(f));
    await page(p, 'folder'); await p.until(async () => /10 videos/.test(await text(p)), 'the count of videos'); r = await p.report();
    t.same(r.hits.filter(h => /^folder:top/.test(h.id)).length, 3, 'a card for each'); await p.picture('folders-top');
    await p.click('folder:top2'); await p.click('folder:in1'); await p.click('folder:in1'); r = await p.report(); t.ok(r.text.includes('Deeper'), 'two levels down');
    await p.key('ESC'); await p.key('ESC'); r = await p.report(); t.ok(r.text.includes('Show 9') && await has(p, 'folder:back'), 'back to the chosen folder');
    await p.click('folder:back'); t.ok(await has(p, 'folder:top1'), 'then to the top');
    answer(all5[4]); await p.click('folder:add'); await p.until(() => saved().length === 4, 'the new one'); await t.soon(() => has(p, 'folder:top4'), true, 'added'); 
    answer(all5[4].toUpperCase()); await p.click('folder:add'); await shows(p, 'is on Home already'); t.same(saved().length, 4, 'twice is refused with a note');
    await p.point('folder:top1'); await p.key('MBTN_RIGHT'); await shows(p, 'Remove from Home'); await p.picture('folders-menu'); await p.key('ESC'); t.same([(await p.report()).page, saved().length], ['folder', 4], 'Escape closes the list only');
    await p.point('folder:top1'); await p.key('MBTN_RIGHT'); await p.click('popup:2'); await shows(p, 'Nothing is deleted.');
    t.same([saved(), fs.existsSync(at('Films/One.mkv'))], [['Series', 'Clips', 'Late'], true], 'taken off, still on the disk'); await p.picture('folders-removed');
    await p.click('folder:top3'); await p.key('ESC'); await p.key('LEFT'); await p.key('RIGHT'); await p.key('MENU'); await shows(p, 'Remove from Home'); await p.key('ESC'); t.ok(true, 'the menu key does the same');
    // Settings.
    await page(p, 'settings'); r = await p.report(); t.ok(r.text.includes('Series, Clips, Late'), 'Settings names them'); await p.picture('folders-settings-row');
    await p.click('settings:folder2'); await p.picture('folders-settings'); await p.click('popup:down1'); t.same(saved(), ['Clips', 'Series', 'Late'], 'down'); await p.click('popup:up3'); t.same(saved(), ['Clips', 'Late', 'Series'], 'up');
    await p.click('popup:remove1'); t.same(saved(), ['Late', 'Series'], 'removed'); await p.click('popup:add'); await t.soon(() => p.report().then(r => /is on Home already/.test(r.text)), true, 'adding a folder that is there, in Settings');
    answer(all5[3]); await p.click('popup:add'); await t.soon(saved, ['Late', 'Series', 'Empty'], 'added in Settings'); t.same((await p.report()).page, 'settings', 'and still there');
    for (let i = 0; i < 2; i++) await p.click('popup:remove1');
    await p.key('ESC'); t.same(c.read('settings.json').folder, all5[3], 'one is left'); await page(p, 'folder'); t.ok((await text(p)).includes('My folder') && await has(p, 'folder:choose'), 'one alone opens directly');
    clean(p, 'cards'); await p.stop();
  });

  if (part('away')) await t.guard('a drive that is not there', async () => {
    const c = make('folders-away'), gone = ['Q:\\Old films', 'R:\\', '\\\\nobody\\share']; const list = [gone[0], all5[0], gone[1], all5[1]];
    // Asking takes 1.5 s and then says no.
    patch(c.dir, 'scripts/home/drives.lua', '"icacls.exe", root', `"${process.execPath.replace(/\\/g, '/')}", "-e", "setTimeout(() => process.exit(5), 1500)"`);
    c.write('settings.json', { folder: list[0], folders: list }); const from = Date.now();
    let p = await idle(c.dir); await p.until(() => has(p, 'home:f2:in1'), 'the second folder', 1500); t.ok(true, 'the others are not held up');
    await shows(p, 'its drive is not connected'); await p.picture('folders-away'); 
    await page(p, 'folder'); await shows(p, 'Not connected'); await p.picture('folders-away-top'); await p.click('folder:top1'); await p.until(() => has(p, 'folder:other'), 'Remove there');
    await p.key('ESC'); await p.key('ESC'); await p.until(() => has(p, 'home:f1:choose'), 'Remove from Home'); await p.click('home:f1:choose');
    t.same(c.read('settings.json').folders, list.slice(1), 'removed'); clean(p, 'away'); await p.stop();
  });

  if (part('small')) await t.guard('a small window', async () => {
    const c = make('folders-small'); c.write('settings.json', { folder: all5[0], folders: all5 });
    const p = await Player.start(c.dir, ['--idle', '--force-window=yes'], { size: '640x400' }); await p.until(async () => (await p.report()).open === 'page', 'Home'); await p.picture('folders-small-home');
    await page(p, 'folder'); await p.picture('folders-small-top'); await p.point('folder:top1'); await p.key('MBTN_RIGHT'); await p.picture('folders-small-menu'); await p.key('ESC');
    await page(p, 'settings'); await p.click('settings:folder2'); await p.picture('folders-small-settings'); const r = await p.report();
    t.ok(r.hits.filter(h => /^popup:(add|remove1)$/.test(h.id)).every(h => h.x >= 0 && h.y + h.h <= r.h * r.s && h.x + h.w <= r.w * r.s), 'the list fits'); clean(p, 'small'); await p.stop();
  });

  const twelve = ['Films', 'Series', 'Clips', 'Empty', 'Late', 'أفلام ومسلسلات', 'Films 7', 'Films 8', 'Films 9', 'A very long name of a folder that does not fit below its card', 'Films 11', 'Films 12'].map(n => at(n));
  if (part('twelve') || part('large')) for (const d of twelve.slice(5)) { clip(path.join(d, 'الموسم الأول', 'الحلقة 1.mkv')); clip(path.join(d, 'Loose.mkv')); }
  const inside = (r, re) => r.hits.filter(h => re.test(h.id)).every(h => h.x >= 0 && h.x + h.w <= r.w * r.s + 1);
  if (part('twelve')) await t.guard('twelve folders', async () => {
    const c = make('folders-twelve'), answer = answers(c); c.write('settings.json', { folder: twelve[0], folders: twelve }); const saved = () => c.read('settings.json').folders.map(f => path.basename(f));
    let p = await idle(c.dir), r; const at_ = Date.now() - p.began; t.ok(at_ < 5000, 'Home after ' + at_ + ' ms');
    for (let i = 0; i < 90 && !/^home:f12:in/.test((await p.report()).hot || ''); i++) await p.key('DOWN'); r = await p.report(); t.ok(/^home:f12:in/.test(r.hot), 'the arrow keys reach the last of twelve: ' + r.hot); await p.picture('folders-twelve-home');
    for (let i = 0; i < 90 && !/^home:f6:/.test((await p.report()).hot || ''); i++) await p.key('UP'); r = await p.report(); t.ok(/^home:f6:/.test(r.hot) && r.text.includes('أفلام ومسلسلات'), 'up again, to the Arabic one: ' + r.hot); await sleep(2500); await p.picture('folders-arabic-home');
    await page(p, 'folder'); r = await p.report(); t.ok(r.text.includes('أفلام ومسلسلات') && r.hits.some(h => h.id === 'folder:top12'), 'twelve cards'); await p.until(async () => /1 season · 2 videos/.test(await text(p)), 'an Arabic season'); await p.until(async () => (await p.report()).pictures >= 11, 'pictures'); await p.picture('folders-twelve-top');
    answer(at('Films', 'Alpha')); await p.click('folder:add'); await shows(p, 'at most 12 folders'); t.same(saved().length, 12, 'a thirteenth is refused, and why');
    await p.click('folder:top6'); await shows(p, 'الموسم الأول'); await p.picture('folders-arabic-inside'); await p.key('ESC');
    await page(p, 'settings'); await p.click('settings:folder2'); await p.picture('folders-twelve-settings'); await p.send('mouse', ...(h => [Math.round(h.x + 20), Math.round(h.y + h.h / 2)])((await p.report()).hits.find(h => h.id === 'popup:remove1'))); for (let i = 0; i < 12; i++) await p.key('WHEEL_DOWN');
    await p.click('popup:remove12'); t.same([saved().length, saved().includes('Films 12')], [11, false], 'the last one of the long list can be removed'); await p.click('popup:up6'); t.same(saved()[4], 'أفلام ومسلسلات', 'the Arabic one up'); clean(p, 'twelve'); await p.stop();
    // Twelve on drives that are asleep: Home is there, and nobody waits for them.
    patch(c.dir, 'scripts/home/drives.lua', '"icacls.exe", root', `"${process.execPath.replace(/\\/g, '/')}", "-e", "setTimeout(() => process.exit(5), 1500)"`);
    const far = 'QRSTUVWXYJK'.split('').map(l => l + ':\\Away'); c.write('settings.json', { folder: far[0], folders: [...far, all5[0]] });
    p = await idle(c.dir); const k = Date.now(); for (let i = 0; i < 10; i++) await p.key('DOWN'); t.ok(Date.now() - k < 3000, 'ten keys with eleven drives asleep: ' + (Date.now() - k) + ' ms'); await page(p, 'folder'); await p.until(async () => (await text(p)).split('Not connected').length === 12, 'eleven not connected', 30000); t.ok(await has(p, 'folder:top12'), 'and the one that is there'); await p.picture('folders-twelve-away'); clean(p, 'asleep'); await p.stop();
  });
  // At 150 % and on a 4K screen: TEST_SCALE and the size of the window.
  if (part('large')) for (const [name, scale, size] of [['150', '1.5', '1920x1080'], ['4k', '1', '3840x2160'], ['4k-150', '1.5', '3840x2160']]) await t.guard(name, async () => {
    process.env.TEST_SCALE = scale; const c = make('folders-' + name); delete process.env.TEST_SCALE; c.write('settings.json', { folder: twelve[0], folders: twelve });
    const p = await Player.start(c.dir, ['--idle', '--force-window=yes'], { size }); await p.until(async () => (await p.report()).open === 'page', 'Home');
    // Larger than the screen here.
    if (await p.get('osd-width') + 'x' + await p.get('osd-height') !== size) require('child_process').execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'size.ps1'), String(await p.get('window-id')), ...size.split('x')]);
    await t.soon(async () => await p.get('osd-width') + 'x' + await p.get('osd-height'), size, name + ': the window');
    const look = async (what, re) => { const r = await p.report(); t.ok(inside(r, re) && r.hits.some(h => re.test(h.id)) && r.pictures <= 63, what); await p.until(async () => !/Folder\n|Looking/.test(await text(p)), 'the folders'); await sleep(2500); await p.picture('large-' + name + '-' + what); };
    await look('home', /^home:/); await page(p, 'folder'); await look('folders', /^folder:/); await p.point('folder:top3'); await p.key('MBTN_RIGHT'); await p.picture('large-' + name + '-menu'); await p.key('ESC');
    await page(p, 'settings'); await look('settings', /^settings:/); await p.click('settings:folder2'); await p.picture('large-' + name + '-list'); await p.key('ESC'); await line(p, 'settings:sorted'); await page(p, 'home'); await p.until(async () => !(await text(p)).includes('Sorting'), 'sorted'); await look('sorted', /^home:/); clean(p, name); await p.stop();
  });

  t.end(since);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(stopAll);
