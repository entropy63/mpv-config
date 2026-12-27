-- Find subtitles online: three sites, one list, one click.
-- Open with `script-message-to subtitles open`, the sign-in page with `open-sites`.
-- The other files are read only when they are wanted, so mpv starts as quickly as before.
local mp = require 'mp'
local options = {
    test_server = '', -- only for test/subs.js, and only 127.0.0.1 is accepted
}
require('mp.options').read_options(options, 'subtitles')

package.path = package.path .. ';' .. mp.command_native({'expand-path', '~~/scripts/home/?.lua'}) -- last: ours come first
if options.test_server:find('^127%.0%.0%.1:%d+$') then require('net').test = true end
require 'added'

local panel
local function show(page)
    if not require 'win' then
        return mp.osd_message('Finding subtitles needs the Windows mpv with LuaJIT.', 4)
    end
    if not panel then
        if options.test_server ~= '' then require('engine').use_test_server(options.test_server) end
        panel = require 'panel'
    end
    panel[page]()
end
mp.register_script_message('open', function() show('open') end)
mp.register_script_message('open-sites', function() show('open_sites') end)
-- inputevent.lua has set its keys anew, on top of ours.
mp.register_script_message('keys-taken', function() if panel then panel.on_top() end end)
