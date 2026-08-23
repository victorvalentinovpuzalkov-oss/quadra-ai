"use client";

import TransitionLink from "./TransitionLink";
import ModelList from "./ModelList";
import PageHeader from "./PageHeader";
import { useI18n } from "../lib/i18n";

export default function DownloadsView() {
  const { t } = useI18n();

  return (
    <>
      <PageHeader
        title={t("downloads.title")}
        subtitle={t("downloads.subtitle")}
      />

      <div className="page">
        <div className="page-head">
          <h2>{t("downloads.heading")}</h2>
          <p>
            {t("downloads.lede")}{" "}
            <TransitionLink href="/models" style={{ textDecoration: "underline" }}>
              {t("action.seeAll")}
            </TransitionLink>
          </p>
        </div>

        <ModelList onlyInstalled showToolbar={false} />
      </div>
    </>
  );
}
