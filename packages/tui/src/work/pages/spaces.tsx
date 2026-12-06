import { TextAttributes } from "@opentui/core"
import { createMemo, createSignal, For, Show } from "solid-js"
import { useRoute } from "../../context/route"
import { useTheme } from "../../context/theme"
import { DialogPrompt } from "../../ui/dialog-prompt"
import { DialogConfirm } from "../../ui/dialog-confirm"
import { useDialog } from "../../ui/dialog"
import { useWork } from "../context"
import { Button, Empty, Hints, PageHeader, SectionTitle } from "../components"
import { Action, HoverRow } from "../hover"
import { useDeploy } from "../dialog-deploy"
import { useMoveIntoSpace } from "../dialog-space"
import { ago, clock, schedule, truncate, until } from "../format"
import { step, useFollowSelection, usePageKeys, usePressed, useRowClick } from "../keys"
import { spaceColor } from "../palette"
import { t } from "../../i18n"

export function SpacesPage(props: { spaceID?: string }) {
  const work = useWork()
  const route = useRoute()
  const dialog = useDialog()
  const deploy = useDeploy()
  const moveInto = useMoveIntoSpace()
  const { theme } = useTheme()
  const spaces = createMemo(() => work.state.spaces)
  const initial = Math.max(
    0,
    spaces().findIndex((item) => item.id === props.spaceID),
  )
  const [selected, setSelected] = createSignal(initial)
  const space = createMemo(() => spaces()[selected()])
  const agents = createMemo(() => work.state.deployments.filter((item) => item.spaceID === space()?.id))
  const events = createMemo(() => work.state.agenda.filter((item) => item.spaceID === space()?.id))
  const latest = (id: string) => work.state.latest.find((run) => run.deploymentID === id)
  const click = useRowClick()
  const pressed = usePressed()
  const follow = useFollowSelection("space", selected)
  const openFirst = () => {
    const agent = agents()[0]
    if (agent) route.navigate({ type: "work", page: "agent", id: agent.id })
  }

  const create = async () => {
    const name = await DialogPrompt.show(dialog, t("New space"), { placeholder: t("Launch prep") })
    if (!name?.trim()) return dialog.clear()
    const goal = await DialogPrompt.show(dialog, t("Goal"), { placeholder: t("ship the launch without surprises") })
    await work.space.create({ name: name.trim(), ...(goal?.trim() ? { goal: goal.trim() } : {}) })
    dialog.clear()
  }

  const moveHere = () => {
    const current = space()
    if (current) void moveInto(current.id)
  }

  const remove = async () => {
    const current = space()
    if (!current) return
    const ok = await DialogConfirm.show(
      dialog,
      t("Remove space"),
      t('Remove "{name}"? Its agents stay deployed.', { name: current.name }),
    )
    if (ok) await work.space.remove(current.id)
  }

  usePageKeys(() => [
    { key: "up,k", desc: t("Previous space"), run: () => setSelected((index) => step(index, -1, spaces().length)) },
    { key: "down,j", desc: t("Next space"), run: () => setSelected((index) => step(index, 1, spaces().length)) },
    { key: "n", desc: t("New space"), run: () => void create() },
    { key: "d", desc: t("Deploy an agent"), run: () => void deploy() },
    { key: "m", desc: t("Move an agent here"), run: moveHere },
    { key: "x", desc: t("Remove space"), run: () => void remove() },
    { key: "return", desc: t("Open first agent"), run: openFirst },
  ])

  return (
    <box flexGrow={1} minHeight={0} paddingLeft={2} paddingRight={2} paddingTop={1}>
      <PageHeader
        title={t("Spaces")}
        subtitle={t("Group agents around a goal, an event or a client.")}
        right={<Button label={t("+ New space")} active onClick={() => void create()} />}
      />
      <box flexDirection="row" flexGrow={1} minHeight={0} gap={3}>
        <scrollbox ref={follow} width={44} flexShrink={0} verticalScrollbarOptions={{ visible: false }}>
          <For each={spaces()}>
            {(item, index) => (
              <HoverRow
                id={`space-${index()}`}
                paddingBottom={1}
                selected={index() === selected()}
                onClick={() => click(index() === selected(), () => setSelected(index()), openFirst)}
              >
                <box flexDirection="row">
                  <text flexGrow={1} wrapMode="none">
                    <span style={{ fg: spaceColor(theme, item.color) }}>◆ </span>
                    <span style={{ fg: theme.text, bold: true }}>{truncate(item.name, 32)}</span>
                  </text>
                  <text fg={theme.textMuted}>
                    {t("{length} agents", {
                      length: work.state.deployments.filter((agent) => agent.spaceID === item.id).length,
                    })}
                  </text>
                </box>
                <Show when={item.goal}>
                  <text fg={theme.textMuted} wrapMode="none">
                    {"  " + truncate(item.goal ?? "", 40)}
                  </text>
                </Show>
              </HoverRow>
            )}
          </For>
          <Show when={spaces().length === 0}>
            <Empty>{t("No spaces yet. Press n to create one, or /demo to load an example workspace.")}</Empty>
          </Show>
        </scrollbox>
        <box flexGrow={1} minHeight={0}>
          <Show when={space()}>
            {(current) => (
              <>
                <text fg={spaceColor(theme, current().color)} attributes={TextAttributes.BOLD}>
                  {"◆ " + current().name}
                </text>
                <text fg={theme.textMuted} wrapMode="word">
                  {current().goal ?? t("No goal yet.")}
                </text>
                <box height={1} />
                <SectionTitle title={t("Agents")} meta={`${agents().length}`} />
                <For each={agents()}>
                  {(agent) => (
                    <HoverRow
                      paddingTop={1}
                      onClick={() => pressed() && route.navigate({ type: "work", page: "agent", id: agent.id })}
                    >
                      <box flexDirection="row">
                        <text flexGrow={1} wrapMode="none">
                          <span style={{ fg: latest(agent.id)?.status === "running" ? theme.warning : theme.success }}>
                            {latest(agent.id)?.status === "running" ? "◐ " : "● "}
                          </span>
                          <span style={{ fg: theme.text }}>{agent.title}</span>
                          <span style={{ fg: theme.textMuted }}>{"  " + schedule(agent.schedule)}</span>
                        </text>
                        <text fg={theme.textMuted}>
                          {`${ago(agent.lastRunAt, work.now())} · ${until(agent.nextRunAt, work.now())}`}
                        </text>
                      </box>
                      <text fg={theme.textMuted} wrapMode="none" paddingLeft={2}>
                        {truncate(latest(agent.id)?.summary ?? agent.task, 100)}
                      </text>
                    </HoverRow>
                  )}
                </For>
                <Show when={agents().length === 0}>
                  <Empty>{t("No agents in this space yet.")}</Empty>
                </Show>
                <box height={1} flexShrink={0} />
                <Action label={t("+ Deploy an agent...")} pad={false} onClick={() => void deploy()} />
                <Show when={work.state.deployments.some((item) => item.spaceID !== current().id)}>
                  <Action label={t("+ Move an agent here...")} pad={false} onClick={moveHere} />
                </Show>
                <box height={1} />
                <SectionTitle title={t("On the agenda")} />
                <For each={events()}>
                  {(event) => (
                    <text fg={theme.text}>
                      <span style={{ fg: theme.textMuted }}>{clock(event.startsAt)} </span>
                      {event.title}
                    </text>
                  )}
                </For>
                <Show when={events().length === 0}>
                  <Empty>{t("Nothing scheduled for this space.")}</Empty>
                </Show>
              </>
            )}
          </Show>
        </box>
      </box>
      <box flexShrink={0} paddingTop={1}>
        <Hints
          items={[
            ["↑↓", "select"],
            ["enter", "open agent", openFirst],
            ["n", "new space", () => void create()],
            ["d", "deploy", () => void deploy()],
            ["m", "move here", moveHere],
            ["x", "remove", () => void remove()],
          ]}
        />
      </box>
    </box>
  )
}
