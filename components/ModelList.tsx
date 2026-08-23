"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import ModelCard from "./ModelCard";
import SearchBar from "./SearchBar";
import { tierRank, type Model } from "../lib/models";
import { useI18n } from "../lib/i18n";

type Props = {
  limit?: number;
  showToolbar?: boolean;
  onlyInstalled?: boolean;
  featured?: string[];
};

type Sort = "tier" | "ram" | "disk" | "name";

/** Valore del menu dei tipi che seleziona i modelli senza filtri. */
const UNCENSORED = "__uncensored";

/**
 * Parole con cui si cerca un modello che risponda a tutto. Stanno qui e non
 * nei dizionari perché la ricerca deve funzionare anche quando si digita nella
 * lingua sbagliata: il nome del modello è comunque in inglese.
 */
const FREE_WORDS = [
  "senza filtri",
  "no filters",
  "uncensored",
  "senza censura",
  "sin filtros",
  "sans filtre",
  "ohne filter",
  "sem filtros",
];

export default function ModelList({
  limit,
  showToolbar = true,
  onlyInstalled = false,
  featured,
}: Props) {
  const { t } = useI18n();
  const [models, setModels] = useState<Model[]>([]);
  const [installed, setInstalled] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [type, setType] = useState("all");
  const [band, setBand] = useState("all");
  const [sort, setSort] = useState<Sort>("tier");

  const refreshInstalled = useCallback(async () => {
    try {
      const res = await fetch("/api/ollama", { cache: "no-store" });
      const data = await res.json();
      setInstalled(
        (data.models ?? []).map((m: { model: string }) => m.model).filter(Boolean)
      );
    } catch {
      setInstalled([]);
    }
  }, []);

  useEffect(() => {
    let alive = true;

    async function init() {
      try {
        const res = await fetch("/models.json");
        const data = await res.json();
        if (alive) setModels(data);
      } catch (err) {
        console.error(err);
      } finally {
        if (alive) setLoading(false);
      }

      await refreshInstalled();
    }

    init();

    const interval = setInterval(refreshInstalled, 5000);
    return () => {
      alive = false;
      clearInterval(interval);
    };
  }, [refreshInstalled]);

  // Ollama espande i nomi senza tag in "<nome>:latest": senza questo confronto
  // un modello scaricato risulterebbe non installato.
  const isInstalled = useCallback(
    (id: string) =>
      installed.some(
        (entry) => entry === id || (!id.includes(":") && entry === `${id}:latest`)
      ),
    [installed]
  );

  const types = useMemo(
    () => Array.from(new Set(models.map((m) => m.type))).sort(),
    [models]
  );

  // Le fasce arrivano dai dati e sono già ordinate dalla più leggera.
  const bands = useMemo(
    () => Array.from(new Set(models.map((m) => m.tier))),
    [models]
  );

  const visible = useMemo(() => {
    if (featured) {
      return featured
        .map((id) => models.find((m) => m.model === id))
        .filter((m): m is Model => Boolean(m));
    }

    const needle = query.trim().toLowerCase();

    const filtered = models.filter((model) => {
      if (onlyInstalled && !isInstalled(model.model)) return false;
      // "uncensored" non è un tipo del catalogo ma una proprietà trasversale:
      // vive nello stesso menu perché per chi cerca è la stessa domanda.
      if (type === UNCENSORED && !model.uncensored) return false;
      if (type !== "all" && type !== UNCENSORED && model.type !== type)
        return false;
      if (band !== "all" && model.tier !== band) return false;
      if (!needle) return true;
      return (
        model.name.toLowerCase().includes(needle) ||
        model.model.toLowerCase().includes(needle) ||
        model.type.toLowerCase().includes(needle) ||
        (Boolean(model.uncensored) &&
          needle.length >= 3 &&
          FREE_WORDS.some((w) => w.includes(needle)))
      );
    });

    filtered.sort((a, b) => {
      if (sort === "ram") return a.ram - b.ram;
      if (sort === "disk") return a.disk - b.disk;
      if (sort === "name") return a.name.localeCompare(b.name);
      return tierRank(a.tier) - tierRank(b.tier) || a.ram - b.ram;
    });

    return limit ? filtered.slice(0, limit) : filtered;
  }, [
    models,
    query,
    type,
    band,
    sort,
    limit,
    onlyInstalled,
    isInstalled,
    featured,
  ]);

  if (loading) {
    return (
      <div className="models-grid">
        {Array.from({ length: 6 }).map((_, i) => (
          <div className="skeleton" key={i} />
        ))}
      </div>
    );
  }

  return (
    <>
      {showToolbar && (
        <>
          <div className="toolbar">
            <SearchBar
              value={query}
              onChange={setQuery}
              placeholder={t("models.search")}
            />

            <div className="select">
              <select value={type} onChange={(e) => setType(e.target.value)}>
                <option value="all">{t("models.allTypes")}</option>
                <option value={UNCENSORED}>{t("models.noFilters")}</option>
                {types.map((entry) => (
                  <option key={entry} value={entry}>
                    {entry}
                  </option>
                ))}
              </select>
            </div>

            <div className="select">
              <select value={band} onChange={(e) => setBand(e.target.value)}>
                <option value="all">{t("plan.ramBand")}</option>
                {bands.map((entry) => (
                  <option key={entry} value={entry}>
                    {entry}
                  </option>
                ))}
              </select>
            </div>

            <div className="select">
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as Sort)}
              >
                <option value="tier">{t("models.sortRam")}</option>
                <option value="disk">{t("models.sortDisk")}</option>
                <option value="name">{t("models.sortName")}</option>
              </select>
            </div>
          </div>

          <div className="result-count">
            {visible.length} {t("models.of")} {models.length} ·{" "}
            {installed.length} {t("models.installedCount")}
          </div>
        </>
      )}

      {visible.length === 0 ? (
        <div className="empty">
          {onlyInstalled ? t("downloads.empty") : t("models.none")}
        </div>
      ) : (
        <div className="models-grid">
          {visible.map((model) => (
            <ModelCard
              key={model.model}
              model={model}
              installed={isInstalled(model.model)}
              onInstalledChange={refreshInstalled}
            />
          ))}
        </div>
      )}
    </>
  );
}
