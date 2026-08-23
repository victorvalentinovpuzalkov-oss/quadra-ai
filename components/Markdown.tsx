"use client";

import { Fragment, memo, type ReactNode } from "react";

/**
 * Renderer Markdown minimo e senza dipendenze, pensato per le risposte del
 * modello. Non usa `dangerouslySetInnerHTML`: il testo passa sempre da nodi
 * React, che lo mettono in escape da soli, quindi non c'è modo di iniettare
 * HTML anche se il modello lo produce. Copre il sottoinsieme che i modelli
 * usano davvero — titoli, elenchi, citazioni, blocchi di codice, grassetto,
 * corsivo, codice in linea e link — e lascia il resto come testo.
 */

type Rule = {
  re: RegExp;
  node: (m: RegExpExecArray, key: string) => ReactNode;
  /** Se true, il contenuto catturato viene a sua volta interpretato. */
  recurse?: boolean;
};

const INLINE: Rule[] = [
  // Il codice in linea viene per primo: dentro non si interpreta altro.
  { re: /`([^`]+)`/, node: (m, key) => <code key={key}>{m[1]}</code> },
  {
    re: /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/,
    node: (m, key) => (
      <a key={key} href={m[2]} target="_blank" rel="noreferrer noopener">
        {m[1]}
      </a>
    ),
    recurse: true,
  },
  {
    re: /\*\*(\S(?:[^*]*?\S)?)\*\*/,
    node: (m, key) => <strong key={key}>{renderInline(m[1], key)}</strong>,
  },
  // Il corsivo deve stringere il testo: `*` con uno spazio accanto è una
  // moltiplicazione, non un'enfasi.
  {
    re: /\*(\S(?:[^*\n]*?\S)?)\*/,
    node: (m, key) => <em key={key}>{renderInline(m[1], key)}</em>,
  },
  // L'underscore fa corsivo solo a bordo parola, così `snake_case` resta intatto.
  {
    re: /(?<![A-Za-z0-9])_(\S(?:[^_\n]*?\S)?)_(?![A-Za-z0-9])/,
    node: (m, key) => <em key={key}>{renderInline(m[1], key)}</em>,
  },
];

/** Trasforma il testo in linea in nodi, applicando la regola che compare prima. */
function renderInline(text: string, keyBase = "i"): ReactNode[] {
  let earliest: { rule: Rule; m: RegExpExecArray } | null = null;

  for (const rule of INLINE) {
    const m = rule.re.exec(text);
    if (m && (!earliest || m.index < earliest.m.index)) earliest = { rule, m };
  }

  if (!earliest) return [text];

  const { rule, m } = earliest;
  const before = text.slice(0, m.index);
  const after = text.slice(m.index + m[0].length);
  const key = `${keyBase}-${m.index}`;

  const node = rule.recurse
    ? rule.node({ ...m, 1: renderInline(m[1], key) } as unknown as RegExpExecArray, key)
    : rule.node(m, key);

  return [
    ...(before ? [before] : []),
    node,
    ...renderInline(after, `${keyBase}x`),
  ];
}

type Block =
  | { kind: "code"; lang: string; content: string }
  | { kind: "heading"; level: number; text: string }
  | { kind: "ul" | "ol"; items: string[] }
  | { kind: "quote"; lines: string[] }
  | { kind: "p"; lines: string[] };

/** Spezza il testo in blocchi, riga per riga. */
function toBlocks(src: string): Block[] {
  const lines = src.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Blocco di codice recintato ```
    const fence = line.match(/^```(\w*)\s*$/);
    if (fence) {
      const body: string[] = [];
      i += 1;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) {
        body.push(lines[i]);
        i += 1;
      }
      i += 1; // salta la chiusura
      blocks.push({ kind: "code", lang: fence[1], content: body.join("\n") });
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      blocks.push({ kind: "heading", level: heading[1].length, text: heading[2] });
      i += 1;
      continue;
    }

    if (/^\s*[-*+]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*+]\s+/, ""));
        i += 1;
      }
      blocks.push({ kind: "ul", items });
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ""));
        i += 1;
      }
      blocks.push({ kind: "ol", items });
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      const quote: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quote.push(lines[i].replace(/^\s*>\s?/, ""));
        i += 1;
      }
      blocks.push({ kind: "quote", lines: quote });
      continue;
    }

    if (line.trim() === "") {
      i += 1;
      continue;
    }

    // Paragrafo: righe consecutive fino a una vuota o a un blocco speciale.
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^```|^#{1,6}\s|^\s*[-*+]\s|^\s*\d+\.\s|^\s*>\s?/.test(lines[i])
    ) {
      para.push(lines[i]);
      i += 1;
    }
    blocks.push({ kind: "p", lines: para });
  }

  return blocks;
}

/** Righe di un paragrafo o di una citazione, con l'a capo morbido preservato. */
function withBreaks(lines: string[], keyBase: string): ReactNode[] {
  return lines.flatMap((line, idx) => {
    const rendered = renderInline(line, `${keyBase}-${idx}`);
    return idx === 0 ? rendered : [<br key={`${keyBase}-br-${idx}`} />, ...rendered];
  });
}

function Markdown({ text }: { text: string }) {
  const blocks = toBlocks(text);

  return (
    <div className="md">
      {blocks.map((block, i) => {
        const key = `b-${i}`;
        switch (block.kind) {
          case "code":
            return (
              <pre key={key}>
                <code>{block.content}</code>
              </pre>
            );
          case "heading": {
            const Tag = `h${Math.min(block.level + 2, 6)}` as "h3";
            return <Tag key={key}>{renderInline(block.text, key)}</Tag>;
          }
          case "ul":
            return (
              <ul key={key}>
                {block.items.map((it, j) => (
                  <li key={`${key}-${j}`}>{renderInline(it, `${key}-${j}`)}</li>
                ))}
              </ul>
            );
          case "ol":
            return (
              <ol key={key}>
                {block.items.map((it, j) => (
                  <li key={`${key}-${j}`}>{renderInline(it, `${key}-${j}`)}</li>
                ))}
              </ol>
            );
          case "quote":
            return <blockquote key={key}>{withBreaks(block.lines, key)}</blockquote>;
          default:
            return (
              <p key={key}>
                <Fragment>{withBreaks(block.lines, key)}</Fragment>
              </p>
            );
        }
      })}
    </div>
  );
}

export default memo(Markdown);
