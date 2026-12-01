const COMMON = new Set(["chess", "open", "tour", "final", "finals", "grand", "round", "robin", "rapid", "blitz", "group", "women", "womens", "championship", "championships", "world", "international", "tournament", "with", "from", "game", "match", "live"]);
const tokens = (text: string) => [...new Set(text.toLowerCase().normalize("NFD").replace(/[^a-z ]+/g, " ").split(/\s+/).filter((w) => w.length >= 4 && !COMMON.has(w)))];

/**
 * Whether a broadcaster's stream is about this event: its title names two of the event's telling
 * words, or one of them and one of its players, or two of its players. "World Championship" alone
 * is in too many titles to count.
 */
export function aboutEvent(title: string, eventName: string, players: string | null): boolean {
  const text = ` ${title.toLowerCase().normalize("NFD").replace(/[^a-z ]+/g, " ")} `;
  const hits = (ws: string[]) => ws.filter((w) => text.includes(` ${w}`)).length;
  const names = hits(tokens(eventName));
  const people = hits(tokens(players ?? ""));
  return names >= 2 || (names >= 1 && people >= 1) || people >= 2;
}

/** Words that make one event a different event from another of nearly the same name: the cadets' world championship is not the world championship. */
const KINDS = ["cadet", "cadets", "junior", "juniors", "youth", "senior", "seniors", "women", "womens", "girls", "amateur", "amateurs", "team", "teams", "rapid", "blitz", "school", "schools", "candidates", "olympiad", "cup"];

/**
 * Whether a headline is about this event. It has to name the event's telling words (two of them, or
 * the one there is), and it has to be the same kind of event: a headline about the World Championship
 * is not about the World Cadet Championship, nor the other way round. An event whose name has no
 * telling word of its own ("FIDE World Chess Championship 2026") is matched on "world championship".
 */
export function aboutNews(text: string, eventName: string): boolean {
  const flat = (x: string) => ` ${x.toLowerCase().normalize("NFD").replace(/[^a-z ]+/g, " ").replace(/\s+/g, " ")} `;
  const [t, n] = [flat(text), flat(eventName)];
  const has = (hay: string, w: string) => hay.includes(` ${w} `) || hay.includes(` ${w}s `);
  // The same kind: every kind-word of the event is in the headline, and the headline has none the event lacks.
  for (const k of KINDS) if (has(n, k) !== has(t, k) && !(k.endsWith("s") && has(n, k.slice(0, -1)) === has(t, k.slice(0, -1)))) return false;
  const telling = tokens(eventName).filter((w) => w !== "fide" && !KINDS.includes(w));
  if (telling.length === 0) return /world (chess )?championship/.test(n) ? /world (chess )?championship/.test(t) : KINDS.some((k) => has(n, k) && has(t, k));
  const hits = telling.filter((w) => t.includes(` ${w}`)).length;
  return hits >= Math.min(2, telling.length);
}

/** Words an event's name has when it is written in English. */
const ENGLISH = /\b(championships?|masters?|cup|classic|invitational|tour|grand prix|league|superleague|festival|trophy|memorial|tournament|team|teams|nights?|group|age|olympiad|match|norm|world|international|national|nations|women|womens|junior|juniors|youth|amateur|corporate|individual|club|challenge|series|finals?|qualifier|university|school|city|county|state|winter|summer|spring|autumn|fall|weekend|congress|legends|rising|stars)\b/;
/** Words every language uses for a chess event, which by themselves don't make a name English. */
const BORROWED = /\b(open|rapid|blitz|chess|bullet)\b/;
/** Words of other languages that event names are made of. */
const OTHER = /\b(schach|turm|echecs|ajedrez|xadrez|scacchi|szachy|sah|sahovski|satranc|skak|sjakk|schaken|torneo|torneio|tournoi|turnier|turnir|turniej|campeonato|campionato|championnat|meisterschaft|mistrzostwa|prvenstvo|prvenstva|ekipno|pojedinacno|juegos|equipos|edizione|edicion|runda|rodada|ronde|liga|ligue|de|da|do|del|della|der|und|por|para|im|na|za|lat|dm|km|emt)\b/;

/**
 * Whether an event's name is written in English, by its words: it has a word that only English uses
 * for an event ("Championship", "Masters", "Trophy"), or it is made of the words every language
 * borrows ("Open", "Rapid", "Blitz") with none from another language beside them. "Funchal Chess
 * Open" is; "Schach im Turm Blitz" and "Campeonato da Cidade de Bauru" are not. (The list of events
 * can be long, and the owner asked for the ones he can't read to be left out of it.)
 */
export function englishName(name: string): boolean {
  const n = ` ${name.toLowerCase().normalize("NFD").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ")} `;
  if (ENGLISH.test(n)) return true;
  return BORROWED.test(n) && !OTHER.test(n);
}

/**
 * A round's name in English. The broadcast gives rounds its own default name, and now and then it
 * comes in another language whatever language is asked for ("Runde 2", "Ronda 5", "6.\u00aa Rodada"):
 * the word is put into English here, so the list doesn't change language from one hour to the next.
 */
export function roundName(name: string): string {
  return name
    .replace(/(\d+)\s*\.?\s*[\u00aa\u00ba]?\s*(runde|runda|ronde|ronda|rodada|kolo|krog|turno|tur|giornata|fordulo|kierros|omgang|rond|etapa)\b/gi, "Round $1")
    .replace(/\b(runde|runda|ronde|ronda|rodada|kolo|krog|turno|tur|giornata|fordulo|kierros|omgang|rond|etapa)\b\.?\s*(\d+)/gi, "Round $2")
    .replace(/\b(partie|partida|partita|spiel)\b\s*(\d+)/gi, "Game $2")
    .trim();
}
