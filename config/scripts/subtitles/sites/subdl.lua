-- SubDL. API v2, and v1 only when v2 says that it does not exist.
local utils = require 'mp.utils'
local net = require 'net'
local secrets = require 'secrets'

local site = {
    id = 'subdl', name = 'SubDL', home = 'https://subdl.com/panel/api',
    needs = 'An API key of a free account.', fields = {{id = 'key', name = 'API key'}},
}
local BASE, FILES = 'https://api.subdl.com', 'https://dl.subdl.com'
local old = false -- v2 has said that it does not exist

local function base() return site.test_base or BASE end
local function files() return site.test_files or FILES end

function site.ready(kept) return secrets.clean_key(kept.key) ~= nil end

local function ask(kept, path, done)
    return net.request({url = base() .. path, headers = {'Accept: application/json'}, keys = {'Authorization: Bearer ' .. kept.key}}, done)
end

-- What a refusal says: 'busy', 'limit', 'nothing' (no such title), 'key', or nil when it does not say.
local function refusal(data)
    if type(data) ~= 'table' then return nil end
    local text = type(data.error) == 'table' and tostring(data.error.code) .. ' ' .. tostring(data.error.message)
        or type(data.error) == 'string' and data.error or type(data.message) == 'string' and data.message or ''
    text = text:lower()
    if text:find('too many') or text:find('rate.?limit') then return 'busy' end
    if text:find('limit') or text:find('quota') or text:find('exceeded') then return 'limit' end
    if text:find('key') or text:find('auth') then return 'key' end
    if text:find('movie') or text:find('title') or text:find('film') or text:find('subtitle') then return 'nothing' end
end

-- The address itself is unknown, not just the title that was asked for.
local function gone(answer)
    local why = refusal(utils.parse_json(answer.body or ''))
    return (answer.status == 404 or answer.status == 410) and (not why or why == 'key')
end

local function problem(answer)
    local why = refusal(utils.parse_json(answer.body or ''))
    if why == 'busy' or answer.status == 429 and why ~= 'limit' then return 'busy', math.min(answer.retry or 60, 3600) end
    if why == 'limit' then return 'limit' end
    return net.problem(answer)
end

local function flag(value) return value == true or value == 1 end

local function read(answer)
    local data = (answer.status == 200 or answer.status == 404) and utils.parse_json(answer.body)
    if type(data) ~= 'table' then return nil, problem(answer) end
    if data.status == false or data.error then
        local why = refusal(data)
        if why == 'nothing' then return {} end
        if why == 'key' then return nil, why end
        return nil, problem(answer)
    end
    local list = data.subtitles or data.results or data.data
    if type(list) == 'table' and type(list.subtitles) == 'table' then list = list.subtitles end
    if type(list) ~= 'table' then return nil, 'odd' end
    local found = {}
    for _, entry in ipairs(list) do
        if type(entry) == 'table' then
            local id, url = entry.n_id or entry.nId, net.text(entry.url)
            id = (type(id) == 'number' or type(id) == 'string') and tostring(id):match('^[%w%-_]+$') or nil
            if url and not url:find('^/[^/]') then url = nil end
            if id or url then
                local first, last = tonumber(entry.episode_from), tonumber(entry.episode_end)
                local releases = type(entry.releases) == 'table' and entry.releases or {}
                found[#found + 1] = {
                    id = id, url = url, name = net.text(entry.release_name) or net.text(entry.name) or net.text(releases[1]),
                    language = entry.language or entry.lang, season = tonumber(entry.season), year = tonumber(entry.year),
                    episode = tonumber(entry.episode) or first, episode_to = last, pack = flag(entry.full_season),
                    deaf = flag(entry.hi), downloads = tonumber(entry.downloads) or 0, releases = releases,
                }
            end
        end
    end
    return found
end

local function names(languages)
    local codes = {}
    for i, one in ipairs(languages) do codes[i] = one.subdl end
    return table.concat(codes, ',')
end

local function search_old(kept, want, languages, tell, done)
    local values = {api_key = kept.key, film_name = want.title, languages = names(languages), subs_per_page = 30, releases = 1, hi = 1,
        season_number = want.season, episode_number = want.episode, type = (want.season or want.episode) and 'tv' or 'movie'}
    -- the key is in the address here: this API knows no other way
    tell(net.request({url = base() .. '/api/v1/subtitles?' .. net.query(values), private = true}, function(answer) done(read(answer)) end))
end

function site.search(kept, want, languages, tell, done)
    if old then return search_old(kept, want, languages, tell, done) end
    local path
    if want.file then
        path = '/api/v2/files/search?' .. net.query({filename = want.file, languages = names(languages)})
    else
        path = '/api/v2/subtitles/search?' .. net.query({film_name = want.title, languages = names(languages),
            season = want.season, episode = want.episode, type = (want.season or want.episode) and 'tv' or 'movie'})
    end
    tell(ask(kept, path, function(answer)
        if gone(answer) then
            old = true
            return search_old(kept, want, languages, tell, done)
        end
        done(read(answer))
    end))
end

function site.download(kept, item, tell, done)
    local function finish(answer)
        if answer.status ~= 200 then return done(nil, problem(answer)) end
        done(answer.body)
    end
    if item.id and not old then
        tell(ask(kept, '/api/v2/subtitles/' .. item.id .. '/download', finish))
    elseif item.url then
        tell(net.request({url = files() .. item.url, keys = {'x-api-key: ' .. kept.key}}, finish))
    else
        done(nil, 'gone')
    end
end

function site.check(kept, tell, done)
    tell(ask(kept, '/api/v2/me', function(answer)
        if not gone(answer) then return done(answer.status ~= 200 and problem(answer) or nil) end
        search_old(kept, {title = 'mountain'}, {{subdl = 'EN'}}, tell, function(found, why) done(not found and why or nil) end)
    end))
end

return site
