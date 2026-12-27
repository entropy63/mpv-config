--[[ A video that the person opens and that was begun before waits, paused, at the place where it was left, and a card asks:
go on, or start over?

Opened by the person means: it came with a new playlist (a file from Explorer, dropped into the window, chosen on Home).
The next video of a playlist does not ask, nor what was already an answer: Continue watching, History, the next-video card.
Any sign of going on counts as "Continue": playing, or moving to another place.
Until there is an answer history.lua keeps the old place, and after "Start over" until more than a glance was watched. ]]

local ui = require "ui"
local files = require "files"
local history = require "history"
local sync = require "sync"
local ask = {}
ask.covered = function() return false end -- main.lua: a page, the menu or another panel is open
ask.answered = function() end             -- main.lua: the card has gone

local panel
local asked         -- { at = where it was left, stays = paused by --pause, loaded, from = where it really is, left = without an answer }
local playing       -- id of the playlist entry that began last
local fresh         -- it came with a new playlist
local before        -- path of the video before this one, when it was played (and its card answered)
local sure          -- path of a video for which the question is answered already
local paused        -- only because of the question

local function same(a, b) return a and b and a:lower() == b:lower() end

function ask.waiting() return asked ~= nil end
function ask.sure(path) sure = files.full(path) end
function ask.panel() return panel end
function ask.leave() if asked then asked.left = true end end -- another video was chosen instead
function ask.hide() if panel then panel:close() end end

local function answer(over)
    if not asked or asked.left then return end
    local stays = asked.stays and not over
    asked, paused = nil, nil
    ask.hide()
    history.go_on(over)
    if over then mp.commandv("seek", 0, "absolute", "exact") end
    -- At the end of the video, playing would leave it.
    if not stays and not mp.get_property_native("eof-reached") then mp.set_property_native("pause", false) end
    sync.say()
    ask.answered()
end
local function go() answer(false) end
local function over() answer(true) end

local function draw(p)
    local x, y = p:card_box()
    p:text(x + 20, y + 42, "You stopped at " .. files.clock(asked.at), { size = 16, weight = 600 })
    local w = p:button("ask:go", x + 20, y + 80, "Continue", go, { fill = "ffffff", hot = "d9d9de", color = "111111", weight = 600 })
    p:button("ask:over", x + 30 + w, y + 80, "Start over", over)
end

-- Tab goes from one button to the other. Where the pointer happens to be says nothing about a key.
local function press(p) if p.hot == "ask:over" and not p.by_mouse then over() else go() end end
local function other(p) p:to(p.hot == "ask:over" and not p.by_mouse and "ask:go" or "ask:over") end

-- Also called when what covered it has gone.
function ask.show()
    if not (asked and asked.loaded) or panel and panel.opened or ask.covered() then return end
    panel = panel or ui.new { name = "ask", z = 1100, card = true, draw = draw, escape = go, keys = { ENTER = press, SPACE = press, TAB = other } }
    panel:open()
end

mp.add_hook("on_before_start_file", 40, function()
    if paused then mp.set_property_native("pause", false); paused = nil end -- left without an answer
    local still, id = false, nil
    for _, e in ipairs(mp.get_property_native("playlist") or {}) do
        still = still or e.id == playing
        if e.current then id = e.id end
    end
    fresh, playing = not still, id
end)

mp.add_hook("on_load", 55, function() -- history.lua has set the place
    local path = files.full(mp.get_property("path", ""))
    local known = same(path, sure) or same(path, before)
    sure, before, asked = nil, nil, nil
    if not history.back or not fresh or known or files.is_media(path) and not files.is_video(path) then return end
    local was = mp.get_property_native("pause")
    asked = { at = history.back, stays = was and (mp.get_property_native("option-info/pause") or {})["set-from-commandline"] }
    history.wait()
    paused = not asked.stays
    mp.set_property_native("pause", true)
end)

mp.register_event("file-loaded", ui.guard(function()
    if not asked then return end
    asked.loaded = true
    local v = mp.get_property_native("current-tracks/video")
    if not v or v.image or v.albumart or not mp.get_property_native("seekable") then return go() end
    ask.show()
end))
mp.register_event("playback-restart", ui.guard(function()
    local now = asked and asked.loaded and mp.get_property_number("time-pos")
    if not now then return end
    asked.from = asked.from or now
    if math.abs(now - asked.from) > 0.3 then go() end
end))
-- Moved to the very end: that does not always count as playing again.
mp.observe_property("eof-reached", "bool", ui.guard(function(_, over) if over and asked and asked.loaded then go() end end))
mp.observe_property("pause", "native", ui.guard(function()
    if asked and not mp.get_property_native("pause") then go() end
end))
mp.add_hook("on_unload", 40, function()
    before = not asked and files.full(mp.get_property("path", "")) or nil
    asked = nil
    ask.hide()
end)
mp.observe_property("idle-active", "native", function(_, idle) if idle then before = nil end end)

return ask
