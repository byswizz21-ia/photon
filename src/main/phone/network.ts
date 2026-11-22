// Réseau local pour le partage avec le téléphone : adresse IPv4 privée de la carte connectée,
// et refus si Windows classe ce réseau en « Public » (Wi-Fi de gare, de café…).
import { execFile } from 'node:child_process'

export interface NetworkProfile {
  alias: string // nom de la carte (« Wi-Fi », « Ethernet »)
  category: string // Public, Private ou DomainAuthenticated
  connectivity: string // IPv4Connectivity : Internet, LocalNetwork, NoTraffic…
  ip: string
}

export type NetworkChoice = { ok: true; ip: string; alias: string } | { ok: false; error: string }

// 10/8, 172.16/12, 192.168/16 : jamais une adresse joignable depuis Internet.
export function isPrivateIPv4(ip: string): boolean {
  const parts = ip.split('.').map(Number)
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false
  }
  const [a, b] = parts as [number, number, number, number]
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
}

const RANK: Record<string, number> = { Internet: 0, LocalNetwork: 1 }

export function pickNetwork(profiles: NetworkProfile[]): NetworkChoice {
  const usable = profiles
    .filter((p) => isPrivateIPv4(p.ip))
    .sort((a, b) => (RANK[a.connectivity] ?? 2) - (RANK[b.connectivity] ?? 2))
  if (!usable.length) return { ok: false, error: 'Aucun réseau local. Connecte le PC au Wi-Fi.' }
  const chosen = usable.find((p) => p.category !== 'Public')
  if (!chosen) {
    return {
      ok: false,
      error:
        'Réseau « Public » : partage refusé. Si c’est ton Wi-Fi, passe-le en « Privé » (Paramètres › Réseau).'
    }
  }
  return { ok: true, ip: chosen.ip, alias: chosen.alias }
}

const SCRIPT = `$ErrorActionPreference = 'SilentlyContinue'
$list = @(Get-NetConnectionProfile | ForEach-Object { $p = $_
  Get-NetIPAddress -InterfaceIndex $p.InterfaceIndex -AddressFamily IPv4 | ForEach-Object {
    [pscustomobject]@{ alias = [string]$p.InterfaceAlias; category = [string]$p.NetworkCategory
      connectivity = [string]$p.IPv4Connectivity; ip = [string]$_.IPAddress } } })
ConvertTo-Json -InputObject $list -Compress`

export function parseProfiles(out: string): NetworkProfile[] {
  try {
    const raw: unknown = JSON.parse(out)
    return (Array.isArray(raw) ? raw : [raw]).filter(
      (p): p is NetworkProfile =>
        typeof p === 'object' &&
        p !== null &&
        ['alias', 'category', 'connectivity', 'ip'].every(
          (key) => typeof (p as Record<string, unknown>)[key] === 'string'
        )
    )
  } catch {
    return []
  }
}

export function localNetwork(): Promise<NetworkChoice> {
  return new Promise((resolve) =>
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', SCRIPT],
      { windowsHide: true, timeout: 10_000 },
      (error, out) =>
        resolve(
          error
            ? { ok: false, error: 'Réseau illisible (PowerShell).' }
            : pickNetwork(parseProfiles(out))
        )
    )
  )
}
