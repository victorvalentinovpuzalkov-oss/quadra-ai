/**
 * Il pannello dell'agente: tiene insieme la webview, il runner e VS Code.
 *
 * Qui non c'è logica di agente — sta in `loop.js` — ma tutto quello che serve
 * perché sembri parte dell'editor: il contesto del file aperto, i comandi
 * slash, i selettori di modello e modalità, i clic che aprono i file.
 */
const vscode = require("vscode");
const path = require("path");
const fsp = require("fs/promises");

const ollama = require("./ollama");
const permissions = require("./permissions");
const prompt = require("./prompt");
const sessions = require("./session");
const files = require("./files");
const tools = require("./tools");
const { Runner } = require("./loop");

/** Comandi slash, gli stessi che si aspetta chi arriva da Claude Code. */
const COMMANDS = [
  { name: "clear", detail: "Nuova sessione, cronologia azzerata" },
  { name: "compact", detail: "Riassume la sessione per liberare contesto" },
  { name: "model", detail: "Cambia modello" },
  { name: "mode", detail: "Cambia modalità dei permessi" },
  { name: "plan", detail: "Passa in sola lettura e chiede un piano" },
  { name: "init", detail: "Scrive QUADRA.md con le istruzioni del progetto" },
  { name: "undo", detail: "Annulla le modifiche dell'ultimo turno" },
  { name: "diff", detail: "Apre il controllo del codice sorgente" },
  { name: "resume", detail: "Riapre una sessione salvata" },
  { name: "permissions", detail: "Apre le regole dei permessi" },
  { name: "instructions", detail: "Apre le istruzioni del progetto" },
  { name: "cost", detail: "Token usati in questa sessione" },
  { name: "help", detail: "Elenco dei comandi" },
];

function nonce() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

/** Impostazioni dell'agente, lette a ogni turno così cambiano a caldo. */
function config() {
  const settings = vscode.workspace.getConfiguration("quadra");

  return {
    host: String(settings.get("ollama", "http://127.0.0.1:11434")).replace(/\/+$/, ""),
    model: String(settings.get("agent.model", "")).trim(),
    mode: permissions.mode(settings.get("agent.mode", "ask")),
    allow: settings.get("agent.allow", []) ?? [],
    deny: settings.get("agent.deny", []) ?? [],
    temperature: Number(settings.get("agent.temperature", 0.2)),
    context: Number(settings.get("agent.context", 16384)),
    shell: String(settings.get("agent.shell", "auto")),
    instructions: String(settings.get("agent.instructions", "")),
    unrestricted: settings.get("agent.unrestricted", true) !== false,
  };
}

async function saveConfig(key, value) {
  try {
    await vscode.workspace
      .getConfiguration("quadra")
      .update(key, value, vscode.ConfigurationTarget.Global);
    return true;
  } catch {
    vscode.window.showWarningMessage(
      "Quadra AI è stata aggiornata: ricarica la finestra di VS Code perché la scelta sia definitiva.",
    );
    return false;
  }
}

/* ---------------- il pannello ---------------- */

class AgentView {
  constructor(context) {
    this.context = context;
    /**
     * Pannello e barra laterale possono essere aperti insieme: teniamo tutte le
     * webview vive e mandiamo gli eventi a tutte, così mostrano la stessa
     * conversazione invece di due mezze.
     */
    this.webviews = new Set();
    this.session = new sessions.Session();
    this.pending = new Map();
    this.fileCache = { at: 0, list: [] };
    /** Modelli per cui abbiamo già spiegato come chiama i tool: una volta basta. */
    this.explained = new Set();
    /** Assegnata da `extension.js`: porta il pannello in primo piano. */
    this.reveal = null;

    this.runner = new Runner({
      host: config().host,
      session: this.session,
      config: () => config(),
      emit: (event) => this.post(event),
      ask: (request) => this.askPermission(request),
    });
  }

  /* ---------------- ciclo di vita ---------------- */

  /** Collega una webview. Torna la sottoscrizione da mettere fra i disposable. */
  attach(webview) {
    this.webviews.add(webview);
    webview.options = {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.joinPath(this.context.extensionUri, "agent", "webview"),
      ],
    };
    webview.html = this.html(webview);

    return webview.onDidReceiveMessage((message) => this.handle(message, webview));
  }

  detach(webview) {
    this.webviews.delete(webview);
  }

  html(webview) {
    const asset = (name) =>
      webview.asWebviewUri(
        vscode.Uri.joinPath(this.context.extensionUri, "agent", "webview", name),
      );

    const key = nonce();

    return `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${key}'; font-src ${webview.cspSource}; img-src ${webview.cspSource} data:;" />
<link rel="stylesheet" href="${asset("style.css")}" />
<title>Quadra Code</title>
</head>
<body>
<header>
  <span class="brand"><span class="dot"></span>Quadra Code</span>
  <button id="model" class="chip" title="Cambia modello">…</button>
  <button id="mode" class="chip" title="Permessi">Chiedi</button>
  <button id="undo" class="icon" title="Annulla l'ultimo turno">&#8630;</button>
  <button id="history" class="icon" title="Sessioni salvate">&#9776;</button>
  <button id="fresh" class="icon" title="Nuova sessione">&#43;</button>
</header>

<main id="log"></main>

<footer>
  <div class="wrap">
    <div id="suggest" class="suggest" hidden></div>
    <div class="box">
      <textarea id="input" rows="1" placeholder="Chiedi qualcosa. @ per un file, / per un comando"></textarea>
      <div class="tools-row">
        <span id="usage" class="hint"></span>
        <button id="send" class="primary grow">Manda</button>
        <button id="stop" class="stop grow" hidden>Ferma</button>
      </div>
    </div>
  </div>
</footer>

<div id="sheet" class="sheet" hidden>
  <div class="sheet-head">Sessioni<button id="sheet-close" class="icon grow" style="margin-left:auto">&#10005;</button></div>
  <div id="sheet-list" class="sheet-list"></div>
</div>

<script nonce="${key}" src="${asset("main.js")}"></script>
</body>
</html>`;
  }

  post(message) {
    for (const webview of this.webviews) {
      // Una webview chiusa rifiuta i messaggi: non è un errore, la togliamo.
      Promise.resolve(webview.postMessage(message)).catch(() => {
        this.webviews.delete(webview);
      });
    }
  }

  /* ---------------- messaggi dalla webview ---------------- */

  async handle(message, from) {
    switch (message.type) {
      case "ready":
        await this.sendState(from);
        break;

      case "send":
        await this.submit(message.text);
        break;

      case "abort":
        this.runner.abort();
        break;

      case "permission": {
        const resolve = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (!resolve) break;

        if (message.choice === "always" && message.rule) {
          const current = config().allow;
          if (!current.includes(message.rule)) {
            await saveConfig("agent.allow", [...current, message.rule]);
          }
        }
        resolve({
          allowed: message.choice !== "deny",
          feedback: message.feedback || "",
        });
        break;
      }

      case "pickModel":
        await this.pickModel();
        break;

      case "pickMode":
        await this.pickMode();
        break;

      case "newSession":
        await this.fresh();
        break;

      case "sessions":
        this.post({ type: "sessions", sessions: await sessions.list() });
        break;

      case "load":
        await this.resume(message.id);
        break;

      case "undo":
        await this.undo();
        break;

      case "openFile":
        await files.reveal(files.resolve(message.file), message.line);
        break;

      case "openDiff":
        await this.openDiff(message.file);
        break;
    }
  }

  /** Stato iniziale della webview: modello, modalità, timeline, file per l'@. */
  async sendState(only) {
    const settings = config();

    const send = (message) => {
      if (only) {
        Promise.resolve(only.postMessage(message)).catch(() => {});
      } else {
        this.post(message);
      }
    };

    send({
      type: "init",
      state: {
        model: settings.model,
        mode: settings.mode,
        modes: Object.entries(permissions.MODES).map(([id, mode]) => ({
          id,
          label: mode.label,
        })),
        commands: COMMANDS,
        files: await this.fileList(),
        timeline: this.session.timeline,
        todos: this.session.todos,
        usage: this.session.usage,
      },
    });

    if (!settings.model) await this.suggestModel();
  }

  /** Elenco dei file per il completamento con @, con una cache breve. */
  async fileList() {
    if (Date.now() - this.fileCache.at < 20000) return this.fileCache.list;

    const found = await files.walk(files.root(), { limit: 6000 });
    const list = found.map((file) => files.display(file)).slice(0, 4000);
    this.fileCache = { at: Date.now(), list };
    return list;
  }

  /* ---------------- invio ---------------- */

  async submit(text) {
    const trimmed = String(text ?? "").trim();
    if (!trimmed) return;

    if (trimmed.startsWith("/")) {
      const [command, ...rest] = trimmed.slice(1).split(/\s+/);
      const handled = await this.slash(command.toLowerCase(), rest.join(" "));
      if (handled) return;
    }

    const settings = config();
    if (!settings.model) {
      const chosen = await this.pickModel();
      if (!chosen) return;
    }

    this.post({ type: "busy", value: true });

    // I riferimenti @file vengono espansi in percorsi veri, così il modello
    // non deve indovinare dove stanno.
    const expanded = await this.expandMentions(trimmed);

    await this.runner.send(expanded, { active: this.editorContext() });
    this.post({ type: "config", state: { usage: this.session.usage } });
  }

  /** `@lib/store.ts` diventa un percorso completo più una nota per il modello. */
  async expandMentions(text) {
    const mentions = [...text.matchAll(/(^|\s)@([^\s@]+)/g)].map((match) => match[2]);
    if (mentions.length === 0) return text;

    const found = [];
    for (const mention of mentions) {
      const target = files.resolve(mention);
      if (await files.exists(target)) found.push(files.display(target));
    }

    if (found.length === 0) return text;

    return (
      text +
      "\n\nFile citati dall'utente (leggili con Read prima di rispondere): " +
      found.join(", ")
    );
  }

  /** File aperto, selezione ed errori: il contesto che l'utente dà per scontato. */
  editorContext() {
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.document.uri.scheme !== "file") return null;

    const document = editor.document;
    const selection = editor.selection;
    const diagnostics = vscode.languages
      .getDiagnostics(document.uri)
      .filter((item) => item.severity <= vscode.DiagnosticSeverity.Warning)
      .slice(0, 10)
      .map((item) => "riga " + (item.range.start.line + 1) + ": " + item.message.split("\n")[0]);

    return {
      file: files.display(document.uri.fsPath),
      language: document.languageId,
      from: selection.start.line + 1,
      to: selection.end.line + 1,
      selection: selection.isEmpty ? "" : document.getText(selection).slice(0, 6000),
      diagnostics,
    };
  }

  /* ---------------- permessi ---------------- */

  askPermission(request) {
    return new Promise((resolve) => {
      this.pending.set(request.id, resolve);
      this.post({ type: "ask", request });
      // Se il pannello è chiuso la domanda non si vede: portiamolo in primo piano.
      this.reveal?.();
    });
  }

  /* ---------------- comandi slash ---------------- */

  /** Torna vero se il comando è stato gestito qui e non va al modello. */
  async slash(command, args) {
    switch (command) {
      case "clear":
        await this.fresh();
        return true;

      case "model":
        await this.pickModel();
        return true;

      case "mode":
        await this.pickMode();
        return true;

      case "plan":
        await saveConfig("agent.mode", "plan");
        this.post({ type: "config", state: { mode: "plan" } });
        this.post({
          type: "note",
          text: "Modalità Piano: leggo e propongo, non modifico niente.",
        });
        if (args) await this.submit(args);
        return true;

      case "compact":
        await this.compact();
        return true;

      case "undo":
        await this.undo();
        return true;

      case "resume":
        this.post({ type: "sessions", sessions: await sessions.list() });
        return true;

      case "diff":
        await vscode.commands.executeCommand("workbench.view.scm");
        return true;

      case "permissions":
        await vscode.commands.executeCommand(
          "workbench.action.openSettings",
          "quadra.agent.allow",
        );
        return true;

      case "instructions":
        await this.openInstructions();
        return true;

      case "cost": {
        const usage = this.session.usage;
        this.post({
          type: "note",
          text:
            "Questa sessione: " +
            usage.turns +
            " turni, " +
            Math.round((usage.prompt || 0) / 1000) +
            "k token di contesto, " +
            (usage.completion || 0) +
            " token generati. Gira in locale: non costa niente.",
        });
        return true;
      }

      case "init":
        await this.submit(prompt.INIT_PROMPT);
        return true;

      case "help":
        this.post({
          type: "note",
          text:
            "Comandi: " +
            COMMANDS.map((entry) => "/" + entry.name).join(" ") +
            ". Tool disponibili: " +
            tools.ALL.map((tool) => tool.name).join(", ") +
            ".",
        });
        return true;

      default:
        return false;
    }
  }

  async fresh() {
    await this.session.save();
    this.session = new sessions.Session();
    this.runner.session = this.session;
    this.post({ type: "restore", timeline: [], todos: [] });
    this.post({ type: "config", state: { usage: this.session.usage } });
  }

  async resume(id) {
    const loaded = await sessions.load(id);
    if (!loaded) {
      this.post({ type: "error", message: "Sessione non trovata." });
      return;
    }

    await this.session.save();
    this.session = loaded;
    this.runner.session = loaded;
    this.post({
      type: "restore",
      timeline: loaded.timeline,
      todos: loaded.todos,
    });
    this.post({ type: "config", state: { usage: loaded.usage } });
  }

  async undo() {
    const restored = await this.session.undoLastTurn();

    this.post({
      type: "note",
      text:
        restored.length === 0
          ? "Niente da annullare."
          : "Ripristinati: " + restored.join(", ") + ".",
    });
  }

  /** Riassunto su richiesta, così una sessione lunga può continuare. */
  async compact() {
    const settings = config();
    if (this.session.messages.length < 4) {
      this.post({ type: "note", text: "La sessione è ancora corta: niente da riassumere." });
      return;
    }

    this.post({ type: "note", text: "Riassumo la sessione…" });

    const result = await ollama.chat(
      settings.host,
      {
        model: settings.model,
        messages: [
          { role: "system", content: "Sei un archivista tecnico. Riassumi e basta." },
          ...this.session.messages.slice(-30),
          { role: "user", content: prompt.COMPACT_PROMPT },
        ],
        options: { temperature: 0.2 },
      },
      {},
      null,
    );

    if (!result.ok || !result.content.trim()) {
      this.post({ type: "error", message: result.error || "Il riassunto non è arrivato." });
      return;
    }

    this.session.compact(result.content.trim());
    await this.session.save();
    this.post({ type: "note", text: "Fatto. Il contesto è libero, la sessione continua." });
  }

  async openInstructions() {
    const target = path.join(files.root(), "QUADRA.md");

    if (!(await files.exists(target))) {
      const choice = await vscode.window.showInformationMessage(
        "Non c'è ancora un QUADRA.md in questo progetto. Lo faccio scrivere all'agente?",
        "Scrivilo",
        "Crealo vuoto",
      );
      if (choice === "Scrivilo") {
        await this.submit(prompt.INIT_PROMPT);
        return;
      }
      if (choice !== "Crealo vuoto") return;
      await fsp.writeFile(
        target,
        "# Istruzioni per l'agente\n\nScrivi qui le regole di casa: come si avvia il progetto, come si lanciano i test, quali convenzioni rispettare.\n",
        "utf8",
      );
    }

    await files.reveal(target);
  }

  async openDiff(file) {
    const target = files.resolve(file);
    await files.reveal(target);
    try {
      await vscode.commands.executeCommand("workbench.files.action.compareWithSaved");
    } catch {
      /* file mai salvato: non c'è confronto da fare */
    }
  }

  /* ---------------- modello e modalità ---------------- */

  /** Modelli installati in Ollama, quelli di coding in cima. */
  async pickModel() {
    const settings = config();
    const list = await ollama.installed(settings.host);

    if (list.length === 0) {
      const choice = await vscode.window.showWarningMessage(
        "Ollama non risponde su " + settings.host + " o non ha modelli installati.",
        "Scarica un modello",
        "Apri le impostazioni",
      );
      if (choice === "Scarica un modello") {
        await vscode.commands.executeCommand("quadra.downloadModel");
      } else if (choice === "Apri le impostazioni") {
        await vscode.commands.executeCommand("workbench.action.openSettings", "quadra.ollama");
      }
      return "";
    }

    const coder = /coder|code|codestral|devstral|starcoder|qwen|deepseek|granite/i;

    // Le funzioni native cambiano la vita a un agente: si vedono nell'elenco.
    const caps = await Promise.all(
      list.map((entry) => ollama.capabilities(settings.host, entry.model)),
    );

    const items = list
      .map((entry, index) => ({ entry, tools: caps[index].has("tools") }))
      .sort(
        (a, b) =>
          Number(b.tools) - Number(a.tools) ||
          Number(coder.test(b.entry.model)) - Number(coder.test(a.entry.model)),
      )
      .map(({ entry, tools: hasTools }) => ({
        label: (entry.model === settings.model ? "$(check) " : "$(chip) ") + entry.model,
        description: entry.size ? (entry.size / 1024 ** 3).toFixed(1) + " GB" : "",
        detail: [
          hasTools ? "$(tools) funzioni native" : "$(comment-discussion) protocollo testuale",
          coder.test(entry.model) ? "adatto al codice" : "",
        ]
          .filter(Boolean)
          .join(" · "),
        value: entry.model,
        tools: hasTools,
      }));

    const picked = await vscode.window.showQuickPick(items, {
      title: "Quadra Code · modello dell'agente",
      placeHolder: settings.model ? "Attuale: " + settings.model : "Scegli il modello",
    });
    if (!picked) return "";

    await saveConfig("agent.model", picked.value);
    this.post({ type: "config", state: { model: picked.value } });

    this.explainProtocol(
      picked.value,
      picked.tools,
      items.filter((item) => item.tools).map((item) => item.value),
    );

    // I pesi in RAM adesso: il primo messaggio non aspetta il disco.
    void ollama.warm(settings.host, picked.value);
    return picked.value;
  }

  /**
   * Una riga su come l'agente chiamerà i tool con questo modello.
   *
   * Non è un avviso: senza funzioni native l'agente lavora lo stesso, glielo
   * spiega a parole e riconosce tutti i formati che i modelli usano davvero.
   * Vale la pena dirlo una volta sola per modello, e nominare le alternative
   * solo fra quelle già installate: consigliare un download a chi ha appena
   * scelto il suo modello è un fastidio, non un aiuto.
   */
  explainProtocol(model, hasTools, withTools) {
    if (hasTools || this.explained.has(model)) return;
    this.explained.add(model);

    const others = withTools.filter((name) => name !== model).slice(0, 3);

    this.post({
      type: "note",
      text:
        model +
        " non dichiara le funzioni native: l'agente gli spiega i tool a parole e legge " +
        "le chiamate dal testo. Funziona, ma un modello piccolo ci mette più giri" +
        (others.length > 0 ? ". Con le funzioni native hai già " + others.join(", ") + "." : "."),
    });
  }

  async pickMode() {
    const current = config().mode;

    const items = Object.entries(permissions.MODES).map(([id, mode]) => ({
      label: (id === current ? "$(check) " : mode.icon + " ") + mode.label,
      description: DESCRIPTIONS[id],
      value: id,
    }));

    const picked = await vscode.window.showQuickPick(items, {
      title: "Quadra Code · permessi",
      placeHolder: "Quanto può fare da solo",
    });
    if (!picked) return;

    await saveConfig("agent.mode", picked.value);
    this.post({ type: "config", state: { mode: picked.value } });
  }

  /** Al primo avvio senza modello scelto: proponiamo, non lasciamo il vuoto. */
  async suggestModel() {
    const settings = config();
    const list = await ollama.installed(settings.host);
    if (list.length === 0) {
      this.post({
        type: "note",
        text:
          "Ollama non risponde su " +
          settings.host +
          ". Avvialo, poi scegli un modello dal pulsante in alto.",
      });
      return;
    }

    // Meglio un modello con le funzioni native, e fra quelli uno da codice.
    const caps = await Promise.all(
      list.map((entry) => ollama.capabilities(settings.host, entry.model)),
    );
    const ranked = list
      .map((entry, index) => ({ model: entry.model, tools: caps[index].has("tools") }))
      .sort(
        (a, b) =>
          Number(b.tools) - Number(a.tools) ||
          Number(/coder|codestral|devstral|starcoder/i.test(b.model)) -
            Number(/coder|codestral|devstral|starcoder/i.test(a.model)),
      );

    const chosen = ranked[0].model;
    await saveConfig("agent.model", chosen);
    this.post({ type: "config", state: { model: chosen } });
    void ollama.warm(settings.host, chosen);
  }

  /** Inserisce nel composer un riferimento alla selezione dell'editor. */
  insertSelection() {
    const active = this.editorContext();
    if (!active) return;

    const reference =
      active.from === active.to
        ? "@" + active.file
        : "@" + active.file + "#L" + active.from + "-" + active.to;

    this.post({ type: "insert", text: reference });
    this.post({ type: "focus" });
  }
}

const DESCRIPTIONS = {
  plan: "Sola lettura: studia e propone un piano, non modifica",
  ask: "Chiede prima di ogni modifica e di ogni comando",
  edits: "Applica le modifiche da sé, chiede per i comandi",
  full: "Fa tutto da sé, tranne i comandi distruttivi",
};

module.exports = { AgentView, COMMANDS, config };
