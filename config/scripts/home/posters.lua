--[[ Posters for folders. title.lua says what to ask for, sites.lua how, match.lua which answer is right.
One request at a time, only for folders that are on the screen now, never while the pages are closed or the switch is off.
Only the cleaned title goes out, and neither it nor an address goes to mpv's log.
Kept in saved/posters: raw BGRA pictures, at most 300, and index.json:
    folders  hash of the path  -> { url or nothing, own = chosen by the owner, asked = its key there, used }
    asked    hash of the title -> { state = "hit" | "none" | "fail", url, site, id, seasons, time, no = sites that did not know it }
    files    hash of the url   -> { used, none = when it was no good, fail = when it did not come }
    rest     site              -> not before this time ]]

local utils = require "mp.utils"
local store = require "store"
local settings = require "settings"
local files = require "files"
local drives = require "drives"
local pictures = require "pictures"
local shrink = require "shrink"
local inside = require "inside"
package.path = package.path .. ";" .. mp.command_native({ "expand-path", "~~/scripts/subtitles/?.lua" }) -- last: ours come first
local net = require "net"
local name = require "name"
local title = require "title"
local match = require "match"
local sites = require "sites"

local options = { poster_server = "" } -- only for the tests, and only 127.0.0.1
require("mp.options").read_options(options, "home")
if options.poster_server ~= "" then sites.use_test_server(options.poster_server) end

local posters = { W = pictures.TALL_W, H = pictures.TALL_H }
local MOST, MOST_NAMES = 300, 3000
local HOUR, MONTH = 3600, 30 * 24 * 3600
local BUSY = 5 -- seconds until a site that was too busy is asked again, twice at most
local AGENT = "mpvPosters/1.0"
local INDEX = "posters\\index.json"
local hash = pictures.hash

local index
local dirty = {}                -- { kind, key } changed here, by kind .. key
local queue = {}                -- { id, wanted, run = fn(finished), site }
local busy, cancel, timer       -- the one that runs now, how to stop it, when to go on
local last = {}                 -- site -> when it was asked last
local quiet = {}                -- site -> not before this time, because it did not answer; not for the owner's own search
local tell = function() end

-- Kept on the disk ---------------------------------------------------------------------------------

local KINDS = { "folders", "asked", "files", "rest" }
local function load()
    if index then return end
    index = { folders = {}, asked = {}, files = {}, rest = {} }
    local data = store.read(INDEX) or {}
    local function text(v) return type(v) == "string" and v or nil end
    local function each(kind, fn)
        if type(data[kind]) ~= "table" then return end
        for k, e in pairs(data[kind]) do if type(k) == "string" and k:match("^%x+$") and type(e) == "table" then index[kind][k] = fn(e) end end
    end
    each("folders", function(e) return { url = text(e.url), own = e.own == true or nil, asked = text(e.asked), used = tonumber(e.used) or 0 } end)
    each("files", function(e) return { used = tonumber(e.used) or 0, none = tonumber(e.none), fail = tonumber(e.fail) } end)
    each("asked", function(e)
        if e.state == "hit" and not text(e.url) or not ({ hit = 1, none = 1, fail = 1 })[e.state] then return nil end
        local out = { state = e.state, url = text(e.url), site = text(e.site), id = tonumber(e.id), time = tonumber(e.time) or 0, no = {} }
        for s, t in pairs(type(e.no) == "table" and e.no or {}) do out.no[s] = tonumber(t) end
        if type(e.seasons) == "table" then
            out.seasons = {}
            for n, u in pairs(e.seasons) do out.seasons[tostring(n)] = text(u) end
        end
        return out
    end)
    for s, t in pairs(type(data.rest) == "table" and data.rest or {}) do
        if sites[s] and tonumber(t) then index.rest[s] = math.min(tonumber(t), os.time() + HOUR) end
    end
end

local function changed(kind, key) dirty[kind .. key] = { kind, key } end
local function set(kind, key, value) index[kind][key] = value; changed(kind, key) end
local function file_of(key) return store.path("posters\\" .. key .. ".raw") end

-- Into the index as it is now: another window may have found posters too.
local function save()
    if not index or not next(dirty) then return end
    local mine = dirty
    dirty = {}
    store.change(INDEX, function(all)
        for _, kind in ipairs(KINDS) do
            -- Copied: mpv would write what was once an empty list as a list again, without its names.
            local new = {}
            for k, e in pairs(type(all[kind]) == "table" and all[kind] or {}) do new[k] = e end
            all[kind] = new
        end
        for _, d in pairs(mine) do all[d[1]][d[2]] = index[d[1]][d[2]] end
        local function prune(kind, most, gone)
            local order = {}
            for k, e in pairs(all[kind]) do
                if type(k) == "string" and k:match("^%x+$") and type(e) == "table" then order[#order + 1] = { k, tonumber(e.used) or tonumber(e.time) or 0 } else all[kind][k] = nil end
            end
            table.sort(order, function(a, b) return a[2] > b[2] end)
            for i = most + 1, #order do
                local k = order[i][1]
                gone(k)
                all[kind][k], index[kind][k] = nil, nil
            end
        end
        prune("files", MOST, function(k) os.remove(file_of(k)) end)
        prune("folders", MOST_NAMES, function() end)
        prune("asked", MOST_NAMES, function() end)
        return all
    end)
end

-- One at a time --------------------------------------------------------------------------------------

local work
local function add(job)
    if busy and busy.id == job.id then return end
    for _, q in ipairs(queue) do if q.id == job.id then q.wanted = true; return end end
    job.wanted = true
    queue[#queue + 1] = job
end

-- Seconds until a job may run. The pause between questions does not count for pictures.
local function free_at(job)
    local site = job.site()
    if not site then return 0 end
    local wait = job.is_picture and 0 or (last[site] or -1e9) + sites[site].pause - mp.get_time()
    return math.max(wait, (index.rest[site] or 0) - os.time(), not job.asked_for and (quiet[site] or 0) - mp.get_time() or 0)
end

function work()
    if timer then timer:kill(); timer = nil end
    if busy then return end
    if #queue == 0 then return save() end
    if not settings.get("posters") then queue = {}; return end
    local soon
    for i, job in ipairs(queue) do
        local wait = free_at(job)
        if wait <= 0 then
            table.remove(queue, i)
            busy = job
            job.run(function()
                if busy ~= job then return end
                busy, cancel = nil, nil
                work()
            end)
            return
        end
        soon = math.min(soon or wait, wait)
    end
    timer = mp.add_timeout(soon + 0.01, function() timer = nil; work() end)
end

-- done(answer), or done(nil, true) when the site wants a pause and has to be asked again after it.
local function request(site, what, done)
    what.agent, what.hosts = AGENT, sites[site].hosts
    local over = false
    local stop = net.request(what, function(answer)
        over = true
        if answer.status then quiet[site] = nil end
        if answer.status == 429 then
            set("rest", site, os.time() + math.max(1, math.min(answer.retry or 60, HOUR)))
            return done(nil, true)
        end
        -- Without the internet not every folder has to find that out.
        if answer.err == "offline" or answer.err == "slow" then quiet[site] = mp.get_time() + 60 end
        done(answer)
    end)
    if not over then cancel = stop end
end
local function ask_json(site, what, done)
    what.most = 2 * 1024 * 1024
    last[site] = mp.get_time()
    request(site, what, function(answer, again)
        local data = answer and answer.status == 200 and utils.parse_json(answer.body)
        if type(data) ~= "table" then return done(nil, again) end
        if not data.error and not data.errors then return done(data) end
        -- Wikipedia says with a 200 that it is too busy to search.
        set("rest", site, os.time() + BUSY)
        done(nil, "busy")
    end)
end

-- Which poster --------------------------------------------------------------------------------------

local function order(q)
    if q.anime then return q.kind == "film" and { "anilist", "wikipedia" } or q.kind == "any" and { "anilist", "tvmaze", "wikipedia" } or { "anilist", "tvmaze" } end
    if q.kind == "film" then return { "wikipedia", "anilist" } end
    if q.kind == "any" then return { "tvmaze", "wikipedia", "anilist" } end
    return { "tvmaze", "anilist" }
end
local function key_of(q)
    return hash(table.concat({ match.plain(q.title), q.year or "", q.kind, q.anime and "anime" or "" }, "|"))
end

-- Asks one site after the other until one knows it. Each question is a job of its own, so that others get their turn.
local function find(q, key)
    local job = { id = "ask" .. key, list = order(q), at = 1 }
    local a = index.asked[key]
    local no, picks = {}, {}
    for s, t in pairs(a and a.no or {}) do if os.time() - t < MONTH then no[s] = t end end
    local seasons = a and a.state == "hit" and a or nil -- known already, only the season is not
    if not seasons then while no[job.list[job.at]] do job.at = job.at + 1 end end
    function job.site() return seasons and "tvmaze" or job.list[job.at] end

    local function over(finished, state, hit)
        hit = hit or {}
        set("asked", key, { state = state, url = hit.url, site = hit.site, id = hit.id, seasons = hit.seasons, time = os.time(), no = no })
        finished()
        tell()
    end
    local function again(finished)
        table.insert(queue, job)
        finished()
    end

    local decide
    function job.run(finished)
        if not job.site() then return over(finished, "none") end
        local site = job.site()
        if seasons then
            return ask_json(site, sites.tvmaze.seasons_request(seasons.id), function(data, pause)
                if pause then return again(finished) end
                -- No answer: the poster of the whole series will do.
                seasons.seasons = data and sites.tvmaze.read_seasons(data) or {}
                over(finished, "hit", seasons)
            end)
        end
        local named = site == "tvmaze" and job.named -- its other names are still to be asked
        ask_json(site, named and sites.tvmaze.names_request(named.id) or sites[site].request(q), function(data, pause)
            if pause == "busy" then job.busy = (job.busy or 0) + 1 end
            if pause and (job.busy or 0) < 3 then return again(finished) end
            if not data then return over(finished, "fail") end
            if named then
                for _, n in ipairs(sites.tvmaze.read_names(data)) do named.titles[#named.titles + 1] = n end
                return decide(finished, site, { named })
            end
            local list = sites[site].read(data)
            if site == "tvmaze" and list[1] and list[1].id and match.strange(q, list[1]) and not match.choose(q, list, q.count) then
                job.named = list[1]
                return again(finished)
            end
            decide(finished, site, list)
        end)
    end

    function decide(finished, site, list)
        local one, unsure = match.choose(q, list, q.count)
        -- Any word is the name of some series that nobody knows.
        if one and not q.sure and one.weight and one.weight < match.KNOWN then one, unsure = nil, q.kind ~= "any" end
        if one and not one.url then one, unsure = nil, true end
        if unsure then return over(finished, "none") end
        if one then
            if site == "anilist" then
                one.seasons = {}
                for n = 2, 9 do one.seasons[tostring(n)] = (match.season(q, list, n) or {}).url end
            end
            picks[#picks + 1] = one
        else
            no[site] = os.time()
        end
        -- A film and a series of the same name: only when there is one of them.
        local both = q.kind == "any" and not q.anime and site == "tvmaze"
        if #picks > 1 then return over(finished, "none") end
        if #picks == 1 and not both then
            if q.season and one == picks[1] and site == "tvmaze" then
                seasons = one
                return again(finished)
            end
            return over(finished, "hit", picks[1])
        end
        job.at = job.at + 1
        while no[job.list[job.at]] do job.at = job.at + 1 end
        if not job.list[job.at] then return over(finished, picks[1] and "hit" or "none", picks[1]) end
        again(finished)
    end
    add(job)
end

-- The picture ----------------------------------------------------------------------------------------

local function host_site(url)
    for _, s in ipairs { "tvmaze", "anilist", "wikipedia" } do
        if sites[s].hosts[(url:match("^%a+://([^/?#]+)") or ""):lower()] then return s end
    end
end
local function is_picture(data) return data:sub(1, 3) == "\255\216\255" or data:sub(1, 8) == "\137PNG\r\n\26\n" end

local function fetch(url, key)
    local site = host_site(url)
    local job = { id = "file" .. key, is_picture = true, site = function() return site end }
    local function over(finished, entry)
        entry.used = os.time()
        set("files", key, entry)
        finished()
        tell()
    end
    function job.run(finished)
        if not site then return over(finished, { none = os.time() }) end
        local dir, there = store.folder("posters")
        if not there then return over(finished, { fail = os.time() }) end
        request(site, { url = url, most = 8 * 1024 * 1024 }, function(answer, pause)
            if pause then table.insert(queue, job); return finished() end
            if answer.status ~= 200 and (answer.err ~= "blocked" and answer.err ~= "big" and answer.status ~= 404) then return over(finished, { fail = os.time() }) end
            if answer.status ~= 200 or not is_picture(answer.body) then return over(finished, { none = os.time() }) end
            local source = store.new(dir .. "\\" .. key) .. ".img"
            local f = io.open(source, "wb")
            local fine = f and f:write(answer.body)
            fine = f and f:close() and fine
            if not fine then os.remove(source); return over(finished, { fail = os.time() }) end
            local made = { source = source, out = file_of(key), w = posters.W, h = posters.H, round = 14.4,
                -- Upright: no cover of a record, no photo.
                fits = function(w, h) return w and h and h > w * 1.15 and h < w * 2 end }
            function made.done(good, _, stopped)
                os.remove(source)
                if stopped then return finished() end
                over(finished, { none = not good and os.time() or nil })
            end
            cancel = function() shrink.stop(made) end
            shrink.add(made)
        end)
    end
    add(job)
end

-- The file for an address; or nil and whether it will never come. It is fetched when it is not there.
function posters.file(url)
    load()
    local key = hash(url)
    local e = index.files[key]
    if e then
        if e.none and os.time() - e.none < MONTH or e.fail and os.time() - e.fail < HOUR then return nil, true end
        if not e.none and not e.fail and (e.seen or utils.file_info(file_of(key))) then
            e.seen = true
            if os.time() - e.used > HOUR then e.used = os.time(); changed("files", key) end
            return file_of(key)
        end
    end
    fetch(url, key)
end

-- For the cards ----------------------------------------------------------------------------------------

local paths, queries = {}, {}
local function folder_key(path)
    paths[path] = paths[path] or hash(path:lower())
    return paths[path]
end

-- The names of a chosen folder's subfolders: whether "Season 1" in it is one of its seasons.
local above = {}
function posters.above(top)
    if above[top] then return above[top] end
    local names = {}
    if drives.state(top) ~= "yes" then return names end
    for _, e in ipairs(files.list(top) or {}) do if e.dir then names[#names + 1] = e.name end end
    above[top] = names
    return names
end

-- What lies in the folder above a season. Its own card has looked into it already; if not, there is news in a moment.
function posters.around(dir) return inside.of(dir, function() tell() end) end

local function query(path, all, length, pending)
    local known = queries[path]
    if not known or known.q == "wait" or known.all ~= all or known.length ~= length or known.pending ~= pending then
        known = { all = all, length = length, pending = pending, q = title.of(path, settings.top(path) or "", all, length, pending, posters.above, posters.around) }
        if type(known.q) == "table" then known.q.count, known.key = all.videos, key_of(known.q) end
        queries[path] = known
    end
    return known.q, known.key
end

-- The poster's file, or nil: then the picture of its video is shown.
function posters.get(path)
    if not settings.get("posters") then return nil end
    load()
    local e = index.folders[folder_key(path)]
    if not e then return nil end
    if os.time() - e.used > HOUR then e.used = os.time(); changed("folders", folder_key(path)) end
    return e.url and posters.file(e.url) or nil
end

-- Puts a folder without a poster on the list. all: see inside.lua; length, pending: of its first video.
function posters.want(path, all, length, pending)
    if not settings.get("posters") then return end
    load()
    local here = folder_key(path)
    if index.folders[here] then return end
    local q, key = query(path, all, length, pending)
    if type(q) ~= "table" then return end
    local a = index.asked[key]
    if a and a.state == "hit" then
        if q.season and a.site == "tvmaze" and not a.seasons then return find(q, key) end
        set("folders", here, { url = q.season and a.seasons and a.seasons[tostring(q.season)] or a.url, asked = key, used = os.time() })
        return tell()
    end
    if a and os.time() - a.time < (a.state == "none" and MONTH or HOUR) then return end
    find(q, key)
end

-- Called after each drawing: forget what is no longer on the screen, go on with the rest.
function posters.work(done)
    tell = done
    if #queue == 0 then return end
    for i = #queue, 1, -1 do
        if queue[i].wanted then queue[i].wanted = nil else table.remove(queue, i) end
    end
    work()
end

function posters.stop()
    queue, queries, above = {}, {}, {}
    if timer then timer:kill(); timer = nil end
    local stop = cancel
    busy, cancel = nil, nil
    if stop then stop() end
    save()
end

-- For the choosing page ----------------------------------------------------------------------------------

function posters.on() return settings.get("posters") end

-- What stands in the search field first, and whether it may be asked without the owner's word: "Family" and "Movies" may not, nor a name that
-- may be a person's. all: what inside.lua found; a folder that has its poster already was not asked for since the pages opened.
function posters.title(path, all)
    local top = settings.top(path) or ""
    local q = queries[path] and queries[path].q
    if type(q) ~= "table" then q = all and title.of(path, top, all, nil, nil, posters.above, posters.around) end
    if type(q) == "table" then return q.title, true end
    return title.text(path, top, posters.above), false
end

-- Asks all three. fn(list, failed) when they have answered: candidates, the best first.
function posters.search(path, text, fn)
    load()
    local known = queries[path] and queries[path].q
    local q = name.parse(text)
    q = { title = q.title ~= "" and q.title or text, year = q.year, kind = "any" }
    local list, found, failed = order(type(known) == "table" and { kind = known.kind, anime = known.anime } or q), {}, false
    for _, s in ipairs { "tvmaze", "anilist", "wikipedia" } do
        local there = false
        for _, l in ipairs(list) do there = there or l == s end
        if not there then list[#list + 1] = s end
    end
    local at = 1
    local job = { id = "search", asked_for = true }
    function job.site()
        -- One that wants a longer pause is left out.
        while list[at] and (index.rest[list[at]] or 0) - os.time() > 5 do at, failed = at + 1, true end
        return list[at]
    end
    local function over(finished)
        finished()
        fn({ unpack(found, 1, 6) }, failed)
        tell()
    end
    function job.run(finished)
        local site = job.site()
        if not site then return over(finished) end
        ask_json(site, sites[site].request(q), function(data, pause)
            if pause or not data then failed = true end
            for i, c in ipairs(data and sites[site].read(data) or {}) do
                if c.url then
                    c.label = sites[site].label
                    local how = match.same(q, c)
                    -- The same name first, then what each site thought best.
                    c.order = (how == "exact" and 0 or how and 100 or 200) + i * 4 + at
                    found[#found + 1] = c
                end
            end
            table.sort(found, function(a, b) return a.order < b.order end)
            at = at + 1
            if not job.site() then return over(finished) end
            table.insert(queue, 1, job)
            finished()
        end)
    end
    for i = #queue, 1, -1 do if queue[i].id == "search" then table.remove(queue, i) end end
    if busy and busy.id == "search" then
        local stop = cancel
        busy, cancel = nil, nil
        stop()
    end
    queue[#queue + 1] = job
    -- Drawing keeps it, as long as its page is open.
    function posters.searching() job.wanted = true end
end
function posters.searching() end

local function asked_key(path)
    local known = queries[path]
    return known and known.key or (index.folders[folder_key(path)] or {}).asked
end

-- The owner's own word, for good. url: nil for no poster.
function posters.choose(path, url)
    load()
    set("folders", folder_key(path), { url = url, own = true, asked = asked_key(path), used = os.time() })
    save()
end

-- As if it had never been asked.
function posters.again(path)
    load()
    local e, key = index.folders[folder_key(path)], asked_key(path)
    if e and e.url then set("files", hash(e.url), nil) end
    set("folders", folder_key(path), nil)
    if key then set("asked", key, nil) end
    quiet = {}
    save()
end

return posters
