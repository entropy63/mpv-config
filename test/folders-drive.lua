-- Lets test/folders.js call settings.lua and title.lua with the real files of config/scripts/home, without a window.
local utils = require "mp.utils"
local home = mp.command_native({ "expand-path", "~~/scripts/home/" })
package.path = home .. "/?.lua;" .. package.path
mp.get_script_directory = function() return home end
local settings, folders = require "settings", require "folders"
local say = { top = settings.top, get = settings.get, add = function(p) local fine, why = settings.add_folder(p); return why or fine end, remove = settings.remove_folder, move = settings.move_folder, replace = settings.replace_folder,
    key = folders.key, name = folders.name }
mp.register_script_message("do", function(line)
    local a = utils.parse_json(line)
    local out = say[table.remove(a, 1)](unpack(a))
    mp.set_property("user-data/said", (utils.format_json { out == nil and "nothing" or out }))
end)
