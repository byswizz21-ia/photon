// Outil natif des fenêtres (src/main/windows.ts) : le monde du compagnon. Une commande par ligne,
// une réponse JSON par ligne :
//   list <pid de Photon> → {"foreground":"<handle>","windows":[{"handle":…,"pid":…,"title":…,
//     "class":…,"x":…,"y":…,"width":…,"height":…,"minimized":…,"maximized":…,
//     "monitor":{…},"work":{…}}]}, de la plus haute à la plus basse (ordre de EnumWindows)
//   foreground → "<handle>" (null si aucune)
//   arm <handle> → true : le prochain clic sur ce calque arrive entier (voir Arm)
//   clicked → true si le bouton gauche est enfoncé ou l'a été depuis l'appel précédent
//   app <handle> → "Google Chrome" : nom de l'app de cette fenêtre ("" si illisible)
//   activate <handle> → true si la fenêtre repasse au premier plan (voir Activate)
// Coordonnées en pixels physiques (processus « per-monitor DPI aware »). Rectangle visible : sans
// l'ombre invisible des fenêtres de Windows 10/11. Mêmes filtres que screens.cs.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;

namespace Photon.Windows {
  public static class Windows {
    [StructLayout(LayoutKind.Sequential)] struct Rect { public int Left, Top, Right, Bottom; }

    [StructLayout(LayoutKind.Sequential)]
    struct MonitorInfo { public int Size; public Rect Monitor; public Rect Work; public int Flags; }

    delegate bool EnumProc(IntPtr hwnd, IntPtr param);

    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc proc, IntPtr param);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out Rect rect);
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr hwnd, int index);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] static extern int GetSystemMetrics(int index);
    [DllImport("user32.dll")] static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool attach);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int access, bool inherit, uint pid);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr process, int flags, StringBuilder name, ref int size);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool SetProp(IntPtr hwnd, string name, IntPtr value);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder name, int max);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int max);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr hwnd, int flags);
    [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr monitor, ref MonitorInfo info);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr context);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, int attribute, out int value, int size);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, int attribute, out Rect value, int size);

    const int GWL_EXSTYLE = -20;
    const int WS_EX_TRANSPARENT = 0x20; // calques qui laissent passer les clics (overlay NVIDIA…)
    const int WS_EX_TOOLWINDOW = 0x80;
    const int DWMWA_EXTENDED_FRAME_BOUNDS = 9; // rectangle visible, sans l'ombre
    const int DWMWA_CLOAKED = 14; // fenêtres d'apps Store cachées par Windows mais « visibles »
    const int MONITOR_DEFAULTTONEAREST = 2;
    // Bureau et barres des tâches : pas des fenêtres où se poser.
    static readonly string[] Shell = { "Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd" };

    // Pixels physiques pour fenêtres et écrans, quelle que soit la mise à l'échelle.
    static Windows() { SetProcessDpiAwarenessContext(new IntPtr(-4)); } // PER_MONITOR_AWARE_V2

    public static string Run(string line) {
      try {
        string[] parts = line.Trim().Split(' ');
        if (parts[0] == "list" && parts.Length >= 2) return List(uint.Parse(parts[1]));
        if (parts[0] == "foreground") return Handle(GetForegroundWindow());
        if (parts[0] == "app" && parts.Length >= 2) return Quote(App(long.Parse(parts[1], CultureInfo.InvariantCulture)));
        if (parts[0] == "clicked") return Bool(Clicked());
        if (parts[0] == "arm" && parts.Length >= 2) return Arm(long.Parse(parts[1], CultureInfo.InvariantCulture));
        if (parts[0] == "activate" && parts.Length >= 2) return Activate(long.Parse(parts[1], CultureInfo.InvariantCulture));
        return "{\"error\":\"commande inconnue\"}";
      } catch (Exception e) {
        return "{\"error\":" + Quote(e.Message) + "}";
      }
    }

    static string List(uint photon) {
      var items = new List<string>();
      EnumWindows((hwnd, _) => {
        if (!IsWindowVisible(hwnd)) return true;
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
        if (r.Right <= r.Left || r.Bottom <= r.Top) return true; // taille nulle
        var info = new MonitorInfo { Size = Marshal.SizeOf(typeof(MonitorInfo)) };
        if (!GetMonitorInfo(MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST), ref info)) return true;
        var title = new StringBuilder(256);
        GetWindowText(hwnd, title, 256);
        items.Add("{\"handle\":" + Handle(hwnd) + ",\"pid\":" + Num(pid) + ",\"title\":" + Quote(title.ToString()) +
          ",\"class\":" + Quote(name.ToString()) + "," + Fields(r) +
          ",\"minimized\":" + Bool(IsIconic(hwnd)) + ",\"maximized\":" + Bool(IsZoomed(hwnd)) +
          ",\"monitor\":{" + Fields(info.Monitor) + "},\"work\":{" + Fields(info.Work) + "}}");
        return true;
      }, IntPtr.Zero);
      return "{\"foreground\":" + Handle(GetForegroundWindow()) + ",\"windows\":[" + string.Join(",", items) + "]}";
    }

    // Description de l'exe (« Google Chrome »), sinon son nom sans « .exe ». Apps du Store : toutes
    // dans ApplicationFrameHost, leur nom ne dirait rien.
    static string App(long handle) {
      uint pid = 0;
      GetWindowThreadProcessId(new IntPtr(handle), out pid);
      IntPtr process = pid == 0 ? IntPtr.Zero : OpenProcess(0x1000, false, pid); // QUERY_LIMITED
      if (process == IntPtr.Zero) return "";
      var path = new StringBuilder(1024);
      int size = path.Capacity;
      bool found = QueryFullProcessImageName(process, 0, path, ref size);
      CloseHandle(process);
      if (!found) return "";
      string file = System.IO.Path.GetFileNameWithoutExtension(path.ToString());
      if (file.Equals("ApplicationFrameHost", StringComparison.OrdinalIgnoreCase)) return "";
      string name = "";
      try { name = (FileVersionInfo.GetVersionInfo(path.ToString()).FileDescription ?? "").Trim(); } catch (Exception) { }
      return name.Length > 0 ? name : file;
    }

    // Bouton physique : le droit si l'utilisateur a inversé les boutons de la souris. Le bit de
    // poids faible garde un clic plus court que l'écart entre deux appels.
    static bool Clicked() {
      const int SM_SWAPBUTTON = 23, VK_LBUTTON = 1, VK_RBUTTON = 2;
      return GetAsyncKeyState(GetSystemMetrics(SM_SWAPBUTTON) != 0 ? VK_RBUTTON : VK_LBUTTON) != 0;
    }

    // Calque du compagnon (fenêtre jamais active) : sur un clic, Chromium répond à WM_MOUSEACTIVATE
    // « ne pas activer et avaler l'appui » ; seul le relâché arrive. Cette marque lui fait répondre
    // « ne pas activer » sans rien avaler. Elle sert une seule fois : Chromium la retire.
    static string Arm(long hwnd) {
      return Bool(SetProp(new IntPtr(hwnd), "Chrome.IgnoreMouseActivate", new IntPtr(1)));
    }

    // Bulle du compagnon fermée : le clavier revient à la fenêtre d'avant. Cet outil n'est pas au
    // premier plan, Windows refuserait : il se joint un instant à l'entrée de la fenêtre active.
    // Fenêtre fermée, cachée ou réduite : rien (on ne la rouvre pas).
    static string Activate(long handle) {
      var hwnd = new IntPtr(handle);
      if (!IsWindow(hwnd) || !IsWindowVisible(hwnd) || IsIconic(hwnd)) return "false";
      IntPtr foreground = GetForegroundWindow();
      if (foreground == hwnd) return "true";
      uint pid;
      uint other = foreground == IntPtr.Zero ? 0 : GetWindowThreadProcessId(foreground, out pid);
      uint me = GetCurrentThreadId();
      bool attached = other != 0 && other != me && AttachThreadInput(me, other, true);
      try {
        return Bool(SetForegroundWindow(hwnd));
      } finally {
        if (attached) AttachThreadInput(me, other, false);
      }
    }

    // Handle en texte décimal (dépasse la précision des nombres de JavaScript en 64 bits).
    static string Handle(IntPtr hwnd) {
      return hwnd == IntPtr.Zero ? "null" : "\"" + Num(hwnd.ToInt64()) + "\"";
    }

    // Nombres sans la culture de Windows : un signe moins personnalisé rendrait le JSON illisible
    // (fenêtres réduites en -32000).
    static string Num(long value) { return value.ToString(CultureInfo.InvariantCulture); }

    static string Fields(Rect r) {
      return "\"x\":" + Num(r.Left) + ",\"y\":" + Num(r.Top) + ",\"width\":" + Num(r.Right - r.Left) +
        ",\"height\":" + Num(r.Bottom - r.Top);
    }

    static string Bool(bool value) { return value ? "true" : "false"; }

    static string Quote(string text) {
      var sb = new StringBuilder("\"");
      foreach (char c in text) {
        if (c == '"' || c == '\\') sb.Append('\\').Append(c);
        else if (c < ' ') sb.Append("\\u").Append(((int)c).ToString("x4", CultureInfo.InvariantCulture));
        else sb.Append(c);
      }
      return sb.Append('"').ToString();
    }
  }
}
