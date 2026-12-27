-- Playback info: everything mpv's own statistics show, in one tight box.
--
-- This is a changed version of player/lua/stats.lua from mpv 0.42.0
-- (https://github.com/mpv-player/mpv, first https://github.com/Argon-/mpv-stats).
-- Changed in December 2026: new layout and drawing code, pages built as data,
-- the i key shows or hides. mpv.conf needs load-stats-overlay=no, so that mpv's
-- own copy does not take the name "stats" and this file gets its keys.
--
-- License: LGPL version 2.1 or later, like the original. It comes WITHOUT ANY
-- WARRANTY; see the GNU Lesser General Public License for more details.
--
-- Every page is a table of groups. A group has a name and either pairs
-- {label, value} that flow and wrap, or rows of cells. The same table is drawn
-- in the window (draw_window) and as plain text for the terminal (terminal_text).

local mp = require 'mp'
local msg = require 'mp.msg'
local utils = require 'mp.utils'
local input = require 'mp.input'

local o = {
    key_page_1 = "1",
    key_page_2 = "2",
    key_page_3 = "3",
    key_page_4 = "4",
    key_page_5 = "5",
    key_page_0 = "0",
    key_scroll_up = "UP",
    key_scroll_down = "DOWN",
    key_search = "/",
    key_exit = "ESC",
    scroll_lines = 1,

    duration = 4,                    -- for the bindings that show a page for a while
    redraw_delay = 1,
    ass_formatting = true,           -- no: plain text, also in the window
    file_tag_max_length = 128,       -- only show file tags shorter than this length in bytes
    file_tag_max_count = 16,
    show_frame_info = true,
    term_clip = true,
    track_info_selected_only = true,

    plot_perfdata = false,
    plot_vsync_ratio = false,
    plot_vsync_jitter = false,
    plot_cache = true,
    plot_tonemapping_lut = false,
    skip_frames = 5,

    font = "Segoe UI",
    font_values = "Segoe UI Semibold",
    font_size = 17.3,                -- in a window 720 high
    vidscale = "auto",

    bindlist = "no",                 -- print page 4 to the terminal and quit mpv
}

local options_changed
require "mp.options".read_options(o, nil, function () options_changed() end)

local format = string.format
local floor = math.floor
local max = math.max
local min = math.min

local timer                          -- redraws, or closes after o.duration
local cache_timer
local timed = false                  -- shown for a while only
local pages
local page_key = o.key_page_1
local searched_text
local recorder
local tone_mapping_before
local cached = {}                    -- see the end of this file
local ahead_buf, speed_buf, ratio_buf, jitter_buf
local perf_bufs = {}


-- Text width ---------------------------------------------------------------

local overlay = mp.create_osd_overlay("ass-events")
local ruler = mp.create_osd_overlay("ass-events")
local widths = {}                    -- per weight: characters, words, whole texts

-- libass does not find a semibold by its weight, only by its name.
local function font_tags(weight)
    return format("\\fn%s\\b%d", weight == 600 and o.font_values or o.font, weight)
end

local function escape(s)
    return (tostring(s):gsub("%c", " "):gsub("\\", "\\\226\129\160"):gsub("{", "\\{"))
end

-- libass pads the right side of its bounds, only the left side is exact: the text
-- stands at the right edge, and what counts is where it begins.
-- It drops what is outside the window, so long words are measured smaller.
local function measure(text, weight)
    local w, h = mp.get_osd_size()
    ruler.res_x, ruler.res_y = w, h
    ruler.hidden, ruler.compute_bounds = true, true
    local size = min(60, h / 4)
    while true do
        ruler.data = format("{\\rDefault\\an9\\pos(%d,0)\\bord0\\shad0\\blur0\\q2%s\\fs%f}%s",
                            w, font_tags(weight), size, text)
        local box = ruler:update()
        local found = box and box.x0 and w - box.x0 or 0
        if found < w * 0.9 or size < 2 then
            return found / size
        end
        size = size / 3
    end
end

local function piece_width(piece, weight, times)
    local known = widths[weight]
    if not known[piece] then
        local text = escape(piece):gsub(" ", "\\h"):rep(times)
        known[piece] = (measure("H" .. text .. "H", weight) - known.frame) / times
        known.count = known.count + 1
    end
    return known[piece]
end

-- Width in drawing pixels. Every digit counts as a 0: numbers may change
-- without moving what stands beside them.
local function text_width(text, weight)
    text = tostring(text):gsub("%d", "0")
    local known = widths[weight]
    if not known or known.count > 3000 then
        known = {frame = measure("HH", weight), count = 0, texts = {}}
        widths[weight] = known
    end
    if known.texts[text] then
        return known.texts[text]
    end
    local sum = 0
    for word, space in text:gsub("%c", " "):gmatch("([^ ]*)( ?)") do
        if word:find("[\128-\255]") then
            sum = sum + piece_width(word, weight, 1)
        else
            for char in word:gmatch(".") do
                sum = sum + piece_width(char, weight, 8)
            end
        end
        if space ~= "" then
            sum = sum + piece_width(" ", weight, 8)
        end
    end
    known.texts[text] = sum * o.font_size
    known.count = known.count + 1
    return known.texts[text]
end

local function characters(text)
    local list = {}
    for char in text:gmatch("[%z\1-\127\194-\244][\128-\191]*") do
        list[#list + 1] = char
    end
    return list
end

-- The largest n up to `top` for which fits(n) holds, at least 1.
local function largest(top, fits)
    local low, high = 1, top
    while low < high do
        local middle = floor((low + high + 1) / 2)
        if fits(middle) then low = middle else high = middle - 1 end
    end
    return low
end

local shortened = {}

local function shorten_middle(text, weight, room)
    if text_width(text, weight) <= room then
        return text
    end
    local key = format("%d %d %s", weight, room, text)
    if not shortened[key] then
        local chars = characters(text)
        local function keep(n)
            local tail = floor(n / 2)
            return table.concat(chars, "", 1, n - tail) .. "…" ..
                   table.concat(chars, "", #chars - tail + 1)
        end
        shortened[key] = keep(largest(min(#chars - 1, 400), function (n)
            return text_width(keep(n), weight) <= room
        end))
    end
    return shortened[key]
end

-- Breaks text into lines, at spaces where possible. The first line has less room.
local function wrap(text, weight, first_room, room)
    local lines, line, used, limit = {}, "", 0, first_room
    local space = text_width(" ", weight)

    local function finish()
        lines[#lines + 1] = line
        line, used, limit = "", 0, room
    end

    for word in tostring(text):gsub("%c", " "):gmatch("[^ ]+") do
        local width = text_width(word, weight)
        if line ~= "" and used + space + width > limit then
            finish()
        end
        while width > limit do
            local chars = characters(word)
            if #chars < 2 then break end
            local n = largest(#chars - 1, function (count)
                return text_width(table.concat(chars, "", 1, count), weight) <= limit
            end)
            -- better after a comma or slash, when there is one near
            for i = n, floor(n / 2) + 1, -1 do
                if chars[i]:find("[,:;/\\]") then
                    n = i
                    break
                end
            end
            line = table.concat(chars, "", 1, n)
            finish()
            word = table.concat(chars, "", n + 1)
            width = text_width(word, weight)
        end
        used = line == "" and width or used + space + width
        line = line == "" and word or line .. " " .. word
    end
    lines[#lines + 1] = line
    return lines
end


-- Drawing ------------------------------------------------------------------

-- Sizes in a window 720 high, colours as blue, green, red.
local LINE, PAIR_GAP, LABEL_GAP, NAME_COLUMN = 19, 18, 6, 66
local PAD_X, PAD_TOP, PAD_BOTTOM, MARGIN, RULE = 14, 10, 9, 18, 11
local GRAPH_WIDTH, GRAPH_HEIGHT = 122, 13
local GREY, WHITE, RED, RULE_COLOR = "ABA4A3", "FFFFFF", "5A5AFF", "312C2C"
local BOX_COLOR, BOX_ALPHA, GRAPH_COLOR = "0C0B0B", "1F", "262626"

local LABEL = {color = GREY, weight = 400}
local VALUE = {color = WHITE, weight = 600}
local PLAIN = {color = WHITE, weight = 400}
local NAME = {color = RED, weight = 700}

-- What stays as it is while the same file plays: the width of each pair, and
-- the text size at which a page fitted into the window.
local steady = {path = nil, widths = {}, fits = {}}

-- A pair keeps the widest place it had in this file, so nothing jumps back and forth.
local function pair_width(group, pair)
    local key = page_key .. "\n" .. group.name .. "\n" .. pair.label
    local width = max(steady.widths[key] or 0, text_width(pair.value, VALUE.weight),
                      pair.widest and text_width(pair.widest, VALUE.weight) or 0)
    steady.widths[key] = width
    return width
end

-- Appends lines {texts = {{x, text, style}}, graph, width} for flowing pairs.
local function flow_pairs(lines, group, x0, room)
    local line, x
    local function new_line()
        line, x = {texts = {}, width = 0}, 0
        lines[#lines + 1] = line
    end
    new_line()
    for _, pair in ipairs(group.pairs) do
        local label = text_width(pair.label, LABEL.weight) + LABEL_GAP
        local value = pair.value
        if pair.shorten then
            value = shorten_middle(value, VALUE.weight, room - label)
            pair = {label = pair.label, value = value}
        end
        local width = pair_width(group, pair)
        local graph = pair.graph and GRAPH_WIDTH + LABEL_GAP or 0
        if x > 0 and (x + label + width + graph > room or pair.graph) then
            new_line()
        end
        line.texts[#line.texts + 1] = {x0 + x, pair.label, LABEL}
        if label + width + graph <= room then
            line.texts[#line.texts + 1] = {x0 + x + label, value, VALUE}
            x = x + label + width
            line.width = x0 + x + graph
            if pair.graph then
                line.graph, line.graph_x = pair.graph, x0 + x + LABEL_GAP
                x = room
            end
            x = x + PAIR_GAP
        else
            local hang = label < room / 3 and label or 0
            for i, part in ipairs(wrap(value, VALUE.weight, room - label, room - hang)) do
                if i > 1 then new_line() end
                line.texts[#line.texts + 1] = {x0 + (i > 1 and hang or label), part, VALUE}
                line.width = x0 + room
            end
            x = room
        end
    end
end

-- Appends lines for rows of cells. All but the last column share their places.
local function table_rows(lines, page, group, x0, room)
    for _, row in ipairs(group.rows) do
        local x = x0
        local line = {texts = {}}
        for i, column in ipairs(page.columns) do
            local cell, style = row[i], row.style or column.style
            if i < #page.columns then
                local shift = column.right and
                    column.width - text_width(cell, column.style.weight) or 0
                if row.weight and i == row.weight_column then
                    style = {color = style.color, weight = row.weight}
                end
                line.texts[#line.texts + 1] = {x + shift, cell, style}
                x = x + column.width + PAIR_GAP
            else
                local left = room - (x - x0) - (row.graph and GRAPH_WIDTH + LABEL_GAP or 0)
                for n, part in ipairs(wrap(cell, style.weight, left, left)) do
                    if n > 1 then
                        lines[#lines + 1] = line
                        line = {texts = {}}
                    end
                    line.texts[#line.texts + 1] = {x, part, style}
                    line.width = x + text_width(part, style.weight)
                end
                if row.graph then
                    line.graph, line.graph_x = row.graph, line.width + LABEL_GAP
                    line.width = line.graph_x + GRAPH_WIDTH
                end
            end
        end
        lines[#lines + 1] = line
    end
end

local function layout(page, room)
    local name_width = NAME_COLUMN
    for _, group in ipairs(page.groups) do
        name_width = max(name_width, text_width(group.name, NAME.weight) + LABEL_GAP * 2)
    end
    name_width = min(name_width, room / 3)

    for i, column in ipairs(page.columns or {}) do
        column.width = 0
        for _, group in ipairs(i < #page.columns and page.groups or {}) do
            for _, row in ipairs(group.rows) do
                column.width = max(column.width, text_width(row[i], column.style.weight))
            end
        end
        if page.head then
            column.width = max(column.width, text_width(page.head[i], LABEL.weight))
        end
    end

    local head
    if page.head then
        head = {}
        table_rows(head, page, {rows = {page.head}}, name_width, room - name_width)
    end

    local lines = {}
    for _, group in ipairs(page.groups) do
        local first = #lines + 1
        if group.rows then
            table_rows(lines, page, group, name_width, room - name_width)
        else
            flow_pairs(lines, group, name_width, room - name_width)
        end
        for i = first, #lines do
            lines[i].name = shorten_middle(group.name, NAME.weight, name_width - LABEL_GAP)
            lines[i].starts_group = i == first
        end
    end
    return lines, head
end

local function line_height(line, is_first)
    return LINE + (line.starts_group and not is_first and RULE or 0)
end

-- First and last line to show for the wished offset, in `room` drawing pixels.
local function visible_lines(lines, wished, room)
    local from, height = #lines, 0
    for i = #lines, 1, -1 do
        height = height + line_height(lines[i])
        if height > room + RULE then break end
        from = i
    end
    from = max(1, min(wished or 1, from))
    local to
    height = 0
    for i = from, #lines do
        height = height + line_height(lines[i], i == from)
        if height > room and to then break end
        to = i
    end
    return from, to or 0
end

local function box_path(w, h, r)
    local c = r * 0.45
    return format("m %.1f 0 l %.1f 0 b %.1f 0 %.1f %.1f %.1f %.1f l %.1f %.1f " ..
                  "b %.1f %.1f %.1f %.1f %.1f %.1f l %.1f %.1f b %.1f %.1f 0 %.1f 0 %.1f " ..
                  "l 0 %.1f b 0 %.1f %.1f 0 %.1f 0",
                  r, w - r, w - c, w, c, w, r, w, h - r,
                  w, h - c, w - c, h, w - r, h, r, h, c, h, h - c, h - r,
                  r, c, c, r)
end

-- graph: ring buffer with pos (newest), len and max; avg and scale as wished.
local function graph_path(graph, width, height)
    local step = width / max(graph.len - 1, 1)
    local scale = graph.scale or 0.8
    if graph.max > 0 then
        if graph.avg and graph.avg > 0 then
            scale = min(scale, graph.max / (2 * graph.avg))
        end
        scale = scale * height / graph.max
    end
    local path = {format("m %.1f %.1f l", width, height)}
    local x, i = width, graph.pos
    for _ = 1, graph.len do
        if graph[i] then
            path[#path + 1] = format("%.1f %.1f", x, height - scale * graph[i])
            x = x - step
        end
        i = (i - 2) % graph.len + 1
    end
    path[#path + 1] = format("%.1f %.1f", x + step, height)
    return table.concat(path, " ")
end

local PAGE_ORDER = {o.key_page_1, o.key_page_2, o.key_page_3, o.key_page_4, o.key_page_5}

local function footer_texts(page, overflows)
    local texts, x = {}, 0
    local function add(text, style, gap)
        texts[#texts + 1] = {x, text, style}
        x = x + text_width(text, 700) + gap
    end
    for _, key in ipairs(PAGE_ORDER) do
        add(key .. " " .. pages[key].desc, key == page_key and {color = WHITE, weight = 700}
            or LABEL, 16)
    end
    if page_key == o.key_page_0 then
        add(o.key_page_0 .. " " .. pages[page_key].desc, {color = WHITE, weight = 700}, 16)
    end
    if overflows then
        add(o.key_scroll_up .. "/" .. o.key_scroll_down .. " to scroll", LABEL, 16)
    end
    if page.search then
        add(o.key_search .. " to search", LABEL, 16)
    end
    return texts, x - 16
end

-- mpv's own short messages ("Volume: 60%") stand at the top left, where the box
-- is. While it is open they go to the right, and to the bottom beside a full width,
-- there above the buttons and the seek line of ModernZ's bar, and where the box
-- leaves room above most of the bar's shade, which lies over messages too.
local ABOVE_BAR, ABOVE_SHADE = 72, 150   -- of a window 720 high
local moved = {}

local function put_message_back(prop)
    -- Changed by someone else meanwhile: theirs stays.
    if moved[prop] and mp.get_property(prop) == moved[prop].to then
        mp.set_property(prop, moved[prop].from)
    end
    moved[prop] = nil
end

local function move_message(prop, to)
    local now = mp.get_property(prop)
    if not moved[prop] then
        moved[prop] = {from = now}
    elseif now ~= moved[prop].to or now == to then
        return
    end
    moved[prop].to = to
    mp.set_property(prop, to)
end

local last_drawing                   -- {data, width, height}

local function clear_window()
    overlay:remove()
    last_drawing = nil
    put_message_back("osd-align-x")
    put_message_back("osd-align-y")
    put_message_back("osd-margin-y")
end

local function draw_window(page)
    local w, h = mp.get_osd_size()
    if not w or w < 1 or h < 1 then return end

    local by_window = o.vidscale == "yes" or
        o.vidscale == "auto" and mp.get_property_native("osd-scale-by-window")
    local dpi = mp.get_property_number("display-hidpi-scale", 1)
    -- Text never gets smaller than 12 pixels (of a screen at 100 %) by itself.
    local unit = max(by_window and h / 720 or dpi, 12 / 13 * dpi)

    -- What a message of mpv's own takes at the bottom, kept free below a full width.
    local message_scale = mp.get_property_native("osd-scale-by-window") and h / 720 or 1
    local message_margin = max(floor(ABOVE_BAR * h / 720 / message_scale), mp.get_property_number("osd-margin-y", 0))
    local message = (message_margin + mp.get_property_number("osd-font-size", 0)) * message_scale

    local fixed = PAD_TOP + PAD_BOTTOM + RULE + LINE
    local lines, head, room, height, footer, footer_width
    local wide = w * 820 / 1280 < 728 * unit
    local window = format("%s %d %d %g", page_key, w, h, unit)
    if steady.fits[window] then
        unit, wide = unpack(steady.fits[window])
    end

    -- Too high: first use the full width, then smaller text.
    while true do
        local box = wide and w - 2 * MARGIN * unit or w * 820 / 1280
        lines, head = layout(page, box / unit - 2 * PAD_X)
        room = h / unit - 2 * MARGIN - fixed - (head and LINE or 0)
        if wide then room = room + MARGIN - max(MARGIN, message / unit) end
        height = 0
        for i, line in ipairs(lines) do
            height = height + line_height(line, i == 1)
        end
        footer, footer_width = footer_texts(page, page.scroll and height > room)
        local footer_fits = footer_width <= box / unit - 2 * PAD_X
        if (page.scroll or height <= room) and footer_fits or unit < 0.4 then break end
        if wide then unit = unit * 0.94 end
        wide = true
    end
    steady.fits[window] = {unit, wide}

    local from, to = 1, #lines
    if page.scroll then
        from, to = visible_lines(lines, pages[page_key].offset, room)
        pages[page_key].offset = from
    end

    local inner = footer_width
    for _, line in ipairs(lines) do inner = max(inner, line.width or 0) end
    for _, line in ipairs(head or {}) do inner = max(inner, line.width or 0) end

    local events = {""}              -- the box comes first, its height last
    local left, y = (MARGIN + PAD_X) * unit, MARGIN + PAD_TOP

    local function shape(x, top, color, alpha, path)
        return format("{\\rDefault\\an7\\pos(%.1f,%.1f)\\bord0\\shad0\\blur0\\1c&H%s&\\1a&H%s&\\p1}%s",
                      x, top, color, alpha, path)
    end
    local function put_text(x, text, style)
        if text == "" then return end
        events[#events + 1] = format(
            "{\\rDefault\\an7\\pos(%.1f,%.1f)\\bord0\\shad0\\blur0\\q2%s\\fs%.2f\\1c&H%s&\\1a&H00&}%s",
            left + x * unit, (y + (LINE - o.font_size) / 2) * unit,
            font_tags(style.weight), o.font_size * unit, style.color, escape(text))
    end
    local function put_rule()
        events[#events + 1] = shape(left, (y + RULE / 2) * unit, RULE_COLOR, "00",
            format("m 0 0 l %.1f 0 %.1f %.1f 0 %.1f", inner * unit, inner * unit,
                   max(1, unit), max(1, unit)))
        y = y + RULE
    end
    local function put_line(line)
        for _, text in ipairs(line.texts) do put_text(unpack(text)) end
        if line.graph then
            local gw, gh = GRAPH_WIDTH * unit, GRAPH_HEIGHT * unit
            local top = (y + (LINE - GRAPH_HEIGHT) / 2) * unit
            events[#events + 1] = shape(left + line.graph_x * unit, top, GRAPH_COLOR, "00",
                format("m 0 0 l %.1f 0 %.1f %.1f 0 %.1f", gw, gw, gh, gh))
            events[#events + 1] = shape(left + line.graph_x * unit, top, WHITE, "00",
                                        graph_path(line.graph, gw, gh))
        end
        y = y + LINE
    end

    for _, line in ipairs(head or {}) do put_line(line) end
    for i = from, to do
        local line = lines[i]
        if line.starts_group and i > from then put_rule() end
        if line.starts_group or i == from then put_text(0, line.name, NAME) end
        put_line(line)
    end
    put_rule()
    for _, text in ipairs(footer) do put_text(unpack(text)) end
    y = y + LINE

    events[1] = shape(MARGIN * unit, MARGIN * unit, BOX_COLOR, BOX_ALPHA,
        box_path((inner + 2 * PAD_X) * unit, (y + PAD_BOTTOM - MARGIN) * unit, 9 * unit))

    local data = table.concat(events, "\n")
    if not last_drawing or last_drawing[1] ~= data or last_drawing[2] ~= w or last_drawing[3] ~= h then
        overlay.res_x, overlay.res_y = w, h
        overlay.z = -1               -- under the bar, menus and the console
        overlay.data = data
        overlay:update()
        last_drawing = {data, w, h}
    end

    move_message("osd-align-x", "right")
    if wide then
        move_message("osd-align-y", "bottom")
        local free = (h - (y + PAD_BOTTOM) * unit) / message_scale - mp.get_property_number("osd-font-size", 0) * 1.3
        local high = floor(ABOVE_SHADE * h / 720 / message_scale)
        move_message("osd-margin-y", format("%d", max(message_margin, min(high, floor(free)))))
    else
        put_message_back("osd-align-y")
        put_message_back("osd-margin-y")
    end
end


-- Plain text ---------------------------------------------------------------

local BOLD, NORMAL = "\027[1m", "\027[0m"

local function terminal_text(page, everything)
    -- in brackets: an absent value comes with an error text as second result
    local columns = max(40, (mp.get_property_native("term-size/w", 80)))
    local lines = {}

    local function pad(text, width, right)
        local fill = (" "):rep(width - #characters(text))
        return right and fill .. text or text .. fill
    end

    if page.columns then
        local cells = {}
        for i = 1, #page.columns - 1 do
            cells[i] = page.head and #characters(page.head[i]) or 0
            for _, group in ipairs(page.groups) do
                for _, row in ipairs(group.rows) do
                    cells[i] = max(cells[i], #characters(row[i]))
                end
            end
        end
        local function add_row(row)
            local parts = {}
            for i, cell in ipairs(row) do
                parts[i] = cells[i] and pad(cell, cells[i], page.columns[i].right) or cell
                if row.weight_column == i and row.weight >= 700 then
                    parts[i] = BOLD .. parts[i] .. NORMAL
                end
            end
            lines[#lines + 1] = "    " .. table.concat(parts, "  ")
        end
        if page.head then add_row(page.head) end
        for _, group in ipairs(page.groups) do
            lines[#lines + 1] = BOLD .. group.name .. NORMAL
            for _, row in ipairs(group.rows) do add_row(row) end
        end
    else
        for _, group in ipairs(page.groups) do
            lines[#lines + 1] = BOLD .. group.name .. NORMAL
            local used = columns
            for _, pair in ipairs(group.pairs) do
                local value = tostring(pair.value):gsub("%c", " ")
                local length = #characters(pair.label .. value) + 2
                if used + 3 + length > columns then
                    lines[#lines + 1] = "    "
                    used = 4
                else
                    lines[#lines] = lines[#lines] .. "   "
                    used = used + 3
                end
                lines[#lines] = lines[#lines] .. BOLD .. pair.label .. ":" .. NORMAL .. " " .. value
                used = used + length
            end
        end
    end

    local from, to = 1, #lines
    if page.scroll and not everything then
        local rows = max(1, mp.get_property_native("term-size/h", 24) - 3)
        from = max(1, min(pages[page_key].offset or 1, #lines - rows + 1))
        to = min(#lines, from + rows - 1)
        pages[page_key].offset = from
    end
    local clip = o.term_clip and mp.get_property("term-clip-cc") or ""
    return clip .. pages[page_key].desc .. "\n" .. clip ..
           table.concat(lines, "\n" .. clip, from, to)
end


-- Values -------------------------------------------------------------------

-- An absent value adds nothing. opts: shorten (long names), widest (the widest
-- text to expect, to keep the place), graph.
local function add(group, label, value, opts)
    if value == nil or value == "" then
        return false
    end
    opts = opts or {}
    group.pairs[#group.pairs + 1] = {label = label, value = tostring(value),
        shorten = opts.shorten, widest = opts.widest, graph = opts.graph}
    return true
end

local function osd(prop)
    return mp.get_property_osd(prop, "")
end

local function new_group(page, name)
    local group = {name = name, pairs = {}}
    page.groups[#page.groups + 1] = group
    return group
end

-- "a, b, c" without the absent ones.
local function join(...)
    local parts = {}
    for i = 1, select("#", ...) do
        local part = select(i, ...)
        if part ~= nil and part ~= "" then
            parts[#parts + 1] = tostring(part)
        end
    end
    return table.concat(parts, ", ")
end

local function thousands(number)
    local text = tostring(number)
    local rest
    repeat
        text, rest = text:gsub("^(-?%d+)(%d%d%d)", "%1,%2")
    until rest == 0
    return text
end

local function sorted_keys(t)
    local keys = {}
    for key in pairs(t) do keys[#keys + 1] = key end
    table.sort(keys)
    return keys
end

local function codec(track)
    return join(track["codec-desc"], track["codec-profile"])
end

local function other_decoder(track)
    return track["codec-desc"] and track["codec"] ~= track["decoder"] and track["decoder"] or nil
end

-- A stream goes by the name that scripts/home/main.lua gives it: the end of its address,
-- mpv's name and without a title also its title, may hold a key.
local function file_names()
    local name, title = osd("filename"), osd("media-title")
    local own = mp.get_property("user-data/name")
    return own or name, title ~= name and title or nil
end

local function add_file(page, with_cache, with_tags)
    local group = new_group(page, "File")
    -- Page 5 has the long names in full.
    local names = {shorten = not with_tags}
    local name, title = file_names()
    add(group, "Name", name, names)
    add(group, "Title", title, names)

    if with_tags then
        add(group, "Duration", osd("duration"))
        local shown = 0
        for _, tag in ipairs(mp.get_property_native("display-tags") or {}) do
            local value = mp.get_property("metadata/by-key/" .. tag)
            if tag ~= "Title" and shown < o.file_tag_max_count
               and value and #value < o.file_tag_max_length
            then
                add(group, (tag:gsub("_", " ")), value)
                shown = shown + 1
            end
        end
    end

    local editions = mp.get_property_number("editions")
    local edition = mp.get_property_number("current-edition")
    if edition and editions and editions > 1 then
        add(group, "Edition", join(format("%d of %d", edition + 1, editions),
                                   osd("edition-list/" .. edition .. "/title")), names)
    end

    local chapter = mp.get_property_number("chapter")
    if chapter and chapter >= 0 then
        add(group, "Chapter", join((chapter + 1) .. " of " .. osd("chapter-list/count"),
                                   osd("chapter-list/" .. chapter .. "/title")), names)
    end

    add(group, "Size", osd("file-size"))
    add(group, "Format", osd("file-format"))

    if with_cache then
        local state = mp.get_property_native("demuxer-cache-state") or {}
        local bytes = state["fw-bytes"] or 0
        local seconds = mp.get_property_number("demuxer-cache-duration", 0)
        if bytes + seconds > 0 then
            local speed = mp.get_property_native("demuxer-via-network") and
                utils.format_bytes_humanized(state["raw-input-rate"] or 0) .. "/s"
            add(group, "Cache", join(utils.format_bytes_humanized(bytes),
                                     format("%.1f s", seconds), speed or nil),
                {widest = speed and "000.000 MiB, 000.0 s, 000.000 KiB/s" or
                          "000.000 MiB, 000.0 s"})
        end
    end
end

local function add_rate(group, label, unit, given, measured)
    if given ~= "" and measured ~= "" and given ~= measured then
        add(group, label, format("%s %s (%s measured)", given, unit, measured))
    elseif given ~= "" then
        add(group, label, given .. " " .. unit)
    elseif measured ~= "" then
        add(group, label, format("%s %s measured", measured, unit))
    end
end

local function crop_equal(a, b)
    return a["crop-x"] == b["crop-x"] and a["crop-y"] == b["crop-y"] and
           a["crop-w"] == b["crop-w"] and a["crop-h"] == b["crop-h"]
end

local function crop_covers(r, w, h)
    return r["crop-x"] == 0 and r["crop-y"] == 0 and r["crop-w"] == w and r["crop-h"] == h
end

local function add_size(group, label, w, h, ratio, ratio_name, scale)
    if not w then return end
    if ratio then
        ratio = format("%.2f:1", ratio) .. (ratio_name and " (" .. ratio_name .. ")" or "")
    end
    add(group, label, join(w .. " x " .. (h or "?"), ratio) ..
                      (scale and format(" (%.2fx)", scale) or ""))
end

local function add_crop(group, label, r)
    add(group, label, format("%d x %d at %d, %d",
                             r["crop-w"], r["crop-h"], r["crop-x"], r["crop-y"]))
end

local function add_pixels(group, r)
    local chroma = r["chroma-location"]
    add(group, "Pixels", join(r["hw-pixelformat"] or r["pixelformat"], r["colorlevels"],
                              chroma ~= "unknown" and chroma or nil))
    add(group, "Colours", r["colormatrix"])
    local points, any = {}, false
    for _, color in ipairs({"red", "green", "blue", "white"}) do
        local x, y = r["prim-" .. color .. "-x"], r["prim-" .. color .. "-y"]
        any = any or x or y
        points[#points + 1] = format("%.3f %.3f", x or 0, y or 0)
    end
    add(group, "Primaries", join(r["primaries"], any and table.concat(points, ", ") or nil))
    add(group, "Transfer", r["gamma"])
end

-- From the PQ curve's 0 to 1 to cd/m².
local function pq_to_nits(x)
    local m1, m2 = 2610 / 4096 / 4, 2523 / 4096 * 128
    local c1, c2, c3 = 3424 / 4096, 2413 / 4096 * 32, 2392 / 4096 * 32
    x = x ^ (1 / m2)
    return (max(x - c1, 0) / (c2 - c3 * x)) ^ (1 / m1) * 10000
end

local function add_hdr(group, hdr, is_screen)
    if not hdr then return end
    local function differs(value, usual)
        return value and math.abs(value - usual) > 1e-4
    end

    local light
    if differs(hdr["min-luma"], 0.203) or differs(hdr["max-luma"], 203) then
        local dark = hdr["min-luma"] or 0
        light = format("%s%.2g to %.0f cd/m²", is_screen and "" or "mastered for ",
                       dark <= 1e-6 and 0 or dark, hdr["max-luma"] or 0)
    end
    local cll, fall = hdr["max-cll"] or 0, hdr["max-fall"] or 0
    add(group, is_screen and "Brightness" or "HDR10",
        join(light, cll > 0 and format("MaxCLL %.0f cd/m²", cll) or nil,
             fall > 0 and "MaxFALL " .. fall .. " cd/m²" or nil))

    local r, g, b, average = hdr["scene-max-r"], hdr["scene-max-g"], hdr["scene-max-b"],
                             hdr["scene-avg"]
    if r or g or b or average then
        add(group, "HDR10+", format("max red, green, blue %.1f / %.1f / %.1f cd/m², average %.1f cd/m²",
                                    r or 0, g or 0, b or 0, average or 0))
    end

    local top, middle = hdr["max-pq-y"], hdr["avg-pq-y"]
    if top and middle then
        add(group, "Scene light",
            format("max %.2f cd/m² (%.2f%% PQ), average %.2f cd/m² (%.2f%% PQ)",
                   pq_to_nits(top), top * 100, pq_to_nits(middle), middle * 100))
    end
end

local function add_filters(group, prop)
    local filters = {}
    for _, filter in ipairs(mp.get_property_native(prop) or {}) do
        local name = filter.name
        if filter.enabled == false then name = name .. " (disabled)" end
        if filter.label then name = "@" .. filter.label .. ": " .. name end
        local params = {}
        for _, key in ipairs(sorted_keys(filter.params or {})) do
            params[#params + 1] = key .. "=" .. filter.params[key]
        end
        if #params > 0 then name = name .. " [" .. table.concat(params, " ") .. "]" end
        filters[#filters + 1] = name
    end
    add(group, "Filters", table.concat(filters, ", "))
end

-- Sums of the last, average and peak time of all passes of a frame.
local function pass_sums(passes)
    local last, avg, peak = 0, 0, 0
    for _, pass in ipairs(passes) do
        last, avg, peak = last + pass["last"], avg + pass["avg"], peak + pass["peak"]
    end
    return last, avg, peak
end

local function micros(nanos)
    return tostring(floor(nanos / 1000))
end

local FRAME_KINDS = {fresh = "New frame", redraw = "Redraw"}

local function frame_kind(kind)
    return FRAME_KINDS[kind] or kind:gsub("^%l", string.upper)
end

local function add_display(page)
    local vo = mp.get_property_native("current-vo")
    if not vo then return end
    local group = new_group(page, "Display")
    add(group, "Output", vo)
    -- Windows calls them \\.\DISPLAY1
    add(group, "Screen", ((cached["display-names"] or ""):gsub("\\\\%.\\", "")))
    add(group, "Context", mp.get_property_native("current-gpu-context"))
    add_rate(group, "Refresh", "Hz", osd("display-fps"), osd("estimated-display-fps"))
    add(group, "A-V", osd("avsync"), {widest = "+0.00000"})
    local decoder, output = osd("decoder-frame-drop-count"), osd("frame-drop-count")
    if decoder ~= "" then
        add(group, "Dropped", join(decoder .. " decoder",
                                   output ~= "" and output .. " output" or nil))
    end

    if mp.get_property_bool("display-sync-active", false) then
        local video, audio = osd("video-speed-correction"), osd("audio-speed-correction")
        add(group, "Speed correction", join(video ~= "" and video .. " video" or nil,
                                            audio ~= "" and audio .. " audio" or nil))
        add(group, "Mistimed", osd("mistimed-frame-count"))
        add(group, "Delayed", osd("vo-delayed-frame-count"))
        add(group, "VSync ratio", osd("vsync-ratio"),
            {graph = not timed and o.plot_vsync_ratio and ratio_buf})
        add(group, "Jitter", osd("vsync-jitter"),
            {graph = not timed and o.plot_vsync_jitter and jitter_buf})
    end

    local passes = mp.get_property_native("vo-passes") or {}
    for _, kind in ipairs(sorted_keys(passes)) do
        local last, avg, peak = pass_sums(passes[kind])
        add(group, frame_kind(kind) .. " time",
            format("%s last, %s average, %s peak μs", micros(last), micros(avg), micros(peak)),
            {widest = kind == "fresh" and "0000 last, 0000 average, 00000 peak μs"})
    end

    if mp.get_property_native("deinterlace-active") then
        add(group, "Deinterlacing", osd("deinterlace"))
    end

    local scale = not mp.get_property_native("fullscreen") and cached["current-window-scale"]
    local window = mp.get_property_native("osd-dimensions")
    local target = mp.get_property_native("video-target-params")
    local shown = {
        ["crop-x"] = window["ml"], ["crop-y"] = window["mt"],
        ["crop-w"] = window["w"] - window["ml"] - window["mr"],
        ["crop-h"] = window["h"] - window["mt"] - window["mb"],
    }
    if not target then
        add_size(group, "Output size", shown["crop-w"], shown["crop-h"], nil, nil, scale)
        return
    end
    add_size(group, "Output size", target["w"], target["h"], target["sar"], target["sar-name"],
             scale)
    if not crop_covers(shown, target["w"], target["h"]) then
        add_crop(group, "Picture in window", shown)
    end
    add_pixels(group, target)
    add_hdr(group, target, true)
end

local function add_frame_info(group)
    local info = mp.get_property_native("video-frame-info") or {}
    local number, count = osd("estimated-frame-number"), osd("estimated-frame-count")
    local position
    if number ~= "" then
        position = thousands(number) .. (count ~= "" and " of " .. thousands(count) or "")
    end
    local kind = info["picture-type"] and "type " .. info["picture-type"]
    add(group, "Frame", join(position, kind, info["interlaced"] and "interlaced" or nil),
        {widest = position and join(thousands(count) .. " of " .. thousands(count), kind)})
    for _, code in ipairs({{"gop-timecode", "GOP timecode"}, {"smpte-timecode", "SMPTE timecode"},
                           {"estimated-smpte-timecode", "Estimated SMPTE timecode"}}) do
        if info[code[1]] then
            add(group, code[2], info[code[1]])
            break
        end
    end
end

local function dolby_vision(track)
    local profile, level = track["dolby-vision-profile"], track["dolby-vision-level"]
    return join(profile and "profile " .. profile, level and "level " .. level)
end

local function add_video(page)
    local source = mp.get_property_native("video-params")
    local out = mp.get_property_native("video-out-params")
    -- With lavfi-complex there can be output without input.
    source = source or out
    if not source then return end

    local track = mp.get_property_native("current-tracks/video")
    local group = new_group(page, track and track.image and "Image" or "Video")
    if track then
        add(group, "Codec", codec(track))
        local card = cached["hwdec-current"]
        card = card and card ~= "" and card ~= "no" and "graphics card, " .. card or nil
        add(group, "Decoder", join(track["codec-desc"] and card or nil, other_decoder(track)))
    end

    add_size(group, "Size", source["w"], source["h"], source["sar"], source["sar-name"])
    if source["crop-w"] and not crop_covers(source, source["w"], source["h"]) then
        add_crop(group, "Crop", source)
    end
    if out and (source["w"] ~= out["dw"] or source["h"] ~= out["dh"]) then
        add_size(group, "Shown size", out["dw"], out["dh"], out["aspect"], out["aspect-name"])
        if out["crop-w"] and not crop_covers(out, source["w"], source["h"])
           and not crop_equal(source, out)
        then
            add_crop(group, "Shown crop", out)
        end
    end

    if track and track.image == false then
        add_rate(group, "Frame rate", "fps", osd("container-fps"), osd("estimated-vf-fps"))
    end
    if o.show_frame_info then add_frame_info(group) end
    add(group, "Bitrate", osd("video-bitrate"), {widest = "00.000 Mbps"})
    add_pixels(group, out or source)
    add_hdr(group, out)
    if track then add(group, "Dolby Vision", dolby_vision(track)) end
    add_filters(group, "vf")
end

local function add_audio(page)
    local source = mp.get_property_native("audio-params")
    local out = mp.get_property_native("audio-out-params") or source
    source = source or out
    if not source then return end

    local function change(prop)
        local a, b = source[prop] or out[prop], out[prop] or source[prop]
        return a ~= b and a .. " to " .. b or a
    end

    local group = new_group(page, "Audio")
    local track = mp.get_property_native("current-tracks/audio")
    if track then
        add(group, "Codec", codec(track))
        add(group, "Decoder", other_decoder(track))
    end
    add(group, "Output", osd("current-ao"))
    add(group, "Device", osd("audio-device"))
    local names, count = change("hr-channels"), change("channel-count")
    add(group, "Channels", names and count and names .. " (" .. count .. ")" or names or count)
    local rate = change("samplerate")
    add(group, "Samples", join(rate and rate .. " Hz", change("format")))
    local volume = osd("ao-volume")
    if volume ~= "" then
        add(group, "Volume", volume .. "%" .. (mp.get_property_native("ao-mute") and ", muted" or ""),
            {widest = "100%"})
    end
    if math.abs(mp.get_property_native("audio-delay") or 0) > 1e-6 then
        add(group, "Audio delay", osd("audio-delay"))
    end
    add(group, "Bitrate", osd("audio-bitrate"), {widest = "000 kbps"})
    add_filters(group, "af")
end

local function general_page()
    local page = {groups = {}}
    add_file(page, true, false)
    add_display(page)
    add_video(page)
    add_audio(page)
    return page
end

local function timing_page()
    local page = {
        groups = {}, scroll = true,
        columns = {{right = true, style = PLAIN}, {right = true, style = PLAIN},
                   {right = true, style = PLAIN}, {right = true, style = PLAIN}, {style = PLAIN}},
        head = {"Last μs", "Average μs", "Peak μs", "Share", "Step", style = LABEL},
    }
    local kinds = mp.get_property_native("vo-passes") or {}
    for _, kind in ipairs(sorted_keys(kinds)) do
        local last, avg, peak = pass_sums(kinds[kind])
        local rows = {}
        for _, pass in ipairs(kinds[kind]) do
            local share = last > 0 and pass["last"] / last or 0
            local graph
            if o.plot_perfdata then
                graph = {pos = pass["count"], len = pass["count"], max = pass["peak"],
                         avg = pass["avg"], scale = 0.9}
                for i, sample in ipairs(pass["samples"]) do graph[i] = sample end
            end
            rows[#rows + 1] = {micros(pass["last"]), micros(pass["avg"]), micros(pass["peak"]),
                               format("%d%%", share * 100), pass["desc"], graph = graph,
                               -- the heavier the step, the heavier its number
                               weight = 700 * math.sqrt(share) + 200, weight_column = 4}
        end
        rows[#rows + 1] = {micros(last), micros(avg), micros(peak), "", "Total", style = VALUE}
        page.groups[#page.groups + 1] = {name = frame_kind(kind), rows = rows}
    end
    return page
end

local function time_or_unknown(seconds)
    return type(seconds) == "number" and mp.format_time(seconds) or "?"
end

local function cache_page()
    local page = {groups = {}}
    local group = new_group(page, "Cache")
    local info = mp.get_property_native("demuxer-cache-state")
    if not info then
        add(group, "State", "unavailable")
        return page
    end

    local from, to = info["reader-pts"], info["cache-end"]
    local graphs = not timed and o.plot_cache
    local state = "reading"
    if info["debug-seeking"] then
        state = "seeking (to " .. mp.format_time(info["debug-seeking"]) .. ")"
    elseif info["eof"] then
        state = "end of file"
    elseif info["underrun"] then
        state = "underrun"
    elseif info["idle"] then
        state = "inactive"
    end
    local size = utils.format_bytes_humanized

    add(group, "Buffered", time_or_unknown(from) .. " - " .. time_or_unknown(to))
    add(group, "State", state, {widest = "end of file"})
    add(group, "Read ahead", time_or_unknown(from and to and to - from),
        {graph = graphs and ahead_buf})
    add(group, "Speed", size(info["raw-input-rate"] or 0) .. "/s",
        {graph = graphs and speed_buf, widest = "000.000 MiB/s"})
    add(group, "Memory", size(info["total-bytes"] or 0), {widest = "000.000 MiB"})
    add(group, "Memory ahead", size(info["fw-bytes"] or 0), {widest = "000.000 MiB"})
    local disk = info["file-cache-bytes"]
    add(group, "On disk", disk and size(disk) or "disabled")
    add(group, "Media seeks", info["debug-low-level-seeks"])
    add(group, "Stream seeks", info["debug-byte-level-seeks"])

    group = new_group(page, "Ranges")
    add(group, "Start cached", info["bof-cached"] and "yes" or "no")
    add(group, "End cached", info["eof-cached"] and "yes" or "no")
    for n, range in ipairs(info["seekable-ranges"] or {}) do
        add(group, "Range " .. n, mp.format_time(range["start"]) .. " - " ..
                                  mp.format_time(range["end"]))
    end
    return page
end

-- As a fraction, for pixel aspect ratios like 40:33.
local function fraction(x)
    local m00, m01, m10, m11 = 1, 0, 0, 1
    local a = floor(x)
    local rest = x - a
    while m10 * a + m11 <= 100000 do
        m00, m01 = m00 * a + m01, m00
        m10, m11 = m10 * a + m11, m10
        if rest == 0 then break end
        x = 1 / rest
        a = floor(x)
        rest = x - a
    end
    return format("%d:%d", m00, m10)
end

local TRACK_FLAGS = {"default", "forced", "dependent", "visual-impaired", "hearing-impaired",
                     "original", "commentary", "image", "albumart", "external"}

local function add_track(page, track, index)
    local group = new_group(page, track.image and "Image" or
                                  track["type"]:gsub("^%l", string.upper))
    local file, title = track["external-filename"], track["title"]
    if file and file:find("^%a[%w+.-]+://") then
        -- as in file_names(): the end of the address is no title
        local plain = file:gsub("%%(%x%x)", function (code) return string.char(tonumber(code, 16)) end)
        if title and plain:sub(-#title) == title then title = nil end
        file = file:gsub("[?#].*$", "")
    end
    add(group, "Title", title)
    add(group, "ID", track["id"])
    add(group, "Demuxer ID", track["src-id"])
    add(group, "Program ID", track["program-id"])
    add(group, "FFmpeg index", track["ff-index"])
    add(group, "File", file)
    local flags = {}
    for _, flag in ipairs(TRACK_FLAGS) do
        if track[flag] then flags[#flags + 1] = flag end
    end
    add(group, "Flags", table.concat(flags, ", "))
    add(group, "Codec", codec(track))
    add(group, "Decoder", other_decoder(track))
    add(group, "Language", track["lang"])
    add(group, "Channels", track["demux-channel-count"])
    add(group, "Channel layout", track["demux-channels"])
    add(group, "Samples", track["demux-samplerate"] and track["demux-samplerate"] .. " Hz")
    local function kbps(bits) return bits and format("%.2f kbps", bits / 1024) end
    add(group, "Bitrate", kbps(track["demux-bitrate"]))
    add(group, "HLS bitrate", kbps(track["hls-bitrate"]))
    add_size(group, "Size", track["demux-w"], track["demux-h"])
    if track["demux-w"] and track["demux-crop-w"] then
        add_crop(group, "Crop", {
            ["crop-x"] = track["demux-crop-x"] or 0, ["crop-y"] = track["demux-crop-y"] or 0,
            ["crop-w"] = track["demux-crop-w"], ["crop-h"] = track["demux-crop-h"] or 0})
    end
    if not track["image"] and track["demux-fps"] then
        add_rate(group, "Frame rate", "fps", osd("track-list/" .. index .. "/demux-fps"), "")
    end
    add(group, "Format", track["format-name"])
    add(group, "Rotation", track["demux-rotation"])
    add(group, "Pixel aspect ratio", track["demux-par"] and fraction(track["demux-par"]))
    for _, kind in ipairs({"track", "album"}) do
        local gain = track["replaygain-" .. kind .. "-gain"]
        local peak = track["replaygain-" .. kind .. "-peak"]
        add(group, "Replay gain, " .. kind, join(gain and gain .. " dB",
                                                 peak and "peak " .. peak .. " dB"))
    end
    add(group, "Dolby Vision", dolby_vision(track))
end

local function tracks_page()
    local page = {groups = {}, scroll = true}
    add_file(page, false, true)
    for i, track in ipairs(mp.get_property_native("track-list") or {}) do
        if track["selected"] or not o.track_info_selected_only then
            add_track(page, track, i - 1)
        end
    end
    return page
end

local function performance_page()
    local page = {groups = {}, scroll = true,
                  columns = {{right = true, style = LABEL}, {style = LABEL}, {style = VALUE}}}
    local rows = {}
    for i, data in ipairs(mp.get_property_native("perf-info") or {}) do
        local graph
        if o.plot_perfdata and data.value then
            graph = perf_bufs[data.name] or {0, pos = 1, len = 50, max = 0}
            perf_bufs[data.name] = graph
            graph.pos = graph.pos % graph.len + 1
            graph[graph.pos] = data.value
            graph.max = max(graph.max, data.value)
        end
        rows[i] = {tostring(i), data.name, tostring(data.text or data.value or ""), graph = graph}
    end
    page.groups[1] = {name = "mpv", rows = rows}
    return page
end


-- Page 4: the keys -----------------------------------------------------------

-- Words at the start of a command that say nothing about its subject.
local cmd_prefixes = {
    osd_auto=1, no_osd=1, osd_bar=1, osd_msg=1, osd_msg_bar=1, raw=1, sync=1,
    async=1, expand_properties=1, repeatable=1, nonrepeatable=1, nonscalable=1,
    set=1, add=1, multiply=1, toggle=1, cycle=1, cycle_values=1, ["!reverse"]=1,
    change_list=1,
}
-- The same for the first part (before -) of a command or property name.
local name_prefixes = {
    define=1, delete=1, enable=1, disable=1, dump=1, write=1, drop=1, revert=1,
    ab=1, hr=1, secondary=1, current=1,
}

-- What a command is about: the script it calls, or the first telling part of
-- the first telling word. At worst the subject is a little off.
local function cmd_subject(cmd)
    cmd = cmd:gsub(";.*", ""):gsub("%-", "_")
    local TOKEN = '^%s*["\']?([%w_!]*)'
    local word, script, part
    repeat word, cmd = cmd:match(TOKEN .. '["\']?(.*)')
    until not cmd_prefixes[word]

    script = word == "script_message_to" and cmd:match(TOKEN)
          or word == "script_binding" and cmd:match(TOKEN .. "/")
    if script and script ~= "" then
        return "script: " .. script
    end
    repeat part, word = word:match("([^_]*)_?(.*)")
    until word == "" or not name_prefixes[part]
    return #part > 1 and part or "[unknown]"
end

local function key_groups()
    -- Per key only the binding that works, without our own.
    local own = "script-binding " .. mp.get_script_name() .. "/__forced_"
    local active = {}
    for _, bind in pairs(mp.get_property_native("input-bindings", {})) do
        local other = active[bind.key]
        if bind.priority >= 0 and (
               not other or
               (other.is_weak and not bind.is_weak) or
               (bind.is_weak == other.is_weak and bind.priority > other.priority)
           ) and not bind.cmd:find(own, 1, true)
           and bind.section ~= "input_forced_console"
        then
            active[bind.key] = bind
        end
    end

    local ordered = {}
    for _, bind in pairs(active) do
        bind.subject = cmd_subject(bind.cmd)
        local text = (bind.key .. bind.cmd .. (bind.comment or "")):lower()
        if bind.subject ~= "ignore" and
           (searched_text == nil or text:find(searched_text, 1, true))
        then
            ordered[#ordered + 1] = bind
            bind.mods = bind.key:match("(.*)%+.") or ""
            bind.mods_count = select(2, bind.key:gsub("%+.", ""))
        end
    end
    table.sort(ordered, function(a, b)
        if a.subject ~= b.subject then
            return a.subject < b.subject
        elseif a.mods_count ~= b.mods_count then
            return a.mods_count < b.mods_count
        elseif a.mods ~= b.mods then
            return a.mods < b.mods
        elseif #a.key ~= #b.key then
            return #a.key < #b.key
        elseif a.key:lower() ~= b.key:lower() then
            return a.key:lower() < b.key:lower()
        else
            return a.key > b.key  -- only case differs, lowercase first
        end
    end)

    local groups = {}
    for _, bind in ipairs(ordered) do
        if #groups == 0 or groups[#groups].name ~= bind.subject then
            groups[#groups + 1] = {name = bind.subject, rows = {}}
        end
        local rows = groups[#groups].rows
        rows[#rows + 1] = {bind.key, bind.cmd .. (bind.comment and "  # " .. bind.comment or "")}
    end
    return groups
end

local kept_key_groups

local function keys_page(after_scroll)
    if not kept_key_groups or not after_scroll then
        kept_key_groups = key_groups()
    end
    return {groups = kept_key_groups, scroll = true, search = true,
            columns = {{right = true, style = VALUE}, {style = PLAIN}}}
end


-- Showing, hiding, keys ----------------------------------------------------

pages = {
    [o.key_page_1] = {idx = 1, build = general_page, desc = "General"},
    [o.key_page_2] = {idx = 2, build = timing_page, desc = "Frame timing", scroll = true},
    [o.key_page_3] = {idx = 3, build = cache_page, desc = "Cache"},
    [o.key_page_4] = {idx = 4, build = keys_page, desc = "Keys", scroll = true},
    [o.key_page_5] = {idx = 5, build = tracks_page, desc = "Tracks", scroll = true},
    [o.key_page_0] = {idx = 0, build = performance_page, desc = "Performance", scroll = true},
}

local plain_shown = false
local drawn_size

local function draw_page(after_scroll)
    local path = mp.get_property("path")
    if steady.path ~= path then
        steady = {path = path, widths = {}, fits = {}}
    end
    drawn_size = utils.format_json(mp.get_property_native("osd-dimensions") or {})
    local page = pages[page_key].build(after_scroll)
    if o.ass_formatting and mp.get_property_native("vo-configured")
       and mp.get_property_native("video-osd")
    then
        if plain_shown then mp.osd_message("", 0) end
        plain_shown = false
        draw_window(page)
    else
        clear_window()
        plain_shown = true
        mp.osd_message(terminal_text(page), timed and o.duration or o.redraw_delay + 1)
    end
end

local show_page, close, bind_all

-- After a fault nothing may stay behind: no box, no taken keys, no moved messages.
local function draw(after_scroll)
    local ok, fault = xpcall(function () draw_page(after_scroll) end, debug.traceback)
    if not ok then
        msg.error("closed after a fault: " .. fault)
        close()
        page_key = o.key_page_1
    end
end

local function is_open()
    return timer:is_enabled()
end

-- What is open in this mpv, see scripts/home/main.lua: one thing at a time.
local OPEN = "user-data/open"
local function take(name) mp.set_property_native(OPEN, name) end
local function is_ours()
    local who = mp.get_property_native(OPEN)
    return who == "info" or who == "info-search", who
end

local function redraw()
    if is_open() then draw() end
end

options_changed = function ()
    widths, shortened = {}, {}
    steady = {widths = {}, fits = {}}
    redraw()
end

local function restart_timer()
    timer:kill()
    timer:resume()
end

local function scroll(lines)
    if timed then restart_timer() end
    pages[page_key].offset = (pages[page_key].offset or 1) + lines
    draw(true)
end

local function reset_scroll()
    for _, page in pairs(pages) do page.offset = nil end
end

local function bind(key, fn, flags)
    mp.add_forced_key_binding(key, "__forced_" .. key, fn, flags)
end

local function unbind(key)
    mp.remove_key_binding("__forced_" .. key)
end

local function bind_scroll()
    bind(o.key_scroll_up, function () scroll(-o.scroll_lines) end, {repeatable = true})
    bind(o.key_scroll_down, function () scroll(o.scroll_lines) end, {repeatable = true})
end

local function unbind_all()
    for key in pairs(pages) do unbind(key) end
    for _, key in ipairs({o.key_scroll_up, o.key_scroll_down, o.key_search, o.key_exit}) do
        unbind(key)
    end
end

local function search_keys()
    input.get({
        prompt = "Filter bindings:",
        opened = function ()
            -- Closes the console too when the page goes away before anything is typed.
            searched_text = ""
            take("info-search")
            -- Must be bound again to come before the console's own keys.
            unbind_all()
            bind_scroll()
        end,
        edited = function (text)
            reset_scroll()
            searched_text = text:lower()
            if timed then restart_timer() end
            draw()
        end,
        closed = function ()
            searched_text = nil
            if is_open() then
                if is_ours() then take("info") end
                bind_all()
                if timed then restart_timer() end
                draw()
            end
        end,
    })
end

bind_all = function ()
    unbind_all()
    for key in pairs(pages) do
        bind(key, function () show_page(key) end, {repeatable = true})
    end
    if pages[page_key].scroll then bind_scroll() end
    if page_key == o.key_page_4 then bind(o.key_search, search_keys) end
    -- Not while shown for a moment: Escape pressed just then is meant for others.
    if not timed then bind(o.key_exit, function () close() end) end
end

show_page = function (key)
    reset_scroll()
    page_key = key
    bind_all()
    if timed then restart_timer() end
    draw()
end

local function add_sample(buffer, value)
    buffer.pos = buffer.pos % buffer.len + 1
    buffer[buffer.pos] = value
    buffer.max = max(buffer.max, value)
end

local function new_buffer()
    return {0, pos = 1, len = 50, max = 0}
end

local function record_cache()
    local info = mp.get_property_native("demuxer-cache-state")
    if not info then return end
    if info["reader-pts"] and info["cache-end"] then
        add_sample(ahead_buf, info["cache-end"] - info["reader-pts"])
    end
    add_sample(speed_buf, info["raw-input-rate"] or 0)
end

local function vsync_recorder()
    local skipped = o.skip_frames
    return function ()
        skipped = skipped + 1
        if skipped <= o.skip_frames then return end
        skipped = 0
        local jitter = mp.get_property_number("vsync-jitter")
        local ratio = mp.get_property_number("vsync-ratio")
        if jitter then add_sample(jitter_buf, jitter) end
        if ratio then add_sample(ratio_buf, ratio) end
    end
end

local function redraw_for_size(_, window)
    if window and utils.format_json(window) ~= drawn_size then draw() end
end

local function open(for_a_while)
    timed = for_a_while
    take("info")
    reset_scroll()
    mp.observe_property("osd-dimensions", "native", redraw_for_size)
    mp.register_event("video-reconfig", redraw)

    if not timed then
        ahead_buf, speed_buf = new_buffer(), new_buffer()
        cache_timer:resume()
        if o.plot_vsync_jitter or o.plot_vsync_ratio then
            jitter_buf, ratio_buf = new_buffer(), new_buffer()
            recorder = vsync_recorder()
            -- "none": a sample every time, also when the value stays the same.
            mp.observe_property("vsync-jitter", "none", recorder)
        end
        if o.plot_tonemapping_lut then
            tone_mapping_before = mp.get_property_native("tone-mapping-visualize")
            mp.set_property_native("tone-mapping-visualize", true)
        end
    end

    timer:kill()
    timer.timeout = timed and o.duration or o.redraw_delay
    timer:resume()
    bind_all()
    draw()
end

close = function ()
    timer:kill()
    cache_timer:kill()
    if is_ours() then take("") end
    mp.unobserve_property(redraw_for_size)
    mp.unregister_event(redraw)
    if recorder then
        mp.unobserve_property(recorder)
        recorder = nil
    end
    if tone_mapping_before ~= nil then
        mp.set_property_native("tone-mapping-visualize", tone_mapping_before)
        tone_mapping_before = nil
    end
    unbind_all()
    clear_window()
    ruler:remove()
    if plain_shown then
        mp.osd_message("", 0)
        plain_shown = false
    end
    kept_key_groups = nil
    shortened = {}
    steady.fits = {}
    if searched_text then input.terminate() end
end

timer = mp.add_periodic_timer(o.redraw_delay, function ()
    if timed then close() else draw() end
end)
timer:kill()
cache_timer = mp.add_periodic_timer(0.25, record_cache)
cache_timer:kill()

local function show_or_hide()
    if is_open() then close() else open(false) end
end

mp.add_key_binding(nil, "display-stats", show_or_hide)
mp.add_key_binding(nil, "display-stats-toggle", show_or_hide)

for key, page in pairs(pages) do
    -- For a few seconds, e.g. "e script-binding stats/display-page-2"
    mp.add_key_binding(nil, "display-page-" .. page.idx, function ()
        if is_open() then
            show_page(key)
        else
            page_key = key
            open(true)
        end
    end, {repeatable = true})

    -- Until hidden, e.g. "h script-binding stats/display-page-4-toggle"
    mp.add_key_binding(nil, "display-page-" .. page.idx .. "-toggle", function ()
        local stay = not is_open() or timed
        if is_open() then close() end
        page_key = key
        if stay then open(false) end
    end)
end

if o.bindlist ~= "no" then
    -- Only the keys and nothing else on the terminal.
    mp.set_property("msg-level", "all=no,statusline=status")
    mp.set_property("term-osd", "force")
    mp.set_property_bool("msg-module", false)
    mp.set_property_bool("msg-time", false)
    -- wait for all other scripts to finish init
    mp.add_timeout(0, function ()
        if o.bindlist:sub(1, 1) == "-" then
            BOLD, NORMAL = "", ""
        end
        page_key = o.key_page_4
        mp.osd_message(terminal_text(keys_page(), true))
        -- wait for next tick to print status line and flush it without clearing
        mp.add_timeout(0, function ()
            mp.command("flush-status-line no")
            mp.command("quit")
        end)
    end)
end

-- Asking for one of these waits for the next frame, which would open the page
-- late. mpv tells about them only when they change: a new file, another window size.
local function keep(name, value) cached[name] = value end
mp.observe_property("current-window-scale", "native", keep)
mp.observe_property("display-names", "string", keep)
mp.observe_property("hwdec-current", "string", keep)
mp.observe_property(OPEN, "native", function ()
    local ours, who = is_ours()
    if is_open() and not ours and who and who ~= "" then close() end
end)
