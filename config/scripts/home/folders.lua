-- The chosen folders as a list of paths: only names, nothing is looked up on the disk.
local folders = { MOST = 12 }

-- One form for a path, for comparing: any letter case, with or without a slash at its end.
function folders.key(path) return (path:gsub("/", "\\"):gsub("(.)\\+$", "%1"):lower()) end

-- Its own last name; "D:" for a whole drive.
function folders.name(path) return path:match("([^\\/]+)[\\/]*$") or path end

function folders.at(list, path)
    local key = folders.key(path)
    for i, f in ipairs(list) do if folders.key(f) == key then return i end end
end

-- What a settings file says. A version before this one knows only `folder`: what it wrote there comes first.
function folders.read(data)
    local out = {}
    local function add(v, at)
        if type(v) == "string" and v ~= "" and #out < folders.MOST and not folders.at(out, v) then table.insert(out, at or #out + 1, v) end
    end
    for _, v in ipairs(type(data.folders) == "table" and data.folders or {}) do add(v) end
    local one = data.folder
    if type(one) == "string" and one ~= "" then
        local at = folders.at(out, one)
        if at then table.insert(out, 1, table.remove(out, at)) else
            if #out == folders.MOST then table.remove(out, 1) end
            add(one, 1)
        end
    end
    return out
end

-- The chosen folder that a path lies in, the longest when several hold it; nil: in none.
function folders.top(list, path)
    local best
    path = folders.key(path) .. "\\"
    for _, f in ipairs(list) do
        local key = folders.key(f) .. "\\"
        if path:sub(1, #key) == key and (not best or #key > #folders.key(best) + 1) then best = f end
    end
    return best
end

return folders
