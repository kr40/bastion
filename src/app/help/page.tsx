import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui/PageHeader";
import { ShortcutsButton } from "@/components/shell/ShortcutsButton";
import { GUIDES } from "@/data/help";
import { ROW_LINK } from "@/components/ui/Text";

export const metadata: Metadata = { title: "Help" };

export default function HelpPage() {
  return (
    <div className="page page-read">
      <PageHeader title="Help" actions={<ShortcutsButton />} />
      <div className="mt-5 rounded-panel border border-line bg-surface px-5 py-4">
        <p className="text-body">
          <Link href="/help/glossary" className="font-semibold text-brass-text underline-offset-2 hover:underline">
            Glossary
          </Link>
          <span className="text-ink-soft">: every chess term the app uses, in plain language.</span>
        </p>
        <nav aria-label="Guides" className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-3 text-small">
          {GUIDES.map((g) => (
            <a key={g.id} href={`#${g.id}`} className={ROW_LINK}>
              {g.title}
            </a>
          ))}
        </nav>
      </div>
      <div className="mt-6 flex flex-col gap-4">
        {GUIDES.map((g) => (
          <section key={g.id} id={g.id} aria-labelledby={`${g.id}-h`} className="scroll-mt-6 rounded-panel border border-line bg-surface p-5">
            <h2 id={`${g.id}-h`} className="text-h3">
              {g.title}
            </h2>
            <p className="mt-1 text-body text-ink-soft">{g.summary}</p>
            <ol className="mt-3 flex list-decimal flex-col gap-2 pl-5 text-body">
              {g.steps.map((s) => (
                <li key={s} className="max-w-[68ch] pl-1">
                  {s}
                </li>
              ))}
            </ol>
            <p className="mt-3 flex flex-wrap gap-x-4 text-small">
              {g.links.map((l) => (
                <Link key={l.href} href={l.href} className={ROW_LINK}>
                  Open {l.label}
                </Link>
              ))}
            </p>
          </section>
        ))}
      </div>
    </div>
  );
}
