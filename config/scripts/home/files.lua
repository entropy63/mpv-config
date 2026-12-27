-- Paths, folders in Explorer's order, plain words for lengths and times, and Windows' own file dialog.
local utils = require "mp.utils"
local files = {}

local function set(list)
    local t = {}
    for w in list:gmatch("%S+") do t[w] = true end
    return t
end
local VIDEO = set "3g2 3gp asf avi divx flv m2ts m4v mj2 mkv mov mp4 mpeg mpg mts mxf ogm ogv rm rmvb ts vob webm wmv y4m"
local AUDIO = set "aac ac3 aiff ape au dts flac m4a mka mp3 oga ogg opus wav wma"

function files.ext(path) return (path:match("%.([^.\\/]+)$") or ""):lower() end
function files.is_video(path) return VIDEO[files.ext(path)] or false end
function files.is_media(path) return VIDEO[files.ext(path)] or AUDIO[files.ext(path)] or false end
function files.is_url(path) return path:match("^%a[%w+.-]+://") ~= nil end

local function plain(str) return (str:gsub("%%(%x%x)", function(code) return string.char(tonumber(code, 16)) end)) end
local function is_utf8(str)
    str = str:gsub("[\240-\244][\128-\191][\128-\191][\128-\191]", " "):gsub("[\224-\239][\128-\191][\128-\191]", " "):gsub("[\194-\223][\128-\191]", " ")
    return not str:find("[\128-\255]")
end
-- The file name in an address, else its host. Never what follows ? or #, nor a user name: those may be keys.
local function name_in(url)
    local host, rest = url:gsub("[?#].*$", ""):match("^%a[%w+.-]+://([^/]*)(.*)$")
    local last = rest:match("([^/]+)/*$")
    if not last then return host:match("[^@]*$") end
    return is_utf8(plain(last)) and plain(last):gsub("%c", "") or last
end

-- Whether an address holds a password or a key: user:password@, or ?token=, &api_key=, #access_token= and the like, also in an
-- address that stands inside this one; and the logins of television sites.
local SECRET = set [[key token auth access sig signature password passwd pwd pass secret jwt hdnts hdnea hdntl hmac bearer oauth credential
    apikey authkey streamkey accesskey secretkey privatekey signkey userkey sessionkey licensekey]]
local ENDS = { "token", "secret", "password", "passwd", "signature" }
-- Behind "://", in small letters. All end in a number, so /live/channel/720p/index.m3u8 is not one.
local LOGIN = { "/live/[^/]+/[^/]+/%d+%.?%w*$", "/movie/[^/]+/[^/]+/%d+%.?%w*$", "/series/[^/]+/[^/]+/%d+%.?%w*$",
    "/timeshift/[^/]+/[^/]+/%d+/[^/]+/%d+%.?%w*$", -- minutes, then the time it began
    "^[^/]+/[^/]+/[^/]+/%d+$" }

local function secret_name(name)
    -- apiKey is api-key
    for part in plain(name):gsub("(%l)(%u)", "%1-%2"):lower():gmatch("%w+") do
        if SECRET[part] then return true end
        for _, e in ipairs(ENDS) do if part:sub(-#e) == e then return true end end
    end
    return SECRET[(plain(name):lower():gsub("%W", ""))] or false
end
local function login(path)
    local at = 1
    while true do
        at = select(2, path:find("://", at, true))
        if not at then return false end
        at = at + 1
        -- An address in a query ends at the next "&", but in a path that is a letter like any other.
        for _, stop in ipairs { "^[^?#]*", "^[^?#&]*" } do
            local rest = path:match(stop, at):lower()
            for _, form in ipairs(LOGIN) do if rest:find(form) then return true end end
        end
    end
end
function files.is_secret(path)
    if not files.is_url(path) then return false end
    for _ = 1, 4 do
        if path:match("://[^/?#]*@") then return true end
        for name in (path:match("[?#].*$") or ""):gmatch("[?#&;]([^=&;#?]*)") do if secret_name(name) then return true end end
        if login(path) then return true end
        local inner = plain(path)
        if inner == path then return false end
        path = inner
    end
    return true
end
-- Whether anything about it is written down: files, and streams whose address holds no key.
function files.may_be_kept(path)
    return path ~= "" and path ~= "-" and (not files.is_url(path) or path:match("^https?://") ~= nil and not files.is_secret(path))
end
-- mpv calls a stream without a title by the end of its address.
function files.own_title(url, title)
    return title and title ~= "" and not title:find("://", 1, true) and plain(url):sub(-#title) ~= title and title or nil
end

function files.name(path)
    if files.is_url(path) then return name_in(path) end
    return path:match("([^\\/]+)[\\/]*$") or path
end
function files.parent(path) return path:match("^(.*[\\/])[^\\/]+[\\/]*$") end
function files.full(path)
    return files.is_url(path) and path or mp.command_native({ "normalize-path", path }) or path
end
function files.join(dir, name) return dir:gsub("[\\/]+$", "") .. "\\" .. name end
function files.there(path)
    if files.is_url(path) then return true end
    return utils.file_info(path) ~= nil
end

-- "Part 2" before "Part 10", capital or not, as Explorer does.
local function natural(name)
    return (name:lower():gsub("%d+", function(d)
        d = d:gsub("^0+(%d)", "%1")
        return ("%03d%s"):format(#d, d)
    end))
end
function files.sort(list)
    local key = {}
    for _, n in ipairs(list) do key[n] = natural(n) end
    table.sort(list, function(a, b) return key[a] == key[b] and a < b or key[a] < key[b] end)
    return list
end

-- Folders first, then videos. nil when the folder cannot be read.
function files.list(dir)
    local names = utils.readdir(dir, "files")
    if not names then return nil end
    local dirs, videos = {}, {}
    for _, n in ipairs(names) do if files.is_video(n) and n:sub(1, 1) ~= "." then videos[#videos + 1] = n end end
    for _, n in ipairs(utils.readdir(dir, "dirs") or {}) do
        if not n:match("^[.$]") and n ~= "System Volume Information" then dirs[#dirs + 1] = n end
    end
    local out = {}
    for _, n in ipairs(files.sort(dirs)) do out[#out + 1] = { name = n, path = files.join(dir, n), dir = true } end
    for _, n in ipairs(files.sort(videos)) do out[#out + 1] = { name = n, path = files.join(dir, n) } end
    return out
end

function files.length(secs)
    local m = math.max(1, math.floor(secs / 60 + 0.5))
    if m < 60 then return m .. " min" end
    return m % 60 == 0 and ("%d h"):format(m / 60) or ("%d h %d min"):format(math.floor(m / 60), m % 60)
end

-- 41:10, 1:02:03
function files.clock(s)
    s = math.max(0, math.floor(s))
    return s >= 3600 and ("%d:%02d:%02d"):format(s / 3600, s / 60 % 60, s % 60) or ("%d:%02d"):format(s / 60, s % 60)
end

function files.day(time)
    local now, t = os.date("*t"), os.date("*t", time)
    local today = os.time({ year = now.year, month = now.month, day = now.day, hour = 0 })
    local clock = ("%d:%02d"):format(t.hour, t.min)
    if time >= today then return "Today, " .. clock end
    if time >= today - 86400 then return "Yesterday, " .. clock end
    local months = { "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec" }
    return ("%d %s%s"):format(t.day, months[t.month], t.year ~= now.year and " " .. t.year or "")
end

local asking -- one dialog at a time
-- kind: "folder", "video" or "subtitle". The path comes back as UTF-8; it goes in as an argument.
function files.ask(kind, start, fn)
    if asking then return end
    asking = true
    mp.command_native_async({
        name = "subprocess", playback_only = false, capture_stdout = true, capture_stderr = true,
        args = { "powershell.exe", "-NoProfile", "-STA", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden",
            "-File", mp.get_script_directory() .. "/pick.ps1", kind, start or "", tostring(mp.get_property_number("window-id", 0)) },
    }, function(ok, r)
        asking = false
        local path = ok and r.status == 0 and r.stdout:gsub("[\r\n]+$", "") or ""
        if ok and r.status ~= 0 then mp.msg.error("The file dialog failed: " .. (r.stderr or "")) end
        if path ~= "" then fn(path) end
    end)
end

return files
