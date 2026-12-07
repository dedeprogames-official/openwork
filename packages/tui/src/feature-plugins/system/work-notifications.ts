import type { WorkState } from "@opencode-ai/sdk/v2"
import type { TuiPlugin } from "@opencode-ai/plugin/tui"
import type { BuiltinTuiPlugin } from "../builtins"
import { t } from "../../i18n"

const id = "internal:work-notifications"

/** What a notification is about: a new inbox message, or an agent run that failed. */
export type WorkAlert = { kind: "message" | "failure"; title: string; message: string }

export type MessageMode = "all" | "important" | "off"

/**
 * The alerts between two snapshots of the work state. The first snapshot only records what exists: opening
 * OpenWork never replays the inbox as notifications.
 */
export function alerts(
  previous: WorkState | undefined,
  next: WorkState,
  settings: { messages: MessageMode; failures: boolean },
): WorkAlert[] {
  if (!previous) return []
  const agent = (deploymentID: string | undefined) =>
    next.deployments.find((item) => item.id === deploymentID)?.title ?? "OpenWork"
  const seen = new Set(previous.messages.map((item) => item.id))
  const failed = new Set([...previous.runs, ...previous.latest].filter(failure).map((item) => item.id))
  const messages = next.messages
    .filter((item) => !seen.has(item.id) && !item.time.read)
    .filter((item) => settings.messages === "all" || (settings.messages === "important" && item.priority === "high"))
    .map((item): WorkAlert => ({ kind: "message", title: agent(item.deploymentID), message: item.title }))
  const failures = settings.failures
    ? Array.from(new Map([...next.runs, ...next.latest].map((item) => [item.id, item])).values())
        .filter((item) => failure(item) && !failed.has(item.id))
        .map(
          (item): WorkAlert => ({
            kind: "failure",
            title: agent(item.deploymentID),
            message: t("Run #{number} failed{value}", {
              number: item.number,
              value: item.error ? `: ${item.error}` : "",
            }),
          }),
        )
    : []
  return [...messages, ...failures]
}

function failure(run: WorkState["runs"][number]) {
  return run.status === "error"
}

const tui: TuiPlugin = async (api) => {
  const state = {
    last: undefined as WorkState | undefined,
    timer: undefined as ReturnType<typeof setTimeout> | undefined,
  }

  const check = async () => {
    const next = (await api.client.work.state().catch(() => undefined))?.data
    if (!next) return
    // Stored values come from disk: check them instead of trusting their type.
    const mode: unknown = api.kv.get("work_notify_messages", "important")
    const failures: unknown = api.kv.get("work_notify_failures", true)
    const found = alerts(state.last, next, {
      messages: mode === "all" || mode === "off" ? mode : "important",
      failures: failures !== false,
    })
    state.last = next
    for (const alert of found)
      void api.attention.notify({
        title: alert.title,
        message: alert.message,
        notification: { when: "blurred" },
        sound: { name: alert.kind === "failure" ? "error" : "done", when: "always" },
      })
  }

  // Updates come in bursts while an agent works; look once things settle.
  const schedule = () => {
    if (state.timer) clearTimeout(state.timer)
    state.timer = setTimeout(() => void check(), 500)
  }
  void check()
  api.event.on("work.updated", schedule)
  // Agents may run in another OpenWork process, which does not reach this event stream.
  const poll = setInterval(() => void check(), 30_000)
  api.lifecycle.onDispose(() => {
    clearInterval(poll)
    if (state.timer) clearTimeout(state.timer)
  })
}

const plugin: BuiltinTuiPlugin = {
  id,
  tui,
}

export default plugin
