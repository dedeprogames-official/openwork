import type { WorkAccess, WorkDeployment } from "@opencode-ai/sdk/v2"
import { msg, t, tag } from "../i18n"

const SECOND = 1_000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

export function ago(time: number | undefined, now: number) {
  if (time === undefined) return t("not run yet")
  const delta = Math.max(0, now - time)
  if (delta < MINUTE) return t("just now")
  if (delta < HOUR) return t("{count}m ago", { count: Math.floor(delta / MINUTE) })
  if (delta < DAY) return t("{count}h ago", { count: Math.floor(delta / HOUR) })
  return t("{count}d ago", { count: Math.floor(delta / DAY) })
}

export function until(time: number | undefined, now: number) {
  if (time === undefined) return t("not scheduled")
  const delta = time - now
  if (delta <= 0) return t("due now")
  if (delta < 2 * MINUTE) return t("in {count}s", { count: Math.ceil(delta / SECOND) })
  if (delta < HOUR) return t("in {count}m", { count: Math.round(delta / MINUTE) })
  if (delta < DAY) return t("in {count}h", { count: Math.round(delta / HOUR) })
  return t("in {count}d", { count: Math.round(delta / DAY) })
}

export function clock(time: number) {
  const date = new Date(time)
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`
}

export function day(time: number) {
  return new Date(time).toLocaleDateString(tag(), { weekday: "long", month: "long", day: "numeric" })
}

export function tokens(value: number) {
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)}B`
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`
  return String(Math.round(value))
}

export function money(value: number) {
  if (value >= 100) return `$${Math.round(value).toLocaleString("en-US")}`
  if (value >= 1) return `$${value.toFixed(2)}`
  if (value === 0) return "$0"
  return `$${value.toFixed(3)}`
}

export function count(value: number) {
  return value.toLocaleString(tag())
}

export function schedule(input: WorkDeployment["schedule"]) {
  if (input.type === "manual") return t("on demand")
  if (input.type === "once") return t("once")
  if (input.type === "daily") return t("daily at {at}", { at: input.at })
  return t("every {duration}", { duration: duration(input.every) })
}

export function duration(ms: number) {
  if (ms % DAY === 0) return `${ms / DAY}d`
  if (ms % HOUR === 0) return `${ms / HOUR}h`
  if (ms % MINUTE === 0) return `${ms / MINUTE}m`
  return `${Math.round(ms / SECOND)}s`
}

export function kind(input: WorkDeployment["schedule"]) {
  if (input.type === "interval") return t("monitoring")
  if (input.type === "daily") return t("routine")
  if (input.type === "once") return t("task")
  return t("on demand")
}

const ACCESS_LABELS: Record<WorkAccess, string> = {
  read: msg("read + network"),
  write: msg("read + write + network"),
  full: msg("full access"),
}

/** Access levels as shown to people, in the interface language. */
export const ACCESS: Readonly<Record<WorkAccess, string>> = {
  get read() {
    return t(ACCESS_LABELS.read)
  },
  get write() {
    return t(ACCESS_LABELS.write)
  },
  get full() {
    return t(ACCESS_LABELS.full)
  },
}

export function truncate(text: string, width: number) {
  if (width <= 1) return ""
  const line = text.replace(/\s+/g, " ").trim()
  // Measured in terminal cells: CJK takes two, combining marks none.
  if (Bun.stringWidth(line) <= width) return line
  const out: string[] = []
  let used = 0
  for (const char of new Intl.Segmenter().segment(line)) {
    const size = Bun.stringWidth(char.segment)
    if (used + size > width - 1) break
    out.push(char.segment)
    used += size
  }
  return out.join("").trimEnd() + "…"
}
