import { RGBA, TextAttributes, type InputRenderable, type ScrollBoxRenderable } from "@opentui/core"
import { useTerminalDimensions } from "@opentui/solid"
import { InstallationVersion } from "@opencode-ai/core/installation/version"
import { createEffect, createMemo, createSignal, For, on, onMount, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { DialogAgent } from "../component/dialog-agent"
import { DialogModel } from "../component/dialog-model"
import { DialogProvider } from "../component/dialog-provider"
import { DialogStatus } from "../component/dialog-status"
import { DialogThemeList } from "../component/dialog-theme-list"
import { useCloseAndUpgrade } from "../context/exit"
import { useTuiConfig } from "../config"
import { useKV } from "../context/kv"
import { useLocal } from "../context/local"
import { useRoute } from "../context/route"
import { useTuiPaths } from "../context/runtime"
import { useSDK } from "../context/sdk"
import { useSync } from "../context/sync"
import { selectedForeground, tint, useTheme } from "../context/theme"
import { COMMAND_PALETTE_COMMAND, useBindings, useOpencodeKeymap } from "../keymap"
import { abbreviateHome } from "../runtime"
import { useDialog } from "../ui/dialog"
import { DialogConfirm } from "../ui/dialog-confirm"
import { applyLanguage, useWork } from "./context"
import { ACCESS } from "./format"
import { Button } from "./components"
import { choose } from "./dialog-deploy"
import { useIntegrations } from "./dialog-integration"
import { Action, hoverFill, useHover } from "./hover"
import { detect, languageName, LOCALES, t } from "../i18n"

export type SettingsSection = "general" | "chat" | "agents" | "models" | "integrations" | "permissions" | "about"

type Setting =
  | { kind: "toggle"; label: string; description: string; value: () => boolean; set: (value: boolean) => void }
  | {
      kind: "choice"
      label: string
      description: string
      value: () => string
      options: ReadonlyArray<{ value: string; label: string }>
      set: (value: string) => void
    }
  | { kind: "action"; label: string; description: string; value?: () => string; accent?: boolean; run: () => void }
  | { kind: "info"; label: string; description?: string; value: () => string }

type Section = {
  id: SettingsSection
  label: string
  icon: string
  description: string
  settings: Setting[]
  /** A button at the top right of the section, for the thing most people come here to do. */
  action?: { label: string; run: () => void }
}

/** Settings in the shape most chat apps use: sections on the left, the selected section's settings on the right. */
function DialogSettings(props: { sections: () => Section[]; section?: SettingsSection }) {
  const dialog = useDialog()
  const { theme } = useTheme()
  const dimensions = useTerminalDimensions()
  const tuiConfig = useTuiConfig()
  const sections = createMemo(props.sections)
  const [store, setStore] = createStore({ section: props.section ?? "general", index: 0, filter: "" })
  let input: InputRenderable | undefined
  let scroll: ScrollBoxRenderable | undefined

  onMount(() => dialog.setSize("xlarge"))

  const query = () => store.filter.trim().toLowerCase()
  const current = createMemo(() => sections().find((item) => item.id === store.section) ?? sections()[0])
  // While searching, the right side lists matches from every section.
  const rows = createMemo(() => {
    const words = query().split(/\s+/).filter(Boolean)
    if (!words.length) return current().settings.map((setting) => ({ setting, section: current() }))
    return sections().flatMap((section) =>
      section.settings
        .filter((setting) => {
          const haystack = `${setting.label} ${setting.description ?? ""} ${section.label}`.toLowerCase()
          return words.every((word) => haystack.includes(word))
        })
        .map((setting) => ({ setting, section })),
    )
  })
  const selected = () => rows()[store.index]

  createEffect(
    on(
      () => rows().length,
      (count) => {
        if (store.index >= count) setStore("index", Math.max(0, count - 1))
      },
    ),
  )
  createEffect(
    on(
      () => store.index,
      (index) => scroll?.scrollChildIntoView(`setting-${index}`),
    ),
  )

  const move = (delta: number) => {
    const count = rows().length
    if (count) setStore("index", (store.index + delta + count) % count)
  }
  // Clicks move focus off the search field; bring it back so typing still searches and Enter still works.
  const refocus = () =>
    setTimeout(() => {
      if (input && !input.isDestroyed) input.focus()
    }, 1)
  const showSection = (id: SettingsSection) => {
    if (input) input.value = ""
    setStore({ section: id, index: 0, filter: "" })
  }
  const cycleSection = (delta: number) => {
    const list = sections()
    const index = list.findIndex((item) => item.id === current().id)
    showSection(list[(index + delta + list.length) % list.length].id)
  }

  // The same commands and keys as every other list dialog, so custom keybinds apply here too.
  useBindings(() => ({
    commands: [
      { name: "dialog.select.prev", title: t("Previous setting"), category: t("Dialog"), run: () => move(-1) },
      { name: "dialog.select.next", title: t("Next setting"), category: t("Dialog"), run: () => move(1) },
      {
        name: "dialog.select.submit",
        title: t("Change setting"),
        category: t("Dialog"),
        run: () => change(selected()?.setting),
      },
    ],
    bindings: [
      ...tuiConfig.keybinds.gather("dialog.select", [
        "dialog.select.prev",
        "dialog.select.next",
        "dialog.select.submit",
      ]),
      { key: "tab", desc: t("Next section"), group: "Settings", cmd: () => cycleSection(1) },
      { key: "shift+tab", desc: t("Previous section"), group: "Settings", cmd: () => cycleSection(-1) },
    ],
  }))

  const height = () => Math.max(14, Math.min(32, dimensions().height - Math.floor(dimensions().height / 4) - 3))
  // Narrow terminals keep only the section icons on the left.
  const compact = () => dimensions().width < 96

  return (
    <box height={height()} gap={1} paddingBottom={1}>
      <box flexDirection="row" justifyContent="space-between" paddingLeft={4} paddingRight={4} flexShrink={0}>
        <text fg={theme.text} attributes={TextAttributes.BOLD}>
          {t("Settings")}
        </text>
        <Action label={t("esc")} base={theme.backgroundPanel} onClick={() => dialog.clear()} />
      </box>
      <box flexDirection="row" flexGrow={1} minHeight={0} paddingLeft={2} paddingRight={2} gap={2}>
        <box width={compact() ? 7 : 24} flexShrink={0} gap={1}>
          <box flexDirection="row" paddingLeft={1} backgroundColor={theme.backgroundElement} flexShrink={0}>
            <text fg={theme.textMuted} flexShrink={0} selectable={false}>
              {"⌕ "}
            </text>
            <input
              flexGrow={1}
              placeholder={compact() ? "" : t("Search settings")}
              placeholderColor={theme.textMuted}
              backgroundColor={theme.backgroundElement}
              focusedBackgroundColor={theme.backgroundElement}
              focusedTextColor={theme.text}
              cursorColor={theme.primary}
              cursorStyle={tuiConfig.cursor}
              onInput={(value) => setStore({ filter: value, index: 0 })}
              ref={(ref: InputRenderable) => {
                input = ref
                setTimeout(() => {
                  if (input && !input.isDestroyed) input.focus()
                }, 1)
              }}
            />
          </box>
          <box flexShrink={0}>
            <For each={sections()}>
              {(section) => (
                <SectionItem
                  section={section}
                  active={!query() && section.id === current().id}
                  compact={compact()}
                  onPress={() => {
                    showSection(section.id)
                    refocus()
                  }}
                />
              )}
            </For>
          </box>
        </box>
        <box flexGrow={1} minWidth={0} minHeight={0}>
          <box flexDirection="row" paddingLeft={2} gap={2} flexShrink={0}>
            <box flexGrow={1} minWidth={0}>
              <text fg={theme.text} attributes={TextAttributes.BOLD} wrapMode="none">
                {query() ? t('Results for "{trim}"', { trim: store.filter.trim() }) : current().label}
              </text>
              <text fg={theme.textMuted} wrapMode="none">
                {query() ? `${rows().length} ${rows().length === 1 ? "setting" : "settings"}` : current().description}
              </text>
            </box>
            <Show when={!query() ? current().action : undefined}>
              {(action) => (
                <box flexShrink={0}>
                  <Button
                    label={action().label}
                    active
                    onClick={() => {
                      action().run()
                      refocus()
                    }}
                  />
                </box>
              )}
            </Show>
          </box>
          <box height={1} flexShrink={0} />
          <scrollbox
            flexGrow={1}
            minHeight={0}
            verticalScrollbarOptions={{ visible: false }}
            ref={(ref: ScrollBoxRenderable) => (scroll = ref)}
          >
            <For each={rows()}>
              {(row, index) => (
                <box id={`setting-${index()}`} paddingBottom={1} flexShrink={0}>
                  <SettingRow
                    setting={row.setting}
                    section={query() ? row.section.label : undefined}
                    active={index() === store.index}
                    onHover={() => setStore("index", index())}
                    onPress={() => {
                      setStore("index", index())
                      change(row.setting)
                      refocus()
                    }}
                  />
                </box>
              )}
            </For>
            <Show when={!rows().length}>
              <text fg={theme.textMuted} paddingLeft={2}>
                {t('No settings match. Try "theme", "agents" or "thinking".')}
              </text>
            </Show>
          </scrollbox>
        </box>
      </box>
      <box flexDirection="row" gap={3} paddingLeft={4} flexShrink={0}>
        <For
          each={[
            ["↑↓", t("choose")],
            ["enter", t("change")],
            ["tab", t("section")],
            [t("type"), t("search")],
          ]}
        >
          {(hint) => (
            <text wrapMode="none" flexShrink={0}>
              <span style={{ fg: theme.text, bold: true }}>{hint[0]}</span>
              <span style={{ fg: theme.textMuted }}> {hint[1]}</span>
            </text>
          )}
        </For>
      </box>
    </box>
  )
}

// Enter and clicks: flip a toggle, step a choice forward, or run an action.
function change(setting: Setting | undefined) {
  if (!setting) return
  if (setting.kind === "action") return setting.run()
  if (setting.kind === "toggle") return setting.set(!setting.value())
  step(setting, 1)
}

function step(setting: Setting, delta: number) {
  if (setting.kind !== "choice") return
  const index = setting.options.findIndex((option) => option.value === setting.value())
  const next = setting.options[(index + delta + setting.options.length) % setting.options.length]
  if (next) setting.set(next.value)
}

// The open section is marked quietly: the selected setting on the right has the focus colour.
function SectionItem(props: { section: Section; active: boolean; compact: boolean; onPress: () => void }) {
  const { theme } = useTheme()
  const hover = useHover()
  return (
    <box
      flexDirection="row"
      paddingLeft={1}
      paddingRight={1}
      backgroundColor={
        props.active
          ? theme.backgroundElement
          : hover.active()
            ? tint(theme.backgroundPanel, hoverFill(theme, theme.backgroundPanel), 0.55)
            : RGBA.fromInts(0, 0, 0, 0)
      }
      {...hover.bind}
      onMouseUp={props.onPress}
    >
      <text fg={props.active ? theme.primary : theme.textMuted} flexShrink={0} selectable={false}>
        {props.section.icon + " "}
      </text>
      <Show when={!props.compact}>
        <text
          fg={props.active ? theme.text : theme.textMuted}
          attributes={props.active ? TextAttributes.BOLD : undefined}
          wrapMode="none"
          selectable={false}
        >
          {props.section.label}
        </text>
      </Show>
    </box>
  )
}

function SettingRow(props: {
  setting: Setting
  section?: string
  active: boolean
  onHover: () => void
  onPress: () => void
}) {
  const { theme } = useTheme()
  const fg = selectedForeground(theme)
  const color = (normal: RGBA) => (props.active ? fg : normal)
  return (
    <box
      flexDirection="row"
      gap={2}
      paddingLeft={2}
      paddingRight={2}
      backgroundColor={props.active ? theme.primary : RGBA.fromInts(0, 0, 0, 0)}
      onMouseOver={props.onHover}
      onMouseUp={props.onPress}
    >
      <box flexGrow={1} minWidth={0}>
        <text
          fg={color(theme.text)}
          attributes={props.active ? TextAttributes.BOLD : undefined}
          wrapMode="none"
          selectable={false}
        >
          {props.setting.label}
          <Show when={props.section}>
            <span style={{ fg: color(theme.textMuted) }}>{"  " + props.section}</span>
          </Show>
        </text>
        <Show when={props.setting.description}>
          <text fg={color(theme.textMuted)} wrapMode="none" selectable={false}>
            {props.setting.description}
          </text>
        </Show>
      </box>
      <box flexShrink={0} justifyContent="center">
        <Control setting={props.setting} active={props.active} />
      </box>
    </box>
  )
}

function Control(props: { setting: Setting; active: boolean }) {
  const { theme } = useTheme()
  const fg = selectedForeground(theme)
  const color = (normal: RGBA) => (props.active ? fg : normal)
  const setting = props.setting
  if (setting.kind === "toggle")
    return (
      <text wrapMode="none" selectable={false}>
        <Show when={setting.value()} fallback={<span style={{ fg: color(theme.textMuted) }}>{t("○ Off")}</span>}>
          <span style={{ fg: color(theme.success), bold: true }}>{t("● On ")}</span>
        </Show>
      </text>
    )
  if (setting.kind === "choice")
    return (
      <text wrapMode="none" selectable={false}>
        <span style={{ fg: color(theme.textMuted) }}>‹ </span>
        <span style={{ fg: color(theme.text), bold: props.active }}>
          {setting.options.find((option) => option.value === setting.value())?.label ?? setting.value()}
        </span>
        <span style={{ fg: color(theme.textMuted) }}> ›</span>
      </text>
    )
  if (setting.kind === "action")
    return (
      <text wrapMode="none" selectable={false}>
        <span style={{ fg: color(setting.accent ? theme.success : theme.textMuted), bold: setting.accent }}>
          {setting.value ? setting.value() + "  " : ""}
        </span>
        <span style={{ fg: color(theme.text) }}>›</span>
      </text>
    )
  return (
    <text fg={color(theme.text)} wrapMode="none" selectable={false}>
      {setting.value()}
    </text>
  )
}

/**
 * Returns a function that opens the settings. Dialogs render outside the OpenWork providers, so the sections are
 * built here, where Work, Local and Sync are in scope, and handed to the dialog.
 */
export function useSettings() {
  const dialog = useDialog()
  const kv = useKV()
  const work = useWork()
  const local = useLocal()
  const sync = useSync()
  const sdk = useSDK()
  const route = useRoute()
  const paths = useTuiPaths()
  const keymap = useOpencodeKeymap()
  const themes = useTheme()
  const upgrade = useCloseAndUpgrade()
  const integrations = useIntegrations()
  // Where each integration lives: true when it is in the global opencode.json, false while OpenWork still holds it.
  const [inFile, setInFile] = createSignal<Record<string, boolean>>({})
  const locate = () =>
    sdk.client.work.integration
      .list()
      .then((result) => setInFile(Object.fromEntries((result.data ?? []).map((item) => [item.name, item.file]))))
      .catch(() => undefined)
  const manage = (run: () => Promise<boolean>) => () => void run().then(() => open("integrations"))

  const flag = (key: string, fallback: boolean): Pick<Extract<Setting, { kind: "toggle" }>, "value" | "set"> => ({
    value: () => kv.get(key, fallback) === true,
    set: (value) => kv.set(key, value),
  })
  const go = (page: "models" | "integrations") => () => {
    dialog.clear()
    route.navigate({ type: "work", page })
  }
  const command = (name: string) => () => {
    dialog.clear()
    keymap.dispatchCommand(name)
  }

  const chooseLanguage = async () => {
    const picked = await choose<string>(dialog, t("Language"), [
      {
        title: t("Automatic ({language})", { language: languageName(detect()) }),
        value: "auto",
        description: t("follow the system"),
      },
      ...LOCALES.map((item) => ({ title: item.name, value: item.code, description: item.english })),
    ])
    if (picked) {
      kv.set("language", picked)
      await applyLanguage(picked, work)
    }
    open("general")
  }

  const open = (section?: SettingsSection) => {
    work.checkVersion()
    void locate()
    dialog.replace(() => <DialogSettings sections={sections} section={section} />)
  }
  const update = (latest: string) =>
    void DialogConfirm.show(
      dialog,
      t("Update to v{latest}", { latest: latest }),
      "OpenWork closes and runs openwork upgrade in this terminal. Chats, agents and settings are kept, and " +
        "anything still running picks up again when you open OpenWork.",
    ).then((confirmed) => {
      if (confirmed) return upgrade()
      if (confirmed === false) open("general")
    })
  // A newer release shows up first in General, where Settings opens.
  const updates = (): Setting[] => {
    const info = work.version()
    if (!info?.available || !info.latest) return []
    const latest = info.latest
    return [
      {
        kind: "action",
        label: t("OpenWork v{latest} is available", { latest: latest }),
        description: t("You have v{current} · closes OpenWork and runs openwork upgrade", { current: info.current }),
        value: () => "Update",
        accent: true,
        run: () => update(latest),
      },
    ]
  }
  const sections = (): Section[] => [
    {
      id: "general",
      label: t("General"),
      icon: "⚙",
      description: t("How OpenWork looks and behaves"),
      settings: [
        ...updates(),
        {
          kind: "action",
          label: t("Language"),
          description: t("The language of OpenWork, and the one agents write to you in"),
          value: () => {
            const chosen = kv.get("language", "auto")
            const item = LOCALES.find((entry) => entry.code === chosen)
            return item ? item.name : t("Automatic ({language})", { language: languageName(detect()) })
          },
          run: () => void chooseLanguage(),
        },
        {
          kind: "action",
          label: t("Theme"),
          description: t("Colors for the whole app"),
          value: () => themes.selected || "openwork",
          // Come back here once a theme is picked or the list is closed.
          run: () =>
            dialog.replace(
              () => <DialogThemeList />,
              () => setTimeout(() => open("general"), 0),
            ),
        },
        {
          kind: "choice",
          label: t("Appearance"),
          description: t("Follow the terminal, or always use dark or light"),
          value: () => (themes.locked() ? themes.mode() : "system"),
          options: [
            { value: "system", label: t("System") },
            { value: "dark", label: t("Dark") },
            { value: "light", label: t("Light") },
          ],
          set: (value) => (value === "dark" || value === "light" ? themes.setMode(value) : themes.unlock()),
        },
        {
          kind: "toggle",
          label: t("Animations"),
          description: t("Spinners and motion while agents work"),
          ...flag("animations_enabled", true),
        },
        {
          kind: "choice",
          label: t("Agent messages"),
          description: t("Notify and play a sound when an agent posts to your inbox"),
          value: () => {
            const value = kv.get("work_notify_messages", "important")
            return value === "all" || value === "off" ? value : "important"
          },
          options: [
            { value: "important", label: t("Important only") },
            { value: "all", label: t("All") },
            { value: "off", label: t("Off") },
          ],
          set: (value) => kv.set("work_notify_messages", value),
        },
        {
          kind: "toggle",
          label: t("Failed agent runs"),
          description: t("Notify and play a sound when an agent's run fails"),
          ...flag("work_notify_failures", true),
        },
        {
          kind: "toggle",
          label: t("Terminal title"),
          description: t("Show the current page or chat in the window title"),
          ...flag("terminal_title_enabled", true),
        },
        {
          kind: "toggle",
          label: t("Compact navigation"),
          description: t("Collapse the sidebar to icons"),
          ...flag("work_nav_collapsed", false),
        },
        {
          kind: "toggle",
          label: t("Tips on the new chat page"),
          description: t("A short tip under the prompt"),
          value: () => kv.get("tips_hidden", false) !== true,
          set: (value) => kv.set("tips_hidden", !value),
        },
      ],
    },
    {
      id: "chat",
      label: t("Chat"),
      icon: "▤",
      description: t("What a conversation shows"),
      settings: [
        {
          kind: "toggle",
          label: t("Show thinking"),
          description: t("Expand the model's reasoning while it works"),
          value: () => kv.get("thinking_mode", "hide") === "show",
          set: (value) => kv.set("thinking_mode", value ? "show" : "hide"),
        },
        {
          kind: "toggle",
          label: t("Show finished steps"),
          description: t("Keep each tool call in the chat once it is done"),
          ...flag("tool_details_visibility", true),
        },
        {
          kind: "toggle",
          label: t("Show tool output"),
          description: t("Expand what other tools returned"),
          ...flag("generic_tool_output_visibility", false),
        },
        {
          kind: "toggle",
          label: t("Reply details"),
          description: t("Agent, model and time under each reply"),
          ...flag("assistant_metadata_visibility", true),
        },
        {
          kind: "toggle",
          label: t("Scrollbar"),
          description: t("Show a scrollbar beside long chats"),
          ...flag("scrollbar_visible", false),
        },
        {
          kind: "toggle",
          label: t("Summarize long pastes"),
          description: t("Collapse big pasted text into one line in the prompt"),
          ...flag("paste_summary_enabled", !sync.data.config.experimental?.disable_paste_summary),
        },
        {
          kind: "toggle",
          label: t("Wrap long lines in changes"),
          description: t("Wrap lines in file diffs instead of cutting them off"),
          value: () => kv.get("diff_wrap_mode", "word") === "word",
          set: (value) => kv.set("diff_wrap_mode", value ? "word" : "none"),
        },
        {
          kind: "toggle",
          label: t("Editor context"),
          description: t("Add the file open in your editor to new messages"),
          ...flag("file_context_enabled", true),
        },
      ],
    },
    {
      id: "agents",
      label: t("Agents"),
      icon: "◉",
      description: t("Defaults for the agents you deploy"),
      settings: [
        {
          kind: "toggle",
          label: t("Run agents on schedule"),
          description: t("Off pauses every scheduled run; Run now still works"),
          value: () => !work.state.paused,
          set: (value) => void work.pause(!value),
        },
        {
          kind: "choice",
          label: t("Access for new agents"),
          description: t("What new agents may do, also when a chat deploys one"),
          value: () => work.state.defaults.access,
          options: (["read", "write", "full"] as const).map((value) => ({ value, label: ACCESS[value] })),
          set: (value) => {
            if (value === "read" || value === "write" || value === "full") void work.defaults({ access: value })
          },
        },
        {
          kind: "toggle",
          label: t("Keep agents running when closed"),
          description: t("After you close OpenWork they go on in the background, until you open it or restart"),
          ...flag("work_background", false),
        },
        {
          kind: "toggle",
          label: t("Run once after deploying"),
          description: t("Start a new agent's first run right away"),
          value: () => work.state.defaults.runOnDeploy,
          set: (value) => void work.defaults({ runOnDeploy: value }),
        },
        {
          kind: "toggle",
          label: t("Agents on Your Day"),
          description: t("Show the agents column next to your inbox"),
          ...flag("work_show_agents", true),
        },
        {
          kind: "toggle",
          label: t("Whole-day calendar"),
          description: t("Open the Agents calendar on the full day instead of the latest runs"),
          value: () => kv.get("work_calendar_zoom", "detail") === "day",
          set: (value) => kv.set("work_calendar_zoom", value ? "day" : "detail"),
        },
      ],
    },
    {
      id: "models",
      label: t("Models"),
      icon: "◌",
      description: t("Which model chats and new agents use"),
      settings: [
        {
          kind: "action",
          label: t("Model"),
          description: t("Used by new chats and new agents · {provider}", { provider: local.model.parsed().provider }),
          value: () => local.model.parsed().model,
          run: () => dialog.replace(() => <DialogModel />),
        },
        {
          kind: "action",
          label: t("Chat agent"),
          description: t("The persona a new chat starts with"),
          value: () => local.agent.current()?.name ?? "work",
          run: () => dialog.replace(() => <DialogAgent />),
        },
        {
          kind: "action",
          label: t("Providers"),
          description: t("Connect a local server or a cloud account"),
          value: () => t("{count} connected", { count: sync.data.provider.length }),
          run: () => dialog.replace(() => <DialogProvider />),
        },
        {
          kind: "action",
          label: t("All models"),
          description: t("Local and cloud models side by side"),
          run: go("models"),
        },
      ],
    },
    {
      id: "integrations",
      label: t("Integrations"),
      icon: "⊞",
      description: t("MCP servers that give chats and agents more tools"),
      action: { label: t("+ Add"), run: manage(integrations.add) },
      settings: [
        {
          kind: "action",
          label: t("Add an integration…"),
          description: t("A name, the server's URL or command, and any keys it needs; no need to edit opencode.json"),
          accent: true,
          run: manage(integrations.add),
        },
        ...Object.entries(sync.data.mcp)
          .toSorted((a, b) => a[0].localeCompare(b[0]))
          .map(
            ([name, status]): Setting => ({
              kind: "toggle",
              label: name,
              description: [
                status.status === "failed" ? "Failed to start" : capitalize(status.status.replace(/_/g, " ")),
                inFile()[name] === true ? "opencode.json" : undefined,
                inFile()[name] === false ? "OpenWork, written to opencode.json when it closes" : undefined,
              ]
                .filter(Boolean)
                .join(" · "),
              value: () => local.mcp.isEnabled(name),
              set: () =>
                void local.mcp
                  .toggle(name)
                  .then(() => sdk.client.mcp.status())
                  .then((result) => {
                    if (result.data) sync.set("mcp", result.data)
                  })
                  .catch(() => undefined),
            }),
          ),
        {
          kind: "action",
          label: t("Remove an integration…"),
          description: t("Delete one from OpenWork and from your global opencode.json"),
          run: manage(integrations.remove),
        },
        {
          kind: "action",
          label: t("Integrations page"),
          description: Object.keys(sync.data.mcp).length
            ? t("Status and tools of every server")
            : t('No servers yet: add them under "mcp" in opencode.json'),
          run: go("integrations"),
        },
      ],
    },
    {
      id: "permissions",
      label: t("Permissions"),
      icon: "✓",
      description: t('What you chose to "Allow always", per folder'),
      settings: work.state.permissions.length
        ? work.state.permissions.map(
            (item): Setting => ({
              kind: "action",
              label: `${item.permission} · ${item.pattern}`,
              description: t("{abbreviateHome} · forget it to be asked again", {
                abbreviateHome: abbreviateHome(item.directory, paths.home),
              }),
              value: () => "Forget",
              run: () => void work.permission.remove(item.id),
            }),
          )
        : [
            {
              kind: "info",
              label: t("Nothing allowed yet"),
              description: t('Answer "Allow always" when OpenWork asks, and it is remembered here'),
              value: () => "",
            },
          ],
    },
    {
      id: "about",
      label: t("About"),
      icon: "ℹ",
      description: t("Version, folder and help"),
      settings: [
        {
          kind: "info",
          label: t("Version"),
          description: versionNote(work.version()),
          value: () => (InstallationVersion === "local" ? t("development build") : `v${InstallationVersion}`),
        },
        {
          kind: "info",
          label: t("Folder"),
          description: t("Where new chats and agents start"),
          value: () => abbreviateHome(sdk.directory ?? paths.cwd, paths.home),
        },
        {
          kind: "action",
          label: t("Keyboard shortcuts"),
          description: t("Every key binding, grouped"),
          run: command("which-key.toggle"),
        },
        {
          kind: "action",
          label: t("All commands"),
          description: t("Search everything OpenWork can do"),
          run: command(COMMAND_PALETTE_COMMAND),
        },
        {
          kind: "action",
          label: t("Status"),
          description: t("Servers, formatters and plugins"),
          run: () => dialog.replace(() => <DialogStatus />),
        },
      ],
    },
  ]
  return open
}

function versionNote(info: { available: boolean; latest?: string } | undefined) {
  if (InstallationVersion === "local") return t("Built from source")
  if (info?.available && info.latest) return `v${info.latest} is available: Update is at the top of General`
  if (info?.latest) return "Up to date"
  return "Update with: openwork upgrade"
}

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1)
}
