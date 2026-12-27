-- The menu of a short right click (or the menu key): what one can do now, with the present state in it. Each of its lists
-- also opens alone, above the button of the bar that was clicked: script-message-to home list <name>.
local ui = require "ui"
local files = require "files"
local languages = require "languages"
local settings = require "settings"
local keys = require "keys"

local menu = {}
local GREY = "a3a4ab"
local ROW = 38
local panel, under, rest
local at, from          -- the place of the pointer; or of the button below: left, right, top, as parts of the window
local root              -- the list that stands alone; nil: the whole menu
local made, known = {}, {} -- the lists of this drawing; what was asked once for this opening
local LINE = { line = true }

local function run(cmd, stay)
    return function() if not stay then panel:close() end; mp.command(cmd) end
end

-- "Arabic", or "English, Signs" when one language is there twice.
local function track_name(t, all)
    local name = languages.name(t.lang) or t.lang and t.lang ~= "und" and t.lang or nil
    local twice = false
    for _, o in ipairs(all) do if o ~= t and languages.name(o.lang) == languages.name(t.lang) then twice = true end end
    if name and twice and t.title then return name .. ", " .. t.title end
    return name or t.title or t["external-filename"] and files.name(t["external-filename"]) or "Track " .. t.id
end

-- The numbers of the subtitles that a person has added: these can be taken away again. See scripts/subtitles/added.lua.
local function added()
    local out = {}
    for _, id in ipairs(mp.get_property_native("user-data/added-subtitles") or {}) do out[id] = true end
    return out
end

local function tracks(kind, id, icon)
    local all, out, any, now = {}, {}, false, nil
    local ours = kind == "sub" and added() or {}
    for _, t in ipairs(mp.get_property_native("track-list") or {}) do if t.type == kind then all[#all + 1] = t end end
    for _, t in ipairs(all) do
        any = any or t.selected
        if t.selected then now = #out + 1 end
        out[#out + 1] = { icon = t.selected and "tick" or icon, label = track_name(t, all), fn = function()
            panel:close(); mp.set_property_number(id, t.id)
        end, away = ours[t.id] and function() mp.commandv("script-message-to", "subtitles", "take-away", t.id) end }
    end
    out[#out + 1] = { icon = #all > 0 and not any and "tick" or "x", label = #all > 0 and "Off" or kind == "sub" and "No subtitles in this video" or "No sound in this video",
        dim = #all == 0, fn = function() panel:close(); mp.set_property(id, "no") end }
    out.now = now
    return out
end

-- The sound devices by the names that Windows shows. The choice counts until mpv is closed.
local function devices(out)
    known.devices = known.devices or mp.get_property_native("audio-device-list") or {}
    local now, n = mp.get_property("audio-device", "auto"), 0
    local function add(name, label)
        out[#out + 1] = { icon = (name == now or name == "auto" and now == "") and "tick" or "audio", label = label, fn = function()
            panel:close(); mp.set_property("audio-device", name)
        end }
    end
    out[#out + 1] = { head = "Play sound on" }
    add("auto", "As Windows chooses")
    for _, d in ipairs(known.devices) do
        if d.name ~= "auto" then
            n = n + 1
            local plain = d.description and d.description ~= "" and d.description ~= d.name
            add(d.name, plain and d.description or "Sound device " .. n)
        end
    end
    return out
end

local clock = files.clock

-- Long lists give only the rows that are asked for: { n = how many, now = the present one, get = function(i) }.
local SUBS = {}
function SUBS.playlist()
    if not known.playlist or #known.playlist ~= mp.get_property_number("playlist-count", 0) then
        known.playlist = mp.get_property_native("playlist") or {}
    end
    local all, now = known.playlist, mp.get_property_number("playlist-pos", -1) + 1
    return { n = #all, now = all[now] and now, get = function(i)
        local path = all[i].filename
        local name = files.is_url(path) and files.own_title(path, all[i].title) or files.name(path)
        if files.is_media(path) then name = name:gsub("(.)%.[^.]+$", "%1") end
        return { icon = i == now and "tick", label = name, auto = true, fn = function()
            panel:close()
            if i ~= now then mp.commandv("playlist-play-index", i - 1) end
        end }
    end }
end
function SUBS.chapters()
    known.chapters = known.chapters or mp.get_property_native("chapter-list") or {}
    local all, now = known.chapters, mp.get_property_number("chapter", -1) + 1
    if #all == 0 then return { { icon = "x", label = "No chapters in this video", dim = true } } end
    return { n = #all, now = all[now] and now, get = function(i)
        local title = all[i].title
        return { icon = i == now and "tick", label = title and title ~= "" and title or "Chapter " .. i, auto = true, key = clock(all[i].time),
            fn = function() panel:close(); mp.set_property_number("chapter", i - 1) end }
    end }
end
function SUBS.subs()
    local out = tracks("sub", "sid", "sub")
    local function add(icon, label, id, cmd, stay) out[#out + 1] = { icon = icon, label = label, key = id and keys.label(id), fn = type(cmd) == "function" and cmd or run(cmd, stay) } end
    out[#out + 1] = LINE
    add("search", "Find subtitles online", "find", function() panel:close(); menu.find() end)
    add("file", "Open a subtitle file", nil, function()
        panel:close()
        files.ask("subtitle", files.parent(mp.get_property("path", "")), function(path) mp.commandv("sub-add", path, "select") end)
    end)
    out[#out + 1] = LINE
    add("sub", "Show earlier", "earlier", "osd-auto add sub-delay -0.1", true)
    add("sub", "Show later", "later", "osd-auto add sub-delay 0.1", true)
    add("sub", "Bigger", "bigger", "osd-auto add sub-scale 0.1", true)
    add("sub", "Smaller", "smaller", "osd-auto add sub-scale -0.1", true)
    return out
end
function SUBS.sound()
    local out = tracks("audio", "aid", "audio")
    out[#out + 1] = LINE
    return devices(out)
end
function SUBS.devices() return devices {} end
function SUBS.size()
    local fill, ratio = mp.get_property_number("panscan", 0) > 0, mp.get_property_number("video-aspect-override", -1)
    local function is(v) return ratio and math.abs(ratio - v) < 0.01 end
    local forced = is(16 / 9) or is(4 / 3) or is(2.35)
    local out = {
        { icon = not fill and "tick" or "pic", label = "Show the whole picture", fn = run("no-osd set panscan 0; no-osd set video-zoom 0") },
        { icon = fill and "tick" or "pic", label = "Fill the window", fn = run("no-osd set panscan 1") }, LINE,
        { icon = not forced and "tick" or "pic", label = "Shape as in the file", fn = run("no-osd set video-aspect-override no") },
    }
    for _, r in ipairs { { "16:9", 16 / 9 }, { "4:3", 4 / 3 }, { "2.35:1", 2.35 } } do
        out[#out + 1] = { icon = is(r[2]) and "tick" or "pic", label = r[1], fn = run("no-osd set video-aspect-override " .. r[1]) }
    end
    return out
end
function SUBS.speed()
    local speed = require "speed"
    local now, out = speed.now(), {}
    for _, v in ipairs(speed.PICKS) do
        out[#out + 1] = { icon = math.abs(now - v) < 0.005 and "tick" or "speed", label = v == 1 and "Normal" or ("%gx"):format(v), fn = run("no-osd set speed " .. v) }
    end
    out[#out + 1] = LINE
    out[#out + 1] = { icon = "speed", label = "Slower", fn = function() speed.step(-1) end }
    out[#out + 1] = { icon = "speed", label = "Faster", fn = function() speed.step(1) end }
    return out
end

local function main()
    local fast = mp.get_property_number("speed", 1)
    local pos, count = mp.get_property_number("playlist-pos", 0), mp.get_property_number("playlist-count", 1)
    local out = {
        { icon = "sub", label = "Subtitles", sub = "subs" }, { icon = "audio", label = "Sound and language", sub = "sound" },
        { icon = "pic", label = "Picture size", sub = "size" },
        { icon = "speed", label = "Speed: " .. (fast == 1 and "normal" or ("%.3gx"):format(fast)), sub = "speed" },
    }
    if count > 1 then out[#out + 1] = { icon = "list", label = "Playlist", sub = "playlist" } end
    if mp.get_property_number("chapters", 0) > 0 then out[#out + 1] = { icon = "marks", label = "Chapters", sub = "chapters" } end
    for _, it in ipairs { LINE,
        { icon = "next", id = "next", label = "Next video", key = keys.label("next"), dim = pos + 1 >= count, fn = run("playlist-next") },
        { icon = "cam", id = "picture", label = "Take a picture", key = keys.label("picture"), fn = run("screenshot") },
        { icon = "info", id = "info", label = "Playback info", key = keys.label("info"), fn = run("script-binding stats/display-stats-toggle") }, LINE,
        { icon = "home", id = "home", label = "Home", key = keys.label("home"), fn = function() panel:close(); menu.home() end },
        { icon = "hist", id = "history", label = "History", fn = function() panel:close(); menu.page("history") end },
        { icon = "key", id = "keys", label = "All keys", key = keys.label("keys"), fn = function() panel:close(); menu.page("keys") end },
        { icon = "gear", id = "settings", label = "Settings", key = keys.label("settings"), fn = function() panel:close(); menu.page("settings") end },
    } do out[#out + 1] = it end
    return out
end

-- The lists on the screen: "main", or "list" for one that stands alone, and "under" beside the menu.
local function base() return root and "list" or "main" end
local function items_of(name)
    if not made[name] then made[name] = name == "main" and main() or SUBS[name == "under" and under or root]() end
    return made[name]
end
local function count(items) return items.n or #items end
local function row(items, i) return items.get and items.get(i) or items[i] end
local function id_of(name, it, i) return name .. ":" .. (it.sub or it.id or i) end
local function usable(it) return not (it.line or it.head or it.dim) end
local function tall(it) return it.line and 13 or it.head and 30 or ROW end
-- How far below the top of the list row i begins.
local function offset(items, i)
    if items.get then return (i - 1) * ROW end
    local y = 0
    for k = 1, i - 1 do y = y + tall(items[k]) end
    return y
end

-- Name, items and number of the current row.
local function here(p)
    local name, key = (p.hot or ""):match("^(%a+):(.+)$")
    if name ~= base() and not (name == "under" and under) then return base(), items_of(base()) end
    local items = items_of(name)
    if items.get then return name, items, tonumber(key) end
    for i, it in ipairs(items) do
        local id = id_of(name, it, i)
        if p.hot == id or it.away and p.hot == id .. "x" then return name, items, i end
    end
    return name, items
end

-- By number and not by what is drawn: of a long list only a few rows are, and keys may come faster than drawings.
local function reach(p, name, items, i, by)
    local n = count(items)
    while i >= 1 and i <= n and not usable(row(items, i)) do i = i + by end
    if i < 1 or i > n then return false end
    p.hot, p.by_mouse = id_of(name, row(items, i), i), false
    for _, l in ipairs(p.lists) do
        if l.id == name and p.tops[name] then
            local y = offset(items, i)
            if y < p.tops[name] then p.tops[name] = y elseif y + ROW > p.tops[name] + l.h then p.tops[name] = y + ROW - l.h end
        end
    end
    p:redraw()
    return true
end
local function step(by, far)
    return function(p)
        local name, items, i = here(p)
        local n = count(items)
        if not i then
            -- Nothing is reached yet: the present one, or the first that is seen when it is not.
            local top, h = p.tops[name] or 0, 0
            for _, l in ipairs(p.lists) do if l.id == name then h = l.h end end
            local y = items.now and offset(items, items.now)
            if y and y >= top - ROW / 2 and y + ROW / 2 <= top + h then i = items.now else i = items.get and math.floor(top / ROW) + 1 or 1 end
            return reach(p, name, items, math.min(n, i), 1)
        end
        if far == "end" then return reach(p, name, items, by > 0 and n or 1, -by) end
        if not far then return reach(p, name, items, i + by, by) end
        local page = 1
        for _, l in ipairs(p.lists) do if l.id == name then page = math.max(1, math.floor(l.h / ROW) - 1) end end
        i = math.max(1, math.min(n, i + by * page))
        if not reach(p, name, items, i, by) then reach(p, name, items, i, -by) end
    end
end
local function act(p)
    local name, items, i = here(p)
    if not i then return step(1)(p) end
    local it = row(items, i)
    if not usable(it) then return end
    p.by_mouse = false
    if it.sub then menu.under(it.sub, true) else it.fn() end
    p:redraw()
end
local function back(p) local was = under; under = nil; p:to("main:" .. was) end

-- y: where it begins, moved up until it ends above `low`.
local function list(p, name, x, y, w, low)
    local items = items_of(name)
    local n = count(items)
    local full = offset(items, n + 1) + 14
    local h = math.min(full, low - 8)
    y = math.max(8, math.min(y, low - h))
    p:cover(x, y, w, h)
    p:box(x, y, w, h, { fill = "161618", alpha = 0.96, r = 10, line = "34343a" })
    if not p.tops[name] then
        -- Just opened: the present one in the middle.
        local which, _, i = here(p)
        i = which == name and i or items.now
        p.tops[name] = i and offset(items, i) - (h - 14 - ROW) / 2 or 0
    end
    if full > h then w = w - 9 end -- room for the bar of the scrolling
    p:scroll(name, x + 7, y + 7, w - 14, h - 14, full - 14, function(iy, first, last)
        local a, b = 1, n
        if items.get then a, b = math.max(1, math.floor(first / ROW) - 1), math.min(n, math.ceil(last / ROW) + 2); iy = iy + (a - 1) * ROW end
        for i = a, b do
            local it = row(items, i)
            if it.line then
                p:box(x + 11, iy + 6, w - 22, 1, { fill = "2e2e33" })
            elseif it.head then
                p:text(x + 17, iy + 16, it.head, { size = 13, color = GREY, w = w - 34 })
            else
                local id = id_of(name, it, i)
                if it.dim then
                    p:hit(id, x + 7, iy, w - 14, ROW, { skip = true })
                else
                    local hot = p:hit(id, x + 7, iy, w - 14, ROW, { click = it.sub and function() menu.under(it.sub, not p.by_mouse) end or it.fn, keys = it.away and { DEL = it.away } })
                    hot = hot or p.hot == id .. "x"
                    if hot or it.sub and under == it.sub then p:box(x + 7, iy, w - 14, ROW, { fill = "2b2b31", r = 6 }) end
                end
                if it.icon then p:icon(it.icon, x + 17, iy + 10, 18, it.dim and "6b6c73" or "ffffff") end
                local right = x + w - 17
                if it.sub then p:icon("chev", right - 15, iy + 11.5, 15, GREY); right = right - 20
                elseif it.key and it.key ~= "" then right = right - p:text(right, iy + 19, it.key, { size = 13, color = GREY, align = "r" }) - 12 end
                if it.away then
                    -- As in the history: the cross takes it out of the list.
                    local cross = id_of(name, it, i) .. "x"
                    local on = p:hit(cross, x + w - 7 - ROW, iy, ROW, ROW, { click = it.away, keys = { DEL = it.away } })
                    if on then p:box(x + w - 3 - ROW, iy + 4, ROW - 8, ROW - 8, { fill = "3a3a41", r = 6 }) end
                    p:icon("x", x + w - 7 - ROW + 11, iy + 11, 16, on and "ffffff" or "6b6c73")
                    right = x + w - 7 - ROW - 6
                end
                p:text(x + 47, iy + 19, it.label, { w = right - x - 47, color = it.dim and "6b6c73" or nil, auto = it.auto })
            end
            iy = iy + tall(it)
        end
    end)
    return y
end

-- by_key: the arrow keys go on inside the submenu.
function menu.under(name, by_key)
    under = name
    panel.tops.under, made.under = nil, nil
    if by_key then
        panel.hot = "under:1"
        local items = items_of("under")
        reach(panel, "under", items, items.get and items.now or 1, 1)
    end
    panel:redraw()
end

local WIDE = { playlist = 420, chapters = 420, sound = 400, devices = 400, subs = 340 }
local function draw(p)
    made = {}
    local w = math.min(WIDE[root] or 330, p.w - 16)
    local x, y, low = nil, nil, p.h - 8
    if from then
        local left, right = from[1] * p.w, from[2] * p.w
        if from[3] * p.h > 200 then low = from[3] * p.h - 8 end
        -- Over the middle of a button, but from the beginning of a title.
        x, y = right - left > 60 and left or (left + right - w) / 2, low
    else
        if not at then at = { p.w * 0.33, p.h * 0.13 } end
        x, y = at[1], at[2]
    end
    x = math.max(8, math.min(x, p.w - w - 8))
    y = list(p, base(), x, y, w, low)
    if under then
        local uw = math.min(WIDE[under] or 340, p.w - 16)
        local ux = x + w + 6
        if ux + uw > p.w - 8 then ux = x - uw - 6 end
        if ux < 8 then ux = math.min(x + 60, p.w - uw - 8) end
        list(p, "under", ux, y, uw, low)
    end
    -- The submenu follows the pointer after a moment, so that the way over to it does not close it.
    local on = p.by_mouse and p.hot and p.hot:match("^main:(.+)$")
    local want = on and SUBS[on] and on or nil
    if rest then rest:kill(); rest = nil end
    if on and want ~= under then
        rest = mp.add_timeout(under and 0.22 or 0.05, function() rest = nil; if p.opened then under = want; p.tops.under = nil; p:redraw() end end)
    end
end

-- One was added or taken away while the list is open.
local on_tracks = function() panel:redraw() end

panel = ui.new { name = "menu", z = 1300, draw = draw, hangs = true,
    escape = function(p) if under and not p.by_mouse then back(p) else p:close() end end,
    keys = { UP = step(-1), DOWN = step(1), PGUP = step(-1, "page"), PGDWN = step(1, "page"), HOME = step(-1, "end"), END = step(1, "end"), ENTER = act, SPACE = act,
        RIGHT = function(p)
            local _, items, i = here(p)
            local it = i and row(items, i)
            if it and it.sub then menu.under(it.sub, true) end
        end,
        LEFT = function(p) if here(p) == "under" then back(p) end end },
    outside = function(p) p:close() end, right_click = function(p) p:close(); menu.open(true) end,
    closed = function() mp.unobserve_property(on_tracks); mp.add_timeout(0, function() menu.closed() end) end }
menu.panel = panel

-- name: one list alone, without it the menu. place: left, right and top of the button it stands above, in pixels.
function menu.open(pointer, name, place)
    if not SUBS[name] then name = nil end
    if panel.opened and root == name then return panel:close() end
    root, under, at, from, made, known, panel.hot, panel.tops = name, nil, nil, nil, {}, {}, nil, {}
    local m, d = mp.get_property_native("mouse-pos") or {}, mp.get_property_native("osd-dimensions") or {}
    if panel:measure() then
        if place then from = { place[1] / d.w, place[2] / d.w, place[3] / d.h }
        elseif pointer and m.x then at = { m.x / panel.s, m.y / panel.s } end
    end
    if not panel.opened then
        panel:open()
        mp.observe_property("user-data/added-subtitles", "native", on_tracks)
    end
    panel:redraw()
    if pointer or place then return end
    local items = items_of(base())
    reach(panel, base(), items, items.now or 1, 1)
end

-- Another video plays, or this one has loaded: its lists are other ones.
function menu.changed()
    if not panel.opened then return end
    made, known = {}, {}
    panel:redraw()
end

return menu
