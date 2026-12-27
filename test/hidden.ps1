# Runs a command on a desktop of its own that nobody sees. Every window it opens, and
# every program it starts, stays there: nothing appears in front of the person at the PC.
#   pwsh -NoProfile -File test/hidden.ps1 <seconds at most> <command line>
param([int]$Most, [Parameter(ValueFromRemainingArguments)][string[]]$Command)
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class Hidden {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Start { public int cb; public string r, desktop, title; public int x, y, w, h, cx, cy, fill, flags; public short show, n; public IntPtr r2, i, o, e; }
  [StructLayout(LayoutKind.Sequential)] struct Made { public IntPtr process, thread; public int pid, tid; }
  [StructLayout(LayoutKind.Sequential)] struct Basic { public long a, b; public uint flags; public UIntPtr min, max; public uint active; public UIntPtr affinity; public uint priority, scheduling; }
  [StructLayout(LayoutKind.Sequential)] struct Extended { public Basic basic; public ulong i1, i2, i3, i4, i5, i6; public UIntPtr m1, m2, m3, m4; }
  [DllImport("user32", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateDesktopW(string n, IntPtr a, IntPtr b, int f, uint access, IntPtr s);
  [DllImport("user32")] static extern bool CloseDesktop(IntPtr d);
  [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CreateProcessW(string app, System.Text.StringBuilder line, IntPtr a, IntPtr b, bool inherit, uint flags, IntPtr env, string dir, ref Start s, out Made m);
  [DllImport("kernel32")] static extern uint WaitForSingleObject(IntPtr h, uint ms);
  [DllImport("kernel32")] static extern bool GetExitCodeProcess(IntPtr h, out int code);
  [DllImport("kernel32")] static extern uint ResumeThread(IntPtr h);
  [DllImport("kernel32")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32", SetLastError = true)] static extern IntPtr CreateJobObjectW(IntPtr a, IntPtr n);
  [DllImport("kernel32", SetLastError = true)] static extern bool SetInformationJobObject(IntPtr j, int kind, ref Extended e, int size);
  [DllImport("kernel32", SetLastError = true)] static extern bool AssignProcessToJobObject(IntPtr j, IntPtr p);
  public static int Run(string line, string dir, int seconds) {
    string name = "tests-" + Guid.NewGuid().ToString("N");
    IntPtr desk = CreateDesktopW(name, IntPtr.Zero, IntPtr.Zero, 0, 0x10000000, IntPtr.Zero);
    if (desk == IntPtr.Zero) throw new System.ComponentModel.Win32Exception();
    // Whatever the command leaves behind ends with it.
    IntPtr job = CreateJobObjectW(IntPtr.Zero, IntPtr.Zero);
    var limit = new Extended(); limit.basic.flags = 0x2000;
    if (!SetInformationJobObject(job, 9, ref limit, Marshal.SizeOf(limit))) throw new System.ComponentModel.Win32Exception();
    var s = new Start(); s.cb = Marshal.SizeOf(s); s.desktop = name; Made m;
    // Suspended until it is in the job, and without a console window.
    if (!CreateProcessW(null, new System.Text.StringBuilder(line), IntPtr.Zero, IntPtr.Zero, false, 0x08000004, IntPtr.Zero, dir, ref s, out m)) throw new System.ComponentModel.Win32Exception();
    AssignProcessToJobObject(job, m.process);
    ResumeThread(m.thread);
    int code = 124;
    if (WaitForSingleObject(m.process, (uint)seconds * 1000) == 0) GetExitCodeProcess(m.process, out code);
    CloseHandle(job); CloseHandle(m.thread); CloseHandle(m.process); CloseDesktop(desk);
    return code;
  }
}
'@
$out = Join-Path ([IO.Path]::GetTempPath()) "hidden-$PID.txt"
$code = [Hidden]::Run("cmd.exe /d /s /c `"$($Command -join ' ') > `"$out`" 2>&1`"", (Get-Location).Path, $Most)
Get-Content $out -ErrorAction SilentlyContinue
Remove-Item $out -ErrorAction SilentlyContinue
if ($code -eq 124) { "stopped after $Most seconds" }
exit $code
