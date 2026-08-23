/**
 * Client HTTP di Ollama per l'agente.
 *
 * L'agente non passa dal sito Next: parla direttamente con Ollama, così le
 * modifiche al codice funzionano anche a sito spento. Il sito resta la fonte
 * del catalogo (nomi, RAM, tier) quando è raggiungibile.
 */
const http = require("http");
const https = require("https");

/** Quanto Ollama tiene i pesi in RAM: un agente fa molti giri di fila. */
const KEEP_ALIVE = "30m";

function client(url) {
  return url.startsWith("https") ? https : http;
}

/** POST con risposta JSON singola. */
function postJson(url, body, { timeout = 20000 } = {}) {
  const payload = JSON.stringify(body);

  return new Promise((resolve, reject) => {
    const req = client(url).request(
      url,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(payload),
        },
      },
      (res) => {
        let text = "";
        res.setEncoding("utf8");
        res.on("data", (c) => (text += c));
        res.on("end", () => {
          try {
            const data = JSON.parse(text);
            if (res.statusCode >= 400) {
              reject(new Error(data.error || `HTTP ${res.statusCode}`));
              return;
            }
            resolve(data);
          } catch {
            reject(new Error(text || `HTTP ${res.statusCode}`));
          }
        });
      },
    );

    req.setTimeout(timeout, () => req.destroy(new Error("timeout")));
    req.on("error", reject);
    req.write(payload);
    req.end();
  });
}

/** GET con risposta JSON. */
function getJson(url, { timeout = 8000 } = {}) {
  return new Promise((resolve, reject) => {
    const req = client(url).get(url, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (c) => (text += c));
      res.on("end", () => {
        try {
          resolve(JSON.parse(text));
        } catch {
          reject(new Error(text || `HTTP ${res.statusCode}`));
        }
      });
    });
    req.setTimeout(timeout, () => req.destroy(new Error("timeout")));
    req.on("error", reject);
  });
}

/**
 * POST in streaming NDJSON. `onLine` riceve un oggetto per riga; le righe
 * spezzate a metà pacchetto restano nel buffer fino al pezzo successivo.
 *
 * Torna `{ ok, error }`. `signal` è un oggetto con `.aborted` e `.onAbort()`:
 * non usiamo AbortController per restare compatibili con Node 16.
 */
function postNdjson(url, body, onLine, signal) {
  const payload = JSON.stringify(body);

  return new Promise((resolve) => {
    /**
     * `req.destroy()` chiude il socket senza emettere `error`: senza questo
     * guardiacaccia la promessa resterebbe appesa per sempre ogni volta che
     * interrompiamo una risposta a metà.
     */
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    const req = client(url).request(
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
        let failure = "";
        res.setEncoding("utf8");

        const emit = (line) => {
          if (!line.trim()) return;
          let data;
          try {
            data = JSON.parse(line);
          } catch {
            return;
          }
          if (data.error) {
            failure = String(data.error);
            return;
          }
          onLine(data);
        };

        res.on("data", (chunk) => {
          buffer += chunk;
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) emit(line);
        });

        res.on("end", () => {
          emit(buffer);
          const ok = res.statusCode >= 200 && res.statusCode < 300 && !failure;
          finish({
            ok,
            error: failure || (ok ? "" : `HTTP ${res.statusCode}`),
            aborted: false,
          });
        });

        res.on("aborted", () => finish({ ok: false, error: "", aborted: true }));
      },
    );

    let aborted = false;
    req.on("error", (err) =>
      finish({
        ok: false,
        error: aborted ? "" : err.message,
        aborted,
      }),
    );

    // Ultima rete di sicurezza: il socket è chiuso e nessuno ha ancora risposto.
    req.on("close", () =>
      finish({ ok: false, error: aborted ? "" : "connessione chiusa", aborted }),
    );

    if (signal) {
      if (signal.aborted) {
        aborted = true;
        req.destroy();
      } else {
        signal.onAbort(() => {
          aborted = true;
          req.destroy();
        });
      }
    }

    req.write(payload);
    req.end();
  });
}

/** Modelli installati in Ollama. Lista vuota se Ollama non risponde. */
async function installed(host) {
  try {
    const data = await getJson(`${host}/api/tags`);
    return (data.models ?? [])
      .map((m) => ({ model: m.model ?? m.name ?? "", size: m.size }))
      .filter((m) => m.model);
  } catch {
    return [];
  }
}

async function version(host) {
  try {
    return (await getJson(`${host}/api/version`)).version ?? null;
  } catch {
    return null;
  }
}

/** Le capacità di un modello non cambiano finché non lo si reinstalla. */
const CAPABILITIES = new Map();

/**
 * Capacità dichiarate dal modello. Ollama recente elenca `tools` fra le
 * capabilities: è il modo pulito di sapere se possiamo passargli le funzioni
 * invece del protocollo testuale.
 *
 * La risposta si tiene in cache: il selettore del modello la chiede per ogni
 * modello installato, e senza cache sono dieci `/api/show` a ogni apertura.
 */
async function capabilities(host, model) {
  const id = host + "\n" + model;
  const known = CAPABILITIES.get(id);
  if (known) return known;

  try {
    // `name` è il campo delle versioni vecchie di Ollama: mandarli tutti e due
    // costa niente e ci fa rispondere anche a chi non ha aggiornato.
    const data = await postJson(`${host}/api/show`, { model, name: model });
    const caps = Array.isArray(data.capabilities) ? data.capabilities : [];
    const found = new Set(caps.map(String));
    // Un elenco vuoto è "non lo so": non lo mettiamo in cache, o resterebbe
    // vuoto per sempre dopo un aggiornamento di Ollama.
    if (found.size > 0) CAPABILITIES.set(id, found);
    return found;
  } catch {
    return new Set();
  }
}

/** Dimentica quello che sappiamo di un modello (dopo un pull, per esempio). */
function forget(host, model) {
  if (model) CAPABILITIES.delete(host + "\n" + model);
  else CAPABILITIES.clear();
}

/**
 * Un giro di `/api/chat` in streaming.
 *
 * `onDelta(text)` riceve il testo mentre arriva, `onToolCall(call)` le chiamate
 * a funzione appena Ollama le completa. Torna il messaggio finale accumulato
 * più i contatori di token.
 */
async function chat(host, { model, messages, tools, options }, handlers, signal) {
  let content = "";
  let thinking = "";
  const toolCalls = [];
  const usage = { prompt: 0, completion: 0 };

  const body = {
    model,
    messages,
    stream: true,
    keep_alive: KEEP_ALIVE,
    options,
  };
  if (tools && tools.length > 0) body.tools = tools;

  const result = await postNdjson(
    `${host}/api/chat`,
    body,
    (line) => {
      const msg = line.message || {};

      if (msg.thinking) {
        thinking += msg.thinking;
        handlers.onThinking?.(msg.thinking);
      }

      if (msg.content) {
        content += msg.content;
        handlers.onDelta?.(msg.content);
      }

      for (const call of msg.tool_calls ?? []) {
        const fn = call.function ?? {};
        const entry = {
          id: call.id || `call_${toolCalls.length + 1}`,
          name: String(fn.name || ""),
          // Ollama manda gli argomenti già come oggetto; alcuni modelli come stringa.
          args: typeof fn.arguments === "string" ? parse(fn.arguments) : fn.arguments ?? {},
        };
        toolCalls.push(entry);
        handlers.onToolCall?.(entry);
      }

      if (line.prompt_eval_count) usage.prompt = line.prompt_eval_count;
      if (line.eval_count) usage.completion = line.eval_count;
    },
    signal,
  );

  return { ...result, content, thinking, toolCalls, usage };
}

function parse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}

/** Scarica un modello, riportando l'avanzamento riga per riga. */
function pull(host, model, onProgress, signal) {
  return postNdjson(`${host}/api/pull`, { model, stream: true }, onProgress, signal);
}

/** Carica i pesi in RAM senza generare: il primo messaggio non aspetta il disco. */
async function warm(host, model) {
  try {
    await postJson(
      `${host}/api/generate`,
      { model, prompt: "", stream: false, keep_alive: KEEP_ALIVE },
      { timeout: 120000 },
    );
    return true;
  } catch {
    return false;
  }
}

module.exports = {
  KEEP_ALIVE,
  capabilities,
  chat,
  forget,
  getJson,
  installed,
  pull,
  version,
  warm,
};
