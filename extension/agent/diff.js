/**
 * Diff testuale per la chat: l'utente deve vedere cosa cambia *prima* di dire sì.
 *
 * Niente dipendenze: una LCS su righe basta per file di codice, e per quelli
 * enormi ci fermiamo prima invece di bloccare l'extension host.
 */

/** Oltre questa soglia la LCS costa troppo: mostriamo il conteggio, non le righe. */
const MAX_CELLS = 4_000_000;

function lines(text) {
  return String(text ?? "").split("\n");
}

/**
 * Matrice delle lunghezze LCS, calcolata solo sulla parte centrale: prefisso e
 * suffisso identici vengono tolti prima, ed è il caso normale di una Edit.
 */
function lcs(a, b) {
  const table = Array.from({ length: a.length + 1 }, () =>
    new Uint32Array(b.length + 1),
  );

  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i][j] =
        a[i] === b[j]
          ? table[i + 1][j + 1] + 1
          : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  return table;
}

/**
 * Righe di diff: `{ kind: "same" | "add" | "del", text, before, after }`.
 * `before`/`after` sono i numeri di riga, utili per mostrarli nella UI.
 */
function rows(oldText, newText) {
  const a = lines(oldText);
  const b = lines(newText);

  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;

  let tail = 0;
  while (
    tail < a.length - head &&
    tail < b.length - head &&
    a[a.length - 1 - tail] === b[b.length - 1 - tail]
  ) {
    tail++;
  }

  const midA = a.slice(head, a.length - tail);
  const midB = b.slice(head, b.length - tail);

  const out = [];
  let before = 1;
  let after = 1;

  for (let i = 0; i < head; i++) {
    out.push({ kind: "same", text: a[i], before: before++, after: after++ });
  }

  if (midA.length * midB.length > MAX_CELLS) {
    // Troppo grande per la LCS: diff a blocchi, tutto rimosso e tutto aggiunto.
    for (const text of midA) out.push({ kind: "del", text, before: before++ });
    for (const text of midB) out.push({ kind: "add", text, after: after++ });
  } else {
    const table = lcs(midA, midB);
    let i = 0;
    let j = 0;

    while (i < midA.length && j < midB.length) {
      if (midA[i] === midB[j]) {
        out.push({ kind: "same", text: midA[i], before: before++, after: after++ });
        i++;
        j++;
      } else if (table[i + 1][j] >= table[i][j + 1]) {
        out.push({ kind: "del", text: midA[i], before: before++ });
        i++;
      } else {
        out.push({ kind: "add", text: midB[j], after: after++ });
        j++;
      }
    }
    while (i < midA.length) out.push({ kind: "del", text: midA[i++], before: before++ });
    while (j < midB.length) out.push({ kind: "add", text: midB[j++], after: after++ });
  }

  for (let i = a.length - tail; i < a.length; i++) {
    out.push({ kind: "same", text: a[i], before: before++, after: after++ });
  }

  return out;
}

/**
 * Diff compatto per la UI: solo le parti cambiate più `context` righe attorno.
 * I salti vengono segnati con `{ kind: "skip", count }`.
 */
function hunks(oldText, newText, context = 3) {
  const all = rows(oldText, newText);
  const keep = new Set();

  all.forEach((row, index) => {
    if (row.kind === "same") return;
    for (let i = index - context; i <= index + context; i++) {
      if (i >= 0 && i < all.length) keep.add(i);
    }
  });

  const out = [];
  let skipped = 0;

  all.forEach((row, index) => {
    if (keep.has(index)) {
      if (skipped > 0) {
        out.push({ kind: "skip", count: skipped });
        skipped = 0;
      }
      out.push(row);
    } else {
      skipped++;
    }
  });

  return out;
}

/** Quante righe aggiunte e rimosse: è la riga di riepilogo sopra il diff. */
function stat(oldText, newText) {
  let added = 0;
  let removed = 0;

  for (const row of rows(oldText, newText)) {
    if (row.kind === "add") added++;
    if (row.kind === "del") removed++;
  }

  return { added, removed };
}

module.exports = { hunks, rows, stat };
