/**
 * A word as a search box should compare it: lower case and without accents, so that typing
 * "castellvi", "polgar" or "reti" finds Castellví, Polgár and Réti. Letters that do not come apart
 * into a plain letter and an accent (ł, ø, đ, ß, æ, œ) are mapped by hand.
 */
export function fold(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ł/g, "l")
    .replace(/ø/g, "o")
    .replace(/đ/g, "d")
    .replace(/ß/g, "ss")
    .replace(/æ/g, "ae")
    .replace(/œ/g, "oe");
}
