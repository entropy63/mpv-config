--[[ Does a drive answer? One that is asleep, unplugged or in another house can hold up whoever asks it for many seconds,
so a helper process asks: once for each drive, and the answer counts for a minute. After that it is asked again, and
its last answer stays until the new one is there. ]]
local store = require "store"
local drives = {}

local LIMIT, GIVE_UP, KEEP = 3, 30, 60
local known = {} -- root -> { says = "yes" | "no" | "wait", time, asking, tell = who wants to know }

local function root_of(path)
    path = path:gsub("/", "\\")
    local drive = path:match("^%a:")
    if drive then return drive:upper() .. "\\" end
    local share = path:match("^\\\\[^\\]+\\[^\\]+")
    return share and share:lower() .. "\\"
end
local own = root_of(store.path()) -- mpv itself works from this one
-- Whether it can be asked at once: on mpv's own drive, or on that of the video that opens.
function drives.near(path, video)
    local root = root_of(path)
    return root ~= nil and (root == own or root == root_of(video))
end

local function ask(root)
    local e = known[root] or { says = "wait", tell = {} }
    if e.asking then return e end
    known[root], e.asking = e, true
    local began, id = mp.get_time(), nil
    local function settle(says, over)
        local news = e.says ~= says or over
        e.says, e.time = says, mp.get_time()
        if over then e.asking = false end
        if not news then return end
        local tell = e.tell
        e.tell = {}
        for fn in pairs(tell) do fn() end
    end
    -- It may still wake up after that, so nobody stops asking yet.
    local limit = mp.add_timeout(LIMIT, function() settle("no", false) end)
    local stop = mp.add_timeout(GIVE_UP, function() mp.abort_async_command(id) end)
    id = mp.command_native_async({ name = "subprocess", playback_only = false, capture_stdout = true, capture_stderr = true, args = { "icacls.exe", root } },
        function(ok, r)
            limit:kill(); stop:kill()
            -- Quick to say no: then it is just as quick to look oneself.
            local took = mp.get_time() - began
            settle(ok and not r.killed_by_us and (r.status == 0 or took < 1) and "yes" or "no", true)
        end)
    return e
end

-- "yes", "no" or "wait", and whether it is being asked now; then done() is called when there is news.
function drives.state(path, done)
    local root = root_of(path)
    if not root or root == own then return "yes", false end
    local e = known[root]
    if not e or not e.asking and mp.get_time() - e.time > KEEP then e = ask(root) end
    if done then e.tell[done] = true end
    return e.says, e.asking
end

-- Not only after a minute: the owner may just have plugged it in.
function drives.again(path)
    local root = root_of(path)
    if root and root ~= own then ask(root) end
end

return drives
