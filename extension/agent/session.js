/**
 * Lo stato di una conversazione con l'agente.
 *
 * Tiene tre cose che sembrano dettagli e non lo sono: quali file l'agente ha
 * letto (senza averlo letto non lo può modificare), com'erano quei file prima
 * di toccarli (è l'annulla del turno) e la lista di lavoro in corso.
 *
 * Le conversazioni vivono su disco in `globalStorage`, così riaprendo VS Code
 * si ritrovano dov'erano.
 */
const vscode = require("vscode");
const path = require("path");
const fsp = require("fs/promises");

const files = require("./files");

/** Oltre questi turni la cronologia va riassunta o il contesto scoppia. */
const COMPACT_AFTER_TOKENS = 0.75;

let storage;

/** Chiamata una volta in `activate`: da qui in poi sappiamo dove salvare. */
async function init(context) {
  storage = path.join(context.globalStorageUri.fsPath, "sessions");
  await fsp.mkdir(storage, { recursive: true }).catch(() => {});
}

function newId() {
  return (
    Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
  );
}

class Session {
  constructor(data = {}) {
    this.id = data.id ?? newId();
    this.title = data.title ?? "";
    this.model = data.model ?? "";
    this.createdAt = data.createdAt ?? Date.now();
    this.updatedAt = data.updatedAt ?? this.createdAt;

    /** Cronologia nel formato di Ollama: role + content (+ tool_calls). */
    this.messages = Array.isArray(data.messages) ? data.messages : [];
    /** Quello che la chat disegna: un elenco di eventi, non solo testo. */
    this.timeline = Array.isArray(data.timeline) ? data.timeline : [];
    this.todos = Array.isArray(data.todos) ? data.todos : [];
    this.usage = data.usage ?? { prompt: 0, completion: 0, turns: 0 };

    /** Contenuto dei file letti, per la regola "prima leggi, poi modifichi". */
    this.reads = new Map();
    /** Pile di ripristino, una per turno dell'utente. */
    this.turns = Array.isArray(data.turns) ? data.turns : [];
    this.cwd = data.cwd || files.root();
  }

  /* ---------------- lettura e modifica ---------------- */

  markRead(absolute, content) {
    this.reads.set(absolute, content);
  }

  hasRead(absolute) {
    return this.reads.has(absolute);
  }

  /** Apre la pila del turno: da qui in poi le modifiche si possono disfare insieme. */
  beginTurn(prompt) {
    this.turns.push({ prompt: String(prompt ?? "").slice(0, 200), at: Date.now(), files: [] });
    if (this.turns.length > 40) this.turns.shift();
  }

  /**
   * Registra com'era un file prima di toccarlo. `before` a `null` vuol dire che
   * il file non esisteva: disfare significa cancellarlo.
   */
  async checkpoint(absolute, before) {
    const turn = this.turns[this.turns.length - 1];
    if (!turn) return;
    // Solo la prima modifica del turno conta: è quella che riporta indietro.
    if (turn.files.some((entry) => entry.path === absolute)) return;
    turn.files.push({ path: absolute, before });
  }

  /** File toccati nel turno corrente, per la riga di riepilogo in chat. */
  touched() {
    const turn = this.turns[this.turns.length - 1];
    return turn ? turn.files.map((entry) => files.display(entry.path)) : [];
  }

  /**
   * Disfa le modifiche dell'ultimo turno riportando i file come erano.
   * Torna l'elenco dei file ripristinati.
   */
  async undoLastTurn() {
    const turn = this.turns.pop();
    if (!turn) return [];

    const restored = [];
    for (const entry of [...turn.files].reverse()) {
      try {
        if (entry.before === null) {
          await vscode.workspace.fs.delete(vscode.Uri.file(entry.path), { useTrash: true });
        } else {
          await files.write(entry.path, entry.before);
        }
        this.reads.delete(entry.path);
        restored.push(files.display(entry.path));
      } catch {
        /* il file può essere già stato spostato a mano: si salta */
      }
    }

    return restored;
  }

  /* ---------------- lista di lavoro ---------------- */

  setTodos(todos) {
    this.todos = todos;
  }

  /* ---------------- cronologia ---------------- */

  push(message) {
    this.messages.push(message);
    this.updatedAt = Date.now();
  }

  record(event) {
    // Un diff di duemila righe non serve a ricostruire la chat e farebbe pesare
    // la sessione su disco molto più della conversazione stessa.
    if (event.ui?.diff?.length > 400) {
      event = { ...event, ui: { ...event.ui, diff: event.ui.diff.slice(0, 400) } };
    }

    this.timeline.push(event);
    this.updatedAt = Date.now();
  }

  /** L'ultimo evento della timeline, per attaccarci sopra il testo in streaming. */
  last() {
    return this.timeline[this.timeline.length - 1];
  }

  clear() {
    this.messages = [];
    this.timeline = [];
    this.todos = [];
    this.reads.clear();
    this.turns = [];
    this.usage = { prompt: 0, completion: 0, turns: 0 };
  }

  /**
   * Vero quando la cronologia sta per superare la finestra del modello: il loop
   * la riassume prima di sbatterci contro, invece di far troncare Ollama.
   */
  needsCompaction(contextWindow) {
    if (!contextWindow) return false;
    return this.usage.prompt > contextWindow * COMPACT_AFTER_TOKENS;
  }

  /**
   * Sostituisce i messaggi vecchi con un riassunto, tenendo gli ultimi scambi
   * per intero: è la `/compact` di Claude Code.
   */
  compact(summary, keep = 4) {
    const tail = this.messages.slice(-keep);
    this.messages = [
      {
        role: "user",
        content:
          "Riassunto di quello che è stato fatto finora in questa sessione:\n" +
          summary +
          "\n\nContinua da qui.",
      },
      { role: "assistant", content: "Ho presente il contesto. Continuo." },
      ...tail,
    ];
    this.usage.prompt = 0;
  }

  /* ---------------- persistenza ---------------- */

  toJSON() {
    return {
      id: this.id,
      title: this.title,
      model: this.model,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
      messages: this.messages,
      timeline: this.timeline,
      todos: this.todos,
      usage: this.usage,
      turns: this.turns,
      cwd: this.cwd,
    };
  }

  async save() {
    if (!storage || this.messages.length === 0) return;
    try {
      await fsp.writeFile(
        path.join(storage, this.id + ".json"),
        JSON.stringify(this.toJSON()),
        "utf8",
      );
    } catch {
      /* niente spazio o cartella sparita: la sessione resta comunque in memoria */
    }
  }
}

/** Titolo automatico dalla prima richiesta, come fa la sidebar di Claude Code. */
function titleFrom(text) {
  const clean = String(text ?? "")
    .replace(/\s+/g, " ")
    .trim();
  return clean.length > 60 ? clean.slice(0, 57) + "…" : clean || "Nuova sessione";
}

/** Sessioni salvate, dalla più recente. */
async function list(limit = 30) {
  if (!storage) return [];

  let names;
  try {
    names = await fsp.readdir(storage);
  } catch {
    return [];
  }

  const loaded = [];
  for (const name of names.filter((n) => n.endsWith(".json"))) {
    try {
      const raw = await fsp.readFile(path.join(storage, name), "utf8");
      const data = JSON.parse(raw);
      loaded.push({
        id: data.id,
        title: data.title || titleFrom(""),
        model: data.model,
        updatedAt: data.updatedAt ?? 0,
        messages: (data.messages ?? []).length,
      });
    } catch {
      /* file rotto: lo ignoriamo */
    }
  }

  return loaded.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, limit);
}

async function load(id) {
  if (!storage) return null;
  try {
    const raw = await fsp.readFile(path.join(storage, id + ".json"), "utf8");
    return new Session(JSON.parse(raw));
  } catch {
    return null;
  }
}

async function remove(id) {
  if (!storage) return;
  await fsp.rm(path.join(storage, id + ".json"), { force: true }).catch(() => {});
}

module.exports = { Session, init, list, load, remove, titleFrom };
