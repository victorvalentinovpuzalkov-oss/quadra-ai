/**
 * Il giro dell'agente: chiedi al modello, esegui i tool che chiede, torna a
 * chiedere, finché non ha finito.
 *
 * Due strade per le chiamate a funzione, perché i modelli locali sono disuguali:
 * quelli che Ollama dichiara capaci di `tools` le ricevono come funzioni vere,
 * gli altri le scrivono in un blocco di codice che parsiamo noi. Il resto del
 * file — permessi, diff, annulla, riassunto — è identico nei due casi.
 */
const vscode = require("vscode");

const ollama = require("./ollama");
const tools = require("./tools");
const permissions = require("./permissions");
const prompt = require("./prompt");
const files = require("./files");
const syntax = require("./calls");

/** Quanti giri di tool prima di fermarsi: un modello piccolo può avvitarsi. */
const MAX_STEPS = 40;

/** Segnale di annullamento minimale, condiviso con shell e fetch. */
class Signal {
  constructor() {
    this.aborted = false;
    this.listeners = new Set();
  }

  abort() {
    if (this.aborted) return;
    this.aborted = true;
    for (const listener of [...this.listeners]) {
      try {
        listener();
      } catch {
        /* un ascoltatore rotto non ferma gli altri */
      }
    }
  }

  /** Torna la funzione per smettere di ascoltare. */
  onAbort(listener) {
    if (this.aborted) {
      listener();
      return () => {};
    }
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

/** Recinti che contengono di sicuro una chiamata e non vanno mostrati. */
const HIDDEN_FENCES = new Set([
  "quadra-tool",
  "quadra_tool",
  "quadratool",
  "quadra",
  "tool",
  "tools",
  "tool_call",
  "tool_calls",
  "toolcall",
  "tool_code",
  "toolcode",
  "function_call",
  "functioncall",
]);

/**
 * Recinti che potrebbero esserlo: il contenuto si decide alla chiusura, perché
 * `json` è anche il modo normale di mostrare un file di configurazione.
 */
const MAYBE_FENCES = new Set(["json", "jsonc", "json5"]);

const OPEN_TAG = "<tool_call>";
const CLOSE_TAG = "</tool_call>";

/**
 * Filtro incrementale sul testo del modello.
 *
 * Serve nel protocollo testuale: i blocchi `quadra-tool` sono chiamate, non
 * roba da mostrare, e vanno tolti mentre arrivano — non dopo, o l'utente vede
 * lampeggiare il JSON.
 *
 * Il formato giusto lo chiediamo nel prompt, ma metà dei modelli locali usa
 * quello imparato altrove — `<tool_call>`, un recinto `json`, `tool_code` —
 * quindi qui li riconosciamo tutti. Riconoscerli mentre arrivano, e non solo
 * alla fine, è anche quello che ci permette di fermare la generazione appena la
 * chiamata è completa, prima che il modello si inventi il risultato.
 */
class TextGate {
  constructor() {
    this.state = "text";
    this.buffer = "";
    this.fence = "";
    this.block = "";
    this.calls = [];
  }

  /** Torna il testo da mostrare per questo pezzo di stream. */
  push(chunk) {
    this.buffer += chunk;
    let visible = "";

    for (;;) {
      if (this.state === "text") {
        const at = opening(this.buffer);
        if (!at) {
          // Trattiene la coda: potrebbe essere l'inizio di un recinto spezzato.
          const keep = tailLength(this.buffer, "```", OPEN_TAG);
          visible += this.buffer.slice(0, this.buffer.length - keep);
          this.buffer = this.buffer.slice(this.buffer.length - keep);
          break;
        }
        visible += this.buffer.slice(0, at.index);
        this.buffer = this.buffer.slice(at.index + at.length);
        if (at.kind === "fence") {
          this.state = "fence";
          this.fence = "";
        } else {
          this.state = "tagged";
          this.block = "";
        }
        continue;
      }

      if (this.state === "fence") {
        const at = this.buffer.indexOf("\n");
        if (at === -1) {
          this.fence += this.buffer;
          this.buffer = "";
          break;
        }
        this.fence += this.buffer.slice(0, at);
        this.buffer = this.buffer.slice(at + 1);

        const language = this.fence.trim().toLowerCase();
        if (HIDDEN_FENCES.has(language)) {
          this.state = "block";
          this.block = "";
        } else if (MAYBE_FENCES.has(language)) {
          this.state = "maybe";
          this.block = "";
        } else {
          // Recinto normale: torna a galla come l'ha scritto il modello.
          visible += "```" + this.fence + "\n";
          this.state = "code";
        }
        continue;
      }

      if (this.state === "code") {
        const at = this.buffer.indexOf("```");
        if (at === -1) {
          const keep = tailLength(this.buffer, "```");
          visible += this.buffer.slice(0, this.buffer.length - keep);
          this.buffer = this.buffer.slice(this.buffer.length - keep);
          break;
        }
        visible += this.buffer.slice(0, at) + "```";
        this.buffer = this.buffer.slice(at + 3);
        this.state = "text";
        continue;
      }

      if (this.state === "tagged") {
        const at = this.buffer.toLowerCase().indexOf(CLOSE_TAG);
        if (at === -1) {
          const keep = tailLength(this.buffer, CLOSE_TAG);
          this.block += this.buffer.slice(0, this.buffer.length - keep);
          this.buffer = this.buffer.slice(this.buffer.length - keep);
          break;
        }
        this.block += this.buffer.slice(0, at);
        this.buffer = this.buffer.slice(at + CLOSE_TAG.length);
        this.collect(this.block);
        this.state = "text";
        this.block = "";
        continue;
      }

      // "block" e "maybe": stiamo raccogliendo quello che sta dentro il recinto.
      const at = this.buffer.indexOf("```");
      if (at === -1) {
        // Anche qui la coda va trattenuta, o un recinto che arriva un carattere
        // per volta finisce dentro il blocco e la chiamata non si chiude più.
        const keep = tailLength(this.buffer, "```");
        this.block += this.buffer.slice(0, this.buffer.length - keep);
        this.buffer = this.buffer.slice(this.buffer.length - keep);
        break;
      }
      this.block += this.buffer.slice(0, at);
      this.buffer = this.buffer.slice(at + 3);
      if (this.state === "block") {
        this.collect(this.block);
      } else if (!this.collect(this.block, { strict: true })) {
        // Era davvero JSON da leggere: si mostra come l'ha scritto il modello.
        visible += "```" + this.fence + "\n" + this.block + "```";
      }
      this.state = "text";
      this.block = "";
    }

    return visible;
  }

  /** Chiude lo stream: quello che resta nel buffer va mostrato. */
  flush() {
    let rest = "";

    if (this.state === "block" || this.state === "tagged") {
      if (this.block.trim()) this.collect(this.block);
    } else if (this.state === "maybe") {
      if (!this.collect(this.block, { strict: true })) {
        rest = "```" + this.fence + "\n" + this.block;
      }
    } else {
      rest = this.buffer;
    }

    this.buffer = "";
    this.block = "";
    return rest;
  }

  /** Torna vero se il blocco conteneva almeno una chiamata. */
  collect(text, { strict = false } = {}) {
    const found = syntax.fromBlock(text, { strict });
    for (const call of found) this.calls.push(call);
    return found.length > 0;
  }
}

/** Il primo punto in cui il testo smette di essere testo: recinto o tag. */
function opening(text) {
  const fence = text.indexOf("```");
  const tag = text.toLowerCase().indexOf(OPEN_TAG);

  if (fence === -1 && tag === -1) return null;
  if (tag === -1 || (fence !== -1 && fence < tag)) {
    return { index: fence, length: 3, kind: "fence" };
  }
  return { index: tag, length: OPEN_TAG.length, kind: "tag" };
}

/** Quanti caratteri finali trattenere per non spezzare un segnale a metà. */
function tailLength(text, ...markers) {
  let keep = 0;

  for (const marker of markers) {
    const most = Math.min(marker.length - 1, text.length);
    for (let n = most; n > keep; n--) {
      if (text.slice(-n).toLowerCase() === marker.slice(0, n).toLowerCase()) {
        keep = n;
        break;
      }
    }
  }

  return keep;
}

/**
 * Legge una chiamata da un blocco di testo. Le forme che i modelli locali
 * producono davvero stanno in `calls.js`: qui resta solo la comodità di
 * chiederne una sola.
 */
function parseCall(text) {
  return syntax.fromBlock(text)[0] ?? null;
}

/**
 * Nome e parametri riportati ai nostri: `read_file` diventa `Read`, `path`
 * diventa `file_path`. Vale anche per le funzioni native, perché un modello
 * piccolo sbaglia i nomi anche quando gli passiamo lo schema.
 */
function understood(call) {
  const name = syntax.resolveName(call.name) || call.name;
  return { ...call, name, args: syntax.normalizeArgs(name, call.args) };
}

/* ---------------- il runner ---------------- */

class Runner {
  /**
   * `emit` manda eventi alla chat, `ask` chiede un permesso e torna una
   * promessa con la risposta dell'utente.
   */
  constructor(options) {
    this.host = options.host;
    this.session = options.session;
    this.emit = options.emit;
    this.ask = options.ask;
    this.config = options.config;

    this.signal = null;
    this.running = false;
    /** Modelli che Ollama ha rifiutato con le funzioni: passano dal testo. */
    this.textOnly = new Set();
  }

  get model() {
    return this.config().model;
  }

  get mode() {
    return permissions.mode(this.config().mode);
  }

  abort() {
    this.signal?.abort();
  }

  /** Contesto passato ai tool. */
  context() {
    const session = this.session;

    return {
      session,
      signal: this.signal,
      cwd: () => session.cwd,
      setCwd: (next) => {
        session.cwd = next;
      },
      shellKind: () => this.config().shell,
      stream: (event) => this.emit(event),
      run: (userPrompt, options) => this.subagent(userPrompt, options),
    };
  }

  /** Il modello sa usare le funzioni native? */
  async native(model) {
    if (this.textOnly.has(model)) return false;
    const caps = await ollama.capabilities(this.host, model);
    // Ollama vecchio non elenca le capabilities: proviamo con le funzioni e,
    // se si lamenta, ricadiamo sul testo una volta per sempre.
    if (caps.size === 0) return true;
    return caps.has("tools");
  }

  /* ---------------- il turno ---------------- */

  /**
   * Un turno completo: dal messaggio dell'utente fino alla risposta finale,
   * passando per tutti i tool che servono.
   */
  async send(text, { active } = {}) {
    if (this.running) {
      this.emit({ type: "error", message: "Sto già lavorando: ferma il turno prima." });
      return;
    }

    const model = this.model;
    if (!model) {
      this.emit({ type: "error", message: "Nessun modello scelto." });
      return;
    }

    this.running = true;
    this.signal = new Signal();

    const session = this.session;
    if (!session.title) session.title = require("./session").titleFrom(text);
    session.model = model;
    session.beginTurn(text);

    const native = await this.native(model);

    // Il prompt di sistema si ricostruisce a ogni turno: file aperto,
    // selezione e istruzioni del progetto possono essere cambiati.
    const system = await prompt.build({
      native,
      mode: this.mode,
      cwd: session.cwd,
      active,
      unrestricted: this.config().unrestricted,
      extra: this.config().instructions,
    });

    session.push({ role: "user", content: text });
    session.record({ type: "user", text, at: Date.now() });
    this.emit({ type: "user", text });

    try {
      await this.walk(system, native, model);
    } catch (err) {
      this.emit({ type: "error", message: String(err?.message ?? err) });
    } finally {
      this.running = false;
      const aborted = this.signal.aborted;
      this.signal = null;
      session.usage.turns += 1;
      await session.save();
      this.emit({
        type: "done",
        aborted,
        usage: session.usage,
        touched: session.touched(),
      });
    }
  }

  /** I giri di conversazione con il modello, uno per ogni tornata di tool. */
  async walk(system, native, model) {
    const session = this.session;
    /** Quante volte abbiamo dovuto richiamare il modello all'ordine. */
    let nudges = 0;
    let usedTools = false;

    for (let step = 0; step < MAX_STEPS; step++) {
      if (this.signal.aborted) return;

      const messages = [
        { role: "system", content: system },
        // Ai modelli senza funzioni native mostriamo com'è fatto un turno giusto.
        ...(native ? [] : prompt.PRIMER),
        ...session.messages,
      ];
      const gate = new TextGate();
      let shown = "";

      /**
       * Nel protocollo testuale la generazione si taglia appena la chiamata è
       * completa: lasciato correre, un modello piccolo si scrive da solo il
       * risultato del tool e va avanti a conversare con se stesso.
       */
      const stepSignal = new Signal();
      const unhook = this.signal.onAbort(() => stepSignal.abort());
      let earlyStop = false;

      this.emit({ type: "text-start" });

      const result = await ollama.chat(
        this.host,
        {
          model,
          messages,
          tools: native ? this.schemas() : undefined,
          options: this.options(native),
        },
        {
          onDelta: (chunk) => {
            const visible = native ? chunk : gate.push(chunk);
            if (visible) {
              shown += visible;
              this.emit({ type: "text-delta", text: visible });
            }
            if (!native && !earlyStop && gate.calls.length > 0) {
              earlyStop = true;
              stepSignal.abort();
            }
          },
          onThinking: (chunk) => this.emit({ type: "thinking", text: chunk }),
        },
        stepSignal,
      );

      unhook();

      if (!native) {
        const rest = gate.flush();
        if (rest) {
          shown += rest;
          this.emit({ type: "text-delta", text: rest });
        }
      }

      if (this.signal.aborted) {
        this.close(shown, "interrotto");
        return;
      }

      // Interruzione nostra a chiamata completa: è un successo, non un errore.
      if (result.aborted && !earlyStop) {
        this.close(shown, "interrotto");
        return;
      }

      // Il modello non conosce le funzioni: si riprova col protocollo testuale.
      if (!result.ok && !earlyStop && native && /tool|function/i.test(result.error ?? "")) {
        this.textOnly.add(model);
        this.emit({
          type: "note",
          text: model + " non supporta le funzioni native: passo al protocollo testuale.",
        });
        await this.walk(
          await prompt.build({
            native: false,
            mode: this.mode,
            cwd: session.cwd,
            unrestricted: this.config().unrestricted,
            extra: this.config().instructions,
          }),
          false,
          model,
        );
        return;
      }

      if (!result.ok && !earlyStop) {
        this.emit({ type: "error", message: result.error || "Ollama non ha risposto." });
        return;
      }

      session.usage.prompt = result.usage.prompt || session.usage.prompt;
      session.usage.completion += result.usage.completion || 0;

      // Le chiamate: native da Ollama, altrimenti dai blocchi nel testo.
      let calls = native ? result.toolCalls : gate.calls;

      if (calls.length === 0 && !native) {
        const salvaged = syntax.salvage(result.content);
        if (salvaged.length > 0) {
          calls = salvaged;
          shown = syntax.strip(shown);
          this.emit({ type: "text-replace", text: shown });
        }
      }

      calls = calls.map(understood);

      if (calls.length === 0) {
        // Il caso brutto: il modello descrive una modifica invece di applicarla.
        // Un richiamo lo recupera; due sarebbero solo testardaggine.
        if (!usedTools && nudges < 2 && pretending(result.content)) {
          nudges++;
          this.close(shown, "");
          session.push({ role: "assistant", content: result.content });
          session.push({ role: "user", content: prompt.NUDGE });
          this.emit({
            type: "note",
            text: "Il modello ha scritto il codice invece di applicarlo: gli chiedo di usare i tool.",
          });
          continue;
        }

        this.close(shown || result.content, "");
        session.push({ role: "assistant", content: result.content || shown });
        await this.maybeCompact(model, system);
        return;
      }

      usedTools = true;
      this.close(shown, "");

      // La cronologia deve contenere la richiesta di tool, o al giro dopo il
      // modello non sa di averla fatta.
      if (native) {
        session.push({
          role: "assistant",
          content: result.content || "",
          tool_calls: calls.map((call) => ({
            function: { name: call.name, arguments: call.args },
          })),
        });
      } else {
        session.push({ role: "assistant", content: result.content });
      }

      const outcomes = [];
      for (const call of calls) {
        if (this.signal.aborted) break;
        outcomes.push(await this.execute(call, native));
      }

      if (this.signal.aborted) return;

      for (const outcome of outcomes) {
        session.push(outcome.message);
      }

      await this.maybeCompact(model, system);
    }

    this.emit({
      type: "note",
      text:
        "Mi sono fermato dopo " +
        MAX_STEPS +
        " passi per non girare a vuoto. Dimmi come continuare.",
    });
  }

  /** Chiude il blocco di testo in corso nella chat. */
  close(text, reason) {
    const clean = String(text ?? "").trim();
    if (clean) {
      this.session.record({ type: "assistant", text: clean, at: Date.now() });
    }
    this.emit({ type: "text-end", text: clean, reason });
  }

  /* ---------------- esecuzione di un tool ---------------- */

  /**
   * Permesso, esecuzione, risultato. Torna il messaggio da rimettere in
   * cronologia: anche un errore ci va, perché il modello deve poter correggere.
   */
  async execute(call, native) {
    const id = call.id || "call_" + Math.random().toString(36).slice(2, 8);
    const tool = tools.get(call.name);

    if (!tool) {
      const known = tools.ALL.map((t) => t.name).join(", ");
      return this.result(
        id,
        call,
        native,
        false,
        "Il tool " + call.name + " non esiste. Quelli disponibili sono: " + known + ".",
      );
    }

    const summary = tools.summarize(call.name, call.args);
    this.emit({ type: "tool-start", id, name: call.name, summary, args: call.args });

    const verdict = permissions.decide(call.name, call.args, {
      mode: this.mode,
      allow: this.config().allow,
      deny: this.config().deny,
    });

    if (verdict.verdict === "deny") {
      this.emit({ type: "tool-end", id, ok: false, error: verdict.reason });
      return this.result(id, call, native, false, "Rifiutato: " + verdict.reason + ".");
    }

    if (verdict.verdict === "ask") {
      const answer = await this.requestPermission(id, call, tool, summary, verdict);
      if (!answer.allowed) {
        this.emit({ type: "tool-end", id, ok: false, error: "negato dall'utente" });
        return this.result(
          id,
          call,
          native,
          false,
          answer.feedback
            ? "L'utente ha negato l'operazione e ha detto: " + answer.feedback
            : "L'utente ha negato l'operazione. Fermati e chiedi come procedere.",
        );
      }
      if (answer.args) call.args = answer.args;
    }

    try {
      const output = await tool.run(call.args, this.context());
      const extra = tool.mutates ? await lintNote(call.args) : "";

      this.emit({
        type: "tool-end",
        id,
        ok: !output.failed,
        ui: output.ui,
        name: call.name,
      });

      if (output.ui?.kind === "todos") {
        this.emit({ type: "todos", todos: output.ui.todos });
      }

      this.session.record({
        type: "tool",
        name: call.name,
        summary,
        ok: !output.failed,
        ui: output.ui,
        at: Date.now(),
      });

      return this.result(id, call, native, true, output.llm + extra);
    } catch (err) {
      const message = err?.expected
        ? String(err.message)
        : "Errore imprevisto: " + String(err?.message ?? err);

      this.emit({ type: "tool-end", id, ok: false, error: message, name: call.name });
      this.session.record({
        type: "tool",
        name: call.name,
        summary,
        ok: false,
        error: message,
        at: Date.now(),
      });

      return this.result(id, call, native, false, message);
    }
  }

  /** Mostra la richiesta di permesso e aspetta il clic. */
  async requestPermission(id, call, tool, summary, verdict) {
    let preview;
    if (tool.preview) {
      try {
        preview = await tool.preview(call.args);
      } catch {
        /* l'anteprima è un lusso: se salta, si chiede comunque */
      }
    }

    return this.ask({
      id,
      name: call.name,
      title: tool.title,
      summary,
      args: call.args,
      preview,
      rule: verdict.rule,
      danger: Boolean(verdict.danger),
      reason: verdict.reason,
    });
  }

  /** Confeziona il risultato nel formato che il modello si aspetta. */
  result(id, call, native, ok, text) {
    const body = ok ? text : "ERRORE: " + text;

    if (native) {
      return {
        ok,
        message: { role: "tool", tool_name: call.name, content: body },
      };
    }

    return {
      ok,
      message: {
        role: "user",
        content: "Risultato di " + call.name + ":\n" + body,
      },
    };
  }

  /* ---------------- contorno ---------------- */

  schemas() {
    const mode = this.mode;
    const names = tools.ALL.map((tool) => tool.name).filter((name) => {
      // In modalità Piano non ha senso offrire i tool che verrebbero rifiutati.
      if (mode !== "plan") return true;
      return !permissions.WRITES.has(name) && name !== "Bash" && name !== "KillShell";
    });

    return tools.schemas(names);
  }

  options(native = true) {
    const config = this.config();

    return {
      temperature: config.temperature,
      num_ctx: config.context || undefined,
      // Senza funzioni native il modello è tentato di scriversi da solo il
      // risultato del tool: `Risultato di` è la nostra intestazione, quindi
      // appena la imita ci fermiamo.
      ...(native ? {} : { stop: ["\nRisultato di ", "\nRisultato di:"] }),
    };
  }

  /**
   * Quando la cronologia si avvicina al limite del contesto la riassumiamo:
   * meglio un riassunto scritto da noi che un troncamento deciso da Ollama.
   */
  async maybeCompact(model, system) {
    const session = this.session;
    if (!session.needsCompaction(this.config().context)) return;

    this.emit({ type: "note", text: "Contesto quasi pieno: riassumo la sessione." });

    const result = await ollama.chat(
      this.host,
      {
        model,
        messages: [
          { role: "system", content: "Sei un archivista tecnico. Riassumi e basta." },
          ...session.messages.slice(-30),
          { role: "user", content: prompt.COMPACT_PROMPT },
        ],
        options: { temperature: 0.2 },
      },
      {},
      this.signal,
    );

    if (result.ok && result.content.trim()) {
      session.compact(result.content.trim());
      this.emit({ type: "compacted", text: result.content.trim() });
    }
    void system;
  }

  /**
   * Sotto-agente per il tool Task: un giro isolato, di sola lettura, che torna
   * solo la sua conclusione. Serve a rovistare in un repo grosso senza
   * riempire la cronologia principale di venti Read.
   */
  async subagent(userPrompt, { model } = {}) {
    const chosen = model || this.model;
    const system =
      (await prompt.build({
        native: await this.native(chosen),
        mode: "plan",
        cwd: this.session.cwd,
        unrestricted: this.config().unrestricted,
      })) +
      "\n\n## Sei un sotto-agente\n\nHai un compito solo e nessuno con cui parlare: " +
      "esplora con Read, Glob, Grep e Bash di sola lettura, poi rispondi con il " +
      "risultato completo in un messaggio. Chi lo legge non vede quello che hai " +
      "guardato, quindi metti nella risposta i percorsi e i numeri di riga che contano.";

    const history = [
      { role: "system", content: system },
      { role: "user", content: userPrompt },
    ];
    const native = await this.native(chosen);
    let answer = "";

    for (let step = 0; step < 12; step++) {
      if (this.signal?.aborted) break;

      const gate = new TextGate();
      const result = await ollama.chat(
        this.host,
        {
          model: chosen,
          messages: history,
          tools: native ? tools.schemas(tools.EXPLORER) : undefined,
          options: this.options(native),
        },
        { onDelta: (chunk) => (native ? null : gate.push(chunk)) },
        this.signal,
      );

      if (!result.ok) return result.error || "Il sotto-agente non ha risposto.";

      if (!native) gate.flush();
      let calls = (native ? result.toolCalls : gate.calls).map(understood);
      if (calls.length === 0 && !native) {
        calls = syntax.salvage(result.content).map(understood);
      }
      answer = result.content || answer;

      if (calls.length === 0) return answer.trim() || "Nessun risultato.";

      history.push(
        native
          ? {
              role: "assistant",
              content: result.content || "",
              tool_calls: calls.map((call) => ({
                function: { name: call.name, arguments: call.args },
              })),
            }
          : { role: "assistant", content: result.content },
      );

      for (const call of calls) {
        const tool = tools.get(call.name);
        if (!tool || !tools.EXPLORER.includes(call.name)) {
          history.push({
            role: native ? "tool" : "user",
            content: "ERRORE: come sotto-agente puoi usare solo " + tools.EXPLORER.join(", ") + ".",
          });
          continue;
        }

        // Il sotto-agente non passa dalla richiesta di permesso — non ha una
        // chat dove chiederlo — quindi la sua Bash resta ai comandi che leggono
        // e non toccano nulla. Senza questo sarebbe la porta di servizio per
        // eseguire qualunque cosa senza che l'utente veda la domanda.
        if (call.name === "Bash") {
          const command = String(call.args?.command ?? "");
          if (!permissions.safeCommand(command) || permissions.dangerous(command)) {
            history.push({
              role: native ? "tool" : "user",
              ...(native ? { tool_name: call.name } : {}),
              content:
                "ERRORE: come sotto-agente puoi lanciare solo comandi di sola lettura " +
                "(git status, git diff, git log, ls, cat…). Per " +
                command.split(/\s+/)[0] +
                " serve il permesso dell'utente: riferisci quello che hai trovato e " +
                "lascia decidere all'agente principale.",
            });
            continue;
          }
        }

        try {
          const output = await tool.run(call.args, this.context());
          history.push({
            role: native ? "tool" : "user",
            ...(native ? { tool_name: call.name } : {}),
            content: native ? output.llm : "Risultato di " + call.name + ":\n" + output.llm,
          });
        } catch (err) {
          history.push({
            role: native ? "tool" : "user",
            ...(native ? { tool_name: call.name } : {}),
            content: "ERRORE: " + String(err?.message ?? err),
          });
        }
      }
    }

    return answer.trim() || "Il sotto-agente si è fermato senza concludere.";
  }
}

/**
 * Vero quando la risposta racconta una modifica invece di farla: un blocco di
 * codice, oppure la frase "ho modificato il file" senza che sia passato un tool.
 * È il modo tipico in cui un modello piccolo sbaglia il protocollo testuale.
 */
function pretending(text) {
  const body = String(text ?? "");
  if (/```[a-z+#]*\n/i.test(body)) return true;

  return /\bho (modificato|aggiornato|creato|scritto|salvato|applicato)\b|\bfile (è stato|e stato) (modificato|aggiornato|creato)\b/i.test(
    body,
  );
}

/**
 * Dopo una modifica guardiamo se VS Code ha qualcosa da dire su quel file: è il
 * modo più economico di accorgersi di un errore di sintassi subito, invece che
 * tre passi dopo.
 */
async function lintNote(args) {
  const raw = args?.file_path ?? args?.notebook_path;
  if (!raw) return "";

  const target = files.resolve(raw);
  // La diagnostica arriva asincrona: un attimo di pazienza o è sempre vuota.
  await new Promise((resolve) => setTimeout(resolve, 600));

  const found = vscode.languages
    .getDiagnostics(vscode.Uri.file(target))
    .filter((item) => item.severity === vscode.DiagnosticSeverity.Error)
    .slice(0, 8);

  if (found.length === 0) return "";

  return (
    "\n\nAttenzione, VS Code segnala errori in questo file:\n" +
    found
      .map((item) => "- riga " + (item.range.start.line + 1) + ": " + item.message.split("\n")[0])
      .join("\n") +
    "\nSistemali prima di andare avanti."
  );
}

module.exports = { MAX_STEPS, Runner, Signal, TextGate, parseCall };
