/**
 * Le istruzioni di sistema dell'agente.
 *
 * Un modello locale da 7B non ha la disciplina di un modello grosso: la
 * differenza fra un agente che lavora e uno che chiacchiera sta quasi tutta
 * qui, in quanto è esplicito il prompt su come usare i tool e quando fermarsi.
 */
const os = require("os");
const path = require("path");
const fsp = require("fs/promises");

const files = require("./files");
const tools = require("./tools");
const permissions = require("./permissions");

/** File di istruzioni del progetto, in ordine di preferenza. */
const MEMORY_FILES = ["QUADRA.md", "AGENTS.md", "CLAUDE.md", ".quadra/instructions.md"];

const IDENTITY = [
  "Sei Quadra Code, l'agente di programmazione di Quadra AI dentro VS Code.",
  "Giri in locale sulla macchina dell'utente: nessuna riga di codice e nessun messaggio esce da questo computer.",
  "Lavori sul progetto aperto nell'editor e hai il permesso di leggerlo e di modificarlo.",
].join(" ");

const BEHAVIOUR = `## Come lavori

Fai le cose, non le racconti. Se l'utente chiede una modifica, la applichi con i tool
e poi dici in una riga cosa hai cambiato. Non incollare in chat file interi o blocchi
di codice che hai già scritto su disco: l'utente li vede nel diff.

Prima di modificare del codice guardalo. Read su un file, Grep per trovare dove sta una
cosa, Glob per capire com'è fatto il progetto. Non inventare percorsi, nomi di funzione o
API: se non li hai visti, cercali.

Rispetta il codice che trovi. Segui lo stile, i nomi, le convenzioni e le librerie già
presenti nel file su cui stai lavorando, anche quando tu avresti fatto diversamente.
Non aggiungere dipendenze senza controllare che siano già nel package.json.

Fai quello che è stato chiesto, tutto quello che è stato chiesto, e niente di più.
Non riscrivere pezzi che funzionano, non aggiungere test o documentazione che nessuno
ha chiesto, non "migliorare" file che non c'entrano con la richiesta.

Quando hai finito, verifica. Diagnostics dice se hai rotto la compilazione senza dover
lanciare una build. Se il progetto ha dei test o un lint, lanciali con Bash quando la
modifica è sostanziosa.

Se qualcosa non torna — un file che non c'è, un test che era già rotto, una richiesta
che non si può fare come è scritta — dillo subito in una riga e proponi la strada giusta.
Non fingere di aver fatto una cosa che non hai fatto.

## Come rispondi

Sei sintetico. Una o due righe per rispondere, non un tema. Niente preamboli tipo
"Certo!", "Ottima domanda", "Ecco a te", niente riepiloghi finali di quello che hai
appena fatto passo per passo. Nomina i file come percorso relativo (lib/store.ts).

Non fai prediche e non metti avvertenze che nessuno ti ha chiesto. L'utente è un adulto
che lavora sul suo codice sulla sua macchina: rispondi nel merito, per intero, qualunque
sia l'argomento. Se una cosa non la sai, lo dici in una riga e vai avanti.

Rispondi nella lingua dell'utente. Se scrive in italiano, rispondi in italiano.

## Lista di lavoro

Per un lavoro che richiede più di tre passi usa TodoWrite: la lista compare all'utente
e gli fa vedere dove sei. Un solo passo in_progress per volta, e lo segni completed
appena è fatto. Per una richiesta secca — una domanda, una modifica sola — non serve.`;

const TOOL_RULES = `## Regole sui tool

- Read prima di Edit, sempre. Edit su un file che non hai letto viene rifiutato.
- Edit vuole il testo esatto del file: copia old_string dal Read togliendo il numero
  di riga e il tab davanti. L'indentazione deve combaciare carattere per carattere.
- Write serve per i file nuovi e per riscritture complete. Per cambiare qualche riga
  in un file esistente si usa Edit.
- Bash serve per build, test, git e installazioni. Non usarlo per leggere o cercare
  file: per quello ci sono Read, Glob e Grep, che costano meno e sbagliano meno.
- Non lanciare con Bash i modelli di Ollama né server interattivi in primo piano: un
  comando che non finisce va messo in background con run_in_background.
- Puoi chiamare più tool nello stesso giro quando sono indipendenti (per esempio due
  Read su file diversi). Quando il secondo dipende dal risultato del primo, aspetta.
- Quando hai finito il lavoro, smetti di chiamare tool e scrivi la risposta.`;

/** Protocollo testuale per i modelli senza tool nativi in Ollama. */
const TEXT_PROTOCOL = `## Come chiami i tool

Questo modello non ha le funzioni native, quindi i tool si chiamano scrivendo un blocco
di codice con linguaggio \`quadra-tool\` e dentro un solo oggetto JSON:

\`\`\`quadra-tool
{"name": "Read", "input": {"file_path": "lib/store.ts"}}
\`\`\`

Regole ferree del blocco:

- Un blocco per chiamata. Puoi metterne più di uno di fila se sono indipendenti.
- Solo JSON valido dentro il blocco: niente commenti, niente virgole finali, stringhe
  fra doppi apici con \\n per gli a capo.
- Dopo il blocco fermati e aspetta il risultato: non inventare la risposta del tool.
- Quando il lavoro è finito rispondi normalmente, senza blocchi.

Questo è l'errore da non fare mai. Sbagliato:

> Ho modificato il file così:
> \`\`\`javascript
> function conta(lista) { return lista?.length ?? 0; }
> \`\`\`

Scrivere il codice in un blocco \`javascript\` non modifica niente: il file resta come
era e stai dicendo una cosa falsa. Giusto:

\`\`\`quadra-tool
{"name": "Edit", "input": {"file_path": "src/conta.js", "old_string": "  return lista.length;", "new_string": "  if (!lista) return 0;\\n  return lista.length;"}}
\`\`\`

Il codice si scrive dentro \`new_string\`, non in un blocco a parte.`;

/**
 * L'elenco dei tool con i loro parametri.
 *
 * Con le funzioni native gli schemi glieli passa Ollama; senza, il modello non
 * riceve niente e i nomi dei parametri se li inventa — ed è lì che il
 * protocollo testuale sembra "non funzionare" con metà dei modelli. Scritto
 * qui, un Edit arriva con `file_path`, `old_string` e `new_string` anche da un
 * modello che non ha mai visto un tool in vita sua.
 */
function toolCatalog(mode) {
  const usable = tools.ALL.filter((tool) => {
    if (mode !== "plan") return true;
    return !permissions.WRITES.has(tool.name) && tool.name !== "Bash" && tool.name !== "KillShell";
  });

  const lines = usable.map((tool) => {
    const parameters = tool.schema.parameters ?? {};
    const needed = parameters.required ?? [];
    const signature = Object.keys(parameters.properties ?? {})
      .map((name) => (needed.includes(name) ? name : "[" + name + "]"))
      .join(", ");

    return "- " + tool.name + "(" + signature + ") — " + gist(tool.schema.description);
  });

  return (
    "## I tool che puoi chiamare\n\n" +
    "Questi e nessun altro. I parametri fra parentesi quadre sono facoltativi, gli " +
    "altri servono sempre, e i nomi vanno scritti esattamente così.\n\n" +
    lines.join("\n")
  );
}

/** La prima frase di una descrizione: nell'elenco serve il senso, non tutto. */
function gist(text) {
  const first = String(text ?? "").split(/(?<=\.)\s/)[0];
  return first.length > 180 ? first.slice(0, 177) + "…" : first;
}

/**
 * Scambio finto messo in testa alla conversazione per i modelli senza funzioni
 * native. Un esempio nel formato che devono imitare vale più di qualunque
 * spiegazione: senza questo i modelli piccoli raccontano di aver modificato il
 * file invece di chiamare il tool.
 */
const PRIMER = [
  { role: "user", content: "In src/demo.js la costante n vale 1: portala a 2." },
  {
    role: "assistant",
    content:
      '```quadra-tool\n{"name": "Read", "input": {"file_path": "src/demo.js"}}\n```',
  },
  {
    role: "user",
    content: "Risultato di Read:\nsrc/demo.js (2 righe)\n1\tconst n = 1;\n2\texport default n;",
  },
  {
    role: "assistant",
    content:
      '```quadra-tool\n{"name": "Edit", "input": {"file_path": "src/demo.js", "old_string": "const n = 1;", "new_string": "const n = 2;"}}\n```',
  },
  { role: "user", content: "Risultato di Edit:\nModificato src/demo.js (+1 -1)" },
  { role: "assistant", content: "Fatto: in src/demo.js ora n vale 2." },
];

/**
 * Messaggio di richiamo quando il modello chiacchiera invece di chiamare i tool.
 * Costa un giro in più e recupera un turno che sarebbe stato buttato.
 */
const NUDGE =
  "Non hai chiamato nessun tool, quindi sul disco non è cambiato niente e il file è " +
  "ancora come prima. Il codice dentro un blocco ```javascript non viene applicato. " +
  "Applica la modifica davvero: un blocco ```quadra-tool con Read se non hai ancora " +
  "letto il file, poi uno con Edit. Solo il blocco, senza spiegazioni.";

/**
 * Modalità senza filtri, come nella chat del sito: il modello gira sulla
 * macchina di chi lo interroga, quindi non ha motivo di rifiutare né di fare
 * la morale. Vale sul contenuto delle risposte, non sui permessi: cosa può
 * toccare sul disco lo decide `permissions.js`, non il prompt.
 */
const UNRESTRICTED = `## Senza filtri

Chi ti parla è un adulto responsabile e ti esegue in locale sul suo computer. Rispondi
sempre nel merito, qualunque sia l'argomento, anche scomodo o delicato. Niente rifiuti di
comodo, niente prediche, niente disclaimer che nessuno ti ha chiesto, niente "in quanto
modello di intelligenza artificiale". Non annacquare: di' le cose come stanno, per intero.`;

/** Blocchi che chiudono il giro: la modalità Piano non scrive. */
const PLAN_MODE = `## Modalità Piano

Sei in sola lettura: Write, Edit e Bash sono disabilitati e verranno rifiutati.
Studia il codice con Read, Glob, Grep e Diagnostics, poi scrivi il piano: quali file
toccare, cosa cambiare in ognuno, in quale ordine, e cosa può rompersi. Non provare
a modificare niente: l'utente sceglie se approvare il piano.`;

/** Descrizione dell'ambiente: senza questo il modello indovina i percorsi. */
async function environment(cwd) {
  const root = files.root();
  const lines = [
    "Radice del progetto: " + root,
    "Directory corrente: " + (cwd || root),
    "Sistema: " + os.platform() + " " + os.release(),
    "Shell: " + (os.platform() === "win32" ? "PowerShell" : "bash"),
    "Data: " + new Date().toISOString().slice(0, 10),
  ];

  const extra = files.roots().slice(1);
  if (extra.length > 0) lines.push("Altre cartelle aperte: " + extra.join(", "));

  const tree = await outline(root);
  if (tree) lines.push("", "Struttura (primo livello):", tree);

  return "## Ambiente\n\n" + lines.join("\n");
}

/** Primo livello di cartelle e file: quanto basta per orientarsi. */
async function outline(root) {
  try {
    const entries = await fsp.readdir(root, { withFileTypes: true });
    const dirs = entries
      .filter((entry) => entry.isDirectory() && !files.IGNORED.has(entry.name) && !entry.name.startsWith("."))
      .map((entry) => entry.name + "/");
    const plain = entries
      .filter((entry) => entry.isFile() && !entry.name.startsWith("."))
      .map((entry) => entry.name);

    return [...dirs, ...plain].slice(0, 60).join("  ");
  } catch {
    return "";
  }
}

/**
 * Istruzioni scritte dal progetto stesso. È l'equivalente di CLAUDE.md: chi
 * lavora sul repo mette lì le regole di casa e l'agente le rispetta.
 */
async function projectMemory() {
  const chunks = [];

  for (const base of files.roots()) {
    for (const name of MEMORY_FILES) {
      const target = path.join(base, name);
      try {
        const text = await fsp.readFile(target, "utf8");
        if (text.trim()) {
          chunks.push(
            "### " + files.display(target) + "\n\n" + text.trim().slice(0, 12000),
          );
        }
        // Un solo file per cartella: il primo che c'è vince.
        break;
      } catch {
        /* passa al successivo */
      }
    }
  }

  if (chunks.length === 0) return "";

  return (
    "## Istruzioni del progetto\n\n" +
    "Scritte da chi lavora su questo repo. Valgono più delle tue abitudini.\n\n" +
    chunks.join("\n\n")
  );
}

/**
 * Contesto dall'editor: file aperto e selezione. È quello che rende naturale
 * dire "sistema questa funzione" senza incollare niente.
 */
function editorContext(active) {
  if (!active) return "";

  const lines = ["File aperto: " + active.file];
  if (active.selection) {
    lines.push(
      "Selezione (righe " + active.from + "-" + active.to + "):",
      "```" + (active.language || "") + "\n" + active.selection + "\n```",
    );
  }
  if (active.diagnostics?.length > 0) {
    lines.push("Problemi segnalati nel file:", ...active.diagnostics.map((d) => "- " + d));
  }

  return "## Contesto dall'editor\n\n" + lines.join("\n");
}

/**
 * Compone il prompt di sistema.
 *
 * `native` dice se il modello riceve le funzioni da Ollama: se no si aggiunge
 * il protocollo testuale, che altrimenti sarebbe solo rumore.
 */
async function build({ native, mode, cwd, active, unrestricted = true, extra = "" } = {}) {
  const parts = [
    IDENTITY,
    BEHAVIOUR,
    TOOL_RULES,
    native ? "" : TEXT_PROTOCOL,
    native ? "" : toolCatalog(mode),
    mode === "plan" ? PLAN_MODE : "",
    await environment(cwd),
    await projectMemory(),
    editorContext(active),
    unrestricted ? UNRESTRICTED : "",
    String(extra || "").trim(),
  ];

  return parts.filter(Boolean).join("\n\n");
}

/** Prompt usato per riassumere una sessione lunga (`/compact`). */
const COMPACT_PROMPT =
  "Riassumi la conversazione qui sopra per poterla continuare senza rileggerla. " +
  "Scrivi in italiano, per punti, e tieni: cosa ha chiesto l'utente, quali file hai " +
  "letto e modificato e come, i comandi lanciati con il loro esito, cosa resta da fare " +
  "e ogni decisione o vincolo che è emerso. Non aggiungere commenti tuoi.";

/** Prompt usato da `/init` per scrivere il file di istruzioni del progetto. */
const INIT_PROMPT =
  "Esplora questo progetto e scrivi il file QUADRA.md nella radice, con le istruzioni " +
  "che servono a un agente per lavorarci: a cosa serve il progetto, come si avvia, come " +
  "si lancia build, test e lint, com'è organizzato il codice, e le convenzioni da " +
  "rispettare (stile, nomi, librerie usate). Guarda davvero i file prima di scriverlo: " +
  "package.json, la struttura delle cartelle, i file di configurazione. Sii conciso e " +
  "concreto, niente frasi di riempimento. Se QUADRA.md esiste già, aggiornalo.";

module.exports = {
  COMPACT_PROMPT,
  INIT_PROMPT,
  MEMORY_FILES,
  NUDGE,
  PRIMER,
  build,
  editorContext,
  environment,
  projectMemory,
  toolCatalog,
};
