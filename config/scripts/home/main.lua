--[[ Home, History, My folder, Settings, Keys, the right-click menu and the next-video card.
    ui.lua       drawing kit, also for other scripts       store.lua     the only place that writes: ~~/saved/
    pages.lua    the pages (page_settings, page_keys)      history.lua   what was watched and how far
    menu.lua     right-click menu                          settings.lua  saved settings over mpv.conf
    next.lua     next-video card                           keys.lua      keys in plain words, and changing them
    pictures.lua small pictures of videos                  files.lua     folders, names, Windows' file dialog
    drives.lua   does a drive answer                       ready.lua     once all scripts have loaded
    inside.lua   the videos in a folder and its subfolders   posters.lua   posters of folders: asks, fetches, keeps
    title.lua    what a folder is and how to ask for it     sites.lua     TVmaze, AniList, Wikipedia
    match.lua    which answer is the right one              shrink.lua    cuts pictures to size, one at a time
    page_poster.lua  choosing another poster              sync.lua      the timing of the subtitles
    ask.lua      "Continue or start over?" card           speed.lua     pop-up of the speed button
    opening.lua  skips the opening
Messages for others: script-message-to home menu | home | page <name> | list <name> [left right top of the button it stands above, in pixels] | speed <1 or -1>
One thing at a time: user-data/open names what is open now, in whichever script: home (a page or the menu), subtitles,
sites (its sign-in page), info, info-search, playlist. Who opens writes its name, whoever reads another name closes.
With everything closed nothing here runs, except the saving of the place every 30 s, and of a new subtitle timing 2 s after it was set. ]]

package.path = mp.get_script_directory() .. "/?.lua;" .. package.path
local files = require "files"
local ui = require "ui"
local settings = require "settings"
local history = require "history"
local next_video = require "next"
local ask = require "ask"
local sync = require "sync"
local ready = require "ready"
require "opening" -- before anybody asks what the keys do
local keys

-- The owner's keys go over those of all scripts, so these have to be there first.
local function own_keys()
    if next(settings.get("keys")) then keys = keys or require "keys"; keys.apply() end
end
ready(own_keys)
settings.late = own_keys

local pages, menu, speed    -- loaded when first shown
local bar, paused, opening, failed, resize
local coming, origin        -- the page that the next video, or the one that plays, was opened on; nil: not from a page
local go_home, close_pages, find_subtitles

-- ModernZ's bar stays away while a page covers the window.
local function bar_away()
    if bar then return end
    bar = true
    settings.tell("modernz", "osc-covered", "yes")
end
local function bar_back()
    if bar then settings.tell("modernz", "osc-covered", "no"); bar = nil end
end

local function idle() return mp.get_property_native("idle-active") end

local OPEN = "user-data/open"
local function open_now() return mp.get_property_native(OPEN) or "" end
-- The pointer stays while something covers the window. Only this script sets it: each of several would note another's "no" as the owner's.
local autohide = mp.get_property("cursor-autohide")
local POINTER_STAYS = { home = true, subtitles = true, sites = true }
local function take() mp.set_property_native(OPEN, "home") end
local function let_go() if open_now() == "home" then mp.set_property_native(OPEN, "") end end
-- The menu, one of its lists or the speed pop-up.
local function hanging() return menu and menu.panel.opened and menu.panel or speed and speed.panel.opened and speed.panel or nil end
local function close_hanging() local p = hanging(); if p then p:close() end end
local function covered() return pages and pages.panel.opened or hanging() ~= nil end

-- The playback info alone leaves room for the card, but not while its search has the keys.
ask.covered = function() return covered() or not ({ [""] = 1, home = 1, info = 1 })[open_now()] end
-- One card at a time.
next_video.covered = function() return ask.covered() or ask.waiting() end
ask.answered = function() next_video.show() end
sync.quiet = ask.waiting
local function hide_cards() next_video.hide(); ask.hide() end
local function show_cards() next_video.show(); ask.show() end

local function show(name)
    if not pages then
        pages = require "pages"
        pages.play = function(path, sure, from)
            coming = from or false
            ask.leave()
            if sure then ask.sure(path) end
            opening = path
            paused = nil
            mp.set_property_native("pause", false)
            mp.commandv("loadfile", path, "replace")
        end
        pages.leave = function() if idle() then pages.go("home") else go_home(true) end end
        pages.back = function()
            if not idle() then return close_pages() end
            if pages.name ~= "home" then pages.go("home") else mp.set_property_native("fullscreen", false) end
        end
    end
    close_hanging()
    hide_cards()
    -- The key of a page closes it again; with the sign-in page on top, it only comes back to it.
    if pages.panel.opened and pages.name == name and not idle() and open_now() ~= "sites" then return close_pages() end
    take()
    if not pages.panel.opened then
        bar_away()
        -- A page over a video: it waits, and goes on afterwards if it was playing.
        if not idle() then paused = mp.get_property_native("pause"); mp.set_property_native("pause", true) end
    end
    pages.go(name)
end

function close_pages()
    if not (pages and pages.panel.opened) then return end
    if keys then require("page_keys").stop(pages.panel) end
    pages.close()
    if paused == false and not idle() and not ask.waiting() then mp.set_property_native("pause", false) end
    paused = nil
    bar_back()
    let_go()
    show_cards()
end

-- After an error in a click or a key: everything away, the bar, the keys and the video as before. Without a video: Home again.
function ui.failed()
    if keys and pages then pcall(require("page_keys").stop, pages.panel) end
    pcall(close_hanging)
    pcall(hide_cards)
    if pages then pcall(pages.close) end
    if paused == false and not idle() then mp.set_property_native("pause", false) end
    paused = nil
    bar_back()
    let_go()
    if idle() then pcall(show, "home") end
end

-- Leaves the video as if mpv were closed, but shows the page it was opened on, or Home.
function go_home(only_home)
    if idle() then return show("home") end
    -- A page over the video leads Home; but not the one on which a card was clicked whose video has not begun yet.
    if only_home or pages and pages.panel.opened and not opening then origin = nil end
    close_hanging()
    history.save()
    if settings.get("resume") then mp.command("write-watch-later-config") end
    mp.set_property("idle", "yes")
    mp.set_property("force-window", "yes")
    -- Without a video mpv would jump to its default window size.
    if resize == nil then resize = mp.get_property("auto-window-resize") end
    mp.set_property("auto-window-resize", "no")
    mp.command("stop")
end

mp.observe_property("idle-active", "bool", function(_, now)
    if now and not (failed and pages.panel.opened) then
        local from = origin
        if from and from.path then ui.guard(function() show(from.name); pages.go_back(from) end)() else show("home") end
    end
    if now then origin = nil end
    if now then failed = nil end
end)
-- The next video of the folder keeps the page: the entry that was opened is still in the playlist, or next.lua put another in its place.
next_video.instead = function() if origin then coming = origin end end
mp.add_hook("on_before_start_file", 40, function()
    local now, still
    for _, e in ipairs(mp.get_property_native("playlist") or {}) do
        if e.current then now = e.id end
        still = still or origin and e.id == origin.id
    end
    if coming ~= nil then
        origin = coming or nil
        -- Left before it has begun: the card that was clicked.
        if origin then origin.id, origin.path = now, origin.path or opening end
    elseif not still then origin = nil end
    coming = nil
end)
mp.register_event("start-file", function()
    if resize then mp.set_property("auto-window-resize", resize); resize = nil end
end)
-- Titles and the playback info name a stream by this: the end of its address, which mpv takes, may be a key.
mp.add_hook("on_load", 10, function()
    local path = mp.get_property("path", "")
    if files.is_url(path) then mp.set_property_native("user-data/name", files.name(path)) else mp.del_property("user-data/name") end
end)
mp.register_event("file-loaded", function()
    opening = nil
    if origin then origin.path = files.full(mp.get_property("path", "")) end
    close_pages()
    if menu then menu.changed() end
end)
mp.register_event("end-file", function(e)
    if e.reason == "error" and pages and pages.panel.opened then
        local what = "“" .. files.name(opening or mp.get_property("path") or "This file") .. "” could not be played."
        opening, failed = nil, true
        -- autoload.lua has lined up the rest of the folder by now: stay here instead of playing something else.
        mp.command("stop")
        mp.add_timeout(0.1, function() if pages.panel.opened then pages.panel:note(what) end end)
    end
end)

local open_menu
function open_menu(pointer, name, place)
    if pages and pages.panel.opened then
        if not name then pages.more(pages.panel:find(pages.panel.hot)) end
        return
    end
    if idle() then return end
    if not menu then
        keys = keys or require "keys"
        menu = require "menu"
        menu.home, menu.page, menu.find = function() go_home() end, show, find_subtitles
        menu.closed = function() if not covered() then let_go() end; show_cards() end
    end
    hide_cards()
    take()
    -- Above the button of the bar it is a pop-up of its own.
    if name == "speed" and place then
        speed = speed or require "speed"
        speed.closed, speed.menu = menu.closed, function() open_menu(true) end
        menu.panel:close()
        return speed.open(place)
    end
    if speed then speed.panel:close() end
    menu.open(pointer, name, place)
end

function find_subtitles()
    if not mp.commandv("script-message-to", "subtitles", "open") then mp.osd_message("The subtitle search is not installed yet.") end
end

local guard = ui.guard
mp.register_script_message("menu", guard(function() open_menu(true) end))
-- menu (all of it), subs, sound, devices, playlist, chapters, size, speed
mp.register_script_message("list", guard(function(name, left, right, top)
    left, right, top = tonumber(left), tonumber(right), tonumber(top)
    open_menu(false, name, left and right and top and { left, right, top })
end))
mp.register_script_message("speed", guard(function(by)
    speed = speed or require "speed"
    speed.step(tonumber(by) or 0)
    mp.osd_message("Speed: " .. speed.show(speed.now()))
end))
mp.register_script_message("home", guard(function() go_home() end))
mp.register_script_message("page", guard(function(name)
    if ({ home = 1, history = 1, folder = 1, settings = 1, keys = 1 })[name] then keys = keys or require "keys"; show(name) end
end))
mp.add_key_binding("h", "home", guard(function() go_home() end))
mp.add_key_binding("F1", "keys", guard(function() keys = keys or require "keys"; show("keys") end))
mp.add_key_binding("F2", "settings", guard(function() show("settings") end))
mp.add_key_binding("Ctrl+d", "find-subtitles", guard(function() find_subtitles() end))
mp.add_key_binding("MENU", "open-menu", guard(function() open_menu(false) end))
mp.add_key_binding("Shift+F10", "open-menu-2", guard(function() open_menu(false) end))
-- The keys that mpv has for its own lists, where there is one here. Another command for them in input.conf goes first.
for key, name in pairs { ["Ctrl+p"] = "menu", ["g-m"] = "menu", ["g-s"] = "subs", ["g-a"] = "sound", ["g-d"] = "devices", ["g-p"] = "playlist", ["g-c"] = "chapters" } do
    mp.add_key_binding(key, "list-" .. key, guard(function() open_menu(false, name) end))
end
mp.add_key_binding("g-h", "list-history", guard(function() show("history") end))
mp.add_key_binding("g-b", "list-keys", guard(function() keys = keys or require "keys"; show("keys") end))

-- inputevent.lua has set its keys anew, and they lie on top of a page that is already open: put the page back on top.
mp.register_script_message("keys-taken", function()
    local p = hanging() or pages and pages.panel.opened and pages.panel
    if p and open_now() ~= "sites" then p:on_top() end
end)
mp.observe_property(OPEN, "native", guard(function()
    local who = open_now() -- not what the event says: that may be older
    mp.set_property("cursor-autohide", POINTER_STAYS[who] and "no" or autohide)
    if who == "home" then return end
    if who == "" then
        if not covered() then return show_cards() end
        take() -- what lay over a page has gone: its keys come back
        if pages and pages.panel.opened then pages.panel:on_top() end
    elseif who == "sites" and pages and pages.panel.opened then -- the sign-in page belongs to Settings
    elseif idle() then take() -- Home stays where there is no video
    else
        close_hanging()
        close_pages()
        if ask.covered() then hide_cards() else show_cards() end
    end
end))
-- inputevent.lua already tells a short right click from a held one; it only lacks something to do for the short one.
settings.tell("inputevent", "bind", "MBTN_RIGHT", '{"click":"script-message-to home menu"}')

mp.register_script_message("report-keys", function()
    mp.set_property("user-data/report-keys", require("mp.utils").format_json(keys.report()))
end)
-- For the tests: what is on the screen now.
mp.register_script_message("report", function()
    local p = hanging() or ask.panel() and ask.panel().opened and ask.panel() or next_video.panel() and next_video.panel().opened and next_video.panel() or pages and pages.panel
    if p and p.waiting then p.waiting:kill(); p.waiting = nil; p:show() end -- not what was there before the last key
    local out = { draws = ui.draws, open = p and p.opened and p.name or "", page = pages and pages.name, hits = {}, hot = p and p.hot, dragging = p and p.dragging and true }
    if p and p.opened then
        out.walls = {}
        for _, h in ipairs(p.hits) do
            if h.wall then out.walls[#out.walls + 1] = { h.x * p.s, h.y * p.s, (h.x + h.w) * p.s, (h.y + h.h) * p.s } end
            if h.id then out.hits[#out.hits + 1] = { id = h.id, x = h.x * p.s, y = h.y * p.s, w = h.w * p.s, h = h.h * p.s } end
        end
        for id, k in pairs(p.knobs) do out.hits[#out.hits + 1] = { id = id == "slider" and "knob" or id .. ":knob", x = k.x * p.s, y = k.y * p.s, w = 14 * p.s, h = 14 * p.s } end
        out.text = (p.osd.data or ""):gsub("m [%d%. %-lmb]+", ""):gsub("{\\rDefault[^}]*}", "")
        out.w, out.h, out.s = p.w, p.h, p.s
        local shown = 0
        for _ in pairs(p.shown) do shown = shown + 1 end
        out.pictures = shown
    end
    mp.set_property("user-data/report", require("mp.utils").format_json(out))
end)
