import type { WorkAccess, WorkDeployment } from "@opencode-ai/sdk/v2"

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
    title: "Morning briefing",
    description: "agenda, todos, inbox and the weather in one short note",
    task: "Read my agenda, todos and Agent Inbox, check today's weather in {city}, and post one short briefing to my inbox with what matters today.",
    asks: [{ key: "city", title: "Which city for the weather?", placeholder: "Lisbon" }],
    schedule: { type: "daily", at: "08:00" },
    access: "read",
  },
  {
    id: "watch-page",
    title: "Watch a web page",
    description: "tells you when something on a page changes",
    task: "Open {url} and check {what}. Post to my inbox only when it changed since the last run, saying what changed.",
    asks: [
      { key: "url", title: "Which page?", placeholder: "https://example.com/tickets" },
      { key: "what", title: "What should it look at?", placeholder: "whether tickets for Saturday are on sale" },
    ],
    schedule: { type: "interval", every: hour },
    access: "read",
  },
  {
    id: "price",
    title: "Track a price",
    description: "tells you when a price drops below your target",
    task: "Check the price of {product} at {url}. Post to my inbox when it is below {target}, with the price and the link.",
    asks: [
      { key: "product", title: "What product?", placeholder: "Sony WH-1000XM6 headphones" },
      { key: "url", title: "Where is it sold?", placeholder: "https://example.com/product/123" },
      { key: "target", title: "Below what price?", placeholder: "$300" },
    ],
    schedule: { type: "interval", every: 6 * hour },
    access: "read",
  },
  {
    id: "news",
    title: "News digest",
    description: "the day's most important news on a topic",
    task: "Find the most important news of the last 24 hours about {topic} and post a digest of at most 5 bullets, each with a link, to my inbox.",
    asks: [{ key: "topic", title: "Which topic?", placeholder: "open-source AI models" }],
    schedule: { type: "daily", at: "07:30" },
    access: "read",
  },
  {
    id: "meeting-prep",
    title: "Meeting prep",
    description: "a prep note for each meeting in the next day",
    task: "Look at my agenda for the next 24 hours and, for each meeting, post a short prep note to my inbox: who it is with, what it is about and what I should bring.",
    asks: [],
    schedule: { type: "daily", at: "07:00" },
    access: "read",
  },
  {
    id: "notes-review",
    title: "Review my notes",
    description: "open questions and next steps from the notes in a folder",
    task: "Read the notes in this folder that changed today. Post the open questions and next steps to my inbox, and add clear action items to my todos.",
    asks: [],
    schedule: { type: "daily", at: "18:00" },
    access: "read",
  },
  {
    id: "tidy-downloads",
    title: "Tidy up Downloads",
    description: "sorts new files into folders by type, never deletes",
    task: "Sort the files in this folder into subfolders by type (Documents, Images, Videos, Archives, Installers, Other). Never delete or overwrite anything. Post a short summary of what moved to my inbox.",
    asks: [],
    schedule: { type: "daily", at: "18:00" },
    access: "write",
    folder: "downloads",
  },
  {
    id: "repo-issues",
    title: "GitHub issues and PRs",
    description: "what needs your attention in a repository (needs the GitHub integration)",
    task: "Check the new issues, pull requests and comments in the GitHub repository {repo} since the last run and post a short summary of what needs my attention to my inbox.",
    asks: [{ key: "repo", title: "Which repository?", placeholder: "owner/name" }],
    schedule: { type: "interval", every: 2 * hour },
    access: "read",
  },
  {
    id: "reminder",
    title: "Daily reminder",
    description: "posts the same reminder to your inbox every day",
    task: "Post this reminder to my inbox: {text}",
    asks: [{ key: "text", title: "What should it remind you of?", placeholder: "drink water and stretch" }],
    schedule: { type: "daily", at: "09:00" },
    access: "read",
  },
]

/** The task with every `{key}` replaced by its answer. */
export function fill(template: Template, answers: Record<string, string>) {
  return template.task.replace(/\{(\w+)\}/g, (match, key: string) => answers[key] ?? match)
}
