"use client";

import ModelList from "./ModelList";
import PageHeader from "./PageHeader";
import { useI18n } from "../lib/i18n";

export default function ModelsView() {
  const { t } = useI18n();

  return (
    <>
      <PageHeader title={t("models.title")} subtitle={t("models.subtitle")} />

      <div className="page">
        <div className="page-head">
          <h2>{t("models.heading")}</h2>
          <p>{t("models.lede")}</p>
        </div>

        <ModelList />
      </div>
    </>
  );
}
