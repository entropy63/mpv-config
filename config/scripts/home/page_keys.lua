-- The Keys page: what every key does; click one, press the new key.
local keys = require "keys"
local settings = require "settings"
local ui = require "ui"
local M = {}

local asking -- the row that waits for a key
local GREY = "a3a4ab"

local function stop(p)
    if not asking then return end
    asking = nil
    mp.commandv("disable-section", "home-key")
    p:redraw()
end
M.stop = stop

local function note(p, fine)
    if not fine then require("pages").unsaved() end
end

local function got(p, id, key)
    if key == keys.key(id) then return end
    local words, other = keys.used(key)
    if not words or other == id then return note(p, keys.set(id, key)) end
    p:dialog { title = keys.show(key) .. " is already in use", text = "It does: " .. words .. ". Use it for “" .. keys.words_of(id) .. "” instead?",
        buttons = { { "Use it here", function() note(p, keys.set(id, key)) end }, { "Leave it" } } }
end

-- While a row waits, this section takes every key and nothing else hears it.
local waiting_panel
mp.add_key_binding(nil, "take-key", ui.guard(function(e)
    local p, id, key = waiting_panel, asking, e.key_name or ""
    if not id or e.event == "up" or e.event == "repeat" or key:match("^MOUSE") or key == "" then return end
    if key:match("TABLET") then return end
    stop(p)
    if key == "ESC" or key:match("MBTN_") or key == "CLOSE_WIN" then return end
    got(p, id, key)
end), { complex = true })

local function ask(p, id)
    asking, waiting_panel = id, p
    mp.commandv("define-section", "home-key", "any_unicode script-binding home/take-key\nunmapped script-binding home/take-key\n", "force")
    mp.commandv("enable-section", "home-key", "exclusive")
    p:redraw()
end

function M.draw(p, x, w)
    p:text(x, 41.5, "Keys", { size = 22, weight = 600 })
    local right = x + w
    if keys.any_changed() then
        right = right - p:button("keys:all", right, 25, "Reset all", function(p)
            p:dialog { title = "Reset all keys?", text = "Every key goes back to what it was before you changed it here.",
                buttons = { { "Reset all", function() note(p, keys.reset()) end }, { "Leave them" } } }
        end, { right = true }) - 16
    end
    p:text(right, 42.5, asking and "Press the new key, or Esc" or "Click a key to change it", { size = 14, color = GREY, align = "r" })

    local two = w >= 640
    local cw = two and (w - 40) / 2 or w
    -- The other keys of a line stand beside its own one, or under the words when there is no room.
    local function measure(a)
        local r = { a = a, id = a.id and "keys:" .. a.id, h = 34 }
        if not a.id then return r end
        r.wait = asking == a.id
        r.label = r.wait and "press a key" or keys.show(keys.key(a.id))
        local more = keys.more(a)
        for i, k in ipairs(more) do more[i] = keys.show(k) end
        if more[1] then
            r.more = "or " .. table.concat(more, ", ")
            r.below = p:size(a.words, 14.5) + p:size(r.more, 13) + p:size(r.label, 13, 600) + (keys.changed(a.id) and 62 or 0) + 54 > cw
            if r.below then r.h = 50 end
        end
        return r
    end
    local function add(block, head, list)
        if #list == 0 then return end
        block[#block + 1] = { head = head, h = 35 }
        for _, a in ipairs(list) do block[#block + 1] = measure(a) end
    end
    local function height(b) local h = 0; for _, r in ipairs(b) do h = h + r.h end; return h end
    local function both(a, b) return two and math.max(height(a), height(b)) or height(a) + height(b) end

    local blocks = { {}, {} }
    for c = 1, 2 do for _, g in ipairs(keys.GROUPS[c]) do add(blocks[c], g, g == "With the mouse" and keys.locked or keys.list(g)) end end
    local advanced, open = keys.list("Advanced"), settings.get("advanced")
    local rest = { {}, {} }
    if open then
        local parts = {}
        for _, name in ipairs(keys.PARTS) do parts[name] = {} end
        for _, a in ipairs(advanced) do table.insert(parts[a.part], a) end
        -- The next part goes where there is more room.
        for _, name in ipairs(keys.PARTS) do add(rest[two and height(rest[2]) < height(rest[1]) and 2 or 1], name, parts[name]) end
    end
    local upper = both(blocks[1], blocks[2]) + 12

    local function row(r, bx, y)
        if not p:seen(bx - 8, y, cw + 16, r.h) then
            if r.id then p:hit(r.id, bx - 8, y, cw + 16, r.h, { click = function() ask(p, r.a.id) end }) end
            return
        end
        if r.head then return p:text(bx, y + 20.5, r.head, { weight = 600 }) end
        local a, id = r.a, r.id
        local label = id and r.label or a[2]
        local kw = p:size(label, 13, 600) + 20
        local hot = id and p:hit(id, bx - 8, y, cw + 16, r.h, { click = function() ask(p, a.id) end,
            keys = { DEL = function() note(p, keys.reset(a.id)) p:redraw() end } })
        local changed = id and keys.changed(a.id)
        if hot then p:box(bx - 8, y + 1, cw + 16, r.h - 2, { fill = "1f1f23", r = 7, line = not p.by_mouse and "55555c" or nil }) end
        local lx = bx + cw - kw
        if id then
            p:box(lx, y + 4, kw, 26, { fill = r.wait and "3a1013" or "232327", r = 6, line = r.wait and "ff0000" or changed and "8a8a94" or "3a3a41" })
        end
        p:text(lx + 10, y + 17, label, { size = 13, weight = 600, color = not id and GREY or label == "none" and GREY or nil })
        if changed and not r.wait then
            local back = p:hit(id .. ":reset", lx - 62, y + 2, 54, 30, { click = function() note(p, keys.reset(a.id)) end })
            p:text(lx - 35, y + 17, "Reset", { size = 13, align = "c", color = back and "ffffff" or GREY })
            lx = lx - 62
        end
        if r.below then p:text(bx, y + 36, r.more, { size = 13, color = GREY, w = cw })
        elseif r.more then lx = lx - p:text(lx - 10, y + 17, r.more, { size = 13, color = GREY, align = "r" }) - 10 end
        p:text(bx, y + 17, id and a.words or a[1], a.raw and { size = 12, color = GREY, w = lx - bx - 10 } or { size = 14.5, color = "d5d6db", w = lx - bx - 10 })
    end
    local function columns(two_blocks, top)
        for c = 1, 2 do
            local y = top + (c == 2 and not two and height(two_blocks[1]) or 0)
            for _, r in ipairs(two_blocks[c]) do row(r, two and x + (c - 1) * (cw + 40) or x, y); y = y + r.h end
        end
    end

    p:scroll("keys", x, 69, w, p.h - 69 - 8, upper + 44 + both(rest[1], rest[2]) + 12, function(top)
        columns(blocks, top)
        local y = top + upper
        local hot = p:hit("keys:advanced", x - 8, y, w + 16, 38, { click = function() require("pages").keep("advanced", not open) end })
        p:box(x, y - 5, w, 1, { fill = "222226" })
        if hot then p:box(x - 8, y + 1, w + 16, 36, { fill = "1f1f23", r = 7, line = not p.by_mouse and "55555c" or nil }) end
        p:box(x, y + 18.1, 12, 1.8, { fill = "ffffff" })
        if not open then p:box(x + 5.1, y + 13, 1.8, 12, { fill = "ffffff" }) end
        p:text(x + 24, y + 19, "Advanced", { weight = 600 })
        p:text(x + w, y + 19, #advanced .. " more", { size = 13, color = GREY, align = "r" })
        columns(rest, y + 44)
    end)
end

return M
