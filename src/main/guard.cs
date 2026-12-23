// Gardien de la barre des tâches : lancé par taskbar.cs hors du « job » de Photon, il attend la fin
// de Photon (<pid>), puis remontre les barres de Windows encore cachées et fait recalculer la zone
// de travail. Rétablie normalement, la barre n'a plus besoin de lui : taskbar.cs l'arrête.
using System;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace Photon {
  static class Guard {
    delegate bool EnumProc(IntPtr hwnd, IntPtr param);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc proc, IntPtr param);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder name, int max);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string cls, string title);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int max);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hwnd, int cmd);
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int access, bool inherit, uint pid);
    [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr handle, uint ms);

    const int SW_HIDE = 0, SW_SHOWNA = 8;

    // Remontre toutes les barres cachées ; false : il n'y en avait aucune.
    static bool ShowAll() {
      bool hidden = false;
      EnumWindows((hwnd, _) => {
        var name = new StringBuilder(64);
        GetClassName(hwnd, name, 64);
        string cls = name.ToString();
        if (cls != "Shell_TrayWnd" && cls != "Shell_SecondaryTrayWnd") return true;
        var title = new StringBuilder(16);
        GetWindowText(hwnd, title, 16);
        if (title.ToString() != "PhotonTray" && !IsWindowVisible(hwnd)) { hidden = true; ShowWindow(hwnd, SW_SHOWNA); }
        return true;
      }, IntPtr.Zero);
      IntPtr main = FindWindow("Shell_TrayWnd", "");
      if (main != IntPtr.Zero && !IsWindowVisible(main)) { hidden = true; ShowWindow(main, SW_SHOWNA); }
      return hidden;
    }

    public static void Run(uint pid) {
      IntPtr photon = OpenProcess(0x100000, false, pid); // SYNCHRONIZE
      if (photon == IntPtr.Zero) return;
      WaitForSingleObject(photon, 0xFFFFFFFF);
      if (!ShowAll()) return;
      for (int i = 0; i < 5 && ShowAll(); i++) Thread.Sleep(200);
      Thread.Sleep(250);
      IntPtr main = FindWindow("Shell_TrayWnd", "");
      if (main == IntPtr.Zero) return;
      ShowWindow(main, SW_HIDE);
      Thread.Sleep(150);
      ShowWindow(main, SW_SHOWNA);
    }
  }
}
