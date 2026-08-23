/**
 * I tool dell'agente: la stessa cassetta degli attrezzi di Claude Code.
 *
 * Ogni tool dichiara uno schema (che Ollama passa al modello come funzione) e
 * una `run` che lo esegue davvero. Il valore di ritorno ha due facce: `llm` è
 * il testo che torna al modello, `ui` è quello che la chat disegna. Tenerle
 * separate è quello che permette di mostrare un diff colorato all'utente e una
 * riga secca al modello.
 */
const vscode = require("vscode");
const path = require("path");
const fsp = require("fs/promises");

const files = require("./files");
const shell = require("./shell");
const diff = require("./diff");

/* ---------------- utilità comuni ---------------- */

function fail(message) {
  const error = new Error(message);
  error.expected = true;
  return error;
}

function requirePath(input, key = "file_path") {
  const raw = input?.[key];
  if (!raw) throw fail("Manca " + key + ".");
  return files.resolve(raw);
}

/** Il modello a volte manda numeri come stringhe: normalizziamo senza storie. */
function number(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function bool(value) {
  return value === true || value === "true" || value === 1;
}

/* ---------------- Read ---------------- */

const Read = {
  name: "Read",
  title: "Legge un file",
  schema: {
    description:
      "Legge un file dal disco e lo restituisce con i numeri di riga. Usalo sempre prima di modificare un file. Accetta percorsi assoluti o relativi alla radice del progetto.",
    parameters: {
      type: "object",
      properties: {
        file_path: { type: "string", description: "Percorso del file da leggere." },
        offset: {
          type: "integer",
          description: "Prima riga da leggere (1 = inizio del file).",
        },
        limit: {
          type: "integer",
          description: "Quante righe leggere (default 2000).",
        },
      },
      required: ["file_path"],
    },
  },

  summary: (input) => files.display(files.resolve(input?.file_path ?? "")),

  async run(input, ctx) {
    const target = requirePath(input);

    let text;
    try {
      text = await files.read(target);
    } catch (err) {
      if (err.binary) {
        throw fail(
          files.display(target) +
            " è un file binario: non ha senso leggerlo come testo.",
        );
      }
      if (err.code === "ENOENT") {
        const hint = await nearby(target);
        throw fail(files.display(target) + " non esiste." + hint);
      }
      if (err.code === "EISDIR") {
        throw fail(
          files.display(target) +
            " è una cartella: usa Glob per elencarne i file.",
        );
      }
      throw fail("Non riesco a leggere " + files.display(target) + ": " + err.message);
    }

    const view = files.numbered(
      text,
      number(input.offset, 1),
      number(input.limit, files.DEFAULT_READ_LINES),
    );

    // Da qui in poi Edit su questo file è permesso: l'agente sa cosa c'è dentro.
    ctx.session.markRead(target, text);

    const header = view.partial
      ? files.display(target) +
        " (righe " +
        view.from +
        "-" +
        view.to +
        " di " +
        view.lines +
        ")"
      : files.display(target) + " (" + view.lines + " righe)";

    return {
      llm: header + "\n" + view.text,
      ui: {
        kind: "read",
        file: files.display(target),
        absolute: target,
        lines: view.lines,
        from: view.from,
        to: view.to,
      },
    };
  },
};

/** Suggerimento gentile quando il percorso è sbagliato di poco. */
async function nearby(target) {
  try {
    const entries = await fsp.readdir(path.dirname(target));
    const base = path.basename(target).toLowerCase();
    const close = entries
      .filter((entry) => entry.toLowerCase().includes(base.split(".")[0]))
      .slice(0, 3);
    return close.length > 0 ? " Nella stessa cartella c'è: " + close.join(", ") + "." : "";
  } catch {
    return "";
  }
}

/* ---------------- Write ---------------- */

const Write = {
  name: "Write",
  title: "Scrive un file",
  mutates: true,
  schema: {
    description:
      "Scrive un file, creandolo se non esiste e sovrascrivendolo per intero se esiste. Per cambiare una parte di un file esistente preferisci Edit. Se il file esiste, leggilo prima.",
    parameters: {
      type: "object",
      properties: {
        file_path: { type: "string", description: "Percorso del file da scrivere." },
        content: { type: "string", description: "Contenuto completo del file." },
      },
      required: ["file_path", "content"],
    },
  },

  summary: (input) => files.display(files.resolve(input?.file_path ?? "")),

  /** Anteprima usata dalla richiesta di permesso: si approva vedendo il diff. */
  async preview(input) {
    const target = requirePath(input);
    const before = (await files.exists(target)) ? await safeRead(target) : "";
    const after = String(input.content ?? "");

    return {
      kind: "write",
      file: files.display(target),
      absolute: target,
      created: before === "" && !(await files.exists(target)),
      diff: diff.hunks(before, after),
      stat: diff.stat(before, after),
    };
  },

  async run(input, ctx) {
    const target = requirePath(input);
    const content = String(input.content ?? "");
    const existed = await files.exists(target);
    const before = existed ? await safeRead(target) : "";

    if (existed && !ctx.session.hasRead(target)) {
      throw fail(
        files.display(target) +
          " esiste già: leggilo con Read prima di sovrascriverlo, così non butti via il lavoro di qualcun altro.",
      );
    }

    if (existed && before === content) {
      return {
        llm: files.display(target) + " è già identico: nessuna modifica.",
        ui: { kind: "write", file: files.display(target), absolute: target, noop: true },
      };
    }

    await ctx.session.checkpoint(target, existed ? before : null);
    const result = await files.write(target, content, { create: !existed });

    ctx.session.markRead(target, content);
    const stat = diff.stat(before, content);

    return {
      llm:
        (existed ? "Sovrascritto " : "Creato ") +
        files.display(target) +
        " (+" +
        stat.added +
        " -" +
        stat.removed +
        ")" +
        (result.dirty ? " — non salvato, la modifica è aperta nell'editor." : ""),
      ui: {
        kind: "write",
        file: files.display(target),
        absolute: target,
        created: !existed,
        dirty: Boolean(result.dirty),
        diff: diff.hunks(before, content),
        stat,
      },
    };
  },
};

async function safeRead(target) {
  try {
    return await files.read(target);
  } catch {
    return "";
  }
}

/* ---------------- Edit ---------------- */

const Edit = {
  name: "Edit",
  title: "Modifica un file",
  mutates: true,
  schema: {
    description:
      "Sostituisce una porzione esatta di testo dentro un file già letto. old_string deve comparire una sola volta, indentazione compresa, altrimenti usa replace_all. È il modo giusto di cambiare codice esistente.",
    parameters: {
      type: "object",
      properties: {
        file_path: { type: "string", description: "Percorso del file da modificare." },
        old_string: {
          type: "string",
          description: "Testo esatto da sostituire, copiato dal file.",
        },
        new_string: { type: "string", description: "Testo che prende il suo posto." },
        replace_all: {
          type: "boolean",
          description: "Sostituisce tutte le occorrenze invece di pretenderne una sola.",
        },
      },
      required: ["file_path", "old_string", "new_string"],
    },
  },

  summary: (input) => files.display(files.resolve(input?.file_path ?? "")),

  async preview(input) {
    const target = requirePath(input);
    const before = await safeRead(target);
    const after = apply(before, input, target);

    return {
      kind: "edit",
      file: files.display(target),
      absolute: target,
      diff: diff.hunks(before, after),
      stat: diff.stat(before, after),
    };
  },

  async run(input, ctx) {
    const target = requirePath(input);

    if (!(await files.exists(target))) {
      throw fail(files.display(target) + " non esiste: usa Write per crearlo.");
    }

    if (!ctx.session.hasRead(target)) {
      throw fail(
        "Devi leggere " +
          files.display(target) +
          " con Read prima di modificarlo: senza il testo esatto la sostituzione non è affidabile.",
      );
    }

    const before = await files.read(target);
    const after = apply(before, input, target);

    await ctx.session.checkpoint(target, before);
    const result = await files.write(target, after);

    ctx.session.markRead(target, after);
    const stat = diff.stat(before, after);
    const line = lineOf(before, String(input.old_string ?? ""));

    return {
      llm:
        "Modificato " +
        files.display(target) +
        " (+" +
        stat.added +
        " -" +
        stat.removed +
        ")" +
        (result.dirty ? " — non salvato, la modifica è aperta nell'editor." : ""),
      ui: {
        kind: "edit",
        file: files.display(target),
        absolute: target,
        line,
        dirty: Boolean(result.dirty),
        diff: diff.hunks(before, after),
        stat,
      },
    };
  },
};

/** Applica la sostituzione, spiegando bene perché non è andata quando non va. */
function apply(before, input, target) {
  const oldText = String(input.old_string ?? "");
  const newText = String(input.new_string ?? "");

  if (oldText === "") {
    throw fail("old_string è vuoto: per creare un file usa Write.");
  }
  if (oldText === newText) {
    throw fail("old_string e new_string sono identici: non c'è niente da cambiare.");
  }

  const count = occurrences(before, oldText);

  if (count === 0) {
    const loose = looseHint(before, oldText);
    throw fail(
      "Non trovo old_string in " +
        files.display(target) +
        ". Rileggi il file: il testo deve combaciare carattere per carattere, " +
        "spazi di indentazione compresi (togli il numero di riga e il tab che Read mette davanti)." +
        loose,
    );
  }

  if (count > 1 && !bool(input.replace_all)) {
    throw fail(
      "old_string compare " +
        count +
        " volte in " +
        files.display(target) +
        ": allarga il testo per renderlo unico, oppure passa replace_all: true.",
    );
  }

  return bool(input.replace_all)
    ? before.split(oldText).join(newText)
    : before.replace(oldText, newText);
}

function occurrences(text, needle) {
  let count = 0;
  let index = text.indexOf(needle);
  while (index !== -1) {
    count++;
    index = text.indexOf(needle, index + needle.length);
  }
  return count;
}

/**
 * L'errore più frequente è l'indentazione: se il testo c'è a meno degli spazi,
 * conviene dirlo invece di lasciare il modello a indovinare.
 */
function looseHint(before, oldText) {
  const squeeze = (text) => text.replace(/\s+/g, " ").trim();
  if (squeeze(before).includes(squeeze(oldText))) {
    return " Il testo c'è ma con spaziatura diversa: copialo esattamente come lo stampa Read.";
  }
  return "";
}

function lineOf(text, needle) {
  const index = text.indexOf(needle);
  if (index === -1) return 0;
  return text.slice(0, index).split("\n").length;
}

/* ---------------- Glob ---------------- */

const Glob = {
  name: "Glob",
  title: "Cerca file",
  schema: {
    description:
      "Elenca i file che corrispondono a un pattern glob, dal più recente. Esempi: **/*.ts, src/**/*.tsx, **/package.json. Salta node_modules e .git.",
    parameters: {
      type: "object",
      properties: {
        pattern: { type: "string", description: "Pattern glob." },
        path: {
          type: "string",
          description: "Cartella da cui partire (default: radice del progetto).",
        },
      },
      required: ["pattern"],
    },
  },

  summary: (input) => String(input?.pattern ?? ""),

  async run(input) {
    const pattern = String(input.pattern ?? "").trim();
    if (!pattern) throw fail("Manca pattern.");

    const found = await files.glob(pattern, input.path);
    const shown = found.slice(0, 200).map((file) => files.display(file));

    if (shown.length === 0) {
      return {
        llm: "Nessun file per " + pattern + ".",
        ui: { kind: "list", label: pattern, items: [], count: 0 },
      };
    }

    const more = found.length > shown.length ? "\n… e altri " + (found.length - shown.length) : "";

    return {
      llm: shown.join("\n") + more,
      ui: { kind: "list", label: pattern, items: shown.slice(0, 20), count: found.length },
    };
  },
};

/* ---------------- Grep ---------------- */

const Grep = {
  name: "Grep",
  title: "Cerca nel codice",
  schema: {
    description:
      "Cerca una espressione regolare nel contenuto dei file. output_mode: content mostra le righe trovate, files_with_matches solo i percorsi (default), count il conteggio.",
    parameters: {
      type: "object",
      properties: {
        pattern: { type: "string", description: "Espressione regolare da cercare." },
        path: { type: "string", description: "File o cartella in cui cercare." },
        glob: { type: "string", description: 'Filtro sui nomi, es. "*.ts".' },
        output_mode: {
          type: "string",
          enum: ["content", "files_with_matches", "count"],
          description: "Forma del risultato.",
        },
        "-i": { type: "boolean", description: "Ignora maiuscole e minuscole." },
        "-n": { type: "boolean", description: "Mostra i numeri di riga." },
        "-C": { type: "integer", description: "Righe di contesto attorno a ogni match." },
        head_limit: { type: "integer", description: "Massimo di risultati (default 100)." },
      },
      required: ["pattern"],
    },
  },

  summary: (input) => String(input?.pattern ?? ""),

  async run(input, ctx) {
    const pattern = String(input.pattern ?? "");
    if (!pattern) throw fail("Manca pattern.");

    const mode = ["content", "files_with_matches", "count"].includes(input.output_mode)
      ? input.output_mode
      : "files_with_matches";
    const limit = Math.min(number(input.head_limit, 100), 500);
    const base = input.path ? files.resolve(input.path) : files.root();

    const rg = files.ripgrepPath();
    const hits = rg
      ? await withRipgrep(rg, pattern, base, input, ctx)
      : await withJs(pattern, base, input);

    return format(hits, mode, limit, pattern);
  },
};

/** Ricerca con il ripgrep che VS Code si porta dietro. */
async function withRipgrep(rg, pattern, base, input, ctx) {
  const args = ["--json", "--no-messages"];
  if (bool(input["-i"])) args.push("-i");
  if (input.glob) args.push("--glob", String(input.glob));
  for (const ignored of files.IGNORED) args.push("--glob", "!" + ignored);
  args.push("--regexp", pattern, base);

  const quote = (value) => '"' + String(value).replace(/"/g, '\\"') + '"';
  const command = [quote(rg), ...args.map(quote)].join(" ");

  const result = await shell.run(command, { cwd: base, timeout: 30000 }, ctx.signal);
  const hits = [];

  for (const line of result.output.split("\n")) {
    if (!line.startsWith("{")) continue;
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    if (event.type !== "match") continue;

    hits.push({
      file: event.data.path?.text ?? "",
      line: event.data.line_number ?? 0,
      text: (event.data.lines?.text ?? "").replace(/\r?\n$/, ""),
    });
  }

  return hits;
}

/** Ripiego senza ripgrep: scansione in JS, più lenta ma sempre disponibile. */
async function withJs(pattern, base, input) {
  let re;
  try {
    re = new RegExp(pattern, bool(input["-i"]) ? "i" : "");
  } catch (err) {
    throw fail("Espressione regolare non valida: " + err.message);
  }

  const stats = await fsp.stat(base).catch(() => null);
  const list = stats?.isFile() ? [base] : await files.walk(base, { limit: 8000 });
  const filter = input.glob ? files.globToRegExp(String(input.glob)) : null;
  const hits = [];

  for (const file of list) {
    if (filter) {
      const name = path.basename(file);
      const rel = path.relative(base, file).split(path.sep).join("/");
      if (!filter.test(rel) && !filter.test(name)) continue;
    }

    let text;
    try {
      text = await files.read(file);
    } catch {
      continue;
    }

    text.split("\n").forEach((line, index) => {
      if (hits.length < 2000 && re.test(line)) {
        hits.push({ file, line: index + 1, text: line });
      }
    });
  }

  return hits;
}

function format(hits, mode, limit, pattern) {
  if (hits.length === 0) {
    return {
      llm: "Nessun risultato per " + pattern + ".",
      ui: { kind: "search", label: pattern, count: 0, items: [] },
    };
  }

  if (mode === "files_with_matches") {
    const seen = [...new Set(hits.map((hit) => files.display(hit.file)))].slice(0, limit);
    return {
      llm: seen.join("\n"),
      ui: { kind: "search", label: pattern, count: seen.length, unit: "file", items: seen.slice(0, 20) },
    };
  }

  if (mode === "count") {
    const tally = new Map();
    for (const hit of hits) {
      const key = files.display(hit.file);
      tally.set(key, (tally.get(key) ?? 0) + 1);
    }
    const rows = [...tally.entries()].map(([file, count]) => count + "\t" + file);
    return {
      llm: rows.slice(0, limit).join("\n"),
      ui: { kind: "search", label: pattern, count: hits.length, items: rows.slice(0, 20) },
    };
  }

  const rows = hits
    .slice(0, limit)
    .map((hit) => files.display(hit.file) + ":" + hit.line + ":" + hit.text.trim());

  return {
    llm: rows.join("\n") + (hits.length > limit ? "\n… e altri " + (hits.length - limit) : ""),
    ui: { kind: "search", label: pattern, count: hits.length, items: rows.slice(0, 20) },
  };
}

/* ---------------- Bash ---------------- */

const Bash = {
  name: "Bash",
  title: "Esegue un comando",
  mutates: true,
  schema: {
    description:
      "Esegue un comando nella shell del sistema (PowerShell su Windows, bash altrove), dalla radice del progetto. La directory corrente resta valida per i comandi successivi. Usalo per build, test, git e installazioni; per leggere o cercare file preferisci Read, Glob e Grep.",
    parameters: {
      type: "object",
      properties: {
        command: { type: "string", description: "Comando da eseguire." },
        description: {
          type: "string",
          description: "Una riga su cosa fa il comando, mostrata all'utente.",
        },
        timeout: { type: "integer", description: "Millisecondi prima di interrompere (max 600000)." },
        run_in_background: {
          type: "boolean",
          description: "Lascia il comando in background e torna subito un identificativo.",
        },
      },
      required: ["command"],
    },
  },

  summary: (input) => String(input?.command ?? "").split("\n")[0],

  async run(input, ctx) {
    const command = String(input.command ?? "").trim();
    if (!command) throw fail("Manca command.");

    if (bool(input.run_in_background)) {
      const job = shell.start(command, { cwd: ctx.cwd(), shell: ctx.shellKind() });
      return {
        llm:
          "Avviato in background con id " +
          job.id +
          ". Usa BashOutput per leggere l'output e KillShell per fermarlo.",
        ui: { kind: "bash", command, background: true, id: job.id },
      };
    }

    const timeout = Math.min(number(input.timeout, 120000), 600000);
    let live = "";

    const result = await shell.run(
      command,
      {
        cwd: ctx.cwd(),
        timeout,
        shell: ctx.shellKind(),
        onData: (chunk) => {
          live += chunk;
          ctx.stream({ kind: "bash-output", text: chunk });
        },
      },
      ctx.signal,
    );

    // Un `cd` dentro il comando vale anche per la chiamata dopo.
    if (result.cwd && result.cwd !== ctx.cwd()) ctx.setCwd(result.cwd);

    const body = result.output || "(nessun output)";
    const status =
      result.timedOut
        ? "Interrotto dopo " + timeout + " ms."
        : result.killed
          ? "Interrotto."
          : "Uscita " + result.code + ".";

    void live;

    return {
      llm: status + "\n" + body,
      ui: {
        kind: "bash",
        command,
        code: result.code,
        output: body.length > 4000 ? body.slice(0, 4000) + "\n…" : body,
        timedOut: Boolean(result.timedOut),
      },
      // Un comando fallito non è un errore del tool: il modello deve leggerlo e reagire.
      failed: result.code !== 0,
    };
  },
};

const BashOutput = {
  name: "BashOutput",
  title: "Legge un comando in background",
  schema: {
    description:
      "Legge l'output nuovo di un comando avviato con run_in_background, dalla lettura precedente.",
    parameters: {
      type: "object",
      properties: {
        bash_id: { type: "string", description: "Identificativo tornato da Bash." },
        filter: { type: "string", description: "Espressione regolare per filtrare le righe." },
      },
      required: ["bash_id"],
    },
  },

  summary: (input) => String(input?.bash_id ?? ""),

  async run(input) {
    const id = String(input.bash_id ?? "");
    const result = shell.output(id, input.filter);

    if (!result) {
      const open = shell.list();
      throw fail(
        "Nessun comando con id " +
          id +
          (open.length > 0 ? ". Attivi: " + open.map((j) => j.id).join(", ") : "."),
      );
    }

    return {
      llm:
        "Stato: " +
        result.status +
        (result.code === null ? "" : " (uscita " + result.code + ")") +
        "\n" +
        (result.output || "(nessun output nuovo)"),
      ui: {
        kind: "bash",
        command: result.command,
        id,
        status: result.status,
        output: result.output.slice(0, 4000),
      },
    };
  },
};

const KillShell = {
  name: "KillShell",
  title: "Ferma un comando",
  mutates: true,
  schema: {
    description: "Ferma un comando avviato in background.",
    parameters: {
      type: "object",
      properties: {
        shell_id: { type: "string", description: "Identificativo del comando." },
      },
      required: ["shell_id"],
    },
  },

  summary: (input) => String(input?.shell_id ?? ""),

  async run(input) {
    const id = String(input.shell_id ?? "");
    const stopped = shell.stopJob(id);
    if (!stopped) throw fail("Nessun comando con id " + id + ".");

    return {
      llm: id + " fermato.",
      ui: { kind: "note", text: "Comando " + id + " fermato." },
    };
  },
};

/* ---------------- TodoWrite ---------------- */

const TodoWrite = {
  name: "TodoWrite",
  title: "Aggiorna la lista di lavoro",
  schema: {
    description:
      "Tiene la lista dei passi di un lavoro in più mosse, visibile all'utente. Un solo passo in_progress per volta; segna completed appena finisci, non alla fine di tutto.",
    parameters: {
      type: "object",
      properties: {
        todos: {
          type: "array",
          description: "La lista completa, riscritta ogni volta.",
          items: {
            type: "object",
            properties: {
              content: { type: "string", description: "Il passo, all'imperativo." },
              status: {
                type: "string",
                enum: ["pending", "in_progress", "completed"],
              },
              activeForm: {
                type: "string",
                description: "Il passo al gerundio, mostrato mentre è in corso.",
              },
            },
            required: ["content", "status"],
          },
        },
      },
      required: ["todos"],
    },
  },

  summary: (input) => (Array.isArray(input?.todos) ? input.todos.length + " passi" : ""),

  async run(input, ctx) {
    const todos = (Array.isArray(input.todos) ? input.todos : [])
      .map((todo) => ({
        content: String(todo.content ?? "").trim(),
        activeForm: String(todo.activeForm ?? todo.content ?? "").trim(),
        status: ["pending", "in_progress", "completed"].includes(todo.status)
          ? todo.status
          : "pending",
      }))
      .filter((todo) => todo.content);

    ctx.session.setTodos(todos);

    const done = todos.filter((t) => t.status === "completed").length;
    return {
      llm: "Lista aggiornata: " + done + " di " + todos.length + " completati.",
      ui: { kind: "todos", todos },
    };
  },
};

/* ---------------- Diagnostics ---------------- */

const Diagnostics = {
  name: "Diagnostics",
  title: "Legge errori e avvisi",
  schema: {
    description:
      "Legge gli errori e gli avvisi che VS Code ha sul progetto (TypeScript, ESLint, e ogni altro strumento installato). Usalo dopo aver modificato del codice per controllare di non aver rotto niente, senza lanciare una build.",
    parameters: {
      type: "object",
      properties: {
        file_path: {
          type: "string",
          description: "Limita a un file (default: tutto il progetto).",
        },
        severity: {
          type: "string",
          enum: ["error", "warning", "all"],
          description: "Cosa mostrare (default error).",
        },
      },
    },
  },

  summary: (input) =>
    input?.file_path ? files.display(files.resolve(input.file_path)) : "progetto",

  async run(input) {
    const wanted = input.severity === "all" ? 2 : input.severity === "warning" ? 1 : 0;
    const target = input.file_path ? files.resolve(input.file_path) : null;

    const entries = target
      ? [[vscode.Uri.file(target), vscode.languages.getDiagnostics(vscode.Uri.file(target))]]
      : vscode.languages.getDiagnostics();

    const rows = [];
    for (const [uri, list] of entries) {
      for (const item of list) {
        if (item.severity > wanted) continue;
        const kind = ["errore", "avviso", "info", "suggerimento"][item.severity] ?? "nota";
        rows.push({
          file: files.display(uri.fsPath),
          line: item.range.start.line + 1,
          kind,
          message: item.message.split("\n")[0],
          source: item.source ?? "",
        });
      }
    }

    if (rows.length === 0) {
      return {
        llm: "Nessun problema segnalato.",
        ui: { kind: "diagnostics", count: 0, items: [] },
      };
    }

    const lines = rows
      .slice(0, 100)
      .map(
        (row) =>
          row.file +
          ":" +
          row.line +
          " " +
          row.kind +
          (row.source ? " [" + row.source + "]" : "") +
          ": " +
          row.message,
      );

    return {
      llm: lines.join("\n") + (rows.length > 100 ? "\n… e altri " + (rows.length - 100) : ""),
      ui: { kind: "diagnostics", count: rows.length, items: rows.slice(0, 12) },
      failed: rows.some((row) => row.kind === "errore"),
    };
  },
};

/* ---------------- NotebookEdit ---------------- */

const NotebookEdit = {
  name: "NotebookEdit",
  title: "Modifica un notebook",
  mutates: true,
  schema: {
    description:
      "Sostituisce, inserisce o elimina una cella di un notebook Jupyter (.ipynb).",
    parameters: {
      type: "object",
      properties: {
        notebook_path: { type: "string", description: "Percorso del file .ipynb." },
        cell_id: {
          type: "string",
          description: "Indice della cella (0 = prima) oppure il suo id.",
        },
        new_source: { type: "string", description: "Nuovo contenuto della cella." },
        cell_type: { type: "string", enum: ["code", "markdown"] },
        edit_mode: { type: "string", enum: ["replace", "insert", "delete"] },
      },
      required: ["notebook_path", "new_source"],
    },
  },

  summary: (input) => files.display(files.resolve(input?.notebook_path ?? "")),

  async run(input, ctx) {
    const target = requirePath(input, "notebook_path");
    const raw = await files.read(target);

    let book;
    try {
      book = JSON.parse(raw);
    } catch {
      throw fail(files.display(target) + " non è un notebook valido.");
    }

    if (!Array.isArray(book.cells)) book.cells = [];

    const mode = ["replace", "insert", "delete"].includes(input.edit_mode)
      ? input.edit_mode
      : "replace";
    const source = String(input.new_source ?? "");
    const id = String(input.cell_id ?? "");

    let index = Number(id);
    if (!Number.isInteger(index)) {
      index = book.cells.findIndex((cell) => cell.id === id);
    }

    if (mode === "insert") {
      const at = Number.isInteger(index) && index >= 0 ? index : book.cells.length;
      book.cells.splice(at, 0, {
        cell_type: input.cell_type === "markdown" ? "markdown" : "code",
        metadata: {},
        source: source.split("\n").map((line, i, all) => (i === all.length - 1 ? line : line + "\n")),
        ...(input.cell_type === "markdown" ? {} : { outputs: [], execution_count: null }),
      });
    } else if (mode === "delete") {
      if (index < 0 || index >= book.cells.length) throw fail("Cella " + id + " non trovata.");
      book.cells.splice(index, 1);
    } else {
      if (index < 0 || index >= book.cells.length) throw fail("Cella " + id + " non trovata.");
      book.cells[index].source = source
        .split("\n")
        .map((line, i, all) => (i === all.length - 1 ? line : line + "\n"));
      if (input.cell_type) book.cells[index].cell_type = input.cell_type;
      if (book.cells[index].cell_type === "code") book.cells[index].outputs = [];
    }

    const after = JSON.stringify(book, null, 1) + "\n";
    await ctx.session.checkpoint(target, raw);
    await files.write(target, after);
    ctx.session.markRead(target, after);

    return {
      llm: "Notebook " + files.display(target) + " aggiornato (" + mode + " cella " + id + ").",
      ui: {
        kind: "edit",
        file: files.display(target),
        absolute: target,
        stat: diff.stat(raw, after),
        diff: [],
      },
    };
  },
};

/* ---------------- WebFetch ---------------- */

const WebFetch = {
  name: "WebFetch",
  title: "Scarica una pagina",
  schema: {
    description:
      "Scarica una pagina web e ne restituisce il testo, senza tag HTML. Utile per documentazione e changelog. Richiede il consenso dell'utente perché esce dalla macchina.",
    parameters: {
      type: "object",
      properties: {
        url: { type: "string", description: "Indirizzo completo, con http o https." },
        prompt: { type: "string", description: "Cosa cercare nella pagina." },
      },
      required: ["url"],
    },
  },

  summary: (input) => String(input?.url ?? ""),

  async run(input, ctx) {
    const raw = String(input.url ?? "").trim();
    let url;
    try {
      url = new URL(raw.startsWith("http") ? raw : "https://" + raw);
    } catch {
      throw fail("Indirizzo non valido: " + raw);
    }

    const body = await download(url.toString(), ctx.signal);
    const text = strip(body);
    const shown = text.length > 40000 ? text.slice(0, 40000) + "\n… [pagina tagliata]" : text;

    return {
      llm: "Contenuto di " + url.hostname + url.pathname + ":\n" + shown,
      ui: { kind: "fetch", url: url.toString(), chars: text.length },
    };
  },
};

function download(url, signal, redirects = 0) {
  const http = url.startsWith("https") ? require("https") : require("http");

  return new Promise((resolve, reject) => {
    const req = http.get(
      url,
      { headers: { "User-Agent": "Quadra-AI-VSCode", Accept: "text/html,text/plain,*/*" } },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          if (redirects >= 5) {
            reject(fail("Troppi reindirizzamenti."));
            return;
          }
          resolve(download(new URL(res.headers.location, url).toString(), signal, redirects + 1));
          return;
        }

        if (res.statusCode >= 400) {
          res.resume();
          reject(fail("La pagina ha risposto HTTP " + res.statusCode + "."));
          return;
        }

        let text = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          text += chunk;
          if (text.length > 2_000_000) req.destroy();
        });
        res.on("end", () => resolve(text));
      },
    );

    req.setTimeout(20000, () => req.destroy(fail("Timeout.")));
    req.on("error", (err) => reject(err.expected ? err : fail(err.message)));
    signal?.onAbort(() => req.destroy());
  });
}

/** HTML in testo leggibile: via script, stile e tag, resta il contenuto. */
function strip(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\/(p|div|li|tr|h[1-6]|pre|section|article)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li[^>]*>/gi, "- ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/* ---------------- Task ---------------- */

const Task = {
  name: "Task",
  title: "Manda un sotto-agente",
  schema: {
    description:
      "Affida una ricerca a un sotto-agente di sola lettura, che esplora il progetto e torna solo la conclusione. Usalo quando per rispondere servirebbero molte letture esplorative (\"dove viene gestito X?\", \"quali file usano Y?\"): la cronologia principale resta pulita. Il sotto-agente non vede questa conversazione, quindi scrivigli un compito completo e autosufficiente.",
    parameters: {
      type: "object",
      properties: {
        description: { type: "string", description: "Tre o quattro parole sul compito." },
        prompt: {
          type: "string",
          description: "Il compito per intero, con tutto il contesto che gli serve.",
        },
      },
      required: ["prompt"],
    },
  },

  summary: (input) => String(input?.description ?? input?.prompt ?? "").slice(0, 60),

  async run(input, ctx) {
    const task = String(input.prompt ?? "").trim();
    if (!task) throw fail("Manca prompt: al sotto-agente serve un compito scritto.");

    const answer = await ctx.run(task, {});

    return {
      llm: answer,
      ui: {
        kind: "task",
        label: String(input.description ?? "").trim() || "ricerca",
        answer: answer.slice(0, 600),
      },
    };
  },
};

/* ---------------- registro ---------------- */

const ALL = [
  Read,
  Write,
  Edit,
  Glob,
  Grep,
  Bash,
  BashOutput,
  KillShell,
  TodoWrite,
  Diagnostics,
  NotebookEdit,
  WebFetch,
  Task,
];

const BY_NAME = new Map(ALL.map((tool) => [tool.name, tool]));

/** Tool concessi a un sotto-agente: nessuna ricorsione, nessuna scrittura. */
const EXPLORER = ["Read", "Glob", "Grep", "Bash", "Diagnostics"];

/** Schemi nel formato che Ollama passa al modello. */
function schemas(names) {
  return (names ?? ALL.map((tool) => tool.name))
    .map((name) => BY_NAME.get(name))
    .filter(Boolean)
    .map((tool) => ({
      type: "function",
      function: {
        name: tool.name,
        description: tool.schema.description,
        parameters: tool.schema.parameters ?? { type: "object", properties: {} },
      },
    }));
}

function get(name) {
  return BY_NAME.get(name);
}

/** Riga breve mostrata accanto al nome del tool nella chat. */
function summarize(name, input) {
  const tool = BY_NAME.get(name);
  if (!tool?.summary) return "";
  try {
    return tool.summary(input) ?? "";
  } catch {
    return "";
  }
}

module.exports = { ALL, EXPLORER, fail, get, schemas, summarize };
