--[[ saved/subtitles: files that belong to a video but cannot lie beside it. Those that "find subtitles" could not save there,
and copies of those that a person added (see added.lua). index.json says which belong to which video:
    { [video] = { files = { { file, pair, from, time, size, title, lang } }, on, used, size } }
    file: name in this folder, nil: only the link to it (too large)     pair: the .sub of an .idx
    from: where a person added it from, time: of that file when it was copied
    on: which track is chosen, see added.lua     used: when the video was open last     size: of the video, to know it again
An older version wrote plain lists of names. Written through store.lua of scripts/home: whole or not at all, one mpv at a
time. Also read by scripts/home, to forget videos: so nothing is required here that has another namesake there. ]]
local mp = require 'mp'
local utils = require 'mp.utils'
local store = require 'store' -- of scripts/home, like this one
local files = require 'files'
local win = require 'win'

local FOLDER = 'subtitles'
local INDEX = FOLDER .. '\\index.json'
local MOST, MOST_SIZE = 500, 300 * 1024 * 1024
local kept = {most_file = 20 * 1024 * 1024}
kept.folder = store.path(FOLDER):gsub('\\', '/')

-- One and the same name for a video, however it was opened; second: whether it is a file.
function kept.id(path)
    if path:find('^file://') then path = path:sub(8):gsub('^/(%a:)', '%1') end
    if path:find('^%a[%w%+%-%.]+://') or path == '-' then return path, false end
    path = mp.command_native({'normalize-path', path}) or path
    return (path:gsub('\\', '/')), true
end

-- The address of a stream may hold a key, so only its hash is written down.
local function key_of(path)
    local id, on_disk = kept.id(path)
    return on_disk and id or 'stream ' .. (win and win.sha256(id) or '')
end

function kept.same(a, b) return a and b and a:gsub('\\', '/'):lower() == b:gsub('\\', '/'):lower() end

-- A name in our own folder and nothing else, whatever stands in the file.
local function plain_file(name)
    return type(name) == 'string' and name ~= '' and not name:find('[\\/:%c]') and not name:find('^%.') and not name:find('^index%.json') and name or nil
end
local function text(v) return type(v) == 'string' and v ~= '' and v or nil end

local function entry(e)
    local out = {files = {}, used = 0}
    if type(e) ~= 'table' then return out end
    out.on, out.used, out.size = text(e.on), tonumber(e.used) or 0, tonumber(e.size)
    for _, f in ipairs(type(e.files) == 'table' and e.files or e) do
        if type(f) == 'string' then f = {file = f, lang = f:match('%.(%a%a)%.%w+$')} end
        if type(f) == 'table' then
            local one = {file = plain_file(f.file), pair = plain_file(f.pair), from = text(f.from), time = tonumber(f.time), size = tonumber(f.size),
                title = text(f.title), lang = text(f.lang)}
            if one.from and files.is_secret(one.from) then one.from = nil end
            if one.file or one.from then out.files[#out.files + 1] = one end
        end
    end
    return out
end

local function find(all, key)
    if all[key] then return key end
    for other in pairs(all) do if type(other) == 'string' and kept.same(other, key) then return other end end
end

function kept.place(name) return kept.folder .. '/' .. name end
function kept.has(item) return item.file and utils.file_info(kept.place(item.file)) ~= nil end
-- What a file is called in `on`: it stays the same when a link becomes a copy.
function kept.name(item) return item.from or item.file end
function kept.delete(item)
    for _, name in ipairs({item.file or false, item.pair or false}) do if name then win.delete(kept.place(name)) end end
end

-- What is kept for this video, or nil. near(path): whether it can be looked for there without waiting.
function kept.get(path, near)
    local all = store.read(INDEX)
    if not all then return nil end
    local key = key_of(path)
    local found = find(all, key)
    if found then return entry(all[found]) end
    -- Moved to another folder: the same name and size, and no longer where it was.
    local name, info = key:match('[^/]+$'):lower(), nil
    for old, e in pairs(all) do
        if type(old) == 'string' and type(e) == 'table' and e.size and old:match('[^/]*$'):lower() == name and near(old) then
            info = info or utils.file_info(path) or {}
            if e.size == info.size and not utils.file_info(old) then
                store.change(INDEX, function(now)
                    if now[old] and not now[key] then now[key], now[old] = now[old], nil end
                    return now
                end)
                return entry(e)
            end
        end
    end
end

-- fn(entry) changes what is kept for this video, once more later when it could not be written; without any files left nothing is. gone: it holds what must not stay in the old one.
-- Returns the entry, and false when it cannot be written.
function kept.change(path, fn, gone)
    local key, result = key_of(path), nil
    local info = utils.file_info((kept.id(path)))
    local _, fine = store.change(INDEX, function(all)
        local old = find(all, key)
        local e = entry(old and all[old])
        fn(e)
        if old then all[old] = nil end
        e.size = info and info.size or e.size
        if #e.files > 0 then all[key] = e end
        result = e
        -- Too many or too much: what was not open for the longest time goes first, never this one.
        local list, size = {}, 0
        for k, v in pairs(all) do
            local one = {key = k, e = entry(v), size = 0}
            for _, f in ipairs(one.e.files) do one.size = one.size + (f.file and (f.size or (utils.file_info(kept.place(f.file)) or {}).size) or 0) end
            list[#list + 1], size = one, size + one.size
        end
        local n = #list
        if n > MOST or size > MOST_SIZE then
            table.sort(list, function(a, b) return a.e.used < b.e.used end)
            for _, one in ipairs(list) do
                if n <= MOST and size <= MOST_SIZE then break end
                if one.key ~= key then
                    all[one.key], n, size = nil, n - 1, size - one.size
                    for _, item in ipairs(one.e.files) do kept.delete(item) end
                end
            end
        end
        return all, gone
    end)
    return result, fine ~= false
end

function kept.there() return utils.file_info(kept.folder .. '/index.json') ~= nil end

function kept.forget(path)
    if not kept.there() then return end
    kept.change(path, function(e)
        for _, item in ipairs(e.files) do kept.delete(item) end
        e.files = {}
    end, true)
end
-- The folder has nothing but ours in it.
function kept.clear()
    if not kept.there() then return end
    store.change(INDEX, function() return {}, true end)
    for _, name in ipairs(utils.readdir(kept.folder, 'files') or {}) do
        if plain_file(name) then win.delete(kept.place(name)) end
    end
end

-- Writing --------------------------------------------------------------------------------------------

-- parts: { {ending, data}, ... } , all under the same name. Never over an existing file. Returns the paths, or nil.
function kept.write_new(folder, stem, parts)
    local fresh, fine = {}, true
    for i, part in ipairs(parts) do
        local data = part[2]
        fresh[i] = ('%s/%s.%s.part'):format(folder, stem, (win.random_name() or ''):sub(1, 8))
        local file = io.open(fresh[i], 'wb')
        fine = fine and file ~= nil
        if fine then
            local written = file:write(data)
            fine = file:close() and written and true or false
        elseif file then file:close() end
    end
    for number = 1, fine and 200 or 0 do
        local paths, free = {}, true
        for i, part in ipairs(parts) do
            paths[i] = ('%s/%s%s%s'):format(folder, stem, number > 1 and '.' .. number or '', part[1])
            free = free and not utils.file_info(paths[i])
        end
        if free then
            for i, path in ipairs(paths) do
                if not win.move(fresh[i], path) then
                    for k = 1, i - 1 do win.delete(paths[k]) end
                    for k = i, #fresh do win.delete(fresh[k]) end
                    return nil
                end
            end
            return paths
        end
    end
    for _, path in ipairs(fresh) do win.delete(path) end
    return nil
end

function kept.plain_name(name)
    name = name:gsub('[%c\\/:*?"<>|]', '_'):gsub('^%.+', ''):gsub('[%. ]+$', '')
    if #name > 150 then name = name:sub(1, 150):gsub('[\192-\255]?[\128-\191]*$', '') end
    return name ~= '' and name or 'video'
end

function kept.read(path)
    local file = io.open(path, 'rb')
    local data = file and file:read('*a')
    if file then file:close() end
    return data
end

-- Copies data (and that of the .sub) into our folder and notes it in the item. The copy before it goes.
function kept.copy(item, name, data, pair)
    store.folder(FOLDER)
    local ending = name:match('%.%w+$') or ''
    local parts = {{ending, data}}
    if pair then parts[2] = {'.sub', pair} end
    local paths = kept.write_new(kept.folder, kept.plain_name(name:sub(1, #name - #ending)), parts)
    if not paths then return false end
    if kept.has(item) and item.file ~= paths[1]:match('[^/]+$') then kept.delete(item) end
    item.file, item.pair = paths[1]:match('[^/]+$'), pair and paths[2]:match('[^/]+$') or nil
    item.size = #data + (pair and #pair or 0)
    return true
end

-- One that "find subtitles" has saved in this folder.
function kept.remember(video, path)
    local name = path:match('[^/]+$')
    kept.change(video, function(e)
        e.used = os.time()
        for _, item in ipairs(e.files) do if item.file == name then return end end
        e.files[#e.files + 1] = {file = name, lang = name:match('%.(%a%a)%.%w+$')}
    end)
end

return kept
