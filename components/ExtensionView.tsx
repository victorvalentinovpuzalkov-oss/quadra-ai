"use client";

import Navbar from "./Navbar";
import Reveal from "./Reveal";
import TransitionLink from "./TransitionLink";
import { IconArrow, IconDownload, IconPlug, IconTerminal } from "./Icons";
import { useI18n, type DictKey } from "../lib/i18n";

/** Il pacchetto è generato da `node scripts/build-vsix.mjs`. */
export const VSIX_PATH = "/quadra-ai.vsix";

const STEPS: { title: DictKey; text: DictKey }[] = [
  { title: "ext.s1t", text: "ext.s1d" },
  { title: "ext.s2t", text: "ext.s2d" },
  { title: "ext.s3t", text: "ext.s3d" },
];

export default function ExtensionView() {
  const { t } = useI18n();

  return (
    <>
      <Navbar />

      <main className="landing">
        <section className="container hero">
          <span className="eyebrow">
            <IconPlug size={15} />
            {t("ext.title")}
          </span>

          <h1>{t("ext.subtitle")}</h1>

          <p className="lede">{t("ext.lede")}</p>

          <div className="hero-actions">
            <a className="btn btn-primary" href={VSIX_PATH} download>
              <IconDownload size={16} />
              {t("ext.download")}
            </a>
            <TransitionLink href="/chat" className="btn btn-ghost">
              {t("action.openApp")}
            </TransitionLink>
          </div>

          <p className="hero-note">{t("ext.downloadHint")}</p>
        </section>

        <section className="container section">
          <Reveal>
            <div className="section-head">
              <h2>{t("ext.stepsTitle")}</h2>
              <p>{t("ext.lede")}</p>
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

        <section className="container section">
          <div className="feature-grid">
            <Reveal>
              <article className="feature">
                <span className="glyph">
                  <IconPlug />
                </span>
                <h3>{t("ext.reqTitle")}</h3>
                <p>{t("ext.req1")}</p>
                <p>{t("ext.req2")}</p>
              </article>
            </Reveal>

            <Reveal delay={70}>
              <article className="feature">
                <span className="glyph">
                  <IconTerminal />
                </span>
                <h3>{t("ext.cliTitle")}</h3>
                <p>{t("ext.cliHint")}</p>
                <pre className="code-line">
                  <code>code --install-extension quadra-ai.vsix</code>
                </pre>
              </article>
            </Reveal>
          </div>
        </section>

        <footer className="container footer">
          <span>
            © {new Date().getFullYear()} Quadra AI · {t("landing.footer")}
          </span>
          <nav className="links">
            <TransitionLink href="/">{t("nav.home")}</TransitionLink>
            <TransitionLink href="/models">{t("nav.models")}</TransitionLink>
            <TransitionLink href="/chat">{t("nav.chat")}</TransitionLink>
          </nav>
        </footer>
      </main>
    </>
  );
}
