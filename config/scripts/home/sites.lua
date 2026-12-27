--[[ The three services that know posters: how to ask them and how to read their answers. None wants a key.
TVmaze: series. AniList: anime, series and films. Wikipedia: films. ]]
local utils = require "mp.utils"
local net = require "net"
local sites = {}

local function year(v) return tonumber(tostring(v or ""):match("^(%d%d%d%d)")) end
local function list_of(v) return type(v) == "table" and v or {} end
local function link(v) return type(v) == "string" and v:gsub("^http://", "https://") or nil end

sites.tvmaze = { label = "TVmaze", base = "https://api.tvmaze.com", hosts = { ["api.tvmaze.com"] = true, ["static.tvmaze.com"] = true }, pause = 0.6 }
function sites.tvmaze.request(q) return { url = sites.tvmaze.base .. "/search/shows?q=" .. net.escape(q.title) } end
local HERE = { US = "US", GB = "UK", AU = "AU" }
function sites.tvmaze.read(data)
    local out = {}
    for _, e in ipairs(data) do
        local s = list_of(list_of(e).show)
        local title, image = net.text(s.name), list_of(s.image)
        if title then
            local titles = { title }
            local country = HERE[list_of(list_of(list_of(s.network).country or list_of(s.webChannel).country)).code]
            if country then titles[2] = title .. " " .. country end
            out[#out + 1] = { site = "tvmaze", id = tonumber(s.id), titles = titles, year = year(s.premiered), last = year(s.ended), kind = "series",
                url = link(image.original) or link(image.medium), weight = tonumber(s.weight) }
        end
    end
    return out
end
-- Posters of the single seasons.
function sites.tvmaze.seasons_request(id) return { url = ("%s/shows/%d/seasons"):format(sites.tvmaze.base, id) } end
function sites.tvmaze.read_seasons(data)
    local out = {}
    for _, s in ipairs(data) do
        local n, image = tonumber(list_of(s).number), list_of(list_of(s).image)
        if n then out[tostring(n)] = link(image.original) or link(image.medium) end
    end
    return out
end

-- TVmaze also searches among the names a series has elsewhere, but its answer does not say which: "Money Heist" gives "La Casa de Papel".
function sites.tvmaze.names_request(id) return { url = ("%s/shows/%d/akas"):format(sites.tvmaze.base, id) } end
function sites.tvmaze.read_names(data)
    local out = {}
    for _, a in ipairs(data) do out[#out + 1] = net.text(list_of(a).name) end
    return out
end

local QUERY = "query($s:String){Page(perPage:12){media(search:$s,type:ANIME,isAdult:false){id title{romaji english native} synonyms seasonYear "
    .. "startDate{year} format episodes popularity coverImage{extraLarge large}}}}"
local FORMAT = { TV = "series", TV_SHORT = "series", ONA = "series", OVA = "series", MOVIE = "film" }
-- It allows 30 requests a minute.
sites.anilist = { label = "AniList", base = "https://graphql.anilist.co", hosts = { ["graphql.anilist.co"] = true, ["s4.anilist.co"] = true }, pause = 3 }
function sites.anilist.request(q)
    return { url = sites.anilist.base .. "/", body = utils.format_json({ query = QUERY, variables = { s = q.title } }), headers = { "Accept: application/json" } }
end
function sites.anilist.read(data)
    local out = {}
    for _, m in ipairs(list_of(list_of(list_of(data.data).Page).media)) do
        local kind, t = FORMAT[list_of(m).format], list_of(list_of(m).title)
        local titles = {}
        for _, v in ipairs { t.english or false, t.romaji or false, t.native or false } do titles[#titles + 1] = net.text(v) end
        local also = {}
        for _, v in ipairs(list_of(list_of(m).synonyms)) do also[#also + 1] = net.text(v) end
        if kind and #titles > 0 then
            local cover = list_of(m.coverImage)
            local known = tonumber(m.popularity) or 0
            out[#out + 1] = { site = "anilist", id = tonumber(m.id), titles = titles, also = also, year = tonumber(m.seasonYear) or tonumber(list_of(m.startDate).year), kind = kind,
                url = link(cover.extraLarge) or link(cover.large), episodes = tonumber(m.episodes), best = m.format == "TV" or m.format == "MOVIE",
                -- 300,000 people have it in their lists: 91; 10,000: 67; 1,000: 50
                weight = known > 0 and math.log(known) / math.log(10) * 50 / 3 or 0 }
        end
    end
    return out
end

sites.wikipedia = { label = "Wikipedia", base = "https://en.wikipedia.org", hosts = { ["en.wikipedia.org"] = true, ["upload.wikimedia.org"] = true }, pause = 1 }
function sites.wikipedia.request(q)
    return { url = sites.wikipedia.base .. "/w/api.php?" .. net.query({ action = "query", format = "json", formatversion = 2, generator = "search",
        gsrsearch = q.title .. (q.year and " " .. q.year or "") .. " film", gsrlimit = 10, prop = "pageimages|description", piprop = "thumbnail", pithumbsize = 500, pilicense = "any" }) }
end
-- The short description says what an article is about: "2010 film by Christopher Nolan", "2010 soundtrack album by Hans Zimmer".
local NOT_A_FILM = { "soundtrack", "album", "score", "song", "single by", "series", "franchise", "trilogy", "character", "novel", "book", "festival", "award", "studio",
    "company", "director", "actor", "actress", "game", "upcoming", "unproduced", "cancelled", "list of", "topics referred", "documentary about the making" }
function sites.wikipedia.read(data)
    local out, pages = {}, {}
    for _, p in ipairs(list_of(list_of(data.query).pages)) do if type(p) == "table" then pages[#pages + 1] = p end end
    table.sort(pages, function(a, b) return (tonumber(a.index) or 99) < (tonumber(b.index) or 99) end)
    for _, p in ipairs(pages) do
        local title, about = net.text(p.title), (net.text(p.description) or ""):lower()
        local film = title and about:find("film")
        for _, w in ipairs(NOT_A_FILM) do film = film and not about:find(w, 1, true) end
        if film then
            local bare, more = title:match("^(.-)%s*%(([^()]*)%)$")
            if not more or more:find("film") then
                out[#out + 1] = { site = "wikipedia", id = tonumber(p.pageid), titles = { bare or title }, year = tonumber(about:match("%f[%d]([12]%d%d%d)%f[%D]") or more and more:match("%d%d%d%d")),
                    kind = "film", url = link(list_of(p.thumbnail).source), plain = more == nil }
            end
        end
    end
    return out
end

-- Only for the tests, and only this computer. pictures: the host the made-up picture addresses name.
function sites.use_test_server(server)
    assert(server:find("^127%.0%.0%.1:%d+$"), "only for tests")
    net.test = true
    for _, id in ipairs { "tvmaze", "anilist", "wikipedia" } do
        sites[id].base, sites[id].hosts = "http://" .. server .. "/" .. id, { [server] = true }
    end
    link = function(v) return type(v) == "string" and v or nil end
end

return sites
