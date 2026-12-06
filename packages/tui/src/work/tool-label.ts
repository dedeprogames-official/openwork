import { t, tn } from "../i18n"
import type { ToolPart } from "@opencode-ai/sdk/v2"
import { clock } from "./format"

/** A friendly one-line description of a tool call: what it did, an optional detail, and what it says meanwhile. */
export type ToolLabel = {
  icon: string
  text: string
  detail?: string
  pending: string
  failure: string
}

/** OpenWork's own tools. The chat draws them with these labels instead of the generic tool block. */
export const WORK_TOOLS = new Set(["inbox", "user_todo", "agenda", "memory", "deploy"])

export function toolLabel(part: ToolPart): ToolLabel {
  const input = part.state.input ?? {}
  const metadata = part.state.status === "pending" ? {} : (part.state.metadata ?? {})
  const label = (Object.hasOwn(LABELS, part.tool) ? LABELS[part.tool] : fallback(part.tool))(input, metadata)
  return { ...label, failure: t("{action} failed", { action: label.pending.replace(/…$/, "") }) }
}

type Values = Record<string, unknown>
type Label = Omit<ToolLabel, "failure">
type Step = { text: string; pending: string; detail?: string }

const LABELS: Record<string, (input: Values, metadata: Values) => Label> = {
  inbox: (input) => ({
    icon: "✉",
    text: input.priority === "high" ? "Sent you an urgent message" : "Sent you a message",
    detail: text(input.title),
    pending: t("Writing to your inbox…"),
  }),
  user_todo: (input, metadata) => {
    const content = text(metadata.content) ?? text(input.content)
    return action("☐", input.action, t("Updating your todos…"), {
      list: {
        text: t("Checked your todos"),
        pending: t("Checking your todos…"),
        detail: amount(metadata.open, "open", "open"),
      },
      add: { text: t("Added a todo"), pending: t("Adding a todo…"), detail: content },
      complete: { text: t("Checked off a todo"), pending: t("Checking off a todo…"), detail: content },
      reopen: { text: t("Reopened a todo"), pending: t("Reopening a todo…"), detail: content },
      remove: { text: t("Removed a todo"), pending: t("Removing a todo…"), detail: content },
    })
  },
  agenda: (input, metadata) => {
    const title = text(metadata.title) ?? text(input.title)
    const startsAt = typeof metadata.startsAt === "number" ? clock(metadata.startsAt) : text(input.starts_at)
    return action("◷", input.action, t("Checking your agenda…"), {
      list: {
        text: t("Checked your agenda"),
        pending: t("Checking your agenda…"),
        detail: amount(metadata.count, "event"),
      },
      add: {
        text: t("Added an event"),
        pending: t("Adding an event…"),
        detail: title && startsAt ? t("{title} at {time}", { title, time: startsAt }) : title,
      },
      remove: { text: t("Removed an event"), pending: t("Removing an event…"), detail: title },
    })
  },
  memory: (input, metadata) => {
    const content = text(metadata.content) ?? text(input.content)
    return action("◍", input.action, t("Checking your memories…"), {
      list: {
        text: t("Recalled your memories"),
        pending: t("Recalling your memories…"),
        detail: amount(metadata.count, "memory", "memories"),
      },
      save: { text: t("Remembered a memory"), pending: t("Remembering…"), detail: content },
      forget: { text: t("Forgot a memory"), pending: t("Forgetting a memory…"), detail: content },
    })
  },
  deploy: (input, metadata) => {
    const title = text(metadata.title) ?? text(input.title)
    const space = text(metadata.space) ?? text(input.space)
    const created = [title ?? text(input.request), text(metadata.schedule)].filter(Boolean).join(" · ")
    return action("◉", input.action, t("Managing your agents…"), {
      list: {
        text: t("Checked your agents"),
        pending: t("Checking your agents…"),
        detail: amount(metadata.count, "agent"),
      },
      create: { text: t("Deployed an agent"), pending: t("Deploying an agent…"), detail: created || undefined },
      run: { text: t("Started an agent"), pending: t("Starting an agent…"), detail: title },
      pause: { text: t("Paused an agent"), pending: t("Pausing an agent…"), detail: title },
      resume: { text: t("Resumed an agent"), pending: t("Resuming an agent…"), detail: title },
      remove: { text: t("Removed an agent"), pending: t("Removing an agent…"), detail: title },
      move: space
        ? { text: t("Moved an agent"), pending: t("Moving an agent…"), detail: title ? `${title} → ${space}` : space }
        : { text: t("Took an agent out of its space"), pending: t("Moving an agent…"), detail: title },
    })
  },
  // The rest have their own renderers in the chat; these labels are for compact lists such as the agent page.
  read: (input) => file("→", t("Read"), t("Reading a file…"), input.filePath),
  write: (input) => file("←", t("Wrote"), t("Writing a file…"), input.filePath),
  edit: (input) => file("←", t("Edited"), t("Editing a file…"), input.filePath),
  apply_patch: (_input, metadata) => ({
    icon: "←",
    text: t("Edited files"),
    detail: Array.isArray(metadata.files) ? amount(metadata.files.length, "file") : undefined,
    pending: t("Editing files…"),
  }),
  bash: (input) => ({
    icon: "$",
    text: t("Ran a command"),
    detail: text(input.description) ?? text(input.command),
    pending: t("Running a command…"),
  }),
  glob: (input, metadata) => ({
    icon: "✱",
    text: t("Looked for files"),
    detail: search(input.pattern, amount(metadata.count, "match", "matches")),
    pending: t("Looking for files…"),
  }),
  grep: (input, metadata) => ({
    icon: "✱",
    text: t("Searched inside files"),
    detail: search(input.pattern, amount(metadata.matches, "match", "matches")),
    pending: t("Searching inside files…"),
  }),
  webfetch: (input) => ({
    icon: "%",
    text: t("Opened a web page"),
    detail: host(input.url),
    pending: t("Opening a web page…"),
  }),
  websearch: (input) => ({
    icon: "◈",
    text: t("Searched the web"),
    detail: search(input.query),
    pending: t("Searching the web…"),
  }),
  task: (input) => ({
    icon: "↳",
    text: t("Handed off a task"),
    detail: text(input.description),
    pending: t("Handing off a task…"),
  }),
  todowrite: () => ({ icon: "☐", text: t("Updated its plan"), pending: t("Updating its plan…") }),
  question: () => ({ icon: "→", text: t("Asked you a question"), pending: t("Asking you a question…") }),
  skill: (input) => ({ icon: "✦", text: t("Used a skill"), detail: text(input.name), pending: t("Loading a skill…") }),
  execute: () => ({ icon: "$", text: t("Ran a script"), pending: t("Running a script…") }),
}

// Other tools (MCP servers, plugins) show their name and the first text they were given.
function fallback(tool: string) {
  return (input: Values): Label => ({
    icon: "⚙",
    text: t("Used {tool}", { tool }),
    detail: Object.values(input).map(text).find(Boolean),
    pending: t("Using {tool}…", { tool }),
  })
}

// Picks the label for the tool's action; while the input is still streaming the action may not be known yet.
function action(icon: string, name: unknown, pending: string, steps: Record<string, Step>): Label {
  const step = typeof name === "string" && Object.hasOwn(steps, name) ? steps[name] : undefined
  if (!step) return { icon, text: pending.replace(/…$/, ""), pending }
  return { icon, ...step }
}

function file(icon: string, verb: string, pending: string, path: unknown): Label {
  const name = text(path)?.split(/[\\/]/).at(-1)
  return { icon, text: name ? `${verb} ${name}` : t("{verb} a file", { verb }), pending }
}

function search(pattern: unknown, found?: string) {
  const value = text(pattern)
  if (!value) return found
  return found ? `"${value}" · ${found}` : `"${value}"`
}

function host(url: unknown) {
  const value = text(url)
  if (!value || !URL.canParse(value)) return value
  return new URL(value).host
}

function amount(value: unknown, one: string, many = `${one}s`) {
  return typeof value === "number" ? tn(value, `{count} ${one}`, `{count} ${many}`) : undefined
}

function text(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : undefined
}
