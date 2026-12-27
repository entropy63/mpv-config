// Run it through test/hidden.ps1 (branch main), so that no window shows on the screen:
//   pwsh -NoProfile -File <main>/test/hidden.ps1 90 node test/info.js
// With --sweep it also takes out each label in turn and wants the comparison to notice.
// It checks the playback info (config/scripts/stats.lua) against the
// statistics inside mpv.exe. Clips, pictures and helper scripts go to test/out/info.
const { spawn } = require('child_process');
const fs = require('fs'), net = require('net'), path = require('path');
const { config, bar_places, fixed_scale } = require('./lib');

const root = path.resolve(__dirname, '..').replace(/\\/g, '/');
const out = root + '/test/out/info';
const ours = out + '/fixed/scripts/stats.lua';
// Not mpv.com: that one starts mpv.exe as a child, which outlives it when it is ended.
const program = 'C:/Program Files/MPV/mpv.exe';
fs.mkdirSync(out + '/live', { recursive: true });
fs.cpSync(root + '/config/scripts/stats.lua', ours);
fixed_scale(out + '/fixed');

let failures = 0, checks = 0;
function check(ok, what) {
  checks++;
  if (!ok) { failures++; console.log('  FAILED ' + what); }
}
const wait = ms => new Promise(done => setTimeout(done, ms));

// --- mpv processes -------------------------------------------------------

const running = new Set();
process.on('exit', () => running.forEach(p => p.kill()));
for (const end of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(end, () => process.exit(1));
process.on('uncaughtException', error => { console.log(error); process.exit(1); });

function run(args) {
  const p = spawn(program, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  p.text = '';
  p.stdout.on('data', d => p.text += d);
  p.stderr.on('data', d => p.text += d);
  running.add(p);
  p.ended = new Promise(done => p.on('exit', code => { running.delete(p); done(code); }));
  return p;
}

// Two at a time, as everywhere in these tests.
let making = 0;
async function encode(name, args) {
  const file = `${out}/${name}`;
  if (fs.existsSync(file)) return file;
  while (making > 1) await wait(20);
  making++;
  try { return await make_clip(name, file, args); } finally { making--; }
}

async function make_clip(name, file, args) {
  const p = run(['--no-config', '--load-scripts=no', '--o=' + file, ...args]);
  const code = await p.ended;
  if (code !== 0 || !fs.existsSync(file)) throw new Error(`could not make ${name}:\n${p.text.slice(-800)}`);
  return file;
}

let pipes = 0;
async function player(args, size = '1280x720') {
  const pipe = `\\\\.\\pipe\\mpvnew-info-${process.pid}-${++pipes}`;
  const p = run(['--focus-on=never', '--mute=yes', '--keep-open=yes', '--input-ipc-server=' + pipe,
    '--geometry=' + size, '--no-keepaspect-window', '--no-save-position-on-quit',
    '--no-resume-playback', ...args]);
  let socket;
  for (let i = 0; i < 100 && !socket; i++) {
    await wait(50);
    socket = await new Promise(done => {
      const s = net.connect(pipe);
      s.on('connect', () => done(s));
      s.on('error', () => done(null));
    });
  }
  if (!socket) throw new Error('mpv did not start:\n' + p.text.slice(-800));
  socket.on('error', () => {});
  const waiting = new Map();
  let id = 0, rest = '';
  socket.setEncoding('utf8');
  socket.on('data', text => {
    const lines = (rest + text).split('\n');
    rest = lines.pop();
    for (const line of lines) {
      const answer = JSON.parse(line);
      if (answer.request_id && waiting.has(answer.request_id)) {
        waiting.get(answer.request_id)(answer);
        waiting.delete(answer.request_id);
      }
    }
  });
  const ask = (...command) => new Promise(done => {
    waiting.set(++id, done);
    socket.write(JSON.stringify({ command, request_id: id }) + '\n');
  });
  const m = {
    process: p, ask,
    get: async name => (await ask('get_property', name)).data,
    async until(name, test, what) {
      for (let i = 0; i < 200; i++) {
        const value = await m.get(name);
        if (test(value)) return value;
        await wait(25);
      }
      throw new Error(`waited too long for ${what || name}\n` + p.text.split('\n').filter(l => /^\[/.test(l)).slice(0, 8).join('\n'));
    },
    async quit() {
      ask('quit');
      await Promise.race([p.ended, wait(1500)]);
      p.kill();
    },
  };
  return m;
}

// --- Lua helpers -----------------------------------------------------------

// mpv's own script, straight from the program.
function original() {
  const exe = fs.readFileSync('C:/Program Files/MPV/mpv.exe');
  const at = exe.indexOf('-- Display some stats.');
  const text = exe.subarray(at, exe.indexOf(0, at)).toString('utf8');
  if (at < 0 || !text.includes('default_stats')) throw new Error('no statistics script in mpv.exe');
  return text;
}
fs.writeFileSync(out + '/original.lua', original());

// Runs both scripts in one place on the same frozen property values, so their
// texts can be compared exactly. "case" may replace values with made-up ones.
fs.writeFileSync(out + '/compare.lua', String.raw`
local real, utils = mp, require 'mp.utils'
local frozen, fake = {}, {}

local function copy(v)
    if type(v) ~= "table" then return v end
    local t = {}
    for k, x in pairs(v) do t[k] = copy(x) end
    return t
end

local function getter(kind)
    return function (name, def)
        local made_up = fake[kind] and fake[kind][name]
        if made_up == nil and fake.any then made_up = fake.any[name] end
        if made_up == "ABSENT" then return def or (kind == "get_property_osd" and "" or nil) end
        if made_up ~= nil then return copy(made_up) end
        local key = kind .. " " .. name
        if frozen[key] == nil then
            local value = real[kind](name)
            frozen[key] = {value}
        end
        local value = frozen[key][1]
        if value == nil or (value == "" and def) then return def end
        return copy(value)
    end
end

-- without: a label whose pairs are left out, to see that the comparison notices.
local function load_script(file, options, without)
    local it = {bindings = {}, message = "", observers = {}}
    local m = setmetatable({}, {__index = real})
    for _, kind in ipairs({"get_property", "get_property_osd", "get_property_native",
                           "get_property_number", "get_property_bool"}) do
        m[kind] = getter(kind)
    end
    m.set_property, m.set_property_native, m.set_property_bool = function () end, function () end, function () end
    m.osd_message = function (text) it.message = text end
    m.add_key_binding = function (_, name, fn) it.bindings[name] = fn end
    m.add_forced_key_binding = m.add_key_binding
    m.remove_key_binding = function (name) it.bindings[name] = nil end
    m.register_event, m.unregister_event, m.unobserve_property = function () end, function () end, function () end
    m.observe_property = function (name, kind, fn)
        it.observers[name] = function ()
            fn(name, m[kind == "native" and "get_property_native" or "get_property"](name))
        end
        it.observers[name]()
    end
    m.add_periodic_timer = function ()
        local on = false
        return {is_enabled = function () return on end, kill = function () on = false end,
                stop = function () on = false end, resume = function () on = true end}
    end
    m.create_osd_overlay = function (kind)
        local overlay = real.create_osd_overlay(kind)
        return setmetatable({
            update = function ()
                if overlay.hidden then return overlay:update() end
                it.data, it.res = overlay.data, {overlay.res_x, overlay.res_y}
                return overlay:update()
            end,
            remove = function () overlay:remove() end,
        }, {__newindex = overlay})
    end
    package.loaded["mp"] = m
    package.loaded["mp.options"] = {read_options = function (o)
        for k, v in pairs(options) do o[k] = v end
    end}
    local global = mp
    mp = m
    local source = io.open(file, "rb")
    local text = source:read("*a")
    source:close()
    if without then
        local head = "local function add(group, label, value, opts)\n"
        local at = select(2, text:find(head, 1, true))
        text = text:sub(1, at) .. ("if label == %q then return false end\n"):format(without) .. text:sub(at + 1)
    end
    assert(loadstring(text, "@" .. file))()
    mp = global
    it.press = function (name) return it.bindings[name] and it.bindings[name]() end
    return it
end

local base = mp.get_opt("compare-folder")
local script = mp.get_opt("compare-script")
local PAGES = {"1", "2", "3", "4", "5", "0"}

-- The place of every text of the drawing, measured by libass itself. Only the
-- left side of its bounds is exact, so the width comes from the right-aligned text.
local function places(it)
    local ruler = real.create_osd_overlay("ass-events")
    ruler.hidden, ruler.compute_bounds = true, true
    ruler.res_x, ruler.res_y = it.res[1], it.res[2]
    local found = {}
    for event in it.data:gmatch("[^\n]+") do
        if not event:find("\\p1}", 1, true) then
            local x, y = event:match("pos%(([%d.-]+),([%d.-]+)%)")
            ruler.data = event
            local left = ruler:update()
            ruler.data = event:gsub("\\an7\\pos%([%d.-]+,", "\\an9\\pos(" .. it.res[1] .. ",", 1)
            local right = ruler:update()
            found[#found + 1] = {x = tonumber(x), y = tonumber(y), x0 = left.x0, x1 = left.x0 + it.res[1] - right.x0,
                                 text = event}
        end
    end
    ruler:remove()
    return found
end

local function pages_of(it, collect)
    local result = {}
    for _, tell in pairs(it.observers) do tell() end
    it.press("display-stats-toggle")
    for _, page in ipairs(PAGES) do
        it.press("__forced_" .. page)
        result[page] = collect(it, page)
    end
    it.press("__forced_1")
    it.press("display-stats-toggle")
    return result
end

local loaded = {}
real.register_script_message("compare", function (number, json, want_scrolling, without)
    frozen = {}
    fake = utils.parse_json(json)
    fake.any = fake.any or {}
    fake.any["term-size/h"], fake.any["term-size/w"] = 100000, 100
    fake.any["term-clip-cc"] = ""
    if not loaded.theirs then
        loaded.theirs = load_script(base .. "/original.lua", {ass_formatting = false, show_frame_info = true})
        loaded.text = load_script(script, {ass_formatting = false})
        loaded.window = load_script(script, {})
    end
    local function message(it) return it.message end
    local answer = {number = number}
    answer.theirs = pages_of(loaded.theirs, message)
    answer.text = pages_of(without and load_script(script, {ass_formatting = false}, without) or loaded.text, message)
    fake.any["term-size/h"], fake.any["term-size/w"] = nil, nil
    answer.window = not without and pages_of(loaded.window, function (it, page)
        local w, h = real.get_osd_size()
        local shown = {data = it.data, w = w, h = h, all = it.data}
        if page ~= "4" then shown.places = places(it) end
        if want_scrolling == "yes" and it.bindings["__forced_DOWN"] then
            repeat
                local before = it.data
                for _ = 1, 8 do it.press("__forced_DOWN") end
                shown.all = shown.all .. "\n" .. it.data
            until it.data == before
        end
        return shown
    end) or nil
    local file = io.open(base .. "/answer.json", "wb")
    file:write(utils.format_json(answer))
    file:close()
    real.set_property("user-data/compare", number)
end)
real.set_property("user-data/compare", "0")
`);

// The script as mpv runs it, with a count of everything it does.
for (const [name, file] of [['ours', ours], ['theirs', out + '/original.lua']]) {
  fs.mkdirSync(`${out}/live/${name}`, { recursive: true });
  fs.writeFileSync(`${out}/live/${name}/stats.lua`, String.raw`
local count = {draws = 0, work = 0, enabled = 0}
local function publish() mp.set_property_native("user-data/count", count) end
local function counted(fn)
    return function (...) count.work = count.work + 1; fn(...); publish() end
end
local create, message = mp.create_osd_overlay, mp.osd_message
mp.create_osd_overlay = function (kind)
    local overlay = create(kind)
    return setmetatable({
        update = function ()
            if not overlay.hidden then
                count.draws = count.draws + 1
                mp.set_property_native("user-data/drawing", {data = overlay.data, w = overlay.res_x, h = overlay.res_y})
            end
            return overlay:update()
        end,
        remove = function () overlay:remove() end,
    }, {__newindex = overlay})
end
mp.osd_message = function (text, time)
    if text ~= "" then count.draws = count.draws + 1 end
    message(text, time)
end
local timer, observe, unobserve = mp.add_periodic_timer, mp.observe_property, mp.unobserve_property
mp.add_periodic_timer = function (time, fn) return timer(time, counted(fn)) end
local wrapped = {}
mp.observe_property = function (name, kind, fn)
    wrapped[fn] = wrapped[fn] or counted(fn)
    observe(name, kind, wrapped[fn])
end
mp.unobserve_property = function (fn) if wrapped[fn] then unobserve(wrapped[fn]) end end
local native, broken = mp.get_property_native, false
mp.get_property_native = function (name, def)
    if broken and name == "osd-scale-by-window" then error("broken on purpose") end
    return native(name, def)
end
mp.register_script_message("break", function (how) broken = how == "yes" end)
publish()
dofile(${JSON.stringify(file)})
`);
}

// --- Comparing values --------------------------------------------------------

// Words and numbers of a text. The same value may be written a little
// differently; everything allowed to differ stands here.
function values(text) {
  return text
    .replace(/\\\\\.\\/g, '')                                      // \\.\DISPLAY1
    .replace(/\(hint: [^)]*\)/g, '')
    .replace(/(\d),(?=\d{3}(?!\d))/g, '$1')                        // 52,756
    .replace(/(fps|Hz) \(specified\)/g, '').replace(/\(estimated\)/g, 'measured')
    .replace(/\bInterlaced\b/g, 'interlaced').replace(/\bMuted\b/g, 'muted')
    .replace(/\beof\b/g, 'end of file').replace(/Unavailable\./g, 'unavailable')
    .replace(/ sec\)/g, ' s)').replace(/\bFresh\b/g, 'New frame').replace(/\] in /g, '] ')
    .split(/[\s()\[\],;➜]+|(?<=\d)%|:(?=\s|$)|(?<=\s|\d)\/(?=\s)|(?<=\d)x(?=\s|\)|$)/)
    .filter(word => word && !/^[-/:x"]+$/.test(word));
}

// The original's text without its labels (bold, ending in a colon).
const theirValues = text => values(text
  .replace(/\x1b\[1m([^\x1b]*)\x1b\[0m/g, (_, bold) => /^\s*\d+%$/.test(bold) || /^Total$/.test(bold) ? bold : ' ')
  .replace(/\x1b\[\d+m/g, ' ').replace(/\b[xywh]: /g, ' ')
  .replace(/\(last\/average\/peak μs\)/, ''));
const plain = text => text.replace(/\x1b\[\d+m/g, ' ');
const terminalValues = text => values(plain(text));

const events = data => data.split('\n').filter(e => !e.includes('\\p1}'))
  .map(e => e.replace(/^\{[^}]*\}/, '').replace(/\\\{/g, '{').replace(/\u2060/g, ''));

function missing(theirs, mine, asSet) {
  const have = new Map();
  for (const word of mine) have.set(word, (have.get(word) || 0) + 1);
  return theirs.filter(word => {
    const n = have.get(word) || 0;
    if (!asSet) have.set(word, n - 1);
    return n < 1;
  });
}

let valueCount = 0;
function compare(title, answer, { names = [], scrolled = false } = {}) {
  for (const page of Object.keys(answer.theirs)) {
    // Page 4 differs on purpose in one line of layout only: script subjects are its titles.
    const theirs = theirValues(answer.theirs[page]);
    valueCount += theirs.length;
    let lost = missing(theirs, terminalValues(answer.text[page]));
    check(!lost.length, `${title}, page ${page}: lost in the text: ${lost.slice(0, 12).join(' | ')}`);
    const shown = answer.window[page];
    const isScroll = '2450'.includes(page);
    if (isScroll && !scrolled) continue;
    // Long names are shortened on page 1; checked by themselves.
    let expected = theirs;
    if (page === '1') for (const name of names) expected = missing(expected, values(name));
    const texts = events(shown.all), joined = texts.join('');
    // Very long words go on in the next line.
    lost = missing(expected, values(texts.join(' ')), isScroll).filter(word => !(word.length > 20 && joined.includes(word)));
    check(!lost.length, `${title}, page ${page}: lost in the window: ${lost.slice(0, 12).join(' | ')}`);
  }
}

// The box as drawn: first line of the drawing, "{...\pos(x,y)...}path".
function boxOf(data) {
  const [, x, y, drawing] = /^\{(?:\\rDefault)?\\an7\\pos\(([\d.]+),([\d.]+)\)[^}]*\}(.*)/.exec(data).map((v, i) => i === 3 ? v : +v);
  const numbers = drawing.match(/-?[\d.]+/g).map(Number);
  return { x0: x, y0: y, x1: x + Math.max(...numbers.filter((_, i) => i % 2 === 0)),
    y1: y + Math.max(...numbers.filter((_, i) => i % 2)) };
}

function checkPlaces(title, answer) {
  for (const [page, shown] of Object.entries(answer.window)) {
    const { w, h } = shown, b = boxOf(shown.data), where = `${title}, ${w}x${h}, page ${page}`;
    check(b.x0 >= 0 && b.y0 >= 0 && b.x1 <= w && b.y1 <= h,
      `${where}: outside the window: ${JSON.stringify(b)}`);
    if (w >= 1280) check(b.x1 - b.x0 <= w * 2 / 3 + 1, `${where}: wider than two thirds`);
    const rows = {};
    for (const p of shown.places || []) {
      const height = +/\\fs([\d.]+)/.exec(p.text)[1];
      check(p.x0 >= b.x0 && p.x1 <= b.x1 && p.y >= b.y0 && p.y + height <= b.y1, `${where}: outside the box: ${p.text}`);
      (rows[p.y] = rows[p.y] || []).push(p);
    }
    for (const row of Object.values(rows)) {
      row.sort((a, c) => a.x - c.x);
      for (let i = 1; i < row.length; i++) {
        check(row[i].x0 >= row[i - 1].x1 - 1, `${where}: overlap: ${row[i - 1].text} / ${row[i].text}`);
      }
    }
  }
}

// --- Made-up values: every case the clips cannot give -------------------------

const primaries = { 'prim-red-x': .708, 'prim-red-y': .292, 'prim-green-x': .17, 'prim-green-y': .797,
  'prim-blue-x': .131, 'prim-blue-y': .046, 'prim-white-x': .3127, 'prim-white-y': .329 };
const everyLight = { 'min-luma': .005, 'max-luma': 1000, 'max-cll': 987, 'max-fall': 401.5,
  'scene-max-r': 611.2, 'scene-max-g': 522.3, 'scene-max-b': 433.4, 'scene-avg': 87.6,
  'max-pq-y': .7518, 'avg-pq-y': .2467 };
const crop = (x, y, w, h) => ({ 'crop-x': x, 'crop-y': y, 'crop-w': w, 'crop-h': h });
const colors = { colorlevels: 'limited', 'chroma-location': 'topleft', colormatrix: 'dolbyvision',
  primaries: 'bt.2020', gamma: 'pq' };
const everything = {
  any: {
    'media-title': 'A made-up title', editions: 3, 'current-edition': 1, 'edition-list/1/title': 'Long edition',
    'edition-list/count': '3', chapter: 4, 'chapter-list/4/title': 'The station', 'chapter-list/count': '17',
    'display-sync-active': true, 'video-speed-correction': '+0.0123%', 'audio-speed-correction': '-0.0456%',
    'mistimed-frame-count': '31', 'vo-delayed-frame-count': '32', 'vsync-ratio': '2.417', 'vsync-jitter': '0.0131',
    'decoder-frame-drop-count': '33', 'frame-drop-count': '34', 'deinterlace-active': true, deinterlace: 'auto',
    'display-fps': '143.981', 'estimated-display-fps': '143.972', avsync: '-0.035', fullscreen: false,
    'current-window-scale': 1.37, 'container-fps': '59.940', 'estimated-vf-fps': '58.713',
    'hwdec-current': 'd3d11va', 'video-bitrate': '14.410 Mbps', 'audio-bitrate': '1384 kbps',
    'estimated-frame-number': '52756', 'estimated-frame-count': '155244',
    'ao-volume': '64.000000', 'ao-mute': true, 'audio-delay': .25, 'audio-device': 'Speakers {x} \\ (made up)',
    'demuxer-via-network': true, 'demuxer-cache-duration': 62.34,
    'current-ao': 'wasapi',
  },
  get_property_native: {
    'demuxer-cache-state': { 'fw-bytes': 155713537, 'total-bytes': 199713537, 'raw-input-rate': 2234567,
      'reader-pts': 71.5, 'cache-end': 133.9, 'debug-seeking': 93.2, 'file-cache-bytes': 1234567890,
      'debug-low-level-seeks': 6, 'debug-byte-level-seeks': 7, 'bof-cached': true, 'eof-cached': false,
      'seekable-ranges': [{ start: 11, end: 58 }, { start: 71, end: 133 }] },
    'vo-passes': { fresh: [{ desc: 'upload', last: 1234567, avg: 2345678, peak: 3456789, count: 0, samples: [] },
      { desc: 'scale (made up)', last: 4567890, avg: 5678901, peak: 6789012, count: 0, samples: [] }],
      redraw: [{ desc: 'osd', last: 91234, avg: 92345, peak: 93456, count: 0, samples: [] }] },
    'video-params': { w: 3840, h: 2160, sar: 1.7778, 'sar-name': '16:9', pixelformat: 'p010',
      ...crop(0, 276, 3840, 1608), ...colors },
    'video-out-params': { w: 3840, h: 2160, dw: 3842, dh: 1610, aspect: 2.388, 'aspect-name': '2.39:1',
      pixelformat: 'd3d11', 'hw-pixelformat': 'p012', ...crop(2, 278, 3836, 1606), ...colors, ...primaries, ...everyLight },
    'video-target-params': { w: 2561, h: 1441, sar: 1.7773, 'sar-name': '16:9', pixelformat: 'rgb10_a2',
      ...colors, colormatrix: 'rgb', ...primaries, ...everyLight, 'min-luma': 1e-7 },
    'video-frame-info': { 'picture-type': 'B', interlaced: true, 'gop-timecode': '01:02:03:04' },
    'current-tracks/video': { id: 1, type: 'video', image: false, codec: 'hevc', decoder: 'libmadeup',
      'codec-desc': 'HEVC (High Efficiency Video Coding)', 'codec-profile': 'Main 10' },
    'current-tracks/audio': { id: 1, type: 'audio', codec: 'dts', decoder: 'dca',
      'codec-desc': 'DCA (DTS Coherent Acoustics)', 'codec-profile': 'DTS-HD MA' },
    'audio-params': { 'channel-count': 6, 'hr-channels': '5.1', samplerate: 48000, format: 's32p' },
    'audio-out-params': { 'channel-count': 2, 'hr-channels': 'stereo', samplerate: 44100, format: 'float' },
    vf: [{ name: 'format', enabled: true, params: { fmt: 'yuv420p10', primaries: 'bt.2020' } },
      { name: 'crop', enabled: false, label: 'edges', params: { w: '1900', h: '1000' } },
      { name: 'lavfi', enabled: true, label: 'long',
        params: { graph: 'scale=w=1280:h=720:flags=lanczos,unsharp=5:5:1.0,eq=contrast=1.1:brightness=0.02,' +
          'hqdn3d=4:3:6:4.5,curves=preset=lighter,vignette=PI/5,noise=alls=7:allf=t,setsar=1' } }],
    af: [{ name: 'acompressor', enabled: true, params: { ratio: '4', threshold: '-21dB' } }],
    'display-tags': ['Artist', 'Album_Artist', 'Comment', 'Title'],
    'perf-info': [{ name: 'made up/one', value: 1234, text: '1.234 ms' }, { name: 'two', value: 77 }],
    'track-list': [
      { id: 1, 'src-id': 11, 'program-id': 12, 'ff-index': 13, type: 'video', selected: true, image: false,
        title: 'Main film', default: true, forced: true, codec: 'hevc', decoder: 'libmadeup',
        'codec-desc': 'HEVC (High Efficiency Video Coding)', 'codec-profile': 'Main 10', lang: 'jpn',
        'demux-w': 3840, 'demux-h': 2160, 'demux-crop-x': 3, 'demux-crop-y': 277, 'demux-crop-w': 3835,
        'demux-crop-h': 1607, 'demux-fps': 59.94, 'format-name': 'yuv420p10', 'demux-rotation': 90,
        'demux-par': 40 / 33, 'demux-bitrate': 5123456, 'hls-bitrate': 6123456,
        'dolby-vision-profile': 5, 'dolby-vision-level': 6 },
      { id: 2, 'src-id': 21, type: 'audio', selected: true, 'external-filename': 'C:/made up/sound (2).mka',
        external: true, original: true, codec: 'dts', decoder: 'dca', 'codec-desc': 'DCA (DTS Coherent Acoustics)',
        'codec-profile': 'DTS-HD MA', lang: 'eng', 'demux-channel-count': 6, 'demux-channels': '5.1(side)',
        'demux-samplerate': 48000, 'format-name': 's32p', 'replaygain-track-gain': -6.5, 'replaygain-track-peak': .97,
        'replaygain-album-gain': -7.25, 'replaygain-album-peak': .98 },
      { id: 3, type: 'sub', selected: true, codec: 'ass', decoder: 'ass', 'codec-desc': 'ASS subtitle',
        'visual-impaired': true, 'hearing-impaired': true, commentary: true, dependent: true },
      { id: 4, type: 'video', image: true, albumart: true, selected: true, codec: 'png', decoder: 'png',
        'codec-desc': 'PNG image', 'demux-w': 600, 'demux-h': 601 }],
  },
  get_property: {
    'metadata/by-key/Artist': 'Someone', 'metadata/by-key/Album_Artist': 'Someone else',
    'metadata/by-key/Comment': 'two\nlines', 'hwdec-current': 'd3d11va', 'display-names': '\\\\.\\DISPLAY1,\\\\.\\DISPLAY2',
  },
  get_property_osd: { 'track-list/0/demux-fps': '59.940', 'audio-delay': '250 ms', 'ao-volume': '64' },
};
// lavfi-complex: output without input or tracks; only measured rates; nothing cached.
const outputOnly = {
  any: { 'container-fps': 'ABSENT', 'estimated-vf-fps': '25.017', 'display-fps': 'ABSENT', 'estimated-display-fps': '59.913',
    'current-tracks/video/image': false, 'video-target-params': 'ABSENT', 'video-params': 'ABSENT',
    'audio-params': 'ABSENT', 'current-tracks/audio': 'ABSENT', 'demuxer-cache-state': 'ABSENT', 'demuxer-cache-duration': 0,
    chapter: 0, 'chapter-list/0/title': 'ABSENT', 'chapter-list/count': '3', 'file-size': 'ABSENT', 'ao-volume': 'ABSENT',
    'estimated-frame-number': 'ABSENT', 'estimated-frame-count': 'ABSENT' },
  get_property_native: {
    'video-frame-info': { interlaced: true, 'estimated-smpte-timecode': '00:00:07;13' },
    'video-out-params': { w: 640, h: 360, dw: 640, dh: 360, sar: 1.7778, pixelformat: 'yuv420p', ...colors, 'max-cll': 700 },
    'audio-out-params': { 'channel-count': 1, 'hr-channels': 'mono', samplerate: 22050, format: 'float' } },
};
const hostile = '{\\b1}\\N\\p1 "quotes" ' + 'رحلة الصحراء الطويلة '.repeat(4) + '😀 ' + 'very_long_name_'.repeat(9) + 'S01E03.mkv';
const longNames = { any: { filename: hostile, 'media-title': 'T' + hostile.repeat(2) + 'the end' } };

// --- The tests ---------------------------------------------------------------

async function compared(m, fake, scrolled, ...without) {
  const number = String(++compared.count);
  await m.ask('script-message', 'compare', number, JSON.stringify(fake), scrolled ? 'yes' : 'no', ...without);
  await m.until('user-data/compare', v => v === number, 'the comparison');
  return JSON.parse(fs.readFileSync(out + '/answer.json', 'utf8'));
}
compared.count = 0;

// The plain text as {group: {label: value}}.
function read(text) {
  const groups = {};
  let group = {};
  for (const line of text.split('\n')) {
    const name = /^\x1b\[1m([^\x1b]*[^:])\x1b\[0m$/.exec(line);
    if (name) group = groups[name[1]] = {};
    for (const m of line.matchAll(/\x1b\[1m([^\x1b]*):\x1b\[0m (.*?)(?=   \x1b|$)/g)) group[m[1]] = m[2];
  }
  return groups;
}

// Every value beside its own label, in the text and in the window.
const beside = {
  1: { File: { Edition: '2 of 3, Long edition', Chapter: '5 of 17, The station' },
    Display: { Mistimed: '31', Delayed: '32', 'VSync ratio': '2.417', Jitter: '0.0131', 'A-V': '-0.035',
      Dropped: '33 decoder, 34 output', 'Speed correction': '+0.0123% video, -0.0456% audio',
      'New frame time': '5802 last, 8024 average, 10245 peak μs', 'Redraw time': '91 last, 92 average, 93 peak μs',
      Colours: 'rgb', Brightness: '0 to 1000 cd/m², MaxCLL 987 cd/m², MaxFALL 401.5 cd/m²' },
    Video: { Size: '3840 x 2160, 1.78:1 (16:9)', Crop: '3840 x 1608 at 0, 276', 'Shown size': '3842 x 1610, 2.39:1 (2.39:1)',
      'Shown crop': '3836 x 1606 at 2, 278', 'Frame rate': '59.940 fps (58.713 measured)', Bitrate: '14.410 Mbps',
      Colours: 'dolbyvision', HDR10: 'mastered for 0.005 to 1000 cd/m², MaxCLL 987 cd/m², MaxFALL 401.5 cd/m²' },
    Audio: { Bitrate: '1384 kbps', 'Audio delay': '250 ms', Channels: '5.1 to stereo (6 to 2)',
      Samples: '48000 to 44100 Hz, s32p to float' } },
  3: { Cache: { Buffered: '00:01:11 - 00:02:13', Memory: '190.46 MiB', 'Memory ahead': '148.50 MiB', 'Media seeks': '6',
    'Stream seeks': '7' } },
};

function checkBeside(answer) {
  for (const [page, groups] of Object.entries(beside)) {
    const text = read(answer.text[page]);
    const drawn = events(answer.window[page].data);
    for (const [group, pairs] of Object.entries(groups)) {
      for (const [label, value] of Object.entries(pairs)) {
        check(text[group] && text[group][label] === value,
          `${group}, ${label}: ${text[group] && text[group][label]}, not ${value}`);
        check(drawn.some((t, i) => t === label && drawn[i + 1] === value), `${label} without ${value} beside it in the window`);
      }
    }
  }
}

async function sweep(m) {
  const cases = [everything, outputOnly, {}], found = new Map();
  for (const fake of cases) {
    const whole = await compared(m, fake, false);
    const labels = new Set(Object.values(whole.text).flatMap(t => Object.values(read(t)).flatMap(g => Object.keys(g))));
    for (const label of labels) {
      if (found.get(label)) continue;
      const answer = await compared(m, fake, false, label);
      found.set(label, Object.keys(answer.theirs).some(page =>
        missing(theirValues(answer.theirs[page]), terminalValues(answer.text[page])).length > 0));
    }
  }
  const unnoticed = [...found].filter(([, noticed]) => !noticed).map(([label]) => label);
  check(found.size > 60 && !unnoticed.length, `of ${found.size} labels taken out, not noticed: ${unnoticed.join(', ')}`);
  console.log(`sweep: ${found.size} labels taken out one by one, ${found.size - unnoticed.length} noticed`);
}

const quiet = ['--no-config', '--load-scripts=no', '--load-stats-overlay=no', '--osc=no', '--pause'];
const compareArgs = [...quiet, `--script=${out}/compare.lua`,
  `--script-opts=compare-folder=${out},compare-script=${ours}`];

async function testClip(title, file, args, extra) {
  const m = await player([...compareArgs, '--force-window=yes', ...args, file]);
  await m.until('user-data/compare', v => v === '0', 'the start');
  await m.until('time-pos', v => v !== undefined, 'the file');
  await wait(250);
  const answer = await compared(m, {}, true);
  compare(title, answer, { scrolled: true });
  checkPlaces(title, answer);
  if (extra) await extra(m, answer);
  await m.quit();
  check(!/stats|compare|Lua error/i.test(m.process.text), `${title}: messages: ${m.process.text.slice(0, 600)}`);
  return answer;
}

const labelPlaces = shown => shown.places.filter(p => p.text.includes('ABA4A3')).map(p => `${p.x},${p.y}`).join(' ');

async function testValues() {
  const lavfi = 'av://lavfi:';
  const chapters = out + '/chapters.txt';
  fs.writeFileSync(chapters, ';FFMETADATA1\n' + ['Start', 'The station', 'The end'].map((t, i) =>
    `[CHAPTER]\nTIMEBASE=1/1\nSTART=${i * 3}\nEND=${i * 3 + 3}\ntitle=${t}\n`).join(''));
  const sound = 'sine=440:r=48000:d=9,aformat=channel_layouts=stereo';
  const [h264, hevc, audio, image, silent] = await Promise.all([
    encode('h264.mkv', [`${lavfi}testsrc2=s=1280x720:r=24:d=9[out0];${sound}[out1]`,
      '--ovc=libx264', '--ovcopts=preset=veryfast', '--oac=aac', '--oset-metadata=title=The bridge,artist=Someone']),
    encode('hevc.mkv', [`${lavfi}testsrc2=s=1920x1080:r=24:d=3[out0];sine=440:r=48000:d=3,aformat=channel_layouts=5.1[out1]`,
      '--ovc=libx265', '--oac=ac3', '--vf=format=fmt=yuv420p10:colormatrix=bt.2020-ncl:primaries=bt.2020:gamma=pq',
      '--ovcopts=preset=ultrafast,x265-params=[hdr10=1:repeat-headers=1:max-cll=987,401:' +
      'master-display=G(8500,39850)B(6550,2300)R(35400,14600)WP(15635,16450)L(10000000,50)]']),
    encode('sound.m4a', [lavfi + sound, '--oac=aac', '--oset-metadata=artist=Someone']),
    encode('image.png', [lavfi + 'testsrc2=s=800x600:d=1', '--frames=1', '--ovc=png', '--of=image2']),
    encode('silent.mp4', [lavfi + 'testsrc2=s=640x480:r=30:d=5', '--ovc=libx264', '--ovcopts=preset=veryfast']),
  ]);
  const upright = await encode('upright.mp4', [lavfi + 'testsrc2=s=360x640:r=30:d=5', '--ovc=libx264', '--ovcopts=preset=veryfast']);
  console.log('clips ready');

  await testClip('H.264 with stereo', h264, ['--start=4', '--ao=wasapi', '--chapters-file=' + chapters], async (m, answer) => {
    check(answer.text['1'].includes('2 of 3, The station'), 'chapter as drawn');

    let made = await compared(m, everything, true);
    compare('everything', made, { scrolled: true });
    checkPlaces('everything', made);
    checkBeside(made);
    check(/graphics card, d3d11va, libmadeup/.test(made.text['1']), 'decoder in plain words');
    check(/2\.13\d? MiB\/s/.test(made.text['1']), 'cache speed of a stream: ' + /Cache.*/.exec(made.text['1']));
    check(/52,756 of 155,244, type B, interlaced/.test(made.text['1']), 'frame as drawn');

    made = await compared(m, outputOnly, true);
    compare('output only', made, { scrolled: true });
    checkPlaces('output only', made);

    made = await compared(m, longNames, true);
    compare('long names', made, { names: [longNames.any.filename, longNames.any['media-title']], scrolled: true });
    checkPlaces('long names', made);
    const names = events(made.window['1'].data).filter(t => t.includes('…'));
    check(names.length === 2 && names[0].startsWith('{\\b1}\\N\\p1 "quotes"') && names[0].endsWith('S01E03.mkv') &&
      names[1].startsWith('T{\\b1}') && names[1].endsWith('the end'), 'long names shortened in the middle: ' + names);

    if (process.argv.includes('--sweep')) await sweep(m);

    // Other numbers, same places.
    const numbers = (frame, sync, bitrate, last) => ({ any: { 'estimated-frame-number': frame, 'estimated-frame-count': '155244',
      avsync: sync, 'video-bitrate': bitrate }, get_property_native: { 'vo-passes': { fresh: [
      { desc: 'x', last, avg: last, peak: last, count: 0, samples: [] }] } } });
    const one = await compared(m, numbers('7', '0.000', '873 kbps', 12000));
    const two = await compared(m, numbers('52756', '-0.012', '14.410 Mbps', 1234000));
    check(labelPlaces(one.window['1']) === labelPlaces(two.window['1']), 'numbers moved the layout');
  });
  const hdr = await testClip('HEVC 10 bit HDR', hevc, ['--ao=null']);
  check(/HDR10:\S* mastered for 0\.005 to 1000 cd\/m², MaxCLL 987 cd\/m², MaxFALL 401 cd\/m²/.test(hdr.text['1']),
    'HDR10 values of the clip: ' + /HDR10.*/.exec(hdr.text['1']));
  await testClip('audio only', audio, ['--ao=null']);
  const still = await testClip('still image', image, ['--image-display-duration=inf']);
  check(/\bImage\b/.test(plain(still.text['1'])) && !/Frame rate/.test(plain(still.text['1'])), 'an image is called an image');
  const none = await testClip('no audio', silent, []);
  check(!/Audio/.test(none.text['1']), 'no empty audio group');
  await testClip('with filters', silent, ['--vf=@edges:lavfi=[crop=600:400],hflip,format=yuv420p', '--deinterlace=yes']);
  return { h264, hevc, upright };
}

async function testSizes({ h264 }) {
  for (const size of ['960x540', '2560x1440']) {
    const m = await player([...compareArgs, '--no-border', '--ao=null', h264], size);
    await m.until('user-data/compare', v => v === '0', 'the start');
    await m.until('osd-width', v => v > 0, 'the window');
    await wait(300);
    const got = `${await m.get('osd-width')}x${await m.get('osd-height')}`;
    check(got === size, `window is ${got}, not ${size}`);
    for (const [title, fake] of [['clip', {}], ['everything', everything], ['long names', longNames]]) {
      const answer = await compared(m, fake);
      compare(title + ' ' + size, answer, { names: [answer.text && hostile, longNames.any['media-title']] });
      checkPlaces(title, answer);
      if (title !== 'everything') continue;
      // For looking at: the made-up values as they stand in the window.
      await m.ask('osd-overlay', 1, 'ass-events', answer.window['1'].data, answer.window['1'].w, answer.window['1'].h);
      await wait(300);
      await m.ask('screenshot-to-file', `${out}/everything-${size}.png`, 'window');
      await m.ask('osd-overlay', 1, 'none', '');
    }
    await m.quit();
  }
}

const ourKeys = bindings => bindings.filter(b => b.cmd.includes('stats/__forced_')).map(b => b.key).sort().join(' ');

const startLive = (name, file, size, ...args) => player(['--no-config', '--load-scripts=no', '--load-stats-overlay=no',
  '--osc=no', '--ao=null', '--loop-file=inf', '--osd-level=0', `--script=${out}/live/${name}/stats.lua`, ...args, file], size);

// Where mpv's own messages go while the info is open, and that they come back.
async function testMessages({ h264, upright }) {
  const m = await startLive('ours', h264, '1280x720', '--osd-level=1');
  await m.until('time-pos', v => v > 0.2, 'playback');
  const place = async () => `${await m.get('osd-align-x')} ${await m.get('osd-align-y')}`;
  const is = async (wanted, what) => { const p = await place(); check(p === wanted, `${what}: messages at ${p}, not ${wanted}`); };
  const act = async (time, ...command) => { await m.ask(...command); await wait(time); };
  const toggle = () => act(200, 'script-binding', 'stats/display-stats');
  const open = async () => ourKeys(await m.get('input-bindings')) !== '';

  await is('left top', 'before');
  await toggle();
  await is('right top', 'open');
  await act(0, 'set_property', 'osd-align-x', 'center');
  await toggle();
  await is('center top', 'changed by someone else');
  await act(0, 'set_property', 'osd-align-x', 'left');
  await act(200, 'script-binding', 'stats/display-page-3');
  await is('right top', 'shown for a while');
  await m.until('osd-align-x', v => v === 'left', 'the end of the popup');
  for (let i = 0; i < 5; i++) await toggle();
  await is('right top', 'after five times i');
  await toggle();
  await is('left top', 'after six times i');

  // A fault while drawing: everything back, said once, and i works again.
  await toggle();
  await act(1500, 'script-message', 'break', 'yes');
  check(!await open(), 'still open after a fault');
  await is('left top', 'after a fault');
  await toggle();
  check(!await open(), 'open although the first drawing failed');
  await is('left top', 'after a fault at the start');
  const faults = (m.process.text.match(/closed after a fault/g) || []).length;
  check(faults === 2, `2 faults, said ${faults} times`);
  await act(100, 'script-message', 'break', 'no');
  await toggle();
  check(await open(), 'i does not work after a fault');

  // The list of keys does not change: worked out again, drawn once; and drawn anew when reopened.
  await act(300, 'keypress', '4');
  const once = await m.get('user-data/count');
  await wait(2300);
  const twice = await m.get('user-data/count');
  check(twice.draws === once.draws && twice.work > once.work,
    `the same drawing sent again: ${JSON.stringify(once)} then ${JSON.stringify(twice)}`);
  await toggle();
  await toggle();
  check((await m.get('user-data/count')).draws === once.draws + 1, 'not drawn anew after closing');
  await act(200, 'keypress', '1');

  // Another size of the text and of the window while open.
  const first = await m.get('user-data/drawing');
  const step = d => { const e = d.data.split('\n').filter(l => l.includes('ABA4A3') || l.includes('Semibold'))
    .slice(0, 2).map(l => +/pos\(([\d.]+)/.exec(l)[1]); return e[1] - e[0]; };
  await act(300, 'change-list', 'script-opts', 'append', 'stats-font_size=26');
  const large = await m.get('user-data/drawing');
  const grown = (step(large) - 6) / (step(first) - 6);
  check(Math.abs(grown - 26 / 17.3) < 0.03, `after another text size the label takes ${grown.toFixed(2)} times the room, not 1.50`);
  await act(300, 'change-list', 'script-opts', 'append', 'stats-font_size=17.3');
  await act(700, 'set_property', 'window-scale', 0.75);
  const small = await m.get('user-data/drawing');
  check(small.w === 960 && small.h === 540, `drawn for ${small.w}x${small.h} after the window became 960x540`);
  const box = boxOf(small.data);
  check(box.x1 <= 960 && box.y1 <= 540, 'outside the smaller window');
  await is('right bottom', 'full width');
  await act(700, 'set_property', 'window-scale', 1);
  await is('right top', 'large again');

  // The window goes away.
  await act(1500, 'set_property', 'vid', 'no');
  await is('left top', 'without a window');
  await m.quit();

  // Beside a box of full width the message must be free of it, on the highest page too.
  for (const [name, file, size] of [['960x540', h264, '960x540'], ['upright', upright, '504x896']]) {
    const n = await startLive('ours', file, size, '--osd-level=1');
    await n.until('time-pos', v => v > 0.2, 'playback');
    await n.ask('script-binding', 'stats/display-stats');
    await wait(300);
    for (const page of ['1', '4']) {
      await n.ask('keypress', page);
      await wait(200);
      const drawing = await n.get('user-data/drawing'), b = boxOf(drawing.data);
      check(`${drawing.w}x${drawing.h}` === size, `${name}: window is ${drawing.w}x${drawing.h}`);
      check(await n.get('osd-align-y') === 'bottom', `${name}, page ${page}: message not at the bottom`);
      const scale = drawing.h / 720;
      const message = drawing.h - (await n.get('osd-margin-y') + await n.get('osd-font-size')) * scale;
      check(b.y1 <= message, `${name}, page ${page}: box down to ${b.y1}, message from ${message.toFixed(0)}`);
      await n.ask('show-text', 'Volume: 64%', 3000);
      await wait(150);
      await n.ask('screenshot-to-file', `${out}/message-${name}-${page}.png`, 'window');
    }
    await n.quit();
  }
}

async function testLive({ h264, hevc }) {
  const start = name => startLive(name, h264);

  // The same seconds of playback with both: as many redraws, and none when closed.
  const redraws = {};
  await Promise.all(['ours', 'theirs'].map(async name => {
    const m = await start(name);
    await m.until('time-pos', v => v > 0.3, 'playback');
    await m.ask('script-binding', 'stats/display-stats-toggle');
    const before = await m.until('user-data/count', v => v.draws > 0, 'the first drawing');
    await wait(4000);
    redraws[name] = (await m.get('user-data/count')).draws - before.draws;
    if (name === 'ours') {
      await m.ask('keypress', 'i');
      await wait(200);
      const closed = await m.get('user-data/count');
      await wait(2500);
      const later = await m.get('user-data/count');
      check(closed.draws === later.draws && closed.work === later.work,
        `runs while closed: ${JSON.stringify(closed)} then ${JSON.stringify(later)}`);
      check(ourKeys(await m.get('input-bindings')) === '', 'keys not given back');
    }
    await m.quit();
  }));
  check(redraws.ours <= redraws.theirs + 1 && redraws.ours >= 3, `redraws in 4 s: ${JSON.stringify(redraws)}`);
  console.log(`redraws in 4 s: ours ${redraws.ours}, mpv's own ${redraws.theirs}`);

  // The owner's whole settings folder: keys, pages, pictures.
  const dir = config('info-config');
  bar_places(dir);
  const m = await player(['--config-dir=' + dir, '--ao=null', '--loop-file=inf',
    '--script-opts=modernz-cache_info=yes', hevc]);
  await m.until('time-pos', v => v > 0.5, 'playback');
  const bindings = await m.get('input-bindings');
  check(new Set(bindings.filter(b => /script-binding stats\d*\//.test(b.cmd)).map(b => b.cmd.split('/')[0])).size === 1,
    'two statistics scripts');
  const free = bindings.find(b => b.key === '1' && b.priority >= 0).cmd;
  const keys = async () => ourKeys(await m.get('input-bindings'));
  const press = async key => { await m.ask('keypress', key); await wait(150); };

  for (const key of ['i', 'I']) {
    await press(key);
    check(await keys() === '0 1 2 3 4 5 ESC', `${key} opens: ${await keys()}`);
    await press(key);
    check(await keys() === '', `${key} closes`);
  }
  const align = await m.get('osd-align-x');
  await press('i');
  await wait(1500);
  for (const page of ['1', '2', '3', '4', '5', '0']) {
    await press(page);
    if (page === '3') await wait(2500);
    const expected = { 1: '', 2: ' DOWN UP', 3: '', 4: ' DOWN UP', 5: ' DOWN UP', 0: ' DOWN UP' }[page];
    check(await keys() === (page === '4' ? '/ ' : '') + '0 1 2 3 4 5' + (expected ? ' DOWN ESC UP' : ' ESC'),
      `keys on page ${page}: ${await keys()}`);
    await m.ask('screenshot-to-file', `${out}/page-${page}.png`, 'window');
  }
  await press('1');
  await m.ask('keypress', 'ESC');
  await wait(150);
  check(await keys() === '', 'Escape closes');
  check(await m.get('osd-align-x') === align, 'place of messages not restored');
  check((await m.get('input-bindings')).find(b => b.key === '1' && b.priority >= 0).cmd === free, 'key 1 is itself again');

  // The playlist takes the place of the info.
  await press('i');
  await m.ask('script-binding', 'playlistmanager/showplaylist');
  await wait(400);
  check(await keys() === '', 'the info stays beside the playlist');
  await m.ask('screenshot-to-file', out + '/playlist.png', 'window');
  await m.ask('script-message', 'playlistmanager', 'close', 'playlist');

  await m.ask('script-binding', 'stats/display-page-5');
  await wait(300);
  check(await keys() === '0 1 2 3 4 5 DOWN UP', `for a while: ${await keys()}`);
  await wait(4000);
  check(await keys() === '', 'goes away by itself');

  // ModernZ's own places to click: the title, the info button and the cache.
  const places = async () => { await m.ask('script-message-to', 'modernz', 'bar-places'); await wait(50); return await m.get('user-data/places') || {}; };
  const click = async name => {
    const size = await m.get('osd-dimensions');
    let at;
    for (let i = 0; i < 40 && !at; i++) {
      await m.ask('mouse', Math.round(size.w / 2) + i % 2, size.h - 100);
      await wait(50);
      at = (await places())[name];
    }
    if (!at) return check(false, 'the bar has no ' + name);
    const x = Math.round(at.x + at.w / 2), y = Math.round(at.y + at.h / 2);
    await m.ask('mouse', x, y - 6);
    await wait(100);
    await m.ask('mouse', x, y);
    await wait(300);
    await m.ask('keydown', 'MBTN_LEFT');
    await wait(60);
    await m.ask('keyup', 'MBTN_LEFT');
    await wait(400);
  };
  await m.ask('set_property', 'pause', true);
  await click('tog_info');
  check(await keys() === '0 1 2 3 4 5 ESC', `info button opens: ${await keys()}`);
  await click('tog_info');
  check(await keys() === '', `info button closes: ${await keys()}`);
  await click('title');
  check(await keys() === '0 1 2 3 4 5 DOWN UP', `title shows the tracks: ${await keys()}`);
  await m.until('input-bindings', b => ourKeys(b) === '', 'the end of the tracks');
  await click('cache_info');
  check(await keys() === '0 1 2 3 4 5', `cache shows page 3: ${await keys()}`);
  await m.ask('screenshot-to-file', out + '/click-cache.png', 'window');
  await m.until('input-bindings', b => ourKeys(b) === '', 'the end of the cache');
  await m.quit();

  // A small window: the info is wide, the bar shows, and mpv says something at the bottom right.
  const s = await player(['--config-dir=' + dir, '--ao=null', '--loop-file=inf', '--no-border', '--pause', hevc], '960x540');
  await s.until('time-pos', v => v !== undefined, 'the file');
  await wait(500);
  const margin = await s.get('osd-margin-y');
  await s.ask('script-binding', 'stats/display-stats');
  await wait(300);
  await s.ask('mouse', 480, 440);
  await wait(50);
  await s.ask('mouse', 484, 440);
  await s.ask('show-text', 'Volume: 64%', 4000);
  await wait(500);
  await s.ask('script-message-to', 'modernz', 'bar-places');
  await wait(100);
  const buttons = Object.entries(await s.get('user-data/places') || {}).filter(([, p]) => p.h < 100 && p.w < 200);
  check(buttons.length > 5, 'the bar does not show: ' + buttons.length);
  await s.ask('screenshot-to-file', `${out}/small-bar-message.png`, 'window');
  const scale = 540 / 720, size = await s.get('osd-font-size'), up = await s.get('osd-margin-y');
  const message = { x: 960 - (await s.get('osd-margin-x') + 6.5 * size) * scale, y0: 540 - (up + size * 1.3) * scale, y1: 540 - up * scale };
  const hit = buttons.filter(([, p]) => p.x + p.w > message.x && p.y < message.y1 && p.y + p.h > message.y0).map(([n]) => n);
  check(!hit.length, `the message lies on ${hit.join(', ')}`);
  // The bar's shade lies over mpv's messages: down there they are hardly to be read.
  check(up >= 140, `the message is in the dark of the bar: ${up}`);
  await s.ask('script-binding', 'stats/display-stats');
  await wait(200);
  check(await s.get('osd-margin-y') === margin, 'the height of messages is not put back');
  await s.quit();
  check(!/\[stats\]|Lua error/i.test(m.process.text), 'messages: ' + m.process.text.match(/.*\[stats\].*/g));
}

// Without a window, and as a list of keys: what really comes out of the program,
// here with no terminal whose size could be asked for.
async function testTerminal() {
  const m = await player(['--no-config', '--load-scripts=no', '--load-stats-overlay=no', '--script=' + ours,
    '--vid=no', '--ao=null', '--term-osd=force', '--loop-file=inf', out + '/sound.m4a']);
  await m.until('time-pos', v => v > 0.2, 'playback');
  await m.ask('script-binding', 'stats/display-stats');
  await wait(1300);
  await m.quit();
  check(/Name:\S* sound\.m4a/.test(m.process.text) && /AAC \(Advanced Audio Coding\), LC/.test(m.process.text),
    'page 1 without a window: ' + m.process.text.slice(-500));

  const list = async args => {
    const p = run(['--no-config', '--idle', '--script-opts=stats-bindlist=-yes', ...args]);
    const code = await Promise.race([p.ended, wait(5000).then(() => 'did not end')]);
    p.kill();
    check(code === 0, 'list of keys: ' + code);
    return values(p.text.replace(/Active Key Bindings/, ''));
  };
  const theirs = await list([]), mine = await list(['--load-stats-overlay=no', '--script=' + ours]);
  const lost = missing(theirs, mine);
  check(theirs.length > 500 && !lost.length, `list of keys, of ${theirs.length} words lost: ${lost.slice(0, 12).join(' | ')}`);
}

(async () => {
  const began = Date.now();
  try {
    const clips = await testValues();
    await testSizes(clips);
    await testMessages(clips);
    await testLive(clips);
    await testTerminal();
  } catch (error) {
    failures++;
    console.log(error);
  }
  console.log(`${checks} checks, ${failures} failed, ${valueCount} values of mpv's own compared, ` +
    `${((Date.now() - began) / 1000).toFixed(0)} s`);
  process.exit(failures ? 1 : 0);
})();
