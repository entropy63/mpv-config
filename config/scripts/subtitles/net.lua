-- One web request through Windows' own curl.exe, without holding mpv up.
-- Address, headers, keys and body all go to curl through a private pipe as its
-- settings file, so neither the command line nor mpv's log has any of them.
local mp = require 'mp'
local utils = require 'mp.utils'
local win = require 'win'

local TIMEOUT, MAX_BYTES, MAX_REDIRECTS = 12, 10 * 1024 * 1024, 5
local PATIENCE = 3 -- seconds more than curl's own limit before it is stopped from here
local net = {test = false, curl = {'C:/Windows/System32/curl.exe'}}

function net.escape(text)
    return (tostring(text):gsub('[^%w%-_%.~]', function(c) return ('%%%02X'):format(c:byte()) end))
end

-- {a = 1, b = 'x y'} -> 'a=1&b=x%20y', in alphabetical order as OpenSubtitles asks
function net.query(values)
    local keys, parts = {}, {}
    for key in pairs(values) do keys[#keys + 1] = key end
    table.sort(keys)
    for _, key in ipairs(keys) do parts[#parts + 1] = key .. '=' .. net.escape(values[key]) end
    return table.concat(parts, '&')
end

local function origin(url) return url:match('^(%a+://[^/?#]+)') end

-- Links from the sites may hold blanks and letters that an address cannot.
local function clean(url)
    return type(url) == 'string' and url:gsub('[ \128-\255]', function(c) return ('%%%02X'):format(c:byte()) end) or ''
end

-- https only; in a test only the made-up server on this computer
function net.allowed(url)
    if type(url) ~= 'string' or url:find('[%c%s"\\]') then return false end
    if net.test then return url:find('^http://127%.0%.0%.1:%d+/') ~= nil end
    return url:find('^https://[%w%-%.]+/') ~= nil or url:find('^https://[%w%-%.]+:%d+/') ~= nil
end

-- What only the first server may see (a body such as a password, a key in the address)
-- never goes on to another one, whatever kind of redirect it is.
-- hosts: when given, no other server is asked either, also not after a redirect.
function net.may_ask(url, first, private, hosts)
    return net.allowed(url) and (not private or origin(url) == origin(first))
        and (not hosts or hosts[url:match('^%a+://([^/?#]+)'):lower()] == true)
end

local function quoted(text)
    return '"' .. text:gsub('[\\"]', '\\%0'):gsub('\r', '\\r'):gsub('\n', '\\n'):gsub('\t', '\\t') .. '"'
end

local function settings(request, url, body, seconds, with_keys)
    local lines = {
        -- globoff: [ ] and { } in an address are letters, not a pattern for many addresses
        'silent', 'globoff', 'url = ' .. quoted(url), 'max-time = ' .. seconds,
        'max-filesize = ' .. (request.most or MAX_BYTES), 'user-agent = ' .. quoted(request.agent or 'mpvSubtitles v1.0'),
        'proto = "' .. (net.test and '=http' or '=https') .. '"',
        'write-out = "\\n%{http_code} [%header{retry-after}] %{redirect_url}"',
    }
    if net.test then lines[#lines + 1] = 'noproxy = "*"' end
    local function header(text) lines[#lines + 1] = 'header = ' .. quoted(text) end
    for _, text in ipairs(request.headers or {}) do header(text) end
    if with_keys then
        for _, text in ipairs(request.keys or {}) do header(text) end
    end
    if body then
        header('Content-Type: application/json')
        lines[#lines + 1] = 'data-raw = ' .. quoted(body)
    end
    return table.concat(lines, '\n') .. '\n'
end

local CURL_ERRORS = {[28] = 'slow', [63] = 'big'}

-- request: url, headers, keys (headers sent only to the first address's own
-- server), body (JSON text, makes it a POST), private (a key is in the address),
-- timeout in seconds, most (bytes), agent, hosts ({[host] = true}: only these).
-- done({status, body, retry}) or done({err = 'offline'|'slow'|'big'|'blocked'}).
-- When done fails with an answer, it is called again with {err = 'odd'}.
-- Returns a function that cancels; done is not called after it.
function net.request(request, done)
    local first, body = clean(request.url), request.body
    local over, job, timer, pipe = false, nil, nil, nil
    local redirects, seconds = 0, request.timeout or TIMEOUT

    local function stop()
        if timer then timer:kill() end
        if pipe then pipe.close() end
        timer, pipe = nil, nil
    end
    local function finish(result)
        stop()
        if over then return end
        over = true
        -- An answer of a shape that nobody thought of must not end the script.
        local fine, fault = pcall(done, result)
        if fine then return end
        mp.msg.error(fault)
        fine, fault = pcall(done, {err = 'odd'})
        if not fine then mp.msg.error(fault) end
    end

    local function go(url)
        if not net.may_ask(url, first, body or request.private, request.hosts) then return finish({err = 'blocked'}) end
        local name
        name, pipe = win.pipe(settings(request, url, body, seconds, origin(url) == origin(first)))
        if not name then return finish({err = 'offline'}) end
        local args = {unpack(net.curl)}
        for _, one in ipairs({'-q', '-K', name}) do args[#args + 1] = one end
        job = mp.command_native_async({
            name = 'subprocess', playback_only = false, capture_stdout = true, capture_stderr = true,
            capture_size = (request.most or MAX_BYTES) + 65536, args = args,
        }, function(started, result)
            stop()
            if over then return end
            if not started or not result or result.status ~= 0 then
                return finish({err = CURL_ERRORS[result and result.status] or 'offline'})
            end
            local text, status, retry, location = result.stdout:match('^(.*)\n(%d+) %[([^%]]*)%] (.-)$')
            if not text then return finish({err = 'offline'}) end
            status = tonumber(status)
            if status >= 300 and status < 400 and location ~= '' then
                redirects = redirects + 1
                if redirects > MAX_REDIRECTS then return finish({err = 'blocked'}) end
                if status == 303 then body = nil end
                return go(clean(location))
            end
            finish({status = status, body = text, retry = tonumber(retry)})
        end)
        local late = mp.get_time() + seconds + PATIENCE
        timer = mp.add_periodic_timer(0.005, function()
            if pipe and pipe.try() ~= false then
                pipe = nil
                timer.timeout = 0.5 -- handed over: only the time is watched now
                timer:kill()
                timer:resume()
            end
            if mp.get_time() > late then
                local stuck = job
                finish({err = 'slow'})
                mp.abort_async_command(stuck)
            end
        end)
    end

    go(first)
    return function()
        over = true
        stop()
        if job then mp.abort_async_command(job) end
    end
end

-- Why an answer is no good, as one word. The site's own words are never passed on.
function net.problem(answer)
    if answer.err then return answer.err end
    local status = answer.status
    -- a 403 page of a guard in front of the site says nothing about the key
    if status == 401 or status == 403 and type(utils.parse_json(answer.body)) == 'table' then return 'key' end
    if status == 403 then return 'down' end
    if status == 402 then return 'paid' end
    if status == 406 then return 'used_up' end
    if status == 404 or status == 410 then return 'gone' end
    if status == 429 then return 'busy', math.min(answer.retry or 60, 3600) end
    if status >= 500 then return 'down' end
    return 'odd'
end

-- A text from a site, made safe to show in one line, or nil.
function net.text(value)
    if type(value) ~= 'string' or not win.is_utf8(value) then return nil end
    value = value:gsub('[%c]+', ' '):gsub('^ +', ''):gsub(' +$', '')
    if #value > 400 then value = value:sub(1, 400):gsub('[\192-\255]?[\128-\191]*$', '') end
    return value ~= '' and value or nil
end

return net
