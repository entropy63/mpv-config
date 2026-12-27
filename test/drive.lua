-- Lets test/subs.js use the engine without the panel: one JSON question in, one answer out.
local utils = require 'mp.utils'
local options = {root = '', server = ''}
require('mp.options').read_options(options, 'drive')
package.path = options.root .. '/config/scripts/subtitles/?.lua;' .. package.path .. ';' .. options.root .. '/config/scripts/home/?.lua'
local net, name, engine = require 'net', require 'name', require 'engine'
local secrets, save = require 'secrets', require 'save'
engine.use_test_server(options.server)
local want, video, state

local function site(id)
    for _, one in ipairs(engine.sites) do if one.id == id then return one end end
end
local function read_json(path)
    local file = io.open(path, 'rb')
    local text = file:read('*a')
    file:close()
    return utils.parse_json(text)
end
local function show(now)
    local rows, sites = {}, {}
    for i, row in ipairs(now.rows) do
        local from = {}
        for n, source in ipairs(row.sources) do from[n] = source.site end
        rows[i] = {name = row.name, language = row.language, same = row.same_file, deaf = row.deaf, from = table.concat(from, '+'), fits = row.episode_fits}
    end
    for i, one in ipairs(now.sites) do sites[i] = {id = one.site.id, state = one.state, line = one.line} end
    return {rows = rows, sites = sites, asking = now.asking, left_out = now.left_out, rest = site('opensubtitles').rest}
end

-- Asks for the rules of real use. Test mode is always on again after it, or a later step could ask a real site.
local function outside_test(fn)
    local result = {}
    net.test = false
    local ok, problem = pcall(fn, result)
    net.test = true
    if not ok then error(problem, 0) end
    return result
end

local commands = {
    names = function(ask, reply)
        local result = {}
        for i, one in ipairs(read_json(ask.path)) do
            local got = name.parse(one[1], one[2])
            result[i] = {got.title, got.year or false, got.season or false, got.episode or false, got.episode_to or false}
        end
        reply(result)
    end,
    hash = function(ask, reply) reply({hash = require('hash')(ask.path) or false}) end,
    allowed = function(ask, reply)
        reply(outside_test(function(result)
            for i, url in ipairs(ask.urls) do result[i] = net.allowed(url) end
        end))
    end,
    may_ask = function(ask, reply)
        reply(outside_test(function(result)
            for i, one in ipairs(ask.list) do result[i] = net.may_ask(one[1], 'https://api.site.example/login', one[2]) end
        end))
    end,
    -- a program in curl's place that never reads its settings
    -- an answer that the code behind it cannot take: at once, and when the list is made of it
    fault = function(ask, reply)
        local list, answers = require 'list', {}
        local build = list.build
        list.build = function(wanted, found, codes)
            for _, one in ipairs(found) do if one.site == 'opensubtitles' then error('made by the test') end end
            return build(wanted, found, codes)
        end
        video = engine.video()
        engine.search(engine.want(video, 'Another S01E03'), {'ar', 'en'}, function(now)
            state = now
            if now.asking > 0 then return end
            list.build = build
            net.request({url = engine.site('subdl').test_base .. '/'}, function(answer)
                answers[#answers + 1] = answer.err or answer.status
                if not answer.err then error('made by the test') end
                local r = show(state)
                r.answers = answers
                reply(r)
            end)
        end)
    end,
    stuck = function(ask, reply)
        local curl, began = net.curl, mp.get_time()
        net.curl = {'powershell.exe', '-NoProfile', '-Command', 'Start-Sleep 30 #'}
        net.request({url = 'http://127.0.0.1:1/', timeout = 1}, function(answer)
            reply({err = answer.err, seconds = mp.get_time() - began})
        end)
        net.curl = curl
    end,
    -- two searches, the first not finished; then whether anything of the first still came
    twice = function(ask, reply)
        video = engine.video()
        local first, late = 0, false
        engine.search(engine.want(video, ask.first), {'ar', 'en'}, function() first = first + 1; if late then first = 1000 end end)
        late = true
        engine.search(engine.want(video, ask.second), {'ar', 'en'}, function(now)
            state = now
            if now.asking == 0 then mp.add_timeout(0.5, function() local r = show(state); r.first = first; reply(r) end) end
        end)
    end,
    cancel = function(ask, reply)
        engine.search(engine.want(engine.video(), ask.text), {'ar', 'en'}, function(now) state = now end)
        mp.add_timeout(0.3, function()
            engine.cancel()
            local before = state.asking
            mp.add_timeout(ask.after, function() reply({before = before, now = state.asking}) end)
        end)
    end,
    -- the text that is taken out of a packed file for a wanted language
    pick = function(ask, reply)
        local file = io.open(ask.path, 'rb')
        local data = file:read('*a')
        file:close()
        save.open(data, name.parse(ask.text), ask.language, function() end, function(text, kind) reply({text = text or false, kind = kind}) end)
    end,
    -- saves the sign-in of one site again and again, while another mpv does so for another site
    often = function(ask, reply)
        local one, fails = read_json(ask.path)[ask.site], 0
        for _ = 1, ask.times do if not engine.keep(site(ask.site), one) then fails = fails + 1 end end
        reply({fails = fails})
    end,
    keep_as = function(ask, reply)
        local values = read_json(ask.path)[ask.as]
        engine.check(site(ask.site), values, function(line) reply({line = line or false, kept = engine.keep(site(ask.site), values)}) end)
    end,
    same_kept = function(ask, reply)
        local kept, given = secrets.get(ask.site), read_json(ask.path)[ask.site]
        reply({key = kept.key == given.key, user = kept.user == given.user, password = kept.password == given.password})
    end,
    keep = function(ask, reply)
        local all, ok = read_json(ask.path), {}
        for _, id in ipairs(ask.sites) do ok[#ok + 1] = engine.keep(site(id), all[id]) end
        reply(ok)
    end,
    forget = function(ask, reply) reply({engine.keep(site(ask.site), nil)}) end,
    kept = function(ask, reply)
        local one = secrets.get(ask.site)
        reply({key = one.key ~= nil, user = one.user ~= nil, token = one.token ~= nil})
    end,
    check = function(ask, reply)
        engine.check(site(ask.site), read_json(ask.path)[ask.as or ask.site], function(line) reply({line = line or false}) end)
    end,
    search = function(ask, reply)
        video = engine.video()
        if ask.fresh then for _, one in ipairs(engine.sites) do engine.keep(one, secrets.get(one.id).key and secrets.get(one.id)) end end
        want = engine.want(video, ask.text)
        local steps, over = {}, false
        engine.search(want, ask.codes or {'ar', 'en'}, function(now)
            state = now
            steps[#steps + 1] = now.asking
            if now.asking == 0 and not over then
                over = true
                mp.add_timeout(ask.after or 0.05, function()
                    local result = show(state)
                    result.steps, result.text = steps, name.text(want)
                    reply(result)
                end)
            end
        end)
    end,
    download = function(ask, reply)
        engine.download(state.rows[ask.row], want, video, function(path, beside)
            if not path then return reply({line = beside}) end
            engine.load(path, state.rows[ask.row].language)
            mp.add_timeout(0.1, function()
                local track = mp.get_property_native('current-tracks/sub') or {}
                reply({path = path, beside = beside, shown = track['external-filename'], language = track.lang})
            end)
        end)
    end,
}

mp.register_script_message('ask', function(id, text)
    local ask = utils.parse_json(text)
    local ok, why = pcall(commands[ask.do_], ask, function(answer)
        mp.commandv('script-message', 'answer', id, (utils.format_json(answer)))
    end)
    if not ok then mp.commandv('script-message', 'answer', id, (utils.format_json({crash = tostring(why)}))) end
end)
