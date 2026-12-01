/**
 * A link to a master game on the analysis board. Masters numbers come from your reference databases
 * when you have any (ids like "5-123": database and game), otherwise from the Lichess masters
 * database (eight letters and digits).
 */
export const masterGameHref = (id: string) => (/^\d+-\d+$/.test(id) ? `/analysis?ref=${id}` : `/analysis?game=${id}`);
