/**
 * Esecuzione di comandi per il tool Bash.
 *
 * Due cose lo distinguono da un `exec` secco, e sono le due che rendono utile
 * un agente: la directory corrente sopravvive tra un comando e l'altro (un `cd`
 * vale anche per la chiamata dopo, come in un terminale vero) e i comandi lunghi
 * possono restare in background con l'output leggibile a pezzi.
 */
const { spawn } = require("child_process");
const os = require("os");

/** Oltre questi caratteri l'output viene tagliato: al modello non serve di più. */
const MAX_OUTPUT = 30000;
const DEFAULT_TIMEOUT = 120000;

/** Marcatori con cui il comando ci racconta come è finito. */
const CWD_MARK = "__quadra_cwd__";
const EXIT_MARK = "__quadra_exit__";

const windows = os.platform() === "win32";

const POWERSHELL = {
  file: "powershell.exe",
  args: ["-NoProfile", "-NonInteractive", "-Command"],
  kind: "powershell",
};

/**
 * Shell da usare. Su Windows PowerShell è quella che l'utente ha davanti, e i
 * comandi che scriverà il modello sono quelli; altrove `bash`.
 */
function shellFor(preference) {
  if (preference && preference !== "auto") {
    if (preference === "powershell") return POWERSHELL;
    return { file: preference, args: ["-lc"], kind: "posix" };
  }

  if (windows) return POWERSHELL;
  return { file: process.env.SHELL || "/bin/bash", args: ["-lc"], kind: "posix" };
}

/**
 * Avvolge il comando dell'utente in modo che stampi in coda directory finale e
 * codice di uscita: è così che `cd` resta valido per la chiamata successiva.
 */
function wrap(command, kind) {
  if (kind === "powershell") {
    return [
      command,
      "$__qexit = if ($LASTEXITCODE -ne $null) { $LASTEXITCODE } elseif ($?) { 0 } else { 1 }",
      'Write-Output ("' + CWD_MARK + '" + (Get-Location).Path)',
      'Write-Output ("' + EXIT_MARK + '" + $__qexit)',
    ].join("\n");
  }

  return [
    command,
    "__qexit=$?",
    'printf "\\n' + CWD_MARK + '%s\\n" "$PWD"',
    'printf "' + EXIT_MARK + '%s\\n" "$__qexit"',
  ].join("\n");
}

/** Estrae i marcatori dall'output e li toglie dal testo mostrato. */
function unwrap(text) {
  let cwd = "";
  // `null` = il marcatore non è arrivato. Succede con un `exit` dentro il
  // comando, che chiude la shell prima delle nostre righe in coda: in quel caso
  // il codice buono è quello del processo.
  let code = null;

  const kept = [];
  for (const line of text.split("\n")) {
    const clean = line.replace(/\r$/, "");
    if (clean.startsWith(CWD_MARK)) {
      cwd = clean.slice(CWD_MARK.length).trim();
      continue;
    }
    if (clean.startsWith(EXIT_MARK)) {
      code = Number(clean.slice(EXIT_MARK.length).trim()) || 0;
      continue;
    }
    kept.push(clean);
  }

  return { text: kept.join("\n").replace(/\n+$/, ""), cwd, code };
}

function clip(text) {
  if (text.length <= MAX_OUTPUT) return { text, truncated: false };

  const half = Math.floor(MAX_OUTPUT / 2);
  const cut = text.length - MAX_OUTPUT;
  return {
    text:
      text.slice(0, half) +
      "\n\n… [" + cut + " caratteri tagliati] …\n\n" +
      text.slice(-half),
    truncated: true,
  };
}

/**
 * Lancia un comando e aspetta la fine.
 *
 * `onData` riceve l'output mentre arriva, così la chat lo mostra in diretta
 * invece di restare ferma per due minuti.
 */
function run(command, options = {}, signal) {
  const { cwd, timeout = DEFAULT_TIMEOUT, shell, env, onData } = options;
  const config = shellFor(shell);

  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(config.file, [...config.args, wrap(command, config.kind)], {
        cwd,
        env: { ...process.env, ...env, GIT_PAGER: "cat", PAGER: "cat" },
        windowsHide: true,
      });
    } catch (err) {
      resolve({ output: String(err.message), code: 1, cwd, failed: true });
      return;
    }

    let raw = "";
    let stderr = "";
    let timedOut = false;
    let killed = false;

    const push = (chunk, isError) => {
      const text = String(chunk);
      raw += text;
      if (isError) stderr += text;
      // In diretta togliamo i marcatori: non devono comparire nella chat.
      if (onData && !text.includes(CWD_MARK) && !text.includes(EXIT_MARK)) {
        onData(text);
      }
    };

    child.stdout?.on("data", (c) => push(c, false));
    child.stderr?.on("data", (c) => push(c, true));

    const timer = setTimeout(() => {
      timedOut = true;
      kill(child);
    }, timeout);

    const stop = signal?.onAbort(() => {
      killed = true;
      kill(child);
    });

    child.on("error", (err) => {
      clearTimeout(timer);
      if (stop) stop();
      resolve({ output: String(err.message), code: 1, cwd, failed: true });
    });

    child.on("close", (exitCode) => {
      clearTimeout(timer);
      if (stop) stop();

      const parsed = unwrap(raw);
      const code = parsed.code === null ? (exitCode ?? 0) : parsed.code;
      const clipped = clip(parsed.text);

      resolve({
        output: clipped.text,
        truncated: clipped.truncated,
        stderr: stderr.trim(),
        code: timedOut || killed ? 143 : code,
        cwd: parsed.cwd || cwd,
        timedOut,
        killed,
      });
    });
  });
}

/** Su Windows un albero di processi non muore col padre: ci pensa taskkill. */
function kill(child) {
  if (!child.pid) return;

  if (windows) {
    try {
      spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], {
        windowsHide: true,
      });
      return;
    } catch {
      /* ripiego sotto */
    }
  }
  try {
    child.kill("SIGKILL");
  } catch {
    /* già morto */
  }
}

/* ---------------- processi in background ---------------- */

/** Comandi lasciati girare: dev server, watch, test lunghi. */
const jobs = new Map();
let counter = 0;

/** Avvia in background e torna subito l'identificativo da interrogare. */
function start(command, options = {}) {
  const { cwd, shell, env } = options;
  const config = shellFor(shell);
  const id = "bash_" + ++counter;

  const child = spawn(config.file, [...config.args, command], {
    cwd,
    env: { ...process.env, ...env, GIT_PAGER: "cat", PAGER: "cat" },
    windowsHide: true,
  });

  const job = {
    id,
    command,
    cwd,
    child,
    status: "running",
    code: null,
    buffer: "",
    read: 0,
  };

  const append = (chunk) => {
    job.buffer += String(chunk);
    // Un watch che gira per ore non deve mangiarsi la memoria.
    if (job.buffer.length > MAX_OUTPUT * 4) {
      const cut = job.buffer.length - MAX_OUTPUT * 2;
      job.buffer = job.buffer.slice(cut);
      job.read = Math.max(0, job.read - cut);
    }
  };

  child.stdout?.on("data", append);
  child.stderr?.on("data", append);
  child.on("error", (err) => {
    append("\n" + err.message + "\n");
    job.status = "failed";
  });
  child.on("close", (code) => {
    job.status = code === 0 ? "completed" : "failed";
    job.code = code;
  });

  jobs.set(id, job);
  return job;
}

/** Output nuovo dall'ultima lettura, con filtro opzionale per regexp. */
function output(id, filter) {
  const job = jobs.get(id);
  if (!job) return null;

  let fresh = job.buffer.slice(job.read);
  job.read = job.buffer.length;

  if (filter) {
    try {
      const re = new RegExp(filter);
      fresh = fresh
        .split("\n")
        .filter((line) => re.test(line))
        .join("\n");
    } catch {
      /* regexp non valida: passiamo tutto */
    }
  }

  const clipped = clip(fresh);
  return {
    id,
    command: job.command,
    status: job.status,
    code: job.code,
    output: clipped.text,
    truncated: clipped.truncated,
  };
}

function list() {
  return [...jobs.values()].map((job) => ({
    id: job.id,
    command: job.command,
    status: job.status,
    code: job.code,
  }));
}

function stopJob(id) {
  const job = jobs.get(id);
  if (!job) return false;

  kill(job.child);
  job.status = "killed";
  return true;
}

/** Alla chiusura di VS Code non lasciamo processi orfani in giro. */
function stopAll() {
  for (const job of jobs.values()) {
    if (job.status === "running") kill(job.child);
  }
  jobs.clear();
}

module.exports = { list, output, run, start, stopAll, stopJob };
