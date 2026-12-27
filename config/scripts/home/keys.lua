--[[ Every key in plain words, and changing them. Everything that a key does has a line: what a person uses in the groups, the
rest under "Advanced". Two keys for the same thing are one line: the first can be changed, the others stand beside it.
Only changes are saved: settings.json, "keys": { action = "new key" } ("" = no key). They are put over
input.conf with mpv's `keybind`; taking one back puts input.conf's own command on the key again. ]]

local settings = require "settings"
local keys = {}

keys.GROUPS = { { "Play", "Speed", "Sound" }, { "Subtitles", "Window", "With the mouse" } }

-- id, group, words (nil: from the command that input.conf gives this key), key, command
local ACTIONS = {
    { "play", "Play", nil, "SPACE", "cycle pause" }, { "back", "Play", nil, "LEFT", "seek -5" },
    { "forward", "Play", nil, "RIGHT", "seek 5" }, { "opening", "Play", nil, "UP", "script-binding home/skip-opening" },
    { "minute", "Play", nil, "DOWN", "seek -60" }, { "next", "Play", nil, "ENTER", "playlist-next" },
    { "slower", "Speed", "Slower", "[", "add speed -0.25" }, { "faster", "Speed", "Faster", "]", "add speed 0.25" },
    { "normal", "Speed", nil, "BS", "set speed 1" },
    { "find", "Subtitles", "Find subtitles online", "Ctrl+d", "script-binding home/find-subtitles" },
    { "sub", "Subtitles", nil, "j", "cycle sub" }, { "hide", "Subtitles", nil, "v", "cycle sub-visibility" },
    { "earlier", "Subtitles", nil, "z", "add sub-delay -0.1" }, { "later", "Subtitles", nil, "x", "add sub-delay 0.1" },
    { "bigger", "Subtitles", nil, "G", "add sub-scale 0.1" }, { "smaller", "Subtitles", nil, "F", "add sub-scale -0.1" },
    { "full", "Window", nil, "f", "cycle fullscreen" }, { "ontop", "Window", nil, "T", "cycle ontop" },
    { "picture", "Window", nil, "s", "screenshot" }, { "info", "Window", "Playback info", "i", "script-binding stats/display-stats" },
    { "home", "Window", "Home", "h", "script-binding home/home" }, { "menu", "Window", "Menu", "MENU", "script-binding home/open-menu" },
    { "keys", "Window", "All keys", "F1", "script-binding home/keys" }, { "settings", "Window", "Settings", "F2", "script-binding home/settings" },
    { "mute", "Sound", nil, "m", "cycle mute" },
}

-- Key names as mpv writes them, so that "ctrl+D" and "Ctrl+D" are one key. "g-p" is G, then P.
local function plain(key)
    local before, after = key:match("^(.-[^+])%-(.+)$")
    if before then return plain(before) .. "-" .. plain(after) end
    local mods, last = key:match("^(.*%+)(.+)$")
    if not mods then mods, last = "", key end
    if #last > 1 and last:byte() < 128 then last = last:upper() end
    local out = ""
    for _, m in ipairs { "Shift", "Ctrl", "Alt", "Meta" } do
        if (mods:lower()):find(m:lower(), 1, true) then out = out .. m .. "+" end
    end
    return out .. last
end

local NAMES = { SPACE = "Space", ENTER = "Enter", BS = "Backspace", DEL = "Delete", INS = "Insert", ESC = "Esc", TAB = "Tab", PGUP = "Page up",
    PGDWN = "Page down", HOME = "Home", END = "End", LEFT = "Left", RIGHT = "Right", UP = "Up", DOWN = "Down", SHARP = "#",
    WHEEL_UP = "Wheel up", WHEEL_DOWN = "Wheel down", WHEEL_LEFT = "Wheel left", WHEEL_RIGHT = "Wheel right", MBTN_LEFT = "Left click",
    MBTN_RIGHT = "Right click", MBTN_MID = "Middle click", MBTN_BACK = "Back button", MBTN_FORWARD = "Forward button",
    MBTN_LEFT_DBL = "Double click", MENU = "Menu key", PRINT = "Print", VOLUME_UP = "Louder key", VOLUME_DOWN = "Quieter key",
    PLAY = "Play key", PAUSE = "Pause key", PLAYPAUSE = "Play/pause key", PLAYONLY = "Play-only key", PAUSEONLY = "Pause-only key", STOP = "Stop key",
    FORWARD = "Forward key", REWIND = "Rewind key", NEXT = "Next key", PREV = "Previous key", MUTE = "Mute key", POWER = "Power key",
    CLOSE_WIN = "Closing the window", ZOOMIN = "Zoom in key", ZOOMOUT = "Zoom out key",
    KP_ADD = "Number pad +", KP_SUBTRACT = "Number pad -", KP_MULTIPLY = "Number pad *", KP_DIVIDE = "Number pad /", KP_BEGIN = "Number pad middle" }

function keys.show(key)
    if not key or key == "" then return "none" end
    local before, after = key:match("^(.-[^+])%-(.+)$")
    if before then return keys.show(before) .. ", then " .. keys.show(after) end
    local mods, last = key:match("^(.*%+)(.+)$")
    if not mods then mods, last = "", key end
    if last:match("^%u$") and not mods:find("Shift") then mods = mods .. "Shift+" end
    last = NAMES[last] or last:match("^%l$") and last:upper() or last:gsub("^KP_?(.+)$", function(k) return "Number pad " .. (NAMES[k] or k):lower() end)
    return mods .. last
end

local function amount(n) return ("%g"):format(math.abs(n)) end
local function span(n)
    n = math.abs(n)
    if n % 60 == 0 then return n == 60 and "1 minute" or amount(n / 60) .. " minutes" end
    return n == 1 and "1 second" or amount(n) .. " seconds"
end
-- Not part of what a command does.
local PREFIX = {}
for _, p in ipairs { "no-osd", "osd-auto", "osd-bar", "osd-msg", "osd-msg-bar", "raw", "expand-properties", "repeatable", "nonrepeatable", "nonscalable", "async", "sync" } do PREFIX[p] = true end
-- Two commands that are one thing to a person.
local SAME = { ["script-binding stats/display-stats-toggle"] = "script-binding stats/display-stats", ["quit 4"] = "quit",
    ["script-binding home/list-Ctrl+p"] = "script-binding home/open-menu", ["script-binding home/list-g-m"] = "script-binding home/open-menu",
    ["script-binding home/open-menu-2"] = "script-binding home/open-menu", ["script-binding home/list-keys"] = "script-binding home/keys" }

-- One command written in one way: "no-osd add  sub-delay +0.1" is "add sub-delay 0.1".
local function norm(cmd)
    local out, start = {}, true
    for word in cmd:gmatch("%S+") do
        if not (start and PREFIX[word]) then
            start = word:sub(-1) == ";"
            local n, stop = word:match("^([+-]?[%d.]+)(;?)$")
            n = tonumber(n)
            out[#out + 1] = n and ("%g"):format(n) .. stop or word
        end
    end
    local c = table.concat(out, " ")
    return SAME[c] or c
end

local WORDS = {
    ["script-binding playlistmanager/showplaylist"] = "Show the list of videos", ["script-binding skip_intro/skip-key"] = "Skip to the next silence",
    ["script-binding stats/display-stats"] = "Playback info", ["script-binding select/menu"] = "mpv's own menu", ["script-binding select/context-menu"] = "Menu",
    ["script-binding osc/visibility"] = "Show or hide the bar", ["script-binding home/menu"] = "Menu", ["script-binding home/open-menu"] = "Menu",
    ["script-binding home/list-g-a"] = "Choose the sound", ["script-binding home/list-g-c"] = "Choose a chapter", ["script-binding home/list-g-d"] = "Choose the loudspeakers",
    ["script-binding home/list-g-p"] = "Choose a video of the list", ["script-binding home/list-g-s"] = "Choose the subtitle", ["script-binding home/list-history"] = "History",
    ["script-binding select/select-secondary-sid"] = "Choose the second subtitle", ["script-binding select/select-vid"] = "Choose the picture track",
    ["script-binding select/select-track"] = "Choose any track", ["script-binding select/select-edition"] = "Choose the edition",
    ["script-binding select/select-subtitle-line"] = "Go to a line of the subtitle", ["script-binding select/select-secondary-subtitle-line"] = "Go to a line of the second subtitle",
    ["script-binding select/select-watch-later"] = "Choose a video that you left halfway", ["script-binding select/show-properties"] = "Show everything mpv knows",
    ["script-binding select/select-playlist"] = "mpv's list of videos", ["script-binding select/select-sid"] = "mpv's list of subtitles", ["script-binding select/select-aid"] = "mpv's list of sound tracks",
    ["script-binding select/select-chapter"] = "mpv's list of chapters", ["script-binding select/select-audio-device"] = "mpv's list of loudspeakers",
    ["script-binding select/select-watch-history"] = "mpv's list of watched videos", ["script-binding select/select-binding"] = "mpv's list of keys to choose from",
    ["script-binding stats/display-page-4-toggle"] = "mpv's list of keys", ["script-binding commands/open"] = "Show the console", ["script-binding console/enable"] = "Show the console",
    ["script-binding positioning/drag-to-pan"] = "Move the picture", ["script-binding positioning/cursor-centric-zoom 0.1"] = "Zoom in where the pointer is",
    ["script-binding positioning/cursor-centric-zoom -0.1"] = "Zoom out where the pointer is",
    ["playlist-next"] = "Next video", ["playlist-prev"] = "Last video", ["set playlist-pos 0"] = "First video of the list", ["set playlist-pos-1 ${playlist-count}"] = "Final video of the list",
    ["seek 0 absolute"] = "To the start", ["revert-seek"] = "Undo the last jump", ["revert-seek mark"] = "Mark this place to come back to",
    ["frame-step"] = "Next frame", ["frame-back-step"] = "One frame back", ["set pause no"] = "Play", ["set pause yes"] = "Pause",
    ["sub-seek 1"] = "To the next line of the subtitle", ["sub-seek -1"] = "To the line of the subtitle before", ["sub-step 1"] = "Show the next line now", ["sub-step -1"] = "Show the line before now",
    ["cycle sub down"] = "Last subtitle", ["cycle secondary-sub-visibility"] = "Hide or show the second subtitle",
    ["cycle sub-ass-use-video-data"] = "Repair subtitles that look stretched", ["cycle sub-ass-vsfilter-aspect-compat"] = "Repair subtitles that look stretched",
    ['cycle-values sub-ass-override "force" "scale"'] = "Subtitles in your look or in their own", ['cycle-values sub-ass-override "force" "no"'] = "Subtitles in your look or in their own",
    ["set fullscreen no"] = "Leave full screen", ["cycle-values osd-level 3 1"] = "Time always on the picture", ["show-progress"] = "Show how far the video is",
    ["set window-scale 0.5"] = "Window half as large as the video", ["set window-scale 1"] = "Window as large as the video", ["set window-scale 2"] = "Window twice as large as the video",
    ["screenshot"] = "Take a picture", ["screenshot video"] = "Take a picture without subtitles", ["screenshot window"] = "Take a picture of the window", ["screenshot each-frame"] = "Take a picture of every frame",
    ["cycle edition"] = "Next edition", ["ab-loop"] = "Repeat a part: start, end, off", ["cycle-values loop-file inf no"] = "Repeat this video", ['cycle-values loop-file "inf" "no"'] = "Repeat this video",
    ["cycle-values hwdec no auto"] = "Graphics card decodes, on or off", ["show-text ${playlist}"] = "Names of all videos of the list", ["show-text ${track-list}"] = "Names of all tracks",
    ["quit"] = "Close mpv", ["quit-watch-later"] = "Close and remember the place", ["discnav menu"] = "Menu of the disc", ["discnav popup"] = "Small menu of the disc",
    ["set video-rotate 0"] = "Picture upright again", ["add video-rotate 1"] = "Turn the picture right", ["add video-rotate -1"] = "Turn the picture left",
    ["set video-pan-x 0; set video-pan-y 0"] = "Picture back to its place", ["set video-align-x 0; set video-align-y 0"] = "Picture back to the middle of the window",
    ["set video-scale-x 1; set video-scale-y 1; set video-zoom 0"] = "Picture back to its size",
}
local BEGINS = { -- longer ones
    { 'cycle-values video-aspect-override', "Next shape of the picture" }, { "update-clipboard text; loadfile", "Add the copied file or address to the list" },
    { "set file-local-options/start", "Load the video again" }, { "set video-zoom 0; ", "Picture back to its size and place" } }
local ADDS = { volume = { "Louder", "Quieter" }, speed = { "Faster", "Slower" }, ["sub-scale"] = { "Bigger", "Smaller" },
    ["sub-delay"] = { "Show later", "Show earlier" }, ["sub-pos"] = { "Subtitles lower", "Subtitles higher" }, chapter = { "Next chapter", "Last chapter" },
    brightness = { "Brighter", "Darker" }, contrast = { "More contrast", "Less contrast" }, saturation = { "More colour", "Less colour" },
    gamma = { "Lighter shadows", "Darker shadows" }, panscan = { "Fill the window more", "Fill the window less" },
    ["video-zoom"] = { "Larger picture", "Smaller picture" }, ["audio-delay"] = { "Sound later", "Sound earlier" },
    ["video-scale-x"] = { "Wider picture", "Narrower picture" }, ["video-scale-y"] = { "Taller picture", "Flatter picture" } }
local CYCLES = { pause = "Play or pause", fullscreen = "Full screen", ontop = "Always on top", mute = "Sound on or off", sub = "Next subtitle",
    audio = "Next sound track", ["sub-visibility"] = "Hide or show", video = "Next picture track", deinterlace = "Smooth old TV pictures", deband = "Smooth colour steps" }

-- "add video-pan-x -0.01; add video-pan-y 0.01": the picture moves in one or two directions.
local function moving(c)
    local kind, size, x, y
    for part in c:gmatch("[^;]+") do
        local what, axis, n = part:match("^%s*add video%-(%a+)%-([xy]) (%S+)$")
        n = tonumber(n)
        if not n or what ~= "pan" and what ~= "align" or kind and kind ~= what then return nil end
        kind, size = what, math.abs(n)
        if axis == "x" then x = n < 0 and "left" or "right" else y = n < 0 and "up" or "down" end
    end
    if not kind then return nil end
    local way = (x or "") .. (x and y and " and " or "") .. (y or "")
    return kind == "pan" and "Move the picture " .. way .. (size < 0.05 and ", a little" or "") or "Picture nearer to the edge: " .. way
end

-- A command in plain words; nil when there are none.
local told = {}
local function in_words(cmd, comment)
    local c = norm(cmd)
    if WORDS[c] then return WORDS[c] end
    for _, b in ipairs(BEGINS) do if c:sub(1, #b[1]) == b[1] then return b[2] end end
    local way = moving(c)
    if way then return way end
    if c:find(";") then c = "" end
    local a, b, n, more = c:match("^(%S+)%s*(%S*)%s*(%S*)(.*)")
    a, b, n = a or "", b or "", tonumber(n)
    if a == "seek" and tonumber(b) and not c:find("absolute") then
        local s = tonumber(b)
        return (s < 0 and "Back " or "Forward ") .. span(s) .. (c:find("exact") and ", exactly" or "")
    end
    if a == "add" and ADDS[b] and n then
        local word = ADDS[b][n < 0 and 2 or 1]
        if b == "video-zoom" and math.abs(n) < 0.05 then return word .. ", a little" end
        return b == "speed" and math.abs(n) >= 1 and "Much " .. word:lower() or word
    end
    if a == "multiply" and b == "speed" and c:match("%S+$") then
        local x, y = c:match("([%d.]+)/?([%d.]*)$")
        x = (tonumber(x) or 1) / (tonumber(y) or 1)
        return (x >= 2 or x <= 0.5) and (x > 1 and "Much faster" or "Much slower") or x > 1 and "Faster" or "Slower"
    end
    if a == "cycle" and CYCLES[b] and not n and more == "" then return CYCLES[b] end
    if a == "set" and b == "speed" and n then return n == 1 and "Normal speed" or "Speed " .. amount(n) .. "x" end
    if comment and comment ~= "" and not comment:match("^event:") then return comment:sub(1, 1):upper() .. comment:sub(2) end
    return nil
end
function keys.words(cmd, comment)
    if cmd:find("home/skip-opening", 1, true) then return "Skip the opening (" .. amount(settings.get("opening")) .. " seconds)" end
    local id = cmd .. "\n" .. (comment or "")
    if told[id] == nil then told[id] = in_words(cmd, comment) or false end
    return told[id] or nil
end

-- What a person uses, besides ACTIONS and the lines of input.conf. The rest is "Advanced".
local USED = { ["playlist-prev"] = "Play", ["script-binding playlistmanager/showplaylist"] = "Play", ["add chapter 1"] = "Play", ["add chapter -1"] = "Play",
    ["script-binding skip_intro/skip-key"] = "Play", ["seek 0 absolute"] = "Play", ["cycle audio"] = "Sound", ["add audio-delay 0.1"] = "Sound", ["add audio-delay -0.1"] = "Sound",
    ["add volume 2"] = "Sound", ["add volume -2"] = "Sound",
    ["cycle sub down"] = "Subtitles", ["add sub-pos -1"] = "Subtitles", ["add sub-pos 1"] = "Subtitles", 
    ["set fullscreen no"] = "Window", ["quit"] = "Window", ["script-binding home/list-history"] = "Window" }

-- The parts of "Advanced".
keys.PARTS = { "Moving in the video", "Lists", "Picture", "Subtitles and sound", "mpv itself", "Size of the picture", "Place of the picture" }
local function part_of(cmd)
    if cmd:find("home/list") or cmd:find("select/") or cmd:find("show%-text") then return "Lists" end
    if cmd:find("sub") or cmd:find("audio") or cmd:find("volume") then return "Subtitles and sound" end
    if cmd:find("video%-align") or cmd:find("video%-pan") and not cmd:find("zoom") or cmd:find("drag") then return "Place of the picture" end
    if cmd:find("video%-zoom") or cmd:find("video%-scale") or cmd:find("video%-rotate") or cmd:find("centric") or cmd:find("panscan") or cmd:find("window%-scale") then return "Size of the picture" end
    if cmd:find("video%-") or cmd:find("screenshot") or cmd:find("deband") or cmd:find("deinterlace") or cmd:find("cycle video")
        or cmd:find("contrast") or cmd:find("brightness") or cmd:find("gamma") or cmd:find("saturation") then return "Picture" end
    if cmd:find("seek") or cmd:find("frame") or cmd:find("playlist") or cmd:find("pause") or cmd:find("chapter") or cmd:find("loop") or cmd:find("edition") or cmd:find("discnav") or cmd:find("speed") then
        return "Moving in the video" end
    return "mpv itself"
end

local function group_of(cmd)
    if cmd:find("speed") then return "Speed" end
    if cmd:find("volume") or cmd:find("mute") or cmd:find("audio") then return "Sound" end
    if cmd:find("sub") then return "Subtitles" end
    if cmd:find("seek") or cmd:find("playlist") or cmd:find("pause") or cmd:find("chapter") then return "Play" end
    return "Window"
end

-- As input.conf, mpv and the other scripts have it, before any change made here. Read when first needed and
-- again when the Keys page opens: a script may have been loaded since.
local base, actions, by_id
local conf, given = {}, {} -- input.conf's own word on each key; the same for the keys that were changed here (false: none)
local function read()
    if base then return end
    mp.flush_keybindings()
    base, actions, by_id, conf = {}, {}, {}, {}
    local own, all, order = {}, {}, {}
    for _, b in ipairs(mp.get_property_native("input-bindings") or {}) do
        local k = b.section == "default" and not b.is_weak and plain(b.key)
        if k and given[k] == nil then conf[k] = b end
        if not k or given[k] == nil then all[#all + 1] = b end
    end
    for k, b in pairs(given) do if b then conf[k] = b; all[#all + 1] = b end end
    for _, b in ipairs(all) do
        local mine = b.owner == mp.get_script_name() and b.section:find("forced")
        if b.priority >= 0 and not mine and b.section ~= "discnav" and not b.section:find("^home%-") then
            local k = plain(b.key)
            local at = base[k]
            if not at or b.priority >= at.priority then
                if not at then order[#order + 1] = k end
                base[k] = { cmd = (b.cmd:gsub("nonscalable ", "")), priority = b.priority, comment = b.comment, key = b.key, own = b.section == "default" and not b.is_weak }
            end
            if b.section == "default" and not b.is_weak then own[#own + 1] = { key = k, cmd = b.cmd, comment = b.comment } end
        end
    end
    local function add(a) actions[#actions + 1] = a; by_id[a.id] = a end
    -- What nobody wants to read: keys that do nothing, and those of an open page, menu or card and of the bar.
    local function idle(cmd) return cmd == "ignore" or cmd:find("^script%-binding %S-/__keybinding") or cmd:find("^script%-binding home/%a+%-key%d*$")
        or cmd:find("^script%-message test%-mark") end
    local listed, by_cmd, saved = {}, {}, settings.get("keys")
    for _, a in ipairs(ACTIONS) do
        local at = base[a[4]]
        -- input.conf may give this key another amount ("seek 10"): then that is what the row says and does.
        local first, second = a[5]:match("^(%S+) ?(%S*)")
        local kept = at and at.cmd:find((first == "add" or first == "cycle" or first == "set" or first == "script-binding") and second or first, 1, true)
        local cmd = kept and at.cmd or a[5]
        add { id = a[1], group = a[2], words = a[3] or keys.words(cmd, "") or a[1], first = kept and a[4] or "", cmd = cmd, more = {} }
        if kept then listed[a[4]] = true end
        by_cmd[norm(cmd)] = by_id[a[1]]
    end
    -- A further key for the same thing goes into its line, unless a version before this one has saved a change of it.
    local function put(k, at, group)
        listed[k] = true
        local c, id = norm(at.cmd), "key:" .. k
        if by_cmd[c] and not saved[id] then table.insert(by_cmd[c].more, k) return end
        local words = keys.words(at.cmd, at.comment)
        local a = { id = id, group = group, words = words or at.cmd, raw = not words, first = k, cmd = at.cmd, more = {} }
        if group == "Advanced" then a.part = part_of(c) end
        add(a)
        by_cmd[c] = by_cmd[c] or a
    end
    for _, b in ipairs(own) do
        if not listed[b.key] and not b.key:match("MBTN") and not idle(b.cmd) and base[b.key].own then
            local known = keys.words(b.cmd, b.comment)
            put(b.key, { cmd = b.cmd, comment = b.comment }, known and group_of(b.cmd) or "Advanced")
        end
    end
    for _, k in ipairs(order) do
        if not listed[k] and not k:match("MBTN") and not idle(base[k].cmd) then put(k, base[k], USED[norm(base[k].cmd)] or "Advanced") end
    end
    keys.locked = {}
    local function lock(words, label, key) keys.locked[#keys.locked + 1] = { words, label, key } end
    if base.MBTN_LEFT and base.MBTN_LEFT.cmd ~= "ignore" then lock("Play or pause", "Left click", "MBTN_LEFT") end
    lock("Menu", "Right click", "MBTN_RIGHT")
    lock("Play faster", "Hold right button")
    for _, k in ipairs(order) do
        if k:match("MBTN") and k ~= "MBTN_LEFT" and k ~= "MBTN_RIGHT" and not idle(base[k].cmd) then
            local at = base[k]
            lock(keys.words(at.cmd, at.comment) or at.cmd, (keys.show(k):gsub("%+Left click", " and drag", at.cmd:find("drag") and 1 or 0)), k)
        end
    end
end

function keys.refresh() base = nil end

function keys.key(id)
    read()
    local changed = settings.get("keys")[id]
    if changed ~= nil then return changed end
    return by_id[id] and by_id[id].first or ""
end
-- The other keys of a line that still do it: a change may have given one to something else.
function keys.more(a)
    local out = {}
    if not a.more[1] then return out end
    local taken, now = { [plain(keys.key(a.id))] = true }, settings.get("keys")
    for id, key in pairs(now) do if key ~= "" and id ~= a.id then taken[plain(key)] = true end end
    for _, k in ipairs(a.more) do if not taken[k] then out[#out + 1] = k end end
    return out
end
function keys.label(id) local k = keys.key(id); return k ~= "" and keys.show(k) or "" end
function keys.changed(id) return settings.get("keys")[id] ~= nil end
function keys.any_changed() return next(settings.get("keys")) ~= nil end
function keys.list(group)
    read()
    local out = {}
    for _, a in ipairs(actions) do if a.group == group then out[#out + 1] = a end end
    return out
end

-- Puts the saved changes on top. `touched` are keys that an earlier change took.
local touched = {}
function keys.apply()
    local saved = settings.get("keys")
    if not next(saved) and not next(touched) then return end
    read()
    local want = {}
    for id in pairs(saved) do
        local a = by_id[id]
        if a and a.first ~= "" then want[a.first] = want[a.first] or "ignore" end
    end
    for id, key in pairs(saved) do if by_id[id] and key ~= "" then want[plain(key)] = by_id[id].cmd end end
    for k in pairs(want) do if given[k] == nil then given[k] = conf[k] or false end end
    for k in pairs(touched) do
        if not want[k] then mp.commandv("keybind", k, base[k] and base[k].cmd or "ignore"); touched[k] = nil end
    end
    for k, cmd in pairs(want) do mp.commandv("keybind", k, cmd); touched[k] = true end
end

-- What a key does now: words and, when it is one of the rows, that row's id; true when it is only a further key of it.
function keys.used(key)
    read()
    key = plain(key)
    for _, a in ipairs(actions) do if plain(keys.key(a.id)) == key then return a.words, a.id end end
    for _, a in ipairs(actions) do for _, k in ipairs(keys.more(a)) do if k == key then return a.words, a.id, true end end end
    if touched[key] then return nil end
    local at = base[key]
    if at and at.cmd ~= "ignore" then return keys.words(at.cmd, at.comment) or "something else (" .. at.cmd .. ")" end
end

local function save(changes) local fine = settings.set_keys(changes); keys.apply(); return fine end

function keys.set(id, key)
    key = plain(key)
    local changes, _, other, further = {}, keys.used(key)
    if other and other ~= id and not further then changes[other] = "" end
    changes[id] = key ~= by_id[id].first and key
    return save(changes)
end

function keys.reset(id)
    local changes = {}
    for other, key in pairs(settings.get("keys")) do
        -- Its own key may have gone to another one: that one goes back too.
        if not id or other == id or key == by_id[id].first then changes[other] = false end
    end
    return save(changes)
end

-- For the tests: every line of the page.
function keys.report()
    read()
    local out = {}
    for _, a in ipairs(actions) do
        local all, first = keys.more(a), keys.key(a.id)
        if first ~= "" then table.insert(all, 1, plain(first)) end
        out[#out + 1] = { id = a.id, group = a.group, words = a.words, raw = a.raw, keys = all }
    end
    for _, r in ipairs(keys.locked) do out[#out + 1] = { group = "With the mouse", words = r[1], keys = { r[3] } } end
    return out
end

function keys.words_of(id) read(); return by_id[id] and by_id[id].words end

return keys
