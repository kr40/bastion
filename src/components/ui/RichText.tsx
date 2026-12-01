import { GLOSSARY, type GlossaryKey } from "@/data/glossary";
import { Term } from "./Term";

const PROPER = new Set<GlossaryKey>(["friedLiver"]);

/** Renders text where [[glossaryKey]] markers become tappable definitions. */
export function RichText({ text }: { text: string }) {
  const parts = text.split(/(\[\[[A-Za-z]+\]\])/g);
  return (
    <>
      {parts.map((part, i) => {
        const m = part.match(/^\[\[([A-Za-z]+)\]\]$/);
        if (m && m[1] in GLOSSARY) {
          const k = m[1] as GlossaryKey;
          // Mid-sentence, a common noun reads in lower case ("a fork"); names like the Fried Liver keep their capitals.
          const before = parts.slice(0, i).join("");
          const mid = before.trim() !== "" && !/[.!?:]\s*$/.test(before);
          const term = GLOSSARY[k].term;
          return (
            <Term key={i} k={k}>
              {mid && !PROPER.has(k) ? term.toLowerCase() : term}
            </Term>
          );
        }
        return part;
      })}
    </>
  );
}
