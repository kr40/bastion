import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible_Next, Geist, IBM_Plex_Sans, Inter, JetBrains_Mono, Source_Sans_3, Young_Serif } from "next/font/google";
import { InlineScript } from "@/components/InlineScript";
import { AppShell } from "@/components/shell/AppShell";
import { OwnPieces } from "@/components/shell/OwnPieces";
import { StartCheck } from "@/components/shell/StartCheck";
import { themeScript } from "@/components/ui/ThemeToggle";
import { choiceScript } from "@/lib/choice-script";
import "./globals.css";

// The app's own pair: Geist for everything that is read as words (menus, headings, names, lessons), and
// JetBrains Mono for what is read as chess (moves, clocks, evaluations, the board's letters and numbers),
// where digits of one width keep a ticking clock and a column of moves from shifting.
const geist = Geist({ variable: "--font-geist", subsets: ["latin"] });
const jetbrains = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"] });

// The serif that headings can still be set in (Settings), fetched only when chosen.
const youngSerif = Young_Serif({
  variable: "--font-young-serif",
  weight: "400",
  subsets: ["latin"],
  preload: false,
});

const atkinson = Atkinson_Hyperlegible_Next({
  variable: "--font-atkinson",
  subsets: ["latin"],
  // No metric overrides exist for this family yet; fall back to the system face.
  adjustFontFallback: false,
  fallback: ["system-ui", "sans-serif"],
  preload: false,
});

// The other text faces offered in Settings: each drawn for small sizes on a screen. Only the chosen one is fetched by the browser.
const inter = Inter({ variable: "--font-inter", subsets: ["latin"], preload: false });
const plex = IBM_Plex_Sans({ variable: "--font-plex", subsets: ["latin"], weight: ["400", "500", "600", "700"], preload: false });
const sourceSans = Source_Sans_3({ variable: "--font-source", subsets: ["latin"], preload: false });

export const metadata: Metadata = {
  title: { default: "Bastion", template: "%s · Bastion" },
  description: "A calm chess coach: learn openings, train, and understand your own games.",
  applicationName: "Bastion",
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
  appleWebApp: { capable: true, title: "Bastion", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#edf0ec" },
    { media: "(prefers-color-scheme: dark)", color: "#0e1c15" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geist.variable} ${jetbrains.variable} ${youngSerif.variable} ${atkinson.variable} ${inter.variable} ${plex.variable} ${sourceSans.variable}`} suppressHydrationWarning>
      <head>
        <InlineScript html={themeScript} />
        <InlineScript html={choiceScript} />
      </head>
      <body>
        <OwnPieces />
        <StartCheck />
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
