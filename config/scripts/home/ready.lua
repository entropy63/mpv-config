-- ready(fn) runs fn once all scripts have loaded: mpv begins the first file, or becomes idle, only after that.
local waiting = {}

local function go()
    if not waiting then return end
    local all = waiting
    waiting = nil
    for _, fn in ipairs(all) do fn() end
end
mp.register_event("start-file", go)
local function idle(_, now)
    if now then go() end
    if not waiting then mp.unregister_event(go); mp.unobserve_property(idle) end
end
mp.observe_property("idle-active", "bool", idle)

return function(fn) if waiting then waiting[#waiting + 1] = fn else fn() end end
