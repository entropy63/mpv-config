-- The Settings page: every change counts at once and is saved at once.
local settings = require "settings"
local languages = require "languages"
local keys = require "keys"

local GREY = "a3a4ab"

-- A list that opens under a button. items: { label, tick or number, fn }
local function popup(p, right, y, title, items, at_id)
    local w, h = 260, math.min(#items * 36 + 16 + (title and 30 or 0), p.h - 32, 420)
    y = math.max(16, math.min(y, p.h - h - 16))
    local x = math.max(16, right - w)
    p:cover(x, y, w, h, true)
    p:hit("popup:away", 0, 0, p.w, p.h, { skip = true, click = function() p.popup = nil; p:to(at_id) end })
    p:hit("popup:in", x, y, w, h, { skip = true })
    p:box(x, y, w, h, { fill = "161618", r = 10, line = "34343a" })
    local top = y + 8
    if title then p:text(x + 18, y + 22, title, { size = 13, color = GREY, w = w - 30 }); top = top + 30 end
    p:scroll("popup", x + 7, top, w - 14 - 8, y + h - 8 - top, #items * 36, function(ty)
        for i, it in ipairs(items) do
            local ry = ty + (i - 1) * 36
            p:row("popup:" .. i, x + 7, ry, w - 22, 35, it.fn, { r = 6 })
            if it.mark == true then p:icon("tick", x + 15, ry + 9, 17)
            elseif it.mark then p:text(x + 24, ry + 17.5, it.mark, { weight = 600, align = "c", color = "ff5a5a" }) end
            p:text(x + 42, ry + 17.5, it.label, { w = w - 70 })
        end
    end)
end

local function open_popup(p, fn)
    local from = p:find(p.hot)
    p.popup, p.popup_y = fn, from and from.y + from.h + 6 or 100
    p.tops.popup = 0
    if not p.by_mouse then p.hot = "popup:1" end
    p:redraw()
end

return function(p, x, w, pages)
    p:text(x, 41.5, "Settings", { size = 22, weight = 600 })
    pages.unsaved()

    local rows = {}
    local function row(title, under, values) rows[#rows + 1] = { title, under, values } end

    -- Buttons from right to left; returns their left edge.
    local function values(id, list, fn)
        return function(cy)
            local at = x + w
            for i = #list, 1, -1 do
                at = at - p:button(id .. (i > 1 and i or ""), at, cy - 17, p:shorten(list[i], w * 0.35, 14), type(fn) == "table" and fn[i] or fn, { right = true }) - 16
            end
            return at
        end
    end
    local function switch(id, key)
        return function(cy)
            p:switch(id, x + w - 42, cy - 12, settings.get(key), function() pages.keep(key, not settings.get(key)) end)
            return x + w - 58
        end
    end

    local function language(id, key, title)
        local chosen = settings.get(key)
        local list = {}
        for i, n in ipairs(chosen) do if i <= 3 then list[i] = i .. ". " .. n end end
        if #chosen > 3 then list[3] = list[3] .. " …" end
        if #list == 0 then list[1] = "Any" end
        return values(id, list, function()
            local order = { unpack(settings.get(key)) }
            for _, l in ipairs(languages.list) do
                local there
                for _, n in ipairs(order) do there = there or n == l[1] end
                if not there then order[#order + 1] = l[1] end
            end
            open_popup(p, function(p)
                local now, items, at = settings.get(key), {}, {}
                for i, n in ipairs(now) do at[n] = i end
                for i, n in ipairs(order) do
                    items[i] = { label = n, mark = at[n] and tostring(at[n]) or nil, fn = function()
                        local new = {}
                        for _, m in ipairs(now) do if m ~= n then new[#new + 1] = m end end
                        if not at[n] then new[#new + 1] = n end
                        pages.keep(key, new)
                    end }
                end
                popup(p, x + w, p.popup_y, title, items, id)
            end)
        end)
    end

    local function pick(id, key, text, choices)
        return values(id, { text(settings.get(key)) }, function()
            open_popup(p, function(p)
                local items = {}
                for i, c in ipairs(choices) do
                    items[i] = { label = text(c), mark = math.abs(c - settings.get(key)) < 1e-6 or nil, fn = function() p.popup = nil; pages.keep(key, c); p:to(id) end }
                end
                popup(p, x + w, p.popup_y, nil, items, id)
            end)
        end)
    end

    -- Minus, the number, plus. To the next whole step from any value.
    local function steps(id, key, size, low, high, text)
        return function(cy)
            local v, right = settings.get(key), x + w
            local function to(by) return math.max(low, math.min(high, by > 0 and (math.floor(v / size) + 1) * size or (math.ceil(v / size) - 1) * size)) end
            p:step(id .. ":minus", right - 34 - 64 - 34, cy - 17, -1, v > low, function() pages.keep_soon(key, to(-1)) end)
            p:text(right - 34 - 32, cy, text(v), { size = 14, weight = 600, align = "c" })
            p:step(id .. ":plus", right - 34, cy - 17, 1, v < high, function() pages.keep_soon(key, to(1)) end)
            return right - 132 - 16
        end
    end

    local dir = settings.get("folder")
    row("Sound language", "The first one that a video has is used", language("settings:sound", "sound", "Click them in the order you want"))
    row("Subtitle language", nil, language("settings:subs", "subs", "Click them in the order you want"))
    row("My folder", "Shown on Home", values("settings:folder", dir and { dir, "Change" } or { "Choose a folder" },
        dir and { function() pages.go("folder") end, pages.choose_folder } or pages.choose_folder))
    row("Posters for folders", "Asks TVmaze, AniList and Wikipedia for the name of the folder", switch("settings:posters", "posters"))
    row("Go on where I stopped", "Also remembers the volume", switch("settings:resume", "resume"))
    row("Play the next video in the folder", "A card counts down 10 seconds first", switch("settings:next", "next"))
    local skip = keys.label("opening")
    row("Skip the opening", skip ~= "" and "With the key " .. skip or "No key does it now: choose one under Keys", steps("settings:opening", "opening", 5, 5, 300, function(v) return ("%g s"):format(v) end))
    row("Speed while I hold the right button", nil, pick("settings:hold", "hold", function(v) return ("%gx"):format(v) end, { 1.25, 1.5, 1.75, 2, 2.5, 3, 4 }))
    row("Subtitle size", nil, pick("settings:size", "sub_size", function(v) return ("%g"):format(v) end, { 16, 20, 24, 28, 32, 37, 42, 47, 52, 57, 62, 70, 80 }))
    row("Subtitle sites", "OpenSubtitles, SubDL, SubSource", values("settings:sites", { "Choose and sign in" }, function()
        if not mp.commandv("script-message-to", "subtitles", "open-sites") then p:note("The subtitle search is not installed yet.") end
    end))
    row("Let the graphics card decode", "Uses less processor", switch("settings:hwdec", "hwdec"))

    local tall = 58
    p:scroll("settings", x, 69, w, p.h - 69 - 8, #rows * tall, function(y)
        for i, r in ipairs(rows) do
            local ry = y + (i - 1) * tall
            local cy = ry + tall / 2
            local left = r[3](cy)
            p:text(x, r[2] and cy - 9.5 or cy, r[1], { weight = 600, w = left - x })
            if r[2] then p:text(x, cy + 10, r[2], { size = 13, color = GREY, w = left - x }) end
            p:box(x, ry + tall - 1, w, 1, { fill = "222226" })
        end
    end)
end
