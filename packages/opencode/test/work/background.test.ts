import { afterEach, expect, test } from "bun:test"
import fs from "fs/promises"
import path from "path"
import { Global } from "@opencode-ai/core/global"
import { WorkBackground } from "@opencode-ai/core/work/background"

afterEach(async () => {
  await fs.rm(path.join(Global.Path.state, "background.json"), { force: true })
  await fs.rm(path.join(Global.Path.state, "background.beat"), { force: true })
})

test("a claim stays alive while its token is on file, and a stop request ends it", async () => {
  expect(await WorkBackground.running()).toBeUndefined()
  await WorkBackground.claim("token-a")
  expect(await WorkBackground.running()).toMatchObject({ token: "token-a", pid: process.pid })
  expect(await WorkBackground.beat("token-a")).toBe(true)
  // Another token (a newer process) or a missing claim means this one should exit.
  expect(await WorkBackground.beat("token-b")).toBe(false)

  expect(await WorkBackground.stop()).toMatchObject({ token: "token-a" })
  expect(await WorkBackground.beat("token-a")).toBe(false)
  expect(await WorkBackground.running()).toBeUndefined()
  // The beat after a stop never brings the claim back.
  expect(await Bun.file(path.join(Global.Path.state, "background.json")).exists()).toBe(false)
})

test("a claim whose heartbeat went stale is not running", async () => {
  await WorkBackground.claim("token-a")
  const old = new Date(Date.now() - 60_000)
  await fs.utimes(path.join(Global.Path.state, "background.beat"), old, old)
  expect(await WorkBackground.running()).toBeUndefined()
})

test("openwork background runs with no port open and exits when asked to stop", async () => {
  const child = Bun.spawn([process.execPath, path.join(import.meta.dir, "../../src/index.ts"), "background"], {
    env: { ...process.env, OPENCODE_DISABLE_WORK_SCHEDULER: "false" },
    stdout: "pipe",
    stderr: "pipe",
  })
  const deadline = Date.now() + 30_000
  while (!(await WorkBackground.running()) && Date.now() < deadline) await Bun.sleep(200)
  const claim = await WorkBackground.running()
  expect(claim?.pid).toBe(child.pid)

  const stopped = await WorkBackground.stopAndWait(20_000)
  expect(stopped?.pid).toBe(child.pid)
  expect(await child.exited).toBe(0)
  // A headless server would print where it listens; this process has nothing to listen on.
  expect(await new Response(child.stdout).text()).not.toContain("listening")
}, 60_000)
