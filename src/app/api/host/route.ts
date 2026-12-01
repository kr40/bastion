import os from "node:os";
import { connection, NextResponse } from "next/server";

function platformName(p: NodeJS.Platform): string {
  if (p === "linux") return "Linux";
  if (p === "win32") return "Windows";
  if (p === "darwin") return "macOS";
  return p;
}

/** GET /api/host — Returns the hostname and OS of the machine running Bastion. */
export async function GET() {
  await connection();
  return NextResponse.json({
    hostname: os.hostname(),
    platform: platformName(process.platform),
  });
}
