-- OpenSubtitles.com, REST API v1. The only site that knows files by their hash.
local utils = require 'mp.utils'
local net = require 'net'
local secrets = require 'secrets'

local TOKEN_LIFE = 23 * 3600 -- the site says 24 hours
local site = {
    id = 'opensubtitles', by_hash = true, name = 'OpenSubtitles', home = 'https://www.opensubtitles.com/en/consumers', credit = 'https://www.opensubtitles.com',
    needs = 'An API key. With your user name and password too: 20 downloads a day, not 5.',
    fields = {{id = 'key', name = 'API key'}, {id = 'user', name = 'User name', optional = true}, {id = 'password', name = 'Password', optional = true}},
}
local BASE = 'https://api.opensubtitles.com'
local logins = {} -- logins under way: who waits for them
local refused -- user name and password the site has said no to: not tried again

local function base(kept, without_token)
    if site.test_base then return site.test_base end
    local host = kept.token and not without_token and kept.host
    if host and (host == 'api.opensubtitles.com' or host:find('^[%w%-]+%.opensubtitles%.com$')) then return 'https://' .. host end
    return BASE
end

local function ask(kept, path, body, done, without_token)
    local keys = {'Api-Key: ' .. kept.key}
    if kept.token and not without_token then keys[2] = 'Authorization: Bearer ' .. kept.token end
    return net.request({
        url = base(kept, without_token) .. '/api/v1' .. path, headers = {'Accept: application/json'},
        keys = keys, body = body and utils.format_json(body),
    }, done)
end

local function read_rest(data)
    local left, used = tonumber(data.remaining_downloads or data.remaining), tonumber(data.downloads_count or data.requests)
    if not left then return end
    local total = tonumber(data.allowed_downloads) or used and left + used
    site.rest = {left = math.max(0, left), total = total}
end

-- Gives done(kept) with a token when there is a user name; done(nil, why) when refused.
local function signed_in(kept, tell, done)
    if not kept.user or not kept.password then return done(kept) end
    if kept.token and os.time() - (tonumber(kept.token_time) or 0) < TOKEN_LIFE then return done(kept) end
    local who = kept.user .. '\n' .. kept.password
    if refused == who then return done(nil, 'login') end
    kept.token = nil
    local waiting = logins[who .. '\n' .. kept.key]
    if waiting then
        waiting[#waiting + 1] = {kept = kept, done = done}
        return
    end
    waiting = {{kept = kept, done = done}}
    logins[who .. '\n' .. kept.key] = waiting
    local function all(token, host, ...)
        logins[who .. '\n' .. kept.key] = nil
        for _, one in ipairs(waiting) do
            if token then
                one.kept.token, one.kept.token_time, one.kept.host = token, os.time(), host
                one.done(one.kept)
            else
                one.done(nil, ...)
            end
        end
    end
    -- not handed to `tell`: a search that is given up must not take the login from a download
    ask(kept, '/login', {username = kept.user, password = kept.password}, function(answer)
        local data = utils.parse_json(answer.body or '')
        if type(data) == 'table' and (answer.status == 400 or answer.status == 401) then
            refused = who
            return all(nil, nil, 'login')
        end
        local token = answer.status == 200 and type(data) == 'table' and secrets.clean_key(data.token)
        if not token then return all(nil, nil, net.problem(answer)) end
        local host = tostring(data.base_url or ''):gsub('^https://', ''):gsub('/.*$', '')
        -- not kept when the owner changed something meanwhile
        local now = secrets.get(site.id)
        if now.key == kept.key and now.user == kept.user and now.password == kept.password then
            now.token, now.token_time, now.host = token, os.time(), host
            secrets.set(site.id, now)
        end
        all(token, host)
    end)
end

function site.ready(kept) return secrets.clean_key(kept.key) ~= nil end

function site.search(kept, want, languages, tell, done)
    local codes = {}
    for i, one in ipairs(languages) do codes[i] = one.opensubtitles end
    table.sort(codes)
    local values = {query = want.title:lower(), languages = table.concat(codes, ','), moviehash = want.hash,
        season_number = want.season, episode_number = want.episode,
        -- the year of an episode is its own, not the year in the name of its series
        year = not want.season and not want.episode and want.year or nil}
    if values.query == '' then values.query = nil end
    tell(ask(kept, '/subtitles?' .. net.query(values), nil, function(answer)
        local data = answer.status == 200 and utils.parse_json(answer.body)
        if type(data) ~= 'table' or type(data.data) ~= 'table' then return done(nil, net.problem(answer)) end
        local found = {}
        for _, entry in ipairs(data.data) do
            local a = type(entry) == 'table' and entry.attributes
            local file = type(a) == 'table' and type(a.files) == 'table' and a.files[1]
            local id = type(file) == 'table' and tonumber(file.file_id)
            if id then
                local about = type(a.feature_details) == 'table' and a.feature_details or {}
                found[#found + 1] = {
                    id = id, name = net.text(a.release) or net.text(file.file_name), language = a.language,
                    title = net.text(about.parent_title) or net.text(about.title), year = tonumber(about.year),
                    season = tonumber(about.season_number), episode = tonumber(about.episode_number),
                    same_file = a.moviehash_match == true and want.hash ~= nil, deaf = a.hearing_impaired == true,
                    machine = a.ai_translated == true or a.machine_translated == true, foreign = a.foreign_parts_only == true,
                    trusted = a.from_trusted == true, downloads = tonumber(a.download_count) or 0,
                }
            end
        end
        done(found)
    end, true))
end

-- How many downloads are left today, asked once in a session.
function site.count(kept, tell, done)
    if site.rest or not kept.user then return done() end
    signed_in(kept, tell, function(now, why)
        if not now then return done(why) end
        tell(ask(now, '/infos/user', nil, function(answer)
            local data = answer.status == 200 and utils.parse_json(answer.body)
            if type(data) == 'table' and type(data.data) == 'table' then read_rest(data.data) end
            done()
        end))
    end)
end

function site.download(kept, item, tell, done)
    local function fetch(now, again)
        tell(ask(now, '/download', {file_id = item.id}, function(answer)
            if answer.status == 401 and now.token and not again then
                now.token = nil
                return signed_in(now, tell, function(fresh, why, wait)
                    if not fresh then return done(nil, why, wait) end
                    fetch(fresh, true)
                end)
            end
            local data = utils.parse_json(answer.body or '')
            if type(data) ~= 'table' then return done(nil, net.problem(answer)) end
            read_rest(data)
            if answer.status == 406 then
                site.rest = {left = 0, total = site.rest and site.rest.total}
                return done(nil, 'used_up')
            end
            if answer.status ~= 200 or type(data.link) ~= 'string' then return done(nil, net.problem(answer)) end
            tell(net.request({url = data.link}, function(file)
                if file.status ~= 200 then return done(nil, net.problem(file)) end
                done(file.body)
            end))
        end))
    end
    signed_in(kept, tell, function(now, why, wait)
        if not now then return done(nil, why, wait) end
        fetch(now)
    end)
end

function site.check(kept, tell, done)
    refused, site.rest = nil, nil
    kept.token = nil
    if kept.user and kept.password then
        return signed_in(kept, tell, function(now, why)
            if not now then return done(why) end
            site.count(now, tell, function() done() end)
        end)
    end
    tell(ask(kept, '/subtitles?' .. net.query({languages = 'en', query = 'mountain'}), nil, function(answer)
        done(answer.status ~= 200 and net.problem(answer) or nil)
    end))
end

function site.forget() refused, site.rest = nil, nil end

return site
