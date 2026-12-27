-- The few Windows calls that Lua and mpv do not offer.
-- Secrets come through here and not through mpv's subprocess stdin, because
-- mpv writes the whole command, stdin_data included, to its log at debug level.
local ok, ffi = pcall(require, 'ffi')
if not ok or ffi.os ~= 'Windows' then return false end

ffi.cdef [[
typedef struct { uint32_t size; uint8_t* data; } subs_blob;
typedef struct { uint32_t size; void* descriptor; int inherit; } subs_security;
int CryptProtectData(subs_blob*, const wchar_t*, subs_blob*, void*, void*, uint32_t, subs_blob*);
int CryptUnprotectData(subs_blob*, wchar_t**, subs_blob*, void*, void*, uint32_t, subs_blob*);
void* LocalFree(void*);
uint8_t SystemFunction036(void*, uint32_t);
int ConvertStringSecurityDescriptorToSecurityDescriptorA(const char*, uint32_t, void**, uint32_t*);
void* CreateNamedPipeA(const char*, uint32_t, uint32_t, uint32_t, uint32_t, uint32_t, uint32_t, subs_security*);
int ConnectNamedPipe(void*, void*);
int WriteFile(void*, const char*, uint32_t, uint32_t*, void*);
int CloseHandle(void*);
uint32_t GetLastError(void);
int MultiByteToWideChar(uint32_t, uint32_t, const char*, int, wchar_t*, int);
int WideCharToMultiByte(uint32_t, uint32_t, const wchar_t*, int, char*, int, const char*, int*);
int CreateDirectoryW(const wchar_t*, void*);
int RemoveDirectoryW(const wchar_t*);
int DeleteFileW(const wchar_t*);
int MoveFileExW(const wchar_t*, const wchar_t*, uint32_t);
uint32_t GetFileAttributesW(const wchar_t*);
void* CreateMutexA(void*, int, const char*);
uint32_t WaitForSingleObject(void*, uint32_t);
int ReleaseMutex(void*);
int BCryptHash(void*, void*, uint32_t, const char*, uint32_t, uint8_t*, uint32_t);
]]
local C, crypt, advapi = ffi.C, ffi.load('crypt32'), ffi.load('advapi32')
local UTF8 = 65001
local win = {}

local function wide(text, codepage, strict)
    local n = C.MultiByteToWideChar(codepage or UTF8, strict and 8 or 0, text, #text, nil, 0)
    if n == 0 and #text > 0 then return nil end
    local out = ffi.new('wchar_t[?]', n + 1)
    C.MultiByteToWideChar(codepage or UTF8, 0, text, #text, out, n)
    return out, n
end

local function narrow(chars, n)
    local size = C.WideCharToMultiByte(UTF8, 0, chars, n, nil, 0, nil, nil)
    local out = ffi.new('char[?]', size + 1)
    C.WideCharToMultiByte(UTF8, 0, chars, n, out, size, nil, nil)
    return ffi.string(out, size)
end

function win.is_utf8(text)
    return text == '' or wide(text, UTF8, true) ~= nil
end

function win.to_utf8(text, codepage)
    if text == '' then return text end
    local chars, n = wide(text, codepage)
    return chars and narrow(chars, n)
end

function win.utf16_to_utf8(text, big_endian)
    if big_endian then text = text:gsub('(.)(.)', '%2%1') end
    local n = math.floor(#text / 2)
    if n == 0 then return '' end
    local chars = ffi.new('wchar_t[?]', n + 1)
    ffi.copy(chars, text, n * 2)
    return narrow(chars, n)
end

local function crypto(call, text)
    local data = ffi.new('uint8_t[?]', #text + 1)
    ffi.copy(data, text, #text)
    local input = ffi.new('subs_blob', #text, data)
    local out = ffi.new('subs_blob')
    if call(input, nil, nil, nil, nil, 1, out) == 0 then return nil end
    local result = ffi.string(out.data, out.size)
    ffi.fill(out.data, out.size)
    C.LocalFree(out.data)
    return result
end

-- Only the same Windows user can undo this.
function win.protect(text) return crypto(crypt.CryptProtectData, text) end
function win.unprotect(data) return crypto(crypt.CryptUnprotectData, data) end

local function hex(bytes, count)
    return (ffi.string(bytes, count):gsub('.', function(c) return ('%02x'):format(c:byte()) end))
end

-- SHA-256 as 64 letters.
function win.sha256(text)
    local out = ffi.new('uint8_t[32]')
    if ffi.load('bcrypt').BCryptHash(ffi.cast('void*', 0x41), nil, 0, text, #text, out, 32) ~= 0 then return nil end
    return hex(out, 32)
end

-- Runs fn while no other mpv of this user is inside the same lock; nil when it stays taken for 2 s.
function win.locked(name, fn)
    local mutex = C.CreateMutexA(nil, 0, 'Local\\mpv-subtitles-' .. name)
    if mutex == nil then return nil end
    local state = C.WaitForSingleObject(mutex, 2000)
    local ok, result
    if state == 0 or state == 0x80 then -- free, or left behind by an mpv that died
        ok, result = pcall(fn)
        C.ReleaseMutex(mutex)
    end
    C.CloseHandle(mutex)
    if ok then return result end
end

function win.random_name()
    local bytes = ffi.new('uint8_t[16]')
    if advapi.SystemFunction036(bytes, 16) == 0 then return nil end
    return hex(bytes, 16)
end

local function path_call(call, path, extra)
    local name = wide((path:gsub('/', '\\')))
    if not name then return false end
    if extra ~= nil then return call(name, extra) ~= 0 end
    return call(name) ~= 0
end

function win.mkdir(path) return path_call(function(p) return C.CreateDirectoryW(p, nil) end, path) end
function win.rmdir(path) return path_call(C.RemoveDirectoryW, path) end
function win.delete(path) return path_call(C.DeleteFileW, path) end

-- A link or junction: what is in it lies somewhere else.
function win.is_link(path)
    return path_call(function(p)
        local bits = C.GetFileAttributesW(p)
        return bits ~= 0xffffffff and math.floor(bits / 0x400) % 2 or 0
    end, path)
end

-- Without `replace` it fails when `to` exists, so nothing is ever overwritten.
function win.move(from, to, replace)
    local target = wide((to:gsub('/', '\\')))
    if not target then return false end
    return path_call(function(p) return C.MoveFileExW(p, target, replace and 1 or 0) end, from)
end

local LISTENING, CONNECTED, INVALID = 536, 535, ffi.cast('void*', -1)

-- A pipe that one reader, of this Windows user only, can read once.
-- Returns its name and an object with try() (true once handed over, nil when
-- it failed, false while nobody reads yet) and close().
function win.pipe(data)
    local random = win.random_name()
    if not random then return nil end
    local security = ffi.new('subs_security')
    local descriptor = ffi.new('void*[1]')
    if advapi.ConvertStringSecurityDescriptorToSecurityDescriptorA('D:P(A;;GA;;;OW)', 1, descriptor, nil) == 0 then
        return nil
    end
    security.size, security.descriptor = ffi.sizeof(security), descriptor[0]
    local name = '\\\\.\\pipe\\mpv-' .. random
    -- write only, first instance only; no waiting, no other computers; one instance
    local handle = C.CreateNamedPipeA(name, 0x80002, 0x9, 1, #data + 1024, 0, 0, security)
    C.LocalFree(descriptor[0])
    if handle == INVALID then return nil end
    local pipe = {}
    function pipe.close()
        if handle then C.CloseHandle(handle) end
        handle = nil
    end
    function pipe.try()
        if not handle then return nil end
        C.ConnectNamedPipe(handle, nil)
        local state = C.GetLastError()
        if state == LISTENING then return false end
        local sent, written = false, ffi.new('uint32_t[1]')
        if state == CONNECTED then
            sent = C.WriteFile(handle, data, #data, written, nil) ~= 0 and written[0] == #data
        end
        pipe.close()
        return sent or nil
    end
    return name, pipe
end

return win
