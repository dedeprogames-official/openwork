import type { WorkDeploymentPatch } from "@opencode-ai/sdk/v2"
import { WorkSchedule } from "@opencode-ai/core/work/schedule"
import { useData } from "../context/data"
import { useSDK } from "../context/sdk"
import { useSync } from "../context/sync"
import { useTuiPaths } from "../context/runtime"
import { abbreviateHome } from "../runtime"
import { DialogPrompt } from "../ui/dialog-prompt"
import { useDialog, type DialogContext } from "../ui/dialog"
import { useWork } from "./context"
import { accessChoices, choose, chooseFolder, scheduleChoices } from "./dialog-deploy"
import { chooseSpace } from "./dialog-space"
import { ACCESS, schedule as label, truncate } from "./format"
import { t } from "../i18n"

type Field = "title" | "task" | "schedule" | "access" | "directory" | "space" | "model" | "skill"
type Agent = ReturnType<typeof useWork>["state"]["deployments"][number]

/**
 * Change an agent in place: pick a field, answer one question, and the list comes back with the new value. Its
 * runs, chat and space stay as they are; a new schedule takes effect from now.
 */
export function useEditAgent() {
  const dialog = useDialog()
  const work = useWork()
  const sync = useSync()
  const data = useData()
  const sdk = useSDK()
  const paths = useTuiPaths()

  const modelName = (model: Agent["model"]) => {
    if (!model) return "Default model"
    const provider = sync.data.provider.find((item) => item.id === model.providerID)
    return `${provider?.models[model.modelID]?.name ?? model.modelID} · ${provider?.name ?? model.providerID}`
  }

  const ask = async (field: Field, agent: Agent): Promise<WorkDeploymentPatch | undefined> => {
    if (field === "title" || field === "task") {
      const value = await DialogPrompt.show(dialog, field === "title" ? t("Name") : t("Task"), {
        value: agent[field],
        placeholder: agent[field],
      })
      return value?.trim() ? { [field]: value.trim() } : undefined
    }
    if (field === "schedule") return askSchedule(dialog, agent)
    if (field === "access") {
      const access = await choose(dialog, t("What may it do?"), accessChoices(agent.access))
      return access ? { access } : undefined
    }
    if (field === "directory") {
      const directory = await chooseFolder(dialog, {
        title: t("Where should it work?"),
        cwd: sdk.directory ?? paths.cwd,
        home: paths.home,
        known: work.state.deployments.map((item) => item.directory),
        current: agent.directory,
      })
      return directory ? { directory } : undefined
    }
    if (field === "space") {
      const space = await chooseSpace(dialog, work, t("Space"), agent.spaceID)
      return space === undefined ? undefined : { spaceID: space?.id ?? null }
    }
    if (field === "model") {
      const model = await choose(dialog, t("Model"), [
        { title: t("Default model"), value: null, description: t("the model chats use") },
        ...sync.data.provider.flatMap((provider) =>
          Object.entries(provider.models)
            .filter(([, info]) => info.status !== "deprecated")
            .map(([id, info]) => ({
              title: info.name ?? id,
              value: { providerID: provider.id, modelID: id },
              category: provider.name,
            })),
        ),
      ])
      return model === undefined ? undefined : { model }
    }
    const skills = data.location.skill.list() ?? []
    const skill = await choose(dialog, t("Skill"), [
      { title: t("None"), value: null, description: t("no skill is loaded for its runs") },
      ...skills.map((item) => ({ title: item.name, value: item.name, description: item.description })),
    ])
    return skill === undefined ? undefined : { skill }
  }

  return async (id: string) => {
    for (;;) {
      const agent = work.state.deployments.find((item) => item.id === id)
      if (!agent) return dialog.clear()
      const space = work.state.spaces.find((item) => item.id === agent.spaceID)
      const field = await choose<Field>(dialog, t('Edit "{truncate}"', { truncate: truncate(agent.title, 40) }), [
        { title: t("Name"), value: "title", description: truncate(agent.title, 60) },
        { title: t("Task"), value: "task", description: truncate(agent.task, 60) },
        { title: t("When"), value: "schedule", description: label(agent.schedule) },
        { title: t("Access"), value: "access", description: ACCESS[agent.access] },
        { title: t("Folder"), value: "directory", description: abbreviateHome(agent.directory, paths.home) },
        { title: t("Space"), value: "space", description: space?.name ?? t("No space") },
        { title: t("Model"), value: "model", description: modelName(agent.model) },
        { title: t("Skill"), value: "skill", description: agent.skill ?? t("None") },
      ])
      if (!field) return
      const patch = await ask(field, agent)
      // A step dismissed with esc goes back to the list instead of closing everything.
      if (!patch) continue
      await work.update(id, patch)
      await work.refresh()
    }
  }
}

async function askSchedule(dialog: DialogContext, agent: Agent): Promise<WorkDeploymentPatch | undefined> {
  // `null` stands for "Describe it…": a schedule is never null.
  const picked = await choose<Agent["schedule"] | null>(dialog, t("When should it run?"), [
    ...scheduleChoices(agent.schedule, "current"),
    { title: t("Describe it…"), value: null, description: t('"every 2h", "every morning at 9", "at 5pm"') },
  ])
  if (picked === undefined) return
  if (picked) return { schedule: picked }
  const text = await DialogPrompt.show(dialog, t("When should it run?"), { placeholder: t("every morning at 9") })
  if (!text?.trim()) return
  return { schedule: WorkSchedule.parse(text, Date.now()).schedule }
}
