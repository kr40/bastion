import { type NextRequest, NextResponse } from "next/server";
import {
  MAX_ACCOUNTS_PER_SITE,
  type AccountSite,
  accountGameCounts,
  confirmAccountSwap,
  listConnectedAccounts,
  lookupAccountProfile,
  removeConnectedAccount,
  renameConnectedAccount,
  setPrimaryAccount,
  upsertConnectedAccount,
} from "@/server/accounts";
import { ImportError } from "@/server/import/types";

const isSite = (v: unknown): v is AccountSite => v === "chesscom" || v === "lichess";

/**
 * GET /api/accounts
 *   - default: returns connected accounts + per-account game counts
 *   - ?lookup=1&site=chesscom&username=...: previews public profile before importing
 */
export async function GET(request: NextRequest) {
  try {
    const q = request.nextUrl.searchParams;
    if (q.get("lookup") === "1") {
      const site = q.get("site");
      const username = q.get("username") ?? "";
      if (!isSite(site)) return NextResponse.json({ error: "Choose Chess.com or Lichess." }, { status: 400 });
      const preview = await lookupAccountProfile(site, username);
      return NextResponse.json({ preview });
    }
    const accounts = await listConnectedAccounts();
    const gameCounts = await accountGameCounts(accounts);
    return NextResponse.json({ accounts, gameCounts, maxPerSite: MAX_ACCOUNTS_PER_SITE });
  } catch (e) {
    if (e instanceof ImportError) return NextResponse.json({ error: e.message }, { status: e.status });
    return NextResponse.json({ error: "Couldn't check accounts right now." }, { status: 500 });
  }
}

/**
 * POST /api/accounts
 * Actions: add, set-primary, remove, rename, confirm-swap
 */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.action !== "string") {
    return NextResponse.json({ error: "Missing action." }, { status: 400 });
  }
  try {
    if (body.action === "add") {
      if (!isSite(body.site) || typeof body.username !== "string") {
        return NextResponse.json({ error: "Choose a site and enter a username." }, { status: 400 });
      }
      const preview = await lookupAccountProfile(body.site, body.username);
      const res = await upsertConnectedAccount({
        site: body.site,
        username: preview.username,
        sitePlayerId: preview.sitePlayerId,
        role: body.role === "primary" ? "primary" : undefined,
        replaceId: typeof body.replaceId === "string" ? body.replaceId : undefined,
        purgeOldGames: body.purgeOldGames === true,
      });
      const gameCounts = await accountGameCounts(res.accounts);
      return NextResponse.json({ accounts: res.accounts, account: res.account, preview, gameCounts, purged: res.purged });
    }
    if (body.action === "set-primary" && typeof body.id === "string") {
      const accounts = await setPrimaryAccount(body.id);
      const gameCounts = await accountGameCounts(accounts);
      return NextResponse.json({ accounts, gameCounts });
    }
    if (body.action === "remove" && typeof body.id === "string") {
      const res = await removeConnectedAccount(body.id, body.purgeGames === true);
      const gameCounts = await accountGameCounts(res.accounts);
      return NextResponse.json({ accounts: res.accounts, gameCounts, purged: res.purged });
    }
    if (body.action === "rename" && typeof body.id === "string" && typeof body.newUsername === "string") {
      const res = await renameConnectedAccount(body.id, body.newUsername);
      const gameCounts = await accountGameCounts(res.accounts);
      return NextResponse.json({ accounts: res.accounts, gameCounts, updatedGames: res.updatedGames });
    }
    if (body.action === "confirm-swap" && typeof body.id === "string") {
      const accounts = await confirmAccountSwap(body.id);
      const gameCounts = await accountGameCounts(accounts);
      return NextResponse.json({ accounts, gameCounts });
    }
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (e) {
    if (e instanceof ImportError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error(e);
    return NextResponse.json({ error: "Couldn't update accounts." }, { status: 500 });
  }
}
