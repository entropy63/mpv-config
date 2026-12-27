-- Languages by name, and what files and mpv call them.
local M = {}
M.list = {
    { "Arabic", "ar,ara,Arabic,arSA,ar-SA" }, { "English", "en,eng,English,enUS,en-US" }, { "Japanese", "ja,jpn,jp,jap,Japanese" },
    { "Korean", "ko,kor,Korean" }, { "Chinese", "zh,chi,zho,Chinese" }, { "French", "fr,fre,fra,French" },
    { "German", "de,ger,deu,German" }, { "Spanish", "es,spa,Spanish" }, { "Italian", "it,ita,Italian" },
    { "Portuguese", "pt,por,Portuguese" }, { "Russian", "ru,rus,Russian" }, { "Turkish", "tr,tur,Turkish" },
    { "Persian", "fa,per,fas,Persian" }, { "Hindi", "hi,hin,Hindi" }, { "Urdu", "ur,urd,Urdu" },
    { "Indonesian", "id,ind,Indonesian" }, { "Malay", "ms,may,msa,Malay" }, { "Thai", "th,tha,Thai" },
    { "Vietnamese", "vi,vie,Vietnamese" }, { "Dutch", "nl,dut,nld,Dutch" }, { "Swedish", "sv,swe,Swedish" },
    { "Norwegian", "no,nor,nob,nb,nn,nno,Norwegian" }, { "Danish", "da,dan,Danish" }, { "Finnish", "fi,fin,Finnish" },
    { "Polish", "pl,pol,Polish" }, { "Czech", "cs,cze,ces,Czech" }, { "Greek", "el,gre,ell,Greek" },
    { "Hebrew", "he,heb,Hebrew" }, { "Romanian", "ro,rum,ron,Romanian" }, { "Ukrainian", "uk,ukr,Ukrainian" },
}
local by_code, codes = {}, {}
for _, l in ipairs(M.list) do
    codes[l[1]] = l[2]
    for c in l[2]:gmatch("[^,]+") do by_code[c:lower()] = l[1] end
end

function M.codes(name) return codes[name] end

-- "en-GB", "eng" and "English" all give "English"; nil for what is not in the list.
function M.name(code)
    if not code or code == "" then return nil end
    code = code:lower()
    return by_code[code] or by_code[code:match("^(%a+)[-_]") or ""]
end

-- mpv's "jpn,jp, eng" as names in order, each once.
function M.names(option)
    local out, seen = {}, {}
    for c in (option or ""):gmatch("[^,]+") do
        local n = M.name(c:match("^%s*(.-)%s*$"))
        if n and not seen[n] then seen[n] = true; out[#out + 1] = n end
    end
    return out
end

function M.option(names)
    local out = {}
    for _, n in ipairs(names) do out[#out + 1] = codes[n] end
    return table.concat(out, ",")
end
return M
