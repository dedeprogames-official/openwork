export * as WorkBackground from "./background"

import { spawn } from "child_process"
import fs from "fs/promises"
import path from "path"
import { Global } from "../global"

/**
 * Agents that keep running after OpenWork closes live in a headless `openwork background` process. It owns a claim
 * file with a random token and touches a separate heartbeat file every few seconds. Stopping it never signals a pid
 * (pids get reused): the claim file is deleted, the process sees its token gone at the next beat and exits. The
 * heartbeat is its own file so a beat can never write a deleted claim back.
 */
export type Claim = { token: string; pid: number; startedAt: number }

/** A heartbeat older than this means the process is gone. */
const FRESH = 15_000

const claimFile = () => path.join(Global.Path.state, "background.json")
const beatFile = () => path.join(Global.Path.state, "background.beat")

export async function claim(token: string) {
  await Bun.write(claimFile(), JSON.stringify({ token, pid: process.pid, startedAt: Date.now() } satisfies Claim))
  await touch()
}

/** Keeps a running process's claim alive. False once someone asked it to stop. */
export async function beat(token: string) {
  const current = await read()
  if (current?.token !== token) return false
  await touch()
  return true
}

/** The background process, when one is running right now. */
export async function running() {
  const current = await read()
  if (!current) return
  const stat = await fs.stat(beatFile()).catch(() => undefined)
  if (!stat || Date.now() - stat.mtimeMs > FRESH) return
  return current
}

/** Asks the background process to stop. Resolves what was running, if anything; it exits within a few seconds. */
export async function stop() {
  const current = await running()
  await fs.rm(claimFile(), { force: true })
  return current
}

/**
 * Starts `openwork background` detached from this process and its terminal, so it outlives both. A development run
 * (bun src/index.ts) passes its entry script along.
 */
export function start() {
  const dev = path.basename(process.execPath).toLowerCase().startsWith("bun")
  const script = dev && process.argv[1] ? [process.argv[1]] : []
  spawn(process.execPath, [...script, "background"], { detached: true, stdio: "ignore", windowsHide: true }).unref()
}

/** Stops the background process and waits for it to exit, so its files (such as the binary on Windows) are free. */
export async function stopAndWait(timeout = 15_000) {
  const current = await stop()
  if (!current) return
  const deadline = Date.now() + timeout
  while (alive(current.pid) && Date.now() < deadline) await Bun.sleep(250)
  return current
}

async function read() {
  const value: unknown = await Bun.file(claimFile())
    .json()
    .catch(() => undefined)
  if (!value || typeof value !== "object") return
  if (!("token" in value) || typeof value.token !== "string") return
  if (!("pid" in value) || typeof value.pid !== "number") return
  if (!("startedAt" in value) || typeof value.startedAt !== "number") return
  return { token: value.token, pid: value.pid, startedAt: value.startedAt } satisfies Claim
}

async function touch() {
  await Bun.write(beatFile(), String(Date.now()))
}

function alive(pid: number) {
  // Signal 0 only checks that the process exists; nothing is sent.
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}
