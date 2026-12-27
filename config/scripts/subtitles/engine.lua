-- Asks the sites, keeps what they said for this session, downloads one row.
-- No drawing here; panel.lua shows it.
local mp = require 'mp'
local utils = require 'mp.utils'
local win = require 'win'
local net = require 'net'
local name = require 'name'
local file_hash = require 'hash'
local languages = require 'languages'
local list = require 'list'
local save = require 'save'
local secrets = require 'secrets'
local drives = require 'drives' -- of scripts/home

local engine = {sites = {require 'sites.opensubtitles', require 'sites.subdl', require 'sites.subsource'}}
local by_id = {}
for _, site in ipairs(engine.sites) do by_id[site.id] = site end

local answers = {}  -- question .. site -> items
local pause = {}    -- site -> time until which it asked to be left alone
local running = {}  -- cancel functions of the current search
local round = 0
local DRIVE_TIME = 3
function engine.guard(fn) return fn end -- panel.lua puts its own here

-- server: '127.0.0.1:port' of the made-up sites; anything else is ignored.
function engine.use_test_server(server)
    if not server:find('^127%.0%.0%.1:%d+$') then return false end
    net.test = true
    by_id.opensubtitles.test_base = 'http://' .. server .. '/os'
    by_id.subdl.test_base = 'http://' .. server .. '/subdl'
    by_id.subdl.test_files = 'http://' .. server .. '/subdl-files'
    by_id.subsource.test_base = 'http://' .. server .. '/subsource'
    return true
end

local function clock(seconds) return os.date('%H:%M', seconds) end

-- Every line that can be said about a site that did not help.
function engine.line(site, why, wait)
    local says = {
        key = 'the key was not accepted. Look at it in Subtitle sites.',
        login = 'the user name or password was not accepted. Look at them in Subtitle sites.',
        paid = 'wants a paid account for this.',
        used_up = 'no downloads left today.',
        gone = 'this subtitle is no longer there.',
        limit = 'the limit of your account is reached for now.',
        busy = ('too many questions, wait %d seconds.'):format(wait or 60),
        down = 'has trouble right now, try later.',
        slow = 'took too long to answer.',
        offline = 'cannot be reached. Is the internet on?',
        big = 'sent far too much, so it was dropped.',
        blocked = 'sent me to an address that is not safe.',
        archive = 'the packed file could not be opened.',
        not_inside = 'this episode is not in the packed file.',
        no_subtitle = 'what came was not a subtitle.',
    }
    if why == 'used_up' and site.id == 'opensubtitles' then
        local day = 86400
        says.used_up = ('no downloads left today, new ones at %s.'):format(clock(math.ceil(os.time() / day) * day))
    end
    return site.name .. ': ' .. (says[why] or 'gave an answer that I could not read.')
end

-- The owner's subtitle languages: the settings page first, then mpv.conf.
function engine.languages()
    local file = io.open(mp.command_native({'expand-path', '~~/saved/settings.json'}), 'rb')
    local settings = file and utils.parse_json(file:read('*a'))
    if file then file:close() end
    local codes = languages.codes(type(settings) == 'table' and settings.subs or nil)
    if #codes == 0 then codes = languages.codes(mp.get_property('slang')) end
    return #codes > 0 and codes or {'ar', 'en'}
end

-- Only addresses written in the site files are opened, and never in a test.
function engine.open_page(address)
    if net.test then return mp.msg.info('would open ' .. address) end
    mp.command_native_async({name = 'subprocess', playback_only = false, detach = true,
        args = {'rundll32.exe', 'url.dll,FileProtocolHandler', address}}, function() end)
end

function engine.site(id) return by_id[id] end

-- What was typed, with what is kept for the fields that were left empty.
function engine.merged(site, typed)
    local kept, values = secrets.get(site.id), {}
    for _, field in ipairs(site.fields) do values[field.id] = typed[field.id] or kept[field.id] end
    values.user, values.password = secrets.clean_name(values.user), secrets.clean_password(values.password)
    return values
end

-- What a paste brings. A test has its own file for it: the owner's clipboard is not a test's business.
function engine.clipboard()
    if not net.test then return mp.get_property('clipboard/text', '') end
    local file = io.open(mp.command_native({'expand-path', '~~/clipboard.txt'}), 'rb')
    local text = file and file:read('*a') or ''
    if file then file:close() end
    return text
end

function engine.signed_in(site) return site.ready(secrets.get(site.id)) end

-- The file name in an address, without what follows ? or #; '' when it has none.
local function name_in(address)
    local last = address:gsub('[?#].*$', ''):match('^%a[%w%+%-%.]*://[^/]*/.-([^/]*)$') or ''
    last = last:gsub('%%(%x%x)', function(code) return string.char(tonumber(code, 16)) end)
    return win.is_utf8(last) and last:gsub('%c', '') or ''
end

-- What is playing: {id, file, folder, stem, title}, or nil.
function engine.video()
    local path = mp.get_property('path')
    if not path then return nil end
    local on_disk
    path, on_disk = save.id(path)
    if not on_disk then
        local title = mp.get_property('media-title') or ''
        -- mpv calls a stream without a title by the end of its address, which may be a key or a password
        if title == mp.get_property('filename') or title:find('://', 1, true) then title = name_in(path) end
        return {id = path, file = title, stem = title ~= '' and title or 'video', folders = {}}
    end
    local folder, file = path:match('^(.*)/([^/]+)$')
    if not folder then return nil end
    local folders = {}
    for one in (folder .. '/'):gmatch('([^/]*)/') do table.insert(folders, 1, one) end
    return {id = path, file = file, folder = folder, stem = file:match('^(.+)%.%w+$') or file, folders = folders}
end

-- What to look for. text: what the owner typed, or nil to read it from the video.
function engine.want(video, text)
    if text then
        local want = name.parse(text)
        local from_file = video and name.parse(video.file, video.folders)
        if from_file then want.words, want.group = from_file.words, from_file.group end
        return want
    end
    local want = name.parse(video.file, video.folders)
    -- a file name without a title in it ('03.mkv') tells a site nothing
    if name.parse(video.file).title == want.title then want.file = video.file end
    want.to_hash = video.folder and video.id or nil -- read by engine.search
    return want
end

-- Seconds that a site still wants to be left alone, 0 when it may be asked.
local function paused(site) return math.max(0, math.ceil((pause[site.id] or 0) - mp.get_time())) end

local function note_pause(site, why, wait)
    if why == 'busy' then pause[site.id] = mp.get_time() + (wait or 60) end
end

function engine.cancel()
    round = round + 1
    for _, stop in ipairs(running) do stop() end
    running = {}
end

-- Reads the video for want.hash, then calls done(). Reading from a drive that is asleep or gone would hold up this script
-- and with it mpv's next video: so the drive is asked first, whatever it said before. Too late, or a no: without the hash.
local function read_hash(want, done)
    local path, mine, late, look = want.to_hash, round, nil, nil
    local function go(answers)
        late:kill()
        if mine ~= round or not want.to_hash then return end -- closed, or another video: this one is not touched any more
        want.to_hash = nil
        want.hash = answers and file_hash(path) or nil
        done()
    end
    look = engine.guard(function()
        local says, asking = drives.state(path, look)
        if not asking then go(says == 'yes') end
    end)
    late = mp.add_timeout(DRIVE_TIME, engine.guard(function() go(false) end))
    drives.again(path)
    mp.add_timeout(0, look) -- the window is drawn before
end

-- codes: wanted languages in order. changed(state) is called at once and after every answer.
-- state: rows, left_out, sites = {{site, state = 'asking'|'ok'|'failed'|'skipped', line}}, asking = count still open
function engine.search(want, codes, changed)
    engine.cancel()
    local mine, wanted, state = round, {}, {rows = {}, left_out = 0, sites = {}, asking = 0}
    if want.to_hash then
        for _, site in ipairs(engine.sites) do if engine.signed_in(site) then state.asking = state.asking + 1 end end
        changed(state)
        return read_hash(want, function() engine.search(want, codes, changed) end)
    end
    for i, code in ipairs(codes) do wanted[i] = languages[code] end
    local sorted = {unpack(codes)}
    table.sort(sorted)
    local question = table.concat({want.title, want.year or '', want.season or '', want.episode or '', want.hash or '', want.file or '',
        table.concat(sorted, ',')}, '\1')

    local function tell(stop) running[#running + 1] = stop end
    local function rebuild()
        local found = {}
        for _, one in ipairs(state.sites) do
            if one.items then found[#found + 1] = {site = one.site.id, items = one.items} end
        end
        state.rows, state.left_out = list.build(want, found, codes)
        changed(state)
    end

    for _, site in ipairs(engine.sites) do
        local kept = secrets.get(site.id)
        if site.ready(kept) then
            local one = {site = site, state = 'asking', items = answers[question .. '\1' .. site.id]}
            state.sites[#state.sites + 1] = one
            local wait = paused(site)
            if one.items then
                one.state = 'ok'
            elseif #codes == 0 or want.title == '' and not (want.hash and site.by_hash) then
                one.state = 'skipped' -- there is nothing this site could look for
            elseif wait > 0 then
                one.state, one.line = 'failed', engine.line(site, 'busy', wait)
            else
                one.ask, state.asking = kept, state.asking + 1
            end
        end
    end
    rebuild()
    for _, one in ipairs(state.sites) do
        if one.ask then
            local site, kept = one.site, one.ask
            one.ask = nil
            site.search(kept, want, wanted, tell, function(items, why, wait)
                if mine ~= round then return end
                -- called again when its first answer could not be listed
                if one.state == 'asking' then state.asking = state.asking - 1 end
                one.items, one.state = items, items and 'ok' or 'failed'
                answers[question .. '\1' .. site.id] = items
                if not items then
                    note_pause(site, why, wait)
                    one.line = engine.line(site, why, wait)
                end
                rebuild()
            end)
            if site.count then
                site.count(secrets.get(site.id), tell, function(why)
                    if mine ~= round then return end
                    if why == 'login' and one.state ~= 'failed' then one.line = engine.line(site, why) end
                    changed(state)
                end)
            end
        end
    end
end

-- Gets a row, trying the next site that has the same one when the first fails.
-- done(path, beside_video) or done(nil, line)
function engine.download(row, want, video, done)
    local first_line
    local function try(number)
        local source = row.sources[number]
        if not source then return done(nil, first_line) end
        local site = by_id[source.site]
        local function failed(why, wait)
            first_line = first_line or engine.line(site, why, wait)
            try(number + 1)
        end
        local kept = secrets.get(site.id)
        if not site.ready(kept) then return failed('key') end
        if paused(site) > 0 then return failed('busy', paused(site)) end
        site.download(kept, source.item, function() end, function(data, why, wait)
            if not data then
                note_pause(site, why, wait)
                return failed(why, wait)
            end
            save.open(data, want, row.language, function() end, function(text, kind)
                if not text then
                    if kind == 'disk' then return done(nil, 'The subtitle could not be written to the disk.') end
                    return failed(kind)
                end
                local path, beside = save.write(video, row.language, kind, text)
                if not path then return done(nil, 'The subtitle could not be written to the disk.') end
                done(path, beside)
            end)
        end)
    end
    try(1)
end

-- Loads a subtitle file into the player and shows it.
function engine.load(path, language, title)
    return mp.commandv('sub-add', path, 'select', title or '', language or '')
end

-- values: what the owner typed. done(nil) when the site accepts them, done(line, why) when not. Nothing is kept here.
function engine.check(site, values, done)
    values.user, values.password = secrets.clean_name(values.user), secrets.clean_password(values.password)
    local kept = {}
    for key, value in pairs(values) do kept[key] = value end
    kept.key = secrets.clean_key(kept.key)
    if not kept.key then return done('Fill in the key first.') end
    site.check(kept, function() end, function(why)
        -- a token from this test is good for a day: no second login
        values.token, values.token_time, values.host = kept.token, kept.token_time, kept.host
        done(why and engine.line(site, why), why)
    end)
end

-- Keeps a sign-in, or forgets it when values is nil. Returns false when it could not be written.
function engine.keep(site, values)
    if site.forget then site.forget() end
    answers, pause[site.id] = {}, nil
    if values then
        values = {key = secrets.clean_key(values.key), user = secrets.clean_name(values.user), password = secrets.clean_password(values.password),
            token = values.token, token_time = values.token_time, host = values.host}
        if not values.key then return false end
        if not values.user or not values.password then values.user, values.password = nil, nil end
    end
    return secrets.set(site.id, values)
end

return engine
