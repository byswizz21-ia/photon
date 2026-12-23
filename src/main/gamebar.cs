// Outil natif de la barre de jeu (src/main/gamebar.ts). Une commande par ligne, une réponse par ligne :
//   win <hwnd>          → la même chose pour une fenêtre donnée (diagnostic, tests)
//   fg <pid de Photon>  → {"pid":…,"exe":"jeu.exe","fullscreen":true,"x":…,"y":…} : fenêtre au
//                         premier plan, plein écran ou non, centre de son écran (pixels physiques)
//   gpu                 → charge GPU en % (compteurs « GPU Engine », comme le Gestionnaire des
//                         tâches : moteur le plus occupé), ou « none »
//   fps start           → ok | denied (droits : admin ou groupe « Utilisateurs du journal de
//                         performances ») | error <code>
//   fps stop            → ok
//   frames <pid>        → « 12.5 29.1 … » : âge (ms) des images présentées par ce processus
//                         pendant les 2 dernières secondes, « » si aucune, off si pas de session
// Images : session ETW temps réel, comme PresentMon. Événements Present de DXGI et D3D9 (appel
// de l'app), sinon Present_Info de DxgKrnl (OpenGL, Vulkan…), jamais les deux pour un même
// processus (sinon chaque image compterait double).
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace Photon.GameBar {
  public static class GameBar {
    // --- Premier plan ---
    [StructLayout(LayoutKind.Sequential)] struct Rect { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)]
    struct MonitorInfo { public int Size; public Rect Monitor; public Rect Work; public int Flags; }

    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out Rect rect);
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr hwnd, int index);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder name, int max);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr hwnd, int flags);
    [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr monitor, ref MonitorInfo info);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr context);
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    static extern bool QueryFullProcessImageName(IntPtr process, uint flags, StringBuilder name, ref uint size);

    const int GWL_STYLE = -16;
    const int WS_CAPTION = 0x00C00000;
    // Bureau et barres des tâches couvrent l'écran sans être des apps en plein écran (comme screens.cs).
    static readonly string[] Shell = { "Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd" };

    static GameBar() {
      SetProcessDpiAwarenessContext(new IntPtr(-4)); // pixels physiques (PER_MONITOR_AWARE_V2)
      AppDomain.CurrentDomain.ProcessExit += (s, e) => StopTrace(); // Photon fermé : session ETW arrêtée
      // Photon tué ou figé (ProcessExit ne passe pas toujours) : plus de commande depuis 5 s, la
      // session est arrêtée, sinon elle survivrait jusqu'au redémarrage du PC.
      watchdog = new Timer(_ => {
        if (running && Environment.TickCount - lastCommand > 5000) StopTrace();
      }, null, 2000, 2000);
    }

    static string Exe(uint pid) {
      IntPtr process = OpenProcess(0x1000, false, pid); // QUERY_LIMITED : marche aussi sur un jeu admin
      if (process == IntPtr.Zero) return "";
      try {
        var name = new StringBuilder(1024);
        uint size = 1024;
        if (!QueryFullProcessImageName(process, 0, name, ref size)) return "";
        string path = name.ToString();
        return path.Substring(path.LastIndexOf('\\') + 1).ToLowerInvariant();
      } finally { CloseHandle(process); }
    }

    // Plein écran (exclusif, sans bordure ou fenêtré agrandi sans barre de titre) : la fenêtre
    // couvre tout son écran. Une fenêtre agrandie normale déborde aussi de l'écran quand la barre
    // des tâches se masque : on l'écarte grâce à sa barre de titre.
    static string Describe(IntPtr hwnd, uint photon) {
      uint pid;
      if (hwnd == IntPtr.Zero || GetWindowThreadProcessId(hwnd, out pid) == 0 || pid == photon) return "null";
      var cls = new StringBuilder(256);
      GetClassName(hwnd, cls, 256);
      bool shell = Array.IndexOf(Shell, cls.ToString()) >= 0;
      IntPtr monitor = MonitorFromWindow(hwnd, 2); // MONITOR_DEFAULTTONEAREST
      var info = new MonitorInfo { Size = Marshal.SizeOf(typeof(MonitorInfo)) };
      if (!GetMonitorInfo(monitor, ref info)) return "null";
      Rect m = info.Monitor, r;
      bool full = false;
      if (!shell && !IsIconic(hwnd) && GetWindowRect(hwnd, out r)) {
        bool covers = r.Left <= m.Left && r.Top <= m.Top && r.Right >= m.Right && r.Bottom >= m.Bottom;
        bool framed = IsZoomed(hwnd) && (GetWindowLong(hwnd, GWL_STYLE) & WS_CAPTION) == WS_CAPTION;
        full = covers && !framed;
      }
      return "{\"pid\":" + pid + ",\"exe\":\"" + Exe(pid).Replace("\\", "").Replace("\"", "") +
        "\",\"fullscreen\":" + (full ? "true" : "false") +
        ",\"x\":" + (m.Left + m.Right) / 2 + ",\"y\":" + (m.Top + m.Bottom) / 2 + "}";
    }

    // --- Charge GPU (PDH, sans droits) ---
    [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern uint PdhOpenQuery(string source, IntPtr user, out IntPtr query);
    [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern uint PdhAddEnglishCounter(IntPtr query, string path, IntPtr user, out IntPtr counter);
    [DllImport("pdh.dll")] static extern uint PdhCollectQueryData(IntPtr query);
    [DllImport("pdh.dll", CharSet = CharSet.Unicode)]
    static extern uint PdhGetFormattedCounterArray(IntPtr counter, uint format, ref uint size, out uint count, IntPtr items);

    static IntPtr gpuQuery = IntPtr.Zero, gpuCounter = IntPtr.Zero;

    // Instances « pid_1234_luid_0x…_phys_0_eng_3_engtype_3D » : somme par moteur (tous processus),
    // puis le moteur le plus occupé. 1re lecture : rien (un taux demande deux mesures).
    static string Gpu() {
      if (gpuQuery == IntPtr.Zero) {
        if (PdhOpenQuery(null, IntPtr.Zero, out gpuQuery) != 0) return "none";
        if (PdhAddEnglishCounter(gpuQuery, "\\GPU Engine(*)\\Utilization Percentage", IntPtr.Zero, out gpuCounter) != 0) return "none";
        PdhCollectQueryData(gpuQuery);
        return "none";
      }
      if (PdhCollectQueryData(gpuQuery) != 0) return "none";
      uint size = 0, count;
      PdhGetFormattedCounterArray(gpuCounter, 0x200, ref size, out count, IntPtr.Zero); // PDH_FMT_DOUBLE
      if (size == 0) return "none";
      IntPtr buffer = Marshal.AllocHGlobal((int)size);
      try {
        if (PdhGetFormattedCounterArray(gpuCounter, 0x200, ref size, out count, buffer) != 0) return "none";
        var engines = new Dictionary<string, double>();
        int step = IntPtr.Size == 8 ? 24 : 16; // PDH_FMT_COUNTERVALUE_ITEM_W
        for (int i = 0; i < count; i++) {
          IntPtr item = buffer + i * step;
          string name = Marshal.PtrToStringUni(Marshal.ReadIntPtr(item));
          int status = Marshal.ReadInt32(item, IntPtr.Size);
          if (status != 0 && status != 1) continue; // PDH_CSTATUS_VALID_DATA / NEW_DATA
          double value = BitConverter.Int64BitsToDouble(Marshal.ReadInt64(item, IntPtr.Size + 8));
          int at = name == null ? -1 : name.IndexOf("_luid_");
          if (at < 0) continue;
          string engine = name.Substring(at);
          double sum;
          engines.TryGetValue(engine, out sum);
          engines[engine] = sum + value;
        }
        double max = 0;
        foreach (double v in engines.Values) max = Math.Max(max, v);
        return Math.Min(100, max).ToString("0.0", CultureInfo.InvariantCulture);
      } finally { Marshal.FreeHGlobal(buffer); }
    }

    // --- Images par seconde (ETW) ---
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode)] static extern uint StartTrace(out ulong handle, string name, IntPtr properties);
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode)] static extern uint ControlTrace(ulong handle, string name, IntPtr properties, uint code);
    [DllImport("advapi32.dll")]
    static extern uint EnableTraceEx2(ulong handle, ref Guid provider, uint control, byte level, ulong any, ulong all, uint timeout, IntPtr parameters);
    [DllImport("advapi32.dll", EntryPoint = "OpenTraceW")] static extern ulong OpenTrace(IntPtr logfile);
    [DllImport("advapi32.dll")] static extern uint ProcessTrace(ulong[] handles, uint count, IntPtr start, IntPtr end);
    [DllImport("advapi32.dll")] static extern uint CloseTrace(ulong handle);

    delegate void RecordCallback(IntPtr record);

    const string SESSION = "PhotonGameBar";
    static readonly Guid DXGI = new Guid("CA11C036-0102-4A2D-A6AD-F03CFED5D3C9");
    static readonly Guid D3D9 = new Guid("783ACA0A-790E-4D7F-8451-AA850511C6B9");
    static readonly Guid DXGKRNL = new Guid("802EC45A-1E99-4B83-9920-87C98277BA9D");
    const int PROPS_SIZE = 120 + 2 * 1024; // EVENT_TRACE_PROPERTIES (64 bits) + nom de la session
    const int LOGFILE_SIZE = 448; // EVENT_TRACE_LOGFILEW (64 bits)
    const double KEEP_MS = 2000;

    // Images d'un processus : par chaîne d'échange (DWM en a une par écran, un jeu une seule).
    class Frames {
      public readonly Dictionary<long, Queue<double>> Runtime = new Dictionary<long, Queue<double>>(); // DXGI, D3D9
      public readonly Queue<double> Kernel = new Queue<double>(); // DxgKrnl
      public double Last;
    }

    static readonly object gate = new object();
    static Timer watchdog;
    static volatile int lastCommand = Environment.TickCount;
    static readonly Dictionary<uint, Frames> frames = new Dictionary<uint, Frames>();
    static readonly RecordCallback callback = OnRecord; // gardé vivant : appelé par Windows
    static ulong session, trace;
    static bool running;

    static IntPtr Properties() {
      IntPtr p = Marshal.AllocHGlobal(PROPS_SIZE);
      for (int i = 0; i < PROPS_SIZE; i++) Marshal.WriteByte(p, i, 0);
      Marshal.WriteInt32(p, 0, PROPS_SIZE); // Wnode.BufferSize
      Marshal.WriteInt32(p, 40, 1); // Wnode.ClientContext : QPC, rendu en heure système à la lecture
      Marshal.WriteInt32(p, 44, 0x00020000); // Wnode.Flags : WNODE_FLAG_TRACED_GUID
      Marshal.WriteInt32(p, 64, 0x100); // LogFileMode : EVENT_TRACE_REAL_TIME_MODE
      Marshal.WriteInt32(p, 68, 1); // FlushTimer : 1 s
      Marshal.WriteInt32(p, 116, 120); // LoggerNameOffset
      return p;
    }

    static void StopTrace() {
      IntPtr p = Properties();
      try { ControlTrace(0, SESSION, p, 1); } finally { Marshal.FreeHGlobal(p); } // EVENT_TRACE_CONTROL_STOP
      lock (gate) {
        if (trace != 0) CloseTrace(trace);
        trace = 0;
        session = 0;
        running = false;
        frames.Clear();
      }
    }

    static string StartFps() {
      if (running) return "ok";
      if (IntPtr.Size != 8) return "error 32bits";
      IntPtr p = Properties();
      uint status;
      try {
        status = StartTrace(out session, SESSION, p);
        if (status == 183) { // ERROR_ALREADY_EXISTS : session laissée par un Photon planté
          StopTrace();
          Marshal.FreeHGlobal(p);
          p = Properties();
          status = StartTrace(out session, SESSION, p);
        }
      } finally { Marshal.FreeHGlobal(p); }
      if (status == 5) return "denied"; // ERROR_ACCESS_DENIED
      if (status != 0) return "error " + status;
      Guid dxgi = DXGI, d3d9 = D3D9, kernel = DXGKRNL;
      EnableTraceEx2(session, ref dxgi, 1, 4, 0, 0, 0, IntPtr.Zero);
      EnableTraceEx2(session, ref d3d9, 1, 4, 0, 0, 0, IntPtr.Zero);
      EnableTraceEx2(session, ref kernel, 1, 4, 0x8000000, 0, 0, IntPtr.Zero); // mot-clé Present

      IntPtr log = Marshal.AllocHGlobal(LOGFILE_SIZE);
      for (int i = 0; i < LOGFILE_SIZE; i++) Marshal.WriteByte(log, i, 0);
      IntPtr name = Marshal.StringToHGlobalUni(SESSION);
      Marshal.WriteIntPtr(log, 8, name); // LoggerName
      Marshal.WriteInt32(log, 28, 0x10000100); // PROCESS_TRACE_MODE_EVENT_RECORD | REAL_TIME
      Marshal.WriteIntPtr(log, 424, Marshal.GetFunctionPointerForDelegate(callback)); // EventRecordCallback
      ulong handle = OpenTrace(log);
      Marshal.FreeHGlobal(log);
      Marshal.FreeHGlobal(name);
      if (handle == ulong.MaxValue || handle == 0xFFFFFFFF) {
        StopTrace();
        return "error opentrace";
      }
      lock (gate) { trace = handle; running = true; }
      var thread = new Thread(() => ProcessTrace(new[] { handle }, 1, IntPtr.Zero, IntPtr.Zero)); // jusqu'à l'arrêt
      thread.IsBackground = true;
      thread.Start();
      return "ok";
    }

    static double NowMs() { return DateTime.UtcNow.ToFileTimeUtc() / 10000.0; }

    static void Push(Queue<double> q, double at) {
      q.Enqueue(at);
      while (q.Count > 0 && q.Peek() < at - KEEP_MS) q.Dequeue();
      while (q.Count > 4000) q.Dequeue(); // plafond : 2 s à 2 000 images/s
    }

    static void OnRecord(IntPtr record) {
      // EVENT_HEADER : ProcessId à 12, TimeStamp à 16 (FILETIME), ProviderId à 24, Id à 40 ;
      // EVENT_RECORD.UserData à 96 : 1er champ = adresse de la chaîne d'échange (DXGI, D3D9).
      int provider = Marshal.ReadInt32(record, 24);
      ushort id = (ushort)Marshal.ReadInt16(record, 40);
      bool runtime;
      if (provider == unchecked((int)0xCA11C036) && id == 42) runtime = true; // DXGI Present_Start
      else if (provider == 0x783ACA0A && id == 1) runtime = true; // D3D9 Present_Start
      else if (provider == unchecked((int)0x802EC45A) && id == 184) runtime = false; // DxgKrnl Present_Info
      else return;
      uint pid = (uint)Marshal.ReadInt32(record, 12);
      double at = Marshal.ReadInt64(record, 16) / 10000.0;
      long chain = 0;
      IntPtr data = Marshal.ReadIntPtr(record, 96);
      if (runtime && data != IntPtr.Zero && Marshal.ReadInt16(record, 86) >= 8) chain = Marshal.ReadInt64(data);
      lock (gate) {
        if (!running) return;
        Frames f;
        if (!frames.TryGetValue(pid, out f)) frames[pid] = f = new Frames();
        f.Last = at;
        if (!runtime) { Push(f.Kernel, at); return; }
        Queue<double> q;
        if (!f.Runtime.TryGetValue(chain, out q)) f.Runtime[chain] = q = new Queue<double>();
        Push(q, at);
      }
    }

    // Âges (ms) des images récentes du processus : chaîne d'échange la plus active, sinon DxgKrnl.
    static string Read(uint pid) {
      double now = NowMs();
      var b = new StringBuilder();
      lock (gate) {
        if (!running) return "off";
        var gone = new List<uint>();
        foreach (var pair in frames) if (pair.Value.Last < now - 5000) gone.Add(pair.Key);
        foreach (uint key in gone) frames.Remove(key); // processus fermés
        Frames f;
        if (!frames.TryGetValue(pid, out f)) return "";
        Queue<double> best = f.Kernel;
        foreach (var q in f.Runtime.Values) if (best == f.Kernel || q.Count > best.Count) best = q;
        foreach (double t in best) {
          if (t < now - KEEP_MS) continue;
          if (b.Length > 0) b.Append(' ');
          b.Append(Math.Max(0, now - t).ToString("0.0", CultureInfo.InvariantCulture));
        }
      }
      return b.ToString();
    }

    public static string Run(string line) {
      lastCommand = Environment.TickCount;
      try {
        string[] parts = line.Trim().Split(' ');
        switch (parts[0]) {
          case "fg": return Describe(GetForegroundWindow(), parts.Length > 1 ? uint.Parse(parts[1]) : 0);
          case "win": return Describe(new IntPtr(long.Parse(parts[1])), 0); // diagnostic : une fenêtre donnée
          case "gpu": return Gpu();
          case "fps":
            if (parts.Length > 1 && parts[1] == "start") return StartFps();
            if (parts.Length > 1 && parts[1] == "stop") { StopTrace(); return "ok"; }
            break;
          case "frames": return parts.Length > 1 ? Read(uint.Parse(parts[1])) : "off";
        }
        return "error commande inconnue";
      } catch (Exception e) {
        return "error " + e.Message.Replace("\n", " ");
      }
    }
  }
}
