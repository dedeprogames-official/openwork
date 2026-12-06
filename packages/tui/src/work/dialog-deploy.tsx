import path from "path"
import type { WorkAccess, WorkDeployment } from "@opencode-ai/sdk/v2"
import { WorkSchedule } from "@opencode-ai/core/work/schedule"
import { useLocal } from "../context/local"
import { useRoute } from "../context/route"
import { useSDK } from "../context/sdk"
import { useTuiPaths } from "../context/runtime"
import { DialogPrompt } from "../ui/dialog-prompt"
import { DialogSelect, type DialogSelectOption } from "../ui/dialog-select"
import { useDialog, type DialogContext } from "../ui/dialog"
import { useToast } from "../ui/toast"
import { abbreviateHome } from "../runtime"
import { useWork } from "./context"
import { chooseSpace } from "./dialog-space"
import { ACCESS, schedule as label } from "./format"
import { fill, TEMPLATES, type Template } from "./templates"
import { t } from "../i18n"

/**
 * Instant deploy: describe the agent in one line ("check the beach cam every 10m"), then press enter through
 * folder, space and access defaults. The agent is created and its first run starts right away.
 */
export function useDeploy() {
  const dialog = useDialog()
  const work = useWork()
  const local = useLocal()
  const route = useRoute()
  const sdk = useSDK()
  const paths = useTuiPaths()
  const toast = useToast()

  return async (initial?: string) => {
    const parsed = initial?.trim() ? fromText(initial.trim()) : await start(dialog)
    if (!parsed) return dialog.clear()

    const directory = await chooseFolder(dialog, {
      title: t("Where should it work?"),
      cwd: sdk.directory ?? paths.cwd,
      home: paths.home,
      known: work.state.deployments.map((item) => item.directory),
      ...(parsed.folder === "downloads" ? { current: path.join(paths.home, "Downloads"), note: "suggested" } : {}),
    })
    if (!directory) return dialog.clear()

    const space = await chooseSpace(dialog, work, t("Space"))
    if (space === undefined) return dialog.clear()
    const spaceID = space?.id

    const when = await choose(
      dialog,
      t('When should "{title}" run?', { title: parsed.title }),
      scheduleChoices(parsed.schedule, parsed.note),
    )
    if (when === undefined) return

    // The default from Settings comes first, so Enter keeps it.
    const access = await choose(
      dialog,
      t("What may it do?"),
      accessChoices(parsed.access ?? work.state.defaults.access),
    )
    if (access === undefined) return
    dialog.clear()

    const model = local.model.current()
    const deployment = await work.deploy({
      title: parsed.title,
      task: parsed.task,
      directory,
      schedule: when,
      access,
      ...(spaceID ? { spaceID } : {}),
      ...(model ? { model: { providerID: model.providerID, modelID: model.modelID } } : {}),
    })
    if (!deployment) return
    toast.show({
      variant: "success",
      message: t('Deployed "{title}" · {label}', { title: deployment.title, label: label(deployment.schedule) }),
    })
    route.navigate({ type: "work", page: "agent", id: deployment.id })
  }
}

type Schedule = WorkDeployment["schedule"]
type Draft = {
  title: string
  task: string
  schedule: Schedule
  note: string
  access?: WorkAccess
  folder?: Template["folder"]
}

/** A template, or the one-line description the deploy flow has always taken. Undefined when dismissed. */
async function start(dialog: DialogContext): Promise<Draft | undefined> {
  const template = await choose<Template | null>(dialog, t("Deploy an agent"), [
    { title: t("Describe it yourself…"), value: null, description: t("say what it should do and when, in one line") },
    ...TEMPLATES.map((item) => ({
      title: t(item.title),
      value: item,
      description: t(item.description),
      category: t("Templates"),
    })),
  ])
  if (template === undefined) return
  if (template === null) {
    const text = await DialogPrompt.show(dialog, t("Deploy an agent"), {
      placeholder: t("Check the Half Moon Bay cam every 10m and tell me if it's sunny"),
      description: () => (
        <text>
          {t('Say what it should do and when: "every 10m", "hourly", "every morning at 8", "at 5pm" or "now".')}
        </text>
      ),
    })
    return text?.trim() ? fromText(text.trim()) : undefined
  }
  const answers: Record<string, string> = {}
  for (const ask of template.asks) {
    const answer = await DialogPrompt.show(dialog, t(ask.title), { placeholder: t(ask.placeholder) })
    if (!answer?.trim()) return
    answers[ask.key] = answer.trim()
  }
  return {
    title: t(template.title),
    task: fill(t(template.task), answers),
    schedule: template.schedule,
    note: "suggested",
    access: template.access,
    folder: template.folder,
  }
}

function fromText(text: string): Draft {
  const parsed = WorkSchedule.parse(text, Date.now())
  return { title: parsed.title, task: parsed.task, schedule: parsed.schedule, note: "from your description" }
}

/** The schedules people pick most, with `first` on top so Enter keeps it. */
export function scheduleChoices(first: Schedule, note: string): DialogSelectOption<Schedule>[] {
  return [
    { title: label(first), value: first, description: note },
    ...[
      { type: "interval" as const, every: 10 * 60_000 },
      { type: "interval" as const, every: 60 * 60_000 },
      { type: "daily" as const, at: "08:00" },
      { type: "once" as const, at: Date.now() },
      { type: "manual" as const },
    ]
      .filter((item) => label(item) !== label(first))
      .map((item) => ({ title: label(item), value: item })),
  ]
}

/** The three access levels, `first` on top. */
export function accessChoices(first: WorkAccess): DialogSelectOption<WorkAccess>[] {
  return [
    { title: ACCESS.read, value: "read" as const, description: t("read files, browse the web, post to your inbox") },
    { title: ACCESS.write, value: "write" as const, description: t("also create and edit files in its folder") },
    { title: ACCESS.full, value: "full" as const, description: t("every tool you allow, including shell commands") },
  ].toSorted((a, b) => Number(b.value === first) - Number(a.value === first))
}

/** The current folder and the ones other agents use, or a typed path. Resolves undefined when dismissed. */
export async function chooseFolder(
  dialog: DialogContext,
  input: { title: string; cwd: string; home: string; known: string[]; current?: string; note?: string },
) {
  const first = input.current ?? input.cwd
  const folders = Array.from(new Set([first, input.cwd, ...input.known])).slice(0, 8)
  const folder = await choose<string>(dialog, input.title, [
    ...folders.map((item) => ({
      title: abbreviateHome(item, input.home),
      value: item,
      description:
        item === input.current
          ? (input.note ?? "current")
          : item === input.cwd
            ? t("current folder")
            : t("used by other agents"),
    })),
    { title: t("Other folder…"), value: "", description: t("type a path") },
  ])
  if (folder === undefined) return
  if (folder) return folder
  const typed = await DialogPrompt.show(dialog, t("Folder"), { placeholder: first, value: first })
  return typed?.trim() ? path.resolve(input.cwd, typed.trim()) : undefined
}

export function choose<T>(dialog: DialogContext, title: string, options: DialogSelectOption<T>[]) {
  return new Promise<T | undefined>((resolve) => {
    dialog.replace(
      () => <DialogSelect title={title} options={options} onSelect={(option) => resolve(option.value)} />,
      () => resolve(undefined),
    )
  })
}
