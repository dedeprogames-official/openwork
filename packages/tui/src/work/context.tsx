import type {
  WorkAgendaCreate,
  WorkDefaultsPatch,
  WorkDeploymentCreate,
  WorkDeploymentPatch,
  WorkSpaceCreate,
  WorkState,
  WorkVersion,
} from "@opencode-ai/sdk/v2"
import { WorkBackground } from "@opencode-ai/core/work/background"
import { createEffect, createSignal, onCleanup } from "solid-js"
import { createStore, reconcile } from "solid-js/store"
import { createSimpleContext } from "../context/helper"
import { useEvent } from "../context/event"
import { useKV } from "../context/kv"
import { useSDK } from "../context/sdk"
import { useToast } from "../ui/toast"
import { LOCALES, resolve, setLocale, t, tn } from "../i18n"

const empty: WorkState = {
  now: 0,
  paused: false,
  defaults: { access: "read", runOnDeploy: true },
  spaces: [],
  deployments: [],
  latest: [],
  runs: [],
  upcoming: [],
  messages: [],
  todos: [],
  agenda: [],
  memories: [],
  permissions: [],
  usage: { today: { tokens: 0, cost: 0 }, hour: { tokens: 0, cost: 0 }, providers: [], runsToday: 0, runsRemaining: 0 },
}

/** OpenWork dashboard state: loaded from `/work/state`, refreshed on `work.updated` and session activity. */
export const { use: useWork, provider: WorkProvider } = createSimpleContext({
  name: "Work",
  init: () => {
    const sdk = useSDK()
    const event = useEvent()
    const toast = useToast()
    const kv = useKV()
    const [store, setStore] = createStore({ state: empty, loaded: false })
    const [now, setNow] = createSignal(Date.now())
    const [version, setVersion] = createSignal<WorkVersion>()
    const timer = { refresh: undefined as ReturnType<typeof setTimeout> | undefined }
    const update = { checked: false }

    const checkVersion = () => {
      if (update.checked) return
      update.checked = true
      void sdk.client.work
        .version()
        .then((result) => {
          if (result.data) setVersion(result.data)
        })
        .catch(() => undefined)
    }

    const refresh = () =>
      sdk.client.work
        .state()
        .then((result) => {
          if (!result.data) return
          setStore("state", reconcile(result.data))
          setStore("loaded", true)
        })
        .catch(() => undefined)

    const schedule = () => {
      if (timer.refresh) clearTimeout(timer.refresh)
      timer.refresh = setTimeout(() => void refresh(), 150)
    }

    // Report failures without throwing: the dashboard keeps showing the last known state.
    const act = <T,>(promise: Promise<{ data?: T; error?: unknown }>, success?: string) =>
      promise
        .then((result) => {
          if (result.error) {
            toast.show({ variant: "error", message: message(result.error) })
            return
          }
          if (success) toast.show({ variant: "success", message: success })
          schedule()
          return result.data
        })
        .catch((error) => {
          toast.show({ variant: "error", message: message(error) })
          return undefined
        })

    void refresh()

    const language = { applied: false }
    createEffect(() => {
      if (!kv.ready || !store.loaded || language.applied) return
      language.applied = true
      const setting = kv.get("language", "auto")
      const code = resolve(setting)
      void setLocale(code)
      const english = LOCALES.find((item) => item.code === code)?.english ?? "English"
      const wanted = english === "English" ? undefined : english
      if (store.state.defaults.language !== wanted)
        void sdk.client.work.defaults({ workDefaultsPatch: { language: wanted ?? "" } }).catch(() => undefined)
    })

    // A newer release is looked up once a day at start, and announced once per version.
    createEffect(() => {
      if (!kv.ready || update.checked) return
      const last = kv.get("update_checked_at", 0)
      if (typeof last === "number" && Date.now() - last < DAY) return
      kv.set("update_checked_at", Date.now())
      checkVersion()
    })
    createEffect(() => {
      const found = version()
      if (!found?.available || !found.latest || kv.get("update_announced") === found.latest) return
      kv.set("update_announced", found.latest)
      toast.show({
        variant: "info",
        message: t("OpenWork v{latest} is available: open Settings to update", { latest: found.latest }),
        duration: 8000,
      })
    })
    // This process schedules the agents now; one left running in the background since OpenWork closed steps down.
    void WorkBackground.stop().then((stopped) => {
      if (stopped)
        toast.show({
          variant: "info",
          message: t("OpenWork took over the agents that ran in the background while it was closed"),
        })
    })
    const unsubscribe = event.on("work.updated", schedule)
    // Agents may run in another OpenWork process; poll so its runs still show up here.
    const poll = setInterval(() => void refresh(), 15_000)
    const tick = setInterval(() => setNow(Date.now()), 1_000)
    onCleanup(() => {
      unsubscribe?.()
      clearInterval(poll)
      clearInterval(tick)
      if (timer.refresh) clearTimeout(timer.refresh)
    })

    return {
      get state() {
        return store.state
      },
      get loaded() {
        return store.loaded
      },
      now,
      refresh,
      /** Installed and newest version, once `checkVersion` has asked GitHub. */
      version,
      checkVersion,
      pause: (paused: boolean) =>
        act(sdk.client.work.pause({ workPauseInput: { paused } }), paused ? "Agents paused" : "Agents resumed"),
      demo: (directory: string) => act(sdk.client.work.demo({ workDemoInput: { directory } })),
      defaults: (patch: WorkDefaultsPatch) => act(sdk.client.work.defaults({ workDefaultsPatch: patch })),
      deploy: (input: WorkDeploymentCreate) => act(sdk.client.work.deployment.create({ workDeploymentCreate: input })),
      update: (deploymentID: string, patch: WorkDeploymentPatch) =>
        act(sdk.client.work.deployment.update({ deploymentID, workDeploymentPatch: patch })),
      remove: (deploymentID: string) => act(sdk.client.work.deployment.remove({ deploymentID }), "Agent removed"),
      run: (deploymentID: string) => act(sdk.client.work.deployment.run({ deploymentID })),
      chat: (deploymentID: string) => act(sdk.client.work.deployment.chat({ deploymentID })),
      space: {
        create: (input: WorkSpaceCreate) => act(sdk.client.work.space.create({ workSpaceCreate: input })),
        remove: (spaceID: string) => act(sdk.client.work.space.remove({ spaceID }), "Space removed"),
      },
      message: {
        read: (messageID: string) =>
          act(sdk.client.work.message.update({ messageID, workMessagePatch: { read: true } })),
        done: (messageID: string, done: boolean) =>
          act(sdk.client.work.message.update({ messageID, workMessagePatch: { done } })),
        remove: (messageID: string) => act(sdk.client.work.message.remove({ messageID })),
        clear: (done: boolean) =>
          act(sdk.client.work.message.clear({ workMessageClear: { done } })).then((result) => {
            if (result)
              toast.show({
                variant: "success",
                message: tn(Number(result.removed), "Removed {count} message", "Removed {count} messages"),
              })
            return result
          }),
      },
      todo: {
        add: (content: string) => act(sdk.client.work.todo.create({ workTodoCreate: { content } })),
        toggle: (todoID: string, done: boolean) =>
          act(sdk.client.work.todo.update({ todoID, workTodoPatch: { done } })),
        remove: (todoID: string) => act(sdk.client.work.todo.remove({ todoID })),
      },
      agenda: {
        add: (input: WorkAgendaCreate) => act(sdk.client.work.agenda.create({ workAgendaCreate: input })),
        remove: (agendaID: string) => act(sdk.client.work.agenda.remove({ agendaID })),
      },
      memory: {
        save: (content: string) =>
          act(sdk.client.work.memory.create({ workMemoryCreate: { content, source: "you" } }), "Remembered"),
        remove: (memoryID: string) => act(sdk.client.work.memory.remove({ memoryID })),
      },
      permission: {
        remove: (permissionID: string) =>
          act(sdk.client.work.permission.remove({ permissionID }), "OpenWork will ask again next time"),
      },
    }
  },
})

export type WorkContext = ReturnType<typeof useWork>

const DAY = 24 * 60 * 60 * 1000

/**
 * Shows the interface in a language and tells the server, so agents (also those running while OpenWork is closed)
 * write to the user in it.
 */
export async function applyLanguage(setting: unknown, work: { defaults: (patch: WorkDefaultsPatch) => unknown }) {
  const code = resolve(setting)
  await setLocale(code)
  const english = LOCALES.find((item) => item.code === code)?.english ?? "English"
  await work.defaults({ language: english === "English" ? "" : english })
}

export function message(error: unknown) {
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string")
    return error.message
  if (error && typeof error === "object" && "data" in error) return message(error.data)
  return String(error)
}
