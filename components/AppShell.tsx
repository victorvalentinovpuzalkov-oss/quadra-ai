"use client";

import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import Sidebar, { NAV } from "./Sidebar";
import { useI18n } from "../lib/i18n";

/** Durata dell'uscita: deve combaciare con --exit in globals.css. */
const EXIT_MS = 170;

type ShellValue = {
  openMenu: () => void;
  navigate: (href: string) => void;
};

const ShellContext = createContext<ShellValue>({
  openMenu: () => {},
  navigate: () => {},
});

export function useShell() {
  return useContext(ShellContext);
}

const ORDER = ["/", ...NAV.map((item) => item.href)];

function indexOf(path: string) {
  const i = ORDER.indexOf(path);
  return i === -1 ? ORDER.length : i;
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { lang, dir } = useI18n();
  const [menuOpen, setMenuOpen] = useState(false);

  // `from` è la rotta su cui era partita l'uscita: quando il pathname cambia
  // la condizione decade da sola, senza bisogno di un effetto che azzeri lo stato.
  const [leaving, setLeaving] = useState<{ from: string; dir: 1 | -1 } | null>(
    null
  );

  // Reset dell'uscita appena cambia la rotta, durante il render (pattern React
  // per lo stato derivato dal render precedente). Senza, tornando indietro col
  // tasto del browser su una pagina che coincide con `leaving.from`, la vista
  // resterebbe in "out" — cioè a opacità zero, una pagina nera — perché il
  // tasto indietro non passa da `navigate()` e nulla ripulirebbe lo stato.
  // Farlo nel render, e non in un effetto, azzera prima del paint: niente
  // lampo di transizione al ritorno.
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setLeaving(null);
  }

  const isLeaving = leaving?.from === pathname;
  const direction = leaving?.dir ?? 1;

  const isLanding = pathname === "/";

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
  }, [lang, dir]);

  const navigate = useCallback(
    (href: string) => {
      if (href === pathname) return;

      const forward = indexOf(href) > indexOf(pathname);
      setLeaving({ from: pathname, dir: forward ? 1 : -1 });

      // La pagina esce, poi si naviga: il nuovo contenuto entra già animato.
      window.setTimeout(() => router.push(href), EXIT_MS);
    },
    [pathname, router]
  );

  const shell: ShellValue = {
    openMenu: () => setMenuOpen(true),
    navigate,
  };

  if (isLanding) {
    return (
      <ShellContext.Provider value={shell}>
        <Ambient />
        <div className="shell">
          <main
            key={pathname}
            className={`view${isLeaving ? " out" : " in"}`}
            data-dir={direction}
          >
            {children}
          </main>
        </div>
      </ShellContext.Provider>
    );
  }

  return (
    <ShellContext.Provider value={shell}>
      <Ambient />

      <div className="shell with-sidebar">
        <Sidebar open={menuOpen} onNavigate={() => setMenuOpen(false)} />

        {menuOpen && (
          <div className="scrim" onClick={() => setMenuOpen(false)} />
        )}

        <div className="shell-main">
          <span className={`route-beam${isLeaving ? " on" : ""}`} />

          <div
            key={pathname}
            className={`view${isLeaving ? " out" : " in"}`}
            data-dir={direction}
          >
            {children}
          </div>
        </div>
      </div>
    </ShellContext.Provider>
  );
}

function Ambient() {
  return (
    <div className="ambient" aria-hidden="true">
      <span className="ambient-orb one" />
      <span className="ambient-orb two" />
      <span className="ambient-orb three" />
      <span className="grain" />
    </div>
  );
}
