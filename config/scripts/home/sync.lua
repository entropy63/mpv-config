--[[ The timing of the subtitles (sub-delay): what a video starts with, and keeping what was set.

A video starts with its own timing (a 0 that was set counts too), else with that of the episode of its series that was set
last, else with 0 (or what mpv.conf says). --sub-delay on the command line goes before all of it, for that run.

Only this knows it, in saved/subtitles.json: mpv's watch-later is written when a video is left, not when mpv or the PC stops,
and could not tell a timing that was set from one that an episode only got from the one before. So mpv does not keep
sub-delay itself any more. What an older version left there is taken over when that video is opened.

What a person sets is what changes once a video has its timing. mpv does not say who made it: what other scripts set before
that, and the values of profiles, are not taken; another program that changes it later cannot be told from a key.
Kept: { path, delay, series } , the last one set first. A series has no entry of its own, so it goes with its last episode. ]]

local store = require "store"
local files = require "files"
local sync = {}
sync.quiet = function() return false end -- main.lua: a card asks something

local FILE, MOST = "subtitles.json", 500
local coming, now   -- the video that opens, and that plays: path (nil: must not be kept), series, value = what is known of, set = not saved yet
local before = {}   -- what holds without any video
local old           -- from watch-later

mp.commandv("change-list", "watch-later-options", "remove", "sub-delay")

local function round(v) return math.floor(v * 1000 + 0.5) / 1000 end
local function value() return round(mp.get_property_number("sub-delay", 0)) end
local function same(a, b) return a:lower() == b:lower() end

-- The entries; second: whether something was left out that must not be on the disk.
local function valid(data)
    local out, secret = {}, false
    for _, e in ipairs(type(data.items) == "table" and data.items or {}) do
        if type(e) == "table" and type(e.path) == "string" and e.path ~= "" and type(e.delay) == "number" and math.abs(e.delay) <= 1e5 then
            if files.is_secret(e.path) then secret = true
            else out[#out + 1] = { path = e.path, delay = e.delay, series = type(e.series) == "string" and e.series or nil } end
        end
    end
    return out, secret
end
local function change(fn, gone)
    store.change(FILE, function(data)
        local list, secret = valid(data)
        return { items = fn(list) }, secret or gone
    end)
end
local function without(list, path)
    for i = #list, 1, -1 do if same(list[i].path, path) then table.remove(list, i) end end
    return list
end

-- What is forgotten must not come back with what is still to be saved.
local function drop(path)
    if now and now.path and (not path or same(now.path, path)) then now.value, now.set = value(), nil end
end
function sync.forget(path) drop(path); change(function(list) return without(list, path) end, true) end
function sync.clear() drop(); change(function() return {} end, true) end

-- Which series ----------------------------------------------------------------------------------

local SPECIAL, FILM = { special = 1, specials = 1, ova = 1, ovas = 1, oad = 1, oads = 1, sp = 1, ncop = 1, nced = 1, extra = 1, extras = 1, bonus = 1, ["خاصة"] = 1 },
    { movie = 1, movies = 1, film = 1, films = 1, ["فيلم"] = 1 }
local function has(text, list)
    for w in text:lower():gsub("[%p%s]+", " "):gmatch("%S+") do if list[w] or list[(w:gsub("%d+$", ""))] then return true end end
    return false
end

local function folder_key(dir) return (dir:gsub("/", "\\"):gsub("\\+$", "")):lower() end

-- The same text for all episodes of a series; nil for films and specials, and where the names say too little.
local function series_of(path)
    if files.is_url(path) then return nil end
    if not package.path:find("scripts[/\\]subtitles") then
        package.path = package.path .. ";" .. mp.command_native({ "expand-path", "~~/scripts/subtitles/?.lua" })
    end
    local name, title = require "name", require "title"
    local file, dir = files.name(path), files.parent(path)
    if not dir then return nil end
    local folder = files.name(dir)
    if has(folder, SPECIAL) and not name.parse(folder).season then return nil end
    -- Season folders lie beside each other in that of the series. No name above that one is asked.
    local names, root = { folder }, dir
    local in_season = name.parse(folder).season ~= nil and files.parent(dir) ~= nil
    if in_season then root = files.parent(dir); names[2] = files.name(root) end

    local own, one = name.parse(file), name.parse(file, names)
    local plain = name.plain(one.title)
    if not one.episode or one.season == 0 or #plain < 2 or title.general(one.title) then return nil end
    local sure = own.season and own.episode
    if not sure and (has(file, SPECIAL) or has(one.title, FILM)) then return nil end
    -- The name comes from the folder: then all the videos in it have to be such episodes.
    if name.plain(own.title) ~= plain and not in_season then
        if plain:find("^[%d%s]+$") then return nil end
        for _, f in ipairs(require("mp.utils").readdir(dir, "files") or {}) do
            if files.is_video(f) then
                local other = name.parse(f, names)
                if not other.episode or name.plain(other.title) ~= plain then return nil end
            end
        end
    end
    return folder_key(root) .. "|" .. plain .. (one.year and " " .. one.year or "")
end

-- Only asked when it is needed, so that opening a video does not wait for it.
local function series(video)
    if video.series == nil then
        local fine, found = pcall(series_of, video.path)
        if not fine then mp.msg.warn("No series: " .. tostring(found)) end
        video.series = fine and found or false
    end
    return video.series or nil
end

-- first: it was set just now. What an older version left is the oldest.
local function keep(video, delay, first)
    change(function(list)
        without(list, video.path)
        while #list >= MOST do table.remove(list) end
        table.insert(list, first and 1 or #list + 1, { path = video.path, delay = delay, series = series(video) })
        return list
    end)
end

-- A video opens ---------------------------------------------------------------------------------

mp.add_hook("on_before_start_file", 90, function()
    for _, o in ipairs { "sub-delay", "sub-speed" } do before[o] = mp.get_property_number(o) end
end)

-- Between that and this only watch-later has set something. It does so for good: put back, and set for this video alone,
-- so that nothing of one video goes on to the next, neither this nor what is changed while it plays.
mp.add_hook("on_load", 1, function()
    old = nil
    for o, was in pairs(before) do
        local v, info = mp.get_property_number(o), mp.get_property_native("option-info/" .. o) or {}
        if not info["set-locally"] and v ~= was then
            mp.set_property_number(o, was)
            if o == "sub-delay" then old = round(v) end
        end
        if o == "sub-speed" then mp.set_property_number("file-local-options/sub-speed", v) end
    end
end)

mp.add_hook("on_load", 60, function() -- after profiles for this video, and other scripts
    local path = mp.get_property("path", "")
    local info = mp.get_property_native("option-info/sub-delay") or {}
    local shift = value()
    coming = {}
    if files.may_be_kept(path) then path = files.full(path); coming = { path = path } end
    if not info["set-from-commandline"] and not info["set-locally"] then
        local own, last
        -- A series is in the same folder, or in those beside it: only then its name is worth a look.
        local dir = files.parent(path) or ""
        local near = folder_key(files.parent(dir) or dir)
        for _, e in ipairs(coming.path and valid(store.read(FILE) or {}) or {}) do
            if same(e.path, path) then own = e.delay; break end
            if not last and e.series and e.series:sub(1, #near) == near and e.series == series(coming) then last = e.delay end
        end
        if not own and old and coming.path then keep(coming, old) end
        own = own or old
        if not own and last then coming.says = last end
        shift = own or last or shift
    end
    mp.set_property_number("file-local-options/sub-delay", shift)
    -- Not first when it plays: a key pressed as soon as the picture is there would be taken for the start.
    coming.value = round(shift)
end)

-- Once, and only when no card lies in front: ask.lua calls it again.
function sync.say()
    local shift = now and now.says
    if not shift then return end
    now.says = nil
    local s = ("%.2f"):format(math.abs(shift)):gsub("%.?0+$", "")
    if s == "" or s == "0" or not mp.get_property("current-tracks/sub/id") or not mp.get_property_native("sub-visibility") then return end
    mp.osd_message(("Subtitles %s s %s, as in the last episode"):format(s, shift > 0 and "later" or "earlier"), 3)
end

-- It plays, and somebody changes it -------------------------------------------------------------

local function of_a_profile(v)
    for _, p in ipairs(mp.get_property_native("profile-list") or {}) do
        for _, o in ipairs(p.name ~= "default" and p.options or {}) do
            if o.key == "sub-delay" and tonumber(o.value) and round(tonumber(o.value)) == v then return true end
        end
    end
    return false
end

local soon
local function look()
    if not now then return end
    local v = value()
    if v == now.value or of_a_profile(v) then return end
    now.value, now.set = v, true
    soon:kill(); soon:resume()
end
local function save()
    look() -- a change that mpv has not told yet
    soon:kill()
    if now and now.set and now.path then keep(now, now.value, true) end
    if now then now.set = nil end
end
soon = mp.add_timeout(2, save)
soon:kill()

mp.observe_property("sub-delay", "native", look)
mp.register_event("file-loaded", function()
    now, coming = coming, nil
    if not now then return end
    look()
    if not sync.quiet() then sync.say() end
end)
mp.add_hook("on_unload", 50, function() save(); now, coming = nil, nil end)

return sync
