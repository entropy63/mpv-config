--[[ Is a folder a series, an anime or a film, and by what name to ask for its poster? Only from names: nothing is opened.
Most of this knowledge is in subtitles/name.lua. What is general, private or a collection of several titles is never asked. ]]
local name = require "name"
local title = {}

local function set(list)
    local t = {}
    for w in list:gmatch("%S+") do t[w] = true end
    return t
end
-- A folder with nothing but these words in its name is no title.
local GENERAL = set [[my new folder kids cartoon cartoons documentary documentaries misc miscellaneous other others various old hd 4k collection collections
    library sub subs subtitle subtitles extra special ova ovas ona bonus featurettes sample samples trailer trailers clips music concerts sports football
    course courses lecture lectures tutorial tutorials family wedding birthday holiday holidays vacation camera dcim roll phone mobile whatsapp telegram
    screen recording recordings captures obs gopro youtube temp tmp backup stuff watched unwatched animes animation
    جديد مجلد عائلة العائلة أفراح ترجمة ترجمات وثائقي وثائقيات كرتون أطفال اطفال متنوع مسرحيات مسرحية الأفلام الافلام المسلسلات الأنمي الانمي فيديوهات الفيديو إضافات]]
-- Folders that belong to the title above them.
local PARTS = { "^dis[ck]%s*%d*$", "^cd%s*%d*$", "^dvd%s*%d*$", "^part%s+%w+$", "^part%d+$", "^vol%a*%s*%d+$", "^extras?$", "^bonus$", "^subs?$", "^subtitles?$", "^specials?$", "^o[vn]as?$", "^movies?$",
    "^films?$", "^featurettes?$", "^samples?$", "^trailers?$", "^nc[oe][pd]", "^creditless", "^behind the scenes$", "^deleted scenes$", "^scans?$", "^fonts?$", "^ost$",
    "^soundtracks?$", "^arc%s*%d+$", "^الموسم", "^موسم", "^الجزء", "^ترجم" }
-- What a camera, a phone or a recorder calls its videos.
local CAMERA = { "^img[_%-]?%d", "^vid[_%-]?%d", "^dsc", "^mvi[_%-]?%d", "^mov[_%-]?%d", "^pxl_", "^g[xhp]%d%d", "^gopr", "^dji", "^whatsapp", "^telegram", "^screen", "^bandicam",
    "^%d%d%d%d%-?%d%d%-?%d%d[%s_%-]", "^video[_%-]?%d" }
-- "Night Train The Complete Series", "Night Train Seasons 1-8"
local TAILS = { "%s+the complete series$", "%s+complete series$", "%s+the series$", "%s+tv series$", "%s+complete collection$", "%s+complete$", "%s+all seasons$",
    "%s+batch$", "%s+seasons?$", "%s+seasons?%s*%d+[%s%-to]+%d+$", "%s+season$" }

local function matches(text, list)
    for _, p in ipairs(list) do if text:find(p) then return true end end
    return false
end

local function general(text)
    if name.generic(text) then return true end
    local some, all = false, true
    for word in text:lower():gmatch("%S+") do
        if GENERAL[word] or name.generic(word) then some = true elseif not word:find("^%d$") then all = false end
    end
    return some and all
end
title.general = general

local function is_part(dir, of)
    local low = dir:lower():gsub("[_%.]", " "):gsub("^%s+", "")
    if matches(low, PARTS) or low:find("^%d+$") then return true end
    local one = name.parse(dir)
    return one.season ~= nil and one.title == "" or name.plain(one.title) == of
end

-- Names of folders and videos that say something of their own.
local function collection(all, of)
    local own = 0
    for _, d in ipairs(all.dirs) do if not is_part(d, of) then own = own + 1 end end
    if own > #all.dirs / 2 and (own > 1 or all.own == 0) then return true end
    -- Videos side by side, each with another title.
    local others, count, seen = 0, 0, {}
    for _, v in ipairs(all.names) do
        if v.top then
            local one = name.parse(v.name, { v.dir })
            local plain = name.plain(one.title)
            count = count + 1
            if not one.episode and plain ~= of and not plain:find("^[%d%s]*$") and not seen[plain] then others = others + 1; seen[plain] = true end
        end
    end
    return count >= 3 and others > count / 2
end

-- The cleaned title, what else its name says, and the name itself; nil when it is not below top.
local function read(path, top)
    path = path:gsub("/", "\\")
    -- Names above the chosen folder are nobody's business (C:\Users\<name>).
    local from = top:gsub("/", "\\"):gsub("\\+$", "") .. "\\"
    if path:sub(1, #from):lower() ~= from:lower() then return nil end
    local names = {}
    for part in path:sub(#from + 1):gmatch("[^\\]+") do table.insert(names, 1, part) end
    local own = table.remove(names, 1)
    if not own then return nil end
    local one = name.parse(own, names)
    local what, cut = one.title, true
    while cut do
        cut = false
        for _, tail in ipairs(TAILS) do
            local at = what:lower():find(tail)
            if at and at > 1 then what, cut = what:sub(1, at - 1), true end
        end
    end
    return what, one, own
end
function title.text(path, top) return (read(path, top)) or "" end

-- { title, year, season, kind = "series" | "film" | "any", anime, sure = more than a guess }; nil: not one title; "wait": the length of its video would tell.
-- path below top; all: what inside.lua found; length of the first video in seconds, pending: not known yet.
function title.of(path, top, all, length, pending)
    if all.videos == 0 then return nil end
    local what, one, own = read(path, top)
    if not what then return nil end
    local low = own:lower():gsub("[_%.]", " ")
    -- S01-S05, Seasons 1-8: all of them
    if low:find("%f[%w]s%d%d?%s*%-%s*s?%d%d?%f[%W]") or low:find("seasons?%s*%d+%s*%-%s*%d+%f[%W]") then one.season = nil end
    if matches(low, PARTS) and not (one.season and one.title ~= "") then return nil end
    if what == "" or general(what) then return nil end
    local plain = name.plain(what)
    if #plain < 2 or not one.season and collection(all, plain) then return nil end

    local total, marked, group, filmed, long, main = #all.names, 0, 0, 0, false, 0
    local year = one.year
    for _, v in ipairs(all.names) do
        local text = v.name:lower()
        local p = name.parse(v.name, { v.dir, own })
        if matches(text, CAMERA) then filmed = filmed + 1 end
        if v.name:find("^%s*%[[^%]]+%]%s*%S") then group = group + 1 end
        if p.episode then marked = marked + 1; long = long or p.episode >= 100 and not p.season end
        local beside = text:find("sample") or text:find("trailer") or not v.top and matches(v.dir:lower(), PARTS)
        if not beside and not p.episode then main = main + 1 end
        if total <= 2 and not year and p.year and name.plain(p.title) == plain then year = p.year end
    end
    if filmed > total / 2 then return nil end
    -- A folder called 2019 holds the videos of a year, unless more says that it is a title.
    if plain:find("^[%d%s]+$") and not year and marked == 0 and not next(one.words) then return nil end

    local kind
    if one.season or marked * 2 >= total then kind = "series"
    elseif main > 3 or length and length < 40 * 60 then kind = "series"
    elseif main <= 1 or all.names[1].name:lower():find("cd%s*%d") then
        if pending then return "wait" end
        kind = length and "film" or "any"
    else kind = "any" end
    return { title = what, year = year, season = one.season, kind = kind, sure = kind == "film" or year ~= nil or one.season ~= nil or marked * 2 >= total,
        anime = own:find("^%s*%[[^%]]+%]%s*%S") ~= nil or group * 2 > total or long }
end

return title
