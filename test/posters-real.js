// node test/posters-real.js : once, by hand, against the real TVmaze, AniList and Wikipedia, with well-known titles only. Not part of all.js.
// The answers and pictures of the window are left in test/out/real.
const { Player, make, page, clip, sleep, stopAll, suite, patch, text, OUT, EXE } = require('./lib');
const { execFileSync } = require('child_process'), fs = require('fs'), path = require('path');
const t = suite(), since = Date.now(), REAL = path.join(OUT, 'real'), V = path.join(REAL, 'Videos'), KEPT = path.join(REAL, 'posters');
const HUES = [0, 60, 120, 200, 260, 310];
function film(file) {
  const plain = path.join(OUT, 'made-film.mkv');
  if (!fs.existsSync(plain)) execFileSync(EXE, ['--no-config', '--msg-level=all=error', 'av://lavfi:gradients=s=640x360:r=0.1:d=3000:speed=0.02:c0=0x402735:c1=0xd98ab4:x0=0:y0=0:x1=640:y1=360', '--ovc=mpeg4', '--of=matroska', `--o=${plain}`]);
  fs.mkdirSync(path.dirname(file), { recursive: true }); if (!fs.existsSync(file)) fs.copyFileSync(plain, file);
}
const eps = (dir, name, n) => { for (let i = 1; i <= n; i++) clip(path.join(V, dir, name.replace('##', String(i).padStart(2, '0'))), { hue: HUES[(dir.length + i) % 6] }); };
(async () => {
  eps('[Group] Jujutsu Kaisen [1080p]', '[Group] Jujutsu Kaisen - ##.mkv', 9); eps('Avatar The Last Airbender', 'Avatar S01E##.mkv', 7); eps('Better Call Saul', 'Season 1/Better Call Saul S01E##.mkv', 7);
  eps('Demon Slayer', '[Group] Demon Slayer - ##.mkv', 6); eps('One Punch Man', 'One Punch Man - ##.mkv', 7); eps('Squid Game', 'Squid Game S01E##.mkv', 6);
  eps('Stranger.Things.S02.1080p.NF.WEB-DL.x264-GRP', 'Stranger.Things.S02E##.mkv', 9); eps('باب الحارة', 'الحلقة ##.mkv', 6);
  for (const f of ['Coco', 'Dune (2021)', 'Interstellar.2014.1080p.BluRay.x264-GRP', 'Parasite (2019)', 'The Godfather', 'Toy Story', 'Joker']) film(path.join(V, f, 'film.mkv'));
  for (const n of ['Movies/One', 'Movies/Two']) eps(n, 'Clip ##.mkv', 1);
  ['Mountain trip.mkv', 'Old town.mkv', 'Forest walk.mp4', 'Winter.mkv', 'Reef.mkv'].forEach((n, i) => clip(path.join(V, n), { hue: HUES[i] }));
  const c = make('real-config'); fs.rmSync(path.join(c.dir, 'script-opts/home.conf'));
  const ANSWERS = path.join(REAL, 'answers'); fs.mkdirSync(ANSWERS, { recursive: true });
  patch(c.dir, 'scripts/home/posters.lua', '        over = true\n', `        over = true
        ASKED = (ASKED or 0) + 1
        print("ASKED", ("%.1f"):format(mp.get_time()), site, answer.status or answer.err, #(answer.body or ""))
        if what.most < 3000000 then local f = io.open([[${ANSWERS}]] .. "/" .. ASKED .. "-" .. site .. ".json", "wb"); f:write(answer.body or ""); f:close() end\n`);
  const now = Math.floor(Date.now() / 1000), going = ['Better Call Saul/Season 1/Better Call Saul S01E03.mkv', 'Mountain trip.mkv', 'Interstellar.2014.1080p.BluRay.x264-GRP/film.mkv', 'Reef.mkv'];
  c.write('settings.json', { folder: V }); c.write('history.json', { items: going.map((f, i) => ({ path: path.join(V, f), length: [2820, 5400, 8880, 2700][i], pos: [900, 3000, 4000, 1000][i], time: now - i * 5000 })) });
  if (fs.existsSync(KEPT)) fs.cpSync(KEPT, c.file('posters'), { recursive: true });
  const shot = (p, n) => p.picture('real/' + n), count = p => (p.log.match(/ASKED/g) || []).length;
  const start = async size => { const p = await Player.start(c.dir, ['--idle', '--force-window=yes'], { size }); await p.until(async () => (await p.report()).open === 'page', 'Home'); await p.send('mouse', 500, 300); return p; };
  // Until nothing was asked for some seconds.
  const still = async (p, ms) => { for (let n = -1, at = 0, end = Date.now() + 120000; Date.now() < end;) { if (count(p) !== n) { n = count(p); at = Date.now(); } if (Date.now() - at > ms) return; await sleep(50); } };
  const wheel = async (p, n) => { for (let i = 0; i < Math.abs(n); i++) await p.key(n > 0 ? 'WHEEL_DOWN' : 'WHEEL_UP'); };
  await t.guard('the real services', async () => {
    let p = await start('1280x720'); await still(p, 7000); await page(p, 'folder'); await p.send('mouse', 501, 300); await still(p, 7000); await wheel(p, 4); await still(p, 7000); await wheel(p, 12); await still(p, 7000);
    await shot(p, 'folder-below'); await wheel(p, -16); await shot(p, 'folder');
    if (!fs.existsSync(KEPT)) { // The choosing page, for a name that two series have.
      await p.point('folder:in2'); await p.key('MBTN_RIGHT'); await still(p, 6000); t.ok((await text(p)).includes('Choose another poster'), 'choosing for Avatar'); await shot(p, 'choose'); await p.key('ESC');
    }
    await page(p, 'home'); await sleep(500); await p.send('mouse', 30, 500); await shot(p, 'home');
    fs.writeFileSync(path.join(REAL, 'said.txt'), p.log); console.log(p.log.split('\n').filter(l => /ASKED|\[home\]/.test(l)).join('\n')); await p.stop();
    fs.cpSync(c.file('posters'), KEPT, { recursive: true });
    p = await start('960x540'); await sleep(1500); await shot(p, 'narrow-home'); await page(p, 'folder'); await sleep(500); await shot(p, 'narrow-folder'); await p.stop();
    c.write('settings.json', { folder: V, posters: false }); p = await start('1280x720'); await page(p, 'folder'); await p.until(async () => (await p.report()).pictures >= 12, 'the pictures of the videos', 30000); await sleep(3000); await shot(p, 'without'); await p.stop();
  });
  t.end(since);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(stopAll);
