--[[ Subtitles that a person adds are there again when the video opens the next time: dropped into the window, chosen as a file,
added by another program. mpv says of none of them where it came from; what counts is that the track was not there when the
video opened. kept.lua holds a copy of the file and which track is on.

Not kept: what mpv will find by itself beside the video, and anything of an address with a key (as in the history).
Which track is on is kept by name, not by number: numbers change with the files beside the video. mpv's own number, from
watch-later, still counts for a video that has nothing here, and "sid" on the command line goes before all of it. ]]
local mp = require 'mp'
local utils = require 'mp.utils'
local files = require 'files' -- of scripts/home
local kept, drives

local added = {}
local INDEX = mp.command_native({'expand-path', '~~/saved/subtitles/index.json'})
local OURS = 'user-data/added-subtitles' -- the numbers of the tracks that can be taken away, for scripts/home

-- The video that plays: path, known = {[track number] = true}, item = {[track number] = what kept.lua has of it},
-- still = the choice that is known, off = nothing may be kept
local now
local soon
local usual -- "sid" of mpv.conf or the settings page, before any video

local function modules()
    if not kept then kept, drives = require 'kept', require 'drives' end
end

local function subtitles()
    local out = {}
    for _, track in ipairs(mp.get_property_native('track-list') or {}) do
        if track.type == 'sub' then out[#out + 1] = track end
    end
    return out
end

-- The name of a track that is the same the next time. An .idx has one for each language.
local function name_of(track)
    local many = (track['ff-index'] or 0) > 0 and '#' .. track['ff-index'] or ''
    local item = now.item[track.id]
    if item then return kept.name(item) .. many end
    if track.external then return 'beside ' .. files.name(track['external-filename'] or '') .. many end
    return 'inside ' .. track.id
end
local function chosen()
    for _, track in ipairs(subtitles()) do
        if track.selected and track['main-selection'] ~= 1 then return name_of(track) end
    end
    return 'no'
end

local function tell()
    local out = {}
    for id in pairs(now and now.item or {}) do out[#out + 1] = id end
    table.sort(out)
    if #out > 0 then mp.set_property_native(OURS, out) else mp.del_property(OURS) end
end

local function say(text) mp.osd_message(text, 4) end
local function gone(item) say(('“%s” is no longer there.'):format(files.name(kept.name(item)))) end

-- mpv finds it by itself beside the video.
local function beside(path)
    local how = mp.get_property('sub-auto')
    if files.is_url(path) or files.is_url(now.path) or not kept.same(files.parent(path), files.parent((kept.id(now.path)))) then return false end
    local name, video = files.name(path):lower(), files.name(now.path):lower():gsub('%.[^.]+$', '')
    return how == 'all' or how == 'fuzzy' and name:find(video, 1, true) ~= nil or how == 'exact' and name:gsub('%.[^.]+$', '') == video
end

-- Adds a file of ours; true when mpv could open it.
local function load(item, how)
    local path = kept.has(item) and kept.place(item.file) or item.from
    local before = {}
    for _, track in ipairs(subtitles()) do before[track.id] = true end
    if not mp.commandv('sub-add', path, how, item.title or '', item.lang or '') then return false end
    for _, track in ipairs(subtitles()) do
        if not before[track.id] then now.known[track.id], now.item[track.id] = true, item end
    end
    return true
end

local function choose(name)
    for _, track in ipairs(subtitles()) do
        if name_of(track) == name then
            mp.set_property_number('sid', track.id)
            now.still = name
            return true
        end
    end
end

-- Notes the item, in the place of the one before it.
local function put(e, item)
    for i, old in ipairs(e.files) do
        if kept.name(old) == kept.name(item) or old.file and old.file == item.file then e.files[i] = item return end
    end
    e.files[#e.files + 1] = item
end
local function take(e, item)
    for i = #e.files, 1, -1 do if kept.name(e.files[i]) == kept.name(item) then table.remove(e.files, i) end end
end

local function the_sub(path) return path:lower():match('%.idx$') and path:sub(1, -4) .. 'sub' or nil end

-- Copies the file the item came from. false: it could not be written; nil: too large, or it cannot be read.
local function copy(item)
    local path = item.from
    local info = utils.file_info(path)
    if not info then return nil end
    item.time = info.mtime
    local pair = the_sub(path)
    local more = pair and utils.file_info(pair)
    if info.size + (more and more.size or 0) > kept.most_file then return nil end
    local data = kept.read(path)
    if not data then return nil end
    return kept.copy(item, files.name(path), data, more and kept.read(pair) or nil)
end

-- The person has corrected the file since it was copied.
local function newer(item)
    local info = utils.file_info(item.from)
    return info ~= nil and item.time ~= nil and info.mtime > item.time and copy(item) or false
end

-- What lies on another drive or on the web: that may take long to answer, so the video does not wait for it.
local function later(item, wanted)
    local video = now
    local function ask()
        if now ~= video then return end
        if files.is_url(item.from) then
            mp.command_native_async({'sub-add', item.from, wanted and 'select' or 'auto', item.title or '', item.lang or ''}, function() end)
            return
        end
        local says = drives.state(item.from, ask)
        if says == 'wait' then return end
        if says == 'yes' and utils.file_info(item.from) then
            if not kept.has(item) then
                if load(item, wanted and now.still == now.first and 'select' or 'auto') and wanted then now.still = chosen() end
            elseif newer(item) then
                -- the copy before it is on the screen
                local on = false
                for _, track in ipairs(subtitles()) do
                    if now.item[track.id] == item then
                        on = on or track.selected
                        mp.commandv('sub-remove', track.id)
                        now.item[track.id] = nil
                    end
                end
                load(item, on and 'select' or 'auto')
            end
            kept.change(now.path, function(e) put(e, item) end)
            tell()
        elseif not kept.has(item) then
            gone(item)
            -- the drive is there and the file is not
            if says == 'yes' then kept.change(now.path, function(e) take(e, item) end, true) end
        end
    end
    now.later[#now.later + 1] = ask
end

-- Same words in both files? Only read when they are equally long.
local function same_words(item, path)
    local ours, other = utils.file_info(kept.place(item.file or '')), utils.file_info(path)
    return ours and other and item.file and ours.size == other.size and kept.read(kept.place(item.file)) == kept.read(path) or false
end

local function bring_back(e)
    local tracks, dirty, away, missing = subtitles(), false, {}, {}
    for _, item in ipairs(e.files) do
        local here, close = nil, item.from and not files.is_url(item.from) and drives.near(item.from, now.path)
        for _, track in ipairs(tracks) do
            local path = track.external and track['external-filename']
            if path and (kept.same(path, item.from) or beside(path) and same_words(item, path)) then here = track end
        end
        if here and beside(here['external-filename']) then
            -- it lies beside the video now, where mpv finds it
            away[#away + 1] = item
            if e.on == kept.name(item) then e.on = name_of(here) end
        elseif here then
            now.item[here.id] = item -- from the command line
        else
            if close and newer(item) then dirty = true end
            if not kept.has(item) and close and copy(item) then dirty = true end
            if kept.has(item) or close and utils.file_info(item.from) then
                load(item, 'auto')
            elseif item.from and not close then
                later(item, e.on == kept.name(item))
            else
                away[#away + 1], missing[#missing + 1] = item, item
            end
            if kept.has(item) and item.from and not close and not files.is_url(item.from) then later(item, false) end
        end
    end
    if dirty or #away > 0 then
        kept.change(now.path, function(fresh)
            for _, item in ipairs(e.files) do put(fresh, item) end
            for _, item in ipairs(away) do take(fresh, item); kept.delete(item) end
            fresh.on, fresh.used = e.on, os.time()
        end)
    end
    now.missing = missing[1]
    now.any = #e.files > #away
    local info = mp.get_property_native('option-info/sid') or {}
    if e.on and not info['set-from-commandline'] then
        if e.on == 'no' then
            mp.set_property('sid', 'no')
            now.still = 'no'
        else choose(e.on) end
    end
    tell()
end

mp.add_hook('on_before_start_file', 50, function() usual = usual or mp.get_property('sid') end)

-- Before the tracks are chosen; what mpv found by itself is there already.
mp.add_hook('on_preloaded', 50, function()
    local path = mp.get_property('path', '')
    now = {path = path, known = {}, item = {}, later = {}, off = not files.may_be_kept(path)}
    if path == '' or path == '-' then return end
    for _, track in ipairs(subtitles()) do now.known[track.id] = true end
    if not utils.file_info(INDEX) or not require 'win' then return end
    modules()
    local e = kept.get(path, function(old) return drives.near(old, path) end)
    if e then bring_back(e) end
end)

-- Saves the choice, and that the video was open.
local function save()
    if soon then soon:kill() end
    if not now or not now.any or not now.loaded then return end
    local on = chosen()
    local set = on ~= now.still
    if not set and now.noted then return end
    now.still, now.noted = on, true
    kept.change(now.path, function(e)
        if #e.files == 0 then return end
        e.used = os.time()
        if set then e.on = on end
    end)
end
soon = mp.add_timeout(1, save)
soon:kill()

-- An address: noted as it is, and the copy when it has come.
local function fetch(item)
    local path = now.path
    require 'net'.request({url = item.from, most = kept.most_file}, function(answer)
        local text, kind
        if answer.status == 200 then text, kind = require 'save'.read(answer.body) end
        if not text then return end -- then it is taken from there again
        local name = files.name(item.from)
        if not name:lower():match('%.' .. kind .. '$') then name = name .. '.' .. kind end
        if kept.copy(item, name, answer.body) then
            kept.change(path, function(e)
                for _, one in ipairs(e.files) do if kept.name(one) == kept.name(item) then return put(e, item) end end
                kept.delete(item) -- taken away meanwhile
            end)
        end
    end)
end

-- The same file as one that is there, or as its copy: the new track stays, as the person may have corrected the file.
-- Returns what is kept of the one before.
local function only_once(track, path, tracks)
    local item
    for _, other in ipairs(tracks) do
        local old = now.item[other.id]
        if other.external and other.id < track.id and not other.away and (other['ff-index'] or 0) == (track['ff-index'] or 0)
            and (kept.same(kept.id(other['external-filename'] or ''), path)
                or old and (kept.same(old.from, path) or not files.is_url(path) and same_words(old, path))) then
            item = old
            other.away = true
            if other.selected then mp.set_property_number('sid', track.id) end
            now.item[other.id] = nil
            mp.commandv('sub-remove', other.id)
        end
    end
    return item
end

-- What is to be kept of a new file, or nil; second: whether it could not be copied.
local function keep(path, track, item)
    if now.off or beside(path) or not files.may_be_kept(path) then return nil end
    local new = item or {title = track.title, lang = track.lang}
    if files.is_url(path) then
        new.from = path
        return new
    end
    local ours = path:lower():sub(1, #kept.folder + 1) == kept.folder:lower() .. '/'
    if ours and not item then
        -- "find subtitles" has saved it here for this video; one of another video is copied like any file.
        local e = kept.get(now.path, function() return false end)
        for _, one in ipairs(e and e.files or {}) do if one.file and kept.same(kept.place(one.file), path) then return one end end
    end
    if ours and item then return item end
    if item and same_words(item, path) then return item end -- a second download: the first name stays
    new.from = path
    local fail = copy(new) == false
    if ours then new.from = nil end
    return new, fail
end

-- Tracks that were not there before: a person has added them.
local function look()
    if not now then return end
    local fresh, tracks = {}, subtitles()
    for _, track in ipairs(tracks) do
        if track.external and track['external-filename'] and not now.known[track.id] then fresh[#fresh + 1] = track end
        now.known[track.id] = true
    end
    if #fresh == 0 or not require 'win' then return end
    modules()
    local done, changed, failed = {}, {}, false
    for _, track in ipairs(fresh) do
        local path = kept.id(track['external-filename'])
        local item = only_once(track, path, tracks)
        if done[path] == nil then
            local new, fail = keep(path, track, item)
            done[path], failed = new or false, failed or fail
            changed[#changed + 1] = new
        end
        now.item[track.id] = done[path] or nil
    end
    if #changed > 0 then
        now.any = true
        local on = chosen()
        now.still, now.noted = on, true
        local _, fine = kept.change(now.path, function(e)
            for _, item in ipairs(changed) do put(e, item) end
            e.on, e.used = on, os.time()
        end)
        if failed or not fine then say('This subtitle is shown now, but it could not be kept for the next time.') end
        for _, item in ipairs(changed) do if files.is_url(item.from or '') and not item.file then fetch(item) end end
    end
    tell()
end

mp.observe_property('track-list', 'native', look)
mp.observe_property('sid', 'native', function()
    if now and now.any and now.loaded then soon:kill(); soon:resume() end
end)
mp.register_event('file-loaded', function()
    if not now then return end
    now.loaded = true
    if now.any then
        now.first = chosen()
        now.still = now.still or now.first
        soon:kill(); soon:resume()
    end
    if now.missing then gone(now.missing) end
    for _, ask in ipairs(now.later) do ask() end
end)
mp.add_hook('on_unload', 50, function()
    look() -- added a moment ago, and mpv has not told yet
    if now then now.loaded = true end
    save()
    now = nil
    tell()
end)

-- From the list of subtitles: the track, our copy and that it was ever here. Never the file it came from.
mp.register_script_message('take-away', function(id)
    local item = now and now.item[tonumber(id)]
    if not item then return end
    local was_on = false
    for _, track in ipairs(subtitles()) do
        if now.item[track.id] == item then
            now.item[track.id] = nil
            was_on = was_on or track.selected
            mp.commandv('sub-remove', track.id)
        end
    end
    if was_on then mp.set_property('sid', usual) end -- as if it had never been there
    now.still = chosen()
    local on = now.still
    kept.change(now.path, function(e) take(e, item); e.on = on end, true)
    kept.delete(item)
    now.any = next(now.item) ~= nil
    tell()
end)

return added
