# Takes pictures of a window by its number, also when it lies under others or outside the screen. Reads "<hwnd> <file>" lines.
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System; using System.Drawing; using System.Runtime.InteropServices;
public static class Shot {
  [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr w, IntPtr dc, uint f);
  [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr w, out Rectangle r);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  public static void Aware() { SetProcessDPIAware(); }
  public static void Take(long w, string file) {
    Rectangle r; GetClientRect((IntPtr)w, out r);
    using (var b = new Bitmap(r.Width, r.Height)) { using (var g = Graphics.FromImage(b)) { var dc = g.GetHdc(); PrintWindow((IntPtr)w, dc, 3); g.ReleaseHdc(dc); } b.Save(file); }
  }
}
'@
[Shot]::Aware()
while ($line = [Console]::In.ReadLine()) { $n, $f = $line -split ' ', 2; try { [Shot]::Take([long]$n, $f); 'ok' } catch { "failed $_" } }
