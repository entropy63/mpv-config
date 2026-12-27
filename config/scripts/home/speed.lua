--[[ How fast a video plays: the pop-up above the speed button of the bar, and the steps that everything here goes by.
It stays open while one changes, so that one hears the difference. The slider has 1x in its middle: 0.1 to 1 on the left
half, 1 to 4 on the right one. Above 4x mpv's sound is no use; a speed above it, set by a key, is left alone. ]]
local ui = require "ui"
local speed = { PICKS = { 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 3 } }
local LOW, HIGH, STEP, CATCH = 0.1, 4, 0.05, 6
local FEW = { 0.5, 1, 1.5, 2 } -- in a window that is too low for all
local panel, place -- place: left, right and top of the button, as parts of the window

function speed.now() return mp.get_property_number("speed", 1) end
function speed.show(v) return (("%.2f"):format(v):gsub("%.?0+$", "")) .. "x" end
local function set(v)
    if math.abs(v - speed.now()) > 0.0005 then mp.set_property_number("speed", v) end
end

-- One step of 0.1 (or `size`) up or down, to the next whole one from any value.
local function next_step(v, by, size)
    size = size or 0.1
    local n = v / size
    if by > 0 then return v >= HIGH and v or math.min(HIGH, (math.floor(n + 0.01) + 1) * size) end
    if v > HIGH then return HIGH end
    return v <= LOW and v or math.max(LOW, (math.ceil(n - 0.01) - 1) * size)
end
function speed.step(by, size) set(next_step(speed.now(), by, size)) end

local function part_of(v)
    v = math.max(LOW, math.min(HIGH, v))
    return v <= 1 and (v - LOW) / (1 - LOW) / 2 or 0.5 + (v - 1) / (HIGH - 1) / 2
end
local function speed_at(part, w)
    if math.abs(part - 0.5) * w <= CATCH then return 1 end
    local v = part < 0.5 and LOW + part * 2 * (1 - LOW) or 1 + (part * 2 - 1) * (HIGH - 1)
    return math.floor(v / STEP + 0.5) * STEP
end

local function round_button(p, id, x, y, by)
    local v = speed.now()
    p:step(id, x, y, by, math.abs(next_step(v, by) - v) > 0.0005, function() speed.step(by) end)
end

local function draw(p)
    local v = speed.now()
    local w = math.min(344, p.w - 16)
    local low = p.h - 8
    if place then low = place[3] * p.h - 8 end
    -- What does not fit goes: the usual speeds, never the slider and the buttons.
    local picks, h = speed.PICKS, 186
    if low - 8 < h then picks, h = FEW, 144 end
    if low - 8 < h then picks, h = {}, 100 end
    low = math.max(low, math.min(p.h - 4, h + 4))
    local x = place and (place[1] + place[2]) / 2 * p.w - w / 2 or (p.w - w) / 2
    x = math.max(8, math.min(x, p.w - w - 8))
    local y = low - h
    p:cover(x, y, w, h)
    p:box(x, y, w, h, { fill = "161618", alpha = 0.96, r = 10, line = "34343a" })
    p:text(x + w / 2, y + 28, speed.show(v), { size = 22, weight = 600, align = "c" })
    round_button(p, "minus", x + 14, y + 52, -1)
    round_button(p, "plus", x + w - 48, y + 52, 1)
    local sx, sw = x + 66, w - 132
    p:slider("slider", sx, y + 69, sw, { at = part_of(v), mark = 0.5, set = function(part) set(speed_at(part, sw)) end,
        step = function(by) speed.step(by, STEP) end, ends = function(by) set(by < 0 and LOW or HIGH) end, double = function() set(1) end })
    local cw = (w - 28 - 3 * 8) / 4
    for i, pick in ipairs(picks) do
        local bx, by = x + 14 + (i - 1) % 4 * (cw + 8), y + 98 + math.floor((i - 1) / 4) * 40
        local id, on = "pick:" .. ("%g"):format(pick), math.abs(v - pick) < 0.005
        local hot = p:hit(id, bx, by, cw, 32, { click = function() set(pick) end })
        p:box(bx, by, cw, 32, { fill = on and "ffffff" or hot and "34343b" or "232327", r = 7, line = hot and not p.by_mouse and (on and "8a8a94" or "ffffff") or nil })
        p:text(bx + cw / 2, by + 16, pick == 1 and "Normal" or speed.show(pick), { size = 14, weight = on and 600 or 400, align = "c", color = on and "111111" or nil })
    end
end

local on_speed = function() panel:redraw() end
panel = ui.new { name = "speed", z = 1300, draw = draw, hangs = true, still = true,
    outside = function(p) p:close() end, right_click = function(p) p:close(); speed.menu() end,
    closed = function() mp.unobserve_property(on_speed); mp.add_timeout(0, function() speed.closed() end) end }
speed.panel = panel

-- at: left, right and top of the button it stands above, in pixels.
function speed.open(at)
    if panel.opened then return panel:close() end
    local d = mp.get_property_native("osd-dimensions") or {}
    place = at and (d.w or 0) > 0 and { at[1] / d.w, at[2] / d.w, at[3] / d.h } or nil
    panel.hot, panel.start = nil, "^slider$"
    panel:open()
    mp.observe_property("speed", "number", on_speed)
end

return speed
