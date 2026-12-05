import { applyStoredRegion } from "@/server/region";
import { startSyncScheduler, stopSyncScheduler } from "@/server/sync";

/**
 * Node-only startup and shutdown hooks called from `src/instrumentation.ts`.
 * Kept in its own module so Next.js does not bundle `process.once` for Edge.
 */
export async function registerNodeServer() {
  try {
    await applyStoredRegion();
  } catch {
    // Before the database exists (a first start), there is nothing to apply.
  }

  startSyncScheduler();

  const g = globalThis as unknown as { __outpostShutdownHooked?: boolean };
  if (g.__outpostShutdownHooked) return;
  g.__outpostShutdownHooked = true;

  const cleanup = () => {
    stopSyncScheduler();
    void Promise.all([
      import("@/server/engine").then((m) => m.stopEngine()).catch(() => {}),
      import("@/server/maia").then((m) => m.stopMaia()).catch(() => {}),
      import("@/server/local-engines").then((m) => m.stopAllLocalBridges()).catch(() => {}),
    ]);
  };
  process.once("SIGINT", cleanup);
  process.once("SIGTERM", cleanup);
}
