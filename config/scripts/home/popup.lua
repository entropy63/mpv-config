-- What opens over a page: a list under a button or at the pointer.
local popups = {}
local GREY = "a3a4ab"

-- A click beside it closes it and goes back to at_id.
function popups.ground(p, x, y, w, h, at_id)
    p:cover(x, y, w, h, true)
    p:hit("popup:away", 0, 0, p.w, p.h, { skip = true, click = function() p.popup = nil; p:to(at_id) end })
    p:hit("popup:in", x, y, w, h, { skip = true })
    p:box(x, y, w, h, { fill = "161618", r = 10, line = "34343a" })
end

-- A list that opens under a button. items: { label, tick or number, fn }
function popups.list(p, right, y, title, items, at_id)
    local w, h = 260, math.min(#items * 36 + 16 + (title and 30 or 0), p.h - 32, 420)
    y = math.max(16, math.min(y, p.h - h - 16))
    local x = math.max(16, right - w)
    popups.ground(p, x, y, w, h, at_id)
    local top = y + 8
    if title then p:text(x + 18, y + 22, title, { size = 13, color = GREY, w = w - 30 }); top = top + 30 end
    p:scroll("popup", x + 7, top, w - 14 - 8, math.max(h - 16 - (title and 30 or 0), 0), #items * 36, function(ty)
        for i, it in ipairs(items) do
            local ry = ty + (i - 1) * 36
            p:row("popup:" .. i, x + 7, ry, w - 22, 35, it.fn, { r = 6 })
            if it.mark == true then p:icon("tick", x + 15, ry + 9, 17)
            elseif it.mark then p:text(x + 24, ry + 17.5, it.mark, { weight = 600, align = "c", color = "ff5a5a" }) end
            p:text(x + 42, ry + 17.5, it.label, { w = w - 70 })
        end
    end)
end

-- first: what the keys begin on.
function popups.open(p, fn, first)
    local from = p:find(p.hot)
    p.popup, p.popup_y = fn, from and from.y + from.h + 6 or 100
    p.tops.popup = 0
    if not p.by_mouse then p.hot = first or "popup:1" end
    p:redraw()
end

return popups
