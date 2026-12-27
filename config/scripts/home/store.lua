--[[ The one place that writes: ~~/saved/ (settings.json, history.json, pictures/).

A file is written beside the old one and then takes its place in one step; the old one stays as <name>.old and counts
when the main one is damaged (that one is put aside as <name>.broken). Several mpv may be running: change() works on
the file as it is now, and only one of them at a time.
Only when there is neither the file nor its .old it counts as empty. One that cannot be opened now is left alone.
A change that cannot be written is kept and tried again after 1, 5 and 30 s and when mpv closes; everything works until
then. Each file on its own: one that fails does not stop the others. ]]

local utils = require "mp.utils"
local store = {}

local root, pid = nil, mp.get_property("pid")
local WAITS = { 1, 5, 30 }
local waiting, readers = {}, {} -- name -> changes not in the file yet; name -> who wants to read it
local failing = {}              -- name -> { tries, timer, stopped, err }
local kept = {}                 -- name -> the data with the changes that are not in the file yet
local told = {}

function store.path(name)
    if not root then root = mp.command_native({ "expand-path", "~~/saved" }):gsub("/", "\\") end
    return name and root .. "\\" .. name or root
end

-- Windows' own calls: replacing a file in one step and waiting for the other mpv cannot be done with Lua alone.
local lib
local function win()
    if not lib then
        local ffi = require "ffi"
        ffi.cdef [[
            int ReplaceFileA(const char *, const char *, const char *, unsigned, void *, void *);
            int MoveFileExA(const char *, const char *, unsigned);
            int CreateDirectoryA(const char *, void *);
            void *CreateMutexA(void *, int, const char *);
            unsigned WaitForSingleObject(void *, unsigned);
            int ReleaseMutex(void *);
            void Sleep(unsigned);
        ]]
        lib = { C = ffi.C, lock = ffi.C.CreateMutexA(nil, 0, "mpv-saved") }
    end
    return lib.C, lib.lock
end

-- Runs fn while no other mpv does; false when the others take too long.
local function alone(fn)
    local C, lock = win()
    if C.WaitForSingleObject(lock, 2000) == 0x102 then return false end
    local ok, a, b = pcall(fn)
    C.ReleaseMutex(lock)
    if not ok then error(a, 0) end
    return true, a, b
end

-- The text; or nil and whether the file is there but cannot be read.
local function slurp(file)
    local f, _, code = io.open(file, "rb")
    if not f then return nil, code ~= 2 end
    local s = f:read("*a")
    f:close()
    return s, s == nil
end
local function parse(raw)
    local ok, data = pcall(utils.parse_json, raw)
    return ok and type(data) == "table" and data or nil
end

local made = {}
function store.folder(name)
    local dir = store.path(name)
    if not made[dir] then
        if name then store.folder() end
        if not utils.file_info(dir) then win().CreateDirectoryA(dir, nil) end
        made[dir] = (utils.file_info(dir) or {}).is_dir or false
        -- What an mpv that was stopped in the middle of writing left behind.
        for _, n in ipairs(made[dir] and utils.readdir(dir, "files") or {}) do
            local i = n:find("%.new") and utils.file_info(dir .. "\\" .. n)
            if i and os.time() - i.mtime > 3600 then os.remove(dir .. "\\" .. n) end
        end
    end
    return dir, made[dir]
end
function store.new(file) return file .. ".new-" .. pid end

-- Puts a finished file in the place of another one, kept as `old` when given. A virus scanner may hold it for a moment.
function store.swap(new, file, old)
    local C = win()
    for i = 1, 6 do
        if C.ReplaceFileA(file, new, old, 0, nil, nil) ~= 0 or C.MoveFileExA(new, file, old and 0 or 1) ~= 0 then return true end
        C.Sleep(i * 10)
    end
    return false
end

-- Whether it is in the file now; if not, why. single: the one before holds what must not stay on the disk.
local function put(name, text, single)
    local file = store.path(name)
    local new = store.new(file)
    local _, fine = store.folder(name:match("^(.*)\\"))
    local f, err = io.open(new, "wb")
    fine = fine and f and f:write(text)
    fine = f and f:close() and fine
    if not fine then
        os.remove(new)
        return false, err or "no room, or no rights"
    end
    if store.swap(new, file, not single and file .. ".old" or nil) then
        if single then os.remove(file .. ".old") end
        return true
    end
    os.remove(new)
    return false, "another program holds it"
end

-- The data; {} when there is no such file; nil when it is there but cannot be opened now.
local function read(name)
    local file = store.path(name)
    local raw, shut = slurp(file)
    if shut then return nil end
    if raw then
        local data = parse(raw)
        if data then return data end
    elseif not utils.file_info(file .. ".old") then
        return {}
    end

    local fine, found = alone(function()
        raw, shut = slurp(file)
        if shut then return nil end
        local data = raw and parse(raw)
        if data then return data end -- another mpv was faster
        local old, old_shut = slurp(file .. ".old")
        if old_shut then return nil end
        data = old and parse(old)
        local how = name .. " was not there"
        if raw then
            local aside, n = file .. ".broken", 1
            while utils.file_info(aside) do n = n + 1; aside = file .. ".broken-" .. n end
            -- Still in its place it would take the place of the good one.
            if not os.rename(file, aside) then return nil end
            how = name .. " is damaged and now " .. aside:match("[^\\]+$")
        end
        mp.msg.warn(how .. "; " .. (data and "the one before it counts" or "starting empty"))
        -- When this fails, the .old one is read again the next time.
        if data then put(name, old) end
        return data or {}
    end)
    return fine and found or nil
end
function store.read(name)
    if kept[name] then return kept[name] end
    return read(name)
end

local function changed(name, data)
    local single = false
    for _, fn in ipairs(waiting[name]) do
        local new, secret = fn(data)
        data, single = new or data, single or secret
    end
    return data, single
end

-- One attempt. Returns whether nothing waits for this file any more; if so what was written, if not why.
local function make(name)
    local written
    if waiting[name] then
        local fine, done, err = alone(function()
            local data = read(name)
            if not data then return false, "it cannot be opened" end
            local single
            data, single = changed(name, data)
            local done, err = put(name, (utils.format_json(data)), single)
            kept[name] = not done and data or nil
            written = data
            return done, err
        end)
        if not (fine and done) then return false, err or "another mpv holds it" end
        waiting[name] = nil
    end
    if readers[name] then
        local data = store.read(name)
        if not data then return false, "it cannot be opened" end
        local fn = readers[name]
        readers[name] = nil
        fn(data)
    end
    return true, written
end

local function attempt(name)
    local done, err = make(name)
    if done then failing[name] = nil; return true, err end
    local f = failing[name] or { tries = 0 }
    failing[name] = f
    f.tries = f.tries + 1
    if WAITS[f.tries] then
        f.timer = mp.add_timeout(WAITS[f.tries], function() attempt(name) end)
    elseif not f.stopped then
        f.stopped = true
        mp.msg.error(name .. " cannot be saved in " .. store.path() .. ": " .. tostring(err))
        if store.failed then store.failed() end
    end
    return false
end
mp.register_event("shutdown", function()
    readers = {}
    for name in pairs(failing) do make(name) end
end)

-- fn(data) changes the data as it is in the file now; it returns it, and true when the one before must not stay as .old.
-- While the file cannot be written fn is called once more later. Returns the data (nil: it cannot be read now) and
-- false when nobody tries to save it any more.
function store.change(name, fn)
    waiting[name] = waiting[name] or {}
    table.insert(waiting[name], fn)
    if not failing[name] then
        local done, data = attempt(name)
        if done then return data, true end
    elseif kept[name] then
        kept[name] = fn(kept[name]) or kept[name]
    end
    return kept[name], not failing[name].stopped
end

-- fn(data) as soon as a file that is shut now can be read.
function store.when_open(name, fn)
    readers[name] = fn
    if not failing[name] then attempt(name) end
end

-- True once for each place that asks, when nobody tries to save something any more.
function store.complain(where)
    if told[where] then return false end
    for _, f in pairs(failing) do if f.stopped then told[where] = true; return true end end
    return false
end

return store
