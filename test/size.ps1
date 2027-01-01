# Gives a window a size larger than the screen: Windows itself would hold it back. size.ps1 <window> <width> <height>
param([long]$Window, [int]$Width, [int]$Height)
Add-Type -Name W -Namespace Size -MemberDefinition @'
[DllImport("user32")] public static extern bool SetProcessDpiAwarenessContext(IntPtr c);
[DllImport("user32", SetLastError = true)] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint flags);
'@
[void][Size.W]::SetProcessDpiAwarenessContext([IntPtr]-4)
# not moved, order kept, not activated, nobody is asked
if ([Size.W]::SetWindowPos([IntPtr]$Window, [IntPtr]::Zero, 0, 0, $Width, $Height, 0x0416)) { 'ok' } else { 'no' }
