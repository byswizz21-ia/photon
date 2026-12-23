// Outil natif de lancement (src/main/system.ts) : « open <chemin> » demande à l'Explorateur
// d'ouvrir une app, un raccourci, un fichier ou un dossier, comme un double-clic. L'app devient
// l'enfant d'explorer.exe, pas de Photon (dont le Gestionnaire des tâches additionnait la mémoire).
//   → ok ; failed : rien n'a été lancé (Explorateur arrêté…), Photon ouvre lui-même.
// Chemin : bureau → sa vue de dossier → Shell.Application d'explorer.exe → ShellExecute.
using System;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;

namespace Photon.Launch {
  [ComImport, Guid("9BA05972-F6A8-11CF-A442-00A0C90A8F39")] class ShellWindows {}

  [ComImport, Guid("85CB6900-4D95-11CF-960C-0080C7F4EE85"), InterfaceType(ComInterfaceType.InterfaceIsDual)]
  interface IShellWindows {
    int Count { get; }
    [return: MarshalAs(UnmanagedType.IDispatch)] object Item(object index);
    [return: MarshalAs(UnmanagedType.IUnknown)] object NewEnum();
    int Register([MarshalAs(UnmanagedType.IDispatch)] object window, int hwnd, int cls);
    int RegisterPending(int thread, ref object location, ref object root, int cls);
    void Revoke(int cookie);
    void OnNavigate(int cookie, ref object location);
    void OnActivated(int cookie, bool active);
    [return: MarshalAs(UnmanagedType.IDispatch)] object FindWindowSW(ref object location, ref object root, int cls, out int hwnd, int options);
  }

  [ComImport, Guid("6D5140C1-7436-11CE-8034-00AA006009FA"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IServiceProvider {
    [return: MarshalAs(UnmanagedType.IUnknown)] object QueryService(ref Guid service, ref Guid iid);
  }

  [ComImport, Guid("000214E2-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IShellBrowser { // seule QueryActiveShellView sert ; les autres tiennent leur place
    void GetWindow(); void ContextSensitiveHelp(); void InsertMenusSB(); void SetMenuSB(); void RemoveMenusSB();
    void SetStatusTextSB(); void EnableModelessSB(); void TranslateAcceleratorSB(); void BrowseObject();
    void GetViewStateStream(); void GetControlWindow(); void SendControlMsg();
    IShellView QueryActiveShellView();
  }

  [ComImport, Guid("000214E3-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IShellView { // seule GetItemObject sert
    void GetWindow(); void ContextSensitiveHelp(); void TranslateAccelerator(); void EnableModeless(); void UIActivate();
    void Refresh(); void CreateViewWindow(); void DestroyViewWindow(); void GetCurrentInfo(); void AddPropertySheetPages();
    void SaveViewState(); void SelectItem();
    [return: MarshalAs(UnmanagedType.IDispatch)] object GetItemObject(uint item, ref Guid iid);
  }

  public static class Launch {
    [StructLayout(LayoutKind.Sequential)]
    struct MouseInput { public int type, padding, x, y, data, flags, time; public IntPtr extra; } // INPUT, 64 bits
    [DllImport("user32.dll")] static extern uint SendInput(uint count, ref MouseInput input, int size);
    [DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(int pid);

    const int SWC_DESKTOP = 8, SWFO_NEEDDISPATCH = 1, ASFW_ANY = -1, SW_SHOWNORMAL = 1;
    const int READY_MS = 5000, DONE_MS = 1500;

    static object Get(object target, string name) {
      return target.GetType().InvokeMember(name, BindingFlags.GetProperty, null, target, null);
    }

    // Shell.Application qui vit dans explorer.exe (et non dans cet outil).
    static object ExplorerShell() {
      object desktop = 0, none = null; // CSIDL_DESKTOP
      int hwnd;
      object window = ((IShellWindows)new ShellWindows()).FindWindowSW(ref desktop, ref none, SWC_DESKTOP, out hwnd, SWFO_NEEDDISPATCH);
      Guid topLevel = new Guid("4C96BE40-915C-11CF-99D3-00AA004AE837"), browser = typeof(IShellBrowser).GUID;
      Guid dispatch = new Guid("00020400-0000-0000-C000-000000000046");
      IShellView view = ((IShellBrowser)((IServiceProvider)window).QueryService(ref topLevel, ref browser)).QueryActiveShellView();
      return Get(view.GetItemObject(0, ref dispatch), "Application"); // 0 : fond de la vue
    }

    // Sans ce droit, donné à tous le temps du lancement, la fenêtre s'ouvrirait derrière. Windows ne
    // laisse le donner qu'à celui qui a reçu la dernière entrée : c'est Photon (le clic), pas cet
    // outil. Une entrée de souris vide, sans mouvement ni bouton, suffit (méthode de PowerToys).
    static void AllowForeground() {
      var nothing = new MouseInput();
      SendInput(1, ref nothing, Marshal.SizeOf(typeof(MouseInput)));
      AllowSetForegroundWindow(ASFW_ANY);
    }

    // Fil à part : l'Explorateur ne rend la main qu'après une demande d'administrateur, par exemple.
    // « ok » dès que la demande est partie ; « failed » seulement si elle ne partira plus (sinon
    // Photon lancerait l'app une 2e fois).
    static string Open(string path) {
      int state = 0; // 0 : préparation, 1 : demande partie, 2 : abandonnée
      bool refused = false;
      var sent = new ManualResetEvent(false);
      var thread = new Thread(() => {
        try {
          object shell = ExplorerShell();
          AllowForeground();
          if (Interlocked.CompareExchange(ref state, 1, 0) != 0) return;
          sent.Set();
          shell.GetType().InvokeMember("ShellExecute", BindingFlags.InvokeMethod, null, shell,
            new object[] { path, "", Path.GetDirectoryName(path) ?? path, "", SW_SHOWNORMAL });
        } catch (Exception) {
          refused = true;
          sent.Set();
        }
      }) { IsBackground = true };
      thread.SetApartmentState(ApartmentState.STA);
      thread.Start();
      sent.WaitOne(READY_MS);
      if (Interlocked.CompareExchange(ref state, 2, 0) == 0) return "failed";
      thread.Join(DONE_MS);
      return refused ? "failed" : "ok";
    }

    public static string Run(string line) {
      return line.StartsWith("open ") ? Open(line.Substring(5)) : "failed";
    }
  }
}
