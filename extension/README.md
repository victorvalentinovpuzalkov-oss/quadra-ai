# Quadra AI per VS Code

**Quadra Code** è un agente di programmazione che gira sulla tua macchina. Non
suggerisce e non spiega soltanto: legge il progetto, applica le modifiche ai
file, lancia build, test e comandi git, e ti chiede il permesso prima di
toccare qualcosa.

Nessuna riga di codice esce dal computer: parla direttamente con Ollama.

## Requisiti

- Ollama in esecuzione (`http://127.0.0.1:11434` di default)
- Un modello scaricato. Per il codice conviene uno che supporti le **funzioni
  native**: `qwen2.5-coder`, `devstral`, `codestral`, `qwen3`. L'elenco dei
  modelli le segnala con un'icona, e chi non le ha viene avvisato.

Il sito Quadra AI (`npm run dev`) **non** serve all'agente: serve solo alla
vecchia chat in iframe, che resta disponibile.

Dopo l'installazione riavvia VS Code.

## Come si usa

<kbd>Ctrl</kbd>+<kbd>Esc</kbd> (su Mac <kbd>Cmd</kbd>+<kbd>Esc</kbd>) apre la chat
in un pannello nella colonna di destra, largo come il codice — la stessa forma di
Claude Code. Lo stesso fa un clic su **Quadra Code** nella barra di stato.
Si scrive e basta: il modello si sceglie dal pulsante in cima, non prima.

Nel campo di testo:

| Tasto | Cosa fa |
| --- | --- |
| <kbd>Invio</kbd> | manda |
| <kbd>Shift</kbd>+<kbd>Invio</kbd> | va a capo |
| <kbd>@</kbd> | allega un file del progetto, con completamento |
| <kbd>/</kbd> | comandi (vedi sotto) |
| <kbd>Esc</kbd> | ferma il turno in corso |

<kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>K</kbd> manda all'agente il file aperto e la
selezione. Il file aperto, la selezione e gli errori segnalati da VS Code
arrivano comunque nel contesto a ogni messaggio: «sistema questa funzione»
funziona senza incollare niente.

## Cosa sa fare

L'agente ha la stessa cassetta degli attrezzi di Claude Code:

| Tool | A cosa serve |
| --- | --- |
| `Read` | legge un file con i numeri di riga |
| `Write` | crea un file o lo riscrive |
| `Edit` | sostituisce una porzione esatta di testo, anche tutte le occorrenze |
| `Glob` | trova file per pattern (`**/*.ts`) |
| `Grep` | cerca nel contenuto, con ripgrep quando c'è |
| `Bash` | esegue comandi (PowerShell su Windows), anche in background |
| `BashOutput` / `KillShell` | legge e ferma i comandi lasciati girare |
| `Diagnostics` | legge errori e avvisi di TypeScript, ESLint e compagnia |
| `TodoWrite` | tiene la lista di lavoro visibile in chat |
| `Task` | manda un sotto-agente di sola lettura a rovistare nel repo |
| `NotebookEdit` | modifica le celle di un `.ipynb` |
| `WebFetch` | scarica una pagina di documentazione |

Le modifiche passano da VS Code, non da una scrittura di nascosto: finiscono
nella cronologia di annullamento (**Ctrl+Z le disfa**), rispettano i file aperti
con modifiche non salvate e fanno partire formattatori e diagnostica. Dopo ogni
modifica l'agente controlla se ha rotto qualcosa e si corregge da sé.

Ogni turno è un punto di ripristino: **annulla il turno** riporta indietro tutti
i file toccati da quella richiesta, anche cancellando i file appena creati.

## Permessi

Quattro modalità, dal pulsante in cima alla chat o da `/mode`:

| Modalità | Cosa può fare |
| --- | --- |
| **Piano** | Sola lettura. Studia il codice e propone un piano, non modifica niente. |
| **Chiedi** (default) | Chiede prima di ogni modifica e di ogni comando. |
| **Modifiche auto** | Applica le modifiche da sé, chiede per i comandi. |
| **Autonomo** | Fa tutto da sé; chiede comunque per i comandi distruttivi. |

Leggere non chiede mai il permesso, e nemmeno i comandi di sola lettura
(`git status`, `git diff`, `ls`, `cat`…). Quando chiede, la richiesta mostra il
**diff colorato** di quello che sta per cambiare: si approva vedendo, non a
scatola chiusa. **Consenti sempre** salva la regola in `quadra.agent.allow`
(`Bash(npm run:*)`, `Edit`, `Write(src/**)`); `quadra.agent.deny` vince su tutto,
modalità autonoma compresa.

## Comandi slash

| Comando | Cosa fa |
| --- | --- |
| `/clear` | nuova sessione |
| `/compact` | riassume la sessione per liberare contesto |
| `/model` `/mode` `/plan` | modello, permessi, modalità piano |
| `/init` | fa scrivere `QUADRA.md` con le istruzioni del progetto |
| `/undo` | annulla le modifiche dell'ultimo turno |
| `/resume` | riapre una sessione salvata |
| `/diff` | apre il controllo del codice sorgente |
| `/permissions` `/instructions` | apre le regole e le istruzioni |
| `/cost` | token usati (gira in locale: non costa niente) |
| `/help` | elenco dei comandi e dei tool |

Le sessioni si salvano da sole e si riaprono dal menu ☰.

## Istruzioni del progetto

Un file `QUADRA.md` nella radice (in alternativa `AGENTS.md` o `CLAUDE.md`, se
già li usi) viene letto a ogni turno: è il posto dove scrivere le regole di casa
— come si avvia il progetto, come si lanciano i test, quali convenzioni
rispettare. `/init` lo scrive per te guardando il codice.

Quando la conversazione si avvicina al limite del contesto viene riassunta da
sola, invece di farsi troncare a metà da Ollama.

## Impostazioni

| Impostazione | Default | Cosa fa |
| --- | --- | --- |
| `quadra.ollama` | `http://127.0.0.1:11434` | indirizzo di Ollama |
| `quadra.agent.model` | — | modello dell'agente |
| `quadra.agent.mode` | `ask` | permessi |
| `quadra.agent.allow` / `.deny` | `[]` | regole dei permessi |
| `quadra.agent.temperature` | `0.2` | per il codice conviene bassa |
| `quadra.agent.context` | `16384` | finestra di contesto |
| `quadra.agent.shell` | `auto` | shell del tool Bash |
| `quadra.agent.instructions` | — | istruzioni sempre aggiunte |
| `quadra.agent.unrestricted` | `true` | risposte senza filtri né disclaimer |
| `quadra.openIn` | `panel` | pannello a destra o barra laterale |

## La chat del sito

La vecchia chat in iframe è ancora lì, nella vista **Chat del sito** della barra
laterale e nei comandi `Quadra AI: Apri la chat del sito`, `Apri nel browser`,
`Scegli il modello della chat del sito`, `Equipaggia gli agenti di coding`,
`Scarica un modello`. Quella richiede il sito avviato su `quadra.url`.

## Installazione del `.vsix`

```
code --install-extension quadra-ai.vsix
```

In alternativa: VS Code → Estensioni → menu `...` → **Installa da VSIX…**
