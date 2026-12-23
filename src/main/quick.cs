// Outil natif des Accès rapides (src/main/quick.ts), sans droits administrateur. Commandes :
//   « state »                → {"wifi":…,"bluetooth":…,"night":…,"power":…,"saver":…}
//   « radio wifi|bluetooth on|off » et « power eco|balanced|perf » → même réponse, relue après
// wifi, bluetooth : "on" | "off" | "none" (pas de carte, ou coupée dans le Gestionnaire de périphériques).
// night : lumière nocturne (lue dans le registre de Windows), true | false | null (jamais réglée).
// power : "eco" | "balanced" | "perf" | "other" (mode de gestion personnalisé).
// saver : économiseur de batterie, null sans batterie.
using System;
using System.Collections;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using Microsoft.Win32;

namespace Photon.Quick {
  public static class Quick {
    // --- Wi-Fi et Bluetooth : API Windows.Devices.Radios (WinRT), appelée par réflexion ---
    static readonly Type RadioType = Type.GetType("Windows.Devices.Radios.Radio, Windows.System.Devices, ContentType=WindowsRuntime");
    static readonly Type StateType = Type.GetType("Windows.Devices.Radios.RadioState, Windows.System.Devices, ContentType=WindowsRuntime");
    static readonly Type AccessType = Type.GetType("Windows.Devices.Radios.RadioAccessStatus, Windows.System.Devices, ContentType=WindowsRuntime");
    static MethodInfo asTask;
    static bool access;

    // Attend une opération WinRT (IAsyncOperation<T>) : AsTask de System.Runtime.WindowsRuntime.
    static object Await(object operation, Type result) {
      if (asTask == null) {
        Assembly runtime = Assembly.Load("System.Runtime.WindowsRuntime, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089");
        foreach (MethodInfo method in runtime.GetType("System.WindowsRuntimeSystemExtensions").GetMethods()) {
          ParameterInfo[] parameters = method.GetParameters();
          if (method.Name == "AsTask" && parameters.Length == 1 && parameters[0].ParameterType.Name == "IAsyncOperation`1") asTask = method;
        }
      }
      Task task = (Task)asTask.MakeGenericMethod(result).Invoke(null, new object[] { operation });
      if (!task.Wait(5000)) throw new TimeoutException();
      return task.GetType().GetProperty("Result").GetValue(task, null);
    }

    static object Find(int kind) { // RadioKind : 1 Wi-Fi, 3 Bluetooth
      Type list = typeof(System.Collections.Generic.IReadOnlyList<>).MakeGenericType(RadioType);
      object radios = Await(RadioType.GetMethod("GetRadiosAsync").Invoke(null, null), list);
      foreach (object radio in (IEnumerable)radios) {
        if (Convert.ToInt32(RadioType.GetProperty("Kind").GetValue(radio, null)) == kind) return radio;
      }
      return null;
    }

    static string Radio(int kind) {
      object radio = Find(kind);
      if (radio == null) return "\"none\"";
      int state = Convert.ToInt32(RadioType.GetProperty("State").GetValue(radio, null)); // 1 on, 2 off, 3 désactivée
      return state == 1 ? "\"on\"" : state == 2 ? "\"off\"" : "\"none\"";
    }

    static void SetRadio(int kind, bool on) {
      if (!access) {
        Await(RadioType.GetMethod("RequestAccessAsync").Invoke(null, null), AccessType);
        access = true;
      }
      object radio = Find(kind);
      if (radio == null) return;
      object state = Enum.ToObject(StateType, on ? 1 : 2);
      Await(RadioType.GetMethod("SetStateAsync").Invoke(radio, new object[] { state }), AccessType);
    }

    // --- Mode d'alimentation : modes de gestion (Économie, Performances élevées) s'ils existent,
    // sinon les modes d'alimentation de Windows 11 posés sur « Utilisation normale » ---
    [DllImport("powrprof.dll")] static extern uint PowerGetActiveScheme(IntPtr root, out IntPtr scheme);
    [DllImport("powrprof.dll")] static extern uint PowerSetActiveScheme(IntPtr root, ref Guid scheme);
    [DllImport("powrprof.dll")] static extern uint PowerReadFriendlyName(IntPtr root, ref Guid scheme, IntPtr sub, IntPtr setting, IntPtr buffer, ref uint size);
    [DllImport("powrprof.dll")] static extern uint PowerGetEffectiveOverlayScheme(out Guid overlay);
    [DllImport("powrprof.dll")] static extern uint PowerSetActiveOverlayScheme(Guid overlay);
    [DllImport("kernel32.dll")] static extern IntPtr LocalFree(IntPtr memory);

    static readonly Guid SAVER = new Guid("a1841308-3541-4fab-bc81-f71556f20b4a");
    static readonly Guid BALANCED = new Guid("381b4222-f694-41f0-9685-ff5bb260df2e");
    static readonly Guid HIGH = new Guid("8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c");
    static readonly Guid ULTIMATE = new Guid("e9a42b02-d5df-448d-aa00-03f14749eb61");
    static readonly Guid OVERLAY_ECO = new Guid("961cc777-2547-4f9d-8174-7d86181b8a7a");
    static readonly Guid OVERLAY_BALANCED = Guid.Empty;
    static readonly Guid OVERLAY_PERF = new Guid("ded574b5-45a0-4f42-8737-46345c09c238");

    static Guid ActiveScheme() {
      IntPtr pointer;
      if (PowerGetActiveScheme(IntPtr.Zero, out pointer) != 0) return Guid.Empty;
      Guid scheme = (Guid)Marshal.PtrToStructure(pointer, typeof(Guid));
      LocalFree(pointer);
      return scheme;
    }

    static bool Exists(Guid scheme) {
      uint size = 0;
      return PowerReadFriendlyName(IntPtr.Zero, ref scheme, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, ref size) == 0;
    }

    static string Power() {
      Guid scheme = ActiveScheme();
      if (scheme == SAVER) return "\"eco\"";
      if (scheme == HIGH || scheme == ULTIMATE) return "\"perf\"";
      if (scheme != BALANCED) return "\"other\"";
      Guid overlay;
      if (PowerGetEffectiveOverlayScheme(out overlay) != 0) return "\"balanced\"";
      return overlay == OVERLAY_ECO ? "\"eco\"" : overlay == OVERLAY_PERF ? "\"perf\"" : "\"balanced\"";
    }

    static void SetPower(string mode) {
      Guid plan = mode == "eco" ? SAVER : mode == "perf" ? HIGH : BALANCED;
      if (plan != BALANCED && Exists(plan)) {
        PowerSetActiveScheme(IntPtr.Zero, ref plan);
        return;
      }
      Guid balanced = BALANCED;
      if (ActiveScheme() != BALANCED) PowerSetActiveScheme(IntPtr.Zero, ref balanced);
      PowerSetActiveOverlayScheme(mode == "eco" ? OVERLAY_ECO : mode == "perf" ? OVERLAY_PERF : OVERLAY_BALANCED);
    }

    // --- Lumière nocturne : état gardé par Windows dans le CloudStore (format non documenté,
    // lecture seule : octet 18 à 0x15 = allumée) ---
    const string NIGHT = @"Software\Microsoft\Windows\CurrentVersion\CloudStore\Store\DefaultAccount\Current\default$windows.data.bluelightreduction.bluelightreductionstate\windows.data.bluelightreduction.bluelightreductionstate";

    static string Night() {
      using (RegistryKey key = Registry.CurrentUser.OpenSubKey(NIGHT)) {
        byte[] data = key == null ? null : key.GetValue("Data") as byte[];
        if (data == null || data.Length < 19) return "null";
        return data[18] == 0x15 ? "true" : "false";
      }
    }

    // --- Économiseur de batterie (GetSystemPowerStatus) ---
    [StructLayout(LayoutKind.Sequential)]
    struct PowerStatus {
      public byte ACLineStatus, BatteryFlag, BatteryLifePercent, SystemStatusFlag;
      public int BatteryLifeTime, BatteryFullLifeTime;
    }
    [DllImport("kernel32.dll")] static extern bool GetSystemPowerStatus(out PowerStatus status);

    static string Saver() {
      PowerStatus status;
      if (!GetSystemPowerStatus(out status) || (status.BatteryFlag & 128) != 0 || status.BatteryFlag == 255) return "null";
      return status.SystemStatusFlag == 1 ? "true" : "false";
    }

    // Une lecture qui échoue ne fait pas tomber les autres.
    static string Safe(Func<string> read) {
      try { return read(); } catch { return "null"; }
    }

    static string State() {
      return "{\"wifi\":" + Safe(() => Radio(1)) + ",\"bluetooth\":" + Safe(() => Radio(3)) +
        ",\"night\":" + Safe(Night) + ",\"power\":" + Safe(Power) + ",\"saver\":" + Safe(Saver) + "}";
    }

    public static string Run(string line) {
      try {
        string[] words = line.Split(' ');
        if (words.Length == 3 && words[0] == "radio" && (words[1] == "wifi" || words[1] == "bluetooth") && (words[2] == "on" || words[2] == "off"))
          SetRadio(words[1] == "wifi" ? 1 : 3, words[2] == "on");
        else if (words.Length == 2 && words[0] == "power" && (words[1] == "eco" || words[1] == "balanced" || words[1] == "perf"))
          SetPower(words[1]);
        else if (line != "state") return "{\"error\":\"commande inconnue\"}";
        return State();
      } catch (Exception error) {
        return "{\"error\":\"" + error.GetType().Name + "\"}";
      }
    }
  }
}
