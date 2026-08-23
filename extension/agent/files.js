/**
 * Lettura e scrittura dei file, ma passando da VS Code.
 *
 * È la differenza fra un agente che "sputa file" e uno che lavora dentro
 * l'editor: le modifiche vanno in un `WorkspaceEdit`, quindi finiscono nella
 * cronologia di annullamento (Ctrl+Z le disfa), rispettano i documenti aperti
 * con modifiche non salvate e fanno partire i formattatori e la diagnostica.
 */
const vscode = require("vscode");
const fs = require("fs");
const fsp = require("fs/promises");
const path = require("path");

/** Oltre questo un file non lo mandiamo intero al modello. */
const MAX_READ_CHARS = 120000;
const DEFAULT_READ_LINES = 2000;

/** Cartelle che non interessano mai a un agente di coding. */
const IGNORED = new Set([
  "node_modules",
  ".git",
  ".next",
  "dist",
  "build",
  "out",
  ".venv",
  "venv",
  "__pycache__",
  ".turbo",
  ".cache",
  "coverage",
  ".idea",
  ".gradle",
  "target",
  "vendor",
]);

/** Radice di lavoro: la prima cartella dello workspace, altrimenti la home. */
function root() {
  const folders = vscode.workspace.workspaceFolders;
  if (folders && folders.length > 0) return folders[0].uri.fsPath;
  return require("os").homedir();
}

/** Tutte le radici aperte: serve nei workspace multi-cartella. */
function roots() {
  const folders = vscode.workspace.workspaceFolders ?? [];
  const list = folders.map((f) => f.uri.fsPath);
  return list.length > 0 ? list : [root()];
}

/** Percorso assoluto normalizzato; i relativi valgono dalla radice. */
function resolve(target, base) {
  const raw = String(target ?? "").trim();
  if (!raw) return "";
  return path.resolve(base || root(), raw);
}

/** Percorso mostrato nella chat: relativo alla radice, con `/` anche su Windows. */
function display(absolute) {
  for (const base of roots()) {
    const rel = path.relative(base, absolute);
    if (rel && !rel.startsWith("..") && !path.isAbsolute(rel)) {
      return rel.split(path.sep).join("/");
    }
  }
  return absolute.split(path.sep).join("/");
}

/** Vero se il percorso è dentro una delle cartelle aperte. */
function inWorkspace(absolute) {
  return roots().some((base) => {
    const rel = path.relative(base, absolute);
    return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
  });
}

async function exists(absolute) {
  try {
    await fsp.access(absolute);
    return true;
  } catch {
    return false;
  }
}

/** Vero per i file binari: leggerli come testo non serve a nessuno. */
function looksBinary(buffer) {
  const sample = buffer.subarray(0, 4096);
  for (const byte of sample) {
    if (byte === 0) return true;
  }
  return false;
}

/**
 * Contenuto testuale di un file. Se è aperto nell'editor con modifiche non
 * salvate leggiamo quelle: l'agente deve vedere lo stesso testo dell'utente.
 */
async function read(absolute) {
  const uri = vscode.Uri.file(absolute);
  const open = vscode.workspace.textDocuments.find(
    (doc) => doc.uri.fsPath === absolute && doc.isDirty,
  );
  if (open) return open.getText();

  const buffer = await fsp.readFile(absolute);
  if (looksBinary(buffer)) {
    const error = new Error("file binario");
    error.binary = true;
    throw error;
  }
  void uri;
  return buffer.toString("utf8");
}

/** Terminatore di riga del file, per non trasformare un file CRLF in LF. */
function eol(text) {
  return text.includes("\r\n") ? "\r\n" : "\n";
}

/**
 * Formato `cat -n`: il modello ha bisogno dei numeri di riga per dire "cambia
 * la 42". `offset` è 1-based, come lo chiamerebbe una persona.
 */
function numbered(text, offset = 1, limit = DEFAULT_READ_LINES) {
  const all = text.split("\n");
  const from = Math.max(1, Number(offset) || 1);
  const count = Math.max(1, Number(limit) || DEFAULT_READ_LINES);
  const slice = all.slice(from - 1, from - 1 + count);

  const width = String(from + slice.length - 1).length;
  const body = slice
    .map((line, index) => {
      const number = String(from + index).padStart(width, " ");
      // Righe assurdamente lunghe (bundle, minified) tagliate: il resto è rumore.
      const shown = line.length > 2000 ? line.slice(0, 2000) + " …" : line;
      return number + "\t" + shown;
    })
    .join("\n");

  const shownTo = from - 1 + slice.length;
  return {
    text: body,
    lines: all.length,
    from,
    to: shownTo,
    partial: from > 1 || shownTo < all.length,
    tooBig: body.length > MAX_READ_CHARS,
  };
}

/**
 * Scrive il nuovo contenuto passando dall'editor.
 *
 * Il file non viene salvato di nascosto quando è già aperto e sporco: lì
 * l'utente sta lavorando, quindi lasciamo la modifica visibile e non salvata,
 * esattamente come farebbe una sua digitazione.
 */
async function write(absolute, text, { create = false, save = true } = {}) {
  const uri = vscode.Uri.file(absolute);
  const edit = new vscode.WorkspaceEdit();

  if (create) {
    await fsp.mkdir(path.dirname(absolute), { recursive: true });
    edit.createFile(uri, {
      overwrite: false,
      ignoreIfExists: true,
      contents: Buffer.from("", "utf8"),
    });
  }

  let document;
  try {
    document = await vscode.workspace.openTextDocument(uri);
  } catch {
    // File che VS Code non apre come testo: scrittura diretta.
    await fsp.mkdir(path.dirname(absolute), { recursive: true });
    await fsp.writeFile(absolute, text, "utf8");
    return { saved: true, native: false };
  }

  const whole = new vscode.Range(
    document.positionAt(0),
    document.positionAt(document.getText().length),
  );
  edit.replace(uri, whole, text);

  const applied = await vscode.workspace.applyEdit(edit);
  if (!applied) {
    await fsp.writeFile(absolute, text, "utf8");
    return { saved: true, native: false };
  }

  // Un file già sporco resta sporco: la modifica è visibile, la salva l'utente.
  const wasDirty = document.isDirty && !create;
  if (save && !wasDirty) await document.save();

  return { saved: save && !wasDirty, native: true, dirty: document.isDirty };
}

/** Apre il file in editor e porta il cursore sulla riga indicata. */
async function reveal(absolute, line) {
  try {
    const document = await vscode.workspace.openTextDocument(
      vscode.Uri.file(absolute),
    );
    const editor = await vscode.window.showTextDocument(document, {
      preview: false,
      preserveFocus: true,
    });
    if (line && line > 0) {
      const position = new vscode.Position(Math.max(0, line - 1), 0);
      editor.selection = new vscode.Selection(position, position);
      editor.revealRange(
        new vscode.Range(position, position),
        vscode.TextEditorRevealType.InCenterIfOutsideViewport,
      );
    }
  } catch {
    /* file spariti o binari: niente da mostrare */
  }
}

/* ---------------- ricerca ---------------- */

/** Converte un glob in regexp: `**` attraversa le cartelle, `*` no. */
function globToRegExp(pattern) {
  let out = "";
  const text = pattern.split(path.sep).join("/");

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (char === "*") {
      if (text[i + 1] === "*") {
        // `**/` può anche non consumare nulla: `**/*.ts` prende pure la radice.
        if (text[i + 2] === "/") {
          out += "(?:.*/)?";
          i += 2;
        } else {
          out += ".*";
          i += 1;
        }
      } else {
        out += "[^/]*";
      }
      continue;
    }

    if (char === "?") {
      out += "[^/]";
      continue;
    }

    if (char === "{") {
      const end = text.indexOf("}", i);
      if (end > i) {
        const options = text.slice(i + 1, end).split(",");
        out += "(?:" + options.map(escapeRe).join("|") + ")";
        i = end;
        continue;
      }
    }

    out += escapeRe(char);
  }

  return new RegExp("^" + out + "$", process.platform === "win32" ? "i" : "");
}

function escapeRe(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Cammina l'albero raccogliendo i file, saltando `node_modules` e compagnia.
 * `limit` evita che un repo gigante blocchi l'extension host.
 */
async function walk(base, { limit = 20000, ignore = IGNORED } = {}) {
  const found = [];
  const queue = [base];

  while (queue.length > 0 && found.length < limit) {
    const dir = queue.shift();
    let entries;
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (ignore.has(entry.name)) continue;
        queue.push(full);
      } else if (entry.isFile()) {
        found.push(full);
        if (found.length >= limit) break;
      }
    }
  }

  return found;
}

/** File che corrispondono al glob, i più recenti per primi come fa Claude Code. */
async function glob(pattern, base) {
  const start = base ? resolve(base) : root();
  const re = globToRegExp(pattern);
  const files = await walk(start);

  const matched = [];
  for (const file of files) {
    const rel = path.relative(start, file).split(path.sep).join("/");
    if (re.test(rel) || re.test(file.split(path.sep).join("/"))) {
      matched.push(file);
    }
  }

  const stats = await Promise.all(
    matched.map(async (file) => {
      try {
        return { file, time: (await fsp.stat(file)).mtimeMs };
      } catch {
        return { file, time: 0 };
      }
    }),
  );

  return stats.sort((a, b) => b.time - a.time).map((s) => s.file);
}

/**
 * Ricerca nel contenuto. Usa il `rg` che VS Code si porta dietro quando c'è —
 * su repo grossi è un altro pianeta — e ripiega su una scansione in JS.
 */
function ripgrepPath() {
  const candidates = [
    path.join(
      vscode.env.appRoot,
      "node_modules",
      "@vscode",
      "ripgrep",
      "bin",
      process.platform === "win32" ? "rg.exe" : "rg",
    ),
    path.join(
      vscode.env.appRoot,
      "node_modules.asar.unpacked",
      "@vscode",
      "ripgrep",
      "bin",
      process.platform === "win32" ? "rg.exe" : "rg",
    ),
  ];

  return candidates.find((candidate) => {
    try {
      return fs.existsSync(candidate);
    } catch {
      return false;
    }
  });
}

module.exports = {
  DEFAULT_READ_LINES,
  IGNORED,
  MAX_READ_CHARS,
  display,
  eol,
  exists,
  glob,
  globToRegExp,
  inWorkspace,
  numbered,
  read,
  resolve,
  reveal,
  ripgrepPath,
  root,
  roots,
  walk,
  write,
};
