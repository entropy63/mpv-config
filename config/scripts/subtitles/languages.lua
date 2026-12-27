-- Languages the search can ask for, with each site's own name for them.
-- codepage: what old files that are not Unicode were written in.
local list = {
    {code = 'ar', name = 'Arabic', codepage = 1256}, {code = 'en', name = 'English', codepage = 1252},
    {code = 'ja', name = 'Japanese', codepage = 932}, {code = 'ko', name = 'Korean', codepage = 949},
    {code = 'fr', name = 'French', codepage = 1252}, {code = 'de', name = 'German', codepage = 1252},
    {code = 'es', name = 'Spanish', codepage = 1252}, {code = 'it', name = 'Italian', codepage = 1252},
    {code = 'nl', name = 'Dutch', codepage = 1252}, {code = 'sv', name = 'Swedish', codepage = 1252},
    {code = 'tr', name = 'Turkish', codepage = 1254}, {code = 'fa', name = 'Persian', subsource = 'farsi_persian', codepage = 1256},
    {code = 'ur', name = 'Urdu', codepage = 1256}, {code = 'hi', name = 'Hindi', codepage = 1252},
    {code = 'id', name = 'Indonesian', codepage = 1252}, {code = 'ru', name = 'Russian', codepage = 1251},
    {code = 'pl', name = 'Polish', codepage = 1250}, {code = 'el', name = 'Greek', codepage = 1253},
    {code = 'zh', name = 'Chinese', opensubtitles = 'zh-cn', subsource = 'chinese_simplified', codepage = 936},
    {code = 'pt', name = 'Portuguese', opensubtitles = 'pt-pt', codepage = 1252}, {code = 'uk', name = 'Ukrainian', codepage = 1251},
    {code = 'no', name = 'Norwegian', codepage = 1252}, {code = 'da', name = 'Danish', codepage = 1252},
    {code = 'fi', name = 'Finnish', codepage = 1252}, {code = 'cs', name = 'Czech', codepage = 1250},
    {code = 'ro', name = 'Romanian', codepage = 1250}, {code = 'he', name = 'Hebrew', codepage = 1255},
    {code = 'th', name = 'Thai', codepage = 874}, {code = 'vi', name = 'Vietnamese', codepage = 1258}, {code = 'ms', name = 'Malay', codepage = 1252},
}
local languages = {list = list}

for _, one in ipairs(list) do
    languages[one.code] = one
    one.opensubtitles = one.opensubtitles or one.code
    one.subdl = one.code:upper()
    one.subsource = one.subsource or one.name:lower()
end

-- Any site's name for a language -> our code, or nil.
function languages.find(text)
    text = tostring(text or ''):lower()
    for _, one in ipairs(list) do
        if text == one.code or text == one.name:lower() or text == one.subsource or text == one.opensubtitles then return one.code end
    end
end

-- Names as the settings page keeps them ({'Arabic', 'English'}), or mpv's own 'ara,eng', as our codes in order.
function languages.codes(names)
    local codes, seen = {}, {}
    if type(names) == 'string' then
        local parts = {}
        for part in names:gmatch('[^,%s]+') do parts[#parts + 1] = part end
        names = parts
    end
    for _, one in ipairs(type(names) == 'table' and names or {}) do
        local code = languages.find(one) or languages.find(tostring(one):sub(1, 2))
        if code and not seen[code] then codes[#codes + 1], seen[code] = code, true end
    end
    return codes
end

return languages
