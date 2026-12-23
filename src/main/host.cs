// PhotonTools.exe : hôte des outils natifs, compilé au build (electron.vite.config.ts) avec tous
// les .cs de ce dossier. « PhotonTools.exe Audio » lit une commande par ligne sur son entrée et
// écrit la réponse de Photon.Audio.Audio.Run (src/main/native.ts) ; il s'arrête quand Photon ferme
// cette entrée. « PhotonTools.exe guard <pid> » : gardien de la barre des tâches (guard.cs).
using System;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Runtime.Versioning;
using System.Text;
using System.Threading;

// Sans cette ligne, Windows applique les vieux comportements de .NET 4.0.
[assembly: TargetFramework(".NETFramework,Version=v4.8")]

namespace Photon {
  static class Host {
    [DllImport("kernel32.dll")]
    static extern bool SetProcessMitigationPolicy(int policy, ref int value, IntPtr size);

    static int Main(string[] args) {
      // Pas de DLL étrangère accrochée par les crochets de Windows : RivaTuner (MSI Afterburner)
      // ajoutait 50 Mo à chaque outil. À poser avant la première fenêtre, que COM crée tout seul.
      // Pas la pipette : elle pose elle-même un crochet de souris, jamais essayé avec ce refus.
      int disableExtensionPoints = 1;
      if (args[0] != "ColorPicker") SetProcessMitigationPolicy(6, ref disableExtensionPoints, new IntPtr(4));
      int code = 1; // Photon voit l'outil tomber et le relance à la commande suivante
      var thread = new Thread(() => { try { Serve(args); code = 0; } catch (Exception) { } });
      thread.SetApartmentState(ApartmentState.STA); // COM : même modèle que l'ancien hôte PowerShell
      thread.Start();
      thread.Join();
      return code;
    }

    static void Serve(string[] args) {
      if (args[0] == "guard") {
        Guard.Run(uint.Parse(args[1]));
        return;
      }
      var utf8 = new UTF8Encoding(false);
      var input = new StreamReader(Console.OpenStandardInput(), utf8);
      var output = new StreamWriter(Console.OpenStandardOutput(), utf8) { AutoFlush = true };
      MethodInfo method = Type.GetType("Photon." + args[0] + "." + args[0], true).GetMethod("Run");
      var run = (Func<string, string>)Delegate.CreateDelegate(typeof(Func<string, string>), method);
      string line;
      while ((line = input.ReadLine()) != null) output.WriteLine(run(line));
    }
  }
}
