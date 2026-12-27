--[[ Drawing kit for the pages, the menu and any other panel of this mpv.

Load it from another script folder:
    package.path = mp.command_native({"expand-path", "~~/scripts/home/?.lua"}) .. ";" .. package.path
    local ui = require "ui"

A panel is drawn again from scratch by its `draw` function, but only when something changed:
the pointer reached another item, a key was pressed, the window changed, or you called redraw().
Closed, a panel has no keys, no observers and no timers.

    local p = ui.new{ name = "subs", z = 1250, draw = function(p) ... end,
                      escape = function(p) p:close() end,       -- Escape; default: close
                      outside = fn, right_click = fn, closed = fn, acted = fn }
                      -- click beside everything drawn; short right click; after closing; before any click or key
                      hangs = true: like a menu, it closes when another window gets the focus
                      still = true: dragging in it does not move mpv's window
    z: ModernZ's bar is 1000, the next-video card 1100, the pages 1200, the menu 1300.
    pictures: the overlay-add numbers it may use (0 to 63; 42 belongs to thumbfast and is left out; the pages use all others).
    p:open()  p:close()  p:redraw()  p.opened

All numbers are units of the drawing (1280 x 720 window = 1280 x 720 units); p.w and p.h are the
size of the window in units, p.s is screen pixels per unit. Colours are "rrggbb" as in CSS.
`alpha` runs from 0 (invisible) to 1.

Drawing, inside draw(p) only. Later things lie on top.
    p:box(x, y, w, h, {fill, alpha, r = corner, line = colour})
    p:text(x, y, str, {size, weight = 400|600|700, color, align = "l"|"c"|"r", w = widest, auto})
        y is the MIDDLE of the line. Longer than w: cut with "…". auto: right-to-left names keep to
        the right edge of w. Returns the width. Any text is safe: it is escaped here and only here.
    p:icon(name, x, y, size, color)                  names: see icons.lua; x, y = top left corner
    p:picture(file, fw, fh, x, y, w, h, show)        raw BGRA file of fw x fh pixels; show = part of the
                                                     height to show (default 1). Always above everything drawn;
                                                     under a cover() it is left out.
    p:size(str, size, weight)                        width of a text in units
    p:shorten(str, w, size, weight)                  the text cut to fit

Things to click. Each gives true when it is the current one (pointer on it or arrow keys on it).
    p:hit(id, x, y, w, h, {click = fn, keys = {RIGHT = fn}, skip = true})    skip: not by arrow keys
    p:button(id, x, y, label, fn, {right = true, icon, h, size, fill, hot, color, weight, line})   x is the
                                                     right edge with right = true. Returns its width.
    p:switch(id, x, y, on, fn)                       42 x 24
    p:row(id, x, y, w, h, fn, opts)                  list row with the grey ground of the current one
    p:cover(x, y, w, h, modal)                       call before drawing a popup: what lies under it cannot be
                                                     clicked; modal: nothing drawn earlier can be.
    p:scroll(id, x, y, w, h, tall, fn)               fn(top, first, last): draw content of height `tall` starting at
                                                     y = top; only first..last (units from the start) is seen.
    p:field(id, x, y, w, field, {icon, hint, enter = fn, change = fn})      one line of text input, 42 high.
                                                     field = ui.text("start value"), its text is field.value.
                                                     It takes the typing while it is the current item.
    p:dialog{title, text, buttons = {{label, fn}, ...}}       question in the middle; Escape = last button
    p:note(str)                                      line at the bottom for 4 s

    ui.new{card = true}: a small card beside a playing video. It takes only Enter, Escape and the keys in p.keys, and the
    pointer only inside p.area, which p:card_box() sets when it draws the ground; everything else goes on working.

    p:on_top()       takes the keys back when another script took them after opening
    p.hot = id       make an item the current one         p.keys = {DEL = fn}    more keys while open
    p:to(id)         same, and scrolls it into view        p.tops[id]             how far a list is scrolled
    ui.guard(fn)     fn, but an error in it only closes the panels. Clicks and keys of a panel have this already; use it for
                     timers, messages and answers of helper processes.   ui.failed = fn    what else to put right then
Helpers: ui.is_rtl(str), ui.clean(str), ui.draws (how often anything was drawn, for tests).
]]

local icons = require "icons"
local ui = { draws = 0 }
local panels = {}

-- For whatever a click, a key or an answer calls: an error in it would end the whole script, and with it the keys and the
-- way back. It goes to the log and ui.failed() puts everything away.
function ui.guard(fn)
    return function(...)
        local fine, result = xpcall(fn, debug.traceback, ...)
        if fine then return result end
        mp.msg.error(result)
        ui.failed()
    end
end
function ui.failed() for _, p in ipairs(panels) do pcall(p.close, p) end end
local Panel = {}
Panel.__index = Panel

local FACE = { [400] = "\\fnSegoe UI\\b0", [600] = "\\fnSegoe UI Semibold\\b0", [700] = "\\fnSegoe UI\\b1" }
local LINE = 1.33 -- \fs counts the whole line height of Segoe UI, CSS counts the em

-- Without a video mpv shows drawings for a screen of gamma 2.2, which makes dark greys lighter (0a0a0b came out
-- as 121212). This turns it round, so that a colour here is the colour on the screen.
local shades, no_video = {}, false
for i = 0, 255 do
    local light = (i / 255) ^ 2.2
    shades[("%02x"):format(i)] = ("%02x"):format(math.floor(255 * (light <= 0.0031308 and light * 12.92 or 1.055 * light ^ (1 / 2.4) - 0.055) + 0.5))
end
local function bgr(c)
    local r, g, b = c:sub(1, 2), c:sub(3, 4), c:sub(5, 6)
    if no_video then return shades[b] .. shades[g] .. shades[r] end
    return b .. g .. r
end
local function alpha(a) return ("%02X"):format(math.floor((1 - (a or 1)) * 255 + 0.5)) end
local function clamp(v, lo, hi) return math.max(lo, math.min(hi, v)) end

-- Text ----------------------------------------------------------------------------------------

-- Everything that could end a line, act as ASS code or turn the reading direction of what follows.
function ui.clean(str)
    str = tostring(str or ""):gsub("[%z\1-\31\127]", " "):gsub("\226\128[\168-\174]", ""):gsub("\226\129[\166-\169]", "")
    return str
end
local function escape(str)
    str = ui.clean(str):gsub("\\", "\\\226\129\160"):gsub("{", "\\{"):gsub("^ ", "\\h")
    return str
end

-- True when the first letter that has a direction is Arabic or Hebrew.
function ui.is_rtl(str)
    for c in tostring(str or ""):gmatch("[%z\1-\127\194-\244][\128-\191]*") do
        local b = c:byte()
        if b >= 0xD6 and b <= 0xDF or c:match("^\239[\172-\187]") then return true end
        if c:match("^%a") or b >= 0xC3 and b < 0xE2 or b >= 0xE3 and b < 0xEF then return false end
    end
    return false
end

local function letters(str)
    local t = {}
    for c in str:gmatch("[%z\1-\127\194-\244][\128-\191]*") do t[#t + 1] = c end
    return t
end

local known = require "widths"
local place = {}
for i, c in ipairs(letters(known.letters)) do place[c] = i end
local meter
local widths, widths_count = {}, 0
local function style(size, weight) return ("\\fs%.2f%s"):format(size * LINE, FACE[weight or 400]) end

-- Letters outside the table (Arabic, emoji): mpv draws them hidden and tells how wide they came out.
-- It rounds up to blocks of 16 pixels, so the text is made as large as fits first.
local function measure(self, str, weight)
    if not meter then
        meter = mp.create_osd_overlay("ass-events")
        meter.hidden, meter.compute_bounds = true, true
    end
    local size = math.min(200, self.w * 0.8 / (#letters(str) * 0.7))
    meter.res_x, meter.res_y = self.w, self.h
    meter.data = ("{\\rDefault\\an7\\pos(0,0)\\bord0\\shad0\\q2%s}%s"):format(style(size, weight), escape(str))
    local box = meter:update()
    return box and box.x1 and (box.x1 - 8 / self.s) / size or #letters(str) * 0.55
end

function Panel:size(str, size, weight)
    size, weight = size or 15, weight or 400
    local sum = 0
    for c in str:gmatch("[%z\1-\127\194-\244][\128-\191]*") do
        local i = place[c]
        if not i then sum = nil; break end
        sum = sum + known[weight][i]
    end
    if sum then return sum / 1000 * size end
    local key = weight .. str
    if not widths[key] then
        if widths_count > 4000 then widths, widths_count = {}, 0 end
        widths[key], widths_count = measure(self, str, weight), widths_count + 1
    end
    return widths[key] * size
end

local cuts = setmetatable({}, { __mode = "k" })
function Panel:shorten(str, w, size, weight)
    str = ui.clean(str)
    if self:size(str, size, weight) <= w then return str end
    cuts[self] = cuts[self] or {}
    local key = table.concat({ math.floor(w), size or 15, weight or 400, self.s, str }, "/")
    local known = cuts[self][key]
    if known then return known end
    local t = letters(str)
    local lo, hi = 0, #t
    while lo < hi do
        local mid = math.ceil((lo + hi) / 2)
        if self:size(table.concat(t, "", 1, mid) .. "…", size, weight) <= w then lo = mid else hi = mid - 1 end
    end
    local out = table.concat(t, "", 1, lo):gsub("%s+$", "") .. "…"
    cuts[self][key] = out
    return out
end

-- Drawing -------------------------------------------------------------------------------------

function Panel:event(tags, body)
    local c = self.clip
    if c then tags = ("%s\\clip(%.1f,%.1f,%.1f,%.1f)"):format(tags, c.x, c.y, c.x + c.w, c.y + c.h) end
    self.out[#self.out + 1] = "{\\rDefault\\bord0\\shad0" .. tags .. "}" .. body
end

function Panel:seen(x, y, w, h)
    local c = self.clip or { x = 0, y = 0, w = self.w, h = self.h }
    return x < c.x + c.w and x + w > c.x and y < c.y + c.h and y + h > c.y
end

function Panel:box(x, y, w, h, o)
    if w <= 0 or h <= 0 or not self:seen(x - 6, y - 6, w + 12, h + 12) then return end
    local r = math.min(o.r or 0, w / 2, h / 2)
    local W, H, R, K = w * 8, h * 8, r * 8, r * 8 * 0.4477
    local shape
    if r == 0 then
        shape = ("m 0 0 l %.0f 0 %.0f %.0f 0 %.0f"):format(W, W, H, H)
    else
        shape = ("m %.0f 0 l %.0f 0 b %.0f 0 %.0f %.0f %.0f %.0f l %.0f %.0f b %.0f %.0f %.0f %.0f %.0f %.0f " ..
            "l %.0f %.0f b %.0f %.0f 0 %.0f 0 %.0f l 0 %.0f b 0 %.0f %.0f 0 %.0f 0"):format(
            R, W - R, W - K, W, K, W, R, W, H - R, W, H - K, W - K, H, W - R, H,
            R, H, K, H, H - K, H - R, R, K, K, R)
    end
    local tags = ("\\an7\\pos(%.2f,%.2f)\\1c&H%s&\\1a&H%s&"):format(x, y, bgr(o.fill or "000000"),
        alpha(o.fill and (o.alpha or 1) or 0))
    if o.line then tags = tags .. ("\\bord%.2f\\3c&H%s&\\3a&H00&"):format(o.line_w or 1, bgr(o.line)) end
    self:event(tags .. "\\p4", shape)
end

function Panel:text(x, y, str, o)
    o = o or {}
    str = ui.clean(str)
    if str == "" then return 0 end
    local size, align, rtl = o.size or 15, o.align or "l", ui.is_rtl(str)
    if o.w then str = self:shorten(str, o.w, size, o.weight) end
    if o.w and o.auto and rtl then x, align = x + o.w, "r" end
    if not self:seen(-1e5, y - size, 2e5, size * 2) then return 0 end
    self:event(("\\an%d\\pos(%.2f,%.2f)\\q2%s\\1c&H%s&\\1a&H%s&\\fe%d"):format(
        align == "r" and 6 or align == "c" and 5 or 4, x, y, style(size, o.weight), bgr(o.color or "ffffff"),
        alpha(o.alpha), rtl and -1 or 1), escape(str))
    return self:size(str, size, o.weight)
end

function Panel:icon(name, x, y, size, color)
    if not self:seen(x, y, size, size) then return end
    local z = size / 24 * 100
    self:event(("\\an7\\pos(%.2f,%.2f)\\fscx%.2f\\fscy%.2f\\1c&H%s&\\p5"):format(x, y, z, z, bgr(color or "ffffff")), icons[name])
end

function Panel:picture(file, fw, fh, x, y, w, h, show)
    local rows, skip = fh * (show or 1), 0
    local tall = h * (show or 1)
    local c = self.clip
    if c then
        local above, below = math.max(0, c.y - y), math.max(0, y + tall - c.y - c.h)
        skip = math.floor(above / h * fh + 0.5)
        rows = rows - skip - below / h * fh
        y, tall = y + above, tall - above - below
    end
    rows = math.floor(rows + 0.5)
    if rows < 1 or tall * self.s < 1 then return end
    self.shots[#self.shots + 1] = { file = file, fw = fw, rows = rows, skip = skip, x = x, y = y, w = w, h = tall }
end

function Panel:cover(x, y, w, h, modal)
    local keep = {}
    for _, s in ipairs(self.shots) do
        if s.x >= x + w or s.x + s.w <= x or s.y >= y + h or s.y + s.h <= y then keep[#keep + 1] = s end
    end
    self.shots = keep
    if modal then self.hits, self.lists = {}, {} end
    self.hits[#self.hits + 1] = { x = x, y = y, w = w, h = h, wall = true }
end

-- Things to click -------------------------------------------------------------------------------

function Panel:hit(id, x, y, w, h, o)
    self.hits[#self.hits + 1] = { id = id, x = x, y = y, w = w, h = h, o = o or {}, clip = self.clip, list = self.list }
    return self.hot == id
end

-- The ground of a small card: right, above the bar. Returns its place.
function Panel:card_box()
    local w, h = math.min(360, self.w - 32), 132
    local x, y = self.w - w - 24, math.max(16, self.h - h - 150)
    self.area = { x = x, y = y, w = w, h = h }
    self:box(x, y, w, h, { fill = "161618", alpha = 0.96, r = 12, line = "34343a" })
    return x, y, w, h
end

function Panel:row(id, x, y, w, h, fn, o)
    o = o or {}
    o.click = fn
    local hot = self:hit(id, x, y, w, h, o)
    if hot then self:box(x, y, w, h, { fill = o.fill or "2b2b31", r = o.r or 8 }) end
    return hot
end

function Panel:button(id, x, y, label, fn, o)
    o = o or {}
    local size, h, pad = o.size or 14, o.h or 34, o.pad or 12
    local w = self:size(label, size, o.weight) + pad * 2 + (o.icon and 21 or 0)
    if o.right then x = x - w end
    local hot = self:hit(id, x, y, w, h, { click = fn, keys = o.keys })
    self:box(x, y, w, h, { fill = hot and (o.hot or "34343b") or o.fill or "232327", r = o.r or 7,
        line = o.line or hot and not self.by_mouse and "ffffff" or nil })
    if o.icon then self:icon(o.icon, x + pad, y + h / 2 - 7.5, 15, o.color) end
    self:text(x + pad + (o.icon and 21 or 0), y + h / 2, label, { size = size, weight = o.weight, color = o.color })
    return w
end

-- A minus (by -1) or a plus, 34 x 34; it repeats while it is held. can: false at the end, then it is grey.
function Panel:step(id, x, y, by, can, fn)
    local hot = self:hit(id, x, y, 34, 34, can and { click = fn, hold = true } or { skip = true })
    self:box(x, y, 34, 34, { fill = can and hot and "34343b" or "232327", r = 7, line = can and hot and not self.by_mouse and "ffffff" or nil })
    local color = can and "ffffff" or "6b6c73"
    self:box(x + 11, y + 16.1, 12, 1.8, { fill = color })
    if by > 0 then self:box(x + 16.1, y + 11, 1.8, 12, { fill = color }) end
end

function Panel:switch(id, x, y, on, fn)
    local hot = self:hit(id, x - 6, y - 6, 54, 36, { click = fn })
    self:box(x, y, 42, 24, { fill = on and "ff0000" or "3a3a41", r = 12, line = hot and not self.by_mouse and "ffffff" or nil })
    self:box(x + (on and 21 or 3), y + 3, 18, 18, { fill = "ffffff", r = 9 })
    return hot
end

-- A line with a knob; y is its middle. at: where the knob is, 0 to 1. mark: a small line across it. set(part): the pointer has
-- put it there, called while one drags. step(by): wheel and left or right key, 1 or -1. ends(by): Home and End. double: double click on the knob.
function Panel:slider(id, x, y, w, o)
    local K = 8
    local knob = x + clamp(o.at, 0, 1) * w
    local function put(_, px) o.set(clamp((px - x) / w, 0, 1)) end
    local function on_knob(px) return px and math.abs(px - knob) <= K end
    local hot = self:hit(id, x - K, y - 16, w + 2 * K, 32, { drag = put, wheel = function(_, by) o.step(by) end,
        grab = function(p, px)
            p.presses = { p.presses and p.presses[2], on_knob(px) and px or nil }
            if on_knob(px) then return px - knob end
            put(p, px)
            return 0
        end,
        -- Both presses on the knob, in one place: two quick ones along the line are two places.
        double = function(p)
            local a, b = p.presses[1], p.presses[2]
            if a and b and math.abs(a - b) < 4 then o.double(); return true end
        end,
        keys = { LEFT = function() o.step(-1) end, RIGHT = function() o.step(1) end, HOME = function() o.ends(-1) end, END = function() o.ends(1) end } })
    if o.mark then self:box(x + o.mark * w - 1, y - 6, 2, 12, { fill = "8a8a94" }) end
    self:box(x, y - 2, w, 4, { fill = "ffffff", alpha = 0.4 })
    self:box(x, y - 2, knob - x, 4, { fill = "ff0000" })
    self:box(knob - 7, y - 7, 14, 14, { fill = "ff0000", r = 7, line = hot and not self.by_mouse and "ffffff" or nil, line_w = 2 })
    self.knobs[id] = { x = knob - 7, y = y - 7 }
end

function Panel:scroll(id, x, y, w, h, tall, fn)
    local most = math.max(0, tall - h)
    local top = clamp(self.tops[id] or 0, 0, most)
    self.tops[id] = top
    local old_clip, old_list = self.clip, self.list
    -- A little air, so that the outline of a card at the edge is not cut.
    self.clip = { x = x - 8, y = y - 5, w = w + 16, h = h + 10 }
    self.list = { id = id, x = x, y = y, w = w, h = h, most = most }
    self.lists[#self.lists + 1] = self.list
    fn(y - top, top, top + h)
    self.clip, self.list = old_clip, old_list
    if most > 0 then
        local bar = math.max(28, h * h / tall)
        self:box(x + w + 8, y + (h - bar) * top / most, 4, bar, { fill = "55555c", r = 2 })
    end
end

function ui.text(value) return { value = value or "", at = #letters(value or "") } end

function Panel:field(id, x, y, w, field, o)
    o = o or {}
    local hot = self:hit(id, x, y, w, 42, { click = function(p, mx)
        local t, best, near = letters(field.value), 0, 1e9
        local from = mx and mx - field.x0
        for i = 0, from and #t or -1 do
            local wide = p:size(table.concat(t, "", 1, i), 15)
            local d = math.abs((field.rtl and field.wide - wide or wide) - from)
            if d < near then best, near = i, d end
        end
        if from then field.at = best else field.at = #t end
    end, enter = o.enter, field = field, change = o.change })
    self:box(x, y, w, 42, { fill = "141416", r = 8, line = hot and "8a8a94" or "45454c" })
    local tx = x + 12
    if o.icon then self:icon(o.icon, tx, y + 12, 18, "ffffff"); tx = tx + 28 end
    local room = x + w - 12 - tx
    local t = letters(field.value)
    field.at = clamp(field.at, 0, #t)
    if #t == 0 then self:text(tx, y + 21, o.hint or "", { color = "a3a4ab", w = room }) end
    local before, wide = self:size(table.concat(t, "", 1, field.at), 15), self:size(field.value, 15)
    field.rtl, field.wide = ui.is_rtl(field.value), wide
    local caret = field.rtl and wide - before or before
    local slide = math.max(0, caret - room + 2)
    field.x0 = tx - slide
    local old = self.clip
    self.clip = { x = tx - 2, y = y, w = room + 4, h = 42 }
    if #t > 0 then self:text(field.x0, y + 21, field.value) end
    if hot then self:box(field.x0 + caret, y + 11, 1.5, 20, { fill = "ffffff" }) end
    self.clip = old
    return hot
end

local function type_into(self, hit, key, char)
    local f, o = hit.o.field, hit.o
    local t = letters(f.value)
    f.at = clamp(f.at, 0, #t)
    local was = f.value
    if char then
        local new = letters(ui.clean(char))
        for i, c in ipairs(new) do table.insert(t, f.at + i, c) end
        f.at = f.at + #new
    elseif key == "BS" then if f.at > 0 then table.remove(t, f.at); f.at = f.at - 1 end
    elseif key == "DEL" then table.remove(t, f.at + 1)
    elseif key == "LEFT" or key == "RIGHT" then f.at = clamp(f.at + ((key == "RIGHT") ~= (f.rtl or false) and 1 or -1), 0, #t)
    elseif key == "HOME" then f.at = 0
    elseif key == "END" then f.at = #t
    elseif key == "ENTER" then if o.enter then o.enter(self) end
    else return false end
    f.value = table.concat(t)
    if f.value ~= was and o.change then o.change(self) end
    self:redraw()
    return true
end

function Panel:dialog(d) self.asked = d; self.hot, self.by_mouse = "ask1", false; self:redraw() end

function Panel:draw_dialog()
    local d = self.asked
    local w = math.min(460, self.w - 40)
    local lines, line = {}, ""
    for word in ui.clean(d.text or ""):gmatch("%S+") do
        local try = line == "" and word or line .. " " .. word
        if self:size(try, 15) > w - 48 and line ~= "" then lines[#lines + 1], line = line, word else line = try end
    end
    if line ~= "" then lines[#lines + 1] = line end
    local h = 118 + #lines * 22
    local x, y = (self.w - w) / 2, (self.h - h) / 2
    self:cover(x, y, w, h, true)
    self:hit("outside", 0, 0, self.w, self.h, { skip = true, click = function(p) p:answer(#d.buttons) end })
    self:hit("inside", x, y, w, h, { skip = true })
    self:box(x, y, w, h, { fill = "1b1b1e", r = 12, line = "45454c" })
    self:text(x + 24, y + 32, d.title, { size = 18, weight = 600, w = w - 48 })
    for i, l in ipairs(lines) do self:text(x + 24, y + 42 + i * 22, l, { color = "c9cad0", w = w - 48 }) end
    local bx = x + w - 24
    for i = #d.buttons, 1, -1 do
        bx = bx - 10 - self:button("ask" .. i, bx, y + h - 54, d.buttons[i][1], function(p) p:answer(i) end,
            { right = true, fill = i == 1 and "c40000" or "2b2b31", hot = i == 1 and "e00000" or "3a3a41" })
    end
end

function Panel:answer(i)
    local d = self.asked
    self.asked = nil
    self:redraw()
    if d.buttons[i][2] then d.buttons[i][2](self) end
end

function Panel:note(str)
    self.said = str
    if self.said_timer then self.said_timer:kill() end
    self.said_timer = mp.add_timeout(4, function() self.said = nil; self:redraw() end)
    self:redraw()
end

function Panel:draw_note()
    local w = math.min(self:size(ui.clean(self.said), 15), self.w - 80)
    local x, y = (self.w - w) / 2 - 18, self.h - 64
    self:cover(x, y, w + 36, 40)
    self:box(x, y, w + 36, 40, { fill = "2b2b31", r = 20, line = "45454c" })
    self:text(x + 18, y + 20, self.said, { w = w + 1 })
end

-- Pointer and keys --------------------------------------------------------------------------------

function Panel:under(x, y)
    for i = #self.hits, 1, -1 do
        local h = self.hits[i]
        local c = h.clip
        if x >= h.x and x < h.x + h.w and y >= h.y and y < h.y + h.h
            and (not c or x >= c.x and x < c.x + c.w and y >= c.y and y < c.y + c.h) then
            return not h.wall and h or nil
        end
    end
end

function Panel:find(id)
    for _, h in ipairs(self.hits) do if h.id == id and id then return h end end
end

function Panel:point()
    local m = mp.get_property_native("mouse-pos") or {}
    if not m.x then return end
    if self.dragging then
        local h = self:find(self.dragging.id)
        if h then h.o.drag(self, m.x / self.s - self.dragging.off) end
        return
    end
    local over = m.hover and self:under(m.x / self.s, m.y / self.s)
    local id = over and not (over.o.skip and not over.o.click) and over.id or nil
    -- A text field keeps the typing until something else is reached.
    local now = self:find(self.hot)
    if not id and now and now.o.field then return end
    if id ~= self.hot or not self.by_mouse then
        self.hot, self.by_mouse = id, true
        self:redraw()
    end
end

-- only_outside: a button that does nothing on an item.
function Panel:press(only_outside)
    local m = mp.get_property_native("mouse-pos") or {}
    if not m.x then return end
    local x, y = m.x / self.s, m.y / self.s
    local h = self:under(x, y)
    if not h then
        for _, w in ipairs(self.hits) do if w.wall and x >= w.x and x < w.x + w.w and y >= w.y and y < w.y + w.h then return end end
        if self.outside then self.outside(self) end
        return
    end
    if only_outside then return end
    self.hot, self.by_mouse = h.id, true
    if h.o.grab then self.dragging = { id = h.id, off = h.o.grab(self, x) } end
    if h.o.click then h.o.click(self, x, y) end
    if h.o.hold then
        -- Again and again until the button is let go or the pointer leaves it.
        local function again()
            local now = self:find(h.id)
            if self.hot ~= h.id or not now or not now.o.click then return self:release() end
            now.o.click(self)
            self:redraw()
        end
        self.holding = mp.add_timeout(0.4, function() self.holding = mp.add_periodic_timer(0.1, ui.guard(again)); again() end)
    end
    self:redraw()
end

-- The left button was let go, wherever that was, or the panel closes.
function Panel:release()
    self.dragging = nil
    if self.holding then self.holding:kill(); self.holding = nil end
end

function Panel:double_click()
    local m = mp.get_property_native("mouse-pos") or {}
    local h = m.x and self:under(m.x / self.s, m.y / self.s)
    if h and h.o.double and h.o.double(self) then self:release(); self:redraw() end
end

function Panel:to(id)
    self.hot, self.by_mouse = id, false
    local h = self:find(id)
    if h and h.list and h.list.most > 0 then
        local l = h.list
        local top = self.tops[l.id]
        if h.y < l.y then top = top - (l.y - h.y) - 4 end
        if h.y + h.h > l.y + l.h then top = top + h.y + h.h - l.y - l.h + 4 end
        self.tops[l.id] = clamp(top, 0, l.most)
    end
    self:redraw()
end

-- The nearest item in the direction of the arrow; sideways distance counts double.
function Panel:move(dx, dy)
    local from = self:find(self.hot)
    if not from then
        for _, h in ipairs(self.hits) do
            if h.id and not h.o.skip and self:seen(h.x, h.y, h.w, h.h) and (not self.start or h.id:find(self.start)) then return self:to(h.id) end
        end
        for _, h in ipairs(self.hits) do if h.id and not h.o.skip then return self:to(h.id) end end
        return
    end
    local best, near
    local function gap(a, aw, b, bw) return math.max(0, a - (b + bw), b - (a + aw)) end
    for _, h in ipairs(self.hits) do
        if h ~= from and h.id and not h.o.skip then
            local ahead = dx ~= 0 and ((h.x + h.w / 2) - (from.x + from.w / 2)) * dx
                or ((h.y + h.h / 2) - (from.y + from.h / 2)) * dy
            local along = dx ~= 0 and gap(h.x, h.w, from.x, from.w) or gap(h.y, h.h, from.y, from.h)
            local aside = dx ~= 0 and gap(h.y, h.h, from.y, from.h) or gap(h.x, h.w, from.x, from.w)
            -- Sideways a card leads to one of its own row, or to the list at the left: rows of folders and of videos differ in height and width.
            local other_row = from.o.card and dx ~= 0 and aside > 0 and (h.o.card or dx > 0)
            if ahead > 1 and (along > 0 or aside == 0) and not other_row then
                local far = along + aside * 2 + (dx ~= 0 and math.abs(h.y - from.y) or math.abs(h.x - from.x)) * 0.1
                    + ((h.list or {}).id ~= (from.list or {}).id and 40 or 0)
                if not near or far < near then best, near = h, far end
            end
        end
    end
    if best then self:to(best.id) end
end

function Panel:wheel(by)
    local m = mp.get_property_native("mouse-pos") or {}
    local h = m.x and self:under(m.x / self.s, m.y / self.s)
    if h and h.o.wheel then h.o.wheel(self, -by); return self:redraw() end
    for i = #self.lists, 1, -1 do
        local l = self.lists[i]
        local x, y = (m.x or 0) / self.s, (m.y or 0) / self.s
        if l.most > 0 and x >= l.x - 8 and x < l.x + l.w + 16 and y >= l.y and y < l.y + l.h then
            self.tops[l.id] = clamp(self.tops[l.id] + by * 70, 0, l.most)
            return self:redraw()
        end
    end
end

local MOVES = { UP = { 0, -1 }, DOWN = { 0, 1 }, LEFT = { -1, 0 }, RIGHT = { 1, 0 } }

function Panel:key(key)
    local h = self:find(self.hot)
    if h and h.o.field and type_into(self, h, key) then return end
    if key == "ESC" then
        if self.asked then return self:answer(#self.asked.buttons) end
        return self.escape(self)
    end
    if h and h.o.keys and h.o.keys[key] then self.by_mouse = false; return h.o.keys[key](self) end
    if self.keys[key] and not self.asked then return self.keys[key](self) end
    if MOVES[key] then return self:move(unpack(MOVES[key])) end
    if key == "ENTER" or key == "SPACE" then
        if not h then return self:move(0, 1) end
        self.by_mouse = false
        if h.o.click then h.o.click(self) end
        return self:redraw()
    end
    local l = self.lists[#self.lists]
    local jump = l and ({ PGUP = -l.h * 0.9, PGDWN = l.h * 0.9, HOME = -1e9, END = 1e9 })[key]
    if jump then self.tops[l.id] = clamp(self.tops[l.id] + jump, 0, l.most); self:redraw() end
end

local KEYS = { "UP", "DOWN", "LEFT", "RIGHT", "ENTER", "SPACE", "ESC", "PGUP", "PGDWN", "HOME", "END", "BS", "DEL" }

function Panel:grab()
    local n = 0
    local function on(key, fn, o)
        n = n + 1
        self.names[n] = self.name .. "-key" .. n
        mp.add_forced_key_binding(key, self.names[n], ui.guard(function(e)
            if self.acted and not (e and e.event == "up") then self.acted() end
            fn(e)
        end), o)
    end
    local keys = KEYS
    if self.card then
        keys = { "ENTER", "ESC" }
        for key in pairs(self.keys) do if key ~= "ENTER" then keys[#keys + 1] = key end end
    end
    for _, key in ipairs(keys) do on(key, function() self:key(key) end, { repeatable = key ~= "ENTER" and key ~= "SPACE" and key ~= "ESC" }) end
    on("KP_ENTER", function() self:key("ENTER") end)
    if self.card then
        on("MBTN_LEFT", function(e) if e.event == "down" or e.event == "press" then self:press() end end, { complex = true })
        return
    end
    on("TAB", function() self:move(0, 1) end, { repeatable = true })
    on("WHEEL_UP", function() self:wheel(-1) end)
    on("WHEEL_DOWN", function() self:wheel(1) end)
    on("MBTN_LEFT", function(e)
        if e.event == "down" or e.event == "press" then self:press() end
        if e.event == "up" and self.dragging and not e.canceled then self:point() end
        if e.event ~= "down" then self:release() end
    end, { complex = true })
    on("MBTN_LEFT_DBL", function() self:double_click() end)
    if self.hangs then on("MBTN_MID", function() self:press(true) end) end
    local late
    self.on_right = function(e)
        -- Pressed while the panel was closing: the press belongs to inputevent.lua, which has the button now.
        if not self.opened and e.event == "down" then late = true end
        if late then
            if e.event == "up" then late = false end
            return mp.commandv("script-message-to", "inputevent", "key-binding", "MBTN_RIGHT",
                e.event:sub(1, 1) .. (e.is_mouse and "m" or "-") .. (e.canceled and "c" or "-"))
        end
        if self.opened and self.right_click and (e.event == "up" or e.event == "press") and not e.canceled then self.right_click(self) end
    end
    on("MBTN_RIGHT", self.on_right, { complex = true })
    self.right = self.names[n]
    on("Ctrl+v", function()
        local h = self:find(self.hot)
        if h and h.o.field then type_into(self, h, nil, mp.get_property("clipboard/text", "")) end
    end)
    -- mpv would open its console or its menu for these: behind the panel, unseen, and with all the keys.
    on("`", function()
        local h = self:find(self.hot)
        if h and h.o.field then type_into(self, h, nil, "`") end
    end)
    on("Ctrl+p", function() end)
end

-- When another script took keys after this panel was opened.
function Panel:on_top()
    mp.commandv("enable-section", "input_forced_" .. mp.get_script_name(), "allow-hide-cursor+allow-vo-dragging")
end

-- Plain letters go to a text field only while one is the current item; otherwise they keep their meaning.
function Panel:listen()
    local h = self:find(self.hot)
    local want = self.opened and h and h.o.field and true or false
    if want == (self.typing or false) then return end
    self.typing = want
    local name = self.name .. "-typing"
    if want then
        mp.add_forced_key_binding("any_unicode", name, ui.guard(function(e)
            local now = self:find(self.hot)
            if e.event ~= "up" and e.key_text and now and now.o.field then type_into(self, now, nil, e.key_text) end
        end), { repeatable = true, complex = true })
    else
        mp.remove_key_binding(name)
    end
end

-- Opening, closing, showing -------------------------------------------------------------------------

function Panel:measure()
    local d = mp.get_property_native("osd-dimensions") or {}
    if (d.w or 0) < 1 or (d.h or 0) < 1 then return false end
    local dpi = mp.get_property_number("display-hidpi-scale", 1)
    -- Small windows show less instead of tiny letters, large ones show more instead of huge letters.
    self.s = dpi * clamp(math.min(d.w / 1280, d.h / 720) / dpi, 0.85, 1.6)
    self.w, self.h = d.w / self.s, d.h / self.s
    return true
end

function Panel:show()
    if not self.opened or not self:measure() then return end
    no_video = not mp.get_property_native("current-tracks/video")
    self.out, self.shots, self.hits, self.lists, self.knobs, self.clip, self.list = {}, {}, {}, {}, {}, nil, nil
    -- An error would end the whole script, and with it the keys and the way back.
    local fine, err = xpcall(self.draw, debug.traceback, self)
    if not fine then mp.msg.error(err) end
    if self.said then self:draw_note() end
    if self.asked then self:draw_dialog() end
    self.osd.res_x, self.osd.res_y = self.w, self.h
    self.osd.data = table.concat(self.out, "\n")
    self.osd:update()
    ui.draws = ui.draws + 1
    if self.card then self:reach(self.area) end
    self:show_pictures()
    self:listen()
    if self.by_mouse then self:point() end
    if self.hangs and not self.on_focus then self:watch_focus() end
end

-- A click on another window, the desktop or the taskbar, and Alt+Tab: mpv only sees that the focus goes. It has to have been here
-- first: a right click into a window without it opens the menu, and the focus may come after that.
-- Begun after the first drawing: mpv asks its window, and that waits for the next frame of the video.
function Panel:watch_focus()
    local had
    self.on_focus = ui.guard(function(_, here) if here then had = true elseif had and here == false then self:close() end end)
    mp.observe_property("focused", "native", self.on_focus)
end

-- Where the pointer belongs to this panel; nil: the whole window.
function Panel:reach(a)
    local s = self.s
    local x0, y0, x1, y1 = -1e6, -1e6, 1e6, 1e6
    if a then x0, y0, x1, y1 = a.x * s, a.y * s, (a.x + a.w) * s, (a.y + a.h) * s end
    mp.input_set_section_mouse_area("input_forced_" .. mp.get_script_name(), math.floor(x0), math.floor(y0), math.ceil(x1), math.ceil(y1))
end

function Panel:show_pictures()
    local s, first, last = self.s, self.pictures[1], self.pictures[2]
    local free, now = {}, {}
    local function key(p) return table.concat({ p.file, p.skip, p.rows, math.floor(p.x * s + 0.5), math.floor(p.y * s + 0.5),
        math.floor(p.w * s + 0.5), math.floor(p.h * s + 0.5) }, "|") end
    for _, p in ipairs(self.shots) do now[key(p)] = p end
    for id = first, last do
        local k = self.shown[id]
        if id == 42 then -- thumbfast's
        elseif k and now[k] then now[k] = nil else free[#free + 1] = id end
    end
    for k, p in pairs(now) do
        local id = table.remove(free, 1)
        if not id then break end
        mp.command_native({ name = "overlay-add", id = id, x = math.floor(p.x * s + 0.5), y = math.floor(p.y * s + 0.5),
            file = p.file, offset = p.skip * p.fw * 4, fmt = "bgra", w = p.fw, h = p.rows, stride = p.fw * 4,
            dw = math.floor(p.w * s + 0.5), dh = math.max(1, math.floor(p.h * s + 0.5)) })
        self.shown[id] = k
    end
    for _, id in ipairs(free) do
        if self.shown[id] then mp.commandv("overlay-remove", id); self.shown[id] = nil end
    end
end

function Panel:redraw()
    if self.waiting or not self.opened then return end
    self.waiting = mp.add_timeout(0, function() self.waiting = nil; self:show() end)
end

function Panel:open()
    if self.opened then return self:redraw() end
    self.opened, self.by_mouse = true, false
    self:grab()
    mp.flush_keybindings()
    -- mpv calls an observer once at the start; the pointer only counts when it moves after that.
    local first = true
    self.on_mouse = ui.guard(function() if first then first = false else self:point() end end)
    self.on_window = function() self:redraw() end
    mp.observe_property("mouse-pos", "native", self.on_mouse)
    mp.observe_property("osd-dimensions", "native", self.on_window)
    if self.still then
        self.moves = mp.get_property_native("input-builtin-dragging")
        mp.set_property_native("input-builtin-dragging", false)
    end
    self:redraw()
end

function Panel:close()
    if not self.opened then return end
    self.opened, self.hot, self.asked, self.said = false, nil, nil, nil
    if self.waiting then self.waiting:kill(); self.waiting = nil end
    if self.said_timer then self.said_timer:kill() end
    self.hits = {}
    self:release()
    if self.on_focus then mp.unobserve_property(self.on_focus); self.on_focus = nil end
    if self.moves then mp.set_property_native("input-builtin-dragging", true); self.moves = nil end
    self:listen()
    for _, n in ipairs(self.names) do mp.remove_key_binding(n) end
    if self.right then mp.add_forced_key_binding(nil, self.right, self.on_right, { complex = true }) end
    -- At once, as when opening: mpv would wait until this script has nothing to do, and a press before that is lost.
    mp.flush_keybindings()
    mp.unobserve_property(self.on_mouse)
    mp.unobserve_property(self.on_window)
    self.osd:remove()
    if self.card then self:reach(nil) end
    self.shots = {}
    self:show_pictures()
    if self.closed then self.closed() end
end

function ui.new(o)
    local p = setmetatable({ name = o.name, draw = o.draw, escape = o.escape or Panel.close, right_click = o.right_click, outside = o.outside, closed = o.closed, acted = o.acted,
        keys = o.keys or {}, card = o.card, hangs = o.hangs, still = o.still, knobs = {}, start = o.start, pictures = o.pictures or { 0, -1 }, tops = {}, names = {}, shown = {}, hits = {},
        lists = {}, shots = {}, w = 1280, h = 720, s = 1 }, Panel)
    p.osd = mp.create_osd_overlay("ass-events")
    p.osd.z = o.z or 0
    panels[#panels + 1] = p
    return p
end

return ui
