// Outil natif des notifications Windows (src/main/winnotify.ts). Une commande par ligne, une
// réponse par ligne :
//   app <AUMID>                     → <nom>\t<largeur>\t<pixels BGRA en base64>, ou none
//                                     (nom et icône de l'app, via shell:AppsFolder)
//   remove <tag>\t<groupe>\t<AUMID> → ok, ou error … (retire la notification du centre de Windows)
// Lire les notifications des autres apps (UserNotificationListener) demande une identité de
// package : refusé à Photon (E_ACCESSDENIED, testé). Retirer une notification, lui, est permis.
using System;
using System.Reflection;
using System.Runtime.InteropServices;

namespace Photon.WinNotify {
  [ComImport, Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IShellItem {
    void BindToHandler(IntPtr bc, ref Guid bhid, ref Guid riid, out IntPtr ppv);
    void GetParent(out IShellItem parent);
    void GetDisplayName(uint sigdn, [MarshalAs(UnmanagedType.LPWStr)] out string name);
  }

  [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IShellItemImageFactory {
    [PreserveSig] int GetImage(Size size, int flags, out IntPtr bitmap);
  }

  [StructLayout(LayoutKind.Sequential)] struct Size { public int cx, cy; }

  [StructLayout(LayoutKind.Sequential)]
  struct BitmapInfoHeader {
    public int biSize, biWidth, biHeight;
    public short biPlanes, biBitCount;
    public int biCompression, biSizeImage, biXPelsPerMeter, biYPelsPerMeter, biClrUsed, biClrImportant;
  }

  public static class WinNotify {
    const int ICON = 32; // px
    const int SIIGBF_ICONONLY = 0x4;

    [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
    static extern void SHCreateItemFromParsingName(string path, IntPtr bc, ref Guid riid, out IShellItem item);
    [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
    [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);
    [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr obj);
    [DllImport("gdi32.dll")]
    static extern int GetDIBits(IntPtr dc, IntPtr bitmap, uint start, uint lines, byte[] bits, ref BitmapInfoHeader info, uint usage);

    // Pixels BGRA prémultipliés, de haut en bas (format de nativeImage.createFromBitmap).
    static string Pixels(IntPtr bitmap) {
      var info = new BitmapInfoHeader();
      info.biSize = Marshal.SizeOf(typeof(BitmapInfoHeader));
      info.biWidth = ICON;
      info.biHeight = -ICON; // négatif : première ligne en haut
      info.biPlanes = 1;
      info.biBitCount = 32;
      var bits = new byte[ICON * ICON * 4];
      IntPtr dc = CreateCompatibleDC(IntPtr.Zero);
      try {
        if (GetDIBits(dc, bitmap, 0, ICON, bits, ref info, 0) != ICON) return null;
      } finally { DeleteDC(dc); }
      return Convert.ToBase64String(bits);
    }

    static string App(string aumid) {
      var iid = typeof(IShellItem).GUID;
      IShellItem item;
      try { SHCreateItemFromParsingName("shell:AppsFolder\\" + aumid, IntPtr.Zero, ref iid, out item); }
      catch { return "none"; }
      string name;
      item.GetDisplayName(0, out name); // SIGDN_NORMALDISPLAY
      string pixels = null;
      var factory = item as IShellItemImageFactory;
      IntPtr bitmap;
      if (factory != null && factory.GetImage(new Size { cx = ICON, cy = ICON }, SIIGBF_ICONONLY, out bitmap) == 0) {
        try { pixels = Pixels(bitmap); } finally { DeleteObject(bitmap); }
      }
      return (name ?? "").Replace('\t', ' ') + "\t" + (pixels == null ? "0" : ICON.ToString()) + "\t" + (pixels ?? "");
    }

    // API WinRT de .NET Framework, appelée par réflexion (csc ne référence pas Windows.winmd).
    static string Remove(string tag, string group, string aumid) {
      var manager = Type.GetType("Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType=WindowsRuntime", true);
      object history = manager.GetProperty("History").GetValue(null, null);
      history.GetType().GetMethod("Remove", new[] { typeof(string), typeof(string), typeof(string) })
        .Invoke(history, new object[] { tag, group, aumid });
      return "ok";
    }

    public static string Run(string line) {
      try {
        if (line.StartsWith("app ")) return App(line.Substring(4));
        if (line.StartsWith("remove ")) {
          var parts = line.Substring(7).Split('\t');
          if (parts.Length != 3) return "error arguments";
          return Remove(parts[0], parts[1], parts[2]);
        }
        return "error commande inconnue";
      } catch (TargetInvocationException e) {
        return "error " + e.InnerException.Message.Replace('\n', ' ');
      } catch (Exception e) {
        return "error " + e.Message.Replace('\n', ' ');
      }
    }
  }
}
