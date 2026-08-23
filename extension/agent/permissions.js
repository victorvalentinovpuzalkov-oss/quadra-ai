/**
 * Permessi: cosa l'agente può fare da solo e cosa deve chiedere.
 *
 * Il modello gira in locale, ma "in locale" non vuol dire "libero di cancellare
 * la cartella": leggere è sempre concesso, scrivere e lanciare comandi passano
 * da un sì, e chi si fida lo dice una volta per tutte.
 */

/** Modalità, dalla più prudente alla più larga. */
const MODES = {
  /** Sola lettura: si studia il codice e si propone un piano, non si tocca niente. */
  plan: { label: "Piano", icon: "$(list-tree)", readOnly: true },
  /** Chiede per ogni scrittura e ogni comando. È il default. */
  ask: { label: "Chiedi", icon: "$(shield)", readOnly: false },
  /** Le modifiche ai file passano da sole, i comandi no. */
  edits: { label: "Modifiche auto", icon: "$(edit)", readOnly: false },
  /** Non chiede nulla. Da usare quando si sa cosa si sta facendo. */
  full: { label: "Autonomo", icon: "$(rocket)", readOnly: false },
};

/** Tool che non cambiano nulla: nessuno di questi chiede il permesso. */
const READ_ONLY = new Set([
  "Read",
  "Glob",
  "Grep",
  "Diagnostics",
  "TodoWrite",
  "Task",
]);

/** Tool che scrivono su disco. */
const WRITES = new Set(["Write", "Edit", "NotebookEdit"]);

/**
 * Comandi di shell che leggono e non modificano: concederli a mano ogni volta
 * è solo fastidio, quindi passano di default. La lista è volutamente corta e
 * fatta di prefissi esatti.
 */
const SAFE_COMMANDS = [
  "git status",
  "git diff",
  "git log",
  "git show",
  "git branch",
  "git remote -v",
  "git stash list",
  "ls",
  "dir",
  "pwd",
  "cat",
  "head",
  "tail",
  "wc",
  "which",
  "where",
  "echo",
  "node -v",
  "node --version",
  "npm -v",
  "npm --version",
  "npm ls",
  "npm list",
  "python --version",
  "tsc --noEmit",
  "Get-Location",
  "Get-ChildItem",
  "Get-Content",
  "Test-Path",
];

/**
 * Comandi che non lasciamo passare in automatico nemmeno in modalità autonoma
 * senza un avviso: distruggono o spediscono roba fuori dalla macchina.
 */
const DANGEROUS = [
  /\brm\s+-[a-z]*r[a-z]*f?\b/i,
  /\bRemove-Item\b[^\n]*-Recurse/i,
  /\bgit\s+push\b/i,
  /\bgit\s+reset\s+--hard\b/i,
  /\bgit\s+clean\s+-[a-z]*f/i,
  /\bformat\b\s+[a-z]:/i,
  /\bshutdown\b/i,
  /\bdd\s+if=/i,
  /:\(\)\{.*\};:/,
  /\bmkfs\b/i,
  /\bcurl\b[^|]*\|\s*(ba)?sh/i,
  /\bnpm\s+publish\b/i,
];

function mode(name) {
  return MODES[name] ? name : "ask";
}

/** Il primo comando di una riga di shell, senza variabili d'ambiente davanti. */
function head(command) {
  return String(command ?? "")
    .trim()
    .replace(/^\w+=[^\s]+\s+/, "")
    .split(/[\n;|&]/)[0]
    .trim();
}

/** Vero se il comando è fra quelli di sola lettura. */
function safeCommand(command) {
  const first = head(command).toLowerCase();
  return SAFE_COMMANDS.some(
    (safe) =>
      first === safe.toLowerCase() || first.startsWith(safe.toLowerCase() + " "),
  );
}

/** Motivo per cui un comando merita un'occhiata in più, o stringa vuota. */
function dangerous(command) {
  const text = String(command ?? "");
  return DANGEROUS.some((pattern) => pattern.test(text));
}

/**
 * Confronta una regola con la chiamata.
 *
 * Le regole hanno la forma `Tool` oppure `Tool(argomento)`, dove l'argomento è
 * un prefisso di comando per Bash (`Bash(npm run test:*)`) e un glob di
 * percorso per i file (`Edit(src/**)`).
 */
function matches(rule, tool, target) {
  const parsed = /^([A-Za-z]+)(?:\((.*)\))?$/.exec(String(rule ?? "").trim());
  if (!parsed) return false;

  const [, name, argument] = parsed;
  if (name !== tool && name !== "*") return false;
  if (!argument) return true;
  if (!target) return false;

  const pattern = argument.trim();
  const value = String(target);

  if (pattern.endsWith(":*")) {
    const prefix = pattern.slice(0, -2).trim();
    return value === prefix || value.startsWith(prefix);
  }

  if (pattern.includes("*")) {
    const re = new RegExp(
      "^" +
        pattern
          .split("*")
          .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
          .join(".*") +
        "$",
      "i",
    );
    return re.test(value);
  }

  return value === pattern;
}

/** Il pezzo di input su cui si ragiona: il comando per Bash, il file per gli altri. */
function targetOf(tool, input) {
  if (tool === "Bash") return String(input?.command ?? "");
  if (tool === "WebFetch") {
    try {
      return new URL(String(input?.url ?? "")).hostname;
    } catch {
      return String(input?.url ?? "");
    }
  }
  return String(input?.file_path ?? input?.path ?? input?.pattern ?? "");
}

/**
 * Decide se una chiamata parte da sola, va chiesta o è vietata.
 *
 * Torna `{ verdict: "allow" | "ask" | "deny", reason, rule }`, dove `rule` è la
 * regola da salvare se l'utente sceglie "consenti sempre".
 */
function decide(tool, input, { mode: current = "ask", allow = [], deny = [] } = {}) {
  const target = targetOf(tool, input);
  const rule = suggestion(tool, target);

  for (const entry of deny) {
    if (matches(entry, tool, target)) {
      return { verdict: "deny", reason: "vietato dalla regola " + entry, rule };
    }
  }

  if (READ_ONLY.has(tool)) return { verdict: "allow", reason: "sola lettura", rule };

  const settings = MODES[mode(current)];

  if (settings.readOnly) {
    return {
      verdict: "deny",
      reason:
        "modalità Piano: " +
        tool +
        " non è permesso finché non esci dal piano",
      rule,
    };
  }

  for (const entry of allow) {
    if (matches(entry, tool, target)) {
      return { verdict: "allow", reason: "regola " + entry, rule };
    }
  }

  if (tool === "Bash" && safeCommand(target) && !dangerous(target)) {
    return { verdict: "allow", reason: "comando di sola lettura", rule };
  }

  if (current === "full") {
    // Anche in autonomo un `rm -rf` lo facciamo confermare: è l'unica cosa
    // che non si può disfare con Ctrl+Z.
    if (dangerous(target)) {
      return { verdict: "ask", reason: "comando distruttivo", rule, danger: true };
    }
    return { verdict: "allow", reason: "modalità autonoma", rule };
  }

  if (current === "edits" && WRITES.has(tool)) {
    return { verdict: "allow", reason: "modifiche automatiche", rule };
  }

  return {
    verdict: "ask",
    reason: "serve il tuo consenso",
    rule,
    danger: dangerous(target),
  };
}

/** Regola proposta dal pulsante "consenti sempre". */
function suggestion(tool, target) {
  if (tool === "Bash") {
    const first = head(target);
    // Due parole bastano a distinguere `npm run` da `npm install`.
    const words = first.split(/\s+/).slice(0, 2).join(" ");
    return "Bash(" + (words || first) + ":*)";
  }

  if (tool === "WebFetch" && target) return "WebFetch(" + target + ")";
  return tool;
}

module.exports = {
  DANGEROUS,
  MODES,
  READ_ONLY,
  SAFE_COMMANDS,
  WRITES,
  dangerous,
  decide,
  head,
  matches,
  mode,
  safeCommand,
  suggestion,
  targetOf,
};
