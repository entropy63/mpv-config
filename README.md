# mpv, with its own look

Settings, scripts and pages for [mpv](https://mpv.io) 0.42 on Windows.

![Settings](pictures/settings.png)

## What it adds

- **Home** opens when mpv starts without a video: continue watching, history, and your folder with posters.
- **Continue or start over**, when you open a video you had begun.
- **A menu** on right click. Hold the right button to play faster.
- **Subtitles:** search online, add a file, change the timing. All of it is there again the next time, and the timing goes on to the next episode of a series.
- **Speed:** a small pop-up with a slider.
- **Settings and Keys** as pages. Click a key to change it.
- **Playback info**, and a card that starts the next video.

## Install

1. Download `mpv-1.0.0-setup-windows-x64.exe` from [Releases](../../releases). mpv is included.
2. Run it. If Windows warns: More info, then Run anyway. It needs no administrator rights.
3. To open videos with it from Explorer, tick "Open videos with mpv", then choose mpv in Windows under Default apps.

An update keeps your history and settings. The uninstaller asks before it deletes them.

**Without installing:** unpack `mpv-1.0.0-full-windows-x64.zip` where it can stay, for example in Documents, and open `mpv.exe`. Not in Program Files: there it cannot remember your history and settings.

**You have mpv 0.42 already?** Take `mpv-config-1.0.0.zip`. Keep a copy of your own `portable_config`, then put the one from the zip beside `mpv.exe`.

## What goes online

- **Posters:** the cleaned title of a folder goes to [TVmaze](https://www.tvmaze.com) (data under CC BY-SA), [AniList](https://anilist.co) or Wikipedia, only while the folder is on the screen. Settings has a switch that turns it off.
- **Find subtitles** asks the sites you chose, only when you search. You need your own account or key for some of them.

## Tests

`node test/all.js`, or on a hidden desktop: `pwsh -File test/hidden.ps1 900 node test/all.js`. They expect mpv in `C:\Program Files\MPV`.

## Made by others

These parts belong to their makers and keep their own terms. The texts are in `licenses/`.

| Part | From | Licence |
| --- | --- | --- |
| `mpv.exe` in the installer and the full package, unchanged | [mpv 0.42.0](https://github.com/mpv-player/mpv/tree/v0.42.0), [how it was built](https://github.com/mpv-player/mpv/actions/runs/41936479105) | GPL |
| `modernz.lua` (changed) | [ModernZ](https://github.com/Samillion/ModernZ) | LGPL 2.1 |
| `stats.lua` (changed), `autoload.lua` | [mpv](https://github.com/mpv-player/mpv) | LGPL 2.1 or later |
| `thumbfast.lua` | [thumbfast](https://github.com/po5/thumbfast) | MPL 2.0 |
| `playlistmanager.lua` | [mpv-playlistmanager](https://github.com/jonniek/mpv-playlistmanager) | Unlicense |
| `cycle-commands.lua`, `cycle-profile.lua` | [CogentRedTester](https://github.com/CogentRedTester/mpv-scripts) | MIT |
| `inputevent.lua` | [input-event](https://github.com/natural-harmonia-gropius/input-event) | MIT |
| `persist-properties.lua` | [mpv-persist-properties](https://github.com/d87/mpv-persist-properties) | MIT |
| `skip-intro.lua` | [skip-intro](https://github.com/rui-ddc/skip-intro) | MIT |
| `misc.lua` | [stax76](https://github.com/stax76/mpv-scripts) | GPL 2.0 |
| `copy-time.lua` | [mpv-copyTime](https://github.com/Arieleg/mpv-copyTime), adapted by Alex Rogers | GPL 3.0 |
| `FSRCNNX` shader | [igv](https://github.com/igv/FSRCNN-TensorFlow) | GPL 3.0 |
| `KrigBilateral`, `SSimDownscaler` shaders | Shiandow, igv | LGPL 3.0 or later |
| `nnedi3` shaders | [bjin](https://github.com/bjin/mpv-prescalers) | LGPL 3.0 or later |
| `fluent-system-icons.ttf` | [Microsoft](https://github.com/microsoft/fluentui-system-icons) | MIT |
| `Material-Design-Iconic-Font.ttf` | [zavoloklom](https://github.com/zavoloklom/material-design-iconic-font) | SIL OFL 1.1 |
