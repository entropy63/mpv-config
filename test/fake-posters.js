// TVmaze, AniList and Wikipedia, made up, on 127.0.0.1, with answers of the shape of the real ones. Searching is as loose as theirs:
// whatever shares a word comes up. fake.mode[site] chooses how a site behaves; fake.log keeps what was asked.
const http = require('http'), zlib = require('zlib');

// name, first year, last year, how well known (0 to 100), country, posters of seasons, names elsewhere
const SERIES = [
  ['Breaking Bad', 2008, 2013, 98, 'US', [1, 2, 3]], ['Better Call Saul', 2015, 2022, 97, 'US'], ['Game of Thrones', 2011, 2019, 99, 'US', [1, 2]], ['House of the Dragon', 2022, null, 98, 'US'],
  ['The Office', 2005, 2013, 98, 'US'], ['The Office', 2001, 2003, 75, 'GB'], ['House of Cards', 2013, 2018, 94, 'US'], ['House of Cards', 1990, 1990, 50, 'GB'],
  ['Sherlock', 2010, 2017, 97, 'GB'], ['Friends', 1994, 2004, 98, 'US'], ['Friends', 2002, 2002, 2, 'KR'], ['Dark', 2017, 2020, 96, 'DE'], ['Dark Matter', 2015, 2017, 90, 'CA'], ['Dark Matter', 2024, null, 95, 'US'],
  ['Stranger Things', 2016, 2025, 99, 'US'], ['Chernobyl', 2019, 2019, 95, 'US'], ['The Last of Us', 2023, null, 99, 'US'], ["Marvel's Daredevil", 2015, 2018, 93, 'US'], ['24', 2001, 2010, 93, 'US'],
  ['Battlestar Galactica', 2003, 2009, 94, 'US'], ['Battlestar Galactica', 1978, 1979, 80, 'US'], ['Deception', 2018, 2018, 60, 'US'], ['Star Trek: Discovery', 2017, 2024, 90, 'US'], ['Star Trek: Picard', 2020, 2023, 90, 'US'],
  ['One Piece', 1999, null, 97, 'JP'], ['ONE PIECE', 2023, null, 97, 'US'], ['Avatar: The Last Airbender', 2005, 2008, 96, 'US'], ['Avatar: The Last Airbender', 2024, null, 96, 'US'], ['Paranormal', 2020, 2020, 70, 'EG', [], ['ما وراء الطبيعة']],
  ['The Walking Dead', 2010, 2022, 98, 'US'], ['Fear the Walking Dead', 2015, 2023, 95, 'US'], ['Money Heist', 2017, 2021, 97, 'ES', [], ['La Casa de Papel']], ['Peaky Blinders', 2013, 2022, 97, 'GB'], ['Severance', 2022, null, 98, 'US'], ['Lost', 2004, 2010, 97, 'US'],
  ['Alien Nation', 1989, 1990, 40, 'US'], ['Interview', 2011, 2012, 3, 'US'], ['Fargo', 2014, 2024, 96, 'US'], ['Shōgun', 2024, null, 97, 'US'],
];
// english, romaji, more names, year, format, episodes, in how many lists
const ANIME = [
  ['Attack on Titan', 'Shingeki no Kyojin', ['AoT', 'هجوم العمالقة'], 2013, 'TV', 25, 900000], ['Attack on Titan Season 2', 'Shingeki no Kyojin 2', [], 2017, 'TV', 12, 700000], ['Attack on Titan Season 3', 'Shingeki no Kyojin 3', [], 2018, 'TV', 12, 650000],
  ['Demon Slayer: Kimetsu no Yaiba', 'Kimetsu no Yaiba', [], 2019, 'TV', 26, 850000], ['Demon Slayer: Kimetsu no Yaiba – The Movie: Mugen Train', 'Kimetsu no Yaiba: Mugen Ressha-hen', [], 2020, 'MOVIE', 1, 500000],
  ['Onigiri', 'Onigiri', ['Demon Slayer', 'Demon Cutter'], 2016, 'TV_SHORT', 13, 9174], // so it is at AniList
  ['Fullmetal Alchemist', 'Hagane no Renkinjutsushi', [], 2003, 'TV', 51, 350000], ['Fullmetal Alchemist: Brotherhood', 'Hagane no Renkinjutsushi: FULLMETAL ALCHEMIST', ['FMAB'], 2009, 'TV', 64, 800000],
  ['Hunter x Hunter (2011)', 'HUNTER×HUNTER (2011)', [], 2011, 'TV', 148, 750000], ['Hunter x Hunter', 'HUNTER×HUNTER', [], 1999, 'TV', 62, 100000],
  ['One Piece', 'ONE PIECE', [], 1999, 'TV', null, 600000], ['Cowboy Bebop', 'Cowboy Bebop', [], 1998, 'TV', 26, 400000], ['Cowboy Bebop: The Movie', 'Cowboy Bebop: Tengoku no Tobira', [], 2001, 'MOVIE', 1, 100000],
  ['Your Name.', 'Kimi no Na wa.', [], 2016, 'MOVIE', 1, 600000], ['Spirited Away', 'Sen to Chihiro no Kamikakushi', [], 2001, 'MOVIE', 1, 500000], ['Death Note', 'DEATH NOTE', ['مذكرة الموت'], 2006, 'TV', 37, 800000],
  ['Naruto', 'NARUTO', [], 2002, 'TV', 220, 600000], ['Naruto: Shippuden', 'NARUTO: Shippuuden', ['Naruto Shippuden'], 2007, 'TV', 500, 580000], ['Bocchi the Rock!', 'Bocchi the Rock!', [], 2022, 'TV', 12, 300000], ['SPY x FAMILY', 'SPY×FAMILY', [], 2022, 'TV', 12, 450000],
  ['Steins;Gate', 'Steins;Gate', [], 2011, 'TV', 24, 600000], ['Monster', 'MONSTER', [], 2004, 'TV', 74, 300000], ['Berserk', 'Kenpuu Denki Berserk', ['Berserk'], 1997, 'TV', 25, 200000], ['Berserk (2016)', 'Berserk', [], 2016, 'TV', 12, 120000],
];
// title of the article, short description
const FILMS = [
  ['Inception', '2010 film by Christopher Nolan'], ['Inception (soundtrack)', '2010 soundtrack album by Hans Zimmer'], ['The Dark Knight', '2008 film by Christopher Nolan'], ['The Dark Knight (soundtrack)', '2008 soundtrack album'], ['The Dark Knight Rises', '2012 film by Christopher Nolan'],
  ['The Matrix', '1999 film by the Wachowskis'], ['The Matrix (franchise)', 'American media franchise'], ['The Matrix Reloaded', '2003 film by the Wachowskis'], ['Dune (1984 film)', '1984 film by David Lynch'], ['Dune (2021 film)', '2021 film by Denis Villeneuve'], ['Dune: Part Two', '2024 film by Denis Villeneuve'], ['Dune (novel)', '1965 novel by Frank Herbert'],
  ['The Lion King', '1994 American animated film'], ['The Lion King (2019 film)', '2019 film by Jon Favreau'], ['WALL-E', '2008 American animated film'], ['Blade Runner', '1982 film by Ridley Scott'], ['Blade Runner 2049', '2017 film by Denis Villeneuve'], ['2012 (film)', '2009 film by Roland Emmerich'], ['1917 (2019 film)', '2019 film by Sam Mendes'],
  ['Wonder Woman (2017 film)', '2017 film by Patty Jenkins'], ['Wonder Woman 1984', '2020 film by Patty Jenkins'], ["Ocean's Eleven", '2001 film by Steven Soderbergh'], ["Ocean's 11", '1960 film by Lewis Milestone'], ['Titanic', 'British ship that sank in 1912'], ['Titanic (1997 film)', '1997 film by James Cameron'], ['Titanic (1953 film)', '1953 film by Jean Negulesco'],
  ['Amélie', '2001 film by Jean-Pierre Jeunet'], ['Se7en', '1995 film by David Fincher'], ['The Godfather', '1972 film by Francis Ford Coppola'], ['The Godfather Part II', '1974 film by Francis Ford Coppola'], ['The Godfather (film series)', 'American film series'], ['The Making of The Godfather', '1971 documentary about the making of the film'],
  ['Fargo (1996 film)', '1996 film by Joel Coen'], ['Lost', 'Topics referred to by the same term'], ['The Interview', '2014 film by Seth Rogen and Evan Goldberg'], ['Wadjda', '2012 film by Haifaa al-Mansour'], ['Spider-Man: No Way Home', '2021 film by Jon Watts'],
];

const fake = { mode: {}, log: [], port: 0, other: 0, pictures: {} };
const words = s => s.normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').toLowerCase().replace(/×/g, 'x').split(/[^\p{L}\p{N}]+/u).filter(w => w && !['the', 'of', 'a', 'film'].includes(w));
// The more words in common the better, and the shorter name first.
const search = (list, q, names) => {
  const want = words(q);
  return list.map(e => ({ e, n: Math.max(...names(e).map(t => { const has = words(t); return want.filter(w => has.some(h => h === w || h.length > 4 && h.slice(-6) === w.slice(-6))).length * 10 - Math.abs(has.length - want.length); })) }))
    .filter(x => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 10).map(x => x.e);
};
const at = id => `http://127.0.0.1:${fake.port}/pic/${id}`;
const slug = (...a) => a.join('-').replace(/[^\w]+/g, '-').replace(/-+$/, '');
fake.id = { series: e => slug('tv', e[0], e[1]), anime: e => slug('ani', e[0], e[3]), film: e => slug('film', e[0]) };

// An upright PNG of 230 x 325 in a colour of its own.
function png(id, w = 230, h = 325) {
  const c = [...id].reduce((a, b) => (a * 31 + b.charCodeAt(0)) >>> 0, 7), rows = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) rows[y * (w * 3 + 1) + 1 + x * 3 + k] = ((c >> (k * 8)) & 127) + 60 + (y * 60 / h | 0);
  const part = (type, data) => { const b = Buffer.concat([Buffer.from(type), data]), n = Buffer.alloc(8); n.writeUInt32BE(data.length, 0); n.writeUInt32BE(zlib.crc32(b), 4); return Buffer.concat([n.subarray(0, 4), b, n.subarray(4)]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 2], 8);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), part('IHDR', head), part('IDAT', zlib.deflateSync(rows)), part('IEND', Buffer.alloc(0))]);
}

const image = id => ({ medium: at(id), original: at(id) });
function answer(site, url, body) {
  if (site === 'tvmaze') {
    const m = url.pathname.match(/\/shows\/(\d+)\/seasons$/);
    const names = url.pathname.match(/\/shows\/(\d+)\/akas$/);
    if (names) return (SERIES[names[1] - 1][6] || []).map(name => ({ name, country: null }));
    if (m) return (SERIES[m[1] - 1][5] || []).map(n => ({ id: n, number: n, image: n === 3 ? null : image(fake.id.series(SERIES[m[1] - 1]) + '-s' + n) }));
    return search(SERIES, url.searchParams.get('q'), e => [e[0], ...(e[6] || [])]).map(e => ({ score: 0.9, show: { id: SERIES.indexOf(e) + 1, name: e[0], type: 'Scripted', premiered: e[1] + '-01-20', ended: e[2] && e[2] + '-09-29',
      weight: e[3], network: { country: { code: e[4] } }, webChannel: null, image: image(fake.id.series(e)) } }));
  }
  if (site === 'anilist') {
    const q = JSON.parse(body); if (!/search:\$s/.test(q.query)) throw new Error('not the question');
    return { data: { Page: { media: search(ANIME, q.variables.s, e => [e[0], e[1], ...e[2]]).map(e => ({ id: ANIME.indexOf(e) + 1, title: { english: e[0], romaji: e[1], native: null }, synonyms: e[2], seasonYear: e[3], startDate: { year: e[3] },
      format: e[4], episodes: e[5], popularity: e[6], coverImage: { extraLarge: at(fake.id.anime(e)), large: at(fake.id.anime(e)) } })) } } };
  }
  const found = search(FILMS, url.searchParams.get('gsrsearch'), e => [e[0]]);
  if (!found.length) return { batchcomplete: true };
  return { batchcomplete: true, query: { pages: found.map((e, i) => ({ pageid: 100 + FILMS.indexOf(e), ns: 0, title: e[0], index: i + 1, description: e[1], thumbnail: { source: at(fake.id.film(e)), width: 220, height: 330 } })).reverse() } };
}

function trouble(mode, r) {
  const say = (code, body, headers = {}) => { r.writeHead(code, headers); r.end(body); return true; };
  if (mode === '429') return say(429, '{}', { 'retry-after': '2' });
  if (/^\d+$/.test(mode)) return say(Number(mode), '{}');
  if (mode === 'odd') return say(200, '{"data": [7, null], "query": {"pages": 5}, "x": "y"}');
  if (mode === 'list') return say(200, '[7, null, {"show": 5}, {"show": {"name": 7, "image": "x"}}]');
  // Wikipedia says this with a 200.
  if (mode === 'busy') return say(200, '{"error":{"code":"cirrussearch-too-busy-error","info":"Search is currently too busy."}}');
  if (mode === 'html') return say(200, '<!DOCTYPE html><html></html>');
  if (mode === 'never') return true;
  if (mode === 'cut') { r.socket.destroy(); return true; }
  if (mode === 'big') return say(200, Buffer.alloc(9 * 1024 * 1024, 32));
  if (mode === 'away') return say(302, '', { location: `http://127.0.0.1:${fake.other}/elsewhere` });
  if (mode === 'text') return say(200, 'GIF89a no picture');
  if (mode === 'broken') return say(200, Buffer.concat([Buffer.from('ffd8ffe0', 'hex'), Buffer.alloc(3000, 7)]));
  if (mode === 'wide') return say(200, png('wide', 300, 300));
  return false;
}
function serve(q, r) {
  let body = '';
  q.on('data', d => body += d).on('end', () => {
    const url = new URL(q.url, 'http://127.0.0.1'), site = url.pathname.split('/')[1];
    fake.log.push({ site, path: decodeURIComponent(q.url), body, headers: q.headers, method: q.method, time: Date.now() });
    if (fake.mode[site] && trouble(fake.mode[site], r)) return;
    const say = () => {
      if (site === 'pic') { const id = url.pathname.slice(5); return r.end(fake.pictures[id] || png(id)); }
      r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(answer(site, url, body)));
    };
    if (fake.slow) setTimeout(say, fake.slow); else say();
  });
}
const listen = f => new Promise(done => { const s = http.createServer(f); s.listen(0, '127.0.0.1', () => done(s)); });
fake.start = async () => {
  fake.servers = [await listen(serve), await listen((q, r) => { fake.log.push({ site: 'elsewhere', path: q.url }); r.end('{}'); })];
  [fake.port, fake.other] = fake.servers.map(s => s.address().port);
};
fake.stop = () => fake.servers.forEach(s => { s.closeAllConnections(); s.close(); });
module.exports = fake;
