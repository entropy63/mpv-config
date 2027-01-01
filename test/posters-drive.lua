-- Lets test/posters.js go through its table with the real files of config/scripts/home, without a window.
local utils = require "mp.utils"
local home = mp.command_native({ "expand-path", "~~/scripts/home/" })
package.path = home .. "/?.lua;" .. package.path
mp.get_script_directory = function() return home end
local o = { poster_server = "" }
require("mp.options").read_options(o, "home")
local TOP = "C:\\Users\\somebody\\Videos"
local settings = require "settings"
local tops, below = {}, {} -- path -> its chosen folder, and that one's subfolders
settings.top = function(path) return tops[path] or TOP end
settings.get = function(k) return k == "posters" end
local posters, title, sites = require "posters", require "title", require "sites"
for _, id in ipairs { "tvmaze", "anilist", "wikipedia" } do sites[id].pause = 0 end
posters.above = function(top) return below[top] or {} end
local beside = {} -- a folder -> what lies in it, see inside.lua
posters.around = function(dir) return beside[dir] end
local function found(videos, own)
    local all, seen = { videos = #videos, names = {}, dirs = {}, own = 0 }, {}
    for _, v in ipairs(videos) do
        local dir = v:match("^(.-)/")
        if not dir then all.own = all.own + 1 elseif not seen[dir] then seen[dir] = true; all.dirs[#all.dirs + 1] = dir end
        all.names[#all.names + 1] = { name = v:match("([^/]+)$"), dir = v:match("([^/]+)/[^/]+$") or own, top = not dir }
    end
    return all
end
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
        local own = r[1]:match("([^/|]+)|?$")
        local all = found(r[2], own)
        -- "Night Train|Season 1": the first one is itself chosen, on a drive of its own.
        local top, rest = r[1]:match("^(.-)|(.*)$")
        top = top and ("E:\\somebody\\%d\\%s"):format(i, top) or TOP
        local path = top .. (rest == "" and "" or "\\" .. (rest or r[1]):gsub("/", "\\"))
        tops[path], below[top] = top, r[6]
        jobs[i] = { path = path, all = all, length = r[3] and r[3] * 60 }
        -- The folders above it, up to the one directly in the chosen one (for that, the chosen one): r[7] lies there too.
        local up, last = path:match("^(.*)\\([^\\]+)$")
        local base, rel = up, last
        if #up > #top then
            base = top .. "\\" .. path:sub(#top + 2):match("^[^\\]+")
            rel = path:sub(#base + 2):gsub("\\", "/")
        end
        local there = {}
        for _, v in ipairs(type(r[7]) == "table" and r[7] or {}) do there[#there + 1] = v end
        for _, v in ipairs(r[2]) do there[#there + 1] = rel .. "/" .. v end
        jobs[i].above = {}
        local dir = up
        while #dir >= #base do
            local from, here = dir:sub(#base + 2):gsub("\\", "/"), {}
            if from ~= "" then from = from .. "/" end
            for _, v in ipairs(there) do if v:sub(1, #from) == from then here[#here + 1] = v:sub(#from + 1) end end
            jobs[i].above[dir] = found(here, dir:match("([^\\]+)$"))
            dir = dir:match("^(.*)\\")
        end
        beside = jobs[i].above
        jobs[i].q = title.of(path, top, all, jobs[i].length, nil, posters.above, posters.around)
        beside = {}
    end
    local function all_wanted() for _, j in ipairs(jobs) do beside = j.above; posters.want(j.path, j.all, j.length) end; beside = {} end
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
