-- Shows every part of the drawing kit; also the shortest example of its use. Run by test/kit.js.
package.path = mp.command_native({ "expand-path", "~~/scripts/home/?.lua" }) .. ";" .. package.path
local ui = require "ui"
local utils = require "mp.utils"
local icons = require "icons"
local field = ui.text("رحلة trip")
local on, clicks = true, {}
local function did(id) return function() clicks[#clicks + 1] = id end end

local p
p = ui.new { name = "kit", z = 10, draw = function(p)
    p:box(0, 0, p.w, p.h, { fill = "0a0a0b" })
    local x = 20
    for _, n in ipairs { "folder", "file", "gear", "sub", "search", "home", "hist", "key", "info", "audio", "pic", "speed", "cam", "next", "x", "chev", "back", "tick", "down" } do
        p:icon(n, x, 20, 48); p:icon(n, x, 80, 20); x = x + 60
    end
    local names = { "Mountain trip.mkv", "رحلة الصحراء.mp4", "{\\b1}bold{\\r} \\N \\h a'b\"c.mkv", "back\\slash \\{x} 😀 emoji 👨‍👩‍👧.mp4",
        "A very long name that goes on and on and does not fit in the space it has.mkv", "اسم طويل جدا لا يتسع له المكان المخصص في هذه البطاقة الصغيرة.mkv" }
    for i, n in ipairs(names) do
        p:box(20, 110 + i * 34, 240, 30, { fill = "232327", r = 6 })
        p:text(20, 125 + i * 34, n, { w = 240, auto = true, weight = 600, size = 14.5 })
        p:text(280, 125 + i * 34, n, { size = 14.5 })
    end
    p:field("field", 20, 370, 300, field, { icon = "search", hint = "Name" })
    p:switch("on", 340, 380, on, function() on = not on end)
    p:button("one", 400, 374, "Change", did "one")
    p:button("two", 500, 374, "With icon", did "two", { icon = "tick" })
    p:scroll("list", 700, 150, 300, 200, 30 * 40, function(top)
        for i = 1, 30 do
            p:row("row" .. i, 700, top + (i - 1) * 40, 300, 38, did("row" .. i))
            p:text(712, top + (i - 1) * 40 + 19, "Row " .. i)
        end
    end)
end }
mp.register_script_message("open", function() p:open() end)
mp.register_script_message("close", function() p:close() end)
mp.register_script_message("ask", function() p:dialog { title = "Clear it all?", text = "The videos themselves stay where they are. Only the list of what you watched becomes empty.",
    buttons = { { "Clear", did "yes" }, { "Keep", did "no" } } } end)
mp.register_script_message("report", function()
    local hits = {}
    for _, h in ipairs(p.hits) do if h.id then hits[#hits + 1] = { id = h.id, x = h.x * p.s, y = h.y * p.s, w = h.w * p.s, h = h.h * p.s } end end
    mp.set_property("user-data/report", utils.format_json { hits = hits, hot = p.hot, draws = ui.draws, clicks = clicks, on = on, text = field.value, top = p.tops.list,
        cut = p.opened and p:shorten("A very long name that goes on.mkv", 100, 15) or "", wide = p.opened and p:size("Mountain trip.mkv", 100) or 0 })
end)
