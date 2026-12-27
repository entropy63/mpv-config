-- One list out of the answers of all sites: doubles joined, best first.
local name = require 'name'
local languages = require 'languages'

local list = {}

-- How much each release word says about whether the timing fits.
local WEIGHT = {source = 4, service = 2, edition = 3, size = 1, codec = 1}

local function release_points(want, about)
    local points = 0
    if want.group and about.group == want.group then points = points + 5 end
    for word, kind in pairs(about.words) do
        if want.words[word] then
            points = points + (WEIGHT[kind] or 0)
        elseif kind == 'edition' and WEIGHT.edition and word ~= 'proper' and word ~= 'repack' then
            points = points - 2 -- an extended cut does not fit the ordinary one
        end
    end
    return points
end

-- 1 same title, 0 cannot tell, -1 another title.
local function title_fits(want, title, year)
    if want.year and year and math.abs(want.year - year) > 1 then return -1 end
    if not title or title == '' or want.title == '' then return 0 end
    local a, b = name.plain(want.title), name.plain(title)
    if a == b then return 1 end
    if a:find('[\128-\255]') or b:find('[\128-\255]') then return 0 end -- the same title in another script
    if a:sub(1, #b + 1) == b .. ' ' or b:sub(1, #a + 1) == a .. ' ' then return 0 end
    return -1
end

-- 2 this episode, 1 a pack or unknown, nil another episode.
local function episode_fits(want, item, about)
    if not want.episode then
        if not want.season and (item.episode or 0) > 0 then return 1 end
        local season = item.season or about.season
        if want.season and season and season ~= want.season then return nil end
        return 1
    end
    local function same(season, first, last)
        if want.season and season and season > 0 and season ~= want.season then return false end
        if not first or first == 0 then return nil end
        if not last or last <= first then return want.episode == first and 2 end
        return want.episode >= first and want.episode <= last and 1
    end
    local by_site, by_name = same(item.season, item.episode, item.episode_to), nil
    -- only a full S01E03 in the name can overrule the site
    if about.season then by_name = same(about.season, about.episode, about.episode_to) end
    if not about.season and about.episode and not by_site then by_name = same(nil, about.episode, about.episode_to) end
    if by_site == false or by_name == false then return nil end
    return math.max(by_site or 1, by_name or 1)
end

local function judge(want, item, order)
    local about = name.release(item.name)
    for _, release in ipairs(item.releases or {}) do
        if type(release) == 'string' then
            local other = name.release(release)
            if release_points(want, other) > release_points(want, about) then about = other end
        end
    end
    local episode = episode_fits(want, item, about)
    -- the site knows this very file; numbers may be counted another way when the file has no season
    if not episode and item.same_file and not want.season then episode = 2 end
    if not episode then return false end
    item.episode_fits = episode
    item.title_fits = title_fits(want, item.title or about.title, item.year or about.year)
    item.release = release_points(want, about)
    item.order = order[item.language]
    return true
end

local function better(a, b)
    if a.same_file ~= b.same_file then return a.same_file end
    if (a.title_fits < 0) ~= (b.title_fits < 0) then return b.title_fits < 0 end
    if a.foreign ~= b.foreign then return b.foreign end
    if a.release ~= b.release then return a.release > b.release end
    if a.episode_fits ~= b.episode_fits then return a.episode_fits > b.episode_fits end
    if a.machine ~= b.machine then return b.machine end
    if a.order ~= b.order then return a.order < b.order end
    if a.title_fits ~= b.title_fits then return a.title_fits > b.title_fits end
    if a.trusted ~= b.trusted then return a.trusted end
    if a.downloads ~= b.downloads then return a.downloads > b.downloads end
    return a.place < b.place
end

local function same_key(item)
    local text = item.name:lower():gsub('%.%w%w%w$', ''):gsub('[%p%s]+', ' ')
    return table.concat({item.language, item.deaf and 'deaf' or '', item.foreign and 'foreign' or '', text}, '|')
end

-- answers: {{site = id, items = {...}}, ...} in the order of the sites; codes: wanted languages in order.
-- Returns rows, best first, and how many were left out because they are for another episode.
-- Each row: name, language (code), deaf, machine, same_file, sources = {{site, item}, ...}
function list.build(want, answers, codes)
    local order, rows, by_key, left_out = {}, {}, {}, 0
    for i, code in ipairs(codes) do order[code] = i end
    for _, answer in ipairs(answers) do
        for _, found in ipairs(answer.items) do
            local language = languages.find(found.language)
            if found.name and language and order[language] then
                local item = {}
                for key, value in pairs(found) do item[key] = value end
                item.language, item.place = language, #rows
                for _, key in ipairs({'same_file', 'foreign', 'machine', 'trusted', 'deaf'}) do item[key] = item[key] == true end
                local row = by_key[same_key(item)]
                if row and not row.from[answer.site] then
                    if judge(want, item, order) then
                        row.from[answer.site] = true
                        row.sources[#row.sources + 1] = {site = answer.site, item = found}
                        row.same_file, row.trusted = row.same_file or item.same_file, row.trusted or item.trusted
                        row.downloads = math.max(row.downloads, item.downloads)
                        row.episode_fits = math.max(row.episode_fits, item.episode_fits)
                        row.title_fits = math.max(row.title_fits, item.title_fits)
                    end
                elseif judge(want, item, order) then
                    item.sources, item.from = {{site = answer.site, item = found}}, {[answer.site] = true}
                    rows[#rows + 1] = item
                    by_key[same_key(item)] = item
                else
                    left_out = left_out + 1
                end
            end
        end
    end
    table.sort(rows, better)
    return rows, left_out
end

return list
