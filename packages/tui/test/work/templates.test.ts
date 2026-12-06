import { describe, expect, test } from "bun:test"
import { CATALOG, resolve } from "../../src/work/integration-catalog"
import { checkName, checkUrl, splitCommand } from "../../src/work/integration-input"
import { fill, TEMPLATES } from "../../src/work/templates"

describe("agent templates", () => {
  test.each(TEMPLATES.map((item) => [item.id, item] as const))(
    "%s asks for exactly the blanks in its task",
    (_, item) => {
      const blanks = [...item.task.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).toSorted()
      expect(item.asks.map((ask) => ask.key).toSorted()).toEqual(blanks)
      const answers = Object.fromEntries(item.asks.map((ask) => [ask.key, ask.placeholder]))
      expect(fill(item.task, answers)).not.toMatch(/\{\w+\}/)
    },
  )

  test("fill keeps a blank that was not answered", () => {
    const watch = TEMPLATES.find((item) => item.id === "watch-page")!
    expect(fill(watch.task, { url: "https://example.com" })).toBe(
      "Open https://example.com and check {what}. Post to my inbox only when it changed since the last run, saying what changed.",
    )
  })
})

describe("integration catalog", () => {
  test.each(CATALOG.map((item) => [item.name, item] as const))("%s is a valid, complete entry", (_, item) => {
    expect(checkName(item.name, new Set())).toBeUndefined()
    const answers = Object.fromEntries(item.asks.map((ask) => [ask.key, "x"]))
    const resolved = resolve(item, answers, "/home/me")
    if (item.type === "remote") expect(checkUrl(resolved.target)).toBeUndefined()
    if (item.type === "local") expect(splitCommand(resolved.target)?.length).toBeGreaterThan(0)
    expect(resolved.target).not.toMatch(/\{\w+\}/)
  })

  test("a folder is expanded from ~ and quoted when it has spaces", () => {
    const files = CATALOG.find((item) => item.name === "filesystem")!
    expect(resolve(files, { folder: "~/My Documents" }, "/home/me").target).toBe(
      'npx -y @modelcontextprotocol/server-filesystem "/home/me/My Documents"',
    )
    expect(splitCommand(resolve(files, { folder: "~/My Documents" }, "/home/me").target)?.at(-1)).toBe(
      "/home/me/My Documents",
    )
  })

  test("a token becomes its header, and an optional one left empty adds none", () => {
    const github = CATALOG.find((item) => item.name === "github")!
    expect(resolve(github, { token: "github_pat_1" }, "/home/me").headers).toEqual([
      ["Authorization", "Bearer github_pat_1"],
    ])
    const hub = CATALOG.find((item) => item.name === "huggingface")!
    expect(resolve(hub, {}, "/home/me").headers).toEqual([])
  })
})
