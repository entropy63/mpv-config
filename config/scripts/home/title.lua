--[[ Is a folder a series, an anime or a film, and by what name to ask for its poster? Only from names: nothing is opened.
Most of this knowledge is in subtitles/name.lua. What is general, private or a collection of several titles is never asked. ]]
local name = require "name"
local folders = require "folders"
local match = require "match"
local title = {}

local function set(list)
    local t = {}
    for w in list:gmatch("%S+") do t[w] = true end
    return t
end
-- A folder with nothing but these words in its name is no title.
local GENERAL = set [[general my new folder kids cartoon cartoons documentary documentaries misc miscellaneous other others various old hd 4k collection collections
    library sub subs subtitle subtitles extra special ova ovas ona bonus featurettes sample samples trailer trailers clips music concerts sports football
    course courses lecture lectures tutorial tutorials family wedding birthday holiday holidays vacation camera dcim roll phone mobile whatsapp telegram
    screen recording recordings captures obs gopro youtube temp tmp backup stuff watched unwatched animes animation
    عام عامة جديد مجلد عائلة العائلة أفراح ترجمة ترجمات وثائقي وثائقيات كرتون أطفال اطفال متنوع مسرحيات مسرحية الأفلام الافلام المسلسلات الأنمي الانمي فيديوهات الفيديو إضافات]]
-- What a chosen folder holds, when its name says so: "My Movies", "TV".
local HOLDS = { movie = set [[movie movies film films cinema فيلم أفلام افلام الأفلام الافلام]], show = set [[series tv show shows anime animes مسلسل مسلسلات المسلسلات أنمي انمي الأنمي الانمي]] }
local function without_and(word) return (word:gsub("^و", "")) end -- "ومسلسلات"
function title.holds(own)
    local movie, show = false, false
    for word in own:lower():gsub("[_%.%-]", " "):gmatch("%S+") do
        local bare = without_and(word)
        movie, show = movie or HOLDS.movie[word] or HOLDS.movie[bare], show or HOLDS.show[word] or HOLDS.show[bare]
    end
    if movie and not show then return "movie" end
    return show and not movie and "show" or nil
end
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
        local bare = without_and(word)
        if GENERAL[word] or GENERAL[bare] or name.generic(word) or name.generic(bare) and bare ~= "" then some = true
        elseif not word:find("^[%d&+,]$") and word ~= "and" then all = false end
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

-- "Night Train The Complete Series" -> "Night Train"
local function without_tail(what)
    local cut = true
    while cut do
        cut = false
        for _, tail in ipairs(TAILS) do
            local at = what:lower():find(tail)
            if at and at > 1 then what, cut = what:sub(1, at - 1), true end
        end
    end
    return what
end

-- "Season 1", "Night Train S02", "الموسم الأول"
function title.is_season(dir)
    local one = name.parse(dir)
    return one.season ~= nil and not one.episode or dir:find("^%s*الموسم") ~= nil or dir:find("^%s*موسم") ~= nil
end

-- How many of a folder's subfolders are seasons, and the title that these name themselves, if any. nil when they are not mostly seasons of
-- one title. of: the folder's own title, plain; a single season of another title is no series yet.
local function seasons(dirs, of)
    local count, others, common = 0, 0, nil
    for _, d in ipairs(dirs) do
        local one = name.parse(d)
        if one.season and not one.episode then
            local own = without_tail(one.title)
            count = count + 1
            if not name.generic(own) then
                if common and name.plain(common) ~= name.plain(own) then return nil end
                common = common or own
            end
        elseif title.is_season(d) then count = count + 1
        elseif not matches(d:lower():gsub("[_%.]", " "):gsub("^%s+", ""), PARTS) then others = others + 1 end
    end
    if count == 0 or others >= count or common and count < 2 and name.plain(common) ~= of then return nil end
    return count, common
end
-- The same for a card: by the folder's name and the names of its subfolders.
function title.seasons(own, dirs) return (seasons(dirs, name.plain(without_tail(name.parse(own).title)))) end

-- Names of folders and videos that say something of their own. series: its subfolders are seasons.
local function collection(all, of, series)
    local own = 0
    for _, d in ipairs(series and {} or all.dirs) do if not is_part(d, of) then own = own + 1 end end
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

-- The cleaned title, what else its name says, and the name itself; nil when it is not top or below it.
-- Fourth: whether the title is only lent from top's name. above(top): the names of top's subfolders. "Season 1" directly in top takes top's own name, when that is surely a series.
local function read(path, top, above)
    path = path:gsub("/", "\\")
    -- Names above the chosen folder are nobody's business (C:\Users\<name>).
    local from = top:gsub("/", "\\"):gsub("\\+$", "") .. "\\"
    local top_name = folders.name(top)
    if top_name:find("^%a:$") then top_name = nil end
    local names, own = {}, nil
    if top ~= "" and folders.key(path) == folders.key(top) then own = top_name
    else
        if path:sub(1, #from):lower() ~= from:lower() then return nil end
        for part in path:sub(#from + 1):gmatch("[^\\]+") do table.insert(names, 1, part) end
        own = table.remove(names, 1)
    end
    if not own then return nil end
    local one, lent = name.parse(own, names), false
    if above and top_name and #names == 0 and one.season and one.title == "" and folders.key(path) ~= folders.key(top) then
        local what = without_tail(name.parse(top_name).title)
        local of = name.plain(what)
        local count, common = seasons(above(top), of)
        if count and #of > 1 and not general(what) and (not common or name.plain(common) == of) then one, lent = name.parse(own, { top_name }), true end
    end
    return without_tail(one.title), one, own, lent
end
function title.text(path, top, above) return (read(path, top, above)) or "" end

-- What the videos call themselves ------------------------------------------------------------------------

-- Names of videos that say nothing at all. "Birthday" does: that the folder is a private one.
local NO_TITLE = set [[a one two three four five six first second third part parts cd disc disk movie film main feature video clip scene untitled title pilot finale episode ep
    الحلقة حلقة الجزء جزء فيلم مسلسل]]
local function no_title(text)
    if #name.plain(text) < 2 or name.generic(text) then return true end
    for word in name.plain(text):gmatch("%S+") do if not NO_TITLE[word] and not word:find("^%d+$") then return false end end
    return true
end
-- "got" for "Game of Thrones", "bsg" for "Battlestar Galactica": one word with the first letters of all the others in it, at most one letter more.
local function is_short_for(text, of)
    local first = {}
    for word in name.plain(of):gmatch("%S+") do first[#first + 1] = word:sub(1, 1) end
    text = name.plain(text)
    if #first < 2 or text:find("[^%l]") or #text < 2 or #text > #first + 1 or text:sub(1, 1) ~= first[1] then return false end
    local at = 1
    for c in text:gmatch(".") do if c == first[at] then at = at + 1 end end
    return at > #first
end

-- Those of PARTS that hold the title's own videos.
local HOLDERS = { "^dis[ck]", "^cd", "^dvd", "^part", "^vol", "^arc", "^الموسم", "^موسم", "^الجزء" }
-- Do the names of the videos bear out the folder's title? "yes": it may be asked. Else the title that they agree on and its year, or nil: then nothing is asked,
-- because the folder's name may be that of a person. chosen: then it has to be borne out; for a folder in a chosen one it is enough that they name no other title.
-- seasons: it is a season, or has some; then names without an episode mark may be those of episodes.
local function voice(all, of, chosen, seasons)
    local want, plain_of = match.plain(of), " " .. name.plain(of) .. " "
    local said, titles, marked, total = {}, {}, 0, 0
    for _, v in ipairs(all.names) do
        local one = name.parse(v.name)
        local low = v.name:lower()
        if not (low:find("sample") or low:find("trailer") or not v.top and matches(v.dir:lower(), PARTS) and not matches(v.dir:lower(), HOLDERS) or matches(low, CAMERA)) then
            total = total + 1
            if one.episode then marked = marked + 1 end
            local what = without_tail(one.title):gsub("%s+[Cc][Dd]%s*%d+$", ""):gsub("%s+[Pp]art%s*%d*$", "")
            -- "03 - The bridge"
            local numbered = not one.episode and not one.year and (v.name:find("^%s*0%d") or v.name:find("^%s*%d+%s*[%.%-]"))
            if not numbered and not no_title(what) and not is_short_for(what, of) then said[#said + 1] = { what = what, one = one, low = low } end
        end
    end
    -- Names without a mark say little beside many with one.
    local list, yes = {}, 0
    for _, s in ipairs(said) do if s.one.episode or marked * 2 < total then list[#list + 1] = s end end
    for _, s in ipairs(list) do
        local key, plain = match.plain(s.what), " " .. name.plain(s.what) .. " "
        -- "Personone birthday" does not make "Personone 2019" a film; "Night Train - The bridge" in "Season 1" is one of its episodes.
        local fits = key == want or (not chosen or s.one.episode or seasons) and plain:find(plain_of, 1, true) ~= nil
            or not chosen and plain_of:find(plain, 1, true) == 1
        if fits then yes = yes + 1 end
        local t = titles[key] or { what = s.what, n = 0 }
        titles[key] = t
        t.n, t.year = t.n + 1, t.year or s.one.year
        -- "Birthday 2019" and "Trip to Rome - 02" may be private: only what is named like a series or a release goes out.
        t.sure = t.sure or s.one.season or s.one.group or next(s.one.words) or s.one.episode and (s.low:find("%f[%w]ep?i?s?o?d?e?%s*%d") or s.low:find("حلق"))
    end
    local most
    for _, t in pairs(titles) do if t.n * 2 > #list then most = t end end
    local fits = yes > 0 and yes * 2 >= #list
    if chosen and marked * 2 < total then fits = yes * 2 > total end
    if chosen and fits and most and most.n > 1 and most.sure and match.plain(most.what) ~= want then
        -- "Dark" with nothing but "Dark Matter S01E01, S01E02" in it; but not "The series Dark S01E01".
        local plain = " " .. name.plain(most.what) .. " "
        local from, to = plain:find(plain_of, 1, true)
        if not general(plain:sub(1, from) .. plain:sub(to)) then return most.what, most.year end
    end
    if fits then return "yes" end
    if not chosen then
        if #list == 0 then return "yes" end
        if marked == 0 and seasons and not (most and most.n > 1) then return "yes" end
    end
    if most and most.sure and (most.n > 1 or #list == 1) then return most.what, most.year end
end

-- The folder further up that gave path its title, when its own name has none: "Some Person" for "Some Person\Series\Season 1"; and what around says of it,
-- without the folder that leads to path ("Series" is no other title beside it).
local function giver(path, around)
    local up = path:gsub("/", "\\"):match("^(.*)\\[^\\]+\\*$")
    local through
    while up and name.generic(name.parse(folders.name(up)).title) do
        through = not title.is_season(folders.name(up)) and folders.name(up) or nil
        up = up:match("^(.*)\\[^\\]+$")
    end
    local there = up and around(up)
    if not there or not through then return up, there end
    local less = setmetatable({ dirs = {} }, { __index = there })
    for _, d in ipairs(there.dirs) do if d ~= through then less.dirs[#less.dirs + 1] = d end end
    return up, less
end

-- { title, year, season, kind = "series" | "film" | "any", anime, sure = more than a guess }; nil: not one title, or not to be asked; "wait": the length of its video
-- would tell. Second: the same without its title, when only the name must not go out (kinds.lua wants to know).
-- path: top, or below it. above: see read. all: what inside.lua found; length of the first video in seconds, pending: not known yet.
-- A folder's own name may be a person's: when its videos or seasons name another title, that one is asked; and the name of a chosen folder only when they say it too.
-- around(dir): like all, for the folder that a season, or "01", has its title from; nil: not known yet, then "wait" too.
function title.of(path, top, all, length, pending, above, around)
    if all.videos == 0 then return nil end
    local what, one, own, lent = read(path, top, above)
    if not what then return nil end
    local low = own:lower():gsub("[_%.]", " ")
    -- S01-S05, Seasons 1-8: all of them
    if low:find("%f[%w]s%d%d?%s*%-%s*s?%d%d?%f[%W]") or low:find("seasons?%s*%d+%s*%-%s*%d+%f[%W]") then one.season = nil end
    local plain = name.plain(what)
    local given = not lent and one.title ~= name.parse(own).title -- by a folder further up
    local series, common = nil, nil
    if not one.season then series, common = seasons(all.dirs, plain) end
    local nameless = matches(low, PARTS) and not (one.season and one.title ~= "") or what == "" or general(what)
    local chosen = lent or folders.key(path) == folders.key(top)
    -- "general", or "Some Person", with "Night Train S01" and "Night Train S02" in it
    local theirs = common ~= nil and (nameless or plain:find("^[%d%s]+$") ~= nil or match.plain(common) ~= match.plain(what))
    if theirs then
        what, one = common, { words = {} }
        plain, nameless = name.plain(what), general(what)
    end
    if nameless then return nil end
    if #plain < 2 or not one.season and collection(all, plain, series) then return nil end
    local silent = false
    if not theirs then
        -- Seasons that carry the title bear it out as well.
        local says, year = voice(all, what, chosen and not common, one.season ~= nil or series ~= nil)
        silent = not says
        if says and says ~= "yes" then
            what, one, theirs = says, { season = one.season, year = year, words = {} }, true
            plain = name.plain(what)
            if general(what) or #plain < 2 then return nil end
        elseif says and around and given then
            -- "Some Person\Season 1" with "S01E01" in it, but "Season 2" beside it has "Night Train S02E01": what holds for the folder above holds here.
            local up, there = giver(path, around)
            if not there then return "wait" end
            local q = title.of(up, top, there, nil, nil, above)
            if not q then silent = true
            elseif match.plain(q.title) ~= match.plain(what) then
                what, one, theirs = q.title, { season = one.season, year = q.year, words = {} }, true
                plain = name.plain(what)
            end
        end
    end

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
    if plain:find("^[%d%s]+$") and not year and marked == 0 and not series and not next(one.words) then return nil end
    if chosen and not (year or one.season or series or marked * 2 >= total) then return nil end

    local kind
    if one.season or series or marked * 2 >= total then kind = "series"
    elseif main > 3 or length and length < 40 * 60 then kind = "series"
    elseif main <= 1 or all.names[1].name:lower():find("cd%s*%d") then
        if pending and not silent then return "wait" end
        kind = length and "film" or "any"
    else kind = "any" end
    local found = { title = what, year = year, season = one.season, kind = kind, sure = kind == "film" or year ~= nil or one.season ~= nil or series ~= nil or marked * 2 >= total,
        anime = own:find("^%s*%[[^%]]+%]%s*%S") ~= nil or group * 2 > total or long }
    if silent then found.title = nil; return nil, found end
    return found
end

return title
