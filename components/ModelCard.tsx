"use client";

import { useRouter } from "next/navigation";
import { memo, useState } from "react";
import ModelDetails from "./ModelDetails";
import { getModelDetails, type Model } from "../lib/models";
import { useI18n } from "../lib/i18n";

type Props = {
  model: Model;
  installed: boolean;
  onInstalledChange?: () => void;
};

type Progress = { percent: number; status: string } | null;

function ModelCard({ model, installed, onInstalledChange }: Props) {
  const router = useRouter();
  const { t } = useI18n();
  const [showDetails, setShowDetails] = useState(false);
  const [progress, setProgress] = useState<Progress>(null);
  const [launching, setLaunching] = useState(false);
  const [error, setError] = useState("");

  const details = getModelDetails(model);
  const busy = progress !== null || launching;

  async function downloadModel() {
    if (busy) return;

    setError("");
    setProgress({ percent: 0, status: t("status.downloading") });

    try {
      const res = await fetch("/api/pull", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: model.model }),
      });

      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "pull");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.trim()) continue;

          const chunk = JSON.parse(line) as {
            status?: string;
            total?: number;
            completed?: number;
            error?: string;
          };

          if (chunk.error) throw new Error(chunk.error);

          const percent =
            chunk.total && chunk.completed
              ? Math.round((chunk.completed / chunk.total) * 100)
              : 0;

          setProgress({
            percent,
            status: chunk.status ?? t("status.downloading"),
          });
        }
      }

      setProgress(null);
      onInstalledChange?.();
    } catch (err) {
      setProgress(null);
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function launchModel() {
    if (busy) return;

    setError("");
    setLaunching(true);

    try {
      await fetch("/api/ollama", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "run", model: model.model }),
      });
    } catch {
      /* la chat si apre comunque: il caricamento avviene al primo messaggio */
    }

    router.push(`/chat?model=${encodeURIComponent(model.model)}`);
  }

  function trackPointer(event: React.MouseEvent<HTMLElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty(
      "--mx",
      `${event.clientX - rect.left}px`
    );
    event.currentTarget.style.setProperty(
      "--my",
      `${event.clientY - rect.top}px`
    );
  }

  return (
    <>
      <article className="model-card spotlight" onMouseMove={trackPointer}>
        <div className="card-top">
          <div>
            <h3>{model.name}</h3>
            <code className="model-id">{model.model}</code>
          </div>

          <div className="card-badges">
            <span className="chip solid">{model.type}</span>
            {model.uncensored && (
              <span className="chip free">{t("models.noFilters")}</span>
            )}
            <span className="chip">{model.tier}</span>
          </div>
        </div>

        <p className="card-desc">{details.purpose}</p>

        <div className="specs">
          <div className="spec">
            <small>RAM</small>
            <strong>{model.ram} GB</strong>
          </div>
          <div className="spec">
            <small>{t("details.disk")}</small>
            <strong>{model.disk} GB</strong>
          </div>
        </div>

        {progress ? (
          <div>
            <div className="progress-label">
              <span>{progress.status}</span>
              <span>{progress.percent}%</span>
            </div>
            <div className="progress">
              <i style={{ width: `${Math.max(progress.percent, 2)}%` }} />
            </div>
          </div>
        ) : (
          <div className={`install-state${installed ? " on" : ""}`}>
            <span className={`dot${installed ? " live" : ""}`} />
            {installed ? t("status.installed") : t("status.notInstalled")}
          </div>
        )}

        {error && <div className="note">{error}</div>}

        <div className="actions">
          {installed ? (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={launchModel}
              disabled={busy}
            >
              {launching ? t("action.launching") : t("action.launch")}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={downloadModel}
              disabled={busy}
            >
              {progress ? t("status.downloading") : t("action.download")}
            </button>
          )}

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setShowDetails(true)}
          >
            {t("action.details")}
          </button>
        </div>
      </article>

      {showDetails && (
        <ModelDetails
          model={model}
          installed={installed}
          busy={busy}
          onClose={() => setShowDetails(false)}
          onDownload={() => {
            setShowDetails(false);
            downloadModel();
          }}
          onLaunch={launchModel}
        />
      )}
    </>
  );
}

export default memo(ModelCard);
