"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import LanguagePicker from "./LanguagePicker";
import TransitionLink from "./TransitionLink";
import { useI18n } from "../lib/i18n";

export default function Navbar() {
  const { t } = useI18n();
  const [stuck, setStuck] = useState(false);

  useEffect(() => {
    function onScroll() {
      setStuck(window.scrollY > 24);
    }

    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className={`landing-nav${stuck ? " stuck" : ""}`}>
      <div className="inner">
        <Link href="/" className="sidebar-brand" style={{ padding: 0 }}>
          <span className="mark">Q</span>
          <span className="brand-name">Quadra AI</span>
        </Link>

        <span className="grow" />

        <nav className="landing-links">
          <a href="#piattaforma">{t("nav.platform")}</a>
          <a href="#modelli">{t("nav.models")}</a>
          <a href="#come-funziona">{t("nav.how")}</a>
          <TransitionLink href="/extension">{t("nav.extension")}</TransitionLink>
        </nav>

        <div className="nav-lang">
          <LanguagePicker compact />
        </div>

        <TransitionLink href="/chat" className="btn btn-primary btn-sm">
          {t("action.openApp")}
        </TransitionLink>
      </div>
    </header>
  );
}
