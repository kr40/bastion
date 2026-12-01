"use client";

import { PlayerBar } from "@/components/board/PlayerBar";
import { useFidePlayer } from "@/components/board/useFidePlayer";
import { useSitePlayer } from "@/components/board/useSitePlayer";
import type { Color } from "@/lib/chess/types";
import { clockText } from "@/lib/games/clock";
import { resultCode } from "@/lib/games/result";
import type { GameOnBoard } from "./onBoard";

/**
 * The faces of a game's two players: for a game of the owner's played on Chess.com, both accounts'
 * pictures, titles and countries; for anyone else's game, the players' own pages (title, country,
 * photograph). The same two sources the review and the game screen use.
 */
export function useGameFaces(game: GameOnBoard | null) {
  const mine = !!game?.you && game.site === "chesscom";
  const others = !!game && !game.you;
  const accounts = { white: useSitePlayer(game?.players.white.name, mine), black: useSitePlayer(game?.players.black.name, mine) };
  const faces = { white: useFidePlayer(game?.players.white.name, others), black: useFidePlayer(game?.players.black.name, others) };
  return { accounts, faces };
}

/**
 * One player's bar beside the analysis board when a game is on it (PLAN-8, step 2): the name with
 * its title, rating, country and picture, the pieces taken, the clock at the move shown, and the
 * point scored once the last move of the game is on the board.
 */
export function GameBar({
  game,
  colour,
  fen,
  clock,
  atEnd,
  toMove,
  found,
}: {
  game: GameOnBoard;
  colour: Color;
  fen: string;
  /** This side's clock at the position shown, in seconds; null in a side line or a game without clocks. */
  clock: number | null;
  /** The last move of the game is on the board. */
  atEnd: boolean;
  toMove: boolean;
  found: ReturnType<typeof useGameFaces>;
}) {
  const p = game.players[colour];
  const account = found.accounts[colour];
  const face = found.faces[colour];
  const code = resultCode(game.result);
  const point = !atEnd || code === null ? null : code === "1/2-1/2" ? "½" : (code === "1-0") === (colour === "white") ? "1" : "0";
  return (
    <PlayerBar
      colour={colour}
      fen={fen}
      point={point as "1" | "½" | "0" | null}
      clock={clock === null ? undefined : clockText(clock)}
      name={game.you ? (colour === game.you ? "You" : p.name) : p.name}
      title={p.title ?? account?.title ?? face?.title}
      rating={p.rating}
      note={account?.country ?? face?.fed}
      avatar={account?.avatar ?? face?.photo}
      avatarCredit={face?.photo && !account?.avatar ? face.photoCredit : undefined}
      href={game.you ? undefined : `/games/players/${encodeURIComponent(p.name)}`}
      toMove={toMove && !(atEnd && code !== null)}
    />
  );
}
