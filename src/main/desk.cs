// Outil natif des widgets épinglés (src/main/desk.ts) : garder une fenêtre sur le bureau, derrière
// les autres. Une commande par ligne, une réponse par ligne :
//   pin <hwnd>    → « owner » : fenêtre confiée à la fenêtre du bureau (celle qui porte les
//                   icônes), donc au-dessus d'elle et visible avec « Afficher le bureau » (Win+D) ;
//                   « bottom » si le bureau est introuvable (seulement tout en bas) ; « error ».
//   bottom <hwnd> → « ok » : redescend la fenêtre tout en bas (après un clic qui l'a remontée).
using System;
using System.Runtime.InteropServices;

namespace Photon.Desk {
  public static class Desk {
    delegate bool EnumProc(IntPtr hwnd, IntPtr param);

    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc proc, IntPtr param);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string className, string title);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr FindWindow(string className, string title);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern IntPtr SetWindowLongPtr(IntPtr hwnd, int index, IntPtr value);
    [DllImport("user32.dll")]
    static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int cx, int cy, uint flags);

    const int GWLP_HWNDPARENT = -8;
    static readonly IntPtr HWND_BOTTOM = new IntPtr(1);
    const uint SWP_NOSIZE = 0x1, SWP_NOMOVE = 0x2, SWP_NOACTIVATE = 0x10, SWP_NOOWNERZORDER = 0x200;
    const uint FLAGS = SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE | SWP_NOOWNERZORDER;

    // Fenêtre de haut niveau qui contient les icônes du bureau : Progman, ou une WorkerW quand
    // Windows (ou un fond animé) a déplacé SHELLDLL_DefView.
    static IntPtr DesktopHost() {
      IntPtr found = IntPtr.Zero;
      EnumWindows((hwnd, _) => {
        if (FindWindowEx(hwnd, IntPtr.Zero, "SHELLDLL_DefView", null) == IntPtr.Zero) return true;
        found = hwnd;
        return false;
      }, IntPtr.Zero);
      return found != IntPtr.Zero ? found : FindWindow("Progman", null);
    }

    public static string Run(string line) {
      try {
        string[] parts = line.Split(' ');
        if (parts.Length != 2) return "error";
        IntPtr hwnd = new IntPtr(long.Parse(parts[1]));
        if (!IsWindow(hwnd)) return "error";
        if (parts[0] == "pin") {
          IntPtr host = DesktopHost();
          if (host != IntPtr.Zero) SetWindowLongPtr(hwnd, GWLP_HWNDPARENT, host);
          SetWindowPos(hwnd, HWND_BOTTOM, 0, 0, 0, 0, FLAGS);
          return host != IntPtr.Zero ? "owner" : "bottom";
        }
        if (parts[0] == "bottom") {
          SetWindowPos(hwnd, HWND_BOTTOM, 0, 0, 0, 0, FLAGS);
          return "ok";
        }
        return "error";
      } catch (Exception) {
        return "error";
      }
    }
  }
}
