-- Home, History, My folder, Settings and Keys: one panel over the whole window with the list at the left.
local ui = require "ui"
local files = require "files"
local history = require "history"
local settings = require "settings"
local pictures = require "pictures"
local posters = require "posters"
local drives = require "drives"
local inside = require "inside"
local store = require "store"
local folders = require "folders"
local popups = require "popup"
local title = require "title"
local kinds_of = require "kinds"

local pages = { name = "home" }
local GREY, DIM = "a3a4ab", "6b6c73"
local GAP = 16
-- Videos are wide cards, folders upright ones. least: how narrow a card may be; ratio: height to width of its picture.
local WIDE, TALL = { least = 220, ratio = 132 / 240.5 }, { least = 140, ratio = 1.5 }
local TEXT, BETWEEN = 46.5, 24 -- below a picture, and from one row to the next
local NAV = { { "home", "Home", "home" }, { "history", "History", "hist" }, { "folder", "My folder", "folder" }, { "settings", "Settings", "gear" }, { "keys", "Keys", "key" } }

local panel
local place                -- the folder shown on My folder; nil: the chosen one, or all of them when there are several
local heights = {}         -- how high a folder's part of Home was, for those not on the screen
local seen = {}            -- what was read from the disk while the pages are open
local last = {}            -- the same from earlier: shown while a drive is asked again
local back_to              -- after a video: { path = its card is to be marked, from = its id began like that, place = ... }
local wanted               -- a video that was clicked and whose drive has not answered yet
local bad = {}             -- what could not be drawn: left out until the pages open again
local draw_page = {}

-- Home sorted into groups (Settings)
local GROUPS = { { "show", "TV shows", "No TV shows here." }, { "movie", "Movies", "No movies here." }, { "other", "Other", "Nothing else here." } }
-- "?show": a group in place of a folder. No path begins like that.
local function group_of(dir)
    for _, g in ipairs(GROUPS) do if dir == "?" .. g[1] then return g end end
end
local function is_sorted() return settings.get("sorted") and settings.get("folder") ~= nil end

local function cached(key, fn)
    if seen[key] == nil then
        local v = fn()
        seen[key] = v == nil and false or v
    end
    return seen[key]
end
local answered
-- What fn finds at a path; or "wait" while its drive has not answered yet.
local function look(key, path, fn)
    if seen[key] ~= nil then return seen[key] end
    local says, asking = drives.state(path, answered)
    if says == "wait" then return says end
    if asking then
        if says == "yes" and last[key] == nil then return "wait" end
        return says == "yes" and last[key]
    end
    seen[key] = says == "yes" and fn() or false
    last[key] = seen[key]
    return seen[key]
end
local function there(path)
    if files.is_url(path) then return true end
    return look("there:" .. path, path, function() return files.there(path) end)
end
local function without_bad(list)
    if not list or not next(bad) then return list end
    local out = {}
    for _, e in ipairs(list) do if not bad[e.path] then out[#out + 1] = e end end
    return out
end
-- A list, false when the folder is not there, or "wait".
local function listing(dir)
    return look("list:" .. dir, dir, function() return without_bad(files.list(dir)) end)
end

-- Draws one entry. When that fails it is taken back, written to the log and left out from then on.
local function try(p, path, fn, ...)
    local out, hits, shots, clip, list = #p.out, #p.hits, #p.shots, p.clip, p.list
    local fine, err = pcall(fn, ...)
    if fine then return err end
    mp.msg.error("Left out: " .. files.name(path or "?") .. ": " .. tostring(err))
    for _, t in ipairs { { p.out, out }, { p.hits, hits }, { p.shots, shots } } do
        for i = #t[1], t[2] + 1, -1 do t[1][i] = nil end
    end
    p.clip, p.list = clip, list
    bad[path or ""], seen = true, {}
    p:redraw()
end

-- pages.play(path, sure, from): from = the page that a card was opened on; nil: not from a card.
-- main.lua fills these in.
pages.play, pages.leave, pages.back = nil, nil, nil
-- A video waits behind the page.
function pages.over_video() return not mp.get_property_native("idle-active") end

function pages.place() return place end
function pages.go(name, dir)
    pages.name, place = name, dir
    seen, wanted, back_to = {}, nil, nil
    if name == "keys" then require("keys").refresh() end
    history.reload()
    if name == "home" or name == "history" then panel.tops[name] = 0 end
    if dir or name == "folder" then panel.tops.folder = 0 end
    panel.start, panel.popup = "^" .. name .. ":", nil
    -- Home begins on the last video: Enter goes on with it.
    panel.hot = name == "home" and "home:go1" or nil
    panel:open()
    panel:redraw()
end

-- Where a file dialog begins: in the chosen folder that is on the page, else in the first one.
local function start_dir() return pages.name == "folder" and place and settings.top(place) or settings.get("folder") end
-- Where a card was opened, and back there after the video. path: the one that played last.
local function where()
    local hit = panel.hot or ""
    return { name = pages.name, place = place, tops = { home = panel.tops.home, history = panel.tops.history, folder = panel.tops.folder }, card = hit, from = hit:match("^(.-)%d+$") or "" }
end
function pages.go_back(from)
    if from.place and not settings.top(from.place) and not (group_of(from.place) and is_sorted()) then return pages.go("home") end
    pages.go(from.name, from.place)
    for id, top in pairs(from.tops) do panel.tops[id] = top end
    panel.hot = from.card
    back_to = { path = files.is_url(from.path) and from.path or folders.key(from.path), from = from.from, folder = from.name == "folder" }
end
local function is_back(path) return back_to and back_to.path == (files.is_url(path) and path or folders.key(path)) end
-- Marks a card of a long list, which may not be on the screen: item i at y, h high, in a view of that height.
local function mark(id, list, y, h, view)
    local top = panel.tops[list] or 0
    if y < top then top = y elseif y + h > top + view then top = y + h - view + 4 end
    panel.tops[list], panel.hot, panel.by_mouse, back_to = top, id, false, nil
end

local function open_file()
    files.ask("video", start_dir(), ui.guard(function(path) pages.play(path) end))
end
local function choose_folder()
    files.ask("folder", start_dir(), ui.guard(function(path)
        pages.kept(settings.replace_folder(path))
        pages.go(pages.name == "settings" and "settings" or "folder")
    end))
end
-- A folder more. The page stays: Settings, or the folders side by side.
local function add_folder()
    files.ask("folder", start_dir(), ui.guard(function(path)
        local fine, why = settings.add_folder(path)
        if why then return panel:note(why == "there" and "“" .. folders.name(path) .. "” is on Home already." or ("Home shows at most %d folders."):format(folders.MOST)) end
        if pages.name ~= "settings" then pages.go("folder") end
        pages.kept(fine)
    end))
end
function pages.remove_folder(path)
    local fine = settings.remove_folder(path)
    if pages.name == "folder" and place then pages.go("folder") else pages.stay() end
    panel:note("“" .. folders.name(path) .. "” is only taken off Home. Nothing is deleted.")
    pages.kept(fine)
end
pages.open_file, pages.choose_folder, pages.add_folder = open_file, choose_folder, add_folder

-- Said once on each page.
function pages.unsaved()
    if store.complain(pages.name) then panel:note("Changes can't be saved here: the disk is full, or mpv may not write to its folder.") end
end
store.failed = function() panel:redraw() end
function pages.kept(fine)
    if not fine then pages.unsaved() end
    panel:redraw()
end
function pages.keep(key, value) pages.kept(settings.set(key, value)) end

-- For a value that goes on in steps while a button is held: it counts at once and is saved once, when the steps have stopped.
local waiting
local function save_now()
    if not waiting then return end
    local key, value = waiting.key, waiting.value
    waiting.timer:kill()
    waiting = nil
    pages.keep(key, value)
end
function pages.keep_soon(key, value)
    if waiting and waiting.key ~= key then save_now() end
    if waiting then waiting.timer:kill() end
    settings.put(key, value)
    waiting = { key = key, value = value, timer = mp.add_timeout(0.4, save_now) }
    panel:redraw()
end
mp.register_event("shutdown", save_now)

-- Home sorted into groups (Settings) ----------------------------------------------------------------

-- What lies directly in the chosen folders: show, movie, other = lists like files.list; left: how many are not known yet; away: folders not there.
local function groups()
    local now = seen.groups
    if now and now.version == kinds_of.version then return now end
    local list = settings.get("folders")
    now = { version = kinds_of.version, left = 0, away = {} }
    local by_name, names, twice = {}, { {}, {} }, {}
    for _, top in ipairs(list) do
        local all = listing(top)
        if all == "wait" then now.left = now.left + 1 elseif not all then now.away[#now.away + 1] = top end
        for _, f in ipairs(type(all) == "table" and all or {}) do
            local key = folders.key(f.path)
            -- One folder may lie in another one that is chosen too.
            if not twice[key] and not (f.dir and folders.at(list, f.path)) then
                twice[key] = true
                local kind = kinds_of.of(f, top, function() seen.groups = nil; panel:redraw() end)
                if not kind then now.left = now.left + 1 else
                    local n = names[f.dir and 1 or 2]
                    if not by_name[f.name] then by_name[f.name] = {} end
                    if not n[f.name] then n[f.name] = true; n[#n + 1] = f.name end
                    table.insert(by_name[f.name], { f, kind })
                end
            end
        end
    end
    for _, g in ipairs(GROUPS) do now[g[1]] = {} end
    for i, n in ipairs(names) do
        for _, s in ipairs(files.sort(n)) do
            for _, e in ipairs(by_name[s]) do if (e[1].dir and 1 or 2) == i then table.insert(now[e[2]], e[1]) end end
        end
    end
    seen.groups = now
    return now
end

-- Cards ------------------------------------------------------------------------------------------

local function gone_note(p, name) p:note("“" .. name .. "” is not there any more, or its drive is not connected.") end

-- sure: to go on where it was left, without asking.
local function open_video(p, path, name, sure)
    seen["there:" .. path], wanted = nil, nil
    local from = where()
    if files.is_url(path) then return pages.play(path, sure, from) end
    local says, asking = drives.state(path, answered)
    if says == "no" and not asking then drives.again(path); asking = true end
    -- Asked again, but it answered a while ago: mpv itself says so if the video is gone.
    if says == "yes" and (asking or files.there(path)) then return pages.play(path, sure, from) end
    if says == "yes" then return gone_note(p, name) end
    wanted = { path = path, name = name, sure = sure, from = from }
    drives.state(path, answered)
    p:note("Waiting for the drive of “" .. name .. "”. It opens as soon as the drive answers.")
end

answered = ui.guard(function()
    if not panel.opened then return end
    seen = {}
    panel:redraw()
    if not wanted then return end
    local says, asking = drives.state(wanted.path, answered)
    local w = wanted
    if says ~= "yes" and asking then return end
    wanted = nil
    if says == "yes" and files.there(w.path) then pages.play(w.path, w.sure, w.from) else gone_note(panel, w.name) end
end)

-- Returns the length of the video, and whether that is still to come.
local function picture(p, path, x, y, w, h, show, tall)
    local _, asking = drives.state(path)
    local file, length, pending = pictures.get(path, asking, tall)
    if file then p:picture(file, tall and pictures.TALL_W or pictures.W, tall and pictures.TALL_H or pictures.H, x, y, w, h, show) end
    return length, pending
end

-- A folder shows its poster, or the picture of its first video until there is one. item.poster: this one (choosing).
local function folder_picture(p, item, x, y, w, h)
    local poster
    if item.poster then poster = posters.file(item.poster) else poster = posters.get(item.path) end
    if poster then return p:picture(poster, posters.W, posters.H, x, y, w, h) end
    if not item.picture then return end
    local length, pending = picture(p, item.picture, x, y, w, h, nil, true)
    posters.want(item.path, item.inside, length, pending)
end

local function card(p, id, x, y, w, item)
    local h = w * (item.dir and TALL or WIDE).ratio
    local first = p.list and p.list.y or 0
    local visible = y < first + (p.list and p.list.h or p.h) and y + h + 46 > first
    local gone = item.gone
    local hot = p:hit(id, x, y, w, h + 46, { click = item.click, more = item.more, card = true, path = item.path })
    if visible then
        -- Looks into the folder: only for what is on the screen.
        if item.lazy then item.lazy(item); item.lazy = nil end
        if hot then p:box(x - 2.5, y - 2.5, w + 5, h + 5, { r = 10, line = "ffffff", line_w = 3 }) end
        p:box(x, y, w, h, { fill = gone and "151517" or "232327", r = 8 })
        p:icon(item.dir and "folder" or "file", x + w / 2 - 14, y + h / 2 - 14, 28, gone and "3a3a41" or "55555c")
        local line = item.part and 4 or 0
        local length
        if item.dir then folder_picture(p, item, x, y, w, h)
        elseif item.picture and not gone then length = picture(p, item.picture, x, y, w, h, (h - line) / h) end
        if item.part then
            local old = p.clip
            local top, bottom = math.max(y + h - 4, old.y), math.min(y + h, old.y + old.h)
            if bottom > top then
                p.clip = { x = x, y = top, w = w, h = bottom - top }
                p:box(x, y, w, h, { fill = "5a5a60", r = 8 })
                p.clip = { x = x, y = top, w = w * item.part, h = bottom - top }
                p:box(x, y, w, h, { fill = "ff0000", r = 8 })
            end
            p.clip = old
        end
        p:text(x, y + h + 18, item.title, { size = 14.5, weight = 600, w = w, auto = true, color = gone and DIM or nil })
        local under = item.under or length and files.length(length) or ""
        p:text(x, y + h + 37, under, { size = 13, w = w, color = gone and DIM or GREY })
    end
end

local function count(w, kind) return math.max(1, math.floor((w + GAP) / (kind.least + GAP))) end
-- Width of a card, and the height of one row with the space below it.
local function measures(w, n, kind)
    local cw = (w - GAP * (n - 1)) / n
    return cw, cw * kind.ratio + TEXT + BETWEEN
end
-- How many pictures can be in the window at once, folders above and videos below, wherever it is scrolled to.
local function at_once(w, wide, tall)
    local _, wide_step = measures(w, wide, WIDE)
    local most = (math.floor((panel.h + wide_step - TEXT - BETWEEN) / wide_step) + 1) * wide
    if tall == 0 then return most end
    local _, tall_step = measures(w, tall, TALL)
    for rows = 1, math.floor((panel.h + tall_step - TEXT - BETWEEN) / tall_step) + 1 do
        local left = panel.h - TEXT - BETWEEN - (rows - 1) * tall_step
        most = math.max(most, rows * tall + (left > 0 and math.floor(left / wide_step) + 1 or 0) * wide)
    end
    return most
end
-- As many as fit, but mpv shows no more than 63 pictures: on a very large window the cards grow instead.
local fitted = {}
local function columns(w, kind)
    if fitted.w ~= w or fitted.h ~= panel.h then
        local wide, tall = count(w, WIDE), count(w, TALL)
        while wide > 1 and at_once(w, wide, 0) > 63 do wide = wide - 1 end
        while tall > 1 and at_once(w, wide, tall) > 63 do tall = tall - 1 end
        fitted = { w = w, h = panel.h, [WIDE] = wide, [TALL] = tall }
    end
    return fitted[kind]
end

-- The entries first to last of a list as cards. from, to: what of it is seen; then only those rows are drawn, and one more on
-- each side for the arrow keys: a folder may hold thousands.
local function rows(p, id, x, y, w, kind, list, make, first, last, from, to)
    local n = columns(w, kind)
    local cw, step = measures(w, n, kind)
    local a, b = first, last
    if from then
        a = math.max(first, first + (math.floor(from / step) - 1) * n)
        b = math.min(last, first + (math.floor(to / step) + 2) * n - 1)
    end
    for i = a, b do
        local at = i - first
        try(p, list[i].path, function() card(p, id .. i, x + at % n * (cw + GAP), y + math.floor(at / n) * step, cw, make(list[i])) end)
    end
end
-- Without the space below the last row.
local function rows_height(w, kind, items)
    local n = columns(w, kind)
    local _, step = measures(w, n, kind)
    return math.max(0, math.ceil(items / n) * step - BETWEEN)
end
function pages.upright(p, id, x, y, w, list) rows(p, id, x, y, w, TALL, list, function(item) return item end, 1, #list) end
function pages.upright_height(w, items) return rows_height(w, TALL, items) end
-- Folders come first in a list: how many, and how many videos.
local function kinds(list)
    local dirs = 0
    while list[dirs + 1] and list[dirs + 1].dir do dirs = dirs + 1 end
    return dirs, #list - dirs
end

local function name_of(e) return e.title or files.name(e.path) end

local function left(e) return e.length and files.length(e.length - e.pos) .. " left" or nil end

local function watched(e)
    local now = there(e.path)
    return { title = name_of(e), path = e.path, picture = now == true and not files.is_url(e.path) and e.path or nil, gone = not now,
        part = e.length and e.pos / e.length or nil, under = not now and "Not found" or left(e),
        click = function(p) open_video(p, e.path, name_of(e), true) end }
end

local function entry(f)
    if f.dir then
        return { title = f.name, path = f.path, dir = true, click = function() pages.go("folder", f.path) end, more = function() pages.choose_poster(f) end, lazy = function(item)
            local all = inside.of(f.path, function() for _, kind in ipairs { "item:", "chosen:", "sorted:" } do seen[kind .. f.path] = nil end; panel:redraw() end)
            if not all then item.under = "Folder"; return end
            item.picture, item.inside = all.first, all
            local seasons = title.seasons(f.name, all.dirs)
            item.under = all.videos == 0 and "No videos" or all.videos == 1 and "1 video" or all.videos .. (all.more and "+" or "") .. " videos"
            if seasons and all.videos > 0 then item.under = seasons .. (seasons == 1 and " season · " or " seasons · ") .. item.under end
        end }
    end
    local e = history.find(f.path)
    return { title = f.name, path = f.path, picture = f.path, under = e and e.length and files.length(e.length) or nil,
        part = e and not e.done and e.length and e.pos > 1 and e.pos / e.length or nil,
        click = function(p) open_video(p, f.path, f.name) end }
end

local function item_of(f) return cached("item:" .. f.path, function() return entry(f) end) end

-- In a group: right click or the menu key puts it into another one.
local SAYS = { show = "This is a TV show", movie = "This is a movie", other = "This is something else" }
local function sorted_item(f)
    return cached("sorted:" .. f.path, function()
        local item = entry(f)
        item.more = function()
            popups.open(panel, function(p)
                local items, now = {}, nil
                if f.dir then items[1] = { label = "Choose another poster", fn = function() p.popup = nil; pages.choose_poster(f) end } end
                for _, g in ipairs(GROUPS) do for _, e in ipairs(groups()[g[1]]) do if e.path == f.path then now = g[1] end end end
                for _, g in ipairs(GROUPS) do
                    items[#items + 1] = { label = SAYS[g[1]], mark = g[1] == now or nil, fn = function()
                        p.popup = nil
                        kinds_of.choose(f.path, g[1])
                        seen.groups = nil
                        p:redraw()
                    end }
                end
                popups.list(p, (p.popup_x or 0) + 260, p.popup_y, nil, items, p.popup_from)
            end)
        end
        return item
    end)
end

local function headline(p, x, y, w, title, id, link, fn, size)
    size = size or 18
    p:text(x, y, title, { size = size, weight = 600, w = w * 0.6 })
    if link then
        local lw = math.min(p:size(ui.clean(link), 14), w * 0.45)
        local hot = p:hit(id, x + w - lw - 8, y - 15, lw + 16, 30, { click = fn })
        p:text(x + w - lw, y, link, { size = 14, w = lw + 1, color = hot and "ffffff" or GREY })
        if hot and not p.by_mouse then p:box(x + w - lw, y + 11, lw, 1.5, { fill = "ffffff" }) end
    end
end

local function empty(p, x, y, w, line, id, label, fn)
    p:text(x, y + 12, line, { color = GREY, w = w })
    if label then p:button(id, x, y + 34, label, fn, { h = 38, size = 15 }) end
    return 72
end

-- In place of a folder's videos. dir: one of several, that can be taken off.
local function no_videos(p, x, y, w, list, id, dir)
    if list == "wait" then return empty(p, x, y, w, "Looking in the folder…") end
    local line = list and "There are no videos in this folder." or "This folder is not there, or its drive is not connected."
    if dir then return empty(p, x, y, w, line, id, "Remove from Home", function() pages.remove_folder(dir) end) end
    if #settings.get("folders") > 1 then return empty(p, x, y, w, line) end
    return empty(p, x, y, w, line, id, "Choose another folder", choose_folder)
end

-- Sorted Home: a chosen folder that is not there. Any click, Enter or the menu key offers to take it off.
local function away_line(p, id, x, y, w, line)
    local function more()
        popups.open(panel, function(p)
            popups.list(p, (p.popup_x or 0) + 260, p.popup_y, nil, { { label = "Remove from Home", fn = function() p.popup = nil; pages.remove_folder(line.path) end } }, p.popup_from)
        end)
    end
    local hot = p:hit(id, x - 8, y, w + 16, 26, { click = function(p, mx, my) pages.more(p:find(id), mx, my) end, more = more })
    if hot then p:box(x - 8, y, w + 16, 26, { fill = "1f1f23", r = 6 }) end
    p:text(x, y + 13, line.text, { color = hot and "ffffff" or GREY, w = w })
end

-- Pages -------------------------------------------------------------------------------------------

function draw_page.home(p, x, w)
    pages.unsaved()
    -- What is gone is only listed in History.
    local going = {}
    for _, e in ipairs(without_bad(history.unfinished())) do
        if #going < columns(w, WIDE) and there(e.path) then going[#going + 1] = e end
    end
    local first = #going > 0 and rows_height(w, WIDE, 1) or 72
    local list = settings.get("folders")
    local n = math.max(1, #list)
    local sorted = is_sorted() and groups()
    if sorted then
        list = {}
        -- Nothing is called missing before all are known.
        for _, g in ipairs(GROUPS) do if #sorted[g[1]] > 0 or sorted.left == 0 and #sorted.away == 0 and g[1] ~= "other" then list[#list + 1] = g end end
        n = math.max(1, #list)
    end
    -- The window is shared equally. A folder takes as many rows as fit in its part, at least one of each kind; when those do not fit, the page scrolls.
    local share = (p.h - 26 - 37 - first - 26 - n * (24 + 37)) / n + BETWEEN
    local tall, wide = rows_height(w, TALL, 1) + BETWEEN, rows_height(w, WIDE, 1) + BETWEEN
    -- What a folder, or a group, shows and how high that is.
    local function part(all)
        local dirs, videos = 0, 0
        if type(all) == "table" then dirs, videos = kinds(all) end
        local dir_rows, video_rows = math.min(dirs, 1), math.min(videos, 1)
        local dirs_most, videos_most = math.ceil(dirs / columns(w, TALL)), math.ceil(videos / columns(w, WIDE))
        local room = share - dir_rows * tall - video_rows * wide
        while dir_rows < dirs_most and room >= tall do dir_rows, room = dir_rows + 1, room - tall end
        while video_rows < videos_most and room >= wide do video_rows, room = video_rows + 1, room - wide end
        return { list = all, dirs = dirs, videos = videos, dir_rows = dir_rows, video_rows = video_rows, h = dirs + videos > 0 and dir_rows * tall + video_rows * wide - BETWEEN or 72 }
    end
    -- Only a folder that is on the screen is read: the others keep the height they had, or a likely one.
    local parts, top, y = {}, p.tops.home or 0, 37 + first
    for i, g in ipairs(sorted and list or {}) do
        parts[i] = part(sorted[g[1]])
        parts[i].y = y + 24
        y = parts[i].y + 37 + parts[i].h
    end
    -- Folders that are not there: a line each at the end.
    local lines = {}
    for _, f in ipairs(sorted and sorted.away or {}) do lines[#lines + 1] = { path = f, text = "“" .. folders.name(f) .. "” is not there, or its drive is not connected." } end
    local lines_y = y + 24
    if #lines > 0 then y = lines_y + #lines * 26 end
    for i = 1, sorted and 0 or n do
        local dir = list[i]
        local known = heights[dir]
        local h = known and known.w == w and known.tall == p.h and known.h or tall - BETWEEN
        local from = y + 24
        if n == 1 or from < top + p.h - 26 and from + 37 + h > top then
            parts[i] = part(dir and listing(dir))
            h = parts[i].h
            if dir and parts[i].list ~= "wait" then heights[dir] = { w = w, tall = p.h, h = h } end
        end
        parts[i] = parts[i] or {}
        parts[i].y = from
        y = from + 37 + h
    end
    p:scroll("home", x, 26, w, p.h - 26, y + 26, function(y)
        headline(p, x, y + 12.5, w, "Continue watching", "home:all", #history.list() > 0 and "Show all" or nil, function() pages.go("history") end)
        -- Beside it, so that nothing moves when it goes.
        if sorted and sorted.left > 0 then p:text(x + p:size("Continue watching", 18, 600) + 16, y + 13.5, "Sorting…", { size = 14, color = GREY }) end
        if #going > 0 then
            rows(p, "home:go", x, y + 37, w, WIDE, going, watched, 1, #going)
        else
            empty(p, x, y + 37, w, "Videos you did not finish wait here.", "home:open", "Open a file", open_file)
        end
        for i, line in ipairs(lines) do away_line(p, "home:away" .. i, x, y + lines_y + (i - 1) * 26, w, line) end
        for i, s in ipairs(sorted and parts or {}) do
            local g, y = list[i], y + s.y
            local id = "home:" .. g[1] .. ":"
            headline(p, x, y + 12.5, w, g[2], id .. "all", s.dirs + s.videos > 0 and "Show all" or nil, function() pages.go("folder", "?" .. g[1]) end)
            if s.dirs + s.videos == 0 then empty(p, x, y + 37, w, g[3]) end
            rows(p, id .. "in", x, y + 37, w, TALL, s.list, sorted_item, 1, math.min(s.dirs, s.dir_rows * columns(w, TALL)))
            rows(p, id .. "in", x, y + 37 + s.dir_rows * tall, w, WIDE, s.list, sorted_item, s.dirs + 1, s.dirs + math.min(s.videos, s.video_rows * columns(w, WIDE)))
        end
        for i, s in ipairs(sorted and {} or parts) do
            local dir, y, id = list[i], y + s.y, n > 1 and "home:f" .. i .. ":" or "home:"
            headline(p, x, y + 12.5, w, n > 1 and folders.name(dir) or "My folder", id .. "folder", dir, function() pages.go("folder", n > 1 and dir or nil) end)
            if not dir then
                empty(p, x, y + 37, w, "Choose the folder with your videos and it is shown here.", id .. "choose", "Choose a folder", choose_folder)
            elseif s.dirs and s.dirs + s.videos > 0 then
                rows(p, id .. "in", x, y + 37, w, TALL, s.list, item_of, 1, math.min(s.dirs, s.dir_rows * columns(w, TALL)))
                rows(p, id .. "in", x, y + 37 + s.dir_rows * tall, w, WIDE, s.list, item_of, s.dirs + 1, s.dirs + math.min(s.videos, s.video_rows * columns(w, WIDE)))
            elseif s.dirs then
                no_videos(p, x, y + 37, w, s.list, id .. "choose", n > 1 and dir)
            end
        end
    end)
end

-- Several chosen folders side by side.
local function chosen_card(path)
    local f = { name = folders.name(path), path = path, dir = true }
    local item = entry(f)
    local look_inside = item.lazy
    item.click = function() pages.go("folder", path) end
    item.more = function()
        popups.open(panel, function(p)
            local from = p.popup_x or 0
            popups.list(p, from + 260, p.popup_y, nil, {
                { label = "Choose another poster", fn = function() p.popup = nil; pages.choose_poster(f) end },
                { label = "Remove from Home", fn = function() p.popup = nil; pages.remove_folder(path) end },
            }, p.popup_from)
        end)
    end
    item.lazy = function(item)
        local now = there(path)
        if now == true then return look_inside(item) end
        item.gone, item.under = now == false, now == "wait" and "Looking in the folder…" or "Not connected"
    end
    return item
end
local function draw_chosen(p, x, w, list)
    headline(p, x, 41.5, w, "My folders", nil, nil, nil, 22)
    p:button("folder:add", x + w, 25, "Add a folder", add_folder, { right = true })
    p:scroll("folder", x, 73, w, p.h - 73 - 14, rows_height(w, TALL, #list) + 20, function(y, from, to)
        rows(p, "folder:top", x, y, w, TALL, list, function(e) return cached("chosen:" .. e.path, function() return chosen_card(e.path) end) end, 1, #list, from, to)
    end)
end

function draw_page.folder(p, x, w)
    local all = settings.get("folders")
    local group = group_of(place)
    if group and not is_sorted() then place, group = nil, nil end
    if #all > 1 and not place then
        local cards = {}
        for i, f in ipairs(all) do cards[i] = { path = f } end
        return draw_chosen(p, x, w, cards)
    end
    -- One alone is the page itself; of several each has the way back to them.
    local top = #all < 2 and settings.get("folder") or nil
    local dir = place or top
    if not dir then
        headline(p, x, 41.5, w, "My folder", nil, nil, nil, 22)
        return empty(p, x, 73, w, "Choose the folder with your videos and it is shown here.", "folder:choose", "Choose a folder", choose_folder)
    end
    local tx = x
    if place and place ~= top then
        local hot = p:hit("folder:back", x - 8, 24, 36, 36, { click = pages.up })
        p:box(x - 8, 24, 36, 36, { fill = hot and "34343b" or "232327", r = 8 })
        p:icon("back", x, 32, 20)
        tx = x + 42
    end
    local bw = top and not group and p:button("folder:choose", x + w, 25, "Change", choose_folder, { right = true }) or 0
    local own_name = group and group[2] or files.name(dir)
    p:text(tx, 41.5, place and place ~= top and own_name or "My folder", { size = 22, weight = 600, w = w * 0.45, auto = false })
    local tw = p:size(p:shorten(place and place ~= top and own_name or "My folder", w * 0.45, 22, 600), 22, 600)
    if not group then p:text(tx + tw + 16, 43, dir, { size = 14, color = GREY, w = math.max(0, x + w - bw - 16 - tx - tw - 16) }) end
    local sorted = group and groups()
    local list = sorted and sorted[group[1]] or listing(dir)
    if sorted and #list == 0 then return empty(p, x, 80, w, sorted.left > 0 and "Sorting…" or group[3]) end
    -- Back from a video, and the folder has gone meanwhile.
    if back_to and back_to.folder and not list then
        pages.go("home")
        return draw_page.home(p, x, w)
    end
    if type(list) ~= "table" or #list == 0 then return no_videos(p, x, 80, w, list, "folder:other", not top and folders.at(all, dir) and dir) end
    local dirs, videos = kinds(list)
    local below = dirs > 0 and rows_height(w, TALL, dirs) + BETWEEN or 0
    for i = dirs + 1, back_to and #list or 0 do
        if is_back(list[i].path) then
            local n = columns(w, WIDE)
            local _, step = measures(w, n, WIDE)
            mark("folder:in" .. i, "folder", below + math.floor((i - dirs - 1) / n) * step, step - BETWEEN, p.h - 73 - 14)
            break
        end
    end
    p:scroll("folder", x, 73, w, p.h - 73 - 14, (videos > 0 and below + rows_height(w, WIDE, videos) or below - BETWEEN) + 20, function(y, from, to)
        rows(p, "folder:in", x, y, w, TALL, list, group and sorted_item or item_of, 1, dirs, from, to)
        rows(p, "folder:in", x, y + below, w, WIDE, list, group and sorted_item or item_of, dirs + 1, #list, from - below, to - below)
    end)
end

-- One folder up, not above a chosen one; from there to all of them, when there are several.
function pages.up()
    if not place then return false end
    if group_of(place) then pages.go("home"); return true end
    local several, top = #settings.get("folders") > 1, settings.top(place)
    local at = top and folders.key(place) == folders.key(top)
    if at and not several then return false end
    local up = files.parent(place)
    if at or not top or not up then pages.go("folder"); return true end
    up = up:gsub("[\\/]+$", "")
    if up:match("^%a:$") then up = up .. "\\" end
    if folders.key(up) == folders.key(top) then up = several and top or nil end
    pages.go("folder", up)
    return true
end

local function row(p, i, e, x, ry, w)
    local now = there(e.path)
    local gone = not now
    local id = "history:" .. i
    local on = p.hot == id or p.hot == id .. "x"
    if on then p:box(x - 8, ry, w + 16, 72, { fill = "1f1f23", r = 8 }) end
    p:hit(id, x - 8, ry, w - 44, 72, { click = function(p) open_video(p, e.path, name_of(e), true) end, keys = { DEL = function() history.forget(e.path); pages.stay() end } })
    p:box(x, ry + 6, 109, 60, { fill = gone and "151517" or "232327", r = 4 })
    p:icon("file", x + 44, ry + 26, 20, gone and "3a3a41" or "55555c")
    if now == true and not files.is_url(e.path) then picture(p, e.path, x, ry + 6, 109, 60) end
    p:text(x + 125, ry + 26, name_of(e), { weight = 600, w = w - 125 - 60, color = gone and DIM or nil })
    local how = gone and "Not found: moved, deleted, or its drive is not connected" or e.done and "Watched to the end"
        or e.pos > 1 and left(e) or e.length and files.length(e.length) or nil
    p:text(x + 125, ry + 47, files.day(e.time) .. (how and "  ·  " .. how or ""), { size = 13, w = w - 125 - 60, color = gone and DIM or GREY })
    local hot = p:hit(id .. "x", x + w - 40, ry + 18, 36, 36, { click = function() history.forget(e.path); pages.stay() end })
    if hot then p:box(x + w - 40, ry + 18, 36, 36, { fill = "3a3a41", r = 8 }) end
    p:icon("x", x + w - 31, ry + 27, 18, on and "ffffff" or "6b6c73")
end

function draw_page.history(p, x, w)
    local list = without_bad(history.list())
    headline(p, x, 41.5, w, "History", nil, nil, nil, 22)
    if #list == 0 then
        return empty(p, x, 73, w, "What you watch is listed here.", "history:open", "Open a file", open_file)
    end
    p:button("history:clear", x + w, 25, "Clear all", function(p)
        p:dialog { title = "Clear the whole history?", text = "The videos stay where they are. mpv forgets which ones you watched, where you stopped and how you timed their subtitles, and deletes its copies of the subtitles you added. The files you added them from stay.",
            buttons = { { "Clear all", function() history.clear(); pages.go("history") end }, { "Keep it" } } }
    end, { right = true })
    local step = 76
    for i = 1, back_to and #list or 0 do
        if is_back(list[i].path) then mark("history:" .. i, "history", (i - 1) * step, step, p.h - 73 - 10); break end
    end
    p:scroll("history", x, 73, w, p.h - 73 - 10, #list * step, function(y, from, to)
        for i = math.max(1, math.floor(from / step)), math.min(#list, math.ceil(to / step) + 1) do
            local e, ry = list[i], y + (i - 1) * step
            try(p, e.path, row, p, i, e, x, ry, w)
        end
    end)
end

-- Draw again where one is, after something was removed.
function pages.stay()
    seen = {}
    panel:redraw()
end

function draw_page.poster(p, x, w) require("page_poster").draw(p, x, w, pages) end
function draw_page.settings(p, x, w) require("page_settings")(p, x, w, pages) end
function draw_page.keys(p, x, w) require("page_keys").draw(p, x, w, pages) end

-- The frame -----------------------------------------------------------------------------------------

local function nav(p, wide)
    local w = wide and 206 or 68
    p:box(0, 0, w, p.h, { fill = "101012" })
    if pages.over_video() then
        -- The way back to the picture, in place of the name.
        local hot = p:hit("nav:video", 14, 20, w - 28, 42, { click = function() pages.back() end })
        p:box(14, 20, w - 28, 42, { fill = hot and "34343b" or "232327", r = 8, line = hot and not p.by_mouse and "ffffff" or nil })
        p:icon("back", wide and 26 or 24, 31, 20, "ffffff")
        if wide then p:text(58, 41, "Back to video", { weight = 600, color = "ffffff" }) end
    elseif wide then
        p:text(26, 41.5, "mpv", { size = 22, weight = 700 })
    end
    local function item(id, label, icon, y, fn)
        local on, hot = (pages.name == "poster" and require("page_poster").from or pages.name) == id, p:hit("nav:" .. id, 14, y, w - 28, 42, { click = fn })
        if on then
            p.clip = { x = 14, y = y, w = 4, h = 42 }
            p:box(14, y, w - 28, 42, { fill = "ff0000", r = 8 })
        end
        if on or hot then
            if on then p.clip = { x = 17, y = y, w = w, h = 42 } end
            p:box(14, y, w - 28, 42, { fill = hot and (on and "2f2f35" or "1c1c1f") or "232327", r = 8, line = hot and not p.by_mouse and "ffffff" or nil })
            p.clip = nil
        end
        p:icon(icon, wide and 26 or 24, y + 11, 20, on and "ffffff" or "c9cad0")
        if id == "folder" and #settings.get("folders") > 1 then label = "My folders" end
        if wide then p:text(58, y + 21, label, { color = on and "ffffff" or "c9cad0" }) end
    end
    for i, n in ipairs(NAV) do
        item(n[1], n[2], n[3], 79 + (i - 1) * 42, function() p.said = nil; if n[1] == "home" then pages.leave() else pages.go(n[1]) end end)
    end
    item("open", "Open a file", "file", p.h - 62, open_file)
    return w
end

local function draw(p)
    p:box(0, 0, p.w, p.h, { fill = "0a0a0b" })
    local side = nav(p, p.w >= 880)
    draw_page[pages.name](p, side + 32, p.w - side - 64)
    -- Home: the card where it was opened, else the same video in another part of the page.
    if back_to and pages.name == "home" then
        local best
        for _, h in ipairs(p.hits) do
            if h.o.path and is_back(h.o.path) and (not best or h.id:sub(1, #back_to.from) == back_to.from and best:sub(1, #back_to.from) ~= back_to.from) then best = h.id end
        end
        if best then back_to = nil; p:to(best) end
    end
    if p.popup then p.popup(p) end
    pictures.work(function() panel:redraw() end)
    posters.work(function() panel:redraw() end)
end

function pages.escape(p)
    if p.popup then
        p.popup = nil
        if p.popup_from then p.hot, p.popup_from = p.popup_from, nil end
        return p:redraw()
    end
    if pages.name == "poster" then return require("page_poster").back(pages) end
    if pages.name == "folder" and pages.up() then return end
    pages.back()
end

-- A right click on a card, or the menu key: more than opening it.
function pages.more(hit, x, y)
    if panel.popup or panel.asked then return end
    if not (hit and hit.o.more) then return end
    hit.o.more(panel)
    -- A list opens at the pointer, or in the middle of the card.
    if panel.popup then panel.popup_x, panel.popup_y, panel.popup_from = x or hit.x + hit.w / 2, y or hit.y + hit.h / 2, hit.id end
end
function pages.choose_poster(f)
    if not posters.on() then return panel:note("Posters for folders are switched off in Settings.") end
    require("page_poster").open(pages, f)
end

panel = ui.new { name = "page", z = 1200, pictures = { 0, 63 }, draw = draw, escape = pages.escape, start = "^home:",
    acted = function() wanted, back_to = nil, nil end,
    right_click = function(p)
        local m = mp.get_property_native("mouse-pos") or {}
        if m.x then pages.more(p:under(m.x / p.s, m.y / p.s), m.x / p.s, m.y / p.s) end
    end,
    keys = { BS = function(p) if p.popup or pages.name == "folder" or pages.name == "poster" then pages.escape(p) end end } }
pages.panel = panel

function pages.close()
    panel:close()
    pictures.stop()
    posters.stop()
    inside.stop()
    kinds_of.stop()
    seen, bad, wanted = {}, {}, nil
end

return pages
