# Runs pick.ps1 on a desktop of its own, where nobody sees it, types a path into the dialog and presses its button.
param([string]$Script, [string]$Kind, [string]$Path, [string]$Out)
Add-Type -TypeDefinition @'
using System; using System.IO; using System.Text; using System.Threading; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class Hidden {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct SI { public int cb; public string r1, desktop, title; public int x, y, w, h, cx, cy, fill, flags; public short show, r2; public IntPtr r3, i, o, e; }
  [StructLayout(LayoutKind.Sequential)] struct PI { public IntPtr p, t; public int pid, tid; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateDesktop(string n, IntPtr a, IntPtr b, int f, uint access, IntPtr s);
  [DllImport("user32.dll")] static extern bool SetThreadDesktop(IntPtr d);
  [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr d);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CreateProcess(string a, StringBuilder c, IntPtr p, IntPtr t, bool i, int f, IntPtr e, string d, ref SI s, out PI r);
  [DllImport("kernel32.dll")] static extern int WaitForSingleObject(IntPtr h, int ms);
  [DllImport("kernel32.dll")] static extern bool TerminateProcess(IntPtr h, int c);
  delegate bool Each(IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumDesktopWindows(IntPtr d, Each e, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr w, Each e, IntPtr l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr w, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr w, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern int GetDlgCtrlID(IntPtr w);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr w);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr w, int m, IntPtr a, string b);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr w, int m, IntPtr a, IntPtr b);
  static string Cls(IntPtr w) { var s = new StringBuilder(99); GetClassName(w, s, 99); return s.ToString(); }
  static string Txt(IntPtr w) { var s = new StringBuilder(99); GetWindowText(w, s, 99); return s.ToString(); }
  public static string Run(string cmd, string path, bool folder) {
    string said = "no dialog";
    var t = new Thread(() => {
      var d = CreateDesktop("mpvnew-test", IntPtr.Zero, IntPtr.Zero, 0, 0x1FF, IntPtr.Zero); SetThreadDesktop(d);
      var s = new SI(); s.cb = Marshal.SizeOf(typeof(SI)); s.desktop = "mpvnew-test"; PI p;
      if (!CreateProcess(null, new StringBuilder(cmd), IntPtr.Zero, IntPtr.Zero, false, 0x08000000, IntPtr.Zero, null, ref s, out p)) { said = "not started"; return; }
      IntPtr dlg = IntPtr.Zero, edit = IntPtr.Zero;
      for (int i = 0; i < 100 && edit == IntPtr.Zero; i++) {
        Thread.Sleep(100);
        EnumDesktopWindows(d, (w, l) => { if (Cls(w) == "#32770" && IsWindowVisible(w)) dlg = w; return true; }, IntPtr.Zero);
        if (dlg != IntPtr.Zero) EnumChildWindows(dlg, (w, l) => { int id = GetDlgCtrlID(w); if (Cls(w) == "Edit" && (id == 1148 || id == 1152)) edit = w; return true; }, IntPtr.Zero);
      }
      if (edit != IntPtr.Zero) {
        said = "dialog: " + Txt(dlg); Thread.Sleep(700);
        SendMessage(edit, 0x000C, IntPtr.Zero, path); Thread.Sleep(200);
        IntPtr ok = IntPtr.Zero;
        EnumChildWindows(dlg, (w, l) => { if (Cls(w) == "Button" && GetDlgCtrlID(w) == 1) ok = w; return true; }, IntPtr.Zero);
        PostMessage(dlg, 0x0111, (IntPtr)1, ok);
        // For a folder the first press only walks into it.
        if (folder && WaitForSingleObject(p.p, 1500) != 0) PostMessage(ok, 0x00F5, IntPtr.Zero, IntPtr.Zero);
      }
      if (WaitForSingleObject(p.p, 8000) != 0) { said += ", did not close"; System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo("taskkill.exe", "/t /f /pid " + p.pid) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true }).WaitForExit(); }
      CloseDesktop(d);
    });
    t.Start(); t.Join(); return said;
  }
}
'@
$inner = "powershell.exe -NoProfile -STA -ExecutionPolicy Bypass -File `"$Script`" $Kind `"`" 0"
[Hidden]::Run("cmd.exe /d /c `"$inner > `"$Out`" 2>&1`"", $Path, $Kind -eq "folder")
