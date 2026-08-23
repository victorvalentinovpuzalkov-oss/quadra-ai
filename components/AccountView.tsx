"use client";

import { useEffect, useState } from "react";
import PageHeader from "./PageHeader";
import LanguagePicker from "./LanguagePicker";
import { IconCheck } from "./Icons";
import { useI18n } from "../lib/i18n";
import {
  SPEED_PRESETS,
  applyTheme,
  initials,
  loadConversations,
  useAccount,
  useConversations,
  useSettings,
  type Account,
  type Settings,
  type Speed,
} from "../lib/store";

type Status = {
  online: boolean;
  host: string;
  version: string | null;
  models: { model: string }[];
};

export default function AccountView() {
  const { t } = useI18n();
  const [account, setAccount] = useAccount();
  const [settings, setSettings] = useSettings();
  const { conversations, setConversations } = useConversations();
  const [edits, setEdits] = useState<Partial<Account>>({});
  const [saved, setSaved] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);

  const form: Account = { ...account, ...edits };
  const chatCount = conversations.length;

  useEffect(() => {
    fetch("/api/ollama", { cache: "no-store" })
      .then((res) => res.json())
      .then(setStatus)
      .catch(() => setStatus(null));
  }, []);

  function saveProfile() {
    setAccount(form);
    setEdits({});
    setSaved(true);
    setTimeout(() => setSaved(false), 2200);
  }

  function patchSettings(patch: Partial<Settings>) {
    const next = { ...settings, ...patch };
    if (patch.theme) applyTheme(patch.theme);
    setSettings(next);
  }

  function exportChats() {
    const blob = new Blob([JSON.stringify(loadConversations(), null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `quadra-ai-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function clearChats() {
    if (!window.confirm(t("account.confirmDelete"))) return;
    setConversations([]);
  }

  return (
    <>
      <PageHeader title={t("account.title")} subtitle={t("account.subtitle")} />

      <div className="page">
        <div className="page-head">
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <span className="avatar lg">{initials(account.name)}</span>
            <div>
              <h2>{account.name || "Quadra"}</h2>
              <p style={{ marginTop: 6 }}>
                {account.email || t("account.noEmail")}
              </p>
            </div>
          </div>
        </div>

        <div className="panel-grid">
          <section className="panel">
            <h3>{t("account.credentials")}</h3>
            <p>{t("account.credentialsHint")}</p>

            <div className="panel-body">
              <div className="field">
                <label htmlFor="acc-name">{t("account.name")}</label>
                <input
                  id="acc-name"
                  value={form.name}
                  onChange={(e) => setEdits({ ...edits, name: e.target.value })}
                />
              </div>

              <div className="field">
                <label htmlFor="acc-email">{t("account.email")}</label>
                <input
                  id="acc-email"
                  type="email"
                  value={form.email}
                  onChange={(e) => setEdits({ ...edits, email: e.target.value })}
                />
              </div>

              <div className="field">
                <label htmlFor="acc-org">{t("account.org")}</label>
                <input
                  id="acc-org"
                  value={form.organization}
                  onChange={(e) =>
                    setEdits({ ...edits, organization: e.target.value })
                  }
                />
                <div className="help">{t("account.orgHint")}</div>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={saveProfile}
                >
                  {t("action.save")}
                </button>
                {saved && (
                  <span className="saved-flag">
                    <IconCheck size={13} />
                    {t("action.saved")}
                  </span>
                )}
              </div>
            </div>
          </section>

          <section className="panel" id="preferenze">
            <h3>{t("account.prefs")}</h3>
            <p>{t("account.prefsHint")}</p>

            <div className="panel-body">
              <div className="field">
                <label htmlFor="pref-lang">{t("account.language")}</label>
                <LanguagePicker id="pref-lang" />
                <div className="help">{t("account.languageHint")}</div>
              </div>

              <div className="row-between">
                <div>
                  <div className="k">{t("account.darkTheme")}</div>
                  <div className="d">{t("account.darkThemeHint")}</div>
                </div>
                <button
                  type="button"
                  className="switch"
                  data-on={settings.theme === "dark"}
                  aria-label={t("account.darkTheme")}
                  onClick={() =>
                    patchSettings({
                      theme: settings.theme === "dark" ? "light" : "dark",
                    })
                  }
                />
              </div>

              <div className="row-between">
                <div>
                  <div className="k">{t("account.saveChats")}</div>
                  <div className="d">{t("account.saveChatsHint")}</div>
                </div>
                <button
                  type="button"
                  className="switch"
                  data-on={settings.saveChats}
                  aria-label={t("account.saveChats")}
                  onClick={() => patchSettings({ saveChats: !settings.saveChats })}
                />
              </div>

              <div className="row-between">
                <div>
                  <div className="k">{t("account.unrestricted")}</div>
                  <div className="d">{t("account.unrestrictedHint")}</div>
                </div>
                <button
                  type="button"
                  className="switch"
                  data-on={settings.unrestricted}
                  aria-label={t("account.unrestricted")}
                  onClick={() =>
                    patchSettings({ unrestricted: !settings.unrestricted })
                  }
                />
              </div>

              <div className="field">
                <label htmlFor="pref-speed">{t("account.speed")}</label>
                <select
                  id="pref-speed"
                  value={settings.speed}
                  onChange={(e) =>
                    patchSettings({ speed: e.target.value as Speed })
                  }
                >
                  {(Object.keys(SPEED_PRESETS) as Speed[]).map((key) => (
                    <option key={key} value={key}>
                      {t(`speed.${key}`)} — {t(`speed.${key}Hint`)}
                    </option>
                  ))}
                </select>
                <div className="help">{t("account.speedHint")}</div>
              </div>

              <div className="field">
                <label htmlFor="pref-model">{t("account.defaultModel")}</label>
                <select
                  id="pref-model"
                  value={settings.defaultModel}
                  onChange={(e) => patchSettings({ defaultModel: e.target.value })}
                >
                  <option value="">{t("account.firstAvailable")}</option>
                  {status?.models?.map((m) => (
                    <option key={m.model} value={m.model}>
                      {m.model}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="pref-temp">
                  {t("account.creativity")} · {settings.temperature.toFixed(1)}
                </label>
                <input
                  id="pref-temp"
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.1}
                  value={settings.temperature}
                  onChange={(e) =>
                    patchSettings({ temperature: Number(e.target.value) })
                  }
                />
                <div className="help">{t("account.creativityHint")}</div>
              </div>

              <div className="field">
                <label htmlFor="pref-system">{t("account.systemPrompt")}</label>
                <textarea
                  id="pref-system"
                  value={settings.systemPrompt}
                  onChange={(e) => patchSettings({ systemPrompt: e.target.value })}
                />
              </div>
            </div>
          </section>

          <section className="panel">
            <h3>{t("account.engine")}</h3>
            <p>{t("account.engineHint")}</p>

            <div className="panel-body" style={{ gap: 0 }}>
              <div className="row-between">
                <div className="k">{t("account.status")}</div>
                <div className="v">
                  {status?.online ? t("status.online") : t("status.offline")}
                </div>
              </div>
              <div className="row-between">
                <div className="k">{t("account.host")}</div>
                <div className="v">{status?.host ?? "—"}</div>
              </div>
              <div className="row-between">
                <div className="k">{t("account.version")}</div>
                <div className="v">{status?.version ?? "—"}</div>
              </div>
              <div className="row-between">
                <div className="k">{t("account.installedModels")}</div>
                <div className="v">{status?.models?.length ?? 0}</div>
              </div>
            </div>
          </section>

          <section className="panel">
            <h3>{t("account.data")}</h3>
            <p>
              {chatCount} {t("account.dataHint")}
            </p>

            <div className="panel-body">
              <button
                type="button"
                className="btn btn-ghost btn-sm btn-block"
                onClick={exportChats}
              >
                {t("action.export")}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm btn-block"
                onClick={clearChats}
              >
                {t("action.deleteAll")}
              </button>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
