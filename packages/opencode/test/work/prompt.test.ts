import { describe, expect, test } from "bun:test"
import { WorkPrompt } from "../../src/work/prompt"

describe("WorkPrompt.context", () => {
  test("asks agents to write in the user's language", () => {
    expect(WorkPrompt.context({ memories: [], language: "Brazilian Portuguese" })).toBe(
      "Write inbox messages, run summaries, todos, agenda items and replies to the user in Brazilian Portuguese, unless the user writes to you in another language.",
    )
  })

  test("says nothing about language for English or when it is not set", () => {
    expect(WorkPrompt.context({ memories: [], language: "English" })).toBeUndefined()
    expect(WorkPrompt.context({ memories: [] })).toBeUndefined()
  })
})
