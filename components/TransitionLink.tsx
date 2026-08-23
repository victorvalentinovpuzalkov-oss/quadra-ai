"use client";

import Link from "next/link";
import { useShell } from "./AppShell";

type Props = {
  href: string;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
};

/**
 * Come `next/link`, ma la navigazione passa dallo shell: la pagina corrente
 * fa la sua animazione di uscita prima che parta il cambio di rotta.
 * Il fallback resta un vero <a>, quindi prefetch, tasto centrale e
 * "apri in una nuova scheda" continuano a funzionare.
 */
export default function TransitionLink({
  href,
  className,
  style,
  children,
}: Props) {
  const { navigate } = useShell();

  return (
    <Link
      href={href}
      className={className}
      style={style}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) {
          return;
        }
        event.preventDefault();
        navigate(href);
      }}
    >
      {children}
    </Link>
  );
}
