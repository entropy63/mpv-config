# Another program for the tests: a window that takes the focus from mpv or gives it back, and clicks that mpv gets as from
# Windows. Reads lines "take <window>", "give <window>" and "right <window> <x> <y>" (first the focus, then the button, as Windows
# does it), and "post <window> <x> <y> <message> <buttons>" for a mouse message as it is; answers "ok" or what went wrong. Only on the hidden desktop: nothing here moves a pointer.
Add-Type -AssemblyName System.Windows.Forms
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class W {
  [DllImport("user32")] static extern bool PostMessageW(IntPtr w, uint m, IntPtr a, IntPtr b);
  [DllImport("user32")] static extern IntPtr SetActiveWindow(IntPtr w);
  [DllImport("user32")] static extern IntPtr SetFocus(IntPtr w);
  [DllImport("user32")] static extern IntPtr GetFocus();
  [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr w, IntPtr p);
  [DllImport("kernel32")] static extern uint GetCurrentThreadId();
  [DllImport("user32")] static extern bool AttachThreadInput(uint a, uint b, bool on);
  static uint joined;
  [DllImport("user32")] public static extern bool SetProcessDpiAwarenessContext(IntPtr how);
  // No window is in front on a desktop that nobody sees. Joined with mpv the focus goes from one to the other, with the
  // messages that Windows sends for it.
  public static bool Focus(IntPtr w, IntPtr mpv) {
    uint other = GetWindowThreadProcessId(mpv, IntPtr.Zero);
    if (joined != other) { if (!AttachThreadInput(GetCurrentThreadId(), other, true)) return false; joined = other; }
    SetActiveWindow(w); SetFocus(w);
    return GetFocus() == w;
  }
  public static void Post(IntPtr w, int x, int y, uint m, int k) { PostMessageW(w, m, (IntPtr)k, (IntPtr)((y << 16) | (x & 0xffff))); }
  public static void Right(IntPtr w, int x, int y) {
    IntPtr at = (IntPtr)((y << 16) | (x & 0xffff));
    PostMessageW(w, 0x200, IntPtr.Zero, at); PostMessageW(w, 0x204, (IntPtr)2, at); PostMessageW(w, 0x205, IntPtr.Zero, at);
  }
}
'@
# Without this Windows multiplies the places of the mouse messages by the screen's scale on their way to mpv.
[void][W]::SetProcessDpiAwarenessContext([IntPtr]-4)
$form = [Windows.Forms.Form]@{ Text = 'another program'; Width = 300; Height = 200; StartPosition = 'Manual'; Left = 100; Top = 100; ShowInTaskbar = $false }
$form.Show(); [Windows.Forms.Application]::DoEvents()
'ready'
$next = [Console]::In.ReadLineAsync()
while ($true) {
  [Windows.Forms.Application]::DoEvents()
  if (-not $next.Wait(5)) { continue }
  $line = $next.Result
  if ($null -eq $line) { break }
  $what, $window, $x, $y, $m, $k = $line -split ' '
  $fine = switch ($what) {
    take { [W]::Focus($form.Handle, [IntPtr][long]$window) }
    post { [W]::Post([IntPtr][long]$window, $x, $y, $m, $k); $true }
    give { [W]::Focus([IntPtr][long]$window, [IntPtr][long]$window) }
    right { $ok = [W]::Focus([IntPtr][long]$window, [IntPtr][long]$window); [W]::Right([IntPtr][long]$window, $x, $y); $ok }
  }
  [Windows.Forms.Application]::DoEvents()
  if ($fine) { 'ok' } else { "no focus for $what" }
  $next = [Console]::In.ReadLineAsync()
}
