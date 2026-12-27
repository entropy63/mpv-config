// The three subtitle sites, made up, on 127.0.0.1. Shapes as in design/mpv/subtitle-sources.md.
// sites.mode[site] chooses how a site behaves; sites.log keeps what was asked.
const http = require('http'), zlib = require('zlib');

const srt = (text, n = 1) => `${n}\r\n00:00:01,000 --> 00:00:04,000\r\n${text}\r\n\r\n`;

// --- archives, written by hand: there is no program on this PC that makes RAR files
function zip(files) {
  const parts = [], central = []; let at = 0;
  for (const f of files) {
    const name = Buffer.from(f.name), raw = Buffer.from(f.data || ''), data = zlib.deflateRawSync(raw), crc = zlib.crc32(raw);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt16LE(8, 8); h.writeUInt32LE(0x5a210000, 10);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(f.size ?? raw.length, 22); h.writeUInt16LE(name.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(0x0314, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x800, 8); c.writeUInt16LE(8, 10); c.writeUInt32LE(0x5a210000, 12);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(f.size ?? raw.length, 24); c.writeUInt16LE(name.length, 28);
    c.writeUInt32LE((((f.link ? 0o120777 : 0o100644) << 16) >>> 0), 38); c.writeUInt32LE(at, 42);
    parts.push(h, name, data); central.push(c, name); at += 30 + name.length + data.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, cd, e]);
}
function rar4(files) {
  const crc16 = b => { const c = Buffer.alloc(2); c.writeUInt16LE(zlib.crc32(b) & 0xffff); return c };
  const head = b => Buffer.concat([crc16(b), b]);
  const main = Buffer.alloc(11); main[0] = 0x73; main.writeUInt16LE(13, 3);
  const out = [Buffer.from('526172211a0700', 'hex'), head(main)];
  for (const f of files) {
    const name = Buffer.from(f.name), data = Buffer.from(f.data), h = Buffer.alloc(30);
    h[0] = 0x74; h.writeUInt16LE(0x8000, 1); h.writeUInt16LE(32 + name.length, 3); h.writeUInt32LE(data.length, 5); h.writeUInt32LE(data.length, 9);
    h[13] = 2; h.writeUInt32LE(zlib.crc32(data), 14); h.writeUInt32LE(0x5a210000, 18); h[22] = 20; h[23] = 0x30; h.writeUInt16LE(name.length, 24); h.writeUInt32LE(0x20, 26);
    out.push(head(Buffer.concat([h, name])), data);
  }
  out.push(Buffer.from('c43d7b00400700', 'hex'));
  return Buffer.concat(out);
}
function rar5(files) {
  const v = n => { const b = []; do { b.push((n & 127) | (n > 127 ? 128 : 0)); n = Math.floor(n / 128) } while (n); return Buffer.from(b) };
  const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b };
  const head = body => { const b = Buffer.concat([v(body.length), body]); return Buffer.concat([u32(zlib.crc32(b)), b]) };
  const out = [Buffer.from('526172211a070100', 'hex'), head(Buffer.concat([v(1), v(0), v(0)]))];
  for (const f of files) {
    const name = Buffer.from(f.name), data = Buffer.from(f.data);
    out.push(head(Buffer.concat([v(2), v(2), v(data.length), v(4), v(data.length), v(0x20), u32(zlib.crc32(data)), v(0), v(0), v(name.length), name])), data);
  }
  out.push(head(Buffer.concat([v(5), v(0), v(0)])));
  return Buffer.concat(out);
}

const sites = {mode: {}, log: [], file: {}, keys: {}, hash: null, left: 18, port: 0, other: 0, srt, zip, rar4, rar5};
const release = (name, extra) => ({language: 'en', release: name, download_count: 10, hearing_impaired: false, foreign_parts_only: false, ai_translated: false,
  machine_translated: false, from_trusted: false, fps: 25, moviehash_match: false, uploader: {name: 'someone'}, feature_details: {title: 'The Bridge', parent_title: 'Night Train', year: 2019, season_number: 1, episode_number: 3, imdb_id: 1}, ...extra});

function opensubtitles(q, r, url, body) {
  const json = (code, v) => { r.writeHead(code, {'content-type': 'application/json'}); r.end(JSON.stringify(v)) };
  const p = url.pathname.replace('/os/api/v1', '');
  if (q.headers['api-key'] !== sites.keys.opensubtitles.key || !/^\S+ v\d/.test(q.headers['user-agent'])) return json(403, {message: 'You cannot consume this service'});
  const token = q.headers.authorization === 'Bearer ' + sites.keys.token;
  if (p === '/login') {
    if (sites.mode.login) { r.writeHead(sites.mode.login.code, {location: sites.mode.login.to}); return r.end() }
    if (sites.mode.loginSlow) return setTimeout(login, sites.mode.loginSlow);
    return login();
  }
  function login() {
    const b = JSON.parse(body), k = sites.keys.opensubtitles;
    if (b.username !== k.user || b.password !== k.password) return json(401, {message: 'Error, invalid username/password', status: 401});
    return json(200, {user: {allowed_downloads: 20, level: 'Sub leecher', user_id: 1, vip: false}, base_url: 'api.opensubtitles.com', token: sites.keys.token, status: 200});
  }
  if (p === '/infos/user') return token ? json(200, {data: {allowed_downloads: 20, remaining_downloads: sites.left, downloads_count: 20 - sites.left, user_id: 1, vip: false}}) : json(401, {message: 'no token'});
  if (p === '/subtitles') {
    const keys = [...url.searchParams.keys()], data = [];
    if (keys.join() !== [...keys].sort().join()) { r.writeHead(301, {location: '/os/api/v1/subtitles'}); return r.end() }
    const add = (id, name, extra) => data.push({id: String(id), type: 'subtitle', attributes: {...release(name, extra), files: [{file_id: id, file_name: name + '.srt'}]}});
    if (sites.hash && url.searchParams.get('moviehash') === sites.hash) {
      add(101, 'Night.Train.S01E03.1080p.WEB.x264-GRP', {language: 'ar', moviehash_match: true});
      add(102, 'Night.Train.S01E03.1080p.WEB.x264-GRP', {moviehash_match: true});
    }
    add(103, 'Night.Train.S01E04.1080p.WEB.x264-GRP', {download_count: 99999, from_trusted: true, feature_details: {title: 'x', parent_title: 'Night Train', season_number: 1, episode_number: 4}});
    if (sites.mode.names) sites.mode.names.forEach((n, i) => add(150 + i, n, {language: 'ar', feature_details: {title: 'Night Train', season_number: 1, episode_number: 3}}));
    add(104, 'Night.Train.S01E03.720p.HDTV.x264-OTHER', {download_count: 500});
    add(105, 'Night.Train.S01E03.720p.HDTV.x264-OTHER', {ai_translated: true, language: 'ar', download_count: 9000});
    return json(200, {total_pages: 1, total_count: data.length, per_page: 60, page: 1, data});
  }
  if (p === '/download') {
    if (sites.mode.token === 'old') { sites.mode.token = null; return json(401, {message: 'invalid token'}) }
    if (sites.left <= 0) return json(406, {requests: 21, remaining: -1, message: 'You have downloaded your allowed 20 subtitles for 24h.', reset_time: '3 hours', reset_time_utc: '2026-12-27T00:00:00.000Z'});
    sites.left--;
    return json(200, {link: `http://127.0.0.1:${sites.other}${sites.mode.link || '/files/' + JSON.parse(body).file_id}`, file_name: 'x.srt', requests: 20 - sites.left, remaining: sites.left, message: 'ok', reset_time: '3 hours', reset_time_utc: '2026-12-27T00:00:00.000Z'});
  }
  json(404, {});
}
function subdl(q, r, url) {
  const json = (code, v) => { r.writeHead(code, {'content-type': 'application/json'}); r.end(JSON.stringify(v)) };
  const key = sites.keys.subdl.key;
  const list = [
    {n_id: 'n201', url: '/subtitle/201-1.zip', name: 'Night.Train.S01E03.720p.HDTV.x264-OTHER', language: 'EN', season: 1, episode: 3, full_season: false, hi: false, author: 'a'},
    {n_id: 'n202', url: '/subtitle/202-1.zip', name: 'Night.Train.S01.1080p.WEB.x264-GRP', language: 'AR', season: 1, episode: null, episode_from: 1, episode_end: 8, full_season: true, hi: false, author: 'a'},
    {n_id: 'n203', url: '/subtitle/203-1.zip', name: 'Night.Train.S02E03.1080p.WEB', language: 'AR', season: 2, episode: 3, full_season: false, hi: false, author: 'a'},
  ];
  if (url.pathname.startsWith('/subdl/api/v2/')) {
    if (sites.mode.subdl === 'v2gone') return json(404, {message: 'Not Found'});
    if (q.headers.authorization !== 'Bearer ' + key) return json(401, {error: {code: 'invalid_api_key', message: 'bad key ' + key}});
    const p = url.pathname.slice(14);
    if (p === 'me') return json(200, {plan: 'free'});
    if (sites.mode.subdl === 'nothing') return json(404, {error: {code: 'not_found', message: 'No movie found'}});
    if (p === 'files/search' || p === 'subtitles/search') return json(200, {status: true, subtitles: list});
    const m = p.match(/^subtitles\/(\w+)\/download$/);
    if (m) return r.end(sites.file[m[1]] || '');
  }
  if (url.pathname === '/subdl/api/v1/subtitles') {
    if (url.searchParams.get('api_key') !== key) return json(403, {status: false, error: 'wrong api key'});
    return json(200, {status: true, results: [{name: 'Night Train'}], subtitles: list.map(({n_id, ...x}) => x), totalPages: 1});
  }
  const m = url.pathname.match(/^\/subdl-files\/subtitle\/(\d+)-1\.zip$/);
  if (m) return q.headers['x-api-key'] === key ? r.end(sites.file['n' + m[1]] || '') : json(403, {});
  json(404, {});
}
function subsource(q, r, url) {
  const json = (code, v) => { r.writeHead(code, {'content-type': 'application/json'}); r.end(JSON.stringify(v)) };
  if (q.headers['x-api-key'] !== sites.keys.subsource.key) return json(401, {success: false, message: 'Invalid API key'});
  const p = url.pathname.replace('/subsource/api/v1', '');
  if (p === '/movies/search') return json(200, {success: true, data: [
    {movieId: 1, title: 'Night Train Murders', releaseYear: 2015, season: 1}, {movieId: 2, title: 'Night Train', releaseYear: 2019, season: 2}, {movieId: 3, title: 'Night Train', releaseYear: 2019, season: 1}]});
  if (p === '/subtitles') return json(200, {success: true, pagination: {pages: 1}, data: url.searchParams.get('movieId') !== '3' ? [] : [
    {subtitleId: 301, language: 'english', releaseInfo: ['Night.Train.S01E03.1080p.BluRay.x264-DISC'], hearingImpaired: true, foreignParts: false, contributors: []},
    {subtitleId: 302, language: 'arabic', releaseInfo: ['Night.Train.S01E03.1080p.WEB.x264-GRP'], hearingImpaired: false, foreignParts: false, contributors: []}]});
  const m = p.match(/^\/subtitles\/(\d+)\/download$/);
  if (m) return r.end(sites.file['s' + m[1]] || '');
  json(404, {});
}

function trouble(mode, r) {
  const say = (code, body, headers) => { r.writeHead(code, headers || {'content-type': 'application/json'}); r.end(body); return true };
  if (mode === 'html403') return say(403, '<html>Attention required</html>');
  if (mode === 'limit') return say(200, '{"status": false, "error": "Daily download limit for subtitles reached"}');
  if (/^\d+$/.test(mode)) return say(Number(mode), '{"message":"no"}', mode === '429' ? {'retry-after': '7'} : {});
  if (mode === 'odd') return say(200, '{"data": [{"attributes": 5}, 7, null], "subtitles": "x"');
  if (mode === 'oddshape') return say(200, '{"data": 5, "subtitles": 7}');
  if (mode === 'html') return say(200, '<!DOCTYPE html><html><body>Checking your browser</body></html>');
  if (mode === 'empty') return say(200, '');
  if (mode === 'big') return say(200, Buffer.alloc(11 * 1024 * 1024, 32));
  if (mode === 'cut') { r.socket.destroy(); return true }
  if (mode === 'never') return true;
  if (mode === 'away') return say(302, '', {location: `http://127.0.0.1:${sites.other}/elsewhere`});
  if (mode === 'unsafe') return say(302, '', {location: 'file:///C:/Windows/win.ini'});
  if (mode === 'loop') return say(302, '', {location: '/subdl/api/v2/again'});
  return false;
}

function answer(q, r) {
  let body = '';
  q.on('data', d => body += d).on('end', () => {
    const url = new URL(q.url, 'http://127.0.0.1'), site = {os: 'opensubtitles', 'subdl-files': 'subdl'}[url.pathname.split('/')[1]] || url.pathname.split('/')[1];
    sites.log.push({site, method: q.method, path: url.pathname, query: Object.fromEntries(url.searchParams), headers: q.headers, body});
    const mode = sites.mode[site] || url.pathname.endsWith('/download') && sites.mode.download;
    if (mode && trouble(mode, r)) return;
    const slow = url.pathname.endsWith('/download') ? sites.mode.downloadSlow : /search|subtitles$/.test(url.pathname) && sites.mode.searchSlow;
    if (slow) setTimeout(go, slow); else go();
  });
  function go() {
    const url = new URL(q.url, 'http://127.0.0.1'), site = {os: 'opensubtitles', 'subdl-files': 'subdl'}[url.pathname.split('/')[1]] || url.pathname.split('/')[1];
    if (site === 'opensubtitles') return opensubtitles(q, r, url, body);
    if (site === 'subdl') return subdl(q, r, url);
    if (site === 'subsource') return subsource(q, r, url);
    r.writeHead(404); r.end();
  }
}
// Another server, as the place where files lie or where a redirect leads.
function elsewhere(q, r) {
  const entry = {site: 'elsewhere', path: q.url, headers: q.headers, body: ''};
  sites.log.push(entry);
  q.on('data', d => entry.body += d);
  if (q.url.startsWith('/stream/')) return r.end(sites.stream);
  if (q.url.startsWith('/link/')) return r.end(srt('from a link'));
  const m = q.url.match(/^\/files\/(\d+)$/);
  r.end(m ? sites.file['o' + m[1]] ?? srt('from OpenSubtitles') : '{"subtitles": []}');
}

const listen = f => new Promise(done => { const s = http.createServer(f); s.listen(0, '127.0.0.1', () => done(s)) });
sites.start = async () => { sites.servers = [await listen(answer), await listen(elsewhere)]; [sites.port, sites.other] = sites.servers.map(s => s.address().port) };
sites.stop = () => sites.servers.forEach(s => { s.closeAllConnections(); s.close() });
module.exports = sites;
