--[[ At the end of a video from a folder a card counts 10 seconds down to the next video there.
keep-open=always makes mpv stop on the last picture instead of going straight on; eof-reached tells when. That is only
set for a video that was opened by itself: autoload.lua then lists its folder, and where it does not, the folder is read
here. Music, and playlists that the owner put together, go on as mpv.conf says. ]]

local ui = require "ui"
local files = require "files"
local settings = require "settings"
local ask = require "ask"
local next_video = {}

local panel, timer
local left, name, go
local folder        -- id of the entry that was opened by itself (autoload.lua's come around it), or with its whole folder
local cancelled     -- the owner does not want the next one after this video
next_video.instead = function() end -- main.lua: another video takes the place of this one
next_video.covered = function() return false end -- main.lua: a page or the menu is open

local stop = mp.get_property("keep-open") == "yes"

-- The folder of a file, or a folder itself, to compare.
local function dir_of(path) return (files.parent(files.full(path)) or ""):gsub("[\\/]+$", ""):lower() end
local function same_folder(a, b) return dir_of(a) == dir_of(b) end

mp.add_hook("on_before_start_file", 50, function()
    local list, still = mp.get_property_native("playlist") or {}, false
    for _, e in ipairs(list) do
        still = still or e.id == folder
        local from = e.current and e["playlist-path"]
        if from then
            folder = files.full(from):gsub("[\\/]+$", ""):lower() == dir_of(e.filename) and e.id or nil
            return
        end
    end
    folder = #list == 1 and list[1].id or still and folder or nil
end)
mp.add_hook("on_load", 50, function()
    cancelled = false
    if folder and stop and files.is_video(mp.get_property("path", "")) and not files.is_url(mp.get_property("path", "")) then
        mp.set_property("file-local-options/keep-open", "always")
    end
end)

-- Name of the next video, how to go there, and whether to go at once: what the owner added himself needs no card.
local function following()
    local list, pos = mp.get_property_native("playlist") or {}, mp.get_property_number("playlist-pos", -1)
    local path = mp.get_property("path", "")
    for i = pos + 2, #list do
        local f = list[i].filename
        local mine = not files.is_url(f) and same_folder(f, path)
        if not mine or files.is_video(f) then
            return list[i].title or files.name(f), function() mp.set_property_number("playlist-pos", i - 1) end, not mine
        end
    end
    if #list ~= 1 then return nil end
    path = files.full(path)
    local dir, me = files.parent(path), files.name(path)
    local found
    for _, f in ipairs(dir and files.list(dir) or {}) do
        if found and not f.dir then return f.name, function() ask.sure(f.path); next_video.instead(); mp.commandv("loadfile", f.path, "replace") end end
        found = found or f.name:lower() == me:lower() and not f.dir
    end
end

local function hide()
    if timer then timer:kill(); timer = nil end
    if panel and panel.opened then panel:close() end
end
next_video.hide = hide

local function play()
    hide()
    mp.set_property_native("pause", false)
    go()
end

local function cancel() cancelled = true; hide() end

local function draw(p)
    local x, y, w, h = p:card_box()
    p:text(x + 20, y + 28, "Next video in " .. left .. (left == 1 and " second" or " seconds"), { size = 13, color = "a3a4ab" })
    p:text(x + 20, y + 53, name, { size = 16, weight = 600, w = w - 40, auto = true })
    local bw = p:button("next:play", x + 20, y + 80, "Play now", play, { fill = "ffffff", hot = "d9d9de", color = "111111", weight = 600 })
    p:button("next:cancel", x + 30 + bw, y + 80, "Cancel", cancel)
    p:box(x + 12, y + h - 4, (w - 24) * left / 10, 2, { fill = "ff0000", r = 1 })
end

-- Called at the end of a video, and when a page or the menu that covered it has gone.
function next_video.show()
    if cancelled or not folder or panel and panel.opened or not mp.get_property_native("eof-reached") then return end
    if not files.is_video(mp.get_property("path", "")) or next_video.covered() then return end
    local at_once
    name, go, at_once = following()
    if at_once then return play() end
    if not name or not settings.get("next") then return end
    panel = panel or ui.new { name = "next", z = 1100, card = true, draw = draw, escape = cancel, keys = { ENTER = play } }
    left = 10
    panel:open()
    timer = mp.add_periodic_timer(1, ui.guard(function()
        left = left - 1
        if left <= 0 then play() else panel:redraw() end
    end))
end
function next_video.panel() return panel end

mp.observe_property("eof-reached", "bool", function(_, over)
    if over then next_video.show() else cancelled = false; hide() end
end)

return next_video
