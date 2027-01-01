# mpv, with its own look

Settings, scripts and pages for [mpv](https://mpv.io) 0.42 on Windows.

![Home with two folders](pictures/home.png)

## New in 1.1.0

- **Several folders on Home**, up to 12, each with a part of its own. Settings, "My folders": add, remove, change the order. Nothing on the disk is touched.
- **Seasons:** the card of a series says how many it has, and each season gets its own poster when there is one.
- **Back to the folder:** when you leave a video, you are back on the page where you opened it, with its card marked.
- **TV shows and Movies:** a switch in Settings sorts Home that way. It is off at first. A right click puts a wrong one right.
- **Fixed:** now and then the bar below the video took no clicks.

## What it adds

- **Home** opens when mpv starts without a video: continue watching, history, and your folders with posters.
- **Continue or start over**, when you open a video you had begun.
- **A menu** on right click. Hold the right button to play faster.
- **Subtitles:** search online, add a file, change the timing. All of it is there again the next time, and the timing goes on to the next episode of a series.
- **Speed:** a small pop-up with a slider.
- **Settings and Keys** as pages. Click a key to change it.
- **Playback info**, and a card that starts the next video.

| Sorted into TV shows and Movies | Settings |
| --- | --- |
| ![Home, sorted](pictures/sorted.png) | ![Settings](pictures/settings.png) |

## Install

1. Download `mpv-1.1.0-setup-windows-x64.exe` from [Releases](../../releases). mpv is included.
2. Run it. If Windows warns: More info, then Run anyway. It needs no administrator rights.
3. To open videos with it from Explorer, tick "Open videos with mpv", then choose mpv in Windows under Default apps.

**Update:** close mpv and run the new installer, without uninstalling first. Your history, settings, folders, posters and added subtitles stay. `mpv.conf` and `input.conf` are replaced; your old ones are then in `portable_config\before-update`. The uninstaller asks before it deletes anything of yours.

**Without installing:** unpack `mpv-1.1.0-full-windows-x64.zip` where it can stay, for example in Documents, and open `mpv.exe`. Not in Program Files: there it cannot remember your history and settings.

**You have mpv 0.42 already?** Take `mpv-1.1.0-config.zip`. Keep a copy of your own `portable_config`, then put the one from the zip beside `mpv.exe`.

## What goes online

- **Posters:** only a cleaned title, for a film with its year, goes to [TVmaze](https://www.tvmaze.com) (data under CC BY-SA), [AniList](https://anilist.co) or Wikipedia, and only while the folder is on the screen. Settings has a switch that turns it off.
  - It is the title that the videos or season folders agree on. If they name none, as with "S01E01", it is the name of the series folder they are in. If they name several, nothing is asked.
  - Never sent: a path, a whole file name, the name of anything above the folders you chose, or general names like "Videos".
  - A folder that you chose yourself is asked by its own name only when its videos or seasons say the same title. Otherwise its name stays here until you press Enter in the search of its right-click page.
- **Find subtitles** asks the sites you chose, only when you search. You need your own account or key for some of them.

## Tests

`node test/all.js`, or on a hidden desktop: `pwsh -File test/hidden.ps1 1200 node test/all.js`. They expect mpv in `C:\Program Files\MPV`.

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
