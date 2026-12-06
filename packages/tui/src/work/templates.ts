import type { WorkAccess, WorkDeployment } from "@opencode-ai/sdk/v2"
import { msg } from "../i18n"

/**
 * Ready-made agents for the deploy flow. A template fills the task (asking for its few blanks, written `{name}` in
 * the task) and suggests a schedule, an access level and sometimes a folder; every suggestion can still be changed.
 */
export type Template = {
  id: string
  title: string
  description: string
  task: string
  asks: ReadonlyArray<{ key: string; title: string; placeholder: string }>
  schedule: WorkDeployment["schedule"]
  access: WorkAccess
  folder?: "downloads"
}

const hour = 60 * 60_000

export const TEMPLATES: ReadonlyArray<Template> = [
  {
    id: "morning-brief",
    title: msg("Morning briefing"),
    description: msg("agenda, todos, inbox and the weather in one short note"),
    task: msg(
      "Read my agenda, todos and Agent Inbox, check today's weather in {city}, and post one short briefing to my inbox with what matters today.",
    ),
    asks: [{ key: "city", title: msg("Which city for the weather?"), placeholder: msg("Lisbon") }],
    schedule: { type: "daily", at: "08:00" },
    access: "read",
  },
  {
    id: "watch-page",
    title: msg("Watch a web page"),
    description: msg("tells you when something on a page changes"),
    task: msg(
      "Open {url} and check {what}. Post to my inbox only when it changed since the last run, saying what changed.",
    ),
    asks: [
      { key: "url", title: msg("Which page?"), placeholder: "https://example.com/tickets" },
      {
        key: "what",
        title: msg("What should it look at?"),
        placeholder: msg("whether tickets for Saturday are on sale"),
      },
    ],
    schedule: { type: "interval", every: hour },
    access: "read",
  },
  {
    id: "price",
    title: msg("Track a price"),
    description: msg("tells you when a price drops below your target"),
    task: msg(
      "Check the price of {product} at {url}. Post to my inbox when it is below {target}, with the price and the link.",
    ),
    asks: [
      { key: "product", title: msg("What product?"), placeholder: msg("Sony WH-1000XM6 headphones") },
      { key: "url", title: msg("Where is it sold?"), placeholder: "https://example.com/product/123" },
      { key: "target", title: msg("Below what price?"), placeholder: "$300" },
    ],
    schedule: { type: "interval", every: 6 * hour },
    access: "read",
  },
  {
    id: "news",
    title: msg("News digest"),
    description: msg("the day's most important news on a topic"),
    task: msg(
      "Find the most important news of the last 24 hours about {topic} and post a digest of at most 5 bullets, each with a link, to my inbox.",
    ),
    asks: [{ key: "topic", title: msg("Which topic?"), placeholder: msg("open-source AI models") }],
    schedule: { type: "daily", at: "07:30" },
    access: "read",
  },
  {
    id: "meeting-prep",
    title: msg("Meeting prep"),
    description: msg("a prep note for each meeting in the next day"),
    task: msg(
      "Look at my agenda for the next 24 hours and, for each meeting, post a short prep note to my inbox: who it is with, what it is about and what I should bring.",
    ),
    asks: [],
    schedule: { type: "daily", at: "07:00" },
    access: "read",
  },
  {
    id: "notes-review",
    title: msg("Review my notes"),
    description: msg("open questions and next steps from the notes in a folder"),
    task: msg(
      "Read the notes in this folder that changed today. Post the open questions and next steps to my inbox, and add clear action items to my todos.",
    ),
    asks: [],
    schedule: { type: "daily", at: "18:00" },
    access: "read",
  },
  {
    id: "tidy-downloads",
    title: msg("Tidy up Downloads"),
    description: msg("sorts new files into folders by type, never deletes"),
    task: msg(
      "Sort the files in this folder into subfolders by type (Documents, Images, Videos, Archives, Installers, Other). Never delete or overwrite anything. Post a short summary of what moved to my inbox.",
    ),
    asks: [],
    schedule: { type: "daily", at: "18:00" },
    access: "write",
    folder: "downloads",
  },
  {
    id: "repo-issues",
    title: msg("GitHub issues and PRs"),
    description: msg("what needs your attention in a repository (needs the GitHub integration)"),
    task: msg(
      "Check the new issues, pull requests and comments in the GitHub repository {repo} since the last run and post a short summary of what needs my attention to my inbox.",
    ),
    asks: [{ key: "repo", title: msg("Which repository?"), placeholder: "owner/name" }],
    schedule: { type: "interval", every: 2 * hour },
    access: "read",
  },
  {
    id: "reminder",
    title: msg("Daily reminder"),
    description: msg("posts the same reminder to your inbox every day"),
    task: msg("Post this reminder to my inbox: {text}"),
    asks: [{ key: "text", title: msg("What should it remind you of?"), placeholder: msg("drink water and stretch") }],
    schedule: { type: "daily", at: "09:00" },
    access: "read",
  },
]

/** The task with every `{key}` replaced by its answer. */
export function fill(task: string, answers: Record<string, string>) {
  return task.replace(/\{(\w+)\}/g, (match, key: string) => answers[key] ?? match)
}
