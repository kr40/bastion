import type { Category, Opening } from "@/lib/openings/types";
import { caroKann, qgdBlack, twoKnights } from "./defences";
import { danishGambit, evansGambit, smithMorra, viennaGambit } from "./gambits";
import { albin, benko, blackmarDiemer, froms, goring, halloween, latvian, marshallAttack, urusov } from "./gambits2";
import { blackburneShilling, elephantTrap, englundTrap, friedLiverTrap, legalsMate, scholarsMate } from "./traps";
import { budapest, fishingPole, french, kingsGambit, kingsIndian, laskerTrap, noahsArk, scandinavian, scotch, scotchGambit, slav, stafford } from "./more";
import { cambridgeSprings, caroSmothered, foolsMate, halosar, kieninger, magnusSmith, marshallPetroff, mortimer, petroffCopycat, poisonedB2, rubinstein, siberian, tarraschTrap, tennison } from "./traps2";
import { englundDeclined, englundGambit, offbeatBlack, quietThirdMoves } from "./faced-black";
import { vsAlekhine, vsB6, vsBenoni, vsDutch, vsNimzowitsch, vsPhilidor } from "./faced-white";
import { alapin, colle, kingsIndianAttack, nimzoIndian, petroff, pirc, ruyLopez, sicilianDragon } from "./famous";
import { caroAdvance, cochraneGambit, dutchStonewall, english, icelandicGambit, jobavaLondon, qga, trompowsky, wingGambit } from "./famous2";
import { italianDeeper, scotchBlackDeeper, twoKnightsDeeper, viennaDeeper, withDepth } from "./deeper";
import { fajarowicz, grunfeld, maxLange, modernBenoni, najdorf, portuguese, rousseau, traxler } from "./famous3";
import { elephantGambit, frenchAdvance, stauntonGambit } from "./gambits3";
import { frenchQueenTrap, greekGift, qgaPawnGrab, sicilianQa5 } from "./traps3";
import { queensGambitMore } from "./main4";
import { londonMore } from "./main5";
import { frenchAdvanceMore, frenchNc3 } from "./main6";
import { frenchBlackMore } from "./main7";
import { caroAdvanceMore, caroBlackMore, caroClassical } from "./main8";
import { petroffMore, scandinavianBlackMore, scotchBlackMore, scotchMore, vsScandinavianMore } from "./main9";
import { openSicilian } from "./main10";
import { closedSicilian, rossolimo } from "./main11";
import { acceleratedDragon, classicalScheveningen, sveshnikov, taimanovKan } from "./main12";
import { dragonMore, najdorfMore, sicilianFirstMovesMore } from "./main13";
import { catalan, vsIndian } from "./main14";
import { grunfeldMore, kingsIndianMore, nimzoMore } from "./main15";
import { modernBenoniMore, qgaMore, qgdMore, slavMore } from "./main16";
import { bogoIndian, chigorin, oldIndianCzech, queensIndian, semiSlav, tarrasch } from "./main17";
import { birds, grob, nimzoLarsen, polish, reti } from "./main18";
import { bishopsOpening, englishMore } from "./main19";
import { modern, nimzowitschBlack, owens } from "./main20";
import { dutchClassical, englishBlack, flankBlackMore, stonewallMore } from "./main21";
import { alapinMore, grandPrixMore, viennaMore, vsAlekhineMore, vsB6More, vsNimzowitschMore, vsPhilidorMore, vsPircMore } from "./main22";
import { colleMore, jobavaMore, kiaMore, trompowskyMore, vsDutchMore } from "./main23";
import { centreGameMore, fourKnightsBlackMore, londonBlackMore, pircMore, twoKnightsMore, viennaBlackMore } from "./main24";
import { evansMore, falkbeer, kingsGambitMore } from "./main25";
import { benkoMore, budapestMore, danishMore, smithMorraMore } from "./main26";
import { belgradeGambit, italianGambit, jeromeGambit, nakhmanson, schliemann } from "./main28";
import { blumenfeld, frenchWing, hennigSchara, winawerCountergambit } from "./main29";
import { horwitzMore } from "./main31";
import { milnerBarry, wingGambitDeferred } from "./main32";
import { najdorfNd5More, petrosianRee, slavPawnGrabMore } from "./main33";
import { caroBishopTrap, damiano, italianHook, italianPinTrap, sicilianSecondMovesMore, torreAttack, torreBlackMore } from "./main34";
import {
  beckerMore, czechBlackMore, czechWhiteMore, gurgenidzeMore, lionMore, oddSecondMovesMore, openSicilianRareMore, ruySidelinesMore,
  sicilianRareSecondMore, threeKnightsG6More, ulvestadMore, vsLionMore,
} from "./main35";
import {
  englishBlackBotvinnikMore, englishBotvinnikMore, grunfeldRareMore, indianRareMore, kingsIndianRareMore, noteboomMore, oddFirstMovesMore,
  queensIndianTorreMore, schlechterMore,
} from "./main36";
import { oddDefences } from "./main37";
import { dragonNg4Trap, dutchBg3More, hobbsMore, kgdE5Trap, rubinsteinFourKnightsMore, scandinavianBg4More } from "./main38";
import { alekhineNamedGambits, birdNamedGambits } from "./named1";
import { bdgNamedGambits, bishopsNamedGambits, caroNamedGambits, englishNamedGambits } from "./named2";
import { frenchNamedGambits, indianNamedGambits } from "./named3";
import { italianNamedGambits, kingsGambitG5Lines, kingsGambitNamedLines } from "./named4";
import { queensGambitNamedGambits, ruyLopezNamedGambits } from "./named5";
import { flankNamedGambits, sicilianNamedGambits, viennaNamedGambits } from "./named6";
import {
  caroBayonetMore, catalanB5More, dutchGambitsMore, gajewskiMore, grunfeldGambitMore, hubschMore, italianCastleFirstMore, morraDeclinedMore,
  oddDefencesMore, philidorBlackMore, philidorWhiteMore, polishGambitMore, polugaevskyMore, scandinavianC6More, scotchGambitsBlackMore,
  thirdMovesMore, trompowskyGambitsMore, twoKnightsQf3More, zilbermintsMore,
} from "./main39";
import {
  colleNamedMore, d4SidelinesNamedMore, englishBlackNamedMore, indianNamedMore, jobavaE6More, kiaNamedMore, londonBd3More, mengariniMore,
  miesesValenciaMore, oddDefencesNamedMore, oddFirstNamedMore, queensIndianNamedMore, secondMoveB3More, thirdMoveC4More,
} from "./main40";
import { albinMore, bdgMore, elephantMore, goringMore, latvianMore, scotchGambitMore, urusovMore, viennaGambitMore } from "./main30";
import { benkoSmothered, bxf7Trap, fischersTrap, grecosTrap, levenfishTrap, lolli, morraE5Trap, scandinavianMate, wurzburger } from "./main27";
import { italian, london, queensGambit } from "./white";
import { englundAccepted, fianchettoD4, grandPrix, viennaGame, vsCaroKann, vsFrench, vsPirc, vsScandinavian } from "./yours-white";
import { bishopsOpeningBlack, centreGameBlack, earlyQueenBlack, fourKnightsBlack, quietE4Black, ruyLopezBlack, scotchBlack, twoKnightsExtra, viennaBlack } from "./yours-black";
import { d4SidelinesBlack, flankBlack, londonBlack, marshallNote } from "./yours-black-d4";
import { mieses, vantKruijs } from "./yours-more";
import { fourKnightsWhite, philidorBlack, ponziani, stonewallAttack } from "./famous4";
import { caroExchange, frenchTarrasch, leningradDutch } from "./famous5";
import { ruyLopezMore } from "./main1";
import { ruyLopezBlackMore } from "./main2";
import { giuocoPianoBlack, italianMore } from "./main3";
import { alekhineBlack, d4SidelinesExtra, offbeatExtra, queensKnightBlack, sicilianBlack } from "./yours-more-black";

/** The chapters written for everyone and added to a lesson that already existed (PLAN-7): never from the owner's games. */
const ADDED = new Set<Opening["chapters"][number]>();
/** A lesson with chapters added beside the ones it had. Nothing is replaced. */
const add = (o: Opening, more: Opening["chapters"]): Opening => {
  for (const c of more) ADDED.add(c);
  return { ...o, chapters: [...o.chapters, ...more] };
};

/** The Two Knights and the Queen's Gambit Declined, with the chapters added from the owner's own games. */
const twoKnightsFull: Opening = { ...twoKnights, chapters: [...twoKnights.chapters, ...twoKnightsExtra] };
const qgdFull: Opening = add({ ...qgdBlack, chapters: [marshallNote, ...qgdBlack.chapters] }, qgdMore);

/** "Take the pawn and keep it", with the chapters for when you decline with 2.Nf3 instead, as the owner usually does. */
const englundFull: Opening = add({ ...englundAccepted, chapters: [...englundAccepted.chapters, ...englundDeclined] }, zilbermintsMore);

/** The odd first moves and the 1.d4 sidelines, with the chapters added from the owner's games of November 2026. */
const offbeatFull: Opening = add({ ...offbeatBlack, chapters: [...offbeatBlack.chapters, ...offbeatExtra] }, [...oddFirstMovesMore, ...oddFirstNamedMore]);
const d4SidelinesFull: Opening = add({ ...d4SidelinesBlack, chapters: [...d4SidelinesBlack.chapters, ...d4SidelinesExtra] }, [...torreBlackMore, ...hubschMore, ...d4SidelinesNamedMore]);

/** PLAN-7: the main lines added beside the chapters a lesson already had. Nothing is replaced. */
const italianFull: Opening = (() => {
  const o = withDepth(italian, italianDeeper);
  return add(add(o, italianMore), italianCastleFirstMore);
})();
const ruyLopezFull: Opening = add(add(ruyLopez, ruyLopezMore), ruySidelinesMore);
const fianchettoFull: Opening = add(fianchettoD4, horwitzMore);
const englishFull: Opening = add(add(english, englishMore), englishBotvinnikMore);
const dutchStonewallFull: Opening = add(dutchStonewall, stonewallMore);
const flankBlackFull: Opening = add(flankBlack, flankBlackMore);
const slavFull: Opening = add(add(slav, slavMore), schlechterMore);
const qgaFull: Opening = add(qga, qgaMore);
const modernBenoniFull: Opening = add(modernBenoni, modernBenoniMore);
const kingsIndianFull: Opening = add(add(kingsIndian, kingsIndianMore), [...kingsIndianRareMore, ...mengariniMore]);
const nimzoIndianFull: Opening = add(nimzoIndian, nimzoMore);
const grunfeldFull: Opening = add(add(grunfeld, grunfeldMore), grunfeldRareMore);
const sicilianDragonFull: Opening = add(sicilianDragon, dragonMore);
const najdorfFull: Opening = add(add(najdorf, najdorfMore), najdorfNd5More);
const sicilianBlackFull: Opening = add(add(add(sicilianBlack, sicilianFirstMovesMore), sicilianSecondMovesMore), sicilianRareSecondMore);
const scotchFull: Opening = add(scotch, scotchMore);
const scotchBlackFull: Opening = (() => {
  const o = withDepth(scotchBlack, scotchBlackDeeper);
  return add(add(o, scotchBlackMore), scotchGambitsBlackMore);
})();
const vsScandinavianFull: Opening = add(add(vsScandinavian, vsScandinavianMore), [...scandinavianBg4More, ...scandinavianC6More]);
const scandinavianFull: Opening = add(scandinavian, scandinavianBlackMore);
const petroffFull: Opening = add(petroff, petroffMore);
const caroKannFull: Opening = add(add(caroKann, caroBlackMore), caroBayonetMore);
const caroAdvanceFull: Opening = add(caroAdvance, caroAdvanceMore);
const frenchFull: Opening = add(french, frenchBlackMore);
const frenchAdvanceFull: Opening = add(frenchAdvance, frenchAdvanceMore);
const londonFull: Opening = add(add(london, londonMore), londonBd3More);
const queensGambitFull: Opening = add(queensGambit, queensGambitMore);
const ruyLopezBlackFull: Opening = add(add(ruyLopezBlack, ruyLopezBlackMore), gajewskiMore);

/** Every opening, gambit and trap. Each must pass the validator (npm run validate:lessons). */
const LIBRARY: Opening[] = [
  italianFull,
  londonFull,
  queensGambitFull,
  add(vsIndian, [...indianRareMore, ...grunfeldGambitMore, ...indianNamedMore]),
  add(catalan, catalanB5More),
  scotchFull,
  fianchettoFull,
  add(withDepth(viennaGame, viennaDeeper), viennaMore),
  englundFull,
  vsScandinavianFull,
  vsFrench,
  frenchAdvanceFull,
  vsCaroKann,
  add(grandPrix, grandPrixMore),
  add(openSicilian, openSicilianRareMore),
  rossolimo,
  closedSicilian,
  add(add(vsPirc, vsPircMore), czechWhiteMore),
  add(vsB6, vsB6More),
  vsBenoni,
  add(add(vsDutch, vsDutchMore), dutchBg3More),
  add(vsNimzowitsch, vsNimzowitschMore),
  add(vsAlekhine, vsAlekhineMore),
  add(add(vsPhilidor, vsPhilidorMore), [...vsLionMore, ...philidorWhiteMore]),
  ruyLopezFull,
  add(add(colle, colleMore), colleNamedMore),
  add(add(kingsIndianAttack, kiaMore), kiaNamedMore),
  add(mieses, miesesValenciaMore),
  vantKruijs,
  add(fourKnightsWhite, threeKnightsG6More),
  ponziani,
  stonewallAttack,
  add(alapin, alapinMore),
  caroAdvanceFull,
  caroExchange,
  add(caroClassical, gurgenidzeMore),
  frenchTarrasch,
  frenchNc3,
  englishFull,
  reti,
  add(birds, hobbsMore),
  nimzoLarsen,
  add(polish, polishGambitMore),
  grob,
  bishopsOpening,
  add(add(trompowsky, trompowskyMore), trompowskyGambitsMore),
  add(add(jobavaLondon, jobavaMore), jobavaE6More),
  torreAttack,
  add(oddDefences, [...oddDefencesMore, ...oddDefencesNamedMore]),
  giuocoPianoBlack,
  add(add(withDepth(twoKnightsFull, twoKnightsDeeper), twoKnightsMore), [...ulvestadMore, ...twoKnightsQf3More]),
  ruyLopezBlackFull,
  scotchBlackFull,
  add(add(fourKnightsBlack, fourKnightsBlackMore), rubinsteinFourKnightsMore),
  add(viennaBlack, viennaBlackMore),
  bishopsOpeningBlack,
  earlyQueenBlack,
  add(centreGameBlack, centreGameMore),
  // The lesson was "Against 2.d3"; it now also holds 2.Bb5, 2.Ne2 and 2.Ke2 (PLAN-10), so the name says so. Its own chapters are untouched.
  add({ ...quietE4Black, name: "Against 2.d3 and the other quiet second moves" }, [...oddSecondMovesMore, ...secondMoveB3More]),
  add(quietThirdMoves, [...thirdMovesMore, ...thirdMoveC4More]),
  caroKannFull,
  scandinavianFull,
  frenchFull,
  petroffFull,
  sicilianDragonFull,
  add(philidorBlack, [...lionMore, ...philidorBlackMore]),
  sicilianBlackFull,
  najdorfFull,
  sveshnikov,
  taimanovKan,
  classicalScheveningen,
  acceleratedDragon,
  alekhineBlack,
  add(add(pirc, pircMore), czechBlackMore),
  modern,
  owens,
  nimzowitschBlack,
  qgdFull,
  add(londonBlack, londonBlackMore),
  d4SidelinesFull,
  queensKnightBlack,
  leningradDutch,
  slavFull,
  kingsIndianFull,
  nimzoIndianFull,
  grunfeldFull,
  modernBenoniFull,
  qgaFull,
  add(semiSlav, noteboomMore),
  tarrasch,
  add(queensIndian, [...queensIndianTorreMore, ...polugaevskyMore, ...queensIndianNamedMore]),
  bogoIndian,
  chigorin,
  oldIndianCzech,
  dutchStonewallFull,
  add(dutchClassical, dutchGambitsMore),
  flankBlackFull,
  add(englishBlack, [...englishBlackBotvinnikMore, ...englishBlackNamedMore]),
  offbeatFull,
  add(viennaGambit, viennaGambitMore),
  add(evansGambit, evansMore),
  add(scotchGambit, scotchGambitMore),
  add(add(smithMorra, smithMorraMore), morraDeclinedMore),
  add(danishGambit, danishMore),
  add(add(kingsGambit, kingsGambitMore), beckerMore),
  falkbeer,
  schliemann,
  jeromeGambit,
  italianGambit,
  belgradeGambit,
  nakhmanson,
  blumenfeld,
  hennigSchara,
  frenchWing,
  milnerBarry,
  wingGambitDeferred,
  winawerCountergambit,
  add(budapest, budapestMore),
  add(urusov, urusovMore),
  add(goring, goringMore),
  froms,
  add(albin, albinMore),
  add(blackmarDiemer, bdgMore),
  halloween,
  add(latvian, latvianMore),
  add(benko, benkoMore),
  marshallAttack,
  englundGambit,
  stauntonGambit,
  add(elephantGambit, elephantMore),
  wingGambit,
  cochraneGambit,
  icelandicGambit,
  portuguese,
  fajarowicz,
  traxler,
  rousseau,
  maxLange,
  // PLAN-10: one lesson for each opening family, with a short chapter for every named gambit the app did not have.
  alekhineNamedGambits,
  birdNamedGambits,
  bishopsNamedGambits,
  bdgNamedGambits,
  caroNamedGambits,
  englishNamedGambits,
  frenchNamedGambits,
  indianNamedGambits,
  italianNamedGambits,
  kingsGambitNamedLines,
  kingsGambitG5Lines,
  queensGambitNamedGambits,
  ruyLopezNamedGambits,
  sicilianNamedGambits,
  viennaNamedGambits,
  flankNamedGambits,
  scholarsMate,
  friedLiverTrap,
  legalsMate,
  blackburneShilling,
  elephantTrap,
  englundTrap,
  stafford,
  fishingPole,
  laskerTrap,
  noahsArk,
  foolsMate,
  caroSmothered,
  petroffCopycat,
  poisonedB2,
  mortimer,
  tennison,
  magnusSmith,
  siberian,
  kieninger,
  halosar,
  cambridgeSprings,
  tarraschTrap,
  marshallPetroff,
  rubinstein,
  add(qgaPawnGrab, slavPawnGrabMore),
  petrosianRee,
  italianPinTrap,
  italianHook,
  caroBishopTrap,
  damiano,
  kgdE5Trap,
  dragonNg4Trap,
  frenchQueenTrap,
  greekGift,
  sicilianQa5,
  wurzburger,
  lolli,
  scandinavianMate,
  benkoSmothered,
  morraE5Trap,
  grecosTrap,
  levenfishTrap,
  bxf7Trap,
  fischersTrap,
];

/**
 * The lessons that have chapters built from the owner's own games (PLAN-7 section 7): his games in the
 * opening were read first, and the lesson names the moves that went wrong in them. My openings marks
 * every other lesson on a row "general": written for everyone, and not yet checked against these games.
 * When a general lesson is given such chapters, it is added here and its row changes by itself.
 */
export const FROM_YOUR_GAMES: ReadonlySet<string> = new Set(
  [
    italianFull, giuocoPianoBlack, englundFull, fianchettoFull, grandPrix, viennaGame, vsCaroKann, vsFrench, vsPirc, vsScandinavian,
    vsAlekhine, vsB6, vsBenoni, vsDutch, vsNimzowitsch, vsPhilidor, mieses, vantKruijs,
    twoKnightsFull, ruyLopezBlack, scotchBlack, fourKnightsBlack, viennaBlack, bishopsOpeningBlack, earlyQueenBlack,
    centreGameBlack, quietE4Black, quietThirdMoves, philidorBlack, sicilianBlack, alekhineBlack,
    qgdFull, londonBlack, d4SidelinesFull, queensKnightBlack, flankBlack, offbeatFull,
  ].map((o) => o.slug),
);

/**
 * Every opening, gambit and trap, with each chapter that was built from the owner's games marked
 * (`from: "your-games"`): in a lesson of the list above, every chapter that was not added for
 * everyone. The mark is for later (PLAN-7 section 7); nothing reads it on screen yet.
 */
export const OPENINGS: Opening[] = LIBRARY.map((o) =>
  FROM_YOUR_GAMES.has(o.slug) ? { ...o, chapters: o.chapters.map((c) => (ADDED.has(c) ? c : { ...c, from: "your-games" as const })) } : o,
);

export function openingBySlug(slug: string): Opening | undefined {
  return OPENINGS.find((o) => o.slug === slug);
}

export const CATEGORIES: { id: Category; title: string; blurb: string }[] = [
  { id: "white", title: "Play as White", blurb: "A first move and a plan to build your games around." },
  { id: "vs-e4", title: "Defend against 1.e4", blurb: "What to play when your opponent opens with the king's pawn." },
  { id: "vs-d4", title: "Defend against 1.d4", blurb: "What to play against the queen's pawn." },
  { id: "vs-other", title: "Defend against other first moves", blurb: "1.Nf3, 1.c4, 1.e3 and the rest: one set-up that works against all of them." },
  { id: "gambit", title: "Gambits", blurb: "Give a pawn, get an attack. Each comes with an honest risk label, and how to face it." },
  { id: "trap", title: "Traps to know", blurb: "Famous tricks, taught from both sides: how to spring them and how not to fall for them." },
];
