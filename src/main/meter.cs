// Outil natif de l'onde musicale (src/main/wave.ts) : niveau de crête du son d'une app, lu par le
// compteur de Windows (IAudioMeterInformation), sans ouvrir de flux de capture. Une commande :
//   read <cibles>  → [0.12,0.53,…]  crêtes (0 à 1) relevées depuis le read précédent
// cibles : « pid:123,pid:456 » ou « name:spotify » (sessions audio de ces processus). Aucune
// session de la cible ne joue : compteur de la sortie par défaut. Un fil lit ~60 fois par seconde
// tant que des read arrivent, et s'arrête seul après 1 s sans read.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace Photon.Meter {
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator {}

  [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceEnumerator {
    void EnumAudioEndpoints(int flow, int stateMask, out IntPtr devices);
    void GetDefaultAudioEndpoint(int flow, int role, out IMMDevice device);
  }

  [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDevice {
    void Activate(ref Guid iid, int context, IntPtr parameters, [MarshalAs(UnmanagedType.IUnknown)] out object result);
  }

  [Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionManager2 {
    void GetAudioSessionControl(IntPtr group, int flags, out IntPtr control);
    void GetSimpleAudioVolume(IntPtr group, int flags, out IntPtr volume);
    void GetSessionEnumerator(out IAudioSessionEnumerator sessions);
  }

  [Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionEnumerator {
    void GetCount(out int count);
    void GetSession(int index, out IAudioSessionControl2 session);
  }

  [Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionControl2 {
    void GetState(out int state);
    void GetDisplayName(IntPtr name);
    void SetDisplayName(IntPtr name, IntPtr context);
    void GetIconPath(IntPtr path);
    void SetIconPath(IntPtr path, IntPtr context);
    void GetGroupingParam(IntPtr param);
    void SetGroupingParam(IntPtr param, IntPtr context);
    void RegisterAudioSessionNotification(IntPtr notify);
    void UnregisterAudioSessionNotification(IntPtr notify);
    void GetSessionIdentifier(IntPtr id);
    void GetSessionInstanceIdentifier(IntPtr id);
    [PreserveSig] int GetProcessId(out uint pid);
  }

  // Compteur de crête : d'une session (obtenu à partir de son contrôle) ou d'une sortie.
  [Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioMeterInformation {
    void GetPeakValue(out float peak);
  }

  public static class Meter {
    const int RENDER = 0, CLSCTX_ALL = 23, ACTIVE = 1, EXPIRED = 2;
    const int MAX_SAMPLES = 120; // ~2 s : personne ne lit, on jette les plus vieux
    static readonly TimeSpan IDLE = TimeSpan.FromSeconds(1);
    static readonly TimeSpan REFRESH = TimeSpan.FromSeconds(1); // sessions relues (nouvelle app…)

    static readonly object gate = new object();
    static readonly List<float> samples = new List<float>();
    static string wanted = "";
    static DateTime lastRead;
    static Thread worker;

    struct Session { public IAudioSessionControl2 control; public IAudioMeterInformation meter; }

    public static string Run(string line) {
      string[] parts = line.Split(new[] { ' ' }, 2);
      if (parts[0] != "read") return "[]";
      StringBuilder json = new StringBuilder("[");
      lock (gate) {
        wanted = parts.Length > 1 ? parts[1] : "";
        lastRead = DateTime.UtcNow;
        if (worker == null) {
          // Fil MTA : les objets audio y sont créés et utilisés, jamais ailleurs.
          worker = new Thread(Loop) { IsBackground = true };
          worker.SetApartmentState(ApartmentState.MTA);
          worker.Start();
        }
        for (int i = 0; i < samples.Count; i++) {
          if (i > 0) json.Append(',');
          json.Append(samples[i].ToString("0.###", CultureInfo.InvariantCulture));
        }
        samples.Clear();
      }
      return json.Append(']').ToString();
    }

    static void Loop() {
      string target = null;
      DateTime refreshed = DateTime.MinValue;
      List<Session> sessions = new List<Session>();
      IAudioMeterInformation device = null;
      Dictionary<uint, string> names = new Dictionary<uint, string>();
      Stopwatch clock = Stopwatch.StartNew();
      long tick = 0;
      while (true) {
        string spec;
        lock (gate) {
          if (DateTime.UtcNow - lastRead > IDLE) { worker = null; samples.Clear(); return; }
          spec = wanted;
        }
        float peak = 0;
        try {
          if (spec != target || DateTime.UtcNow - refreshed > REFRESH) {
            target = spec;
            refreshed = DateTime.UtcNow;
            device = Find(spec, sessions, names);
          }
          bool playing = false;
          foreach (Session s in sessions) {
            int state;
            s.control.GetState(out state);
            if (state != ACTIVE) continue;
            float v;
            s.meter.GetPeakValue(out v);
            peak = Math.Max(peak, v);
            playing = true;
          }
          if (!playing && device != null) device.GetPeakValue(out peak);
        } catch (Exception) {
          refreshed = DateTime.MinValue; // sortie changée ou débranchée : tout relu au tour suivant
        }
        lock (gate) {
          samples.Add(Math.Max(0, Math.Min(1, peak)));
          if (samples.Count > MAX_SAMPLES) samples.RemoveRange(0, samples.Count - MAX_SAMPLES);
        }
        // ~60 lectures par seconde, calées sur une grille de 16 ms (Sleep(15) seul tombait à 30).
        tick = Math.Max(tick + 16, clock.ElapsedMilliseconds - 16);
        Thread.Sleep((int)Math.Max(1, tick - clock.ElapsedMilliseconds));
      }
    }

    // Sessions de la sortie par défaut qui appartiennent à la cible ; rend le compteur de la sortie.
    static IAudioMeterInformation Find(string spec, List<Session> sessions, Dictionary<uint, string> names) {
      sessions.Clear();
      HashSet<uint> pids = new HashSet<uint>();
      HashSet<string> exes = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
      foreach (string item in spec.Split(',')) {
        uint pid;
        if (item.StartsWith("pid:") && uint.TryParse(item.Substring(4), out pid)) pids.Add(pid);
        else if (item.StartsWith("name:") && item.Length > 5) exes.Add(item.Substring(5));
      }
      IMMDevice output;
      ((IMMDeviceEnumerator)new MMDeviceEnumerator()).GetDefaultAudioEndpoint(RENDER, 0, out output);
      object result;
      Guid meterId = typeof(IAudioMeterInformation).GUID;
      output.Activate(ref meterId, CLSCTX_ALL, IntPtr.Zero, out result);
      IAudioMeterInformation device = (IAudioMeterInformation)result;
      Guid managerId = typeof(IAudioSessionManager2).GUID;
      output.Activate(ref managerId, CLSCTX_ALL, IntPtr.Zero, out result);
      IAudioSessionEnumerator list;
      ((IAudioSessionManager2)result).GetSessionEnumerator(out list);
      int count;
      list.GetCount(out count);
      for (int i = 0; i < count; i++) {
        IAudioSessionControl2 control;
        list.GetSession(i, out control);
        int state;
        control.GetState(out state);
        uint pid;
        if (state == EXPIRED || control.GetProcessId(out pid) != 0) continue;
        if (!pids.Contains(pid) && !(exes.Count > 0 && exes.Contains(Name(pid, names)))) continue;
        sessions.Add(new Session { control = control, meter = (IAudioMeterInformation)control });
      }
      return device;
    }

    // Nom court d'un processus (« spotify »), gardé : le lire coûte quelques ms.
    static string Name(uint pid, Dictionary<uint, string> names) {
      string name;
      if (names.TryGetValue(pid, out name)) return name;
      try { name = Process.GetProcessById((int)pid).ProcessName; } catch (Exception) { name = ""; }
      names[pid] = name;
      return name;
    }
  }
}
