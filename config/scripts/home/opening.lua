--[[ "Skip the opening": as many seconds as Settings says, for every key that had this jump in input.conf ("UP seek 85").
input.conf stays as it is: its keys get this command on top when mpv starts. Never into the next video: when not enough is
left, nothing is skipped. ]]
local settings = require "settings"
local ui = require "ui"

local aim, since -- where the last jump goes to, and when it was asked for

mp.add_key_binding(nil, "skip-opening", ui.guard(function(e)
    if e.event ~= "down" and e.event ~= "press" then return end -- held down it skips once
    local now, long = mp.get_property_number("time-pos"), mp.get_property_number("duration")
    if not now then return end
    -- For a moment mpv is still at the old place and does not say yet that it is on its way.
    if aim and (mp.get_property_native("seeking") or mp.get_time() - since < 0.3) then now = math.max(now, aim) end
    local by = settings.get("opening")
    if long and now + by > long - 2 then
        return mp.osd_message(("Only %d seconds left"):format(math.max(0, math.floor(long - now))), 2)
    end
    aim, since = now + by, mp.get_time()
    -- To a place, not by an amount: several quick ones would add up in mpv and could go past the end.
    mp.commandv("no-osd", "seek", aim, "absolute+exact")
    mp.osd_message(("Skipped %g s"):format(by), 2)
end), { complex = true })
mp.register_event("start-file", function() aim = nil end)
mp.register_event("playback-restart", function() aim = nil end) -- arrived, or somebody went elsewhere

for _, key in ipairs(settings.opening_keys) do mp.commandv("keybind", key, "script-binding home/skip-opening") end
