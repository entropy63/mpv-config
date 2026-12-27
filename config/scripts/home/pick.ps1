# Windows' own dialog. Prints the chosen path as UTF-8, nothing when cancelled.
param([string]$Kind, [string]$Start, [long]$Owner)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.Application]::EnableVisualStyles()

$dialog = New-Object System.Windows.Forms.OpenFileDialog
$dialog.RestoreDirectory = $true
if ($Start -and (Test-Path -LiteralPath $Start -PathType Container)) { $dialog.InitialDirectory = $Start }
$any = [System.Reflection.BindingFlags]'Instance,NonPublic,Public'
$type = [System.Windows.Forms.FileDialog]

if ($Kind -eq 'folder') {
    # The same dialog, set to pick folders. .NET Framework has no public switch for it.
    $dialog.Title = 'Choose your folder'
    $inner = $type.Assembly
    $native = $inner.GetType('System.Windows.Forms.FileDialogNative+IFileDialog')
    $vista = [System.Windows.Forms.OpenFileDialog].GetMethod('CreateVistaDialog', $any).Invoke($dialog, @())
    [void]$type.GetMethod('OnBeforeVistaDialog', $any).Invoke($dialog, @($vista))
    $flags = $inner.GetType('System.Windows.Forms.FileDialogNative+FOS')
    $options = [Convert]::ToUInt32($type.GetMethod('GetOptions', $any).Invoke($dialog, @())) -bor 0x20
    [void]$native.GetMethod('SetOptions', $any).Invoke($vista, @([Enum]::ToObject($flags, $options)))
    if ($native.GetMethod('Show', $any).Invoke($vista, @([IntPtr]$Owner)) -ne 0) { exit 0 }
    $item = @($null)
    [void]$native.GetMethod('GetResult', $any).Invoke($vista, $item)
    $fileSystemPath = [Enum]::ToObject($inner.GetType('System.Windows.Forms.FileDialogNative+SIGDN'), [Convert]::ToUInt32('80058000', 16))
    $name = @($fileSystemPath, $null)
    [void]$inner.GetType('System.Windows.Forms.FileDialogNative+IShellItem').GetMethod('GetDisplayName', $any).Invoke($item[0], $name)
    [Console]::Out.Write($name[1])
    exit 0
}
if ($Kind -eq 'subtitle') {
    $dialog.Title = 'Open a subtitle file'
    $dialog.Filter = 'Subtitles|*.srt;*.ass;*.ssa;*.sub;*.idx;*.vtt;*.sup;*.smi;*.txt;*.lrc|All files|*.*'
} else {
    $dialog.Title = 'Open a file'
    $dialog.Filter = 'Videos and sound|*.3g2;*.3gp;*.asf;*.avi;*.divx;*.flv;*.m2ts;*.m4v;*.mkv;*.mov;*.mp4;*.mpeg;*.mpg;*.mts;*.ogm;*.ogv;*.rm;*.rmvb;*.ts;*.vob;*.webm;*.wmv;*.aac;*.ac3;*.flac;*.m4a;*.mka;*.mp3;*.ogg;*.opus;*.wav;*.wma|All files|*.*'
}
# ShowDialog wants a window of this program as owner; the inner call takes mpv's window number.
if ($type.GetMethod('RunDialog', $any).Invoke($dialog, @([IntPtr]$Owner))) { [Console]::Out.Write($dialog.FileName) }
