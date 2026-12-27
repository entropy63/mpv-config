-- What the owner sees: the search panel and the page for signing in.
local mp = require 'mp'
local ui = require 'ui' -- of scripts/home
local engine = require 'engine'
local languages = require 'languages'
local name = require 'name'
engine.guard = ui.guard

local GREY, GREEN, RED = 'a3a4ab', '7fd88f', 'ff7a7a'
local panel, view = nil, 'find' -- 'find', 'languages', 'sites'
local back                      -- the sign-in page was opened from the search

-- What is open in this mpv, see scripts/home/main.lua: one thing at a time.
local OPEN = 'user-data/open'
local function take(name) mp.set_property_native(OPEN, name) end

-- With everything closed nothing goes on, but a download is finished.
local function close()
    engine.cancel()
    panel:close()
end

-- Search ---------------------------------------------------------------------------------------

local video, want, state, field
local chips, on = {}, {}  -- codes shown as chips, and which of them are chosen
local asked = {}          -- codes that the sites were asked for with this text
local rows = {}           -- what is listed: the found rows in the chosen languages
local moved = -1          -- when rows last changed places
local busy, shown, said   -- row being downloaded, row now on the screen, last line about a download

local ready -- some site is signed in; read when a page opens, not at every drawing
local function look_for_sites()
    ready = false
    for _, site in ipairs(engine.sites) do ready = ready or engine.signed_in(site) end
    return ready
end

-- Rows are made anew after every answer; what a site sent stays the same.
local function same_row(a, b)
    for _, one in ipairs(a and b and a.sources or {}) do
        for _, two in ipairs(b.sources) do if one.item == two.item then return true end end
    end
    return false
end

local function list_rows()
    local old = rows
    rows = {}
    for _, row in ipairs(state and state.rows or {}) do
        if on[row.language] then rows[#rows + 1] = row end
    end
    for i, row in ipairs(old) do
        if rows[i] and not same_row(row, rows[i]) then moved = mp.get_time() end
    end
    -- the keyboard stays on the row it was on; the first row stays first
    local number = not panel.by_mouse and tonumber(tostring(panel.hot):match('^row(%d+)$'))
    if number and number > 1 and old[number] then
        for i, row in ipairs(rows) do if same_row(old[number], row) then panel.hot = 'row' .. i end end
    end
end

local function search()
    want.codes, asked = {}, {}
    for _, code in ipairs(chips) do
        if on[code] then want.codes[#want.codes + 1], asked[code] = code, true end
    end
    said, panel.tops.list = nil, 0
    engine.search(want, want.codes, ui.guard(function(now)
        state = now
        list_rows()
        if panel.opened and view == 'find' then
            if #rows > 0 and (not panel.hot or panel.hot == 'field' and field.sent) then
                panel.hot, panel.by_mouse, field.sent = 'row1', false, nil
            end
            panel:redraw()
        end
    end))
end

local function search_text()
    local text = field.value:gsub('^%s+', ''):gsub('%s+$', '')
    if text == '' then return end
    want = engine.want(video, text ~= field.first and text or nil)
    field.sent = true
    search()
end

local function toggle(code)
    on[code] = not on[code] or nil
    -- fewer languages need no new question
    if on[code] and not asked[code] and view == 'find' then search() else list_rows() end
end

local function download(row)
    -- a late answer has just put another row under the pointer: that click was not meant for it
    if busy or panel.by_mouse and mp.get_time() - moved < 0.3 then return end
    busy, said = row, nil
    local target = video
    engine.download(row, want, video, ui.guard(function(path, beside)
        busy = nil
        if not path then
            said = {beside, RED}
        elseif (engine.video() or {}).id ~= target.id then
            said = {'Saved, but another video is playing now.', GREY}
        elseif engine.load(path, row.language, row.name) then
            shown = row
            said = {beside and 'Shown now. Kept beside the video.' or 'Shown now. Kept in saved\\subtitles, this folder cannot be written to.', GREEN}
        else
            said = {'mpv could not open this subtitle.', RED}
        end
        panel:redraw()
    end))
end

local function chip(p, x, y, code, w)
    local label, chosen = languages[code].name, on[code]
    local width = p:size(label, 14, chosen and 600 or 400) + 28 + (chosen and 21 or 0)
    if x > w.x and x + width > w.x + w.w then x, y = w.x, y + 42 end
    p:button('chip:' .. code, x, y, label, function() toggle(code) end, {pad = 14, r = 17, icon = chosen and 'tick' or nil,
        fill = chosen and 'ffffff' or '26262b', hot = chosen and 'dcdce0' or '34343b', color = chosen and '111111' or 'ffffff', weight = chosen and 600 or 400})
    return x + width + 8, y
end

local function about(row)
    local text = languages[row.language].name
    if row.deaf then text = text .. ', for the deaf' end
    if row.machine then text = text .. ', translated by a machine' end
    local from = {}
    for i, source in ipairs(row.sources) do from[i] = engine.site(source.site).name end
    return text .. ', from ' .. table.concat(from, ' and ')
end

local function draw_row(p, number, row, x, y, w)
    p:row('row' .. number, x, y, w, 56, function() download(row) end)
    local right = x + w - 12
    if same_row(busy, row) then
        right = right - p:size('Loading', 13)
        p:text(right, y + 28, 'Loading', {size = 13, color = GREY})
    else
        p:icon('down', right - 20, y + 18, 20)
        right = right - 20
        local label = same_row(shown, row) and 'Shown now' or row.same_file and 'Fits this file'
        if label then
            right = right - 12 - p:size(label, 13)
            p:text(right, y + 28, label, {size = 13, color = GREEN})
            p:icon('tick', right - 20, y + 20.5, 15, GREEN)
            right = right - 20
        end
    end
    local room = right - x - 24
    p:text(x + 12, y + 19, row.name, {size = 14.5, weight = 600, w = room})
    p:text(x + 12, y + 38, about(row), {size = 13, color = GREY, w = room})
end

-- Lines from the bottom up; returns where they start.
local function draw_foot(p, x, bottom, w)
    local y, answered, open_count = bottom, 0, state.asking
    local problems = {}
    for _, one in ipairs(state.sites) do
        if one.state == 'ok' then answered = answered + 1 end
        if one.line then problems[#problems + 1] = one.line end
        if one.site.id == 'opensubtitles' then
            local credit = 'Subtitles provided by OpenSubtitles.com'
            local hot = p:hit('credit', x, y - 18, p:size(credit, 13), 20, {click = function() engine.open_page(one.site.credit) end})
            p:text(x, y - 8, credit, {size = 13, color = hot and 'ffffff' or GREY, w = w})
            y = y - 20
        end
    end
    local line
    if open_count > 0 then
        line = open_count == 1 and 'Asking 1 site' or ('Asking %d sites'):format(open_count)
    elseif want.title == '' and answered == 0 then
        line = 'The file name has no title. Write one above and press Enter.'
    else
        line = answered == 1 and '1 site answered.' or ('%d sites answered.'):format(answered)
        local rest = engine.site('opensubtitles').rest
        if rest then
            line = line .. (' OpenSubtitles: %d %sdownloads left today'):format(rest.left, rest.total and ('of %d '):format(rest.total) or '')
        end
    end
    p:text(x, y - 8, line, {size = 13.5, color = GREY, w = w})
    y = y - 20
    if said then
        p:text(x, y - 8, said[1], {size = 13.5, color = said[2], w = w})
        y = y - 20
    end
    for i = #problems, 1, -1 do
        p:text(x, y - 8, problems[i], {size = 13.5, color = RED, w = w})
        y = y - 20
    end
    return y - 10
end

local function draw_find(p)
    local width = math.min(560, p.w - 48)
    local px, py, height = p.w - 24 - width, 24, p.h - 108
    local x, w = px + 22, width - 44
    p:hit('outside', 0, 0, p.w, p.h, {skip = true, click = close})
    p:cover(px, py, width, height)
    p:box(px, py, width, height, {fill = '141416', alpha = 0.97, r = 12, line = '34343a'})
    p:text(x, py + 34, 'Find subtitles', {size = 20, weight = 600})
    local hot = p:hit('close', x + w - 26, py + 21, 28, 28, {click = close})
    if hot then p:box(x + w - 26, py + 20, 28, 28, {fill = '2b2b31', r = 6}) end
    p:icon('x', x + w - 22, py + 24, 20)

    if not ready then
        p:text(x, py + 82, 'Sign in to a subtitle site first. It is free.', {size = 15, color = GREY, w = w})
        p:button('sign-in', x, py + 104, 'Choose and sign in', function() panel.show_sites(true) end, {})
        return
    end

    p:field('field', x, py + 62, w, field, {icon = 'search', hint = 'Title, or title S01E03', enter = search_text})
    local cx, cy = x, py + 116
    local line = {x = x, w = w}
    if view == 'languages' then
        for _, one in ipairs(languages.list) do cx, cy = chip(p, cx, cy, one.code, line) end
        p:button('done', x, cy + 50, 'Done', function()
            local fresh
            for _, one in ipairs(languages.list) do
                local listed
                for _, code in ipairs(chips) do listed = listed or code == one.code end
                if on[one.code] and not listed then chips[#chips + 1] = one.code end
                fresh = fresh or on[one.code] and not asked[one.code]
            end
            view, p.hot = 'find', nil
            if fresh then search() else list_rows() end
        end, {weight = 600})
        return
    end
    for _, code in ipairs(chips) do cx, cy = chip(p, cx, cy, code, line) end
    if cx > x and cx + p:size('Other languages', 14) + 28 > x + w then cx, cy = x, cy + 42 end
    p:button('others', cx, cy, 'Other languages', function() view, p.hot = 'languages', nil end, {pad = 14, r = 17, fill = '26262b'})

    local top, bottom = cy + 48, draw_foot(p, x, py + height - 14, w)
    if #rows > 0 then
        p:scroll('list', x, top, w, bottom - top, #rows * 56, function(at, first, last)
            for i, row in ipairs(rows) do
                if i * 56 > first - 112 and (i - 1) * 56 < last + 112 then draw_row(p, i, row, x, at + (i - 1) * 56, w) end
            end
        end)
    elseif state.asking == 0 then
        local answered
        for _, one in ipairs(state.sites) do answered = answered or one.state == 'ok' or one.state == 'skipped' end
        if #want.codes == 0 then
            p:text(x + 12, top + 20, 'Choose a language.', {color = GREY, w = w - 24})
        elseif answered then
            p:text(x + 12, top + 20, 'Nothing found. Change the words above and press Enter.', {color = GREY, w = w - 24})
            if state.left_out > 0 then
                p:text(x + 12, top + 42, 'There are some for other episodes only.', {size = 13, color = GREY, w = w - 24})
            end
        end
    end
end

-- Signing in -------------------------------------------------------------------------------------

local cards = {}

-- A text field for ui.lua that gives it only dots: the typed text is never drawn or measured.
local function hidden()
    local DOT = '\226\128\162'
    local letters = {}
    local own = {at = 0}
    function own.text() return table.concat(letters) end
    function own.insert(text)
        for one in text:gmatch('[%z\1-\127\194-\244][\128-\191]*') do
            own.at = own.at + 1
            table.insert(letters, own.at, one)
        end
    end
    return setmetatable(own, {
        __index = function(_, key) if key == 'value' then return DOT:rep(#letters) end end,
        __newindex = function(self, key, value)
            if key ~= 'value' then return rawset(self, key, value) end
            local now = {}
            for one in value:gmatch('[%z\1-\127\194-\244][\128-\191]*') do now[#now + 1] = one end
            local more = #now - #letters
            if more < 0 then
                for _ = 1, -more do table.remove(letters, self.at + 1) end
            else
                for i = self.at - more + 1, self.at do table.insert(letters, i, now[i]) end
            end
        end,
    })
end

-- The kit's own paste turns line ends into blanks, which would end up in a password.
local function paste()
    local hit = panel:find(panel.hot)
    local field = hit and hit.o.field
    if not field or not field.insert then return end
    field.insert((engine.clipboard():gsub('%c', '')))
    panel:redraw()
end

local function empty_fields(card)
    card.fields = {}
    for _, one in ipairs(card.site.fields) do card.fields[one.id] = hidden() end
end

local function load_cards()
    cards = {}
    for i, site in ipairs(engine.sites) do
        cards[i] = {site = site, kept = engine.signed_in(site)}
        empty_fields(cards[i])
    end
end

local function test_card(card)
    if card.testing then return end
    local values, typed = {}, false
    for id, one in pairs(card.fields) do
        local text = one.text()
        if text ~= '' then values[id], typed = text, true end
    end
    if not typed and not card.kept then card.line = {'Fill in the key first.', RED} return end
    values = engine.merged(card.site, values)
    if (values.user == nil) ~= (values.password == nil) then card.line = {'Fill in both the user name and the password, or none.', RED} return end
    card.testing, card.line = true, nil
    engine.check(card.site, values, ui.guard(function(line, why)
        card.testing = nil
        local refused = why == 'key' or why == 'login' or line and not why
        if not refused and typed then
            if not engine.keep(card.site, values) then
                card.line = {'This could not be saved on the disk.', RED}
                return panel:redraw()
            end
            card.kept = true
            empty_fields(card)
        end
        if not line then
            card.line = {'It works.', GREEN}
        elseif refused then
            card.line = {line:gsub(' Look at .*$', ''), RED}
        else
            card.line = {(typed and 'Saved, not tested. ' or '') .. line, RED}
        end
        panel:redraw()
    end))
end

local function remove_card(card)
    panel:dialog({title = 'Remove ' .. card.site.name .. '?', text = 'The key kept on this PC is deleted. Your account at the site stays.', buttons = {
        {'Remove', function()
            local fine = engine.keep(card.site, nil)
            card.kept = not fine
            card.line = {fine and 'Removed.' or 'This could not be saved on the disk.', fine and GREY or RED}
            empty_fields(card)
        end}, {'Cancel'}}})
end

local function draw_card(p, card, x, y, w)
    local site, two = card.site, #card.site.fields > 1
    local height = two and 206 or 158
    p:box(x, y, w, height, {fill = '1b1b1e', r = 10, line = '2c2c31'})
    x, w = x + 18, w - 36
    p:text(x, y + 26, site.name, {size = 16, weight = 600})
    local status = card.kept and 'Signed in' or 'Not signed in'
    p:text(x + w, y + 26, status, {size = 13, align = 'r', color = card.kept and GREEN or GREY})
    if card.kept then p:icon('tick', x + w - p:size(status, 13) - 20, y + 18.5, 15, GREEN) end
    p:text(x, y + 49, site.needs, {size = 13.5, color = 'c9cad0', w = w})
    local address = site.home:gsub('^https://', ''):gsub('^www%.', '')
    local before = p:text(x, y + 70, 'Get it at ', {size = 13.5, color = GREY})
    local link = p:hit('link:' .. site.id, x + before, y + 60, p:size(address, 13.5), 20, {click = function() engine.open_page(site.home) end})
    p:text(x + before, y + 70, address, {size = 13.5, color = link and 'ffffff' or '8ab4f8'})

    local function field(id, fx, fy, fw, label)
        p:field(id .. ':' .. site.id, fx, fy, fw, card.fields[id], {hint = card.kept and label .. ', saved' or label, enter = function() test_card(card) end})
    end
    local by = y + 86
    if two then
        field('key', x, by, w, 'API key')
        by = by + 48
    end
    local right = x + w
    if card.kept then right = right - p:button('remove:' .. site.id, right, by + 4, 'Remove', function() remove_card(card) end, {right = true}) - 8 end
    right = right - p:button('test:' .. site.id, right, by + 4, card.testing and 'Testing' or 'Test and save', function() test_card(card) end,
        {right = true, weight = 600, fill = '34343b', hot = '45454c'}) - 12
    if two then
        local half = (right - x - 10) / 2
        field('user', x, by, half, 'User name')
        field('password', x + half + 10, by, half, 'Password')
    else
        field('key', x, by, right - x, 'API key')
    end
    if card.line then p:text(x, y + height - 15, card.line[1], {size = 13, color = card.line[2], w = w}) end
    return height
end

local function leave_sites()
    mp.remove_key_binding('subtitles-paste')
    if not back then return close() end
    view, panel.hot, back = 'find', nil, nil
    take('subtitles')
    if look_for_sites() then search() end
    panel:redraw()
end

local function draw_sites(p)
    local width, height = math.min(680, p.w - 48), math.min(652, p.h - 40)
    local px, py = (p.w - width) / 2, (p.h - height) / 2
    p:cover(0, 0, p.w, p.h, true)
    p:box(0, 0, p.w, p.h, {fill = '000000', alpha = 0.6})
    p:hit('outside', 0, 0, p.w, p.h, {skip = true})
    p:box(px, py, width, height, {fill = '141416', r = 12, line = '34343a'})
    local x, w = px + 22, width - 44
    p:text(x, py + 34, 'Subtitle sites', {size = 20, weight = 600})
    p:text(x, py + 60, 'Your own free accounts. Paste a key with Ctrl+V. It stays on this PC, protected by Windows.', {size = 13.5, color = GREY, w = w})
    if p:hit('close', x + w - 26, py + 21, 28, 28, {click = leave_sites}) then p:box(x + w - 26, py + 20, 28, 28, {fill = '2b2b31', r = 6}) end
    p:icon('x', x + w - 22, py + 24, 20)
    p:scroll('sites', x, py + 82, w, height - 98, 548, function(top)
        for _, card in ipairs(cards) do top = top + draw_card(p, card, x, top, w) + 12 end
    end)
end

-- Opening ------------------------------------------------------------------------------------------

-- above ModernZ's bar and the pages of Home, which ask for this one
panel = ui.new({name = 'subtitles', z = 1250, start = '^row', draw = function(p)
    if view == 'sites' then draw_sites(p) else draw_find(p) end
end, escape = function(p)
    if view == 'sites' then return leave_sites() end
    if view == 'languages' then
        view, p.hot = 'find', 'others'
        list_rows()
        return p:redraw()
    end
    close()
end, closed = function()
    mp.remove_key_binding('subtitles-paste')
    local who = mp.get_property_native(OPEN)
    if who == 'subtitles' or who == 'sites' then take('') end
end})
mp.observe_property(OPEN, 'native', function()
    local who = mp.get_property_native(OPEN)
    if panel.opened and who and who ~= '' and who ~= 'subtitles' and who ~= 'sites' then close() end
end)

function panel.show_sites(from_search)
    load_cards()
    view, back, panel.hot = 'sites', from_search, nil
    take('sites')
    panel:open()
    mp.add_forced_key_binding('Ctrl+v', 'subtitles-paste', paste)
end

local function open_find()
    local now = engine.video()
    if not now then return mp.osd_message('Open a video first, then look for subtitles.', 3) end
    if panel.opened and view ~= 'sites' then return close() end
    mp.remove_key_binding('subtitles-paste') -- the search field has the kit's own
    view = 'find'
    if not video or video.id ~= now.id then
        video, want, shown, said = now, engine.want(now), nil, nil
        field = ui.text(name.text(want))
        field.first = field.value
        chips, on = engine.languages(), {}
        for _, code in ipairs(chips) do on[code] = true end
    end
    state, rows = {rows = {}, sites = {}, asking = 0, left_out = 0}, {}
    take('subtitles')
    panel:open()
    if look_for_sites() then search() end
end

-- Another video: what is listed no longer belongs to it.
mp.register_event('start-file', function()
    engine.cancel()
    if panel.opened and view ~= 'sites' then close() end
end)

return {open = open_find, open_sites = function() panel.show_sites(false) end, on_top = function() if panel.opened then panel:on_top() end end}
