import { connection, type NextRequest, NextResponse } from "next/server";
import { resolveAccountFilter } from "@/server/accounts";
import { EngineUnavailable } from "@/server/engine";
import { fideStatus, matchFide, startFideDownload } from "@/server/fide";
import { addAlias, getProfile, headToHead, linkFide, listPlayers, lookUp, myPage, playerPage, removeAlias, savePhoto } from "@/server/players";

const fail = (e: unknown) => NextResponse.json({ error: (e as Error).message }, { status: e instanceof EngineUnavailable ? 503 : 400 });

/**
 * GET ?name=…              one player's page (games, ratings, openings, opponents) and what's stored about them
 * GET ?me=1                your own page, from your imported games
 * GET ?a=…&b=…             head to head
 * GET ?fide=1              the FIDE list's state (players stored, download progress)
 * GET ?candidates=…        FIDE players that might be this name
 * GET (filters)            the player explorer: query, nameMode, minGames, title, ratingFrom, ratingTo, sort, limit, offset
 */
export async function GET(request: NextRequest) {
  await connection();
  const q = request.nextUrl.searchParams;
  try {
    if (q.get("fide")) return NextResponse.json(await fideStatus());
    const cand = q.get("candidates");
    if (cand) return NextResponse.json({ candidates: (await matchFide(cand, Number(q.get("peak")) || null))?.candidates ?? [] });
    if (q.get("me")) {
      const acct = await resolveAccountFilter(q.get("account"));
      return NextResponse.json({
        page: await myPage(acct.account),
        accounts: acct.accounts,
        selectedAccount: acct.param,
      });
    }
    const name = q.get("name");
    if (name) return NextResponse.json(await playerPage(name.slice(0, 120)));
    const a = q.get("a");
    const b = q.get("b");
    if (a && b) {
      const [pa, pb] = await Promise.all([getProfile(a), getProfile(b)]);
      return NextResponse.json(await headToHead([pa.canonical, a, ...pa.aliases], [pb.canonical, b, ...pb.aliases]));
    }
    const num = (k: string) => (q.get(k) && Number.isFinite(Number(q.get(k))) ? Number(q.get(k)) : undefined);
    return NextResponse.json(
      await listPlayers({
        query: q.get("query") ?? "",
        nameMode: q.get("nameMode") === "contains" ? "contains" : "starts",
        minGames: num("minGames"),
        title: q.get("title") ?? undefined,
        ratingFrom: num("ratingFrom"),
        ratingTo: num("ratingTo"),
        sort: q.get("sort") ?? "games",
        limit: num("limit") ?? 50,
        offset: num("offset") ?? 0,
      }),
    );
  } catch (e) {
    return fail(e);
  }
}

/**
 * { action: "fide-download" }                       fetch FIDE's rating list (about 40 MB) in the background
 * { action: "lookup", name, fide?, peak? }          match FIDE, then photo and biography from Wikidata
 * { action: "link-fide", name, fideId | null }      choose (or clear) the FIDE record by hand
 * { action: "alias", name, alias } | { action: "unalias", alias }
 * multipart: name, photo                             your own photo for a player
 */
export async function POST(request: NextRequest) {
  try {
    if ((request.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
      const form = await request.formData();
      const name = String(form.get("name") ?? "").trim();
      const photo = form.get("photo");
      if (!name || !(photo instanceof File)) return NextResponse.json({ error: "Choose a photo" }, { status: 400 });
      if (!/^image\/(jpeg|png|webp)$/.test(photo.type)) return NextResponse.json({ error: "Use a JPEG, PNG or WebP image." }, { status: 400 });
      if (photo.size > 5_000_000) return NextResponse.json({ error: "That image is over 5 MB." }, { status: 400 });
      await savePhoto(name, Buffer.from(await photo.arrayBuffer()), photo.type);
      return NextResponse.json({ ok: true });
    }
    const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!b) return NextResponse.json({ error: "Bad request" }, { status: 400 });
    const name = typeof b.name === "string" ? b.name.trim().slice(0, 120) : "";
    switch (b.action) {
      case "fide-download":
        return NextResponse.json(startFideDownload());
      case "lookup":
        if (!name) break;
        return NextResponse.json({ profile: await lookUp(name, { fide: Number(b.fide) || null, peak: Number(b.peak) || null }) });
      case "link-fide":
        if (!name) break;
        await linkFide(name, b.fideId === null ? null : Number(b.fideId) || null);
        return NextResponse.json({ ok: true });
      case "alias":
        if (!name || typeof b.alias !== "string" || !b.alias.trim()) break;
        await addAlias(name, b.alias.slice(0, 120));
        return NextResponse.json({ ok: true });
      case "unalias":
        if (typeof b.alias !== "string") break;
        await removeAlias(b.alias);
        return NextResponse.json({ ok: true });
    }
  } catch (e) {
    return fail(e);
  }
  return NextResponse.json({ error: "Bad request" }, { status: 400 });
}
