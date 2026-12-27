-- From the bytes a site sent to a subtitle file that is safe to load.
local mp = require 'mp'
local utils = require 'mp.utils'
local win = require 'win'
local name = require 'name'
local languages = require 'languages'
local plain_zip_names = require 'zipnames'
local kept = require 'kept'
local store = require 'store' -- of scripts/home

local TAR = 'C:/Windows/System32/tar.exe'
local MAX_FILE, MAX_UNPACKED, MAX_ENTRIES, TAR_TIME = 10 * 1024 * 1024, 100 * 1024 * 1024, 2000, 15
local TEXT = {srt = true, ass = true, ssa = true, vtt = true, sub = true}

local save = {}
save.folder = kept.folder

local function to_text(data, codepage)
    if data:sub(1, 3) == '\239\187\191' then data = data:sub(4) end
    if data:sub(1, 2) == '\255\254' then return win.utf16_to_utf8(data:sub(3)) end
    if data:sub(1, 2) == '\254\255' then return win.utf16_to_utf8(data:sub(3), true) end
    if data:find('%z') then return nil end
    if win.is_utf8(data) then return data end
    return win.to_utf8(data, codepage)
end

-- Text in UTF-8 and the kind of file it is, or nil when it is no subtitle.
function save.read(data, language)
    if #data == 0 or #data > MAX_FILE then return nil end
    local text = to_text(data, (languages[language] or languages.en).codepage)
    if not text then return nil end
    text = text:gsub('^%s+', '')
    local head = text:sub(1, 65536)
    local lower = head:sub(1, 1024):lower()
    if lower:find('<!doctype', 1, true) or lower:find('<html', 1, true) or lower:find('^[%{%[]"') then return nil end
    if head:find('^WEBVTT') then return text, 'vtt' end
    if head:find('^%[Script Info%]') or head:find('\nDialogue:') then
        return text, head:find('ScriptType:%s*v4%.00%s*[\r\n]') and 'ssa' or 'ass'
    end
    if head:find('%d%d?:%d%d:%d%d[,%.:]%d+%s*%-%->%s*%d') then return text, 'srt' end
    if head:find('^{%d+}{%d*}') or head:find('^%[%d+%]%[%d*%]') then return text, 'sub' end
    return nil
end

local function run_tar(args, tell, done)
    local timer, job
    table.insert(args, 1, TAR)
    job = mp.command_native_async({name = 'subprocess', playback_only = false, capture_stdout = true, capture_stderr = true, args = args},
        function(started, result)
            timer:kill()
            local fine = started and result and result.status == 0
            if started and result and not fine and result.status > 0 then
                -- tar also counts these as errors: a name it cannot write (in a RAR; skipped),
                -- and a kind of file that is not in the archive
                local trouble = 0
                for line in result.stderr:gmatch('[^\r\n]+') do
                    if not line:find('unreadable filename') and not line:find('exit delayed') and not line:find('Not found in archive') then
                        trouble = trouble + 1
                    end
                end
                fine = trouble == 0 and result.stderr ~= ''
            end
            done(fine and result.stdout or nil)
        end)
    timer = mp.add_timeout(TAR_TIME, function() mp.abort_async_command(job) end)
    tell(function()
        mp.abort_async_command(job)
    end)
end

local function files_in(folder, found)
    for _, file in ipairs(utils.readdir(folder, 'files') or {}) do found[#found + 1] = {name = file, path = folder .. '/' .. file} end
    for _, sub in ipairs(utils.readdir(folder, 'dirs') or {}) do files_in(folder .. '/' .. sub, found) end
    return found
end

local function clear(folder)
    if win.is_link(folder) then return win.rmdir(folder) end
    for _, file in ipairs(utils.readdir(folder, 'files') or {}) do win.delete(folder .. '/' .. file) end
    for _, sub in ipairs(utils.readdir(folder, 'dirs') or {}) do clear(folder .. '/' .. sub) end
    win.rmdir(folder)
end

-- Folders of ours that an mpv which was killed left behind, looked for once.
local DAY, tidied = 86400, false
local function tidy(temp)
    if tidied then return end
    tidied = true
    for _, folder in ipairs(utils.readdir(temp, 'dirs') or {}) do
        local letters = folder:match('^mpv%-subtitles%-(%x+)$')
        local info = letters and #letters == 32 and utils.file_info(temp .. '/' .. folder)
        if info and os.time() - info.mtime > DAY then clear(temp .. '/' .. folder) end
    end
end

local OTHER_LANGUAGE = {}
for _, one in ipairs(languages.list) do OTHER_LANGUAGE[one.name:lower()], OTHER_LANGUAGE[one.code] = one.code, one.code end
for word, code in pairs({ara = 'ar', eng = 'en', jpn = 'ja', fre = 'fr', ger = 'de', spa = 'es'}) do OTHER_LANGUAGE[word] = code end

-- 'hi' marks subtitles for the deaf, and 'no' is an ordinary word: languages only for one who wants them.
OTHER_LANGUAGE.hi, OTHER_LANGUAGE.no = nil, nil
local MARK = {hi = true, sdh = true, cc = true, forced = true}

-- The language a file name says, from its last word only ('it' and 'de' are also in titles).
local function named_language(file, wanted)
    local stem, hindi = file:gsub('%.%w+$', ''):lower(), nil
    while true do
        local before, word = stem:match('^(.*)[%.%-_ %(%[](%a+)[%)%]]?$')
        if not MARK[word or ''] then return OTHER_LANGUAGE[word or ''] or word == 'no' and wanted == 'no' and 'no' or hindi end
        if word == 'hi' and wanted == 'hi' then hindi = 'hi' end -- unless the word before names another one
        stem = before
    end
end

-- Best file for this video out of an unpacked archive: the files in the order to try them.
local function choose(all, want, language)
    local good, others, files = {}, 0, {}
    for _, file in ipairs(all) do
        local extension = file.name:match('%.(%w+)$')
        if extension and TEXT[extension:lower()] then files[#files + 1] = file end
    end
    for _, file in ipairs(files) do
        local season, first, last = name.episode_in_pack(file.name)
        local fits = true
        if want.episode and first then
            fits = want.episode >= first and want.episode <= (last or first) and (not want.season or not season or season == want.season)
        elseif want.episode then
            fits = nil
        end
        -- the site has said the language: a lone file needs no word about it
        local said = #files > 1 and named_language(file.name, language)
        if fits == false or said and said ~= language then
            others = others + 1
        else
            local about = name.parse(file.name)
            file.points = fits and 100 or 0
            for word in pairs(about.words) do
                if want.words[word] then file.points = file.points + 1 end
            end
            if want.group and about.group == want.group then file.points = file.points + 3 end
            if said then file.points = file.points + 40 end -- more than all words together, less than the episode
            if file.name:lower():find('forced') then file.points = file.points - 50 end
            file.fits = fits
            good[#good + 1] = file
        end
    end
    table.sort(good, function(a, b)
        if a.points ~= b.points then return a.points > b.points end
        return a.name < b.name
    end)
    -- several files and none says which episode it is: a guess would be wrong
    if want.episode and good[1] and not good[1].fits and #good + others > 1 then return {}, true end
    return good, others > 0
end

local function unpack(data, want, language, tell, done)
    local real_names
    data, real_names = plain_zip_names(data)
    local random = win.random_name()
    local place = (os.getenv('TEMP') or ''):gsub('\\', '/')
    local temp = place .. '/mpv-subtitles-' .. (random or '')
    tidy(place)
    if not random or not win.mkdir(temp) or not win.mkdir(temp .. '/out') then return done(nil, 'disk') end
    local function finish(...)
        clear(temp)
        done(...)
    end
    local archive = temp .. '/archive'
    local file = io.open(archive, 'wb')
    local written = file and file:write(data)
    if file then file:close() end
    if not written then return finish(nil, 'disk') end

    run_tar({'-tvf', archive}, tell, function(listing)
        if not listing then return finish(nil, 'archive') end
        local size, entries = 0, 0
        for line in listing:gmatch('[^\r\n]+') do
            -- only plain files and folders: a link could point anywhere on this computer
            if not line:find('^[%-d]') then return finish(nil, 'archive') end
            size = size + (tonumber(line:match('^%S+%s+%d+%s+%S+%s+%S+%s+(%d+)%s')) or 0)
            entries = entries + 1
        end
        if size > MAX_UNPACKED or entries > MAX_ENTRIES then return finish(nil, 'archive') end
        local args = {'-xf', archive, '-C', temp .. '/out'}
        for extension in pairs(TEXT) do
            args[#args + 1] = '--include'
            args[#args + 1] = '*.' .. extension:gsub('%a', function(c) return '[' .. c .. c:upper() .. ']' end)
        end
        run_tar(args, tell, function(done_well)
            if not done_well then return finish(nil, 'archive') end
            local files = files_in(temp .. '/out', {})
            for _, one in ipairs(files) do
                local real = real_names[one.name]
                if real then
                    if not win.is_utf8(real) then real = win.to_utf8(real, languages[language].codepage) end
                    one.name = real:match('[^/\\]+$') or one.name
                end
            end
            local good, others = choose(files, want, language)
            for _, one in ipairs(good) do
                local info = utils.file_info(one.path)
                local handle = info and info.size <= MAX_FILE and io.open(one.path, 'rb')
                if handle then
                    local content = handle:read('*a')
                    handle:close()
                    local text, kind = save.read(content, language)
                    if text then return finish(text, kind) end
                end
            end
            finish(nil, others and 'not_inside' or 'no_subtitle')
        end)
    end)
end

save.id = kept.id

-- done(text, kind) or done(nil, why)
function save.open(data, want, language, tell, done)
    if data:find('^PK\3\4') or data:find('^Rar!') or data:find("^7z\188\175") then
        return unpack(data, want, language, tell, done)
    end
    local text, kind = save.read(data, language)
    if not text then return done(nil, 'no_subtitle') end
    done(text, kind)
end

local function write_new(folder, stem, language, kind, text)
    local paths = kept.write_new(folder, stem, {{('.%s.%s'):format(language, kind), text}})
    return paths and paths[1]
end

-- video: {id = path or address, folder = nil when not on a disk, stem = name without extension}
-- Returns the path it was written to and whether that is beside the video, or nil.
function save.write(video, language, kind, text)
    local path = video.folder and write_new(video.folder, video.stem, language, kind, text)
    if path then return path, true end
    store.folder('subtitles')
    path = write_new(save.folder, kept.plain_name(video.stem), language, kind, text)
    if path then kept.remember(video.id, path) end
    return path, false
end

return save
