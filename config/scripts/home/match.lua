--[[ Which of a site's answers is the one that was asked for? Or none: a wrong poster is worse than no poster.
A candidate: { titles, also = names that others gave it, year, last = year it ended, kind = "series" | "film", url, weight = how well known, episodes, best = false when
there is another kind of it that would rather be meant, plain = has its name for itself, site, id }. ]]
local name = require "name"
local match = { KNOWN = 80 } -- so well known that there is hardly a doubt, see weight

local LETTERS = {}
for base, list in pairs { a = "àáâãäåāăą", ae = "æ", c = "çćč", d = "ďđ", e = "èéêëēęě", g = "ğ", i = "ìíîïīı", l = "ł", n = "ñńň", o = "òóôõöøō", oe = "œ",
    r = "řŕ", s = "śšş", ss = "ß", t = "ťţ", u = "ùúûüūůű", y = "ýÿ", z = "źżž", x = "×",
    A = "ÀÁÂÃÄÅĀĂĄ", AE = "Æ", C = "ÇĆČ", D = "ĎĐ", E = "ÈÉÊËĒĘĚ", G = "Ğ", I = "ÌÍÎÏĪİ", L = "Ł", N = "ÑŃŇ", O = "ÒÓÔÕÖØŌ", OE = "Œ", R = "ŘŔ", S = "ŚŠŞ", T = "ŤŢ",
    U = "ÙÚÛÜŪŮŰ", Y = "ÝŸ", Z = "ŹŻŽ", [""] = "’‘ʼ´", [" "] = "“”„«»…·・：！？～☆★♪♥†‐‑−،؟" } do
    for c in list:gmatch("[\194-\244][\128-\191]*") do LETTERS[c] = base end
end
local NUMBERS = { ii = "2", iii = "3", iv = "4", vi = "6", vii = "7", viii = "8", ix = "9" }
local WORDS = { one = "1", two = "2", three = "3", four = "4", five = "5", six = "6", i = "1", v = "5" }

-- The same for "WALL·E", "Wall-E" and "wall e", for "Part II" and "Part Two".
function match.plain(text)
    text = name.plain((text:gsub("[\194-\244][\128-\191]*", LETTERS)))
    local before
    text = text:gsub("%S+", function(w)
        local new = NUMBERS[w] or (before == "part" or before == "chapter" or before == "volume") and WORDS[w] or w
        before = w
        return new
    end)
    return (text:gsub(" ", ""))
end
local plain = match.plain

local function close(a, b) return a and b and math.abs(a - b) <= 1 end

local function year_fits(q, c)
    if not q.year then return true end
    if close(q.year, c.year) then return true end
    -- The year of a later season.
    return c.kind == "series" and c.year ~= nil and (q.season or 1) > 1 and q.year > c.year and q.year <= (c.last or q.year)
end

-- "exact"; "begins": the name goes on after a colon or a dash; "also": only others call it that; nil.
local function same(q, c)
    if q.kind ~= "any" and c.kind ~= q.kind then return nil end
    local want, begins = plain(q.title), nil
    for _, t in ipairs(c.titles) do
        local bare = t:gsub("%s*%(%d%d%d%d%)%s*$", "")
        if plain(bare) == want then return year_fits(q, c) and "exact" or nil end
        -- Wonder Woman 1984 (2020)
        if q.year and plain(bare) == want .. q.year then return "exact" end
        local head = bare:match("^(.-)%s*:%s") or bare:match("^(.-)%s+[%-–]%s")
        if head and plain(head) == want and year_fits(q, c) then begins = begins or "begins" end
    end
    for _, t in ipairs(not begins and c.also or {}) do if plain(t) == want and year_fits(q, c) then return "also" end end
    return begins
end
match.same = same

-- No word in common: then a site knows it by another name, or it is something else.
function match.strange(q, c)
    local has = {}
    for w in name.plain(q.title):gmatch("%S+") do has[w] = true end
    for w in name.plain(c.titles[1]):gmatch("%S+") do if #w > 2 and has[w] then return false end end
    return true
end

local function only(list, fits)
    local one
    for _, c in ipairs(list) do if fits(c) then if one then return nil end; one = c end end
    return one
end

-- Several with the same name.
local function decide(q, list, count)
    if #list == 1 then return list[1] end
    if q.year then
        local one = only(list, function(c) return c.year == q.year end)
        if one then return one end
    end
    local some = {}
    for _, c in ipairs(list) do if c.best ~= false then some[#some + 1] = c end end
    if #some == 0 then some = list end
    if #some == 1 then return some[1] end
    local one = only(some, function(c) return c.plain end) or count and only(some, function(c) return c.episodes == count end)
    if one then return one end
    -- One that everybody knows, and others that hardly anybody does.
    table.sort(some, function(a, b) return (a.weight or 0) > (b.weight or 0) end)
    if (some[1].weight or 0) >= 60 and some[1].weight - (some[2].weight or 0) >= 30 then return some[1] end
end

-- The candidate; or nil and whether it was only unsure (then no other site is asked). count: videos in the folder.
function match.choose(q, list, count)
    local exact, begin, also = {}, {}, {}
    for _, c in ipairs(list) do
        local how = same(q, c)
        local to = how == "exact" and exact or how == "begins" and begin or how and also
        if to then to[#to + 1] = c end
    end
    if #exact > 0 then
        local one = decide(q, exact, count)
        return one, one == nil
    end
    -- "Demon Slayer" for "Demon Slayer: Kimetsu no Yaiba": only when all of them are the same story.
    if #begin > 0 and q.kind == "series" then
        local first
        for _, c in ipairs(begin) do for _, t in ipairs(c.titles) do
            local p = plain(t)
            if p:find(plain(q.title), 1, true) == 1 and p ~= plain(q.title) and (not first or #p < #first.p) then first = { p = p, c = c } end
        end end
        for _, c in ipairs(begin) do
            local fits = false
            for _, t in ipairs(c.titles) do fits = fits or first and plain(t):find(first.p, 1, true) == 1 end
            if not fits then return nil, false end
        end
        return first and first.c, false
    end
    -- Nicknames are given freely: "Demon Slayer" is one of a little-known series, too.
    local one = #begin == 0 and #also > 0 and decide(q, also, count)
    return one and (one.weight or 0) >= match.KNOWN and one or nil, false
end

-- "Night Train Season 2", "Night Train 2nd Season", "Night Train 2" and "Night Train II" among the answers of a site that has a poster for each.
function match.season(q, list, n)
    local base = plain(q.title)
    local ending = ({ "st", "nd", "rd" })[n] or "th"
    local want = { [base .. "season" .. n] = true, [base .. n .. ending .. "season"] = true, [base .. n] = true }
    for _, c in ipairs(list) do
        if c.kind == "series" then for _, t in ipairs(c.titles) do if want[plain(t)] then return c end end end
    end
end

return match
