import type { ClientMeshUpdate, DecoRoom, RoomUpdate } from "./types.ts"

// Shared by the server and the static demo build: no Node imports here.

type Body = Record<string, unknown>

/** The rooms the Deco app offers indoors, in its order (it adds "custom" for a name of your own). */
export const ROOMS: DecoRoom[] = ["living_room", "bedroom", "master_bedroom", "office", "kitchen", "hallway", "study", "study_room", "basement", "garage", "family_room"]
const ALL_ROOMS = new Set<string>([...ROOMS, "garden", "front_door", "back_yard", "custom"])

export const ROOM_NAME_MAX = 64

const MAC = /^([0-9A-F]{2}-){5}[0-9A-F]{2}$/

export function parseRoomUpdate(b: Body): RoomUpdate | null {
  if (typeof b.room !== "string" || !ALL_ROOMS.has(b.room)) return null
  if (b.room !== "custom") return { room: b.room as DecoRoom }
  const custom = typeof b.custom === "string" ? b.custom.trim() : ""
  return custom && custom.length <= ROOM_NAME_MAX ? { room: "custom", custom } : null
}

export function parseClientMeshUpdate(b: Body): ClientMeshUpdate | null {
  const u: ClientMeshUpdate = {}
  if ("roaming" in b) {
    if (typeof b.roaming !== "boolean") return null
    u.roaming = b.roaming
  }
  if ("preferredNode" in b) {
    if (b.preferredNode !== null && (typeof b.preferredNode !== "string" || !MAC.test(b.preferredNode))) return null
    u.preferredNode = b.preferredNode as string | null
  }
  return Object.keys(u).length ? u : null
}
