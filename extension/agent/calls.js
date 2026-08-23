/**
 * Le chiamate a tool scritte a mano dai modelli senza funzioni native.
 *
 * Ollama passa le funzioni solo ai modelli che hanno un template per i tool:
 * tutti gli altri — codellama, phi, gemma, i modelli piccoli in generale — le
 * devono scrivere nel testo, e ognuno le scrive a modo suo. Chi usa
 * `<tool_call>`, chi un recinto ```json, chi chiama `read_file` invece di
 * `Read` o mette `path` dove noi vogliamo `file_path`. Il formato buono glielo
 * chiediamo nel prompt; qui accettiamo quello che scrivono davvero e lo
 * riportiamo all'unica forma che il resto dell'agente conosce: `{ name, args }`
 * con i nostri nomi.
 *
 * Il criterio è uno solo: capire senza indovinare. Se una forma è ambigua non
 * la traduciamo, perché una chiamata sbagliata eseguita è peggio di una
 * chiamata non capita — quella almeno torna al modello come errore e si
 * corregge da sé.
 */
const tools = require("./tools");

/** Confronto fra nomi ignorando maiuscole, trattini, underscore e spazi. */
function key(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/* ---------------- nomi dei tool ---------------- */

/** Come i modelli chiamano i nostri tool quando non ricordano il nome esatto. */
const NAME_ALIASES = {
  Read: ["readfile", "openfile", "viewfile", "showfile", "catfile", "getfile", "filereader", "fileread", "open", "cat", "view", "readfilecontents"],
  Write: ["writefile", "createfile", "newfile", "savefile", "writetofile", "filewrite", "save", "create", "createnewfile"],
  Edit: ["editfile", "modifyfile", "updatefile", "replaceinfile", "strreplace", "strreplaceeditor", "searchreplace", "applypatch", "applydiff", "patchfile", "replacestring", "patch", "modify", "update", "replace"],
  Glob: ["listfiles", "findfiles", "listdirectory", "listdir", "filesearch", "findfile", "globsearch", "ls", "dir", "tree", "find"],
  Grep: ["search", "searchfiles", "searchcode", "searchtext", "findinfiles", "grepsearch", "codesearch", "ripgrep", "rg"],
  Bash: ["shell", "runcommand", "runshellcommand", "executecommand", "runterminalcommand", "terminal", "command", "execute", "exec", "run", "cmd", "powershell", "sh"],
  BashOutput: ["readoutput", "getoutput", "shelloutput", "checkoutput", "backgroundoutput"],
  KillShell: ["stopshell", "killprocess", "stopcommand", "killcommand", "kill"],
  TodoWrite: ["todo", "todos", "todolist", "writetodos", "updatetodos", "tasklist", "updateplan"],
  Diagnostics: ["problems", "errors", "getdiagnostics", "checkerrors", "geterrors", "lint", "diagnostic"],
  NotebookEdit: ["editnotebook", "notebook", "notebookwrite"],
  WebFetch: ["fetch", "fetchurl", "geturl", "openurl", "httpget", "browse", "webpage", "web"],
  Task: ["subagent", "agent", "delegate", "explore", "spawnagent", "launchagent"],
};

const BY_KEY = new Map();
for (const tool of tools.ALL) BY_KEY.set(key(tool.name), tool.name);
for (const [name, aliases] of Object.entries(NAME_ALIASES)) {
  for (const alias of aliases) if (!BY_KEY.has(alias)) BY_KEY.set(alias, name);
}

/**
 * Il nome del nostro tool, o stringa vuota se non lo riconosciamo. Toglie i
 * prefissi che i modelli si portano dietro dal loro addestramento
 * (`functions.Read`, `default_api.read_file`).
 */
function resolveName(raw) {
  const text = String(raw ?? "").trim();
  if (!text) return "";

  const direct = BY_KEY.get(key(text));
  if (direct) return direct;

  const tail = text.split(/[.:]/).pop();
  return BY_KEY.get(key(tail)) ?? "";
}

/* ---------------- nomi dei parametri ---------------- */

/** Nomi alternativi accettati per ogni parametro, tool per tool. */
const ARG_ALIASES = {
  Read: {
    file_path: ["path", "filepath", "file", "filename", "fpath", "src", "location", "relativepath", "absolutepath"],
    offset: ["start", "startline", "fromline", "linestart", "skip"],
    limit: ["count", "lines", "numlines", "maxlines", "linelimit", "length"],
  },
  Write: {
    file_path: ["path", "filepath", "file", "filename", "fpath", "src", "location", "relativepath", "absolutepath"],
    content: ["contents", "text", "body", "data", "code", "source", "filecontent", "filecontents", "newcontent", "newtext", "value"],
  },
  Edit: {
    file_path: ["path", "filepath", "file", "filename", "fpath", "location", "relativepath", "absolutepath"],
    old_string: ["oldstring", "old", "oldtext", "oldstr", "oldcontent", "oldcode", "search", "searchstring", "searchtext", "find", "original", "before", "from"],
    new_string: ["newstring", "new", "newtext", "newstr", "newcontent", "newcode", "replace", "replacement", "replacewith", "after", "to", "content", "updated"],
    replace_all: ["replaceall", "all", "global", "everywhere"],
  },
  Glob: {
    pattern: ["glob", "globpattern", "filepattern", "query", "expression", "mask", "search"],
    path: ["dir", "directory", "folder", "cwd", "root", "basepath", "in"],
  },
  Grep: {
    pattern: ["query", "regex", "regexp", "search", "searchpattern", "searchstring", "text", "string", "term", "expression", "needle"],
    path: ["dir", "directory", "folder", "root", "file", "in", "basepath"],
    glob: ["include", "filepattern", "filter", "filetype", "extension"],
    output_mode: ["mode", "outputmode", "format"],
    head_limit: ["limit", "max", "maxresults", "count", "top"],
    "-i": ["ignorecase", "caseinsensitive", "i"],
    "-n": ["linenumbers", "showlinenumbers", "n"],
    "-C": ["context", "contextlines", "c"],
  },
  Bash: {
    command: ["cmd", "script", "commandline", "shellcommand", "commandtorun", "input", "code", "exec"],
    description: ["desc", "explanation", "why", "purpose"],
    timeout: ["timeoutms", "timeoutmillis", "maxtime"],
    run_in_background: ["background", "async", "detach", "nowait", "inbackground"],
  },
  BashOutput: {
    bash_id: ["id", "bashid", "shellid", "jobid", "pid", "processid"],
    filter: ["regex", "pattern", "grep", "match"],
  },
  KillShell: {
    shell_id: ["id", "bashid", "shellid", "jobid", "pid", "processid"],
  },
  TodoWrite: {
    todos: ["items", "list", "tasks", "todo", "todolist", "steps", "plan"],
  },
  Diagnostics: {
    file_path: ["path", "filepath", "file", "filename", "location"],
    severity: ["level", "kind", "type", "filter"],
  },
  NotebookEdit: {
    notebook_path: ["path", "filepath", "file", "filename", "notebook", "notebookfile"],
    new_source: ["source", "content", "code", "newcode", "cellcontent", "text", "newcontent"],
    cell_id: ["cellid", "cell", "index", "cellindex", "id"],
    cell_type: ["celltype", "type", "kind"],
    edit_mode: ["editmode", "mode", "operation", "action"],
  },
  WebFetch: {
    url: ["link", "uri", "address", "href", "page", "site", "webpage"],
    prompt: ["query", "question", "instruction", "goal", "ask"],
  },
  Task: {
    prompt: ["task", "query", "instruction", "instructions", "goal", "request", "message", "input"],
    description: ["desc", "title", "summary", "label"],
  },
};

/** Per ogni tool: nome normalizzato del parametro → nome vero. */
const ARG_KEYS = new Map();
for (const tool of tools.ALL) {
  const map = new Map();
  const properties = tool.schema.parameters?.properties ?? {};
  for (const real of Object.keys(properties)) map.set(key(real), real);
  for (const [real, aliases] of Object.entries(ARG_ALIASES[tool.name] ?? {})) {
    for (const alias of aliases) if (!map.has(alias)) map.set(alias, real);
  }
  ARG_KEYS.set(tool.name, map);
}

/** I parametri obbligatori, per capire cosa intende chi manda un valore secco. */
function required(name) {
  return tools.get(name)?.schema.parameters?.required ?? [];
}

/**
 * Riporta gli argomenti ai nomi dello schema. I valori non li tocca, tranne
 * quando il modello manda un elenco di righe dove serviva un testo: quello
 * capita spesso e si sistema con un join, non con un errore.
 */
function normalizeArgs(name, raw) {
  const map = ARG_KEYS.get(name);
  if (!map) return raw && typeof raw === "object" ? raw : {};

  // Argomenti mandati come stringa JSON: succede con quasi tutti i modelli.
  let input = raw;
  if (typeof input === "string") {
    const parsed = loose(input);
    if (parsed && typeof parsed === "object") {
      input = parsed;
    } else {
      // Valore secco per un tool con un solo parametro obbligatorio: è quello.
      const only = required(name);
      return only.length === 1 ? { [only[0]]: input } : {};
    }
  }

  if (!input || typeof input !== "object" || Array.isArray(input)) return {};

  const out = {};
  for (const [field, value] of Object.entries(input)) {
    const real = map.get(key(field)) ?? field;
    // Il nome vero vince sempre sull'alias: se ci sono tutti e due, teniamo quello.
    if (real in out && map.get(key(field)) !== field) continue;
    out[real] = flatten(real, value, name);
  }

  return out;
}

/** Un array di righe dove lo schema vuole una stringa: si uniscono, non si perde. */
function flatten(field, value, name) {
  const type = tools.get(name)?.schema.parameters?.properties?.[field]?.type;
  if (type === "string" && Array.isArray(value) && value.every((item) => typeof item === "string")) {
    return value.join("\n");
  }
  return value;
}

/* ---------------- lettura del JSON ---------------- */

/**
 * `JSON.parse` con una passata di riparazione per gli errori che i modelli
 * piccoli fanno sempre: virgole finali, `True`/`None` di Python e — la più
 * frequente — gli a capo veri dentro una stringa, che arrivano ogni volta che
 * scrivono del codice dentro `new_string`.
 */
function loose(raw) {
  const text = String(raw ?? "").trim();
  if (!text) return null;

  try {
    return JSON.parse(text);
  } catch {
    /* si ripara e si riprova */
  }

  try {
    return JSON.parse(repair(text));
  } catch {
    /* niente da fare */
  }

  // Tutto ad apici singoli (stile Python): si convertono e si riprova.
  if (!text.includes('"') && text.includes("'")) {
    try {
      return JSON.parse(repair(text.replace(/'/g, '"')));
    } catch {
      /* niente da fare */
    }
  }

  return null;
}

/** Rimette in riga il JSON approssimativo di un modello piccolo. */
function repair(text) {
  let out = "";
  let inString = false;
  let escaped = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
        continue;
      }
      if (ch === "\\") {
        out += ch;
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inString = false;
        out += ch;
        continue;
      }
      // I caratteri di controllo dentro una stringa vanno protetti.
      if (ch === "\n") out += "\\n";
      else if (ch === "\r") out += "\\r";
      else if (ch === "\t") out += "\\t";
      else out += ch;
      continue;
    }

    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }

    // Virgola finale prima di una chiusura.
    if (ch === ",") {
      const next = text.slice(i + 1).match(/^\s*([}\]])/);
      if (next) continue;
      out += ch;
      continue;
    }

    if (/[A-Za-z]/.test(ch)) {
      const word = text.slice(i).match(/^(True|False|None|NULL|TRUE|FALSE|undefined)\b/);
      if (word) {
        out += { True: "true", TRUE: "true", False: "false", FALSE: "false" }[word[1]] ?? "null";
        i += word[1].length - 1;
        continue;
      }
    }

    out += ch;
  }

  // Stringa o oggetto rimasti aperti perché la generazione si è fermata a metà.
  if (inString) out += '"';
  let depth = 0;
  let strung = false;
  let skip = false;
  for (const ch of out) {
    if (skip) {
      skip = false;
      continue;
    }
    if (strung) {
      if (ch === "\\") skip = true;
      else if (ch === '"') strung = false;
      continue;
    }
    if (ch === '"') strung = true;
    else if (ch === "{") depth++;
    else if (ch === "}") depth--;
  }
  while (depth > 0) {
    out += "}";
    depth--;
  }

  return out;
}

/** Gli oggetti JSON di primo livello dentro un testo qualsiasi. */
function objects(text) {
  const found = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }

    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === "{") {
      if (depth === 0) start = i;
      depth++;
      continue;
    }
    if (ch === "}") {
      if (depth > 0) depth--;
      if (depth === 0 && start !== -1) {
        found.push(text.slice(start, i + 1));
        start = -1;
      }
    }
  }

  // Oggetto lasciato aperto: lo prendiamo lo stesso, `repair` chiude le graffe.
  if (depth > 0 && start !== -1) found.push(text.slice(start));

  return found;
}

/* ---------------- da oggetto a chiamata ---------------- */

const NAME_FIELDS = ["name", "tool", "tool_name", "toolName", "function", "function_name", "functionName", "action", "api_name", "recipient_name"];
const ARGS_FIELDS = ["input", "arguments", "parameters", "args", "params", "tool_input", "toolInput", "inputs", "kwargs", "properties", "action_input"];
const WRAPPERS = ["tool_call", "toolCall", "function_call", "functionCall", "call", "tool_use", "toolUse"];

/** Riconosce una chiamata dentro un oggetto già parsato. Torna un elenco. */
function fromObject(data, { strict = false, depth = 0 } = {}) {
  if (!data || typeof data !== "object" || depth > 3) return [];

  if (Array.isArray(data)) {
    return data.flatMap((item) => fromObject(item, { strict, depth: depth + 1 }));
  }

  for (const wrapper of WRAPPERS) {
    if (data[wrapper] && typeof data[wrapper] === "object") {
      return fromObject(data[wrapper], { strict, depth: depth + 1 });
    }
  }
  if (Array.isArray(data.tool_calls)) {
    return data.tool_calls.flatMap((item) => fromObject(item, { strict, depth: depth + 1 }));
  }

  let label = "";
  let args;

  for (const field of NAME_FIELDS) {
    const value = data[field];
    if (typeof value === "string" && value.trim()) {
      label = value.trim();
      break;
    }
    // `{"function": {"name": "Read", "arguments": {…}}}`
    if (value && typeof value === "object") {
      const nested = fromObject(value, { strict, depth: depth + 1 });
      if (nested.length > 0) return nested;
    }
  }

  for (const field of ARGS_FIELDS) {
    if (field in data && data[field] !== null && data[field] !== undefined) {
      args = data[field];
      break;
    }
  }

  if (!label) {
    // `{"Read": {"file_path": "lib/store.ts"}}`: il nome è la chiave.
    const entries = Object.entries(data);
    if (entries.length !== 1) return [];
    const [candidate, value] = entries[0];
    const name = resolveName(candidate);
    if (!name) return [];
    return [{ name, args: normalizeArgs(name, value) }];
  }

  const name = resolveName(label);
  if (!name) {
    // Nome sconosciuto: nel blocco esplicito lo lasciamo passare, così il
    // modello riceve indietro l'errore e si corregge; nel recupero no, o
    // scambieremmo un JSON qualunque per una chiamata.
    if (strict) return [];
    return [{ name: label, args: args && typeof args === "object" ? args : {} }];
  }

  if (args === undefined) {
    // Argomenti sparsi allo stesso livello del nome: `{"name":"Read","file_path":"x"}`
    const rest = {};
    const consumed = new Set([...NAME_FIELDS, ...ARGS_FIELDS].map(key));
    for (const [field, value] of Object.entries(data)) {
      if (consumed.has(key(field))) continue;
      rest[field] = value;
    }
    args = rest;
  }

  return [{ name, args: normalizeArgs(name, args) }];
}

/**
 * Chiamate scritte in stile Python, come le produce gemma nei blocchi
 * `tool_code`: `read_file(path="lib/store.ts")`.
 */
function fromPythonish(text) {
  const found = [];
  const pattern = /([A-Za-z_][\w.]*)\s*\(([^()]*)\)/g;
  let match = pattern.exec(text);

  while (match) {
    const name = resolveName(match[1]);
    if (name) {
      const args = {};
      const argument = /([A-Za-z_]\w*)\s*=\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|-?\d+(?:\.\d+)?|True|False|None)/g;
      let piece = argument.exec(match[2]);
      while (piece) {
        args[piece[1]] = literal(piece[2]);
        piece = argument.exec(match[2]);
      }
      if (Object.keys(args).length > 0) found.push({ name, args: normalizeArgs(name, args) });
    }
    match = pattern.exec(text);
  }

  return found;
}

function literal(raw) {
  if (raw === "True") return true;
  if (raw === "False") return false;
  if (raw === "None") return null;
  if (/^-?\d/.test(raw)) return Number(raw);
  const body = raw.slice(1, -1);
  try {
    return JSON.parse('"' + body.replace(/\\'/g, "'").replace(/"/g, '\\"') + '"');
  } catch {
    return body;
  }
}

/**
 * Le chiamate dentro un blocco. `strict` accetta solo i nomi di tool che
 * esistono davvero: serve quando il blocco poteva anche non essere una
 * chiamata (un recinto ```json, un oggetto in mezzo al testo).
 */
function fromBlock(text, { strict = false } = {}) {
  const raw = String(text ?? "").trim();
  if (!raw) return [];

  const found = [];
  for (const chunk of objects(raw)) {
    const data = loose(chunk);
    if (!data) continue;
    found.push(...fromObject(data, { strict }));
  }

  if (found.length === 0) return fromPythonish(raw);
  return found;
}

/* ---------------- recupero dal testo libero ---------------- */

/** Le forme che i modelli usano al posto del nostro blocco. */
const TAGGED = [
  /<tool_call>([\s\S]*?)<\/tool_call>/gi,
  /<tool_use>([\s\S]*?)<\/tool_use>/gi,
  /<function_call>([\s\S]*?)<\/function_call>/gi,
  /\[TOOL_CALLS?\]([\s\S]*?)(?=\[\/TOOL_CALLS?\]|$)/gi,
  /<\|python_tag\|>([\s\S]*?)(?=<\|eom_id\|>|<\|eot_id\|>|$)/gi,
];

/** `<function=Read>{…}</function>`, la forma di llama 3.1. */
const FUNCTION_TAG = /<function\s*=\s*([\w.]+)\s*>([\s\S]*?)<\/function>/gi;

const FENCE = /```(?:[\w-]*)\s*([\s\S]*?)```/g;

/**
 * Recupera le chiamate scritte fuori dal blocco previsto. Meglio capirle che
 * rispondere "non ho capito" a un modello che stava facendo la cosa giusta con
 * la sintassi di un altro.
 */
function salvage(text) {
  const body = String(text ?? "");
  const found = [];

  for (const pattern of TAGGED) {
    pattern.lastIndex = 0;
    let match = pattern.exec(body);
    while (match) {
      found.push(...fromBlock(match[1], { strict: true }));
      match = pattern.exec(body);
    }
  }

  FUNCTION_TAG.lastIndex = 0;
  let tagged = FUNCTION_TAG.exec(body);
  while (tagged) {
    const name = resolveName(tagged[1]);
    if (name) {
      const data = loose(objects(tagged[2])[0] ?? "");
      found.push({ name, args: normalizeArgs(name, data ?? {}) });
    }
    tagged = FUNCTION_TAG.exec(body);
  }

  if (found.length === 0) {
    FENCE.lastIndex = 0;
    let fenced = FENCE.exec(body);
    while (fenced) {
      found.push(...fromBlock(fenced[1], { strict: true }));
      fenced = FENCE.exec(body);
    }
  }

  // Ultima spiaggia: l'oggetto scritto nudo nel testo, senza recinto.
  if (found.length === 0) {
    for (const chunk of objects(body)) {
      const data = loose(chunk);
      if (data) found.push(...fromObject(data, { strict: true }));
    }
  }

  return found;
}

/** Toglie dal testo mostrato quello che `salvage` ha letto come chiamata. */
function strip(text) {
  let body = String(text ?? "");

  for (const pattern of TAGGED) {
    body = body.replace(new RegExp(pattern.source, "gi"), "");
  }
  body = body.replace(new RegExp(FUNCTION_TAG.source, "gi"), "");

  // Solo i recinti che contengono davvero una chiamata: gli altri sono codice
  // che l'utente ha chiesto di vedere.
  body = body.replace(new RegExp(FENCE.source, "g"), (whole, inner) =>
    fromBlock(inner, { strict: true }).length > 0 ? "" : whole,
  );

  for (const chunk of objects(body)) {
    const data = loose(chunk);
    if (data && fromObject(data, { strict: true }).length > 0) body = body.replace(chunk, "");
  }

  return body.trim();
}

module.exports = {
  NAME_ALIASES,
  fromBlock,
  fromObject,
  loose,
  normalizeArgs,
  objects,
  resolveName,
  salvage,
  strip,
};
