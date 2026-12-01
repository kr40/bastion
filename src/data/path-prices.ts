/**
 * What the books on the reading list cost where you live, and where to buy them (PLAN-6).
 * Read from the shop's own listing on the date given; a price moves, so it is shown as "about".
 * Only shops are linked: a book under copyright is never linked as a file.
 */
export interface ShopPrice {
  /** "about ₹338" */
  price: string;
  url: string;
  shop: string;
}

/** amazon.in, read on 23 November 2026: the listing's code and its price in rupees. */
const AMAZON_IN: Record<string, [asin: string, rupees: number, each?: true]> = {
  "fischer-teaches": ["0553263153", 338],
  "winning-chess-tactics": ["1857443861", 1920],
  "logical-chess": ["1837330565", 2379],
  "silman-endgame": ["1890085103", 1199],
  "winning-chess-strategies": ["1857443853", 2536],
  "amateurs-mind": ["1890085022", 695],
  "simple-chess": ["0486424200", 650],
  "100-endgames": ["908331121X", 3156],
  "100-endgames-workbook": ["9056918176", 639],
  woodpecker: ["1784832766", 910],
  reassess: ["1890085138", 1782],
  "yusupov-1": ["1906552010", 1478],
  "chess-structures": ["178483274X", 3065],
  "mastering-strategy": ["1857446488", 2699],
  "endgame-strategy": ["B0B3SFKP3X", 1797],
  "art-of-attack": ["1857444000", 2317],
  "dvoretsky-endgame-manual": ["1963885104", 4103],
  "gm-prep-positional": ["1907982272", 2731],
  "yusupov-evolution": ["1906552401", 1649, true],
  "gelfand-positional": ["1784832693", 3059],
  "pump-up-your-rating": ["1784832731", 4243],
  "zurich-1953": ["1638230919", 2453],
};

/** The price and shop for a book in a country, when one has been looked up; otherwise the list shows its price in dollars. */
export function shopPrice(courseId: string, country: string): ShopPrice | null {
  if (country !== "IN") return null;
  const hit = AMAZON_IN[courseId];
  if (!hit) return null;
  const [asin, rupees, each] = hit;
  return { price: `about ₹${rupees.toLocaleString("en-IN")}${each ? " each" : ""}`, url: `https://www.amazon.in/dp/${asin}`, shop: "Amazon" };
}
