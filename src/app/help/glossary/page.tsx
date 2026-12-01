import type { Metadata } from "next";
import { GlossaryList, type GlossaryEntry } from "@/components/help/GlossaryList";
import { BackLink } from "@/components/ui/BackLink";
import { PageHeader } from "@/components/ui/PageHeader";
import { GLOSSARY } from "@/data/glossary";

export const metadata: Metadata = { title: "Glossary" };

/** Every term in the glossary in alphabetical order, each with its lesson where there is one (PLAN-4 phase 36). */
const ENTRIES: GlossaryEntry[] = Object.entries(GLOSSARY)
  .map(([key, e]) => ({ key, term: e.term.charAt(0).toUpperCase() + e.term.slice(1), definition: e.definition, see: "see" in e ? e.see : undefined }))
  .sort((a, b) => a.term.localeCompare(b.term));

export default function GlossaryPage() {
  return (
    <div className="page page-read">
      <PageHeader
        back={<BackLink href="/help" label="Help" />}
        title="Glossary"
        meta="The words chess players use, in plain language. Where a term has a lesson, the link is beside it."
      />
      <GlossaryList entries={ENTRIES} />
    </div>
  );
}
