import { Duration, Effect, Layer, Schedule } from "effect"
import { WorkBackground } from "@opencode-ai/core/work/background"
import { WorkScheduler } from "@/work/scheduler"
import { effectCmd } from "../effect-cmd"

/**
 * Runs the agents while OpenWork is closed: only the scheduler, with no server and no open port. OpenWork starts it
 * when it closes (if the user asked for that) and stops it when it opens again, through the claim file.
 */
export const BackgroundCommand = effectCmd({
  command: "background",
  describe: false,
  builder: (yargs) =>
    yargs.option("stop", { type: "boolean", describe: "stop the agents running in the background", default: false }),
  instance: false,
  handler: Effect.fn("Cli.background")(function* (args) {
    if (args.stop) {
      const stopped = yield* Effect.promise(() => WorkBackground.stopAndWait())
      console.log(
        stopped ? "Stopped the agents running in the background." : "No agents were running in the background.",
      )
      return
    }
    const token = crypto.randomUUID()
    yield* Effect.promise(() => WorkBackground.claim(token))
    // Ends as soon as the claim is gone: OpenWork opened, or `openwork background --stop` ran.
    const watch = Effect.promise(() => WorkBackground.beat(token)).pipe(
      Effect.repeat({ schedule: Schedule.spaced(Duration.seconds(3)), while: (kept) => kept }),
    )
    yield* Effect.raceFirst(Layer.launch(WorkScheduler.layer), watch)
  }),
})
