import type { PortProtocol } from "../../shared/types"

/** Common ports people forward. One port or range per entry, as a Deco rule holds. */
export interface PortPreset {
  name: string
  port: string
  protocol: PortProtocol
  group: "services" | "games"
}

export const PORT_PRESETS: PortPreset[] = [
  // Services
  { group: "services", name: "HTTP (web)", port: "80", protocol: "TCP" },
  { group: "services", name: "HTTPS (web)", port: "443", protocol: "TCP" },
  { group: "services", name: "SSH", port: "22", protocol: "TCP" },
  { group: "services", name: "FTP", port: "21", protocol: "TCP" },
  { group: "services", name: "Remote Desktop (RDP)", port: "3389", protocol: "TCP" },
  { group: "services", name: "VNC", port: "5900", protocol: "TCP" },
  { group: "services", name: "WireGuard", port: "51820", protocol: "UDP" },
  { group: "services", name: "OpenVPN", port: "1194", protocol: "UDP" },
  { group: "services", name: "Plex", port: "32400", protocol: "TCP" },
  { group: "services", name: "Jellyfin", port: "8096", protocol: "TCP" },
  { group: "services", name: "Home Assistant", port: "8123", protocol: "TCP" },
  { group: "services", name: "Synology DSM (HTTPS)", port: "5001", protocol: "TCP" },
  { group: "services", name: "BitTorrent", port: "6881", protocol: "ALL" },
  { group: "services", name: "Mail (SMTP)", port: "25", protocol: "TCP" },
  { group: "services", name: "DNS", port: "53", protocol: "ALL" },
  // Games
  { group: "games", name: "Minecraft (Java)", port: "25565", protocol: "TCP" },
  { group: "games", name: "Minecraft (Bedrock)", port: "19132", protocol: "UDP" },
  { group: "games", name: "Xbox Live", port: "3074", protocol: "ALL" },
  { group: "games", name: "PlayStation Network", port: "3478-3480", protocol: "ALL" },
  { group: "games", name: "Counter-Strike 2 / Source", port: "27015", protocol: "ALL" },
  { group: "games", name: "Terraria", port: "7777", protocol: "TCP" },
  { group: "games", name: "Satisfactory", port: "7777", protocol: "ALL" },
  { group: "games", name: "ARK: Survival Evolved", port: "7777-7778", protocol: "UDP" },
  { group: "games", name: "Valheim", port: "2456-2458", protocol: "UDP" },
  { group: "games", name: "Rust", port: "28015", protocol: "UDP" },
  { group: "games", name: "Palworld", port: "8211", protocol: "UDP" },
  { group: "games", name: "Factorio", port: "34197", protocol: "UDP" },
  { group: "games", name: "Enshrouded", port: "15636-15637", protocol: "UDP" },
  { group: "games", name: "Project Zomboid", port: "16261-16262", protocol: "UDP" },
  { group: "games", name: "7 Days to Die", port: "26900-26902", protocol: "ALL" },
  { group: "games", name: "Space Engineers", port: "27016", protocol: "UDP" },
]
