-- Reads title, year, season, episode and release words out of a file name.
local name = {}

local VIDEO = {}
for word in ('mkv mp4 m4v avi mov wmv ts m2ts mts webm flv mpg mpeg ogm ogv vob rmvb rm 3gp divx asf'):gmatch('%S+') do
    VIDEO[word] = true
end

-- Release words. Each is {canonical name, group of words that exclude each other}.
local WORDS = {}
local function words(kind, list)
    for canonical, spellings in pairs(list) do
        for spelling in (canonical .. ' ' .. spellings):gmatch('%S+') do WORDS[spelling] = {canonical, kind} end
    end
end
words('size', {['2160p'] = '4k uhd', ['1080p'] = '1080i fhd', ['720p'] = '', ['576p'] = '', ['540p'] = '', ['480p'] = '', ['360p'] = ''})
words('source', {bluray = 'bdrip brrip bdremux bdmv bd', web = 'webrip webdl webhd', hdtv = 'pdtv dsr tvrip', dvd = 'dvdrip dvd5 dvd9', hdrip = '', cam = 'camrip hdcam telesync hdts'})
words('codec', {h264 = 'x264 avc', hevc = 'x265 h265', av1 = '', xvid = 'divx', vp9 = ''})
words('service', {amzn = '', nf = '', dsnp = '', hmax = '', atvp = '', hulu = '', pcok = '', cr = '', shahid = '', osn = ''})
words('sound', {aac = '', ac3 = '', eac3 = '', ddp = 'ddp5', dts = 'dtshd', truehd = '', atmos = '', flac = '', opus = ''})
words('edition', {extended = '', unrated = '', uncut = '', remastered = '', theatrical = '', imax = '', repack = '', proper = '', remux = ''})
words('other', {['10bit'] = 'hi10p', hdr = 'hdr10', dual = '', multi = '', dubbed = '', subbed = '', limited = '', internal = '', hardsub = ''})

-- These are never part of a title, so the title ends before them.
local STRONG = {}
for word in ('2160p 1080p 1080i 720p 576p 540p 480p 360p bluray bdrip brrip bdremux webrip webdl webhd hdtv pdtv dvdrip hdrip camrip x264 x265 h264 h265 hevc xvid 10bit hi10p'):gmatch('%S+') do
    STRONG[word] = true
end
-- These may be left at the end of a title that a strong word cut off.
local LEFTOVER = {web = true, dl = true, bd = true, uhd = true, repack = true, proper = true, extended = true, unrated = true, remastered = true,
    amzn = true, nf = true, dsnp = true, hmax = true, atvp = true, dual = true, multi = true}

local GENERIC = {}
for word in ('movies movie films film series shows tv anime videos video downloads download desktop new media torrents complete completed batch specials extras season أفلام افلام مسلسلات مسلسل انمي أنمي فيديو تحميلات'):gmatch('%S+') do
    GENERIC[word] = true
end

local LETTER = '%f[%w]'

local function plain_digits(text)
    text = text:gsub('\217([\160-\169])', function(c) return string.char(c:byte() - 160 + 48) end)
    return (text:gsub('\219([\176-\185])', function(c) return string.char(c:byte() - 176 + 48) end))
end

local function tidy(text)
    text = text:gsub('\226\128[\142\143\170-\174]', ''):gsub('\226\129[\166-\169]', ''):gsub('\194\160', ' ')
    text = text:gsub('\226\128[\144-\149]', '-')
    return plain_digits(text)
end

local function trim(text)
    text = text:gsub('%b[]', ' '):gsub('%b()', ' '):gsub('[%[%]%(%){}]', ' '):gsub('%s+', ' ')
    return (text:gsub('^[%s%-,~|]+', ''):gsub('[%s%-,~|]+$', ''))
end

local function is_year(text)
    local year = tonumber(text)
    return year and year >= 1900 and year <= tonumber(os.date('%Y')) + 1 and year or nil
end

-- 'web dl' and 'blu ray' are written in many ways; same length, so places stay right.
local function join_words(text)
    return (text:gsub('web[%s%-]dl', 'webdl '):gsub('web[%s%-]rip', 'webrip '):gsub('blu[%s%-]ray', 'bluray ')
        :gsub('([xh])%s(26[45])', '%1%2 '):gsub('10[%s%-]bit', '10bit '):gsub('bd[%s%-]rip', 'bdrip '):gsub('dvd[%s%-]rip', 'dvdrip '))
end

local SEASON_EPISODE = {
    LETTER .. 's(%d%d?%d?%d?)%s*%-?%s*ep?%s*(%d%d?%d?%d?)%f[%D]()',
    LETTER .. 'season%s*(%d%d?)%s*[,%-]?%s*episode%s*(%d+)()',
    LETTER .. 'season%s*(%d%d?)%s*[,%-]?%s*ep?%s*(%d+)()',
    'الموسم%s*(%d+)%s*[,%-]?%s*الحلق[^%s%d]+%s*(%d+)()',
    LETTER .. '(%d%d?)x(%d%d%d?)%f[%W]()',
}
local EPISODE = {
    '%s%-%s*(%d%d?%d?%d?)%f[%D]v?%d?%f[%W]()',
    LETTER .. 'episode%s*(%d+)()',
    LETTER .. 'ep%s*(%d+)%f[%W]()',
    LETTER .. 'e(%d%d%d?)%f[%W]()',
    'الحلق[^%s%d]+%s*(%d+)()',
    'حلق[^%s%d]+%s*(%d+)()',
    '#%s*(%d+)()',
}
local SEASON = {
    LETTER .. 'season%s*(%d%d?)%f[%D]', LETTER .. 's(%d%d?)%f[%W]', LETTER .. '(%d)%a%a%s+season%f[%W]',
    'الموسم%s*(%d+)', 'موسم%s*(%d+)',
}

local function find_first(text, patterns)
    for _, pattern in ipairs(patterns) do
        local from, _, a, b, c = text:find(pattern)
        if from then return from, a, b, c end
    end
end

-- A season without an episode, and where it stands.
local function find_season(text)
    local from, number = find_first(text, SEASON)
    return from, tonumber(number)
end

-- Pieces of one name, without help from folders.
local function read(text)
    text = tidy(text)
    local result = {words = {}}
    local group, rest = text:match('^%s*%[([^%]]+)%]%s*(.+)$')
    if group and rest:find('[%w\128-\255]') then
        result.group, text = group:lower(), rest
        -- [Group][Title][03][1080p]
        local title, more = text:match('^%[([^%]]+)%]%s*(.*)$')
        if title and not tonumber(title) then text = title .. ' ' .. more end
    end
    text = text:gsub('^www%.[%w%-]+%.%a+[%s%-]*', '')
    local dotted_number = text:find('^%d+%s*[%.%-]') ~= nil
    text = ' ' .. text:gsub('[_%.]', ' ') .. ' '
    if not text:find('%S%s%S') then text = text:gsub('%+', ' ') end
    local lower = join_words(text:lower())
    local cut = #text + 1

    local from, season, episode, after = find_first(lower, SEASON_EPISODE)
    if from then
        result.season, result.episode = tonumber(season), tonumber(episode)
        local last = lower:match('^%s*%-?%s*ep?(%d+)', after) or lower:match('^%-(%d%d%d?)%f[%W]', after)
        if last and tonumber(last) > result.episode then result.episode_to = tonumber(last) end
    else
        for _, pattern in ipairs(EPISODE) do
            local place, _, number = lower:find(pattern)
            if place and not (#number == 4 and is_year(number)) then
                from, result.episode = place, tonumber(number)
                break
            end
        end
        if not from then
            local place, _, number = lower:find('%s%[(%d%d%d?)%]')
            if not place then place, _, number = lower:find('%s(0%d%d?)%s*%f[%[%(%z]') end
            if not place then place, _, number = lower:find('%s(0%d%d?)%s*$') end
            if place and place > 1 then from, result.episode = place, tonumber(number) end
        end
        local place, number = find_season(lower)
        if place then
            result.season = number
            from = math.min(from or place, place)
        end
    end
    if from then cut = from end
    local episode_cut = from

    -- the last year before anything else that ends the title, never the first word
    local strong
    for place, word in lower:gmatch('()([%w]+)') do
        if STRONG[word] or word:find('^%d%d%d%d?x%d%d%d%d?$') then
            strong = place
            break
        end
    end
    local limit = math.min(cut, strong or cut)
    local place, bracket = lower:match('()[%(%[]%s*(%d%d%d%d)%s*[%)%]]')
    if place and is_year(bracket) then
        result.year = is_year(bracket)
        cut = math.min(cut, place)
    else
        local year_place
        for at, number in lower:gmatch('()%f[%w](%d%d%d%d)%f[%W]') do
            if at < limit and is_year(number) and lower:sub(1, at - 1):find('[%w\128-\255]') then
                year_place, result.year = at, is_year(number)
            end
        end
        if year_place then cut = math.min(cut, year_place) end
    end
    local by_word = strong and strong < cut
    if by_word then cut = strong end

    -- 03.mkv, 03 - The bridge.mkv: the title has to come from the folder
    if not result.episode then
        local number, more = lower:match('^%s*(%d%d?%d?)%f[%D](.*)$')
        if number and (more:find('^%s*$') or not result.year and (number:sub(1, 1) == '0' or dotted_number)) then
            result.leading = tonumber(number)
            result.leading_sure = number:sub(1, 1) == '0'
        end
    end

    local title = trim(text:sub(1, cut - 1))
    if by_word then
        while true do
            local head, tail = title:match('^(.-)%s+(%w+)$')
            if not head or not LEFTOVER[tail:lower()] then break end
            title = head
        end
    end
    result.title = title

    local from_words = math.min(cut, episode_cut or cut)
    for word in lower:sub(from_words):gmatch('[%w]+') do
        local known = WORDS[word]
        if known then result.words[known[1]] = known[2] end
    end
    if not result.group and next(result.words) then
        local last = text:match('%-%s?(%w+)%s*$') or text:match('%-(%w+)%s*%b[]%s*$')
        if last and not WORDS[last:lower()] and last:lower() ~= 'dl' and not tonumber(last) then result.group = last:lower() end
    end
    return result
end

local function generic(title)
    if title == '' or title:find('^%a:$') then return true end
    for word in title:lower():gmatch('%S+') do
        if not GENERIC[word] then return false end
    end
    return true
end

name.generic = generic

function name.without_extension(file)
    local stem, extension = file:match('^(.+)%.(%w+)$')
    return stem and VIDEO[extension:lower()] and stem or file
end

-- file: a file name; folders: names of the folders it is in, nearest first (optional).
-- Returns {title, year, season, episode, episode_to, words = {name = kind}, group}.
function name.parse(file, folders)
    local result = read(name.without_extension(file))
    local parents = {}
    for i = 1, math.min(#(folders or {}), 3) do parents[i] = read(folders[i]) end

    local parent, parent_season
    for _, one in ipairs(parents) do
        parent_season = parent_season or one.season
        if not parent and not generic(one.title) then parent = one end
        if parent then break end
    end
    if result.leading and parent and (result.leading_sure or parent_season) then
        result.episode, result.title = result.leading, ''
    end
    if result.episode or result.season then
        if not result.season then result.season = parent_season end
    end
    if result.title == '' and parent then
        result.title, result.year = parent.title, result.year or parent.year
    elseif parent and not result.year and name.plain(parent.title) == name.plain(result.title) then
        result.year = parent.year
    end
    result.leading, result.leading_sure = nil, nil
    return result
end

-- The same for the name of a subtitle, which may end in .ar.srt
local SUBTITLE = {srt = true, ass = true, ssa = true, vtt = true, sub = true, zip = true, rar = true}
function name.release(text)
    local stem, extension = text:match('^(.+)%.(%w+)$')
    if stem and SUBTITLE[extension:lower()] then text = stem:gsub('%.%l%l%l?$', '') end
    return name.parse(text)
end

-- Episode of a file inside a season pack, where '03.srt' means episode 3.
function name.episode_in_pack(file)
    local one = read((file:gsub('%.%w+$', '')))
    return one.season, one.episode or one.leading, one.episode_to
end

-- Title for comparing: no case, no signs, no leading 'the'.
function name.plain(title)
    local text = tidy(title or ''):lower():gsub('&', ' and '):gsub("['`’]", ''):gsub('[%p%s]+', ' ')
    text = text:gsub('^ ', ''):gsub(' $', '')
    return (text:gsub('^the ', ''))
end

-- What stands in the search field, and is read back when the owner changes it.
function name.text(want)
    local text = want.title
    if want.year and not want.episode then text = text .. ' ' .. want.year end
    if want.season and want.episode then
        text = ('%s S%02dE%02d'):format(text, want.season, want.episode)
    elseif want.episode then
        text = ('%s - %02d'):format(text, want.episode)
    elseif want.season then
        text = ('%s S%02d'):format(text, want.season)
    end
    return text
end

return name
