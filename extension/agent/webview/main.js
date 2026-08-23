/*
 * Il client della chat. Gira dentro la webview, quindi non ha accesso a niente:
 * disegna quello che l'estensione gli manda e le rimanda i clic. Tutto il lavoro
 * vero — file, comandi, permessi — sta dall'altra parte del ponte.
 */
const api = acquireVsCodeApi();

const el = {
  brand: document.querySelector(".brand"),
  model: document.getElementById("model"),
  mode: document.getElementById("mode"),
  history: document.getElementById("history"),
  fresh: document.getElementById("fresh"),
  undo: document.getElementById("undo"),
  log: document.getElementById("log"),
  input: document.getElementById("input"),
  send: document.getElementById("send"),
  stop: document.getElementById("stop"),
  suggest: document.getElementById("suggest"),
  sheet: document.getElementById("sheet"),
  sheetList: document.getElementById("sheet-list"),
  sheetClose: document.getElementById("sheet-close"),
  usage: document.getElementById("usage"),
};

const state = {
  busy: false,
  model: "",
  mode: "ask",
  models: [],
  modes: [],
  files: [],
  commands: [],
  /** Il paragrafo in cui sta scrivendo il modello adesso. */
  stream: null,
  /** Righe dei tool aperte, per id. */
  tools: new Map(),
  lastBash: null,
  atBottom: true,
};

/* ---------------- markdown ---------------- */

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Grassetto, corsivo, codice inline e link: quello che serve, niente di più. */
function inline(text) {
  let out = escapeHtml(text);

  out = out.replace(/`([^`\n]+)`/g, (_, code) => "<code>" + code + "</code>");
  out = out.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/(^|[\s(])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  out = out.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (_, label, href) =>
    '<a href="' + href + '">' + label + "</a>",
  );
  // Un percorso con riga (lib/store.ts:42) diventa un salto nell'editor.
  out = out.replace(
    /(^|[\s(`])([\w./-]+\.[a-z]{1,5})(?::(\d+))?(?=[\s),.:;`]|$)/gi,
    (whole, before, file, line) => {
      if (file.startsWith("http")) return whole;
      return (
        before +
        '<span class="link" data-file="' +
        file +
        '" data-line="' +
        (line || "") +
        '">' +
        file +
        (line ? ":" + line : "") +
        "</span>"
      );
    },
  );

  return out;
}

/** Markdown a blocchi. Volutamente essenziale: è una chat, non un sito. */
function markdown(source) {
  const lines = String(source ?? "").split("\n");
  const out = [];
  let list = null;
  let paragraph = [];

  const closeParagraph = () => {
    if (paragraph.length > 0) {
      out.push("<p>" + inline(paragraph.join("\n")) + "</p>");
      paragraph = [];
    }
  };

  const closeList = () => {
    if (list) {
      out.push("</" + list + ">");
      list = null;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (line.trimStart().startsWith("```")) {
      closeParagraph();
      closeList();

      const language = line.trim().slice(3).trim();
      const body = [];
      i++;
      while (i < lines.length && !lines[i].trimStart().startsWith("```")) {
        body.push(lines[i]);
        i++;
      }
      out.push(
        '<pre><button class="copy" title="Copia">copia</button><code data-lang="' +
          escapeHtml(language) +
          '">' +
          escapeHtml(body.join("\n")) +
          "</code></pre>",
      );
      continue;
    }

    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      closeParagraph();
      closeList();
      const level = Math.min(heading[1].length + 1, 4);
      out.push("<h" + level + ">" + inline(heading[2]) + "</h" + level + ">");
      continue;
    }

    const bullet = /^\s*[-*+]\s+(.*)$/.exec(line);
    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(line);

    if (bullet || numbered) {
      closeParagraph();
      const wanted = bullet ? "ul" : "ol";
      if (list !== wanted) {
        closeList();
        out.push("<" + wanted + ">");
        list = wanted;
      }
      out.push("<li>" + inline((bullet || numbered)[1]) + "</li>");
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      closeParagraph();
      closeList();
      out.push("<blockquote>" + inline(line.replace(/^\s*>\s?/, "")) + "</blockquote>");
      continue;
    }

    if (line.trim() === "") {
      closeParagraph();
      closeList();
      continue;
    }

    paragraph.push(line);
  }

  closeParagraph();
  closeList();
  return out.join("\n");
}

/* ---------------- utilità di disegno ---------------- */

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function scrollDown(force) {
  if (!force && !state.atBottom) return;
  el.log.scrollTop = el.log.scrollHeight;
}

el.log.addEventListener("scroll", () => {
  const slack = el.log.scrollHeight - el.log.clientHeight - el.log.scrollTop;
  state.atBottom = slack < 60;
});

function clearHello() {
  const hello = el.log.querySelector(".hello");
  if (hello) hello.remove();
}

/* ---------------- schermata iniziale ---------------- */

const STARTERS = [
  ["Spiegami questo progetto", "Spiegami com'è organizzato questo progetto: le cartelle principali, come si avvia e dove sta la logica."],
  ["Trova e sistema un bug", "Guarda gli errori aperti nel progetto con Diagnostics e sistema il primo che trovi."],
  ["Scrivi un test", "Scrivi un test per il file che ho aperto nell'editor, seguendo lo stile dei test già presenti."],
  ["Fai una revisione", "Fai una revisione delle modifiche non ancora committate e dimmi cosa non va."],
];

function hello() {
  const box = node("div", "hello");
  box.innerHTML =
    "<h2>Quadra Code</h2>" +
    "<p>Chiedi in italiano. Leggo il progetto, applico le modifiche e lancio i comandi — " +
    "chiedendoti il permesso prima di toccare qualcosa.</p>" +
    '<div class="grid"></div>' +
    '<p class="keys"><kbd>Invio</kbd> manda · <kbd>Shift</kbd>+<kbd>Invio</kbd> va a capo · ' +
    "<kbd>@</kbd> allega un file · <kbd>/</kbd> comandi · <kbd>Esc</kbd> ferma</p>";

  const grid = box.querySelector(".grid");
  for (const [title, text] of STARTERS) {
    const card = node("button", "card");
    card.innerHTML = "<b>" + escapeHtml(title) + "</b>";
    card.onclick = () => {
      el.input.value = text;
      el.input.focus();
      resize();
    };
    grid.append(card);
  }

  el.log.append(box);
}

/* ---------------- messaggi ---------------- */

function addUser(text) {
  clearHello();
  const turn = node("div", "turn");
  turn.append(node("div", "user", text));
  el.log.append(turn);
  scrollDown(true);
}

function startText() {
  clearHello();
  const block = node("div", "turn assistant");
  block.dataset.raw = "";
  block.innerHTML = '<span class="caret"></span>';
  el.log.append(block);
  state.stream = block;
  scrollDown();
}

function pushText(text) {
  if (!state.stream) startText();
  const block = state.stream;
  block.dataset.raw += text;
  block.innerHTML = markdown(block.dataset.raw) + '<span class="caret"></span>';
  scrollDown();
}

function replaceText(text) {
  if (!state.stream) return;
  state.stream.dataset.raw = text;
  state.stream.innerHTML = markdown(text) + '<span class="caret"></span>';
}

function endText(text) {
  const block = state.stream;
  state.stream = null;
  if (!block) return;

  const raw = text !== undefined && text !== "" ? text : block.dataset.raw;
  if (!String(raw).trim()) {
    block.remove();
    return;
  }
  block.innerHTML = markdown(raw);
  wireCode(block);
  scrollDown();
}

function wireCode(scope) {
  for (const button of scope.querySelectorAll("pre .copy")) {
    button.onclick = () => {
      const code = button.parentElement.querySelector("code");
      navigator.clipboard.writeText(code.textContent);
      button.textContent = "copiato";
      setTimeout(() => (button.textContent = "copia"), 1200);
    };
  }
}

function addNote(text, bad) {
  clearHello();
  el.log.append(node("div", "note" + (bad ? " bad" : ""), text));
  scrollDown();
}

/* ---------------- tool ---------------- */

const LABELS = {
  Read: "Legge",
  Write: "Scrive",
  Edit: "Modifica",
  Glob: "Cerca file",
  Grep: "Cerca",
  Bash: "Esegue",
  BashOutput: "Legge output",
  KillShell: "Ferma",
  TodoWrite: "Lista",
  Diagnostics: "Controlla",
  NotebookEdit: "Notebook",
  WebFetch: "Scarica",
  Task: "Sotto-agente",
};

function toolStart(event) {
  clearHello();
  endText();

  const row = node("div", "tool running");
  const head = node("button", "tool-head");
  head.innerHTML =
    '<span class="name">' +
    escapeHtml(LABELS[event.name] || event.name) +
    '</span><span class="arg"></span><span class="badge"></span>';
  head.querySelector(".arg").textContent = event.summary || "";
  head.onclick = () => row.classList.toggle("open");

  const body = node("div", "tool-body");
  row.append(head, body);
  el.log.append(row);
  state.tools.set(event.id, row);
  if (event.name === "Bash") state.lastBash = row;

  scrollDown();
  return row;
}

function toolEnd(event) {
  const row = state.tools.get(event.id);
  if (!row) return;

  row.classList.remove("running");
  const badge = row.querySelector(".badge");
  const body = row.querySelector(".tool-body");
  body.textContent = "";

  if (event.error) {
    row.classList.add("bad", "open");
    badge.textContent = "errore";
    body.append(node("div", "out", event.error));
    scrollDown();
    return;
  }

  if (!event.ok) row.classList.add("bad");
  paint(body, badge, event.ui, row);
  scrollDown();
}

/** Disegna il corpo di una riga di tool a seconda di cosa ha prodotto. */
function paint(body, badge, ui, row) {
  if (!ui) {
    badge.textContent = "fatto";
    return;
  }

  if (ui.kind === "read") {
    badge.textContent = ui.lines + " righe";
    const open = node("div", "out");
    const link = node("span", "link", "apri " + ui.file);
    link.dataset.file = ui.absolute;
    open.append(link);
    body.append(open);
    return;
  }

  if (ui.kind === "edit" || ui.kind === "write") {
    if (ui.noop) {
      badge.textContent = "nessuna modifica";
      return;
    }
    badge.innerHTML =
      (ui.created ? '<span class="plus">nuovo</span> ' : "") +
      '<span class="plus">+' +
      (ui.stat?.added ?? 0) +
      '</span> <span class="minus">-' +
      (ui.stat?.removed ?? 0) +
      "</span>" +
      (ui.dirty ? " · non salvato" : "");

    if (ui.diff?.length > 0) body.append(diffView(ui.diff));

    const actions = node("div", "ask-actions");
    const openFile = node("button", "chip", "Apri il file");
    openFile.onclick = () => api.postMessage({ type: "openFile", file: ui.absolute });
    const openDiff = node("button", "chip", "Confronta con il salvato");
    openDiff.onclick = () => api.postMessage({ type: "openDiff", file: ui.absolute });
    actions.append(openFile, openDiff);
    body.append(actions);

    row.classList.add("open");
    return;
  }

  if (ui.kind === "bash") {
    badge.textContent = ui.background
      ? "in background · " + ui.id
      : ui.timedOut
        ? "interrotto"
        : "uscita " + (ui.code ?? 0);
    if (ui.output) body.append(node("pre", null, ui.output));
    if (ui.code !== 0 && ui.output) row.classList.add("open");
    return;
  }

  if (ui.kind === "list" || ui.kind === "search") {
    badge.textContent = ui.count + " " + (ui.unit || "risultati");
    if (ui.items?.length > 0) {
      const list = node("ul", "items");
      for (const item of ui.items) list.append(node("li", null, item));
      body.append(list);
    }
    return;
  }

  if (ui.kind === "diagnostics") {
    badge.textContent = ui.count === 0 ? "tutto pulito" : ui.count + " problemi";
    if (ui.items?.length > 0) {
      const list = node("ul", "items");
      for (const item of ui.items) {
        list.append(node("li", null, item.file + ":" + item.line + " " + item.message));
      }
      body.append(list);
      if (ui.count > 0) row.classList.add("open");
    }
    return;
  }

  if (ui.kind === "todos") {
    badge.textContent = ui.todos.length + " passi";
    return;
  }

  if (ui.kind === "task") {
    badge.textContent = "concluso";
    body.append(node("div", "out", ui.answer));
    return;
  }

  if (ui.kind === "fetch") {
    badge.textContent = Math.round(ui.chars / 1000) + "k caratteri";
    return;
  }

  if (ui.kind === "note") {
    badge.textContent = ui.text;
    return;
  }

  badge.textContent = "fatto";
}

function diffView(rows) {
  const box = node("div", "diff");

  for (const row of rows) {
    if (row.kind === "skip") {
      box.append(node("div", "skip", "⋯ " + row.count + " righe"));
      continue;
    }

    const line = node("div", "row " + (row.kind === "add" ? "add" : row.kind === "del" ? "del" : ""));
    line.append(
      node("span", "no", String(row.kind === "add" ? row.after : row.before ?? "")),
      node("span", "sign", row.kind === "add" ? "+" : row.kind === "del" ? "−" : " "),
      node("span", "txt", row.text),
    );
    box.append(line);
  }

  return box;
}

/* ---------------- lista di lavoro ---------------- */

let todosBox = null;

function paintTodos(todos) {
  if (!todos || todos.length === 0) {
    todosBox?.remove();
    todosBox = null;
    return;
  }

  clearHello();
  endText();

  const box = node("ul", "todos");
  for (const todo of todos) {
    const done = todo.status === "completed";
    const now = todo.status === "in_progress";
    const item = node("li", done ? "done" : now ? "now" : "");
    item.append(
      node("span", "mark", done ? "✓" : now ? "▸" : "○"),
      node("span", null, now ? todo.activeForm || todo.content : todo.content),
    );
    box.append(item);
  }

  if (todosBox && todosBox.parentElement) {
    todosBox.replaceWith(box);
  } else {
    el.log.append(box);
  }
  todosBox = box;
  scrollDown();
}

/* ---------------- permessi ---------------- */

function askPermission(request) {
  clearHello();
  endText();

  const card = node("div", "ask" + (request.danger ? " danger" : ""));

  const head = node("div", "ask-head");
  head.innerHTML =
    "<strong>" +
    escapeHtml(request.title || request.name) +
    "</strong>" +
    (request.danger ? " — attenzione, non si torna indietro" : "");
  head.append(node("span", "what", request.summary || request.name));
  card.append(head);

  const preview = request.preview;
  if (preview?.diff?.length > 0) card.append(diffView(preview.diff));
  if (preview?.stat) {
    const stat = node("div", "ask-head");
    stat.innerHTML =
      '<span class="what"><span class="plus">+' +
      preview.stat.added +
      '</span> <span class="minus">-' +
      preview.stat.removed +
      "</span>" +
      (preview.created ? " · file nuovo" : "") +
      "</span>";
    card.append(stat);
  }
  if (request.name === "Bash") {
    card.append(node("pre", null, String(request.args?.command ?? "")));
  }

  const note = node("div", "ask-note");
  const input = document.createElement("input");
  input.placeholder = "Se rifiuti, spiega cosa fare invece (opzionale)";
  note.append(input);

  const actions = node("div", "ask-actions");
  const allow = node("button", "primary", "Consenti");
  const always = node("button", "chip", "Consenti sempre");
  always.title = "Salva la regola " + request.rule;
  const deny = node("button", "chip grow", "Rifiuta");

  const answer = (choice) => {
    api.postMessage({
      type: "permission",
      id: request.id,
      choice,
      feedback: input.value.trim(),
      rule: request.rule,
    });
    card.querySelectorAll("button, input").forEach((element) => (element.disabled = true));
    const outcome = node(
      "div",
      "ask-head",
      choice === "deny" ? "Rifiutato." : choice === "always" ? "Consentito sempre." : "Consentito.",
    );
    actions.replaceWith(outcome);
    note.remove();
  };

  allow.onclick = () => answer("allow");
  always.onclick = () => answer("always");
  deny.onclick = () => answer("deny");

  actions.append(allow, always, deny);
  card.append(note, actions);
  el.log.append(card);

  scrollDown(true);
  allow.focus();
}

/* ---------------- riepilogo di fine turno ---------------- */

function recap(event) {
  const files = event.touched ?? [];
  if (files.length === 0 && !event.aborted) return;

  const box = node("div", "recap");
  if (event.aborted) box.append(node("span", null, "Interrotto."));
  if (files.length > 0) {
    box.append(node("span", null, files.length === 1 ? "1 file toccato:" : files.length + " file toccati:"));
    for (const file of files.slice(0, 8)) {
      const chip = node("span", "file", file);
      chip.dataset.file = file;
      box.append(chip);
    }
    const undo = node("span", "link", "annulla il turno");
    undo.onclick = () => api.postMessage({ type: "undo" });
    box.append(undo);
  }

  el.log.append(box);
  scrollDown();
}

/* ---------------- composer ---------------- */

function resize() {
  el.input.style.height = "auto";
  el.input.style.height = Math.min(el.input.scrollHeight, 220) + "px";
}

function submit() {
  const text = el.input.value.trim();
  if (!text || state.busy) return;

  el.input.value = "";
  resize();
  hideSuggest();
  api.postMessage({ type: "send", text });
}

el.input.addEventListener("input", () => {
  resize();
  updateSuggest();
});

el.input.addEventListener("keydown", (event) => {
  if (suggestOpen()) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      moveSuggest(event.key === "ArrowDown" ? 1 : -1);
      return;
    }
    if (event.key === "Enter" || event.key === "Tab") {
      event.preventDefault();
      takeSuggest();
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      hideSuggest();
      return;
    }
  }

  if (event.key === "Enter" && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
    event.preventDefault();
    submit();
    return;
  }

  if (event.key === "Escape" && state.busy) {
    event.preventDefault();
    api.postMessage({ type: "abort" });
  }
});

el.send.onclick = submit;
el.stop.onclick = () => api.postMessage({ type: "abort" });
el.fresh.onclick = () => api.postMessage({ type: "newSession" });
el.undo.onclick = () => api.postMessage({ type: "undo" });
el.model.onclick = () => api.postMessage({ type: "pickModel" });
el.mode.onclick = () => api.postMessage({ type: "pickMode" });
el.history.onclick = () => api.postMessage({ type: "sessions" });
el.sheetClose.onclick = () => (el.sheet.hidden = true);

/* ---------------- suggerimenti @ e / ---------------- */

let suggestions = [];
let suggestIndex = 0;
let suggestKind = "";

function suggestOpen() {
  return !el.suggest.hidden && suggestions.length > 0;
}

function hideSuggest() {
  el.suggest.hidden = true;
  el.suggest.textContent = "";
  suggestions = [];
}

/** Il pezzo di testo prima del cursore che sta scrivendo l'utente. */
function token() {
  const value = el.input.value.slice(0, el.input.selectionStart);

  const at = /(^|\s)@([^\s@]*)$/.exec(value);
  if (at) return { kind: "file", query: at[2], start: value.length - at[2].length - 1 };

  const slash = /^\/([a-z-]*)$/.exec(value);
  if (slash) return { kind: "command", query: slash[1], start: 0 };

  return null;
}

function updateSuggest() {
  const found = token();
  if (!found) return hideSuggest();

  suggestKind = found.kind;
  const query = found.query.toLowerCase();

  if (found.kind === "file") {
    suggestions = state.files
      .filter((file) => file.toLowerCase().includes(query))
      .slice(0, 40)
      .map((file) => ({ label: file.split("/").pop(), sub: file, insert: "@" + file + " " }));
  } else {
    suggestions = state.commands
      .filter((command) => command.name.startsWith(query))
      .map((command) => ({
        label: "/" + command.name,
        sub: command.detail,
        insert: "/" + command.name + (command.args ? " " : ""),
      }));
  }

  if (suggestions.length === 0) return hideSuggest();

  suggestIndex = 0;
  el.suggest.textContent = "";
  suggestions.forEach((item, index) => {
    const row = node("div", "row" + (index === 0 ? " on" : ""));
    row.append(node("span", null, item.label), node("span", "sub", item.sub || ""));
    row.onmousedown = (event) => {
      event.preventDefault();
      suggestIndex = index;
      takeSuggest();
    };
    el.suggest.append(row);
  });
  el.suggest.hidden = false;
}

function moveSuggest(step) {
  const rows = [...el.suggest.children];
  rows[suggestIndex]?.classList.remove("on");
  suggestIndex = (suggestIndex + step + rows.length) % rows.length;
  rows[suggestIndex]?.classList.add("on");
  rows[suggestIndex]?.scrollIntoView({ block: "nearest" });
}

function takeSuggest() {
  const found = token();
  const choice = suggestions[suggestIndex];
  if (!found || !choice) return hideSuggest();

  const before = el.input.value.slice(0, found.start);
  const after = el.input.value.slice(el.input.selectionStart);
  el.input.value = before + choice.insert + after;
  const caret = (before + choice.insert).length;
  el.input.setSelectionRange(caret, caret);

  hideSuggest();
  resize();
  el.input.focus();
  void suggestKind;
}

/* ---------------- clic sui percorsi ---------------- */

el.log.addEventListener("click", (event) => {
  const link = event.target.closest(".link[data-file], .file[data-file]");
  if (!link) return;
  api.postMessage({
    type: "openFile",
    file: link.dataset.file,
    line: Number(link.dataset.line) || 0,
  });
});

/* ---------------- cronologia sessioni ---------------- */

function paintSessions(list) {
  el.sheetList.textContent = "";

  if (list.length === 0) {
    el.sheetList.append(node("div", "empty", "Nessuna sessione salvata."));
  }

  for (const item of list) {
    const row = node("div", "row");
    row.append(
      node("span", null, item.title),
      node("span", "when", when(item.updatedAt) + " · " + item.messages + " msg"),
    );
    row.onclick = () => {
      el.sheet.hidden = true;
      api.postMessage({ type: "load", id: item.id });
    };
    el.sheetList.append(row);
  }

  el.sheet.hidden = false;
}

function when(time) {
  const minutes = Math.round((Date.now() - time) / 60000);
  if (minutes < 1) return "adesso";
  if (minutes < 60) return minutes + " min";
  const hours = Math.round(minutes / 60);
  if (hours < 24) return hours + " h";
  return Math.round(hours / 24) + " g";
}

/* ---------------- ricostruzione della timeline ---------------- */

function restore(timeline, todos) {
  el.log.textContent = "";
  state.tools.clear();
  todosBox = null;

  if (!timeline || timeline.length === 0) {
    hello();
    return;
  }

  for (const event of timeline) {
    if (event.type === "user") {
      addUser(event.text);
    } else if (event.type === "assistant") {
      startText();
      endText(event.text);
    } else if (event.type === "tool") {
      const id = "old_" + state.tools.size;
      toolStart({ id, name: event.name, summary: event.summary });
      toolEnd({ id, ok: event.ok, ui: event.ui, error: event.error });
    }
  }

  paintTodos(todos);
  scrollDown(true);
}

/* ---------------- ponte con l'estensione ---------------- */

function setBusy(value) {
  state.busy = value;
  el.brand.classList.toggle("busy", value);
  el.stop.hidden = !value;
  el.send.hidden = value;
  el.input.placeholder = value
    ? "Sto lavorando… Esc per fermare"
    : "Chiedi qualcosa. @ per un file, / per un comando";
}

function setConfig(config) {
  if (config.model !== undefined) {
    state.model = config.model;
    el.model.textContent = config.model || "scegli un modello";
  }
  if (config.mode !== undefined) {
    state.mode = config.mode;
    const found = (config.modes || state.modes).find((mode) => mode.id === config.mode);
    el.mode.textContent = found ? found.label : config.mode;
  }
  if (config.modes) state.modes = config.modes;
  if (config.files) state.files = config.files;
  if (config.commands) state.commands = config.commands;
  if (config.usage) {
    el.usage.textContent = config.usage.prompt
      ? Math.round(config.usage.prompt / 1000) + "k contesto"
      : "";
  }
}

window.addEventListener("message", (event) => {
  const message = event.data;

  switch (message.type) {
    case "init":
      setConfig(message.state);
      restore(message.state.timeline, message.state.todos);
      setBusy(false);
      break;

    case "config":
      setConfig(message.state);
      break;

    case "restore":
      restore(message.timeline, message.todos);
      break;

    case "sessions":
      paintSessions(message.sessions);
      break;

    case "busy":
      setBusy(message.value);
      break;

    case "user":
      addUser(message.text);
      break;

    case "text-start":
      break;

    case "text-delta":
      pushText(message.text);
      break;

    case "text-replace":
      replaceText(message.text);
      break;

    case "text-end":
      endText(message.text);
      break;

    case "thinking":
      break;

    case "tool-start":
      toolStart(message);
      break;

    case "tool-end":
      toolEnd(message);
      break;

    case "bash-output":
      if (state.lastBash) {
        const body = state.lastBash.querySelector(".tool-body");
        let pre = body.querySelector("pre");
        if (!pre) {
          pre = node("pre");
          body.append(pre);
          state.lastBash.classList.add("open");
        }
        pre.textContent += message.text;
        pre.scrollTop = pre.scrollHeight;
        scrollDown();
      }
      break;

    case "ask":
      askPermission(message.request);
      break;

    case "todos":
      paintTodos(message.todos);
      break;

    case "note":
      addNote(message.text, false);
      break;

    case "compacted":
      addNote("Sessione riassunta per far spazio nel contesto.", false);
      break;

    case "error":
      endText();
      addNote(message.message, true);
      break;

    case "done":
      endText();
      recap(message);
      setBusy(false);
      setConfig({ usage: message.usage });
      break;

    case "insert":
      el.input.value = (el.input.value + " " + message.text).trim() + " ";
      el.input.focus();
      resize();
      break;

    case "focus":
      el.input.focus();
      break;
  }
});

api.postMessage({ type: "ready" });
