// Zone de notification de Photon (src/main/notifyArea.ts), quand sa barre remplace celle de Windows.
// Comme RetroBar ou Cairo : une fenêtre invisible de classe « Shell_TrayWnd », placée devant celle
// d'explorer.exe, reçoit les icônes que les apps déclarent (Shell_NotifyIcon → WM_COPYDATA) et
// retransmet chaque message à explorer.exe : la barre de Windows reste à jour, rien n'est perdu.
//   watch       → ok : crée la fenêtre, puis demande aux apps de redéclarer leurs icônes (TaskbarCreated)
//   next <ms>   → [{"id","tip","icon","hidden","owner","uid","cb","v"}] dès que la liste change, ou
//                 null au bout de <ms>. icon : 32×32 BGRA prémultiplié en base64 (src/main/notifyArea.ts en
//                 fait une image) ; owner, uid, cb, v : de quoi joindre l'app pour un clic.
//   click <owner> <uid> <cb> <v> <left|right|double> → transmet le clic à l'app, comme la zone de
//                 Windows. Sans état : un second outil clique pendant que le premier attend « next ».
// Sa fenêtre s'appelle « PhotonTray » : src/main/taskbar.cs l'ignore (jamais cachée ni remontrée).
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace Photon.NotifyArea {
  public static class NotifyArea {
    [StructLayout(LayoutKind.Sequential)] struct Msg { public IntPtr hwnd; public uint message; public IntPtr wParam, lParam; public uint time; public int x, y; }
    [StructLayout(LayoutKind.Sequential)] struct Point { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)] struct CopyData { public IntPtr dwData; public int cbData; public IntPtr lpData; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct WndClassEx {
      public int cbSize; public uint style; public WndProc lpfnWndProc; public int cbClsExtra, cbWndExtra;
      public IntPtr hInstance, hIcon, hCursor, hbrBackground; public string lpszMenuName, lpszClassName; public IntPtr hIconSm;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct BitmapInfoHeader {
      public int biSize, biWidth, biHeight; public short biPlanes, biBitCount;
      public int biCompression, biSizeImage, biXPelsPerMeter, biYPelsPerMeter, biClrUsed, biClrImportant;
    }

    delegate IntPtr WndProc(IntPtr hwnd, uint msg, IntPtr w, IntPtr l);

    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr context);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern ushort RegisterClassEx(ref WndClassEx cls);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateWindowEx(uint exStyle, string cls, string title, uint style, int x, int y, int w, int h, IntPtr parent, IntPtr menu, IntPtr inst, IntPtr param);
    [DllImport("user32.dll")] static extern IntPtr DefWindowProc(IntPtr hwnd, uint msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string cls, string title);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern uint RegisterWindowMessage(string name);
    [DllImport("user32.dll")] static extern bool ChangeWindowMessageFilterEx(IntPtr hwnd, uint msg, uint action, IntPtr info);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int w, int h, uint flags);
    [DllImport("user32.dll")] static extern IntPtr SetTimer(IntPtr hwnd, IntPtr id, uint ms, IntPtr proc);
    [DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr hwnd, uint msg, IntPtr w, IntPtr l, uint flags, uint timeout, out IntPtr result);
    [DllImport("user32.dll")] static extern bool SendNotifyMessage(IntPtr hwnd, uint msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr hwnd, uint msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern int GetMessage(out Msg msg, IntPtr hwnd, uint min, uint max);
    [DllImport("user32.dll")] static extern bool TranslateMessage(ref Msg msg);
    [DllImport("user32.dll")] static extern IntPtr DispatchMessage(ref Msg msg);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out Point p);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll")] static extern bool AttachThreadInput(uint from, uint to, bool attach);
    [DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(uint pid);
    [DllImport("user32.dll")] static extern bool DrawIconEx(IntPtr dc, int x, int y, IntPtr icon, int w, int h, uint step, IntPtr brush, uint flags);
    [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
    [DllImport("gdi32.dll")] static extern IntPtr CreateDIBSection(IntPtr dc, ref BitmapInfoHeader info, uint usage, out IntPtr bits, IntPtr section, uint offset);
    [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr dc, IntPtr obj);
    [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr obj);
    [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string name);

    const uint WM_COPYDATA = 0x4A, WM_TIMER = 0x113, WM_USER = 0x400, WS_POPUP = 0x80000000;
    const uint WS_EX_TOOLWINDOW = 0x80, WS_EX_TOPMOST = 0x8, MSGFLT_ALLOW = 1, SMTO_ABORTIFHUNG = 2;
    const uint SWP_NOSIZE = 0x1, SWP_NOMOVE = 0x2, SWP_NOACTIVATE = 0x10, DI_NORMAL = 3;
    const uint NIM_ADD = 0, NIM_MODIFY = 1, NIM_DELETE = 2, NIM_SETVERSION = 4;
    const uint NIF_MESSAGE = 1, NIF_ICON = 2, NIF_TIP = 4, NIF_STATE = 8, NIF_GUID = 0x20, NIS_HIDDEN = 1;
    const uint WM_LBUTTONDOWN = 0x201, WM_LBUTTONUP = 0x202, WM_LBUTTONDBLCLK = 0x203;
    const uint WM_RBUTTONDOWN = 0x204, WM_RBUTTONUP = 0x205, WM_CONTEXTMENU = 0x7B, NIN_SELECT = 0x400;
    const int SIZE = 32; // px de l'icône envoyée
    const int COALESCE_MS = 80, TOPMOST_MS = 2000;
    static readonly IntPtr HWND_TOPMOST = new IntPtr(-1), HWND_BROADCAST = new IntPtr(0xFFFF);

    class Icon {
      public IntPtr owner; public uint uid, callback, version; public string tip = "", pixels = ""; public bool hidden;
    }

    static readonly object gate = new object();
    static readonly Dictionary<string, Icon> icons = new Dictionary<string, Icon>();
    static readonly List<string> order = new List<string>(); // ordre d'arrivée
    static bool dirty;
    static string lastSent = "";
    static IntPtr window = IntPtr.Zero;
    static readonly uint taskbarCreated = RegisterWindowMessage("TaskbarCreated");
    static WndProc proc; // gardé : sans référence, le ramasse-miettes libérerait le rappel

    static NotifyArea() {
      SetProcessDpiAwarenessContext(new IntPtr(-4)); // PER_MONITOR_AWARE_V2
    }

    public static string Run(string line) {
      try {
        string[] parts = line.Trim().Split(' ');
        switch (parts[0]) {
          case "watch": return Watch();
          case "next": return Next(Math.Max(0, Math.Min(60000, int.Parse(parts[1]))));
          case "click":
            return Click(new IntPtr(long.Parse(parts[1])), uint.Parse(parts[2]), uint.Parse(parts[3]),
              uint.Parse(parts[4]), parts.Length > 5 ? parts[5] : "left");
        }
        return "{\"error\":\"commande inconnue\"}";
      } catch (Exception e) {
        return "{\"error\":" + Quote(e.Message) + "}";
      }
    }

    // --- Fenêtre ---

    static string Watch() {
      if (window != IntPtr.Zero) return "ok";
      var ready = new ManualResetEvent(false);
      var thread = new Thread(() => {
        proc = Receive;
        var cls = new WndClassEx {
          cbSize = Marshal.SizeOf(typeof(WndClassEx)), lpfnWndProc = proc,
          hInstance = GetModuleHandle(null), lpszClassName = "Shell_TrayWnd"
        };
        RegisterClassEx(ref cls);
        IntPtr hwnd = CreateWindowEx(WS_EX_TOOLWINDOW | WS_EX_TOPMOST, "Shell_TrayWnd", "PhotonTray", WS_POPUP,
          0, 0, 0, 0, IntPtr.Zero, IntPtr.Zero, cls.hInstance, IntPtr.Zero);
        // Apps lancées en administrateur : leurs messages passent aussi (comme chez explorer.exe).
        ChangeWindowMessageFilterEx(hwnd, WM_COPYDATA, MSGFLT_ALLOW, IntPtr.Zero);
        Raise(hwnd);
        SetTimer(hwnd, new IntPtr(1), TOPMOST_MS, IntPtr.Zero);
        window = hwnd;
        ready.Set();
        Msg msg;
        while (GetMessage(out msg, IntPtr.Zero, 0, 0) > 0) { TranslateMessage(ref msg); DispatchMessage(ref msg); }
      });
      thread.IsBackground = true; // l'outil se ferme avec Photon, sans attendre ce fil
      thread.SetApartmentState(ApartmentState.STA);
      thread.Start();
      ready.WaitOne(5000);
      if (window == IntPtr.Zero) return "{\"error\":\"fenêtre impossible à créer\"}";
      // Comme au redémarrage d'explorer.exe : chaque app redéclare ses icônes, chez nous d'abord.
      SendNotifyMessage(HWND_BROADCAST, taskbarCreated, IntPtr.Zero, IntPtr.Zero);
      return "ok";
    }

    // Shell_NotifyIcon cherche la première « Shell_TrayWnd » : la nôtre reste devant celle de
    // Windows (qui repasse devant quand elle se montre, d'où le minuteur).
    static void Raise(IntPtr hwnd) {
      SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
    }

    static IntPtr Receive(IntPtr hwnd, uint msg, IntPtr w, IntPtr l) {
      if (msg == WM_TIMER) { Raise(hwnd); return IntPtr.Zero; }
      if (msg == taskbarCreated) return IntPtr.Zero; // notre propre annonce : pas pour explorer.exe
      if (msg != WM_COPYDATA && msg < WM_USER) return DefWindowProc(hwnd, msg, w, l);
      if (msg == WM_COPYDATA) {
        try { Read(l); } catch { } // message abîmé : seulement transmis
      }
      // Tout le reste (barres d'apps, position des icônes…) : explorer.exe répond, comme avant.
      IntPtr explorer = FindWindow("Shell_TrayWnd", "");
      IntPtr result = IntPtr.Zero;
      if (explorer != IntPtr.Zero) SendMessageTimeout(explorer, msg, w, l, SMTO_ABORTIFHUNG, 1000, out result);
      else if (msg == WM_COPYDATA) result = new IntPtr(1);
      return result;
    }

    // SHELLTRAYDATA : signature, commande NIM_*, puis NOTIFYICONDATA aux handles 32 bits.
    static void Read(IntPtr l) {
      var data = (CopyData)Marshal.PtrToStructure(l, typeof(CopyData));
      if (data.dwData.ToInt64() != 1 || data.cbData < 8 + 24) return;
      IntPtr p = data.lpData;
      uint command = (uint)Marshal.ReadInt32(p, 4);
      IntPtr nid = p + 8;
      int size = data.cbData - 8;
      IntPtr owner = new IntPtr(Marshal.ReadInt32(nid, 4));
      uint uid = (uint)Marshal.ReadInt32(nid, 8);
      uint flags = (uint)Marshal.ReadInt32(nid, 12);
      string key = (flags & NIF_GUID) != 0 && size >= 952
        ? new Guid(Bytes(nid + 936, 16)).ToString()
        : owner.ToInt64() + ":" + uid;
      lock (gate) {
        Icon icon;
        icons.TryGetValue(key, out icon);
        if (command == NIM_DELETE) {
          if (icon != null) { icons.Remove(key); order.Remove(key); dirty = true; Monitor.PulseAll(gate); }
          return;
        }
        if (command != NIM_ADD && command != NIM_MODIFY && command != NIM_SETVERSION) return;
        if (icon == null) { // MODIFY d'une icône déclarée avant nous : ajoutée aussi
          icon = new Icon();
          icons[key] = icon;
          order.Add(key);
        }
        icon.owner = owner;
        icon.uid = uid;
        if (command == NIM_SETVERSION && size >= 804) icon.version = (uint)Marshal.ReadInt32(nid, 800);
        if ((flags & NIF_MESSAGE) != 0) icon.callback = (uint)Marshal.ReadInt32(nid, 16);
        if ((flags & NIF_ICON) != 0) icon.pixels = Pixels(new IntPtr(Marshal.ReadInt32(nid, 20)));
        if ((flags & NIF_TIP) != 0) icon.tip = Marshal.PtrToStringUni(nid + 24, size >= 280 ? 128 : 64).Split('\0')[0];
        if ((flags & NIF_STATE) != 0 && size >= 288) {
          uint state = (uint)Marshal.ReadInt32(nid, 280), mask = (uint)Marshal.ReadInt32(nid, 284);
          if ((mask & NIS_HIDDEN) != 0) icon.hidden = (state & NIS_HIDDEN) != 0;
        }
        dirty = true;
        Monitor.PulseAll(gate);
      }
    }

    static byte[] Bytes(IntPtr p, int n) {
      var b = new byte[n];
      Marshal.Copy(p, b, 0, n);
      return b;
    }

    // Icône dessinée sur noir puis sur blanc : l'écart donne la transparence, même pour les
    // vieilles icônes à masque. Résultat : BGRA prémultiplié (couleur sur noir = couleur × alpha).
    static string Pixels(IntPtr hicon) {
      if (hicon == IntPtr.Zero) return "";
      byte[] black = Draw(hicon, 0x00), white = Draw(hicon, 0xFF);
      if (black == null || white == null) return "";
      for (int i = 0; i < black.Length; i += 4) {
        int alpha = 255 - (white[i + 1] - black[i + 1]); // vert : canal le plus fiable
        black[i + 3] = (byte)Math.Max(0, Math.Min(255, alpha));
      }
      return Convert.ToBase64String(black);
    }

    static byte[] Draw(IntPtr hicon, byte background) {
      var info = new BitmapInfoHeader {
        biSize = Marshal.SizeOf(typeof(BitmapInfoHeader)), biWidth = SIZE, biHeight = -SIZE, // de haut en bas
        biPlanes = 1, biBitCount = 32
      };
      IntPtr dc = CreateCompatibleDC(IntPtr.Zero), bits;
      IntPtr bitmap = CreateDIBSection(dc, ref info, 0, out bits, IntPtr.Zero, 0);
      if (bitmap == IntPtr.Zero) { DeleteDC(dc); return null; }
      IntPtr old = SelectObject(dc, bitmap);
      var pixels = new byte[SIZE * SIZE * 4];
      for (int i = 0; i < pixels.Length; i++) pixels[i] = background;
      Marshal.Copy(pixels, 0, bits, pixels.Length);
      bool ok = DrawIconEx(dc, 0, 0, hicon, SIZE, SIZE, 0, IntPtr.Zero, DI_NORMAL);
      Marshal.Copy(bits, pixels, 0, pixels.Length);
      SelectObject(dc, old);
      DeleteObject(bitmap);
      DeleteDC(dc);
      return ok ? pixels : null;
    }

    // --- Liste ---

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
        string json;
        lock (gate) { dirty = false; json = List(); }
        if (json == lastSent) continue;
        lastSent = json;
        return json;
      }
    }

    // Appelé sous `gate`. Une app fermée sans retirer son icône : retirée ici.
    static string List() {
      order.RemoveAll(key => {
        if (IsWindow(icons[key].owner)) return false;
        icons.Remove(key);
        return true;
      });
      var sb = new StringBuilder("[");
      foreach (string key in order) {
        Icon icon = icons[key];
        if (sb.Length > 1) sb.Append(',');
        sb.Append("{\"id\":").Append(Quote(key))
          .Append(",\"tip\":").Append(Quote(icon.tip))
          .Append(",\"icon\":").Append(Quote(icon.pixels))
          .Append(",\"hidden\":").Append(icon.hidden ? "true" : "false")
          .Append(",\"owner\":").Append(icon.owner.ToInt64()).Append(",\"uid\":").Append(icon.uid)
          .Append(",\"cb\":").Append(icon.callback).Append(",\"v\":").Append(icon.version).Append('}');
      }
      return sb.Append(']').ToString();
    }

    // --- Clic ---

    // Comme la zone de Windows : l'app reçoit ses messages de souris (version 4 : position du
    // pointeur dans wParam, puis NIN_SELECT ou WM_CONTEXTMENU), et a le droit de passer devant
    // pour ouvrir son menu.
    static string Click(IntPtr owner, uint uid, uint callback, uint version, string button) {
      if (callback == 0 || !IsWindow(owner)) return "gone";
      Point p;
      GetCursorPos(out p);
      uint pid;
      GetWindowThreadProcessId(owner, out pid);
      uint ignored;
      uint front = GetWindowThreadProcessId(GetForegroundWindow(), out ignored), me = GetCurrentThreadId();
      bool attached = front != 0 && front != me && AttachThreadInput(me, front, true);
      try {
        AllowSetForegroundWindow(pid);
        SetForegroundWindow(owner);
      } finally {
        if (attached) AttachThreadInput(me, front, false);
      }
      uint[] messages = button == "right" ? new[] { WM_RBUTTONDOWN, WM_RBUTTONUP, WM_CONTEXTMENU }
        : button == "double" ? new[] { WM_LBUTTONDBLCLK, WM_LBUTTONUP }
        : new[] { WM_LBUTTONDOWN, WM_LBUTTONUP, NIN_SELECT };
      foreach (uint m in messages) {
        if (version < 4 && (m == WM_CONTEXTMENU || m == NIN_SELECT)) continue;
        IntPtr w = version >= 4 ? new IntPtr((p.X & 0xFFFF) | ((p.Y & 0xFFFF) << 16)) : new IntPtr(uid);
        IntPtr l = version >= 4 ? new IntPtr((m & 0xFFFF) | ((uid & 0xFFFF) << 16)) : new IntPtr(m);
        PostMessage(owner, callback, w, l);
      }
      return "ok";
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
