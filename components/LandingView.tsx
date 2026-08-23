"use client";

import CountUp from "./CountUp";
import ModelList from "./ModelList";
import Navbar from "./Navbar";
import TransitionLink from "./TransitionLink";
import Reveal from "./Reveal";
import {
  IconArrow,
  IconBolt,
  IconChip,
  IconGlobe,
  IconLayers,
  IconPaperclip,
  IconShield,
} from "./Icons";
import { useI18n, type DictKey } from "../lib/i18n";
import { LANGUAGES } from "../lib/languages";

const FEATURES: { Icon: typeof IconShield; title: DictKey; text: DictKey }[] = [
  { Icon: IconShield, title: "landing.f1t", text: "landing.f1d" },
  { Icon: IconGlobe, title: "landing.f2t", text: "landing.f2d" },
  { Icon: IconBolt, title: "landing.f3t", text: "landing.f3d" },
  { Icon: IconLayers, title: "landing.f4t", text: "landing.f4d" },
  { Icon: IconPaperclip, title: "landing.f5t", text: "landing.f5d" },
  { Icon: IconChip, title: "landing.f6t", text: "landing.f6d" },
];

const STEPS: { title: DictKey; text: DictKey }[] = [
  { title: "landing.s1t", text: "landing.s1d" },
  { title: "landing.s2t", text: "landing.s2d" },
  { title: "landing.s3t", text: "landing.s3d" },
];

const FEATURED = [
  "llama3.1:8b",
  "qwen3:8b",
  "deepseek-r1:7b",
  "gemma3:4b",
  "qwen2.5-coder:14b",
  "qwen2.5-coder:32b",
];

export default function LandingView() {
  const { t } = useI18n();

  return (
    <>
      <Navbar />

      <main className="landing">
        <section className="container hero">
          <span className="eyebrow">
            <span className="dot live" />
            {t("landing.eyebrow")}
          </span>

          <h1>
            {t("landing.h1a")}
            <br />
            {t("landing.h1b")}
          </h1>

          <p className="lede">{t("landing.lede")}</p>

          <div className="hero-actions">
            <TransitionLink href="/chat" className="btn btn-primary">
              {t("action.start")}
              <IconArrow size={16} />
            </TransitionLink>
            <TransitionLink href="/models" className="btn btn-ghost">
              {t("action.explore")}
            </TransitionLink>
            <TransitionLink href="/extension" className="btn btn-ghost">
              {t("ext.download")}
            </TransitionLink>
          </div>

          <p className="hero-note">{t("landing.note")}</p>

          <div className="scroll-hint" aria-hidden="true" />
        </section>

        <section className="container section" id="piattaforma">
          <Reveal>
            <div className="stat-row">
              <div className="stat">
                <b>
                  <CountUp to={133} />
                </b>
                <span>{t("landing.statModels")}</span>
              </div>
              <div className="stat">
                <b>0€</b>
                <span>{t("landing.statCost")}</span>
              </div>
              <div className="stat">
                <b>
                  <CountUp to={LANGUAGES.length} suffix="+" />
                </b>
                <span>{t("landing.statLangs")}</span>
              </div>
              <div className="stat">
                <b>
                  <CountUp to={100} suffix="%" />
                </b>
                <span>{t("landing.statLocal")}</span>
              </div>
            </div>
          </Reveal>
        </section>

        <section className="container section">
          <Reveal>
            <div className="section-head">
              <h2>{t("landing.featuresTitle")}</h2>
              <p>{t("landing.featuresLede")}</p>
            </div>
          </Reveal>

          <div className="feature-grid">
            {FEATURES.map(({ Icon, title, text }, index) => (
              <Reveal key={title} delay={index * 70}>
                <article className="feature">
                  <span className="glyph">
                    <Icon />
                  </span>
                  <h3>{t(title)}</h3>
                  <p>{t(text)}</p>
                </article>
              </Reveal>
            ))}
          </div>
        </section>

        <section className="container section" id="come-funziona">
          <Reveal>
            <div className="section-head">
              <h2>{t("landing.stepsTitle")}</h2>
              <p>{t("landing.stepsLede")}</p>
            </div>
          </Reveal>

          <div className="steps">
            {STEPS.map(({ title, text }, index) => (
              <Reveal key={title} delay={index * 110}>
                <div className="step">
                  <h3>{t(title)}</h3>
                  <p>{t(text)}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </section>

        <section className="container section" id="modelli">
          <Reveal>
            <div className="section-head">
              <h2>{t("landing.modelsTitle")}</h2>
              <p>{t("landing.modelsLede")}</p>
            </div>
          </Reveal>

          <Reveal delay={80}>
            <ModelList showToolbar={false} featured={FEATURED} />
          </Reveal>

          <div style={{ textAlign: "center", marginTop: 40 }}>
            <TransitionLink href="/models" className="btn btn-ghost">
              {t("action.seeAll")}
              <IconArrow size={16} />
            </TransitionLink>
          </div>
        </section>

        <section className="container section">
          <Reveal>
            <div className="cta-panel">
              <h2>{t("landing.ctaTitle")}</h2>
              <p>{t("landing.ctaLede")}</p>
              <div className="hero-actions">
                <TransitionLink href="/chat" className="btn btn-primary">
                  {t("action.openApp")}
                  <IconArrow size={16} />
                </TransitionLink>
                <TransitionLink href="/account" className="btn btn-ghost">
                  {t("action.configure")}
                </TransitionLink>
              </div>
            </div>
          </Reveal>
        </section>

        <footer className="container footer">
          <span>
            © {new Date().getFullYear()} Quadra AI · {t("landing.footer")}
          </span>
          <nav className="links">
            <TransitionLink href="/models">{t("nav.models")}</TransitionLink>
            <TransitionLink href="/chat">{t("nav.chat")}</TransitionLink>
            <TransitionLink href="/account">{t("nav.account")}</TransitionLink>
            <TransitionLink href="/extension">{t("nav.extension")}</TransitionLink>
          </nav>
        </footer>
      </main>
    </>
  );
}
