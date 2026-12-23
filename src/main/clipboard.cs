// Outil natif du presse-papiers (src/main/clipboard.ts). Une réponse = une ligne, champs séparés
// par des tabulations (interdites dans les chemins Windows) :
//   « wait <n> » : attend (8 s au plus) que le numéro de version du presse-papiers ne soit plus n,
//                  puis « <version>\t<privé 0|1>\t<fichier 1>\t<fichier 2>… »
//   « seq »      : numéro de version actuel (relu après une lecture : contenu changé entre-temps ?)
//   « files <chemin 1>\t<chemin 2>… » : met ces fichiers dans le presse-papiers (CF_HDROP),
//                  comme une copie dans l'Explorateur → « ok » ou « error »
// GetClipboardSequenceNumber ne coûte qu'un appel système : aucun contenu n'est lu tant que rien
// ne change.
using System;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace Photon.ClipboardWatch {
  public static class ClipboardWatch {
    [DllImport("user32.dll")] static extern uint GetClipboardSequenceNumber();
    [DllImport("user32.dll")] static extern bool OpenClipboard(IntPtr owner);
    [DllImport("user32.dll")] static extern bool CloseClipboard();
    [DllImport("user32.dll")] static extern bool EmptyClipboard();
    [DllImport("user32.dll")] static extern IntPtr GetClipboardData(uint format);
    [DllImport("user32.dll")] static extern IntPtr SetClipboardData(uint format, IntPtr data);
    [DllImport("user32.dll")] static extern bool IsClipboardFormatAvailable(uint format);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern uint RegisterClipboardFormat(string name);
    [DllImport("kernel32.dll")] static extern IntPtr GlobalAlloc(uint flags, UIntPtr bytes);
    [DllImport("kernel32.dll")] static extern IntPtr GlobalFree(IntPtr memory);
    [DllImport("kernel32.dll")] static extern IntPtr GlobalLock(IntPtr memory);
    [DllImport("kernel32.dll")] static extern bool GlobalUnlock(IntPtr memory);
    [DllImport("kernel32.dll")] static extern UIntPtr GlobalSize(IntPtr memory);
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern uint DragQueryFile(IntPtr drop, uint index, StringBuilder file, uint size);

    const uint CF_HDROP = 15;
    const int WAIT_MS = 8000, STEP_MS = 150;

    // Marques des gestionnaires de mots de passe (KeePass, Bitwarden, 1Password…) : « ne pas
    // surveiller » (présente = privée), « ne pas garder dans l'historique » et « ne pas envoyer
    // dans le cloud » (DWORD à 0 = privée).
    static readonly uint EXCLUDE = RegisterClipboardFormat("ExcludeClipboardContentFromMonitorProcessing");
    static readonly uint HISTORY = RegisterClipboardFormat("CanIncludeInClipboardHistory");
    static readonly uint CLOUD = RegisterClipboardFormat("CanUploadToCloudClipboard");

    public static string Run(string line) {
      try {
        if (line.StartsWith("wait ")) return Wait(uint.Parse(line.Substring(5)));
        if (line == "seq") return GetClipboardSequenceNumber().ToString();
        if (line.StartsWith("files ")) return SetFiles(line.Substring(6).Split('\t')) ? "ok" : "error";
        return "error";
      } catch (Exception error) {
        return "error " + error.Message.Replace('\n', ' ').Replace('\t', ' ');
      }
    }

    static string Wait(uint last) {
      uint seq = GetClipboardSequenceNumber();
      for (int waited = 0; seq == last && waited < WAIT_MS; waited += STEP_MS) {
        Thread.Sleep(STEP_MS);
        seq = GetClipboardSequenceNumber();
      }
      if (seq == last) return seq.ToString();
      StringBuilder reply = new StringBuilder();
      // Presse-papiers occupé par l'app qui copie : quelques essais, sinon tenu pour privé.
      if (!Open()) return seq + "\t1";
      try {
        bool hidden = IsClipboardFormatAvailable(EXCLUDE) || Zero(HISTORY) || Zero(CLOUD);
        reply.Append(seq).Append(hidden ? "\t1" : "\t0");
        if (!hidden) AppendFiles(reply);
      } finally {
        CloseClipboard();
      }
      return reply.ToString();
    }

    static bool Open() {
      for (int attempt = 0; attempt < 10; attempt++) {
        if (OpenClipboard(IntPtr.Zero)) return true;
        Thread.Sleep(20);
      }
      return false;
    }

    // Format présent avec une valeur nulle (ou illisible : prudence, tenu pour nul).
    static bool Zero(uint format) {
      if (!IsClipboardFormatAvailable(format)) return false;
      IntPtr data = GetClipboardData(format);
      if (data == IntPtr.Zero || (ulong)GlobalSize(data) < 4) return true;
      IntPtr bytes = GlobalLock(data);
      if (bytes == IntPtr.Zero) return true;
      try {
        return Marshal.ReadInt32(bytes) == 0;
      } finally {
        GlobalUnlock(data);
      }
    }

    static void AppendFiles(StringBuilder reply) {
      if (!IsClipboardFormatAvailable(CF_HDROP)) return;
      IntPtr drop = GetClipboardData(CF_HDROP);
      if (drop == IntPtr.Zero) return;
      uint count = Math.Min(DragQueryFile(drop, 0xFFFFFFFF, null, 0), 500);
      for (uint i = 0; i < count; i++) {
        StringBuilder file = new StringBuilder((int)DragQueryFile(drop, i, null, 0) + 1);
        DragQueryFile(drop, i, file, (uint)file.Capacity);
        reply.Append('\t').Append(file.ToString());
      }
    }

    // DROPFILES (20 octets : décalage des noms, point, fNC, fWide) puis les chemins en UTF-16,
    // chacun terminé par un zéro, la liste par un second zéro.
    static bool SetFiles(string[] files) {
      StringBuilder names = new StringBuilder();
      foreach (string file in files) if (file.Length > 0) names.Append(file).Append('\0');
      if (names.Length == 0) return false;
      names.Append('\0');
      byte[] text = Encoding.Unicode.GetBytes(names.ToString());
      IntPtr memory = GlobalAlloc(0x0042, (UIntPtr)(20 + text.Length)); // GMEM_MOVEABLE | GMEM_ZEROINIT
      if (memory == IntPtr.Zero) return false;
      IntPtr bytes = GlobalLock(memory);
      Marshal.WriteInt32(bytes, 0, 20);
      Marshal.WriteInt32(bytes, 16, 1);
      Marshal.Copy(text, 0, bytes + 20, text.Length);
      GlobalUnlock(memory);
      if (!Open()) {
        GlobalFree(memory);
        return false;
      }
      try {
        // Sans fenêtre propriétaire : personne à prévenir quand une autre app remplacera le contenu
        // (une fenêtre qui ne traite pas ses messages pourrait bloquer les copies des autres apps).
        EmptyClipboard();
        if (SetClipboardData(CF_HDROP, memory) != IntPtr.Zero) return true; // Windows en est maître
        GlobalFree(memory);
        return false;
      } finally {
        CloseClipboard();
      }
    }
  }
}
