-- SubSource, API v1: first the title, then its subtitles.
local utils = require 'mp.utils'
local net = require 'net'
local name = require 'name'
local secrets = require 'secrets'

local site = {
    id = 'subsource', name = 'SubSource', home = 'https://subsource.net',
    needs = 'An API key of a free account: in the dashboard, on the API page.', fields = {{id = 'key', name = 'API key'}},
}
local BASE = 'https://api.subsource.net'

function site.ready(kept) return secrets.clean_key(kept.key) ~= nil end

local function ask(kept, path, done)
    return net.request({url = (site.test_base or BASE) .. '/api/v1' .. path,
        headers = {'Accept: application/json'}, keys = {'X-API-Key: ' .. kept.key}}, done)
end

local function read(answer)
    local data = answer.status == 200 and utils.parse_json(answer.body)
    if type(data) ~= 'table' or data.success == false or type(data.data) ~= 'table' then return nil, net.problem(answer) end
    return data.data
end

-- The title that is meant, or nil when none has this name.
local function choose(list, want)
    local best, best_points
    for _, one in ipairs(list) do
        if type(one) == 'table' and tonumber(one.movieId) then
            local points = 0
            local title = name.plain(want.title)
            if name.plain(net.text(one.title)) == title or name.plain(net.text(one.alternateTitle)) == title then
                points = 10
            elseif name.plain(net.text(one.title)):find(title, 1, true) then
                points = 2
            end
            local season = tonumber(one.season)
            if want.season and season then points = points + (season == want.season and 5 or -20) end
            local year = tonumber(one.releaseYear)
            if want.year and year then points = points + (year == want.year and 5 or math.abs(year - want.year) <= 1 and 2 or -4) end
            if points > 0 and (not best or points > best_points) then best, best_points = one, points end
        end
    end
    return best
end

function site.search(kept, want, languages, tell, done)
    tell(ask(kept, '/movies/search?' .. net.query({searchType = 'text', q = want.title, season = want.season}), function(answer)
        local titles, why, wait = read(answer)
        if not titles then return done(nil, why, wait) end
        local title = choose(titles, want)
        if not title then return done({}) end
        local wanted = {}
        for i, one in ipairs(languages) do wanted[i] = one.subsource end
        local path = '/subtitles?' .. net.query({movieId = ('%d'):format(tonumber(title.movieId)), language = table.concat(wanted, ','),
            limit = 100, page = 1, seasonNumber = want.season, episodeNumber = want.episode})
        tell(ask(kept, path, function(second)
            local list, reason, seconds = read(second)
            if not list then return done(nil, reason, seconds) end
            local found = {}
            for _, entry in ipairs(list) do
                local id = type(entry) == 'table' and tonumber(entry.subtitleId)
                if id then
                    local release = entry.releaseInfo
                    if type(release) == 'table' then release = release[1] end
                    found[#found + 1] = {
                        id = id, name = net.text(release) or net.text(title.title), language = entry.language,
                        title = net.text(title.title), year = tonumber(title.releaseYear), season = tonumber(title.season),
                        releases = type(entry.releaseInfo) == 'table' and entry.releaseInfo or nil,
                        deaf = entry.hearingImpaired == true or entry.hearingImpaired == 1,
                        foreign = entry.foreignParts == true or entry.foreignParts == 1, downloads = tonumber(entry.downloads) or 0,
                    }
                end
            end
            done(found)
        end))
    end))
end

function site.download(kept, item, tell, done)
    tell(ask(kept, ('/subtitles/%d/download'):format(item.id), function(answer)
        if answer.status ~= 200 then return done(nil, net.problem(answer)) end
        done(answer.body)
    end))
end

function site.check(kept, tell, done)
    tell(ask(kept, '/movies/search?' .. net.query({searchType = 'text', q = 'mountain'}), function(answer)
        local list, why = read(answer)
        done(not list and why or nil)
    end))
end

return site
