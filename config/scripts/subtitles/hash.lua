-- OpenSubtitles' file hash: size + all 64-bit numbers of the first and last 64 KiB.
local ffi = require 'ffi'
local PART = 65536

return function(path)
    local file = io.open(path, 'rb')
    if not file then return nil end
    local size = file:seek('end')
    if not size or size < PART * 2 then
        file:close()
        return nil
    end
    file:seek('set', 0)
    local first = file:read(PART)
    file:seek('set', size - PART)
    local last = file:read(PART)
    file:close()
    if not first or not last or #first ~= PART or #last ~= PART then return nil end
    local sum = ffi.cast('uint64_t', size)
    local numbers = ffi.new('uint64_t[?]', PART / 8)
    for _, part in ipairs({first, last}) do
        ffi.copy(numbers, part, PART)
        for i = 0, PART / 8 - 1 do sum = sum + numbers[i] end
    end
    local high = tonumber(sum / 0x100000000ULL)
    local low = tonumber(sum % 0x100000000ULL)
    return ('%08x%08x'):format(high, low), size
end
