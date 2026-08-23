const vscode = require("vscode");

const { AgentView } = require("./agent/view");
const agentSessions = require("./agent/session");
const agentShell = require("./agent/shell");
const agentOllama = require("./agent/ollama");

/**
 * L'agente: legge il progetto, applica le modifiche, lancia i comandi.
 * È l'esperienza principale dell'estensione; la chat del sito in iframe resta
 * disponibile accanto per chi vuole quella.
 * @type {AgentView | undefined}
 */
let agent;
/** @type {vscode.WebviewPanel | undefined} */
let agentPanel;

/** @type {vscode.WebviewPanel | undefined} */
let panel;
/** @type {vscode.WebviewView | undefined} */
let sidebarView;
/** Vero quando la sidebar mostra la schermata "sito spento": si riprova all'apertura. */
let sidebarOffline = false;
/** Etichette delle modalità dei permessi, per la barra di stato. */
const MODE_LABELS = {
  plan: "Piano (sola lettura)",
  ask: "Chiede prima di agire",
  edits: "Modifiche automatiche",
  full: "Autonomo",
};
/** Memoria dell'estensione, usata quando le impostazioni non sono scrivibili. */
let memory;
/** Ridisegna la barra di stato; viene assegnata in `activate`. */
let repaint = () => {};

/** Legge un'impostazione, ripiegando sul valore tenuto in memoria. */
function setting(key, fallback) {
  const value = vscode.workspace.getConfiguration("quadra").get(key);
  if (!isEmpty(value)) return value;

  // La memoria viene svuotata appena una scrittura va a buon fine, quindi
  // contiene un valore solo finché le impostazioni non sono scrivibili.
  const saved = memory && memory.get(`quadra.${key}`);
  return isEmpty(saved) ? fallback : saved;
}

/** Vuoto = da ignorare: non impostato, stringa vuota o lista senza elementi. */
function isEmpty(value) {
  if (value === undefined || value === null || value === "") return true;
  return Array.isArray(value) && value.length === 0;
}

/**
 * Salva un'impostazione dell'estensione.
 *
 * Se l'estensione è stata aggiornata mentre VS Code era aperto, la finestra
 * conosce ancora lo schema della versione precedente e rifiuta la scrittura
 * ("... is not a registered configuration"). In quel caso la scelta non va
 * persa: resta in memoria e proponiamo il ricarico della finestra.
 */
async function saveSetting(key, value) {
  try {
    await vscode.workspace
      .getConfiguration("quadra")
      .update(key, value, vscode.ConfigurationTarget.Global);

    if (memory) await memory.update(`quadra.${key}`, undefined);
    return true;
  } catch {
    if (memory) await memory.update(`quadra.${key}`, value);

    const choice = await vscode.window.showWarningMessage(
      "Quadra AI è stata aggiornata: ricarica la finestra di VS Code per rendere definitiva la scelta. Intanto la usiamo comunque.",
      "Ricarica finestra",
    );
    if (choice === "Ricarica finestra") {
      vscode.commands.executeCommand("workbench.action.reloadWindow");
    }
    return false;
  }
}

function baseUrl() {
  const raw = vscode.workspace
    .getConfiguration("quadra")
    .get("url", "http://localhost:3000");
  return String(raw).replace(/\/+$/, "");
}

/** Dove si apre la chat: `panel` (metà destra dell'editor) o `sidebar`. */
function openIn() {
  const raw = vscode.workspace.getConfiguration("quadra").get("openIn", "panel");
  return raw === "sidebar" ? "sidebar" : "panel";
}

/** Modello di coding scelto dall'utente (vuoto = lascia decidere all'app). */
function selectedModel() {
  return String(setting("model", "")).trim();
}

/** Agenti equipaggiati: solo questi compaiono nella chat (vuoto = tutti quelli di coding). */
function equippedModels() {
  const raw = setting("models", []);
  return (Array.isArray(raw) ? raw : [])
    .map((m) => String(m).trim())
    .filter(Boolean);
}

/**
 * URL della chat, ristretta ai soli modelli di coding equipaggiati.
 *
 * `embed` toglie il cromo del sito (menu, sfondo, spaziature): serve nel
 * pannello stretto di VS Code, non quando la stessa chat si apre nel browser.
 */
function chatUrl(url, { embed = false } = {}) {
  const model = selectedModel();
  const equipped = equippedModels();

  const params = new URLSearchParams({ only: "code" });
  if (embed) params.set("embed", "1");
  if (equipped.length > 0) params.set("models", equipped.join(","));
  // Il modello attivo ha senso solo se è tra quelli equipaggiati.
  if (model && (equipped.length === 0 || equipped.includes(model))) {
    params.set("model", model);
  }

  return `${url}/chat?${params.toString()}`;
}

/** Scarica e interpreta un JSON dal sito Quadra AI. */
function fetchJson(url) {
  const http = url.startsWith("https") ? require("https") : require("http");

  return new Promise((resolve) => {
    const req = http.get(url, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => (body += chunk));
      res.on("end", () => {
        try {
          resolve(JSON.parse(body));
        } catch {
          resolve(null);
        }
      });
    });
    req.setTimeout(4000, () => req.destroy());
    req.on("error", () => resolve(null));
  });
}

/** Catalogo dei soli modelli di coding, con il flag "installato in Ollama". */
async function codingModels(url) {
  const [catalog, ollama] = await Promise.all([
    fetchJson(`${url}/models.json`),
    fetchJson(`${url}/api/ollama`),
  ]);

  if (!Array.isArray(catalog)) return [];

  const installed = new Set(
    ((ollama && ollama.models) || []).map((m) => m.model).filter(Boolean)
  );

  return catalog
    .filter((m) => m.type === "Code")
    .map((m) => ({
      ...m,
      installed: installed.has(m.model) || installed.has(`${m.model}:latest`),
    }))
    .sort((a, b) => Number(b.installed) - Number(a.installed) || a.ram - b.ram);
}

/** Riga del quick pick per un modello del catalogo. */
function modelItem(m) {
  return {
    label: `${m.installed ? "$(check)" : "$(cloud-download)"} ${m.name}`,
    description: m.model,
    detail: `${m.ram} GB RAM · ${m.disk} GB su disco${m.installed ? "" : " · da scaricare"}`,
    value: m.model,
    // La voce di catalogo viaggia con la riga: chi la sceglie sa se manca da Ollama.
    entry: m,
  };
}

/**
 * POST in streaming verso il sito. Il download di un modello risponde una riga
 * JSON per volta (NDJSON), quindi la barra di avanzamento si muove mentre
 * scarica; le righe spezzate a metà pacchetto restano nel buffer.
 *
 * `token` è la cancellazione di VS Code: chiude la connessione dal nostro lato.
 */
function postStream(url, body, onLine, token) {
  const http = url.startsWith("https") ? require("https") : require("http");
  const payload = JSON.stringify(body);

  return new Promise((resolve) => {
    const req = http.request(
      url,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(payload),
        },
      },
      (res) => {
        let buffer = "";
        res.setEncoding("utf8");

        const emit = (line) => {
          if (!line.trim()) return;
          try {
            onLine(JSON.parse(line));
          } catch {
            /* riga non JSON: la ignoriamo */
          }
        };

        res.on("data", (chunk) => {
          buffer += chunk;
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) emit(line);
        });

        res.on("end", () => {
          emit(buffer);
          const ok = res.statusCode >= 200 && res.statusCode < 300;
          resolve({ ok, error: ok ? "" : `HTTP ${res.statusCode}` });
        });
      },
    );

    req.on("error", (err) => resolve({ ok: false, error: err.message }));
    if (token) token.onCancellationRequested(() => req.destroy());

    req.write(payload);
    req.end();
  });
}

/** Byte in GB leggibili. */
function gb(bytes) {
  return (Number(bytes) / 1024 ** 3).toFixed(1);
}

/**
 * Scarica un modello in Ollama passando dal sito (`/api/pull`): niente
 * terminale, l'avanzamento sta nella notifica di VS Code e si può annullare.
 * Torna vero solo a download completato.
 */
async function pullModel(url, model) {
  return vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: `Quadra AI · scarico ${model}`,
      cancellable: true,
    },
    async (progress, token) => {
      let shown = 0;
      let failure = "";

      const result = await postStream(
        `${url}/api/pull`,
        { model },
        (line) => {
          if (line.error) {
            failure = String(line.error);
            return;
          }

          const percent =
            line.total && line.completed
              ? Math.round((line.completed / line.total) * 100)
              : shown;

          // Ollama riparte da zero a ogni strato: teniamo solo gli avanzamenti,
          // così la barra non torna mai indietro.
          const step = Math.max(0, percent - shown);
          shown = Math.max(shown, percent);

          progress.report({
            increment: step,
            message: line.total
              ? `${gb(line.completed || 0)} / ${gb(line.total)} GB`
              : String(line.status || ""),
          });
        },
        token,
      );

      if (token.isCancellationRequested) {
        vscode.window.showInformationMessage(
          `Download di ${model} interrotto. Ollama riprende da dove era arrivato.`,
        );
        return false;
      }

      if (!result.ok || failure) {
        vscode.window.showErrorMessage(
          `Non sono riuscito a scaricare ${model}: ${failure || result.error}`,
        );
        return false;
      }

      // Un modello appena arrivato può avere capacità diverse da quelle che
      // avevamo visto (o non averle mai avute chieste): la cache va rifatta.
      agentOllama.forget(url, model);
      vscode.window.showInformationMessage(`${model} è pronto.`);
      return true;
    },
  );
}

/**
 * Un modello che non è in Ollama non parte: prima di renderlo attivo lo si
 * scarica da qui. Torna vero se il modello è utilizzabile.
 */
async function ensureInstalled(url, entry) {
  if (!entry || entry.installed) return true;

  const size = entry.disk ? ` (${entry.disk} GB su disco)` : "";
  const choice = await vscode.window.showInformationMessage(
    `${entry.name || entry.model} non è ancora scaricato${size}. Lo scarico ora?`,
    "Scarica",
    "Annulla",
  );
  if (choice !== "Scarica") return false;

  return pullModel(url, entry.model);
}

/** Scarica uno degli agenti di coding che mancano da Ollama. */
async function downloadModel() {
  const url = baseUrl();
  const all = await loadCodingModels(url);
  if (all.length === 0) return;

  const missing = all.filter((m) => !m.installed);

  if (missing.length === 0) {
    vscode.window.showInformationMessage(
      "Tutti gli agenti di coding del catalogo sono già scaricati.",
    );
    return;
  }

  const picked = await vscode.window.showQuickPick(missing.map(modelItem), {
    title: "Quadra AI · scarica un agente di coding",
    placeHolder: "Scegli il modello da scaricare in Ollama",
    matchOnDescription: true,
  });
  if (!picked) return;

  if (await pullModel(url, picked.value)) refresh();
}

/** Legge il catalogo di coding, avvisando se il sito non risponde. */
async function loadCodingModels(url) {
  const models = await codingModels(url);

  if (models.length === 0) {
    vscode.window.showWarningMessage(
      `Non riesco a leggere i modelli da ${url}. Avvia Quadra AI con "npm run dev".`
    );
  }
  return models;
}

/**
 * Multi-selezione: l'utente equipaggia tutti gli agenti di coding che vuole.
 * La chat dell'estensione mostrerà solo quelli.
 */
async function equipModels() {
  const url = baseUrl();
  const models = await loadCodingModels(url);
  if (models.length === 0) return;

  const equipped = new Set(equippedModels());
  const items = models.map((m) => ({
    ...modelItem(m),
    picked: equipped.has(m.model),
  }));

  const picked = await vscode.window.showQuickPick(items, {
    title: "Quadra AI · equipaggia gli agenti di coding",
    placeHolder: "Seleziona tutti gli agenti che vuoi usare (nessuno = tutti)",
    canPickMany: true,
    matchOnDescription: true,
  });
  if (!picked) return;

  const chosen = picked.map((p) => p.value);
  await saveSetting("models", chosen);

  // Equipaggiare non basta: un agente che non è in Ollama non risponde.
  const missing = picked.filter((p) => p.entry && !p.entry.installed);
  if (missing.length > 0) {
    const question =
      missing.length === 1
        ? `${missing[0].entry.name} non è ancora scaricato. Lo scarico ora?`
        : `${missing.length} agenti non sono ancora scaricati. Li scarico ora?`;

    const choice = await vscode.window.showInformationMessage(
      question,
      "Scarica",
      "Più tardi",
    );

    if (choice === "Scarica") {
      for (const item of missing) {
        // Un errore o un annullamento ferma la fila: il resto si riprende dopo.
        if (!(await pullModel(url, item.entry.model))) break;
      }
    }
  }

  // Se il modello attivo non è più equipaggiato, torniamo alla scelta automatica.
  const current = selectedModel();
  if (current && chosen.length > 0 && !chosen.includes(current)) {
    await saveSetting("model", "");
  }

  refresh();
}

/** Quick pick con gli stessi agenti dell'app, filtrati sul coding. */
async function chooseModel() {
  const url = baseUrl();
  const all = await loadCodingModels(url);
  if (all.length === 0) return;

  // Se ci sono agenti equipaggiati, si sceglie l'attivo solo tra quelli.
  const equipped = equippedModels();
  const models =
    equipped.length > 0 ? all.filter((m) => equipped.includes(m.model)) : all;

  const current = selectedModel();
  const items = [
    {
      label: "$(sparkle) Automatico",
      description: "Usa il modello di coding predefinito dell'app",
      value: "",
    },
    ...models.map(modelItem),
    {
      label: "$(checklist) Equipaggia altri agenti…",
      description: "Cambia la lista degli agenti disponibili",
      value: null,
    },
  ];

  const picked = await vscode.window.showQuickPick(items, {
    title: "Quadra AI · modelli di coding",
    placeHolder: current ? `Attuale: ${current}` : "Scegli il modello di coding",
    matchOnDescription: true,
  });
  if (!picked) return;
  if (picked.value === null) return equipModels();

  // Senza i pesi in Ollama la chat non parte: prima il download, poi l'attivazione.
  if (!(await ensureInstalled(url, picked.entry))) return;

  await saveSetting("model", picked.value);

  refresh();
}

function page(url) {
  const origin = new URL(url).origin;

  return `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy"
      content="default-src 'none'; frame-src ${origin}; style-src 'unsafe-inline';" />
<style>
  html, body { height: 100%; margin: 0; background: var(--vscode-editor-background); }
  iframe { border: 0; width: 100%; height: 100%; display: block; }
</style>
</head>
<body>
  <iframe src="${chatUrl(url, { embed: true })}" allow="microphone"></iframe>
</body>
</html>`;
}

/**
 * Schermata mostrata quando Quadra AI non risponde all'indirizzo configurato.
 * I pulsanti rimandano un messaggio all'estensione, così si può riprovare senza
 * chiudere e riaprire la vista.
 */
function offlinePage(url) {
  return `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy"
      content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline';" />
<style>
  body { margin: 0; padding: 24px; font: 13px var(--vscode-font-family);
         color: var(--vscode-foreground); background: var(--vscode-sideBar-background); }
  p { line-height: 1.6; opacity: .85; }
  code { background: var(--vscode-textCodeBlock-background); padding: 2px 5px; border-radius: 4px; }
  .row { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 16px; }
  button { font: inherit; padding: 6px 14px; border: 0; border-radius: 4px; cursor: pointer;
           color: var(--vscode-button-foreground); background: var(--vscode-button-background); }
  button.ghost { color: var(--vscode-button-secondaryForeground);
                 background: var(--vscode-button-secondaryBackground); }
  button:hover { opacity: .9; }
</style></head>
<body>
  <p>Quadra AI non risponde su <code>${url}</code>.</p>
  <p>Avvia il sito con <code>npm run dev</code>, poi premi Riprova.</p>
  <div class="row">
    <button id="retry">Riprova</button>
    <button id="settings" class="ghost">Cambia indirizzo</button>
  </div>
<script>
  const api = acquireVsCodeApi();
  document.getElementById("retry").onclick = () => api.postMessage({ type: "retry" });
  document.getElementById("settings").onclick = () => api.postMessage({ type: "settings" });
</script>
</body>
</html>`;
}

/** Verifica che il sito sia raggiungibile prima di aprire il pannello. */
async function reachable(url) {
  const http = url.startsWith("https") ? require("https") : require("http");

  return new Promise((resolve) => {
    const req = http.get(url, (res) => {
      res.resume();
      resolve(true);
    });
    req.setTimeout(2500, () => req.destroy());
    req.on("error", () => resolve(false));
  });
}

/** Riempie una webview con la chat o, se il sito è spento, con la schermata offline. */
async function render(webview) {
  const url = baseUrl();
  const online = await reachable(url);
  webview.html = online ? page(url) : offlinePage(url);
  return online;
}

/** Gestisce i pulsanti della schermata offline. */
function wireMessages(webview) {
  return webview.onDidReceiveMessage((msg) => {
    if (msg && msg.type === "retry") render(webview);
    if (msg && msg.type === "settings") {
      vscode.commands.executeCommand(
        "workbench.action.openSettings",
        "quadra.url",
      );
    }
  });
}

async function open() {
  if (panel) {
    panel.reveal(vscode.ViewColumn.Beside);
    return;
  }

  panel = vscode.window.createWebviewPanel(
    "quadra.chat",
    "Quadra AI",
    // `Beside` spacca l'editor e mette la chat nella colonna di destra, larga
    // quanto il codice: è la forma che ha Claude Code, non la strisciolina
    // della barra laterale.
    { viewColumn: vscode.ViewColumn.Beside, preserveFocus: false },
    { enableScripts: true, retainContextWhenHidden: true },
  );

  wireMessages(panel.webview);
  panel.onDidDispose(() => {
    panel = undefined;
  });

  await render(panel.webview);
}

/**
 * Apre l'agente in un pannello nella colonna di destra: largo come il codice,
 * la forma di Claude Code. Un clic e si scrive, senza scegliere niente prima.
 */
async function openAgent() {
  if (agentPanel) {
    agentPanel.reveal(vscode.ViewColumn.Beside, false);
    return;
  }

  agentPanel = vscode.window.createWebviewPanel(
    "quadra.agent",
    "Quadra Code",
    { viewColumn: vscode.ViewColumn.Beside, preserveFocus: false },
    { enableScripts: true, retainContextWhenHidden: true },
  );

  agentPanel.iconPath = vscode.Uri.joinPath(
    agent.context.extensionUri,
    "icon.svg",
  );

  // La webview la teniamo in una costante: su un pannello già distrutto
  // leggerla di nuovo non è più lecito.
  const webview = agentPanel.webview;
  const subscription = agent.attach(webview);

  agentPanel.onDidDispose(() => {
    subscription.dispose();
    agent.detach(webview);
    agentPanel = undefined;
  });
}

/** Alimenta la vista dell'agente nella barra laterale secondaria. */
const agentProvider = {
  resolveWebviewView(view) {
    const webview = view.webview;
    const subscription = agent.attach(webview);
    view.onDidDispose(() => {
      subscription.dispose();
      agent.detach(webview);
    });
  },
};

/** Alimenta la vista `quadra.sidebar` nella barra delle attività. */
const sidebarProvider = {
  async resolveWebviewView(view) {
    sidebarView = view;
    view.webview.options = { enableScripts: true };
    wireMessages(view.webview);
    view.onDidDispose(() => {
      sidebarView = undefined;
    });

    sidebarOffline = !(await render(view.webview));
  },
};

/**
 * La barra laterale secondaria nasce larga poco più di un'icona: allarghiamola
 * la prima volta che si apre, così la chat è leggibile senza trascinare il
 * bordo a mano. Ogni passo vale una manciata di pixel, da qui la ripetizione.
 *
 * `increaseViewSize` agisce sulla vista che ha il fuoco, quindi si chiama solo
 * subito dopo aver messo il fuoco sulla barra: altrimenti allargherebbe
 * l'editor.
 */
let sidebarWidened = false;

async function widenSidebar() {
  if (sidebarWidened) return;
  sidebarWidened = true;

  for (let i = 0; i < 14; i++) {
    try {
      await vscode.commands.executeCommand("workbench.action.increaseViewSize");
    } catch {
      return; // comando non disponibile: meglio una barra stretta di un errore
    }
  }
}

/**
 * Apre la chat come fa Claude Code: un clic e si scrive subito, larga sulla
 * destra, con il modello che si sceglie dopo dal menu dentro la chat.
 *
 * Di default è un pannello nella colonna di destra dell'editor, perché la
 * barra laterale secondaria si apre stretta. Chi la preferisce comunque può
 * impostare `quadra.openIn` su `sidebar`: lì non ridisegniamo una vista già
 * viva, altrimenti l'iframe riparte da capo, e l'unica eccezione è la
 * schermata "sito spento", dove riaprire vale come riprovare.
 */
/**
 * Il punto d'ingresso normale: apre l'agente dove dice `quadra.openIn`.
 * Nella barra laterale la allarghiamo alla prima apertura, altrimenti la chat
 * nasce larga come un'icona.
 */
async function openAgentChat() {
  if (openIn() === "panel") {
    await openAgent();
    return;
  }

  await vscode.commands.executeCommand("quadra.agentView.focus");
  await widenSidebar();
}

/** Apre la chat del sito in iframe, quella di prima dell'agente. */
async function openChat() {
  if (openIn() === "panel") {
    await open();
    return;
  }

  await vscode.commands.executeCommand("quadra.sidebar.focus");
  await widenSidebar();

  if (sidebarView && sidebarOffline) {
    sidebarOffline = !(await render(sidebarView.webview));
  }
}

/** Ricarica le viste aperte dopo un cambio di modello o di indirizzo. */
async function refresh() {
  repaint();
  if (panel) render(panel.webview);
  if (sidebarView) sidebarOffline = !(await render(sidebarView.webview));
}

function activate(context) {
  memory = context.globalState;

  agent = new AgentView(context);
  agent.reveal = () => {
    // Una richiesta di permesso invisibile blocca il turno: portiamo su la chat.
    if (agentPanel) agentPanel.reveal(vscode.ViewColumn.Beside, true);
    else vscode.commands.executeCommand("quadra.agentView.focus");
  };
  void agentSessions.init(context);

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider("quadra.agentView", agentProvider, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
    vscode.window.registerWebviewViewProvider("quadra.sidebar", sidebarProvider, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("quadra.chat", openAgentChat),
    vscode.commands.registerCommand("quadra.agent", openAgent),
    vscode.commands.registerCommand("quadra.webChat", openChat),
    vscode.commands.registerCommand("quadra.agentModel", () => agent.pickModel()),
    vscode.commands.registerCommand("quadra.agentMode", () => agent.pickMode()),
    vscode.commands.registerCommand("quadra.agentNew", async () => {
      await openAgentChat();
      await agent.fresh();
    }),
    vscode.commands.registerCommand("quadra.agentUndo", () => agent.undo()),
    vscode.commands.registerCommand("quadra.agentInsert", async () => {
      await openAgentChat();
      agent.insertSelection();
    }),
    vscode.commands.registerCommand("quadra.agentSessions", async () => {
      await openAgentChat();
      agent.post({ type: "sessions", sessions: await agentSessions.list() });
    }),
    vscode.commands.registerCommand("quadra.open", open),
    vscode.commands.registerCommand("quadra.openExternal", () =>
      vscode.env.openExternal(vscode.Uri.parse(chatUrl(baseUrl()))),
    ),
    vscode.commands.registerCommand("quadra.selectModel", chooseModel),
    vscode.commands.registerCommand("quadra.equipModels", equipModels),
    vscode.commands.registerCommand("quadra.downloadModel", downloadModel),
    vscode.commands.registerCommand("quadra.refresh", refresh),
  );

  // Due voci affiancate: "Quadra AI" apre la chat, come Claude Code, perché è
  // quello che si vuole nove volte su dieci; la pastiglia con il modello resta
  // la scorciatoia per cambiarlo senza passare dalla chat.
  const status = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Right,
    100,
  );
  status.command = "quadra.chat";
  status.tooltip =
    "Apri Quadra Code · l'agente legge il progetto e applica le modifiche";

  const modelStatus = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Right,
    99,
  );
  modelStatus.command = "quadra.agentModel";
  context.subscriptions.push(status, modelStatus);

  const paint = () => {
    const settings = vscode.workspace.getConfiguration("quadra");
    const model = String(settings.get("agent.model", "")).trim();
    const mode = String(settings.get("agent.mode", "ask"));

    status.text = "$(sparkle) Quadra Code";

    modelStatus.text = `$(chip) ${model || "scegli un modello"}`;
    modelStatus.tooltip = [
      model ? `Modello dell'agente: ${model}` : "Nessun modello scelto",
      `Permessi: ${MODE_LABELS[mode] ?? mode}`,
      "Clic per cambiare modello",
    ].join("\n");

    // L'impostazione può cambiare a caldo: mostriamo o nascondiamo senza riavvio.
    if (vscode.workspace.getConfiguration("quadra").get("showStatusBar", true)) {
      status.show();
      modelStatus.show();
    } else {
      status.hide();
      modelStatus.hide();
    }
  };

  repaint = paint;
  paint();

  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (
        e.affectsConfiguration("quadra.model") ||
        e.affectsConfiguration("quadra.models") ||
        e.affectsConfiguration("quadra.agent") ||
        e.affectsConfiguration("quadra.showStatusBar")
      ) {
        paint();
      }
      if (
        e.affectsConfiguration("quadra.url") ||
        e.affectsConfiguration("quadra.model") ||
        e.affectsConfiguration("quadra.models")
      ) {
        refresh();
      }
    }),
  );
}

function deactivate() {
  if (panel) panel.dispose();
  if (agentPanel) agentPanel.dispose();
  // I comandi lasciati in background dall'agente non devono sopravviverci.
  agentShell.stopAll();
}

module.exports = { activate, deactivate };
