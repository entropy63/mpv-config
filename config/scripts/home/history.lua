--[[ What was watched, how far, and going on from there.

Why not mpv's own parts alone: save-watch-history knows only path, title and time, no position and no length,
so no red line and no "41 min left". watch-later is written only when mpv quits, not when a video is left for the
next one or for Home, nor when the computer stops. So the position lives here; watch-later stays on for what it
does well (sound and subtitle choice, volume of a file), and where both know a position, this one counts.
The timing of the subtitles is in sync.lua, the copies of added ones are in scripts/subtitles/kept.lua. ]]

local store = require "store"
local files = require "files"
local settings = require "settings"
local sync = require "sync"
local history = {}

local FILE, MOST = "history.json", 500
local items, stale    -- newest first; read again when a page opens
local now             -- the video that plays: path, title, length
local given = mp.get_property("start") -- --start on the command line wins
local waits         -- ask.lua waits for an answer: the old place stays
-- history.back: the place where the video that opens goes on; nil when it does not, or was only glanced at

-- saved/subtitles, the copies of what was added to a video: read only when something is forgotten.
local function copies()
    if not package.path:find("scripts[/\\]subtitles") then
        package.path = package.path .. ";" .. mp.command_native({ "expand-path", "~~/scripts/subtitles/?.lua" })
    end
    return require "win" and require "kept" or { forget = function() end, clear = function() end }
end

local function same(a, b) return a:lower() == b:lower() end

local function number(v, lo, hi) v = tonumber(v); return v and v >= lo and v <= hi and v or nil end

-- Second: whether something was left out that must not be on the disk.
local function valid(data)
    local out, secret = {}, false
    for _, e in ipairs(type(data.items) == "table" and data.items or {}) do
        if type(e) == "table" and type(e.path) == "string" and files.is_secret(e.path) then
            secret = true
        elseif type(e) == "table" and type(e.path) == "string" and e.path ~= "" then
            out[#out + 1] = { path = e.path, title = type(e.title) == "string" and files.own_title(e.path, e.title) or nil, length = number(e.length, 0.01, 1e8), -- a stream has none
                pos = number(e.pos, 0, 1e8) or 0, time = number(e.time, 0, 4e9) or 0, done = e.done == true or nil }
        end
    end
    return out, secret
end

-- A file that cannot be opened now: go on with what is known, store.lua makes the change later.
-- fn returns the list, and true when something was taken out that must not stay in history.json.old either.
local function change(fn)
    local data = store.change(FILE, function(data)
        local list, secret = valid(data)
        local fresh, gone = fn(list)
        return { items = fresh }, secret or gone
    end)
    items = data and valid(data) or (fn(items or {}))
end

function history.reload() stale = true end
function history.list()
    if stale or not items then
        local data = store.read(FILE)
        items, stale = data and valid(data) or items or {}, not data
    end
    return items
end

function history.find(path)
    for i, e in ipairs(history.list()) do if same(e.path, path) then return e, i end end
end

local function glance(length) return math.min(15, length * 0.02) end
-- Begun, not finished, and more than a glance.
local function begun(e) return not e.done and e.length and e.pos > glance(e.length) end
function history.unfinished()
    local out = {}
    for _, e in ipairs(history.list()) do
        if begun(e) then out[#out + 1] = e end
    end
    return out
end

-- mpv keeps a place of its own (watch-later), or the video would still open in the middle.
function history.forget(path)
    mp.commandv("delete-watch-later-config", path)
    sync.forget(path)
    copies().forget(path)
    change(function(list)
        for i = #list, 1, -1 do if same(list[i].path, path) then table.remove(list, i) end end
        return list, true
    end)
end
function history.clear()
    for _, e in ipairs(history.list()) do mp.commandv("delete-watch-later-config", e.path) end
    sync.clear()
    copies().clear()
    change(function() return {}, true end)
end

-- The end credits count as finished: the last 5 %, at most 2 minutes.
local function finished(pos, length)
    return length and length > 0 and length - pos <= math.min(120, length * 0.05)
end

function history.save()
    local pos = now and mp.get_property_number("time-pos")
    if not pos or waits then return end
    local done = finished(pos, now.length) or mp.get_property_native("eof-reached") or nil
    -- Started over by mistake? Then the old place is still there when it is opened again.
    if now.over and not done and pos <= glance(now.length) then return end
    if now.saved == pos then return end
    now.over = nil
    now.saved = pos
    local e = { path = now.path, title = now.title, length = now.length, pos = done and 0 or pos, time = os.time(), done = done }
    change(function(list)
        for i = #list, 1, -1 do if same(list[i].path, e.path) then table.remove(list, i) end end
        table.insert(list, 1, e)
        while #list > MOST do table.remove(list) end
        return list
    end)
end

-- For ask.lua: nothing is saved until the answer. over: from the beginning.
function history.wait() waits = true end
function history.go_on(over)
    waits = nil
    if not now then return end
    now.over = over and now.length and true or nil
    if not over then history.save() end
end

-- Every 30 s, only while something really plays.
local timer = mp.add_periodic_timer(30, history.save)
timer:kill()
local soon = mp.add_timeout(2, history.save)
soon:kill()

local function on_pause(_, paused)
    if not now then return end
    if paused then timer:kill(); history.save() else timer:resume() end
end

mp.register_event("file-loaded", function()
    local path = mp.get_property("path", "")
    local url = files.is_url(path)
    if not files.may_be_kept(path) then return end
    local length = mp.get_property_number("duration")
    -- A single picture is not something one watches.
    if not url and (not length or mp.get_property_native("current-tracks/video/image") and not mp.get_property("aid", "no"):match("%d")) then return end
    now = { path = files.full(path), title = url and files.own_title(path, mp.get_property("media-title")) or nil, length = length }
    history.save()
    if not mp.get_property_native("pause") then timer:resume() end
end)
mp.observe_property("pause", "bool", on_pause)
mp.register_event("playback-restart", function() if now then soon:kill(); soon:resume() end end)
mp.add_hook("on_unload", 50, function()
    timer:kill(); soon:kill()
    history.save()
    now, waits = nil, nil
end)

mp.add_hook("on_load", 50, function()
    history.back, waits = nil, nil
    if not settings.get("resume") or given and given ~= "none" then return end
    local e = history.find(files.full(mp.get_property("path", "")))
    if not e or not e.length then return end
    local at = not e.done and e.pos > 1 and not finished(e.pos, e.length) and ("%.3f"):format(e.pos) or "none"
    mp.set_property("file-local-options/start", at)
    if at ~= "none" and begun(e) then history.back = e.pos end
end)

return history
