--[[ TV show, movie or something else? For a Home that is sorted (Settings, off at first): what lies directly in the chosen folders.
From names only (title.lua). A folder has to be looked into for that (inside.lua): a few at once, a little at a time, only while the
pages are open. What was found stays in saved/kinds.json; a folder is looked into again only when its time of change is another one. ]]
local utils = require "mp.utils"
local store = require "store"
local inside = require "inside"
local drives = require "drives"
local title = require "title"
local folders = require "folders"
local hash = require "pictures".hash
local name = require "name"
local kinds = { version = 0 } -- version: another number when something was learnt

local FILE, MOST, HOUR, AHEAD = "kinds.json", 3000, 3600, 20
local IS = { show = true, movie = true, other = true }
local index
local dirty, checked = {}, {} -- by key; checked: the change time was looked at since the pages opened
local keys = {}
local queue, waiting, timer = {}, {}, nil
local tell, told = function() end, 0

local function key_of(path)
    keys[path] = keys[path] or hash(folders.key(path))
    return keys[path]
end

local function valid(data)
    local out = {}
    for k, e in pairs(type(data) == "table" and type(data.kinds) == "table" and data.kinds or {}) do
        if type(k) == "string" and k:match("^%x+$") and type(e) == "table" and IS[e.kind] then
            out[k] = { kind = e.kind, time = tonumber(e.time), own = e.own == true or nil, used = tonumber(e.used) or 0 }
        end
    end
    return out
end
local function load() index = index or valid(store.read(FILE)) end

local function save()
    if not next(dirty) then return end
    local mine = dirty
    dirty = {}
    store.change(FILE, function(data)
        local all, order = valid(data), {}
        for k in pairs(mine) do
            -- The owner's word in another window goes over what this one has only guessed.
            if all[k] and all[k].own and not (index[k] and index[k].own) then
                if not index[k] or index[k].kind ~= all[k].kind then kinds.version = kinds.version + 1 end
                index[k] = all[k]
            else all[k] = index[k] end
        end
        for k, e in pairs(all) do order[#order + 1] = { k, e.own and 1 or 0, e.used } end
        -- The owner's own word goes last.
        table.sort(order, function(a, b) if a[2] ~= b[2] then return a[2] > b[2] end return a[3] > b[3] end)
        -- What has no place in the file is known here until mpv closes: it may be on the page right now.
        for i = MOST + 1, #order do all[order[i][1]] = nil end
        return { kinds = all }
    end)
end

local function put(key, e)
    if not index[key] or index[key].kind ~= e.kind then kinds.version = kinds.version + 1 end
    index[key], dirty[key] = e, true
end

-- top: the chosen folder it lies in; its name may say what is in it.
local function guess(path, top, all)
    if all.videos == 0 then return "other" end
    -- "Season 1", directly in a chosen series folder
    if title.is_season(folders.name(path)) then return "show" end
    -- The length is not known: one video alone counts as a long one.
    local q, unnamed = title.of(path, top, all, 2 * HOUR)
    q = q or unnamed
    local own = q and (q.kind == "series" and "show" or (q.kind == "film" or q.year) and "movie") or nil
    local sure = own and (q.kind == "series" and q.sure or q.year ~= nil)
    return sure and own or title.holds(folders.name(top)) or own or "other"
end

local function work()
    timer = nil
    local stop = mp.get_time() + 0.004
    -- inside.lua gets some to look into at once: with one after the other, thousands of folders would take minutes.
    local i = 1
    while queue[i] and i <= AHEAD and mp.get_time() < stop do
        local job = queue[i]
        local key, over = key_of(job.path), true
        -- A drive that is gone or still asked: not again before it has news, or the pages open again.
        if drives.state(job.path, function() checked[key] = nil; tell() end) ~= "yes" then checked[key] = true
        else
            local info = utils.file_info(job.path)
            local e = index[key]
            if not info and not e then put(key, { kind = "other", used = 0 }) end
            if info and not (e and (e.own or e.time == info.mtime)) then
                local all = inside.of(job.path, function() end)
                if all and mp.get_time() - all.time < 60 then put(key, { kind = guess(job.path, job.top, all), time = all.videos > 0 and info.mtime or nil, used = os.time() })
                else over = false end
            end
            if over then checked[key] = true end
        end
        if over then
            waiting[key] = nil
            table.remove(queue, i)
        else i = i + 1 end
    end
    if #queue == 0 then save() end -- it may bring news from another window
    if told ~= kinds.version and (#queue == 0 or mp.get_time() - (kinds.at or 0) > 0.3) then
        told, kinds.at = kinds.version, mp.get_time()
        tell()
    end
    if queue[1] then timer = mp.add_timeout(0.02, work) end
end

-- "show", "movie" or "other"; nil: not known yet, done() is called when there is news. f: what files.list says of it.
function kinds.of(f, top, done)
    load()
    tell = done
    local key = key_of(f.path)
    local e = index[key]
    if not f.dir then
        if e and e.own then return e.kind end
        local one = name.parse(f.name)
        return one.episode and "show" or one.year and "movie" or title.holds(folders.name(top)) or "other"
    end
    if e and os.time() - e.used > 24 * HOUR then e.used = os.time(); dirty[key] = true end
    if not checked[key] and not waiting[key] and not (e and e.own) then
        waiting[key] = true
        queue[#queue + 1] = { path = f.path, top = top }
        timer = timer or mp.add_timeout(0.02, work)
    end
    return e and e.kind
end

-- The owner's own word, for good.
function kinds.choose(path, kind)
    load()
    put(key_of(path), { kind = kind, own = true, used = os.time() })
    save()
end

function kinds.stop()
    if timer then timer:kill(); timer = nil end
    queue, waiting, checked = {}, {}, {}
    if index then save() end
end

return kinds
