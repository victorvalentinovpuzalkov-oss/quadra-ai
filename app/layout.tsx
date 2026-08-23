import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import AppShell from "../components/AppShell";

/**
 * I font sono self-hosted da next/font: nessuna richiesta a Google in
 * esecuzione, nessun salto di layout al primo render. I sottoinsiemi coprono
 * le lingue con interfaccia tradotta che usano alfabeti latini, cirillico e
 * greco; per cinese, giapponese e arabo si usano i font di sistema, elencati
 * nella catena di fallback in globals.css.
 */
const sans = Inter({
  subsets: ["latin", "latin-ext", "cyrillic", "greek"],
  variable: "--font-sans-loaded",
  display: "swap",
  fallback: ["system-ui", "sans-serif"],
});

const mono = JetBrains_Mono({
  subsets: ["latin", "latin-ext"],
  variable: "--font-mono-loaded",
  display: "swap",
  fallback: ["ui-monospace", "monospace"],
});

export const metadata: Metadata = {
  title: "Quadra AI — Piattaforma AI locale",
  description:
    "Esegui, gestisci e conversa con modelli AI locali. Privati, senza API e senza costi per token.",
};

export const viewport: Viewport = {
  themeColor: "#000000",
};

const noFlashTheme = `
(function(){
  try {
    var t = localStorage.getItem("quadra.theme");
    document.documentElement.setAttribute("data-theme", t === "light" ? "light" : "dark");
  } catch (e) {
    document.documentElement.setAttribute("data-theme", "dark");
  }
})();
`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="it"
      data-theme="dark"
      className={`${sans.variable} ${mono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: noFlashTheme }} />
      </head>
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
