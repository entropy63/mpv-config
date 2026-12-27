-- Windows' tar.exe skips files in a zip whose names have letters outside its own
-- code page, Arabic for one. Such names are replaced by plain ones of the same
-- length before unpacking, so nothing else in the zip has to move.
local function number(data, at, bytes)
    local value = 0
    for i = bytes - 1, 0, -1 do value = value * 256 + (data:byte(at + i) or 0) end
    return value
end

-- Returns the data and {plain name = real name}; the data as it came when there is nothing to do.
return function(data)
    local names, edits = {}, {}
    local tail, ending = data:sub(-65557), nil
    for at in tail:gmatch('()PK\5\6') do ending = at end
    if not ending then return data, names end
    ending = #data - #tail + ending
    local at = number(data, ending + 16, 4) + 1
    for i = 1, math.min(number(data, ending + 10, 2), 5000) do
        if data:sub(at, at + 3) ~= 'PK\1\2' then return data, {} end
        local length = number(data, at + 28, 2)
        local real = data:sub(at + 46, at + 45 + length)
        if real:find('[\128-\255]') then
            local last = real:match('/$') or real:match('%.%w+$') or ''
            local stem = tostring(i)
            if #stem + #last <= length then
                local plain = stem .. ('_'):rep(length - #stem - #last) .. last
                local place = number(data, at + 42, 4) + 1
                if data:sub(place, place + 3) ~= 'PK\3\4' or number(data, place + 26, 2) ~= length then return data, {} end
                edits[#edits + 1] = {at = place + 30, text = plain}
                edits[#edits + 1] = {at = at + 46, text = plain}
                names[plain] = real
            end
        end
        at = at + 46 + length + number(data, at + 30, 2) + number(data, at + 32, 2)
    end
    if #edits == 0 then return data, names end
    table.sort(edits, function(a, b) return a.at < b.at end)
    local parts, from = {}, 1
    for _, edit in ipairs(edits) do
        if edit.at < from then return data, {} end -- two entries in one place: leave a trick zip to tar
        parts[#parts + 1] = data:sub(from, edit.at - 1)
        parts[#parts + 1] = edit.text
        from = edit.at + #edit.text
    end
    parts[#parts + 1] = data:sub(from)
    return table.concat(parts), names
end
