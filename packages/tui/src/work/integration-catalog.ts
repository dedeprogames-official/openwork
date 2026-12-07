import { msg } from "../i18n"
/**
 * Well-known MCP servers the add-integration wizard offers before "Custom". Each URL and package comes from its
 * vendor's documentation; a blank in `target` (`{folder}`) is asked for, and so is a token sent as a header.
 */
export type CatalogEntry = {
  name: string
  title: string
  description: string
  type: "remote" | "local"
  target: string
  asks: ReadonlyArray<{
    key: string
    title: string
    placeholder: string
    /** Sent as this header instead of filling a blank in `target`; `{value}` is the answer. */
    header?: { name: string; value: string }
    optional?: boolean
  }>
  /** The server signs in through the browser: `openwork mcp auth <name>`. */
  oauth?: boolean
}

export const CATALOG: ReadonlyArray<CatalogEntry> = [
  {
    name: "filesystem",
    title: msg("Files"),
    description: msg("read and write the files in a folder you choose"),
    type: "local",
    target: "npx -y @modelcontextprotocol/server-filesystem {folder}",
    asks: [{ key: "folder", title: msg("Which folder may it use?"), placeholder: msg("~/Documents") }],
  },
  {
    name: "memory",
    title: msg("Memory graph"),
    description: msg("a knowledge graph the agents can store facts in"),
    type: "local",
    target: "npx -y @modelcontextprotocol/server-memory",
    asks: [],
  },
  {
    name: "playwright",
    title: msg("Browser (Playwright)"),
    description: msg("a real browser the agents can drive: click, fill forms, read pages"),
    type: "local",
    target: "npx -y @playwright/mcp@latest",
    asks: [],
  },
  {
    name: "github",
    title: msg("GitHub"),
    description: msg("issues, pull requests and code in your repositories"),
    type: "remote",
    target: "https://api.githubcopilot.com/mcp/",
    asks: [
      {
        key: "token",
        title: msg("GitHub personal access token"),
        placeholder: msg("github_pat_…"),
        header: { name: "Authorization", value: "Bearer {value}" },
      },
    ],
  },
  {
    name: "huggingface",
    title: msg("Hugging Face"),
    description: msg("search models, datasets, Spaces and papers on the Hub"),
    type: "remote",
    target: "https://huggingface.co/mcp",
    asks: [
      {
        key: "token",
        title: msg("Hugging Face token (optional, for your private repos)"),
        placeholder: msg("hf_…"),
        header: { name: "Authorization", value: "Bearer {value}" },
        optional: true,
      },
    ],
  },
  {
    name: "notion",
    title: msg("Notion"),
    description: msg("pages and databases in your workspace (signs in with your browser)"),
    type: "remote",
    target: "https://mcp.notion.com/mcp",
    asks: [],
    oauth: true,
  },
  {
    name: "linear",
    title: msg("Linear"),
    description: msg("issues and projects (signs in with your browser)"),
    type: "remote",
    target: "https://mcp.linear.app/mcp",
    asks: [],
    oauth: true,
  },
  {
    name: "context7",
    title: msg("Context7"),
    description: msg("up-to-date documentation for programming libraries"),
    type: "remote",
    target: "https://mcp.context7.com/mcp",
    asks: [],
  },
]

/**
 * Fills the entry's blanks and headers from the answers. A path answer starting with `~` is expanded, since local
 * commands run without a shell; one with spaces is quoted for the command line.
 */
export function resolve(entry: CatalogEntry, answers: Record<string, string>, home: string) {
  const value = (key: string) => {
    const raw = answers[key] ?? ""
    const expanded = raw === "~" || raw.startsWith("~/") ? home + raw.slice(1) : raw
    return /\s/.test(expanded) ? `"${expanded}"` : expanded
  }
  const target = entry.target.replace(/\{(\w+)\}/g, (_, key: string) => value(key))
  const headers = entry.asks.flatMap((ask) =>
    ask.header && answers[ask.key]
      ? [[ask.header.name, ask.header.value.replace("{value}", answers[ask.key] ?? "")] as const]
      : [],
  )
  return { target, headers }
}
