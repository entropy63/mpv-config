-- Keys, names, passwords and tokens of the subtitle sites, in ~~/saved/sites.dat.
-- Windows protects the file for this user (DPAPI). Nothing here is ever printed.
local mp = require 'mp'
local utils = require 'mp.utils'
local win = require 'win'

local secrets = {}
local folder = mp.command_native({'expand-path', '~~/saved'})
local path = folder .. '/sites.dat'

-- Everything kept, {} when there is no file; nil and 'locked' or 'damaged' when it cannot be read.
local function read()
    local file = io.open(path, 'rb')
    if not file then
        if utils.file_info(path) then return nil, 'locked' end
        return {}
    end
    local data = file:read('*a')
    file:close()
    if not data then return nil, 'locked' end
    local text = win.unprotect(data)
    local all = text and utils.parse_json(text)
    if type(all) ~= 'table' then return nil, 'damaged' end
    return all
end

-- A file that cannot be understood is put aside, never written over.
local function put_aside()
    for number = 1, 99 do
        if win.move(path, ('%s.unreadable-%d'):format(path, number)) then return true end
    end
    return false
end

local function write(all)
    local data = win.protect(utils.format_json(all))
    if not data then return false end
    win.mkdir(folder)
    local fresh = path .. '.' .. (win.random_name() or 'new')
    local file = io.open(fresh, 'wb')
    if not file then return false end
    local written = file:write(data)
    file:close()
    if written and win.move(fresh, path, true) then return true end
    win.delete(fresh)
    return false
end

-- What is kept for one site, a table that may be empty.
function secrets.get(site)
    local one = (read() or {})[site]
    return type(one) == 'table' and one or {}
end

-- values: a table, or nil to forget the site. Returns false when it could not be kept.
function secrets.set(site, values)
    return win.locked('sites', function()
        local all, why = read() -- afresh: another mpv may have written meanwhile
        if why == 'locked' or why == 'damaged' and not put_aside() then return false end
        all = all or {}
        all[site] = values
        return write(all)
    end) or false
end

-- Line ends come along when a name or password is copied. Other blanks may belong to a password.
function secrets.clean_password(text)
    text = tostring(text or ''):gsub('[\r\n]', '')
    return text ~= '' and text or nil
end

function secrets.clean_name(text)
    text = tostring(text or ''):gsub('[\r\n]', ''):match('^%s*(.-)%s*$')
    return text ~= '' and text or nil
end

-- A key goes into a header: spaces around it from copying are dropped, and
-- anything that could start another header is refused.
function secrets.clean_key(text)
    text = tostring(text or ''):match('^%s*(.-)%s*$')
    return text ~= '' and #text <= 4096 and not text:find('[^\33-\126]') and text or nil
end

return secrets
