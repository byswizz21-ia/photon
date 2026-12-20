// Outil natif des fenêtres du compagnon (src/main/companion.ts). Une commande par ligne, une
// réponse JSON par ligne :
//   list <pid de Photon> → {"fg":handle,"wins":[{"h":…,"l":…,"t":…,"r":…,"b":…,"max":false}]}
// Fenêtres de premier niveau, de la plus haute à la plus basse dans l'ordre d'affichage, avec leur
// rectangle visible (sans l'ombre invisible de Windows 10/11). Pixels physiques.
// Mêmes filtres que screens.cs : visibles, ni réduites ni masquées par Windows, ni calques
// transparents ni palettes, hors bureau et barres des tâches, hors fenêtres de Photon, titrées.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

namespace Photon {
  public static class Windows {
    [StructLayout(LayoutKind.Sequential)] struct Rect { public int Left, Top, Right, Bottom; }

    delegate bool EnumProc(IntPtr hwnd, IntPtr param);

    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc proc, IntPtr param);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out Rect rect);
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr hwnd, int index);
    [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr hwnd);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder name, int max);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr context);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, int attribute, out int value, int size);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, int attribute, out Rect value, int size);

    const int GWL_EXSTYLE = -20;
    const int WS_EX_TRANSPARENT = 0x20;
    const int WS_EX_TOOLWINDOW = 0x80;
    const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;
    const int DWMWA_CLOAKED = 14;
    static readonly string[] Shell = { "Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd" };

    static Windows() { SetProcessDpiAwarenessContext(new IntPtr(-4)); } // PER_MONITOR_AWARE_V2

    public static string Run(string line) {
      try {
        string[] parts = line.Trim().Split(' ');
        if (parts.Length == 2 && parts[0] == "list") return List(uint.Parse(parts[1]));
        return "{\"error\":\"commande inconnue\"}";
      } catch (Exception e) {
        return "{\"error\":\"" + e.Message.Replace("\\", "/").Replace("\"", "'") + "\"}";
      }
    }

    static string List(uint photon) {
      var wins = new List<string>();
      EnumWindows((hwnd, _) => {
        if (!IsWindowVisible(hwnd) || IsIconic(hwnd) || GetWindowTextLength(hwnd) == 0) return true;
        uint pid;
        GetWindowThreadProcessId(hwnd, out pid);
        if (pid == photon) return true;
        if ((GetWindowLong(hwnd, GWL_EXSTYLE) & (WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW)) != 0) return true;
        int cloaked;
        if (DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, out cloaked, 4) == 0 && cloaked != 0) return true;
        var name = new StringBuilder(256);
        GetClassName(hwnd, name, 256);
        if (Array.IndexOf(Shell, name.ToString()) >= 0) return true;
        Rect r;
        if (DwmGetWindowAttribute(hwnd, DWMWA_EXTENDED_FRAME_BOUNDS, out r, Marshal.SizeOf(typeof(Rect))) != 0 &&
            !GetWindowRect(hwnd, out r)) return true;
        if (r.Right - r.Left < 2 || r.Bottom - r.Top < 2) return true;
        wins.Add("{\"h\":" + hwnd.ToInt64() + ",\"l\":" + r.Left + ",\"t\":" + r.Top + ",\"r\":" + r.Right +
          ",\"b\":" + r.Bottom + ",\"max\":" + (IsZoomed(hwnd) ? "true" : "false") + "}");
        return true;
      }, IntPtr.Zero);
      return "{\"fg\":" + GetForegroundWindow().ToInt64() + ",\"wins\":[" + string.Join(",", wins) + "]}";
    }
  }
}
