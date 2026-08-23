"use client";

import { useShell } from "./AppShell";
import { IconMenu } from "./Icons";

type Props = {
  title: string;
  subtitle?: string;
  children?: React.ReactNode;
};

export default function PageHeader({ title, subtitle, children }: Props) {
  const { openMenu } = useShell();

  return (
    <div className="topbar">
      <button
        type="button"
        className="icon-btn menu-toggle"
        onClick={openMenu}
        aria-label="Apri il menu"
      >
        <IconMenu />
      </button>

      <div>
        <h1>{title}</h1>
        {subtitle && <div className="sub">{subtitle}</div>}
      </div>

      {children && <div className="topbar-actions">{children}</div>}
    </div>
  );
}
