-- Another poster for a folder: up to six suggestions, a search of one's own, no poster, or asking again.
local ui = require "ui"
local posters = require "posters"
local inside = require "inside"

local GREY = "a3a4ab"
local page = {}
local folder, before            -- the folder, and the page as it was
local field, found, asking, failed

local function search(p)
    if not field.value:find("%S") then return end
    found, asking, failed = {}, true, false
    posters.search(folder.path, field.value, function(list, some_failed)
        found, asking, failed = list, false, some_failed
    end)
    p:redraw()
end

function page.open(pages, f)
    local p = pages.panel
    before = { name = pages.name, place = pages.place(), tops = { home = p.tops.home, folder = p.tops.folder }, hot = p.hot }
    page.from = pages.name
    local title, known = posters.title(f.path, inside.of(f.path, function() end))
    folder, field = f, ui.text(title)
    pages.go("poster", before.place)
    p.tops.poster, p.hot = 0, "poster:search"
    found, asking, failed = nil, false, false
    if known then search(p) end
end

function page.back(pages)
    local p, by_mouse = pages.panel, pages.panel.by_mouse
    pages.go(before.name, before.place)
    for id, top in pairs(before.tops) do p.tops[id] = top end
    p.hot, p.by_mouse = before.hot, by_mouse
end

local KIND = { film = "Film", series = "Series" }

function page.draw(p, x, w, pages)
    pages.unsaved()
    local hot = p:hit("poster:back", x - 8, 24, 36, 36, { click = function() page.back(pages) end })
    p:box(x - 8, 24, 36, 36, { fill = hot and "34343b" or "232327", r = 8 })
    p:icon("back", x, 32, 20)
    local right = x + w
    right = right - p:button("poster:again", right, 25, "Ask again", function() posters.again(folder.path); page.back(pages) end, { right = true }) - 10
    right = right - p:button("poster:none", right, 25, "No poster", function() posters.choose(folder.path, nil); page.back(pages) end, { right = true }) - 16
    local tx, room = x + 42, right - x - 42
    local title = p:shorten("Choose another poster", room, 22, 600)
    p:text(tx, 41.5, title, { size = 22, weight = 600 })
    local tw = p:size(title, 22, 600)
    if room - tw - 16 > 60 then p:text(tx + tw + 16, 43, folder.name, { size = 14, color = GREY, w = room - tw - 16 }) end

    local bw = p:size("Search", 15) + 32
    local fw = math.min(460, w - bw - 10)
    p:field("poster:search", x, 80, fw, field, { icon = "search", hint = "Name of the series or film", enter = search })
    p:button("poster:go", x + fw + 10, 80, "Search", search, { h = 42, size = 15, pad = 16 })

    if asking then
        posters.searching()
        return p:text(x, 158, "Asking TVmaze, AniList and Wikipedia…", { color = GREY, w = w })
    end
    if not found then return p:text(x, 158, field.value:find("%S") and "This may be a name of your own, so nothing was asked. Enter searches for it, or type another one."
        or "Nothing was asked for this folder. Type a name to search for.", { color = GREY, w = w }) end
    local items = {}
    for _, c in ipairs(found) do
        local _, never = posters.file(c.url)
        if not never then
            items[#items + 1] = { dir = true, path = "poster " .. c.url, poster = c.url, title = c.titles[1],
                under = KIND[c.kind] .. (c.year and ", " .. c.year or "") .. ", " .. c.label,
                click = function() posters.choose(folder.path, c.url); page.back(pages) end }
        end
    end
    if #items == 0 then
        return p:text(x, 158, failed and "No answer. Is this PC connected to the internet?" or "Nothing found. Try another name.", { color = GREY, w = w })
    end
    p:scroll("poster", x, 146, w, p.h - 146 - 14, pages.upright_height(w, #items) + 20, function(y)
        pages.upright(p, "poster:in", x, y, w, items)
    end)
end

return page
