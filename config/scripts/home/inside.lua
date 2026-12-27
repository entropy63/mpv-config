--[[ How many videos lie in a folder, in all its subfolders too, the first of them for the folder's picture, and some names to tell what
the folder is (title.lua).
A little at a time, so that the page never stands still, and only for folders whose card is on the screen.
What was found stays while mpv runs and is looked at again after a minute. ]]
local files = require "files"
local drives = require "drives"
local inside = {}

local STEP, KEEP = 0.006, 60 -- seconds
local MOST = 3000            -- folders in one folder; behind that it says "1200+ videos"
local DEEP = 12              -- links may lead in a circle
local NAMES = 40             -- so many names are enough to know a series
local found = {}             -- path -> { videos, first, more, time, names = { { name, dir, top } }, dirs = names of its subfolders, own = videos not in one }
local queue, timer = {}, nil

local function read(job)
    local at = table.remove(job.todo)
    local list = files.list(at.path) or {}
    job.folders = job.folders + 1
    local dirs = {}
    for _, e in ipairs(list) do
        if e.dir then dirs[#dirs + 1] = e
        else
            job.videos = job.videos + 1; job.first = job.first or e.path
            if #job.names < NAMES then job.names[#job.names + 1] = { name = e.name, dir = files.name(at.path), top = at.deep == 0 } end
        end
    end
    if at.deep == 0 then
        job.own = job.videos
        for _, d in ipairs(dirs) do job.dirs[#job.dirs + 1] = d.name end
    end
    -- The next one to look at is the last in the list: subfolders in their order, each to its end.
    if at.deep < DEEP then for i = #dirs, 1, -1 do job.todo[#job.todo + 1] = { path = dirs[i].path, deep = at.deep + 1 } end end
end

local function work()
    timer = nil
    local stop = mp.get_time() + STEP
    while queue[1] do
        local job = queue[1]
        -- A drive that fell asleep or was unplugged would hold up everything.
        local there = drives.state(job.path) == "yes"
        while there and #job.todo > 0 and job.folders < MOST and mp.get_time() < stop do read(job) end
        if there and #job.todo > 0 and job.folders < MOST then break end
        table.remove(queue, 1)
        if there then
            found[job.path] = { videos = job.videos, first = job.first, more = #job.todo > 0, time = mp.get_time(),
                names = job.names, dirs = job.dirs, own = job.own }
            job.done()
        end
    end
    if queue[1] then timer = mp.add_timeout(0.01, work) end
end

-- { videos, first, more, names, dirs, own }, or nil as long as nothing is known; then done() is called when there is news.
function inside.of(path, done)
    local now = found[path]
    if now and mp.get_time() - now.time < KEEP then return now end
    for _, job in ipairs(queue) do if job.path == path then return now end end
    queue[#queue + 1] = { path = path, todo = { { path = path, deep = 0 } }, folders = 0, videos = 0, own = 0, names = {}, dirs = {}, done = done }
    timer = timer or mp.add_timeout(0.01, work)
    return now
end

function inside.stop()
    if timer then timer:kill() end
    queue, timer = {}, nil
end

return inside
