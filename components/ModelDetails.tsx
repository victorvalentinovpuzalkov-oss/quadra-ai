"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { IconCheck, IconClose } from "./Icons";
import { getModelDetails, type Model } from "../lib/models";
import { useI18n } from "../lib/i18n";

type Props = {
  model: Model;
  installed: boolean;
  busy: boolean;
  onClose: () => void;
  onDownload: () => void;
  onLaunch: () => void;
};

export default function ModelDetails({
  model,
  installed,
  busy,
  onClose,
  onDownload,
  onLaunch,
}: Props) {
  const { t } = useI18n();
  const details = getModelDetails(model);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }

    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);

    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  // Il modal viene montato solo da un'interazione dell'utente, mai in SSR.
  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`${model.name} — ${t("action.details")}`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal">
        <button
          type="button"
          className="modal-close"
          onClick={onClose}
          aria-label={t("action.close")}
        >
          <IconClose />
        </button>

        <header className="modal-head">
          <h2>{model.name}</h2>
          <code className="model-id">{model.model}</code>

          <div className="modal-chips">
            <span className="chip solid">{model.type}</span>
            <span className="chip">{model.tier}</span>
            <span className="chip">{details.family}</span>
            {installed && <span className="chip ok">{t("status.installed")}</span>}
          </div>
        </header>

        <div className="modal-body">
          <section className="block">
            <h4>{t("details.whatFor")}</h4>
            <p>{details.purpose}</p>
          </section>

          <section className="block">
            <h4>{t("details.strengths")}</h4>
            <ul className="bullets">
              {details.strengths.map((strength) => (
                <li key={strength}>
                  <IconCheck />
                  <span>{strength}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="block">
            <h4>{t("details.idealFor")}</h4>
            <div className="tag-row">
              {details.bestFor.map((tag) => (
                <span className="chip" key={tag}>
                  {tag}
                </span>
              ))}
            </div>
          </section>

          <section className="block">
            <h4>{t("details.specs")}</h4>
            <div className="spec-table">
              <div>
                <small>{t("details.ram")}</small>
                <strong>{model.ram} GB</strong>
              </div>
              <div>
                <small>{t("details.disk")}</small>
                <strong>{model.disk} GB</strong>
              </div>
              <div>
                <small>{t("details.context")}</small>
                <strong>{details.context}</strong>
              </div>
              <div>
                <small>{t("details.license")}</small>
                <strong>{details.license}</strong>
              </div>
            </div>
          </section>

          <section className="block">
            <h4>{t("details.keepInMind")}</h4>
            <p className="note">{details.watchOut}</p>
          </section>
        </div>

        <footer className="modal-foot">
          {installed ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={onLaunch}
              disabled={busy}
            >
              {busy ? t("action.launching") : t("action.launch")}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              onClick={onDownload}
              disabled={busy}
            >
              {busy
                ? t("status.downloading")
                : `${t("action.download")} · ${model.disk} GB`}
            </button>
          )}

          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {t("action.close")}
          </button>
        </footer>
      </div>
    </div>,
    document.body
  );
}
