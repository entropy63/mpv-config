// node test/posters-names.js : for a table of folder names, what is asked and which answer is taken.
const { Player, make, sleep, stopAll, suite, read_json } = require('./lib');
const fs = require('fs'), path = require('path'), fake = require('./fake-posters'), table = require('./posters-table');
const t = suite(), since = Date.now();
(async () => {
  await fake.start();
  await t.guard('the table', async () => {
    const c = make('posters-names');
    fs.writeFileSync(path.join(c.dir, 'rows.json'), JSON.stringify(table));
    const p = await Player.start(c.dir, ['--idle', '--load-scripts=no', '--vo=null', '--script=' + path.join(__dirname, 'posters-drive.lua'), `--script-opts=home-poster_server=127.0.0.1:${fake.port}`], { wait: false });
    await sleep(200); await p.send('script-message', 'table', path.join(c.dir, 'rows.json'));
    const got = JSON.parse(await p.until(() => p.get('user-data/table'), 'the table', 60000));
    table.forEach(([folder, , , ask, chosen], i) => {
      const want = ask ? ask.split('|') : null; if (want && want.length === 4) want.splice(2, 0, '');
      t.same(got[i].ask, want ? want.join('|') : false, `${folder}: asked`);
      if (want) t.same(got[i].url ? got[i].url.split('/pic/')[1] : null, chosen, `${folder}: chosen`);
    });
    // One question for a title, however many folders have it.
    const asked = fake.log.filter(l => l.site === 'tvmaze' && /search.*Breaking Bad$/i.test(l.path)).length;
    t.same(asked, 1, 'Breaking Bad is asked once');
    t.ok(!fake.log.some(l => /somebody|Videos|\.mkv|1080p|GRP|SubGroup/i.test(l.path + l.body)), 'only titles go out');
    t.ok(!fake.log.some(l => /Person|شخص|أفلام|birthday|party|school/i.test(l.path + l.body)), "no person's name");
    t.same(p.log.split('\n').filter(l => /drive\]|traceback/.test(l)).slice(0, 5), [], 'no errors');
  });
  fake.stop(); t.end(since);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(stopAll);
