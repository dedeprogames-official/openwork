import { createMemo, createSignal, For, Show } from "solid-js"
import { DialogModel } from "../../component/dialog-model"
import { DialogProvider } from "../../component/dialog-provider"
import { useLocal } from "../../context/local"
import { useSync } from "../../context/sync"
import { useTheme } from "../../context/theme"
import { useDialog } from "../../ui/dialog"
import { useWork } from "../context"
import { Empty, Hints, PageHeader, Button, SectionTitle } from "../components"
import { tokens, truncate } from "../format"
import { step, useFollowSelection, usePageKeys, usePressed } from "../keys"
import { isLocal } from "../stats"
import { HoverRow } from "../hover"
import { t } from "../../i18n"

export function ModelsPage() {
  const sync = useSync()
  const local = useLocal()
  const work = useWork()
  const dialog = useDialog()
  const { theme } = useTheme()
  const [selected, setSelected] = createSignal(0)
  const providers = createMemo(() =>
    sync.data.provider.toSorted(
      (a, b) =>
        Number(isLocal(b.id, sync.data.provider)) - Number(isLocal(a.id, sync.data.provider)) ||
        a.name.localeCompare(b.name),
    ),
  )
  const current = () => local.model.current()
  const usedToday = (providerID: string) =>
    work.state.usage.providers.find((item) => item.providerID === providerID)?.tokens ?? 0
  const pressed = usePressed()
  const follow = useFollowSelection("provider", selected)
  const choose = () => dialog.replace(() => <DialogModel providerID={providers()[selected()]?.id} />)
  const connect = () => dialog.replace(() => <DialogProvider />)

  usePageKeys(() => [
    {
      key: "up,k",
      desc: t("Previous provider"),
      run: () => setSelected((index) => step(index, -1, providers().length)),
    },
    { key: "down,j", desc: t("Next provider"), run: () => setSelected((index) => step(index, 1, providers().length)) },
    { key: "return", desc: t("Choose model"), run: choose },
    { key: "c", desc: t("Connect provider"), run: connect },
  ])

  return (
    <box flexGrow={1} minHeight={0} paddingLeft={2} paddingRight={2} paddingTop={1}>
      <PageHeader
        title={t("Models")}
        subtitle={t("Local models keep agents private and free to run; cloud models handle the hard tasks.")}
        right={<Button label={t("+ Connect provider")} active onClick={connect} />}
      />
      <text fg={theme.textMuted} flexShrink={0}>
        <span style={{ fg: theme.text }}>{t("Default model ")}</span>
        {current() ? `${current()?.providerID}/${current()?.modelID}` : t("none — connect a provider")}
      </text>
      <box height={1} flexShrink={0} />
      <scrollbox ref={follow} flexGrow={1} minHeight={0} verticalScrollbarOptions={{ visible: false }}>
        <For each={providers()}>
          {(provider, index) => (
            <HoverRow
              id={`provider-${index()}`}
              paddingBottom={1}
              selected={index() === selected()}
              onClick={() => {
                if (!pressed()) return
                setSelected(index())
                choose()
              }}
            >
              <box flexDirection="row">
                <text flexGrow={1} wrapMode="none">
                  <span style={{ fg: isLocal(provider.id, sync.data.provider) ? theme.success : theme.secondary }}>
                    {isLocal(provider.id, sync.data.provider) ? t("◉ local  ") : t("◌ cloud  ")}
                  </span>
                  <span style={{ fg: theme.text, bold: true }}>{provider.name}</span>
                  <span style={{ fg: theme.textMuted }}>
                    {t("  {length} models", { length: Object.keys(provider.models).length })}
                  </span>
                </text>
                <text fg={theme.textMuted}>
                  {t("{tokens} tokens today", { tokens: tokens(usedToday(provider.id)) })}
                </text>
              </box>
              <text fg={theme.textMuted} wrapMode="none" paddingLeft={9}>
                {truncate(
                  Object.values(provider.models)
                    .slice(0, 6)
                    .map((model) => model.name)
                    .join(" · "),
                  110,
                )}
              </text>
            </HoverRow>
          )}
        </For>
        <Show when={providers().length === 0}>
          <Empty>{t("No providers yet. Press c to connect one, or point OpenWork at a local model server.")}</Empty>
        </Show>
      </scrollbox>
      <box flexShrink={0}>
        <SectionTitle title={t("Tip")} />
        <text fg={theme.textMuted} wrapMode="word">
          {t(
            "Agents run on the model they were deployed with. Ollama, LM Studio and any localhost endpoint count as local.",
          )}
        </text>
      </box>
      <box flexShrink={0} paddingTop={1}>
        <Hints
          items={[
            ["↑↓", "select"],
            ["enter", "choose model", choose],
            ["c", "connect provider", connect],
          ]}
        />
      </box>
    </box>
  )
}
