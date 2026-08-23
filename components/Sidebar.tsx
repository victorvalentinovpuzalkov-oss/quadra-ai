"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useShell } from "./AppShell";
import {
  IconChat,
  IconDownload,
  IconGlobe,
  IconGrid,
  IconHome,
  IconMoon,
  IconPlug,
  IconSettings,
  IconSun,
  IconUser,
} from "./Icons";
import { useI18n } from "../lib/i18n";
import {
  applyTheme,
  initials,
  useAccount,
  useConversations,
  useSettings,
} from "../lib/store";

type Props = {
  open: boolean;
  onNavigate: () => void;
};

/** L'ordine conta: decide da che lato entra la pagina nella transizione. */
export const NAV = [
  { href: "/chat", key: "nav.chat", Icon: IconChat },
  { href: "/models", key: "nav.models", Icon: IconGrid },
  { href: "/downloads", key: "nav.downloads", Icon: IconDownload },
  { href: "/account", key: "nav.account", Icon: IconUser },
] as const;

export default function Sidebar({ open, onNavigate }: Props) {
  const pathname = usePathname();
  const { t, meta } = useI18n();
  const { navigate } = useShell();
  const { conversations } = useConversations();
  const [account] = useAccount();
  const [settings, setSettings] = useSettings();
  const [menuOpen, setMenuOpen] = useState(false);
  const [status, setStatus] = useState<{ online: boolean; count: number }>({
    online: false,
    count: 0,
  });
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;

    async function check() {
      try {
        const res = await fetch("/api/ollama", { cache: "no-store" });
        const data = await res.json();
        if (alive) {
          setStatus({
            online: Boolean(data.online),
            count: data.models?.length ?? 0,
          });
        }
      } catch {
        if (alive) setStatus({ online: false, count: 0 });
      }
    }

    check();
    const timer = setInterval(check, 8000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!menuOpen) return;

    function onDown(event: MouseEvent) {
      if (!wrapRef.current?.contains(event.target as Node)) setMenuOpen(false);
    }

    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [menuOpen]);

  function toggleTheme() {
    const next = settings.theme === "dark" ? "light" : "dark";
    applyTheme(next);
    setSettings({ ...settings, theme: next });
  }

  function go(event: React.MouseEvent, href: string) {
    event.preventDefault();
    onNavigate();
    navigate(href);
  }

  return (
    <aside className={`sidebar${open ? " open" : ""}`}>
      <Link href="/" className="sidebar-brand" onClick={(e) => go(e, "/")}>
        <span className="mark">Q</span>
        <span>
          <span className="brand-name">Quadra AI</span>
          <span className="brand-sub">{t("app.tagline")}</span>
        </span>
      </Link>

      <div className="nav-label">{t("nav.workspace")}</div>

      {NAV.map(({ href, key, Icon }) => (
        <Link
          key={href}
          href={href}
          className={`nav-item${pathname === href ? " active" : ""}`}
          onClick={(e) => go(e, href)}
        >
          <Icon className="ico" />
          {t(key)}
          {href === "/chat" && conversations.length > 0 && (
            <span className="count">{conversations.length}</span>
          )}
          {href === "/downloads" && status.count > 0 && (
            <span className="count">{status.count}</span>
          )}
        </Link>
      ))}

      <div className="nav-label">{t("nav.site")}</div>

      <Link href="/" className="nav-item" onClick={(e) => go(e, "/")}>
        <IconHome className="ico" />
        {t("nav.home")}
      </Link>

      <Link
        href="/extension"
        className={`nav-item${pathname === "/extension" ? " active" : ""}`}
        onClick={(e) => go(e, "/extension")}
      >
        <IconPlug className="ico" />
        {t("nav.extension")}
      </Link>

      <div className="sidebar-spacer" />

      <div className="status-chip">
        <span className={`dot${status.online ? " live" : ""}`} />
        {status.online
          ? `${t("status.online")} · ${status.count}`
          : t("status.offline")}
      </div>

      <div className="account-wrap" ref={wrapRef}>
        {menuOpen && (
          <div className="popover" role="menu">
            <Link
              href="/account"
              onClick={(e) => {
                setMenuOpen(false);
                go(e, "/account");
              }}
            >
              <IconUser size={16} />
              {t("nav.account")}
            </Link>
            <Link
              href="/account#preferenze"
              onClick={() => setMenuOpen(false)}
            >
              <IconSettings size={16} />
              {t("account.prefs")}
            </Link>
            <Link
              href="/account#preferenze"
              onClick={() => setMenuOpen(false)}
            >
              <IconGlobe size={16} />
              {t("account.language")} · {meta.native}
            </Link>
            <hr />
            <button type="button" onClick={toggleTheme}>
              {settings.theme === "dark" ? (
                <IconSun size={16} />
              ) : (
                <IconMoon size={16} />
              )}
              {t("account.darkTheme")}
            </button>
          </div>
        )}

        <button
          type="button"
          className="account-chip"
          onClick={() => setMenuOpen((v) => !v)}
          aria-expanded={menuOpen}
        >
          <span className="avatar">{initials(account.name)}</span>
          <span className="meta">
            <span className="who">{account.name || "Quadra"}</span>
            <span className="plan">{t("app.tagline")}</span>
          </span>
        </button>
      </div>
    </aside>
  );
}
