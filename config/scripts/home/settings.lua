--[[ The settings page's values. Only what the owner touched is saved and put on top of mpv.conf;
everything else is read from mpv, so mpv.conf stays in charge of it. ]]

local store = require "store"
local languages = require "languages"
local ready = require "ready"
local folders = require "folders"
local settings = {}

local FILE = "settings.json"
local saved

local function names(v)
    if type(v) ~= "table" then return nil end
    local out = {}
    for _, n in ipairs(v) do if type(n) == "string" and languages.codes(n) then out[#out + 1] = n end end
    return out
end
local function switch(v) if type(v) == "boolean" then return v end end
local function between(lo, hi) return function(v) v = tonumber(v); if v and v >= lo and v <= hi then return v end end end
local function map(v)
    if type(v) ~= "table" then return nil end
    local out = {}
    for k, s in pairs(v) do if type(k) == "string" and type(s) == "string" then out[k] = s end end
    return out
end
-- What a damaged or hand-made file may contain.
local GOOD = { sound = names, subs = names, posters = switch, resume = switch, next = switch, hold = between(0.25, 8), opening = between(5, 300),
    sub_size = between(10, 150), hwdec = switch, keys = map, advanced = switch, sorted = switch }

local function input_conf()
    local file = mp.get_property("input-conf")
    local f = io.open(mp.command_native({ "expand-path", file ~= "" and file or "~~/input.conf" }), "r")
    local text = f and f:read("*a") or ""
    if f then f:close() end
    return text
end
local input = input_conf()

-- "UP seek 85" in input.conf: a jump of 75 to 100 seconds is meant for the opening. How many, and the keys that do it.
local function opening(text)
    local seconds, keys = nil, {}
    for line in text:gmatch("[^\r\n]+") do
        local key, n = line:gsub("%s+#.*$", ""):gsub("%f[%S]no%-osd%s+", ""):match("^%s*([^#%s]%S*)%s+seek%s+%+?([%d.]+)%s*$")
        n = tonumber(n)
        if n and n >= 75 and n <= 100 and (not seconds or n == seconds) then seconds, keys[#keys + 1] = n, key end
    end
    return seconds, keys
end
local own_opening
own_opening, settings.opening_keys = opening(input)

-- "MBTN_RIGHT no-osd set speed 2; set pause no #event: press" in input.conf
local function held(text)
    for line in text:gmatch("[^\r\n]+") do
        local speed = line:match("^%s*MBTN_RIGHT%s.*set speed ([%d.]+).*#%s*event:%s*press")
        if speed then return tonumber(speed) end
    end
    return 2
end

-- Before anything is put on top: mpv.conf's own word.
local first = {
    sound = languages.names(mp.get_property("alang")), subs = languages.names(mp.get_property("slang")),
    resume = mp.get_property_native("resume-playback"), next = true, posters = true, hold = held(input), opening = own_opening or 85,
    sub_size = mp.get_property_number("sub-font-size"), hwdec = mp.get_property("hwdec") ~= "no", keys = {}, advanced = false, sorted = false,
}

local function load(data)
    saved = {}
    for k, check in pairs(GOOD) do if data[k] ~= nil then saved[k] = check(data[k]) end end
    saved.folders = folders.read(data)
end
local now = store.read(FILE)
load(now or {})

function settings.get(k)
    if k == "folder" then return saved.folders[1] end
    if saved[k] ~= nil then return saved[k] end
    return first[k]
end

-- The first track of the first language that this video has.
local function choose(kind, wanted)
    for _, name in ipairs(wanted) do
        for _, t in ipairs(mp.get_property_native("track-list") or {}) do
            if t.type == kind and languages.name(t.lang) == name then return t.id end
        end
    end
end

local fresh = {} -- a track chosen here must not stick to the next video by its number
local function tracks(kind, id, option, wanted, live)
    mp.set_property(option, languages.option(wanted))
    if kind == "sub" then mp.set_property("subs-fallback", "yes") end -- a subtitle that does not tell its language still shows
    if live and not mp.get_property_native("idle-active") then
        local t = choose(kind, wanted)
        if t then mp.set_property_number(id, t); fresh[id] = true end
    else
        mp.set_property(id, "auto") -- "sid=1" in mpv.conf would take the first one, whatever its language
    end
end
mp.add_hook("on_load", 60, function()
    for id in pairs(fresh) do mp.set_property(id, "auto"); fresh[id] = nil end
end)

-- A message for another script, as soon as it is there.
function settings.tell(...)
    local message = { "script-message-to", ... }
    ready(function() mp.commandv(unpack(message)) end)
end

local APPLY = {
    sound = function(v, live) tracks("audio", "aid", "alang", v, live) end,
    subs = function(v, live) tracks("sub", "sid", "slang", v, live) end,
    resume = function(v)
        mp.set_property_native("resume-playback", v)
        mp.set_property_native("save-position-on-quit", v)
    end,
    sub_size = function(v) mp.set_property_number("sub-font-size", v) end,
    hwdec = function(v) mp.set_property("hwdec", v and "auto-safe" or "no") end,
    hold = function(v)
        settings.tell("inputevent", "bind", "MBTN_RIGHT", ('{"press":"no-osd set speed %g; set pause no"}'):format(v))
    end,
}

local function apply() for k, fn in pairs(APPLY) do if saved[k] ~= nil then fn(saved[k], false) end end end
apply()
if not now then
    store.when_open(FILE, function(data)
        load(data)
        apply()
        if settings.late then settings.late() end
    end)
end

-- For now only: settings.set() has to follow.
function settings.put(k, v) saved[k] = v end

-- Returns false when it cannot be saved (the setting still works until mpv closes).
function settings.set(k, v)
    local _, fine = store.change(FILE, function(data) data[k] = v; return data end)
    saved[k] = v
    if APPLY[k] and v ~= nil then APPLY[k](v, true) end
    return fine
end

-- fn(list) returns the new list of chosen folders; it may be called again with what another window has saved meanwhile.
-- The first one is also kept as `folder`, for a version before this one.
local function change_folders(fn)
    local list
    local _, fine = store.change(FILE, function(data)
        list = fn(folders.read(data))
        data.folders, data.folder = list[1] and list or nil, list[1]
        return data
    end)
    saved.folders = list or fn(saved.folders)
    return fine
end
-- Returns whether it was saved, or nil and why not: "there" or "full".
function settings.add_folder(path)
    if folders.at(saved.folders, path) then return nil, "there" end
    if #saved.folders >= folders.MOST then return nil, "full" end
    local why
    local fine = change_folders(function(list)
        why = folders.at(list, path) and "there" or #list >= folders.MOST and "full" or nil -- another window may have added some
        if not why then list[#list + 1] = path end
        return list
    end)
    if why then return nil, why end
    return fine
end
-- Only the list changes, nothing on the disk.
function settings.remove_folder(path)
    return change_folders(function(list)
        local at = folders.at(list, path)
        if at then table.remove(list, at) end
        return list
    end)
end
-- by: -1 up, 1 down.
function settings.move_folder(path, by)
    return change_folders(function(list)
        local at = folders.at(list, path)
        if at and list[at + by] then list[at], list[at + by] = list[at + by], list[at] end
        return list
    end)
end
-- Another folder in place of the first one.
function settings.replace_folder(path)
    return change_folders(function(list)
        local at = folders.at(list, path)
        if at then table.remove(list, at) end
        if at ~= 1 then table.remove(list, 1) end
        table.insert(list, 1, path)
        return list
    end)
end
function settings.top(path) return folders.top(saved.folders, path) end

-- changes: action -> new key, "" for none, false for the first one again. Another window may have changed others meanwhile.
function settings.set_keys(changes)
    local function merge(all)
        for id, key in pairs(changes) do
            all[id] = key or nil
            for other, k in pairs(all) do if key and key ~= "" and k == key and other ~= id then all[other] = "" end end
        end
        return all
    end
    local data, fine = store.change(FILE, function(data) data.keys = merge(map(data.keys) or {}); return data end)
    saved.keys = data and map(data.keys) or merge(saved.keys or {})
    return fine
end

return settings
