import { describe, expect, test } from "bun:test"
import type { WorkMessage, WorkRun, WorkState } from "@opencode-ai/sdk/v2"
import { alerts } from "../../src/feature-plugins/system/work-notifications"

const base: WorkState = {
  now: 0,
  paused: false,
  defaults: { access: "read", runOnDeploy: true },
  permissions: [],
  spaces: [],
  deployments: [
    {
      id: "wdp_beach",
      title: "Beach watcher",
      task: "Check the cam",
      directory: "/tmp",
      agent: "work",
      schedule: { type: "manual" },
      access: "read",
      status: "active",
      runCount: 1,
      time: { created: 0, updated: 0 },
    },
  ],
  latest: [],
  runs: [],
  upcoming: [],
  messages: [],
  todos: [],
  agenda: [],
  memories: [],
  usage: {
    today: { tokens: 0, cost: 0 },
    hour: { tokens: 0, cost: 0 },
    providers: [],
    runsToday: 0,
    runsRemaining: 0,
  },
}

const message = (id: string, priority: "normal" | "high"): WorkMessage => ({
  id,
  deploymentID: "wdp_beach",
  title: `message ${id}`,
  body: "",
  priority,
  time: { created: 1 },
})

const run = (id: string, status: "done" | "error"): WorkRun => ({
  id,
  deploymentID: "wdp_beach",
  number: 3,
  status,
  trigger: "schedule",
  ...(status === "error" ? { error: "model not found" } : {}),
  tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
  cost: 0,
  time: { started: 1 },
})

const all = { messages: "all" as const, failures: true }

describe("work notifications", () => {
  test("the first snapshot only records what is already there", () => {
    expect(alerts(undefined, { ...base, messages: [message("a", "high")] }, all)).toEqual([])
  })

  test("new messages follow the chosen mode", () => {
    const next = { ...base, messages: [message("a", "normal"), message("b", "high")] }
    expect(alerts(base, next, all).map((item) => item.message)).toEqual(["message a", "message b"])
    expect(alerts(base, next, { ...all, messages: "important" })).toEqual([
      { kind: "message", title: "Beach watcher", message: "message b" },
    ])
    expect(alerts(base, next, { ...all, messages: "off" })).toEqual([])
    // Already seen, or read in another window: no second notification.
    expect(alerts(next, next, all)).toEqual([])
  })

  test("a run that turns failed is reported once, with its reason", () => {
    const running = { ...base, runs: [run("r1", "done")] }
    const failed = { ...base, runs: [run("r1", "error")], latest: [run("r1", "error")] }
    expect(alerts(running, failed, all)).toEqual([
      { kind: "failure", title: "Beach watcher", message: "Run #3 failed: model not found" },
    ])
    expect(alerts(failed, failed, all)).toEqual([])
    expect(alerts(running, failed, { ...all, failures: false })).toEqual([])
  })
})
