import { cached } from '../db.ts'
import { fetchJson } from '../util.ts'

type HdConfig = {
  camera?: { id?: string; status?: { online?: boolean } }
}

export type HdCamera = { cameraId: string; online: boolean }

async function fetchConfig(playerId: string): Promise<HdCamera> {
  const data = await fetchJson<HdConfig>(`https://manage.hdrelay.com/player/${playerId}`, { timeout: 20_000 })
  const cameraId = data.camera?.id
  if (!cameraId) throw new Error('no camera id in hdrelay config')
  return { cameraId, online: data.camera?.status?.online !== false }
}

/** Player id -> camera id. Stable for the season, so cache for 12h. */
export async function resolveHdCamera(playerId: string) {
  return cached<HdCamera>(`hdrelay:${playerId}`, 12 * 3600_000, () => fetchConfig(playerId))
}

export function hdPreviewUrl(cameraId: string): string {
  return `https://b15b.hdrelay.com/camera/${cameraId}/get_image?size=800x450`
}
