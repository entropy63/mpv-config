--[[ Makes a picture ready for the pages: cut to size, round corners, raw BGRA (what overlay-add reads).
One helper mpv at a time with the lowest priority, whoever asks: pictures.lua or posters.lua. ]]

local utils = require "mp.utils"
local store = require "store"
local shrink = {}

local waiting, busy = {}, nil

-- Round corners go into the picture, because nothing can be drawn over it.
local function filter(w, h, round)
    local dx, dy = ("max(%g-X-0.5,X+0.5-%g)"):format(round, w - round), ("max(%g-Y-0.5,Y+0.5-%g)"):format(round, h - round)
    local a = ("clip(%g-hypot(max(%s,0),max(%s,0)),0,1)"):format(round + 0.5, dx, dy)
    return ("lavfi=[scale=%d:%d:force_original_aspect_ratio=increase,crop=%d:%d,format=gbrap,geq=r='r(X,Y)*%s':g='g(X,Y)*%s':b='b(X,Y)*%s':a='255*%s',format=bgra]")
        :format(w, h, w, h, a, a, a, a)
end

local function step()
    if busy or #waiting == 0 then return end
    busy = table.remove(waiting, 1)
    local job = busy
    local new = store.new(job.out)
    local args = { "mpv", "--no-config", "--load-scripts=no", "--priority=idle", "--msg-level=all=info",
        "--term-playing-msg=LENGTH=${=duration} SIZE=${=width}x${=height}", "--aid=no", "--sid=no", "--hwdec=no", "--vd-lavc-threads=2",
        "--frames=1", "--vf=" .. filter(job.w, job.h, job.round), "--ovc=rawvideo", "--of=rawvideo", "--o=" .. new }
    if job.start then args[#args + 1] = "--start=" .. job.start end
    args[#args + 1] = "--"
    args[#args + 1] = job.source
    local slow
    job.id = mp.command_native_async({ name = "subprocess", playback_only = false, capture_stdout = true, capture_stderr = true, args = args }, function(ok, r)
        slow:kill()
        busy = nil
        local said = ok and r.stdout or ""
        local good = not job.stopped and (utils.file_info(new) or {}).size == job.w * job.h * 4
        good = good and (not job.fits or job.fits(tonumber(said:match("SIZE=(%d+)")), tonumber(said:match("SIZE=%d+x(%d+)")))) and store.swap(new, job.out)
        if not good then os.remove(new) end
        job.done(good or false, tonumber(said:match("LENGTH=([%d.]+)")), job.stopped)
        step()
    end)
    slow = mp.add_timeout(20, function() mp.abort_async_command(job.id) end)
end

-- job: source, out, w, h, round, start (where in the video), fits(width, height), done(good, length, stopped).
function shrink.add(job)
    waiting[#waiting + 1] = job
    step()
end

-- done() is still called, once the helper is gone.
function shrink.stop(job)
    if job.stopped then return end
    job.stopped = true
    if busy == job then return mp.abort_async_command(job.id) end
    for i, j in ipairs(waiting) do if j == job then table.remove(waiting, i); break end end
    job.done(false, nil, true)
end

return shrink
