// Outil natif de la barre des tâches de Photon (src/main/taskbar.ts). Deux exemplaires tournent :
// un pour les événements (« next » attend, il bloquerait les clics), un pour les commandes.
//   watch <pid>  → ok : écoute Windows (SetWinEventHook hors contexte, aucune scrutation) : fenêtre
//                  montrée, cachée, fermée, réduite, renommée, premier plan. Le premier « next » répond tout de suite.
//   next <ms>    → {"fg":…,"windows":[{"h","t","c","x","o","k","p","e","n"}]} dès que la liste change, ou null au bout de <ms>
//   list         → la liste tout de suite (fenêtres visibles et titrées ; le tri fin est fait par src/shared/taskbar.ts)
//   hide <pid> <L,T,R,B,l,t,r,b;…> → cache la barre de Windows sur tous les écrans, puis pose pour chaque
//                  écran (L,T,R,B) sa zone de travail (l,t,r,b). Lance un gardien hors de Photon qui la
//                  rétablit si Photon (<pid>) disparaît (plantage, arrêt forcé, fin de session).
//   show         → rétablit la barre de Windows et sa zone de travail
//   click <hwnd> → réduit la fenêtre si elle est au premier plan, sinon l'active
//   close <hwnd> → demande à la fenêtre de se fermer (comme « Fermer la fenêtre » de Windows)
//   start        → ouvre le menu Démarrer
//   state        → {"hidden":…,"visible":[…]} : barres de Windows visibles (tests)
// Pixels physiques (processus « per-monitor DPI aware »).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace Photon {
  public static class Taskbar {
    [StructLayout(LayoutKind.Sequential)] struct Rect { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] struct MonitorInfo { public int Size; public Rect Monitor; public Rect Work; public int Flags; }
    [StructLayout(LayoutKind.Sequential)] struct Msg { public IntPtr hwnd; public uint message; public IntPtr wParam, lParam; public uint time; public int x, y; }

    delegate bool EnumProc(IntPtr hwnd, IntPtr param);
    delegate void WinEventProc(IntPtr hook, uint ev, IntPtr hwnd, int obj, int child, uint thread, uint time);

    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr context);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc proc, IntPtr param);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, EnumProc proc, IntPtr param);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hwnd, int cmd);
    [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr hwnd, int cmd);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hwnd, uint cmd);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hwnd, uint flags);
    [DllImport("user32.dll")] static extern IntPtr GetLastActivePopup(IntPtr hwnd);
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr hwnd, int index);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out Rect rect);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int w, int h, uint flags);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder name, int max);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int max);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string cls, string title);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr hwnd);
    [DllImport("user32.dll")] static extern void SwitchToThisWindow(IntPtr hwnd, bool altTab);
    [DllImport("user32.dll")] static extern bool AttachThreadInput(uint from, uint to, bool attach);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr hwnd, uint msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr hwnd, uint msg, IntPtr w, IntPtr l, uint flags, uint timeout, out IntPtr result);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromRect(ref Rect rect, uint flags);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint flags);
    [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr monitor, ref MonitorInfo info);
    [DllImport("user32.dll")] static extern bool SystemParametersInfo(uint action, uint param, ref Rect rect, uint flags);
    [DllImport("user32.dll")] static extern IntPtr SetWinEventHook(uint min, uint max, IntPtr module, WinEventProc proc, uint pid, uint thread, uint flags);
    [DllImport("user32.dll")] static extern int GetMessage(out Msg msg, IntPtr hwnd, uint min, uint max);
    [DllImport("user32.dll")] static extern bool TranslateMessage(ref Msg msg);
    [DllImport("user32.dll")] static extern IntPtr DispatchMessage(ref Msg msg);
    [DllImport("user32.dll")] static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int access, bool inherit, uint pid);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr handle, uint ms);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr process, int flags, StringBuilder name, ref int size);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, int attribute, out int value, int size);

    const int GWL_EXSTYLE = -20, DWMWA_CLOAKED = 14, SW_HIDE = 0, SW_SHOWNA = 8, SW_RESTORE = 9;
    const uint GW_OWNER = 4, GA_ROOT = 2, MONITOR_DEFAULTTONULL = 0, MONITOR_DEFAULTTONEAREST = 2;
    const uint WM_SYSCOMMAND = 0x112, WM_SETTINGCHANGE = 0x1A, SC_MINIMIZE = 0xF020;
    const uint SPI_SETWORKAREA = 0x2F, SMTO_ABORTIFHUNG = 2;
    const uint SWP_NOZORDER = 0x4, SWP_NOACTIVATE = 0x10, SWP_NOOWNERZORDER = 0x200, SWP_ASYNCWINDOWPOS = 0x4000;
    const uint EVENT_SYSTEM_FOREGROUND = 3, EVENT_SYSTEM_MINIMIZESTART = 0x16, EVENT_SYSTEM_MINIMIZEEND = 0x17;
    const uint EVENT_OBJECT_DESTROY = 0x8001, EVENT_OBJECT_SHOW = 0x8002, EVENT_OBJECT_HIDE = 0x8003;
    const uint EVENT_OBJECT_NAMECHANGE = 0x800C, EVENT_OBJECT_CLOAKED = 0x8017, EVENT_OBJECT_UNCLOAKED = 0x8018;
    const uint WINEVENT_SKIPOWNPROCESS = 2, KEYEVENTF_KEYUP = 2;
    const byte VK_LWIN = 0x5B;
    const int COALESCE_MS = 60, MAX_REHIDE = 20, REHIDE_WINDOW_MS = 10000;

    static readonly object gate = new object(); // liste des fenêtres (fil des écoutes ↔ commandes)
    static readonly object barGate = new object(); // barre de Windows cachée / rétablie
    static bool dirty, watching, guarding;
    static string lastSent = "";
    static HashSet<IntPtr> seen = new HashSet<IntPtr>();
    static uint photon; // pid de Photon : ses fenêtres ne sont ni listées ni déplacées
    static volatile bool hideWanted;
    static bool guarded; // gardien lancé hors du job de Photon
    static Rect[][] areas = new Rect[0][]; // [écran, zone de travail voulue]
    static int rehides;
    static long rehideSince;
    static readonly Dictionary<uint, string> exes = new Dictionary<uint, string>();
    static readonly Dictionary<string, string> names = new Dictionary<string, string>();
    static WinEventProc onEvent; // gardé : sans référence, le ramasse-miettes libérerait le rappel

    static Taskbar() {
      SetProcessDpiAwarenessContext(new IntPtr(-4)); // PER_MONITOR_AWARE_V2
    }

    public static string Run(string line) {
      try {
        string[] parts = line.Trim().Split(new[] { ' ' }, 3);
        switch (parts[0]) {
          case "watch": photon = uint.Parse(parts[1]); Listen(true); lock (gate) { dirty = true; lastSent = ""; } return "ok";
          case "next": return Next(Math.Max(0, Math.Min(60000, int.Parse(parts[1]))));
          case "list": return List();
          case "hide": return Hide(uint.Parse(parts[1]), parts.Length > 2 ? parts[2] : "");
          case "show": Show(); return "ok";
          case "click": return Click(new IntPtr(long.Parse(parts[1])));
          case "close": { // SC_CLOSE : l'app peut demander d'enregistrer
            IntPtr h = new IntPtr(long.Parse(parts[1]));
            return IsWindow(h) && PostMessage(h, WM_SYSCOMMAND, new IntPtr(0xF060), IntPtr.Zero) ? "ok" : "gone";
          }
          case "start": return StartMenu();
          case "state": return State();
        }
        return "{\"error\":\"commande inconnue\"}";
      } catch (Exception e) {
        return "{\"error\":" + Quote(e.Message) + "}";
      }
    }

    // --- Écoutes ---

    // Fil à part avec sa boucle de messages (obligatoire pour les rappels hors contexte).
    // full : toute la liste (outil des événements) ; sinon seulement le retour de la barre de Windows.
    static void Listen(bool full) {
      lock (gate) {
        if (full ? watching : guarding) return;
        if (full) watching = true; else guarding = true;
      }
      var thread = new Thread(() => {
        onEvent = OnEvent;
        if (full) {
          SetWinEventHook(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND, IntPtr.Zero, onEvent, 0, 0, WINEVENT_SKIPOWNPROCESS);
          SetWinEventHook(EVENT_SYSTEM_MINIMIZESTART, EVENT_SYSTEM_MINIMIZEEND, IntPtr.Zero, onEvent, 0, 0, WINEVENT_SKIPOWNPROCESS);
          SetWinEventHook(EVENT_OBJECT_DESTROY, EVENT_OBJECT_HIDE, IntPtr.Zero, onEvent, 0, 0, WINEVENT_SKIPOWNPROCESS);
          SetWinEventHook(EVENT_OBJECT_NAMECHANGE, EVENT_OBJECT_NAMECHANGE, IntPtr.Zero, onEvent, 0, 0, WINEVENT_SKIPOWNPROCESS);
          SetWinEventHook(EVENT_OBJECT_CLOAKED, EVENT_OBJECT_UNCLOAKED, IntPtr.Zero, onEvent, 0, 0, WINEVENT_SKIPOWNPROCESS);
        } else {
          SetWinEventHook(EVENT_OBJECT_SHOW, EVENT_OBJECT_SHOW, IntPtr.Zero, onEvent, 0, 0, WINEVENT_SKIPOWNPROCESS);
        }
        Msg msg;
        while (GetMessage(out msg, IntPtr.Zero, 0, 0) > 0) { TranslateMessage(ref msg); DispatchMessage(ref msg); }
      }) { IsBackground = true };
      thread.Start();
    }

    static void OnEvent(IntPtr hook, uint ev, IntPtr hwnd, int obj, int child, uint thread, uint time) {
      if (obj != 0 || child != 0 || hwnd == IntPtr.Zero) return;
      // explorer.exe relancé, ou la barre remontrée par Windows : on la recache.
      if (ev == EVENT_OBJECT_SHOW && hideWanted && IsTray(hwnd)) Rehide(hwnd);
      if (!watching) return;
      bool known;
      lock (gate) known = seen.Contains(hwnd);
      bool top = (ev == EVENT_OBJECT_SHOW || ev == EVENT_OBJECT_UNCLOAKED) && GetAncestor(hwnd, GA_ROOT) == hwnd;
      if (ev == EVENT_SYSTEM_FOREGROUND || known || top) {
        lock (gate) { dirty = true; Monitor.PulseAll(gate); }
      }
    }

    // Attend un changement, puis 60 ms de plus (rafale de titres, ouverture d'app) ; une liste
    // identique à la dernière envoyée n'est pas renvoyée.
    static string Next(int wait) {
      long deadline = Environment.TickCount + wait;
      while (true) {
        lock (gate) {
          while (!dirty) {
            int left = (int)(deadline - Environment.TickCount);
            if (left <= 0 || !Monitor.Wait(gate, left)) return "null";
          }
        }
        Thread.Sleep(COALESCE_MS);
        lock (gate) dirty = false;
        string json = List();
        lock (gate) {
          if (json == lastSent) continue;
          lastSent = json;
        }
        return json;
      }
    }

    // --- Fenêtres ---

    static string List() {
      var sb = new StringBuilder("{\"fg\":").Append(GetForegroundWindow().ToInt64()).Append(",\"windows\":[");
      var now = new HashSet<IntPtr>();
      bool first = true;
      EnumWindows((hwnd, _) => {
        if (!IsWindowVisible(hwnd)) return true;
        var title = new StringBuilder(256);
        GetWindowText(hwnd, title, 256);
        if (title.Length == 0) return true;
        now.Add(hwnd);
        var cls = new StringBuilder(128);
        GetClassName(hwnd, cls, 128);
        uint pid;
        GetWindowThreadProcessId(hwnd, out pid);
        int cloaked;
        bool hidden = DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, out cloaked, 4) == 0 && cloaked != 0;
        string exe = ExeOf(pid);
        // App Store : la fenêtre appartient à ApplicationFrameHost, l'app vit dans une fenêtre enfant.
        if (exe.EndsWith("\\ApplicationFrameHost.exe", StringComparison.OrdinalIgnoreCase)) exe = HostedExe(hwnd, pid, exe);
        if (!first) sb.Append(',');
        first = false;
        sb.Append("{\"h\":").Append(hwnd.ToInt64())
          .Append(",\"t\":").Append(Quote(title.ToString()))
          .Append(",\"c\":").Append(Quote(cls.ToString()))
          .Append(",\"x\":").Append(GetWindowLong(hwnd, GWL_EXSTYLE))
          .Append(",\"o\":").Append(GetWindow(hwnd, GW_OWNER) != IntPtr.Zero ? "true" : "false")
          .Append(",\"k\":").Append(hidden ? "true" : "false")
          .Append(",\"p\":").Append(pid)
          .Append(",\"e\":").Append(Quote(exe))
          .Append(",\"n\":").Append(Quote(NameOf(exe)))
          .Append('}');
        return true;
      }, IntPtr.Zero);
      lock (gate) seen = now;
      return sb.Append("]}").ToString();
    }

    static string ExeOf(uint pid) {
      lock (exes) {
        string exe;
        if (exes.TryGetValue(pid, out exe)) return exe;
        exe = "";
        IntPtr process = OpenProcess(0x1000, false, pid); // PROCESS_QUERY_LIMITED_INFORMATION
        if (process != IntPtr.Zero) {
          var name = new StringBuilder(1024);
          int size = name.Capacity;
          if (QueryFullProcessImageName(process, 0, name, ref size)) exe = name.ToString();
          CloseHandle(process);
        }
        if (exes.Count > 500) exes.Clear();
        exes[pid] = exe;
        return exe;
      }
    }

    static string HostedExe(IntPtr hwnd, uint host, string fallback) {
      string found = fallback;
      EnumChildWindows(hwnd, (child, _) => {
        uint pid;
        GetWindowThreadProcessId(child, out pid);
        if (pid == host) return true;
        string exe = ExeOf(pid);
        if (exe.Length > 0) { found = exe; return false; }
        return true;
      }, IntPtr.Zero);
      return found;
    }

    // Nom affiché : description de l'exe (« Google Chrome »), sinon rien (le nom du fichier suffira).
    static string NameOf(string exe) {
      if (exe.Length == 0) return "";
      lock (names) {
        string name;
        if (names.TryGetValue(exe, out name)) return name;
        try { name = (FileVersionInfo.GetVersionInfo(exe).FileDescription ?? "").Trim(); } catch (Exception) { name = ""; }
        names[exe] = name;
        return name;
      }
    }

    // Vrai passage au premier plan : Windows le refuse à un processus qui n'a pas reçu le dernier
    // clic ; rattaché un instant au fil de la fenêtre active, il y a droit (sinon SwitchToThisWindow).
    static string Click(IntPtr hwnd) {
      if (!IsWindow(hwnd)) return "gone";
      if (GetForegroundWindow() == hwnd && !IsIconic(hwnd)) {
        PostMessage(hwnd, WM_SYSCOMMAND, new IntPtr(SC_MINIMIZE), IntPtr.Zero);
        return "minimized";
      }
      IntPtr popup = GetLastActivePopup(hwnd); // boîte de dialogue modale ouverte : elle d'abord
      IntPtr target = popup != IntPtr.Zero && IsWindowVisible(popup) ? popup : hwnd;
      if (IsIconic(hwnd)) ShowWindowAsync(hwnd, SW_RESTORE);
      uint ignored;
      uint front = GetWindowThreadProcessId(GetForegroundWindow(), out ignored), me = GetCurrentThreadId();
      bool attached = front != 0 && front != me && AttachThreadInput(me, front, true);
      try {
        BringWindowToTop(target);
        SetForegroundWindow(target);
      } finally {
        if (attached) AttachThreadInput(me, front, false);
      }
      if (GetForegroundWindow() != target) SwitchToThisWindow(target, true);
      return GetForegroundWindow() == target ? "activated" : "failed";
    }

    // Touche Windows simulée : WM_SYSCOMMAND/SC_TASKLIST vers la barre ouvre la recherche sous
    // Windows 11 (vu en vrai), la touche ouvre bien le menu Démarrer, barre cachée comprise.
    static string StartMenu() {
      keybd_event(VK_LWIN, 0, 0, UIntPtr.Zero);
      keybd_event(VK_LWIN, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
      return "ok";
    }

    // --- Barre de Windows ---

    // Barres de Windows. Pas « PhotonTray » : la zone de notification de Photon (src/main/notifyArea.cs)
    // a la même classe, elle n'est jamais cachée ni remontrée.
    static bool IsTray(IntPtr hwnd) {
      var cls = new StringBuilder(64);
      GetClassName(hwnd, cls, 64);
      string c = cls.ToString();
      if (c != "Shell_TrayWnd" && c != "Shell_SecondaryTrayWnd") return false;
      var title = new StringBuilder(16);
      GetWindowText(hwnd, title, 16);
      return title.ToString() != "PhotonTray";
    }

    static List<IntPtr> Trays() {
      var list = new List<IntPtr>();
      EnumWindows((hwnd, _) => { if (IsTray(hwnd)) list.Add(hwnd); return true; }, IntPtr.Zero);
      return list;
    }

    // Écran : « L,T,R,B,l,t,r,b » (bords de l'écran puis zone de travail voulue).
    static Rect[][] ParseAreas(string text) {
      var list = new List<Rect[]>();
      foreach (string item in text.Split(new[] { ';' }, StringSplitOptions.RemoveEmptyEntries)) {
        string[] n = item.Split(',');
        if (n.Length != 8) continue;
        int[] v = Array.ConvertAll(n, int.Parse);
        list.Add(new[] {
          new Rect { Left = v[0], Top = v[1], Right = v[2], Bottom = v[3] },
          new Rect { Left = v[4], Top = v[5], Right = v[6], Bottom = v[7] }
        });
      }
      return list.ToArray();
    }

    static string Hide(uint pid, string text) {
      photon = pid;
      guarded = Guard(pid);
      Listen(false);
      lock (barGate) {
        areas = ParseAreas(text);
        hideWanted = true;
        foreach (IntPtr tray in Trays()) {
          hiddenTrays.Add(tray);
          ShowWindow(tray, SW_HIDE);
        }
        ApplyAreas();
      }
      return State();
    }

    static void Rehide(IntPtr tray) {
      lock (barGate) {
        if (!hideWanted) return;
        long now = Environment.TickCount;
        if (now - rehideSince > REHIDE_WINDOW_MS) { rehideSince = now; rehides = 0; }
        if (++rehides > MAX_REHIDE) return; // Windows insiste : on ne se bat pas en boucle
        if (!Alive(photon)) return; // Photon parti : c'est au gardien de la rétablir
        hiddenTrays.Add(tray);
        ShowWindow(tray, SW_HIDE);
        ApplyAreas();
      }
    }

    // Zone de travail posée sans prévenir explorer.exe : averti, il recalculerait la sienne avec la
    // barre cachée. Les autres fenêtres sont prévenues, et les fenêtres agrandies recalées.
    static void ApplyAreas() {
      bool changed = false;
      foreach (Rect[] area in areas) {
        Rect monitor = area[0], work = area[1];
        IntPtr handle = MonitorFromRect(ref monitor, MONITOR_DEFAULTTONULL);
        if (handle == IntPtr.Zero) continue;
        var info = new MonitorInfo { Size = Marshal.SizeOf(typeof(MonitorInfo)) };
        if (!GetMonitorInfo(handle, ref info) || Same(info.Work, work)) continue;
        SystemParametersInfo(SPI_SETWORKAREA, 0, ref work, 0);
        changed = true;
      }
      if (!changed) return;
      Refit();
      ThreadPool.QueueUserWorkItem(_ => Notify()); // une app lente ne retarde pas la réponse
    }

    // Barres cachées par cet outil : rétablies même si Windows ne les énumère plus un moment
    // (vu en vrai : la barre principale cachée absente d'EnumWindows quelques secondes).
    static readonly HashSet<IntPtr> hiddenTrays = new HashSet<IntPtr>();

    static List<IntPtr> AllTrays() {
      var all = new HashSet<IntPtr>(Trays());
      all.UnionWith(hiddenTrays);
      IntPtr main = FindWindow("Shell_TrayWnd", "");
      if (main != IntPtr.Zero) all.Add(main);
      return new List<IntPtr>(all);
    }

    static void Show() {
      lock (barGate) {
        bool wasHidden = hideWanted;
        hideWanted = false;
        Rect[][] ours = areas;
        areas = new Rect[0][];
        List<IntPtr> trays = AllTrays();
        if (!wasHidden && trays.TrueForAll(IsWindowVisible)) return; // rien à rétablir : on ne touche à rien
        // Montrée puis vérifiée : 5 essais sur une seconde.
        for (int attempt = 0; attempt < 5; attempt++) {
          bool done = true;
          foreach (IntPtr tray in trays) {
            if (!IsWindow(tray) || IsWindowVisible(tray)) continue;
            ShowWindow(tray, SW_SHOWNA);
            done &= IsWindowVisible(tray);
          }
          if (done) break;
          Thread.Sleep(200);
          trays = AllTrays();
        }
        hiddenTrays.Clear();
        StopGuard();
        // explorer.exe recalcule la zone de travail avec sa barre (et prévient tout le monde).
        IntPtr result;
        IntPtr main = FindWindow("Shell_TrayWnd", "");
        if (main != IntPtr.Zero)
          SendMessageTimeout(main, WM_SETTINGCHANGE, new IntPtr(SPI_SETWORKAREA), IntPtr.Zero, SMTO_ABORTIFHUNG, 1000, out result);
        Thread.Sleep(250);
        // Zone posée par Photon encore là : explorer.exe ne recalcule qu'en voyant sa barre
        // principale réapparaître (vu en vrai) ; on la cache et la remontre un instant.
        if (main != IntPtr.Zero && StillOurs(ours)) {
          ShowWindow(main, SW_HIDE);
          Thread.Sleep(150);
          ShowWindow(main, SW_SHOWNA);
          Thread.Sleep(250);
        }
        Refit(); // explorer.exe a déjà prévenu toutes les fenêtres
      }
    }

    static bool Alive(uint pid) {
      IntPtr process = OpenProcess(0x100000, false, pid); // SYNCHRONIZE
      if (process == IntPtr.Zero) return false;
      bool alive = WaitForSingleObject(process, 0) != 0; // 0 : processus terminé
      CloseHandle(process);
      return alive;
    }

    static bool StillOurs(Rect[][] ours) {
      foreach (Rect[] area in ours) {
        Rect monitor = area[0];
        IntPtr handle = MonitorFromRect(ref monitor, MONITOR_DEFAULTTONULL);
        var info = new MonitorInfo { Size = Marshal.SizeOf(typeof(MonitorInfo)) };
        if (handle != IntPtr.Zero && GetMonitorInfo(handle, ref info) && Same(info.Work, area[1])) return true;
      }
      return false;
    }

    // Fenêtres agrandies : recalées sur la zone de travail de leur écran (même débord du cadre).
    static void Refit() {
      EnumWindows((hwnd, _) => {
        if (!IsWindowVisible(hwnd) || !IsZoomed(hwnd)) return true;
        uint pid;
        GetWindowThreadProcessId(hwnd, out pid);
        if (pid == photon) return true;
        var info = new MonitorInfo { Size = Marshal.SizeOf(typeof(MonitorInfo)) };
        Rect r;
        if (!GetMonitorInfo(MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST), ref info) || !GetWindowRect(hwnd, out r)) return true;
        int inset = Math.Max(0, Math.Min(32, info.Work.Left - r.Left));
        var want = new Rect { Left = info.Work.Left - inset, Top = info.Work.Top - inset, Right = info.Work.Right + inset, Bottom = info.Work.Bottom + inset };
        if (!Same(r, want))
          SetWindowPos(hwnd, IntPtr.Zero, want.Left, want.Top, want.Right - want.Left, want.Bottom - want.Top,
            SWP_NOZORDER | SWP_NOACTIVATE | SWP_NOOWNERZORDER | SWP_ASYNCWINDOWPOS);
        return true;
      }, IntPtr.Zero);
    }

    // WM_SETTINGCHANGE envoyé aux seules fenêtres de Photon : Electron relit ses écrans. Envoyé à
    // tout le monde, des apps du système font recalculer la zone par explorer.exe (barre cachée
    // comprise) ; les autres apps lisent la zone de travail quand elles s'agrandissent.
    // Envoyé, pas posté : Windows refuse de poster ce message.
    static void Notify() {
      EnumWindows((hwnd, _) => {
        uint pid;
        IntPtr result;
        GetWindowThreadProcessId(hwnd, out pid);
        if (pid == photon)
          SendMessageTimeout(hwnd, WM_SETTINGCHANGE, new IntPtr(SPI_SETWORKAREA), IntPtr.Zero, SMTO_ABORTIFHUNG, 200, out result);
        return true;
      }, IntPtr.Zero);
    }

    // Photon disparu (plantage, arrêt forcé, fin de session) : la barre de Windows revient.
    // Cet outil ne peut pas s'en charger : Windows le tue avec Photon (Node range ses enfants dans
    // un « job » détruit avec lui). Un gardien est donc lancé HORS du job (CREATE_BREAKAWAY_FROM_JOB) :
    // il attend la fin de Photon, puis remontre les barres cachées et fait recalculer la zone de
    // travail. Rétablie normalement, la barre n'a plus besoin de lui : il est arrêté.
    const string GUARD = @"
using System; using System.Runtime.InteropServices; using System.Text; using System.Threading;
public static class PhotonGuard {
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport(""user32.dll"")] static extern bool EnumWindows(EnumProc p, IntPtr l);
  [DllImport(""user32.dll"", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport(""user32.dll"", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string c, string t);
  [DllImport(""user32.dll"", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport(""user32.dll"")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport(""user32.dll"")] static extern bool ShowWindow(IntPtr h, int c);
  [DllImport(""kernel32.dll"")] static extern IntPtr OpenProcess(int a, bool i, uint pid);
  [DllImport(""kernel32.dll"")] static extern uint WaitForSingleObject(IntPtr h, uint ms);
  static bool ShowAll() {
    bool hidden = false;
    EnumWindows((h, l) => {
      var s = new StringBuilder(64); GetClassName(h, s, 64); string c = s.ToString();
      var t = new StringBuilder(16); GetWindowText(h, t, 16);
      if ((c == ""Shell_TrayWnd"" || c == ""Shell_SecondaryTrayWnd"") && t.ToString() != ""PhotonTray"" && !IsWindowVisible(h)) { hidden = true; ShowWindow(h, 8); }
      return true;
    }, IntPtr.Zero);
    IntPtr main = FindWindow(""Shell_TrayWnd"", """");
    if (main != IntPtr.Zero && !IsWindowVisible(main)) { hidden = true; ShowWindow(main, 8); }
    return hidden;
  }
  public static void Run(uint pid) {
    IntPtr p = OpenProcess(0x100000, false, pid);
    if (p == IntPtr.Zero) return;
    WaitForSingleObject(p, 0xFFFFFFFF);
    if (!ShowAll()) return;
    for (int i = 0; i < 5 && ShowAll(); i++) Thread.Sleep(200);
    Thread.Sleep(250);
    IntPtr main = FindWindow(""Shell_TrayWnd"", """");
    if (main == IntPtr.Zero) return;
    ShowWindow(main, 0); Thread.Sleep(150); ShowWindow(main, 8);
  }
}";

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct StartupInfo {
      public int cb; public string reserved, desktop, title;
      public int x, y, width, height, xChars, yChars, fill, flags;
      public short show, reserved2; public IntPtr reserved3, stdIn, stdOut, stdErr;
    }
    [StructLayout(LayoutKind.Sequential)] struct ProcessInfo { public IntPtr process, thread; public int pid, tid; }
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool CreateProcess(string app, StringBuilder cmd, IntPtr pa, IntPtr ta, bool inherit, uint flags, IntPtr env, string dir, ref StartupInfo si, out ProcessInfo pi);
    [DllImport("kernel32.dll")] static extern bool TerminateProcess(IntPtr process, uint code);
    const uint CREATE_BREAKAWAY_FROM_JOB = 0x01000000, CREATE_NO_WINDOW = 0x08000000;

    static IntPtr guard = IntPtr.Zero;
    static uint guardedPid;

    static bool Guard(uint pid) {
      lock (barGate) {
        if (guard != IntPtr.Zero && guardedPid == pid) return true;
        string script = "Add-Type -TypeDefinition @'\n" + GUARD + "\n'@\n[PhotonGuard]::Run(" + pid + ")";
        string encoded = Convert.ToBase64String(Encoding.Unicode.GetBytes(script));
        var cmd = new StringBuilder("powershell.exe -NoProfile -NonInteractive -EncodedCommand " + encoded);
        var si = new StartupInfo { cb = Marshal.SizeOf(typeof(StartupInfo)) };
        ProcessInfo pi;
        if (!CreateProcess(null, cmd, IntPtr.Zero, IntPtr.Zero, false, CREATE_BREAKAWAY_FROM_JOB | CREATE_NO_WINDOW, IntPtr.Zero, null, ref si, out pi))
          return false;
        CloseHandle(pi.thread);
        guard = pi.process;
        guardedPid = pid;
        return true;
      }
    }

    static void StopGuard() {
      if (guard == IntPtr.Zero) return;
      TerminateProcess(guard, 0);
      CloseHandle(guard);
      guard = IntPtr.Zero;
    }

    static string State() {
      var sb = new StringBuilder("{\"hidden\":").Append(hideWanted ? "true" : "false")
        .Append(",\"guard\":").Append(guarded && guard != IntPtr.Zero ? "true" : "false").Append(",\"visible\":[");
      List<IntPtr> trays = AllTrays();
      for (int i = 0; i < trays.Count; i++) sb.Append(i > 0 ? "," : "").Append(IsWindowVisible(trays[i]) ? "true" : "false");
      return sb.Append("]}").ToString();
    }

    static bool Same(Rect a, Rect b) {
      return a.Left == b.Left && a.Top == b.Top && a.Right == b.Right && a.Bottom == b.Bottom;
    }

    static string Quote(string text) {
      var sb = new StringBuilder("\"");
      foreach (char c in text) {
        if (c == '"' || c == '\\') sb.Append('\\').Append(c);
        else if (c < ' ') sb.AppendFormat("\\u{0:x4}", (int)c);
        else sb.Append(c);
      }
      return sb.Append('"').ToString();
    }
  }
}
