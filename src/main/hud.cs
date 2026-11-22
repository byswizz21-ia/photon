// Outil natif des pop-ups système (src/main/hud.ts) : écoute Windows et met les changements en file.
//   start      → [] (branche les écoutes une seule fois ; l'état de l'alimentation part en premier)
//   next <ms>  → [{"type":"volume","level":42,"muted":false}, …] dès qu'un changement arrive,
//                ou [] au bout de <ms>. Événements :
//     volume {level, muted}       IAudioEndpointVolumeCallback.OnNotify (aucune scrutation)
//     device {name}               IMMNotificationClient.OnDefaultDeviceChanged (sortie par défaut)
//     brightness {level}          WMI WmiMonitorBrightnessEvent (écran de portable seulement)
//     power {ac, percent, battery} SystemEvents.PowerModeChanged + GetSystemPowerStatus
//     lock {key:"caps"|"num", on} GetKeyState relu 4 fois par seconde : seulement l'état des deux
//                                 verrous, aucune autre touche n'est jamais lue (pas de hook clavier).
using System;
using System.Collections.Generic;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using Microsoft.Win32;

namespace Photon {
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class HudDeviceEnumerator {}

  [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IHudEnumerator {
    void EnumAudioEndpoints(int flow, int stateMask, out IntPtr devices);
    void GetDefaultAudioEndpoint(int flow, int role, out IHudDevice device);
    void GetDevice([MarshalAs(UnmanagedType.LPWStr)] string id, out IHudDevice device);
    void RegisterEndpointNotificationCallback(IHudDeviceEvents client);
    void UnregisterEndpointNotificationCallback(IHudDeviceEvents client);
  }

  [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IHudDevice {
    void Activate(ref Guid iid, int context, IntPtr parameters, [MarshalAs(UnmanagedType.IUnknown)] out object result);
    void OpenPropertyStore(int access, out IHudProperties store);
  }

  [Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IHudProperties {
    void GetCount(out int count);
    void GetAt(int index, out HudKey key);
    void GetValue(ref HudKey key, out HudVariant value);
  }

  [StructLayout(LayoutKind.Sequential)] public struct HudKey { public Guid fmtid; public int pid; }
  [StructLayout(LayoutKind.Sequential)] struct HudVariant { public ushort vt, r1, r2, r3; public IntPtr p, p2; }

  [Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IHudVolume {
    void RegisterControlChangeNotify(IHudVolumeEvents notify);
    void UnregisterControlChangeNotify(IHudVolumeEvents notify);
    void GetChannelCount(out int count);
    void SetMasterVolumeLevel(float db, ref Guid context);
    void SetMasterVolumeLevelScalar(float level, ref Guid context);
    void GetMasterVolumeLevel(out float db);
    void GetMasterVolumeLevelScalar(out float level);
    void SetChannelVolumeLevel(int channel, float db, ref Guid context);
    void SetChannelVolumeLevelScalar(int channel, float level, ref Guid context);
    void GetChannelVolumeLevel(int channel, out float db);
    void GetChannelVolumeLevelScalar(int channel, out float level);
    void SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid context);
    void GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
  }

  // Interfaces de rappel : publiques, sinon Windows ne peut pas appeler l'objet .NET.
  [ComVisible(true), Guid("657804FA-D6AD-4496-8A60-352752AF4F89"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  public interface IHudVolumeEvents {
    [PreserveSig] int OnNotify(IntPtr data);
  }

  [ComVisible(true), Guid("7991EEC9-7E89-4D85-8390-6C703CEC60C0"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  public interface IHudDeviceEvents {
    [PreserveSig] int OnDeviceStateChanged([MarshalAs(UnmanagedType.LPWStr)] string id, int state);
    [PreserveSig] int OnDeviceAdded([MarshalAs(UnmanagedType.LPWStr)] string id);
    [PreserveSig] int OnDeviceRemoved([MarshalAs(UnmanagedType.LPWStr)] string id);
    [PreserveSig] int OnDefaultDeviceChanged(int flow, int role, [MarshalAs(UnmanagedType.LPWStr)] string id);
    [PreserveSig] int OnPropertyValueChanged([MarshalAs(UnmanagedType.LPWStr)] string id, HudKey key);
  }

  [ComVisible(true)]
  public class HudVolumeEvents : IHudVolumeEvents {
    // AUDIO_VOLUME_NOTIFICATION_DATA : Guid (16 octets), BOOL muet, float volume.
    public int OnNotify(IntPtr data) {
      bool muted = Marshal.ReadInt32(data, 16) != 0;
      float level = BitConverter.ToSingle(BitConverter.GetBytes(Marshal.ReadInt32(data, 20)), 0);
      Hud.OnVolume((int)Math.Round(level * 100), muted);
      return 0;
    }
  }

  [ComVisible(true)]
  public class HudDeviceEvents : IHudDeviceEvents {
    public int OnDeviceStateChanged(string id, int state) { return 0; }
    public int OnDeviceAdded(string id) { return 0; }
    public int OnDeviceRemoved(string id) { return 0; }
    public int OnPropertyValueChanged(string id, HudKey key) { return 0; }
    // Sortie (flow 0), rôle multimédia (1) : un seul appel par changement. Le travail se fait dans
    // le fil de l'outil, Windows interdit de réenregistrer depuis ce rappel.
    public int OnDefaultDeviceChanged(int flow, int role, string id) {
      if (flow == 0 && role == 1) Hud.rebind = true;
      return 0;
    }
  }

  public static class Hud {
    const int MAX_QUEUE = 64, COALESCE_MS = 40, LOCK_MS = 250, VK_CAPITAL = 0x14, VK_NUMLOCK = 0x90;

    [StructLayout(LayoutKind.Sequential)]
    struct PowerStatus { public byte ac, flag, percent, saver; public int lifeTime, fullLifeTime; }

    [DllImport("kernel32.dll")] static extern bool GetSystemPowerStatus(out PowerStatus status);
    [DllImport("user32.dll")] static extern short GetKeyState(int key);
    [DllImport("ole32.dll")] static extern int PropVariantClear(ref HudVariant value);

    static readonly Queue<string> queue = new Queue<string>();
    static bool started;
    public static volatile bool rebind;
    // Gardés ici : sans référence, le ramasse-miettes libérerait les rappels encore branchés.
    static IHudEnumerator enumerator;
    static IHudVolume volume;
    static readonly HudVolumeEvents volumeEvents = new HudVolumeEvents();
    static readonly HudDeviceEvents deviceEvents = new HudDeviceEvents();
    static int lastLevel = -1;
    static bool lastMuted;

    static void Push(string json) {
      lock (queue) {
        if (queue.Count >= MAX_QUEUE) queue.Dequeue(); // Photon ne lit plus : la file reste bornée
        queue.Enqueue(json);
        Monitor.PulseAll(queue);
      }
    }

    static string Quote(string text) {
      StringBuilder sb = new StringBuilder("\"");
      foreach (char c in text) {
        if (c == '"' || c == '\\') sb.Append('\\').Append(c);
        else if (c < ' ') sb.AppendFormat("\\u{0:x4}", (int)c);
        else sb.Append(c);
      }
      return sb.Append('"').ToString();
    }

    // Windows renvoie le même volume plusieurs fois (canaux, balance) : seuls les vrais changements.
    public static void OnVolume(int level, bool muted) {
      lock (queue) {
        if (level == lastLevel && muted == lastMuted) return;
        lastLevel = level;
        lastMuted = muted;
      }
      Push("{\"type\":\"volume\",\"level\":" + level + ",\"muted\":" + (muted ? "true" : "false") + "}");
    }

    static string Name(IHudDevice device) {
      IHudProperties store;
      device.OpenPropertyStore(0, out store);
      HudKey key = new HudKey { fmtid = new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"), pid = 14 };
      HudVariant value;
      store.GetValue(ref key, out value);
      string name = Marshal.PtrToStringUni(value.p) ?? "";
      PropVariantClear(ref value);
      return name;
    }

    // Écoute du volume posée sur la sortie par défaut (reposée quand elle change).
    static string Bind() {
      if (volume != null) {
        try { volume.UnregisterControlChangeNotify(volumeEvents); } catch (Exception) { }
        volume = null;
      }
      IHudDevice device;
      enumerator.GetDefaultAudioEndpoint(0, 1, out device);
      Guid iid = typeof(IHudVolume).GUID;
      object result;
      device.Activate(ref iid, 23, IntPtr.Zero, out result);
      volume = (IHudVolume)result;
      float level;
      bool muted;
      volume.GetMasterVolumeLevelScalar(out level);
      volume.GetMute(out muted);
      lock (queue) { lastLevel = (int)Math.Round(level * 100); lastMuted = muted; }
      volume.RegisterControlChangeNotify(volumeEvents);
      return Name(device);
    }

    static void PushPower() {
      PowerStatus s;
      if (!GetSystemPowerStatus(out s)) return;
      bool battery = (s.flag & 128) == 0 && s.flag != 255; // 128 : pas de batterie, 255 : inconnu
      int percent = s.percent == 255 ? -1 : s.percent;
      Push("{\"type\":\"power\",\"ac\":" + (s.ac == 1 ? "true" : "false") + ",\"percent\":" + percent +
        ",\"battery\":" + (battery ? "true" : "false") + "}");
    }

    static bool Locked(int key) { return (GetKeyState(key) & 1) != 0; }

    // Fil de l'outil (MTA) : sortie audio, alimentation, puis relecture légère des deux verrous.
    static void Watch() {
      try {
        enumerator = (IHudEnumerator)new HudDeviceEnumerator();
        Bind();
        enumerator.RegisterEndpointNotificationCallback(deviceEvents);
      } catch (Exception) { } // pas de sortie audio : le reste marche quand même
      SystemEvents.PowerModeChanged += (sender, e) => { if (e.Mode == PowerModes.StatusChange) PushPower(); };
      PushPower(); // état de départ (Photon n'affiche rien pour celui-ci)
      bool caps = Locked(VK_CAPITAL), num = Locked(VK_NUMLOCK);
      while (true) {
        Thread.Sleep(LOCK_MS);
        if (rebind) {
          rebind = false;
          try { Push("{\"type\":\"device\",\"name\":" + Quote(Bind()) + "}"); } catch (Exception) { }
        }
        bool c = Locked(VK_CAPITAL), n = Locked(VK_NUMLOCK);
        if (c != caps) Push("{\"type\":\"lock\",\"key\":\"caps\",\"on\":" + (c ? "true" : "false") + "}");
        if (n != num) Push("{\"type\":\"lock\",\"key\":\"num\",\"on\":" + (n ? "true" : "false") + "}");
        caps = c;
        num = n;
      }
    }

    // Luminosité : WMI, chargé par réflexion (Add-Type ne référence pas System.Management).
    // Écran externe ou PC fixe : la requête échoue, le fil s'arrête sans bruit.
    static void WatchBrightness() {
      try {
        Type type = Type.GetType("System.Management.ManagementEventWatcher, System.Management, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b03f5f7f11d50a3a", true);
        object watcher = Activator.CreateInstance(type, new object[] { "root\\WMI", "SELECT * FROM WmiMonitorBrightnessEvent" });
        MethodInfo next = type.GetMethod("WaitForNextEvent", Type.EmptyTypes);
        while (true) {
          object e = next.Invoke(watcher, null);
          object level = e.GetType().GetProperty("Item", new[] { typeof(string) }).GetValue(e, new object[] { "Brightness" });
          Push("{\"type\":\"brightness\",\"level\":" + Convert.ToInt32(level) + "}");
        }
      } catch (Exception) { }
    }

    static void Start(ThreadStart run) {
      Thread thread = new Thread(run) { IsBackground = true };
      thread.SetApartmentState(ApartmentState.MTA);
      thread.Start();
    }

    // Attend un premier événement, puis 40 ms de plus : une rafale (molette, glissière) part en un bloc.
    static string Next(int wait) {
      List<string> items = new List<string>();
      lock (queue) {
        if (queue.Count == 0) Monitor.Wait(queue, wait);
        if (queue.Count == 0) return "[]";
      }
      Thread.Sleep(COALESCE_MS);
      lock (queue) { while (queue.Count > 0) items.Add(queue.Dequeue()); }
      return "[" + string.Join(",", items.ToArray()) + "]";
    }

    public static string Run(string line) {
      try {
        string[] parts = line.Split(' ');
        if (parts[0] == "start") {
          if (!started) {
            started = true;
            Start(Watch);
            Start(WatchBrightness);
          }
          return "[]";
        }
        if (parts[0] == "next") return Next(Math.Max(0, Math.Min(60000, int.Parse(parts[1]))));
        return "[]";
      } catch (Exception error) {
        return "{\"error\":" + Quote(error.Message) + "}";
      }
    }
  }
}
