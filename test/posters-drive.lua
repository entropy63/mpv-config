-- Lets test/posters.js go through its table with the real files of config/scripts/home, without a window.
local utils = require "mp.utils"
local home = mp.command_native({ "expand-path", "~~/scripts/home/" })
package.path = home .. "/?.lua;" .. package.path
mp.get_script_directory = function() return home end
local o = { poster_server = "" }
require("mp.options").read_options(o, "home")
local TOP = "C:\\Users\\somebody\\Videos"
local settings = require "settings"
settings.get = function(k) if k == "folder" then return TOP end return k == "posters" end
local posters, title, sites = require "posters", require "title", require "sites"
for _, id in ipairs { "tvmaze", "anilist", "wikipedia" } do sites[id].pause = 0 end
local function inside(name)
    for i = 1, 60 do
        local n, v = debug.getupvalue(posters.want, i)
        if n == name then return v end
    end
end

mp.register_script_message("table", function(file)
    local f = io.open(file, "rb")
    local rows = utils.parse_json(f:read("*a"))
    f:close()
    local jobs = {}
    for i, r in ipairs(rows) do
        local all = { videos = #r[2], names = {}, dirs = {}, own = 0 }
        local own, seen = r[1]:match("([^/]+)$"), {}
        for _, v in ipairs(r[2]) do
            local dir = v:match("^(.-)/")
            if not dir then all.own = all.own + 1 elseif not seen[dir] then seen[dir] = true; all.dirs[#all.dirs + 1] = dir end
            all.names[#all.names + 1] = { name = v:match("([^/]+)$"), dir = dir or own, top = not dir }
        end
        jobs[i] = { path = TOP .. "\\" .. r[1]:gsub("/", "\\"), all = all, length = r[3] and r[3] * 60 }
        jobs[i].q = title.of(jobs[i].path, TOP, all, jobs[i].length)
    end
    local function all_wanted() for _, j in ipairs(jobs) do posters.want(j.path, j.all, j.length) end end
    local waiting
    local function go()
        waiting = nil
        all_wanted()
        posters.work(function() waiting = waiting or mp.add_timeout(0, go) end)
    end
    go()
    local ended
    ended = mp.add_periodic_timer(0.2, function()
        local index = inside("index")
        local state = {}
        local ready = true
        for i, j in ipairs(jobs) do
            local q = j.q
            local e = index.folders[require("pictures").hash(j.path:lower())]
            local a = q and index.asked[select(2, inside("query")(j.path, j.all, j.length))]
            if q and not e and not (a and a.state ~= "hit") then ready = false end
            state[i] = { ask = q and table.concat({ q.title, q.year or "", q.season or "", q.kind, q.anime and "anime" or "" }, "|") or false, url = e and e.url or false, state = a and a.state or false }
        end
        if not ready then return end
        ended:kill()
        mp.set_property("user-data/table", (utils.format_json(state)))
    end)
end)
