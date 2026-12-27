--[[ Small pictures of videos, made by shrink.lua only while a page wants them: wide ones, and upright ones for folders.
Kept in saved/pictures as raw BGRA (what overlay-add reads), at most 200; the longest unused go first. ]]

local utils = require "mp.utils"
local bit = require "bit"
local store = require "store"
local shrink = require "shrink"
local pictures = { W = 384, H = 211, TALL_W = 288, TALL_H = 432 }

local MOST, AGAIN = 200, 20 * 3600
local index                 -- key -> { length, none = when it could not be made, used }
local dirty = {}            -- keys changed here
local keys, before = {}, {} -- path -> key, for this visit; and from all visits
local queue, busy = {}, nil

local INDEX = "pictures\\index.json"

local function load()
    if index then return end
    index = {}
    for k, e in pairs(store.read(INDEX) or {}) do
        if type(k) == "string" and k:match("^%x+$") and type(e) == "table" then
            index[k] = { length = tonumber(e.length), none = tonumber(e.none), used = tonumber(e.used) or 0 }
        end
    end
end

function pictures.hash(str)
    local a, b = 5381, 52711
    for i = 1, #str do
        local c = str:byte(i)
        a, b = bit.bxor(bit.tobit(a * 33), c), bit.bxor(bit.tobit(b * 31), c)
    end
    return bit.tohex(a) .. bit.tohex(b)
end
local hash = pictures.hash

local function key_of(path)
    if keys[path] == nil then
        local i = utils.file_info(path)
        keys[path] = i and i.is_file and hash(path:lower() .. "|" .. i.size .. "|" .. i.mtime) or false
        before[path] = keys[path]
    end
    return keys[path]
end
local function file_of(key) return store.path("pictures\\" .. key .. ".raw") end

-- Returns the picture's file (nil: not there yet or never), the video's length and whether it is still to come, and puts it on the list.
-- away: do not touch the video itself now, its drive is being asked. tall: the upright one.
function pictures.get(path, away, tall)
    load()
    local key = away and before[path] or not away and key_of(path)
    if not key then return end
    if tall then key = hash(key .. "tall") end
    local e = index[key]
    if e then
        e.used, dirty[key] = os.time(), true
        -- It may have been half copied then: try again another day.
        if e.none and os.time() - e.none < AGAIN then return nil, e.length end
        if not e.none and (e.seen or utils.file_info(file_of(key))) then e.seen = true; return file_of(key), e.length end
    end
    if away then return nil, nil, true end
    for _, q in ipairs(queue) do if q.key == key then q.wanted = true; return nil, nil, true end end
    if not (busy and busy.key == key) then queue[#queue + 1] = { key = key, path = path, wanted = true, tall = tall } end
    return nil, nil, true
end

-- Into the index as it is now: another window may have made pictures too.
local function save()
    if not index or not next(dirty) then return end
    local mine = dirty
    dirty = {}
    store.change(INDEX, function(all)
        for k in pairs(mine) do
            local e = index[k]
            if e then all[k] = { length = e.length, none = e.none, used = e.used } end
        end
        local order = {}
        for k, e in pairs(all) do
            if type(k) == "string" and k:match("^%x+$") and type(e) == "table" then order[#order + 1] = { k, tonumber(e.used) or 0 } else all[k] = nil end
        end
        table.sort(order, function(a, b) return a[2] > b[2] end)
        for i = MOST + 1, #order do
            local k = order[i][1]
            os.remove(file_of(k))
            all[k], index[k] = nil, nil
        end
        return all
    end)
end

local function step(done)
    if busy or #queue == 0 then
        if not busy then save() end
        return
    end
    if not select(2, store.folder("pictures")) then queue = {}; return end
    busy = table.remove(queue, 1)
    local job = busy
    job.source, job.out, job.start = job.path, file_of(job.key), "20%"
    job.w, job.h, job.round = pictures.W, pictures.H, 12.8
    if job.tall then job.w, job.h, job.round = pictures.TALL_W, pictures.TALL_H, 14.4 end
    function job.done(good, length, stopped)
        busy = nil
        if not stopped then
            index[job.key], dirty[job.key] = { length = length, none = not good and os.time() or nil, used = os.time() }, true
            done()
        end
        step(done)
    end
    shrink.add(job)
end

-- Called after each drawing: forget what is no longer on the screen, go on with the rest.
function pictures.work(done)
    for i = #queue, 1, -1 do
        if queue[i].wanted then queue[i].wanted = nil else table.remove(queue, i) end
    end
    if #queue > 0 then step(done) end
end

function pictures.stop()
    queue, keys = {}, {}
    if busy then shrink.stop(busy) end
    save()
end

return pictures
