import fs from 'node:fs'
import type { Rectangle } from 'electron'
import { z } from 'zod'
import { atomic } from './store'

const shape = z.object({
  width: z.int().positive(),
  height: z.int().positive(),
  x: z.int(),
  y: z.int(),
  maximized: z.boolean(),
})
export function loadWindow(file: string) {
  try {
    return shape.parse(JSON.parse(fs.readFileSync(file, 'utf8')))
  } catch {
    return undefined
  }
}
export function saveWindow(file: string, bounds: Rectangle, maximized: boolean) {
  atomic(file, JSON.stringify({ ...bounds, maximized }))
}
export function clampWindow(area: Rectangle, prior?: Rectangle) {
  const minWidth = Math.min(980, area.width),
    minHeight = Math.min(650, area.height)
  const width = Math.min(area.width, Math.max(minWidth, prior?.width ?? 1320))
  const height = Math.min(area.height, Math.max(minHeight, prior?.height ?? 895))
  const x = Math.max(
    area.x,
    Math.min(area.x + area.width - width, prior?.x ?? Math.round(area.x + (area.width - width) / 2)),
  )
  const y = Math.max(
    area.y,
    Math.min(area.y + area.height - height, prior?.y ?? Math.round(area.y + (area.height - height) / 2)),
  )
  return { x, y, width, height, minWidth, minHeight }
}
