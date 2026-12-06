import { expect, mock, test } from "bun:test"
import type { WorkDeployment, WorkState } from "@opencode-ai/sdk/v2"
import { createTestRenderer, type TestRendererSetup } from "@opentui/core/testing"
import { Effect } from "effect"
import { AppNodeBuilder } from "@opencode-ai/core/effect/app-node-builder"
import { Global } from "@opencode-ai/core/global"
import { createTuiResolvedConfig, resetTuiState } from "../fixture/tui-runtime"
import { createEventSource, createFetch, directory, json } from "../fixture/tui-sdk"

const now = Date.now()
const minute = 60_000
const time = { created: now - 60 * minute, updated: now - 60 * minute }

const agent: WorkDeployment = {
  id: "wdp_beach",
  title: "Beach watcher",
  task: "Check the Half Moon Bay cam",
  directory,
  agent: "work",
  schedule: { type: "interval", every: 10 * minute },
  access: "read",
  status: "active",
  lastRunAt: now - 2 * minute,
  nextRunAt: now + 8 * minute,
  runCount: 0,
  time,
}

const state: WorkState = {
  now,
  paused: false,
  defaults: { access: "read", runOnDeploy: true },
  permissions: [],
  spaces: [],
  deployments: [agent],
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

test("an agent is edited in place from its page, one field at a time", async () => {
  const setup = await createTestRenderer({ width: 160, height: 45, useThread: false })
  const core = await import("@opentui/core")
  mock.module("@opentui/core", () => ({ ...core, createCliRenderer: async () => setup.renderer }))
  const events = createEventSource()
  const calls = createFetch((url) => {
    if (url.pathname === "/config/providers")
      return json({
        providers: [{ id: "local", name: "Local", source: "config", env: [], options: {}, models: {} }],
        default: {},
      })
    if (url.pathname === "/work/state") return json(state)
    if (url.pathname === `/work/deployment/${agent.id}/runs`) return json([])
    if (url.pathname.startsWith("/work/")) return json(true)
  }, events)
  const sent: string[] = []
  const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init)
    const path = new URL(request.url).pathname
    if (request.method === "PATCH" && path.startsWith("/work/deployment/"))
      sent.push(`${path} ${await request.clone().text()}`)
    return calls.fetch(request)
  }) as typeof globalThis.fetch
  let started!: () => void
  const ready = new Promise<void>((resolve) => {
    started = resolve
  })

  try {
    await resetTuiState()
    const { run: start } = await import("../../src/app")
    const task = Effect.runPromise(
      start({
        url: "http://test",
        directory,
        config: createTuiResolvedConfig({ plugin_enabled: {} }),
        fetch,
        events: events.source,
        args: {},
        pluginHost: {
          async start() {
            started()
          },
          async dispose() {},
        },
      }).pipe(Effect.provide(AppNodeBuilder.build(Global.node))),
    )
    await ready
    await frameUntil(setup, (frame) => frame.includes("Your Day") && frame.includes("Beach watcher"))
    await click(setup, "Agent: Beach watcher")
    await frameUntil(setup, (frame) => frame.includes("✎ Edit") && frame.includes("AGENT ACTIVITY"))

    // The button opens the list of fields with their current values.
    await click(setup, "✎ Edit")
    await frameUntil(setup, (frame) => frame.includes('Edit "Beach watcher"') && frame.includes("every 10m"))

    // Name: the prompt starts with the current name.
    setup.mockInput.pressEnter()
    await frameUntil(setup, (frame) => frame.includes("Name") && frame.includes("enter submit"))
    await Bun.sleep(100)
    await setup.mockInput.typeText(" at sunset")
    setup.mockInput.pressEnter()
    await until(() => sent.length === 1)
    expect(sent[0]).toBe(`/work/deployment/${agent.id} {"title":"Beach watcher at sunset"}`)

    // Back on the list: When → every hour.
    await frameUntil(setup, (frame) => frame.includes('Edit "Beach watcher"'))
    setup.mockInput.pressArrow("down")
    await Bun.sleep(80)
    setup.mockInput.pressArrow("down")
    await Bun.sleep(80)
    setup.mockInput.pressEnter()
    await frameUntil(setup, (frame) => frame.includes("When should it run?") && frame.includes("Describe it…"))
    setup.mockInput.pressArrow("down")
    await Bun.sleep(80)
    setup.mockInput.pressEnter()
    await until(() => sent.length === 2)
    expect(sent[1]).toBe(`/work/deployment/${agent.id} {"schedule":{"type":"interval","every":3600000}}`)

    // Esc on a step goes back to the list; esc on the list closes it.
    await frameUntil(setup, (frame) => frame.includes('Edit "Beach watcher"'))
    setup.mockInput.pressEscape()
    await frameUntil(setup, (frame) => !frame.includes('Edit "Beach watcher"'))

    process.emit("SIGHUP")
    await task
  } finally {
    if (!setup.renderer.isDestroyed) setup.renderer.destroy()
    mock.restore()
  }
}, 60_000)

async function click(setup: TestRendererSetup, text: string) {
  const lines = setup.captureCharFrame().split("\n")
  const y = lines.findIndex((line) => line.includes(text))
  if (y === -1) throw new Error(`"${text}" is not on screen:\n${lines.join("\n")}`)
  await setup.mockMouse.click(lines[y]!.indexOf(text) + Math.floor(text.length / 2), y)
  await setup.flush()
}

async function frameUntil(setup: TestRendererSetup, predicate: (frame: string) => boolean) {
  const deadline = Date.now() + 8_000
  for (;;) {
    await setup.flush()
    const frame = setup.captureCharFrame()
    if (predicate(frame)) return
    if (Date.now() > deadline) throw new Error(`timed out; last frame:\n${frame}`)
    await Bun.sleep(25)
  }
}

async function until(predicate: () => boolean) {
  const deadline = Date.now() + 8_000
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error("timed out")
    await Bun.sleep(20)
  }
}
