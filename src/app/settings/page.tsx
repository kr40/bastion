import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/PageHeader";
import { BoardPrefs } from "@/components/settings/BoardPrefs";
import { CoachKeyPanel } from "@/components/settings/CoachKeyPanel";
import { CoursesPanel } from "@/components/settings/CoursesPanel";
import { DataPanel } from "@/components/settings/DataPanel";
import { StartAgainPanel } from "@/components/settings/StartAgainPanel";
import Link from "next/link";
import { BooksPanel } from "@/components/settings/BooksPanel";
import { EngineSettingsPanel } from "@/components/settings/EngineSettingsPanel";
import { HostBanner } from "@/components/settings/HostBanner";
import { LichessTokenPanel } from "@/components/settings/LichessTokenPanel";
import { MaiaPanel } from "@/components/settings/MaiaPanel";
import { MenuFavoritesPanel } from "@/components/settings/MenuFavoritesPanel";
import { NewsSwitch } from "@/components/settings/NewsSwitch";
import { RegionPanel } from "@/components/settings/RegionPanel";
import { SettingsGroup, SettingsNav } from "@/components/settings/SettingsGroup";
import { SyncPanel } from "@/components/settings/SyncPanel";
import { TablebasePanel } from "@/components/settings/TablebasePanel";
import { TwitchPanel } from "@/components/settings/TwitchPanel";
import { UpdatesPanel } from "@/components/settings/UpdatesPanel";
import { YoutubePanel } from "@/components/settings/YoutubePanel";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <div className="page page-read">
      <PageHeader title="Settings" />
      <HostBanner />
      <SettingsNav />
      <div className="mt-8 flex flex-col gap-14">
        <SettingsGroup id="general" about="How the board looks and sounds, where you are, and your first answers.">
        <section aria-labelledby="board-heading" className="scroll-mt-16">
          <h3 id="board-heading" className="text-h3">
            Board and sound
          </h3>
          <p className="mt-1 text-small text-ink-soft">
            <span className="sm:hidden">Saved on this device only.</span>
            <span className="hidden sm:inline">Saved in this browser only (other devices keep their own look and sound).</span>
          </p>
          <div className="mt-5">
            <BoardPrefs />
          </div>
        </section>
        <section aria-labelledby="favorites-heading" className="scroll-mt-16 border-t border-line pt-6">
          <h3 id="favorites-heading" className="text-h3">
            Left menu favorites
          </h3>
          <p className="mt-1 text-small text-ink-soft">Pin your most-used screens to a Favorites dropdown at the top of the left menu. Saved in this browser only.</p>
          <div className="mt-4">
            <MenuFavoritesPanel />
          </div>
        </section>
        <section aria-labelledby="region-heading" className="scroll-mt-16 border-t border-line pt-6">
          <h3 id="region-heading" className="text-h3">
            Where you are
          </h3>
          <p className="mt-1 text-small text-ink-soft">Sets the currency of book prices and what &ldquo;today&rdquo; means for your games.</p>
          <div className="mt-4">
            <RegionPanel />
          </div>
        </section>
        <section aria-labelledby="setup-heading" className="border-t border-line pt-6">
          <h3 id="setup-heading" className="text-h3">
            Setup
          </h3>
          <p className="mt-1 text-small text-ink-soft">
            Your experience, accounts, repertoire, and optional downloads.{" "}
            <Link href="/welcome" className="font-semibold text-brass-text underline-offset-2 hover:underline">
              Run setup wizard
            </Link>
            {" · "}
            <Link href="/welcome?step=tools" className="font-semibold text-brass-text underline-offset-2 hover:underline">
              Tools &amp; downloads checklist
            </Link>
            .
          </p>
        </section>
        </SettingsGroup>
        <SettingsGroup id="accounts" about="Your Chess.com and Lichess games, and everything Bastion stores on its host server.">
        <section aria-labelledby="games-heading" className="scroll-mt-16">
          <h3 id="games-heading" className="text-h3">
            Your games
          </h3>
          <div className="mt-4">
            <SyncPanel />
          </div>
          <div className="mt-4">
            <NewsSwitch />
          </div>
        </section>
        <section aria-labelledby="lichess-heading" className="border-t border-line pt-6">
          <h3 id="lichess-heading" className="text-h3">
            Lichess
          </h3>
          <p className="mt-1 text-small text-ink-soft">Optional. A free personal token adds how moves score at your rating.</p>
          <div className="mt-4">
            <LichessTokenPanel />
          </div>
        </section>
        <section aria-labelledby="data-heading" className="border-t border-line pt-6">
          <h3 id="data-heading" className="text-h3">
            Your data
          </h3>
          <p className="mt-1 text-small text-ink-soft">Everything lives on the machine hosting Bastion (never in a third-party cloud).</p>
          <div className="mt-4">
            <DataPanel />
          </div>
          <div className="mt-6 border-t border-line pt-6">
            <StartAgainPanel />
          </div>
        </section>
        </SettingsGroup>
        <SettingsGroup id="updates" about="Check for newer versions of Bastion, Stockfish, Lumbra's Gigabase, Maia-3, and Lichess puzzles.">
        <section aria-labelledby="updates-heading" className="scroll-mt-16">
          <h3 id="updates-heading" className="sr-only">
            Updates
          </h3>
          <UpdatesPanel />
        </section>
        </SettingsGroup>
        <SettingsGroup id="coach" about="Optional. The coach runs on Claude or Gemini with a key of your own.">
        <section aria-labelledby="coach-heading" className="scroll-mt-16">
          <h3 id="coach-heading" className="text-h3">
            Coach
          </h3>
          <p className="mt-1 text-small text-ink-soft">Optional. Runs on Claude or Gemini with your own key; every move it names is checked first.</p>
          <div className="mt-4">
            <CoachKeyPanel />
          </div>
        </section>
        </SettingsGroup>
        <SettingsGroup id="advanced" about="Optional extras that most people never need: an engine on another computer, endgame tablebases, human-like opponents, opening books, bringing in a course you own, and the keys for Chess TV and Videos." fold>
        <section aria-labelledby="engine-heading" className="scroll-mt-16">
          <h3 id="engine-heading" className="text-h3">
            Engine
          </h3>
          <p className="mt-1 text-small text-ink-soft">
            Run a native engine installed on the Bastion host, or connect a remote engine bridge on another PC (such as your desktop). If unreachable, the built-in browser engine takes over.
          </p>
          <div className="mt-5">
            <EngineSettingsPanel />
          </div>
        </section>
        <section aria-labelledby="tablebase-heading" className="border-t border-line pt-6">
          <h3 id="tablebase-heading" className="text-h3">
            Endgame tablebases
          </h3>
          <p className="mt-1 text-small text-ink-soft">Exact answers for endings with few pieces: who wins, and which moves keep the result.</p>
          <div className="mt-4">
            <TablebasePanel />
          </div>
        </section>
        <section aria-labelledby="maia-heading" className="scroll-mt-16 border-t border-line pt-6">
          <h3 id="maia-heading" className="text-h3">
            Human-like opponents
          </h3>
          <p className="mt-1 text-small text-ink-soft">Optional. Maia-3 predicts the moves people of a given rating play. Runs on the Bastion host, with an optional remote GPU server on another PC.</p>
          <div className="mt-5">
            <MaiaPanel />
          </div>
        </section>
        <section aria-labelledby="books-heading" className="border-t border-line pt-6">
          <h3 id="books-heading" className="text-h3">
            Opening books
          </h3>
          <div className="mt-5">
            <BooksPanel />
          </div>
        </section>
        <section aria-labelledby="courses-heading" className="scroll-mt-16 border-t border-line pt-6">
          <h3 id="courses-heading" className="text-h3">
            My courses
          </h3>
          <p className="mt-1 max-w-[65ch] text-body text-ink-soft">Books and courses you own that have been brought into the app, and how to add another.</p>
          <div className="mt-4">
            <CoursesPanel />
          </div>
        </section>
        <section aria-labelledby="twitch-heading" id="twitch" className="scroll-mt-16 border-t border-line pt-6">
          <h3 id="twitch-heading" className="text-h3">
            Chess TV
          </h3>
          <p className="mt-1 text-small text-ink-soft">Optional. With the keys of a free Twitch application of your own, the Watch pages list who is streaming chess.</p>
          <div className="mt-4">
            <TwitchPanel />
          </div>
        </section>
        <section aria-labelledby="youtube-heading" id="youtube" className="scroll-mt-16 border-t border-line pt-6">
          <h3 id="youtube-heading" className="text-h3">
            Videos
          </h3>
          <p className="mt-1 text-small text-ink-soft">Optional. With a YouTube API key of your own, the Videos page follows chess channels and keeps series to watch in order.</p>
          <div className="mt-4">
            <YoutubePanel />
          </div>
        </section>
        </SettingsGroup>
      </div>
    </div>
  );
}
