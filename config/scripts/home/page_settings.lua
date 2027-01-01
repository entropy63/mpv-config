-- The Settings page: every change counts at once and is saved at once.
local settings = require "settings"
local languages = require "languages"
local keys = require "keys"
local popups = require "popup"
local folders = require "folders"
local popup, open_popup = popups.list, popups.open

local GREY = "a3a4ab"

-- The chosen folders in their order, each with Up, Down and Remove.
local function folder_list(p, right, pages)
    local list = settings.get("folders")
    local tall = 54
    local w = math.min(620, p.w - 32)
    local h = math.min(#list * tall + 122, p.h - 32)
    local x, y = math.max(16, right - w), math.max(16, math.min(p.popup_y, p.h - h - 16))
    popups.ground(p, x, y, w, h, "settings:folder2")
    p:text(x + 18, y + 24, "Shown on Home, in this order", { size = 13, color = GREY, w = w - 36 })
    local function done(fine, id) pages.kept(fine); p.hot = id end
    p:scroll("popup", x + 10, y + 42, w - 28, h - 42 - 80, #list * tall, function(ty)
        for i, f in ipairs(list) do
            local ry = ty + (i - 1) * tall
            local at = x + w - 18
            at = at - p:button("popup:remove" .. i, at, ry + 10, "Remove", function()
                pages.remove_folder(f)
                p.hot = "popup:add"
            end, { right = true }) - 8
            if #list > 1 then
                -- The button stays under the hand: with the folder, or at the end the other one.
                if i < #list then at = at - p:button("popup:down" .. i, at, ry + 10, "Down", function() done(settings.move_folder(f, 1), p.by_mouse and p.hot or i + 1 < #list and "popup:down" .. i + 1 or "popup:up" .. i + 1) end, { right = true }) - 8 end
                if i > 1 then at = at - p:button("popup:up" .. i, at, ry + 10, "Up", function() done(settings.move_folder(f, -1), p.by_mouse and p.hot or i > 2 and "popup:up" .. i - 1 or "popup:down" .. i - 1) end, { right = true }) - 8 end
            end
            p:text(x + 18, ry + 18, folders.name(f), { weight = 600, w = at - x - 26, auto = false })
            p:text(x + 18, ry + 37, f, { size = 13, color = GREY, w = at - x - 26 })
        end
    end)
    local by = y + h - 72
    local bw = p:button("popup:add", x + 16, by, "Add a folder", pages.add_folder)
    if #list == 1 then p:button("popup:other", x + 16 + bw + 10, by, "Choose another folder", pages.choose_folder) end
    p:text(x + 18, y + h - 20, "Remove only takes a folder off Home. Nothing is deleted.", { size = 13, color = GREY, w = w - 36 })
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

    local dir, chosen, names = settings.get("folder"), settings.get("folders"), {}
    for i, f in ipairs(chosen) do names[i] = folders.name(f) end
    row("Sound language", "The first one that a video has is used", language("settings:sound", "sound", "Click them in the order you want"))
    row("Subtitle language", nil, language("settings:subs", "subs", "Click them in the order you want"))
    row("My folders", "Shown on Home", values("settings:folder", dir and { #chosen > 1 and table.concat(names, ", ") or dir, "Change" } or { "Choose a folder" },
        dir and { function() pages.go("folder") end, function() open_popup(p, function(p) folder_list(p, x + w, pages) end, "popup:add") end } or pages.choose_folder))
    row("Posters for folders", "Asks TVmaze, AniList and Wikipedia for the title", switch("settings:posters", "posters"))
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
    row("Sort Home into TV shows and Movies", "By their names. A right click puts a wrong one right", switch("settings:sorted", "sorted"))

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
