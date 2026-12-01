/**
 * Runs once when the Node server starts. Node-only startup and shutdown hooks
 * live in `@/server/lifecycle` so Next.js's Edge bundle never sees Node APIs.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { registerNodeServer } = await import("@/server/lifecycle");
    await registerNodeServer();
  }
}
