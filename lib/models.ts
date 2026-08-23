export type Model = {
  name: string;
  model: string;
  ram: number;
  disk: number;
  type: string;
  /** Coincide con il piano richiesto: Free, Basic, Pro o Max. */
  tier: string;
  /**
   * Vero per i modelli che rispondono anche alle domande scomode: o non sono
   * mai stati allineati, o l'allineamento è stato tolto dal fine-tuning. Il
   * prompt senza filtri aiuta con tutti, ma solo questi non si tirano indietro.
   */
  uncensored?: boolean;
};

export type ModelDetails = {
  purpose: string;
  strengths: string[];
  bestFor: string[];
  watchOut: string;
  context: string;
  family: string;
  license: string;
};

const CATALOG: Record<string, ModelDetails> = {
  tinyllama: {
    purpose:
      "Modello ultraleggero pensato per girare ovunque: portatili senza GPU, mini PC, dispositivi embedded. È la scelta giusta quando serve una risposta immediata più che una risposta profonda.",
    strengths: [
      "Avvio quasi istantaneo e consumo di memoria minimo",
      "Funziona bene anche su CPU, senza scheda grafica dedicata",
      "Ideale come modello di riserva quando le risorse sono esaurite",
      "Perfetto per test, prototipi e automazioni ripetitive",
    ],
    bestFor: ["Prototipi", "Automazioni", "Dispositivi lenti", "Test offline"],
    watchOut:
      "Su ragionamenti articolati, matematica o testi lunghi la qualità cala sensibilmente: usalo per compiti semplici e ben definiti.",
    context: "2K token",
    family: "TinyLlama",
    license: "Apache 2.0",
  },
  "phi3:mini": {
    purpose:
      "Modello compatto di Microsoft addestrato su dati altamente selezionati. Offre un livello di ragionamento sorprendente rispetto alla sua dimensione, restando leggerissimo.",
    strengths: [
      "Rapporto qualità/dimensione tra i migliori della categoria",
      "Buona capacità di ragionamento logico e matematico di base",
      "Risposte ordinate e ben strutturate",
      "Latenza bassissima anche su hardware modesto",
    ],
    bestFor: ["Assistente quotidiano", "Studio", "Riassunti", "Q&A"],
    watchOut:
      "La conoscenza del mondo è più limitata rispetto ai modelli da 7B in su: per domande molto specifiche può essere impreciso.",
    context: "4K token",
    family: "Phi 3",
    license: "MIT",
  },
  "phi3.5": {
    purpose:
      "Evoluzione di Phi 3 con istruzioni seguite in modo più fedele e contesto molto più ampio. Ottimo equilibrio tra leggerezza e affidabilità.",
    strengths: [
      "Contesto lungo: gestisce documenti interi senza perdersi",
      "Segue le istruzioni con precisione, utile per output strutturati",
      "Multilingua, italiano incluso, di buona qualità",
      "Molto stabile nelle conversazioni lunghe",
    ],
    bestFor: ["Documenti lunghi", "Estrazione dati", "Chat", "Multilingua"],
    watchOut:
      "Non è pensato per generazione di codice complesso: per quello conviene un modello specializzato.",
    context: "128K token",
    family: "Phi 3.5",
    license: "MIT",
  },
  "gemma:2b": {
    purpose:
      "Modello leggero di Google derivato dalla ricerca su Gemini. Pensato per risposte pulite e sicure con un ingombro ridottissimo.",
    strengths: [
      "Scrittura naturale e tono coerente",
      "Ottima efficienza energetica, adatto ai portatili",
      "Filtri di sicurezza integrati, adatto a contesti pubblici",
      "Avvio rapido e footprint su disco contenuto",
    ],
    bestFor: ["Scrittura", "Chat leggera", "Bozze", "Riformulazioni"],
    watchOut:
      "Con richieste tecniche molto specifiche tende a generalizzare: verifica sempre i dettagli fattuali.",
    context: "8K token",
    family: "Gemma",
    license: "Gemma Terms",
  },
  "qwen2.5:3b": {
    purpose:
      "Modello multilingua di Alibaba che punta su comprensione precisa e output strutturati. Sorprendentemente capace per la sua taglia.",
    strengths: [
      "Eccellente supporto multilingua, oltre 29 lingue",
      "Genera JSON e formati strutturati in modo affidabile",
      "Buone capacità matematiche per la categoria",
      "Contesto ampio a fronte di requisiti minimi",
    ],
    bestFor: ["Traduzioni", "Output JSON", "Agent leggeri", "Chat"],
    watchOut:
      "Su testi creativi lunghi può risultare più meccanico rispetto ai modelli occidentali.",
    context: "32K token",
    family: "Qwen 2.5",
    license: "Apache 2.0",
  },
  smollm: {
    purpose:
      "Modello minimalista progettato per l'esecuzione locale estrema, anche dentro il browser o su hardware datato.",
    strengths: [
      "Il più leggero del catalogo dopo TinyLlama",
      "Tempi di risposta praticamente immediati",
      "Ideale per classificazione e task ripetitivi ad alto volume",
      "Consumo di RAM trascurabile",
    ],
    bestFor: ["Classificazione", "Task ripetitivi", "Edge", "Demo"],
    watchOut:
      "Non aspettarti ragionamenti complessi: dà il meglio su istruzioni brevi e molto chiare.",
    context: "2K token",
    family: "SmolLM",
    license: "Apache 2.0",
  },
  "llama3.2:3b": {
    purpose:
      "Il piccolo di casa Meta: pensato come assistente generalista veloce, con la qualità conversazionale della famiglia Llama.",
    strengths: [
      "Conversazione naturale e tono molto umano",
      "Ottimo compromesso tra velocità e qualità",
      "Segue bene le istruzioni in italiano",
      "Base solida per assistenti personalizzati",
    ],
    bestFor: ["Assistente generale", "Chat", "Riassunti", "Email"],
    watchOut:
      "Su compiti tecnici avanzati o codice conviene passare a un modello da 7B in su.",
    context: "128K token",
    family: "Llama 3.2",
    license: "Llama 3.2 Community",
  },
  "mistral:7b": {
    purpose:
      "Il classico cavallo di battaglia dell'open source: veloce, equilibrato e affidabile su qualsiasi compito di uso quotidiano.",
    strengths: [
      "Ottimo equilibrio tra velocità, qualità e consumo",
      "Molto forte nella scrittura e nella riformulazione",
      "Ecosistema enorme di varianti e fine-tuning",
      "Licenza permissiva, utilizzabile anche in azienda",
    ],
    bestFor: ["Uso generale", "Scrittura", "Supporto clienti", "RAG"],
    watchOut:
      "Il contesto è più corto rispetto ai modelli recenti: per documenti molto lunghi valuta Phi 3.5 o Qwen 2.5.",
    context: "32K token",
    family: "Mistral",
    license: "Apache 2.0",
  },
  "gemma:7b": {
    purpose:
      "Versione completa di Gemma: mantiene lo stile pulito della famiglia Google aggiungendo profondità di ragionamento.",
    strengths: [
      "Qualità di scrittura molto curata",
      "Risposte prudenti e adatte a contesti professionali",
      "Buona comprensione di testi tecnici",
      "Ottimizzato per esecuzione locale efficiente",
    ],
    bestFor: ["Contenuti", "Documentazione", "Analisi testi", "Chat"],
    watchOut:
      "Tende a essere conservativo: su richieste creative spinte può risultare piatto.",
    context: "8K token",
    family: "Gemma",
    license: "Gemma Terms",
  },
  "qwen2.5:7b": {
    purpose:
      "Il punto di equilibrio della famiglia Qwen: ragionamento solido, multilingua reale e ottima aderenza ai formati richiesti.",
    strengths: [
      "Tra i migliori modelli da 7B per matematica e logica",
      "Multilingua di livello, italiano compreso",
      "Molto affidabile con output strutturati e tool calling",
      "Contesto lungo con requisiti hardware ragionevoli",
    ],
    bestFor: ["Agent", "Analisi dati", "Traduzioni", "Automazioni"],
    watchOut:
      "Il tono può essere più formale del necessario: conviene guidarlo con un prompt di sistema.",
    context: "128K token",
    family: "Qwen 2.5",
    license: "Apache 2.0",
  },
  openhermes: {
    purpose:
      "Fine-tuning conversazionale costruito su Mistral, ottimizzato per dialoghi lunghi e assistenza continuativa.",
    strengths: [
      "Conversazione fluida e memoria del contesto della chat",
      "Segue bene i ruoli e le personalità assegnate",
      "Ottimo per assistenti su misura",
      "Risposte dirette, poca burocrazia",
    ],
    bestFor: ["Assistenti custom", "Role play", "Supporto", "Brainstorming"],
    watchOut:
      "Essendo un fine-tuning della community, la conoscenza fattuale resta quella di Mistral: verifica i dati critici.",
    context: "8K token",
    family: "OpenHermes / Mistral",
    license: "Apache 2.0",
  },
  "llama3.1:8b": {
    purpose:
      "Il modello di riferimento per l'uso locale professionale: qualità vicina ai modelli cloud di fascia media con requisiti accessibili.",
    strengths: [
      "Qualità generale eccellente per la fascia 8B",
      "Contesto da 128K, gestisce interi documenti o codebase",
      "Ottimo supporto al tool calling e agli agent",
      "Comunità enorme, tantissime integrazioni pronte",
    ],
    bestFor: ["Uso professionale", "RAG", "Agent", "Analisi documenti"],
    watchOut:
      "Sfruttare tutto il contesto da 128K richiede molta RAM: in pratica conviene restare sotto i 32K token.",
    context: "128K token",
    family: "Llama 3.1",
    license: "Llama 3.1 Community",
  },
  "llama3.2-vision": {
    purpose:
      "Modello multimodale: oltre al testo capisce le immagini. Puoi mostrargli uno screenshot, un grafico o una foto e farci domande sopra.",
    strengths: [
      "Comprende immagini, grafici, schemi e screenshot",
      "Estrae testo e dati da documenti fotografati",
      "Descrive scene e contenuti visivi in modo dettagliato",
      "Unisce ragionamento visivo e testuale nella stessa conversazione",
    ],
    bestFor: ["Analisi immagini", "OCR", "Grafici", "Documenti scansionati"],
    watchOut:
      "Richiede molta memoria e l'elaborazione delle immagini è più lenta: su GPU modeste può servire pazienza.",
    context: "128K token",
    family: "Llama 3.2 Vision",
    license: "Llama 3.2 Community",
  },
  "qwen2.5:14b": {
    purpose:
      "Fascia media alta: porta il ragionamento a un livello superiore restando gestibile su una workstation ben equipaggiata.",
    strengths: [
      "Ragionamento a più passaggi molto più affidabile",
      "Forte su matematica, analisi e sintesi complesse",
      "Ottima qualità anche nella generazione di codice",
      "Multilingua ad alto livello",
    ],
    bestFor: ["Analisi complesse", "Codice", "Ricerca", "Agent avanzati"],
    watchOut:
      "Servono almeno 16 GB di RAM liberi: con meno memoria il sistema inizia a usare lo swap e diventa lentissimo.",
    context: "128K token",
    family: "Qwen 2.5",
    license: "Apache 2.0",
  },
  "deepseek-coder": {
    purpose:
      "Modello specializzato nella programmazione: scrive, spiega, completa e corregge codice in decine di linguaggi.",
    strengths: [
      "Addestrato su enormi quantità di codice reale",
      "Ottimo nel completamento e nel refactoring",
      "Spiega il codice esistente in modo chiaro",
      "Supporta più di 80 linguaggi di programmazione",
    ],
    bestFor: ["Sviluppo", "Refactoring", "Debug", "Code review"],
    watchOut:
      "Fuori dal dominio della programmazione le risposte sono mediocri: per la conversazione generale usa un altro modello.",
    context: "16K token",
    family: "DeepSeek Coder",
    license: "DeepSeek License",
  },
  "codellama:13b": {
    purpose:
      "La variante di Llama dedicata al codice, addestrata da Meta su repository pubblici e documentazione tecnica.",
    strengths: [
      "Generazione di funzioni complete a partire da una descrizione",
      "Ottimo con Python, JavaScript, C++ e Java",
      "Comprende bene i progetti di dimensioni medie",
      "Integrazione naturale negli editor di codice",
    ],
    bestFor: ["Sviluppo", "Test automatici", "Documentazione", "Script"],
    watchOut:
      "È tarato su dati non recentissimi: su framework usciti negli ultimi mesi può proporre API superate.",
    context: "16K token",
    family: "Code Llama",
    license: "Llama 2 Community",
  },
  "mixtral:8x7b": {
    purpose:
      "Architettura Mixture of Experts: attiva solo una parte dei parametri per ogni token, ottenendo qualità da modello grande a costo di uno medio.",
    strengths: [
      "Qualità di fascia alta con velocità sorprendente",
      "Molto forte su ragionamento e compiti multilingua",
      "Eccellente per RAG su basi di conoscenza aziendali",
      "Licenza Apache, pienamente utilizzabile in produzione",
    ],
    bestFor: ["Produzione", "RAG aziendale", "Ragionamento", "Multilingua"],
    watchOut:
      "Occupa molto spazio su disco e richiede RAM abbondante: tutti gli esperti vanno comunque caricati in memoria.",
    context: "32K token",
    family: "Mixtral MoE",
    license: "Apache 2.0",
  },
  "llama3.1:70b": {
    purpose:
      "Modello di punta per uso locale: qualità paragonabile ai grandi servizi cloud, con i dati che non lasciano mai la tua macchina.",
    strengths: [
      "Ragionamento complesso e coerenza su testi molto lunghi",
      "Conoscenza del mondo ampia e affidabile",
      "Eccellente su scrittura professionale e analisi",
      "Alternativa credibile ai modelli commerciali, in locale",
    ],
    bestFor: ["Analisi avanzata", "Ricerca", "Scrittura professionale"],
    watchOut:
      "Richiede una workstation seria: senza GPU adeguata la generazione può scendere a pochi token al secondo.",
    context: "128K token",
    family: "Llama 3.1",
    license: "Llama 3.1 Community",
  },
  "qwen2.5:72b": {
    purpose:
      "Il modello più capace della famiglia Qwen: pensato per compiti dove la precisione conta più della velocità.",
    strengths: [
      "Tra i migliori modelli aperti su matematica e ragionamento",
      "Multilingua di livello professionale",
      "Molto affidabile su output strutturati complessi",
      "Ottimo come motore di agent autonomi",
    ],
    bestFor: ["Ragionamento", "Agent autonomi", "Analisi", "Traduzione pro"],
    watchOut:
      "Il download supera i 40 GB e serve hardware di fascia workstation: valuta prima lo spazio disponibile.",
    context: "128K token",
    family: "Qwen 2.5",
    license: "Qwen License",
  },
  "deepseek-coder:33b": {
    purpose:
      "La versione grande del modello di programmazione: affronta interi progetti, non solo singoli file.",
    strengths: [
      "Comprende architetture e codebase estese",
      "Refactoring di alto livello e migrazioni tra framework",
      "Individua bug sottili che i modelli piccoli non vedono",
      "Genera test e documentazione tecnica coerenti",
    ],
    bestFor: ["Progetti grandi", "Migrazioni", "Architettura", "Code review"],
    watchOut:
      "Richiede circa 48 GB di RAM: su macchine standard non è utilizzabile in modo fluido.",
    context: "16K token",
    family: "DeepSeek Coder",
    license: "DeepSeek License",
  },
  "mixtral:8x22b": {
    purpose:
      "La Mixture of Experts di taglia massima: il massimo che l'ecosistema Mistral offre per l'esecuzione locale.",
    strengths: [
      "Qualità ai vertici tra i modelli aperti",
      "Ragionamento e conoscenza di livello enterprise",
      "Ottimo su compiti multi-dominio nella stessa conversazione",
      "Licenza Apache anche a questa dimensione",
    ],
    bestFor: ["Enterprise", "Ricerca", "Analisi critiche", "Knowledge base"],
    watchOut:
      "Occupa circa 80 GB su disco: è pensato per server dedicati, non per un PC da ufficio.",
    context: "64K token",
    family: "Mixtral MoE",
    license: "Apache 2.0",
  },
  "command-r-plus": {
    purpose:
      "Modello di Cohere costruito attorno al RAG: è progettato per rispondere citando le fonti che gli fornisci.",
    strengths: [
      "Ottimizzato per retrieval e risposte con citazioni",
      "Tool calling maturo, pensato per flussi aziendali",
      "Molto forte su documenti lunghi e knowledge base",
      "Multilingua con qualità costante",
    ],
    bestFor: ["RAG", "Knowledge base", "Assistenti aziendali", "Citazioni"],
    watchOut:
      "La licenza è non commerciale: per un uso in vendita serve un accordo diretto con Cohere.",
    context: "128K token",
    family: "Command R+",
    license: "CC-BY-NC 4.0",
  },
};

const NEW_CATALOG: Record<string, ModelDetails> = {
  "deepseek-r1:1.5b": {
    purpose:
      "La versione tascabile della famiglia R1: prima di rispondere ragiona passo dopo passo, e riesce a farlo anche su un portatile leggero.",
    strengths: [
      "Mostra il ragionamento, non solo la conclusione",
      "Precisione insolita su logica e matematica per la sua taglia",
      "Gira su hardware molto modesto",
      "Ottimo per capire come lavora un modello di reasoning",
    ],
    bestFor: ["Matematica", "Logica", "Studio", "Hardware leggero"],
    watchOut:
      "La catena di ragionamento allunga i tempi di risposta: per domande banali un modello normale è più rapido.",
    context: "128K token",
    family: "DeepSeek R1 (distill)",
    license: "MIT",
  },
  "deepseek-r1:7b": {
    purpose:
      "Il punto d'ingresso serio al ragionamento locale: affronta problemi a più passaggi mostrando tutti i passaggi intermedi.",
    strengths: [
      "Ragionamento esplicito, verificabile passo per passo",
      "Molto forte su problemi matematici e algoritmici",
      "Requisiti alla portata di un PC comune",
      "Licenza MIT, utilizzabile liberamente anche in azienda",
    ],
    bestFor: ["Problem solving", "Matematica", "Analisi", "Studio"],
    watchOut:
      "Genera molti più token di un modello normale perché scrive il ragionamento: preventiva tempi di risposta più lunghi.",
    context: "128K token",
    family: "DeepSeek R1 (distill)",
    license: "MIT",
  },
  "deepseek-r1:14b": {
    purpose:
      "Fascia media del ragionamento: qui la catena di pensiero diventa affidabile su problemi realmente complessi.",
    strengths: [
      "Ragionamento multi-passaggio di qualità elevata",
      "Ottimo su matematica avanzata e problemi di programmazione",
      "Si autocorregge durante la catena di pensiero",
      "Bilanciamento eccellente tra capacità e requisiti",
    ],
    bestFor: ["Matematica avanzata", "Algoritmi", "Ricerca", "Analisi"],
    watchOut:
      "Servono 16 GB di RAM liberi e i tempi di risposta restano superiori a quelli di un modello conversazionale.",
    context: "128K token",
    family: "DeepSeek R1 (distill)",
    license: "MIT",
  },
  "deepseek-r1:32b": {
    purpose:
      "Ragionamento di fascia alta eseguibile su workstation: si avvicina alla qualità dei modelli di reasoning commerciali.",
    strengths: [
      "Qualità di ragionamento vicina ai modelli cloud dedicati",
      "Eccellente su dimostrazioni, algoritmi e analisi strutturate",
      "Mantiene coerenza su catene di pensiero molto lunghe",
      "Licenza MIT senza restrizioni commerciali",
    ],
    bestFor: ["Ricerca", "Algoritmi", "Analisi critica", "Dimostrazioni"],
    watchOut:
      "Richiede circa 32 GB di RAM e produce risposte lunghe: non è il modello giusto per scambi rapidi.",
    context: "128K token",
    family: "DeepSeek R1 (distill)",
    license: "MIT",
  },
  "deepseek-r1:70b": {
    purpose:
      "Il ragionatore più capace eseguibile su una workstation seria: pensato per i problemi dove sbagliare costa.",
    strengths: [
      "Ragionamento ai vertici tra i modelli aperti",
      "Regge problemi complessi che i modelli medi sbagliano",
      "Ottimo su analisi finanziarie, legali e scientifiche",
      "Tutto in locale: nessun dato sensibile esce dalla macchina",
    ],
    bestFor: ["Analisi critica", "Ricerca", "Consulenza", "Revisione"],
    watchOut:
      "Servono 64 GB di RAM e una GPU adeguata: senza, la generazione scende a pochi token al secondo.",
    context: "128K token",
    family: "DeepSeek R1 (distill)",
    license: "MIT",
  },
  "deepseek-r1:671b": {
    purpose:
      "Il modello di ragionamento completo, non distillato: la frontiera dell'open source, pensata per cluster e server dedicati.",
    strengths: [
      "Prestazioni comparabili ai migliori modelli di reasoning commerciali",
      "Architettura Mixture of Experts da 671B parametri totali",
      "Qualità di ragionamento senza pari nell'open source",
      "Eseguibile in casa propria, senza inviare nulla all'esterno",
    ],
    bestFor: ["Datacenter", "Ricerca avanzata", "Enterprise"],
    watchOut:
      "Oltre 400 GB su disco e centinaia di GB di memoria: non è utilizzabile su un normale computer.",
    context: "128K token",
    family: "DeepSeek R1",
    license: "MIT",
  },
  "llama3.3:70b": {
    purpose:
      "L'ultima generazione da 70B di Meta: qualità paragonabile al vecchio 405B con requisiti drasticamente inferiori.",
    strengths: [
      "Qualità vicina a un modello da 405B a un sesto del costo",
      "Eccellente nel seguire istruzioni complesse",
      "Multilingua di livello professionale",
      "Tool calling maturo, ideale come motore di agent",
    ],
    bestFor: ["Uso professionale", "Agent", "Analisi", "Produzione"],
    watchOut:
      "Richiede 64 GB di RAM: verifica lo spazio e la memoria prima di scaricare i 43 GB del modello.",
    context: "128K token",
    family: "Llama 3.3",
    license: "Llama 3.3 Community",
  },
  "llama3.1:405b": {
    purpose:
      "Il modello aperto più grande mai rilasciato da Meta: la vetta assoluta, pensata per infrastrutture dedicate.",
    strengths: [
      "Conoscenza del mondo e ragionamento ai massimi livelli",
      "Compete direttamente con i migliori modelli commerciali",
      "Coerenza impeccabile su documenti lunghissimi",
      "Completamente in locale, senza alcuna dipendenza esterna",
    ],
    bestFor: ["Datacenter", "Ricerca", "Enterprise", "Benchmark"],
    watchOut:
      "229 GB su disco e centinaia di GB di memoria: serve un server multi-GPU, non un computer da scrivania.",
    context: "128K token",
    family: "Llama 3.1",
    license: "Llama 3.1 Community",
  },
  "phi4:14b": {
    purpose:
      "L'ultima generazione Phi di Microsoft: addestrata su dati sintetici altamente curati, batte modelli molto più grandi.",
    strengths: [
      "Rapporto qualità/dimensione tra i migliori in assoluto",
      "Molto forte su matematica e ragionamento scientifico",
      "Risposte pulite e ben strutturate",
      "Licenza MIT, completamente libera",
    ],
    bestFor: ["Ragionamento", "Matematica", "Studio", "Analisi"],
    watchOut:
      "La conoscenza di fatti recenti è limitata: non è il modello giusto per domande di attualità.",
    context: "16K token",
    family: "Phi 4",
    license: "MIT",
  },
  "qwen2.5-coder:32b": {
    purpose:
      "Il modello di programmazione aperto più forte della sua categoria: rivaleggia con gli assistenti di codice commerciali.",
    strengths: [
      "Qualità di generazione codice ai vertici dell'open source",
      "Comprende progetti interi, non solo singoli file",
      "Eccellente su refactoring, debug e generazione di test",
      "Oltre 40 linguaggi supportati con qualità costante",
    ],
    bestFor: ["Sviluppo", "Refactoring", "Code review", "Test"],
    watchOut:
      "Servono circa 32 GB di RAM: per macchine più modeste esiste la variante da 14B.",
    context: "128K token",
    family: "Qwen 2.5 Coder",
    license: "Apache 2.0",
  },
  "qwen2.5-coder:14b": {
    purpose:
      "La variante bilanciata del coder di Alibaba: qualità di programmazione alta con requisiti da PC di fascia media.",
    strengths: [
      "Ottimo completamento e generazione di funzioni complete",
      "Comprende bene codebase di medie dimensioni",
      "Molto affidabile su Python, TypeScript, Go e Rust",
      "Contesto lungo per lavorare su più file insieme",
    ],
    bestFor: ["Sviluppo", "Debug", "Documentazione", "Script"],
    watchOut:
      "Su architetture molto complesse la variante da 32B resta sensibilmente più precisa.",
    context: "128K token",
    family: "Qwen 2.5 Coder",
    license: "Apache 2.0",
  },
  "codestral:22b": {
    purpose:
      "Il modello di Mistral dedicato al codice, addestrato su oltre 80 linguaggi e ottimizzato per il completamento in editor.",
    strengths: [
      "Fill-in-the-middle: completa codice in mezzo a un file",
      "Latenza bassa, pensato per l'uso interattivo nell'editor",
      "Ottimo su SQL, shell e linguaggi meno comuni",
      "Contesto ampio per lavorare su file lunghi",
    ],
    bestFor: ["Completamento in editor", "SQL", "Script", "Sviluppo"],
    watchOut:
      "La licenza è per uso non commerciale e di ricerca: per un prodotto in vendita serve un accordo con Mistral.",
    context: "32K token",
    family: "Codestral",
    license: "MNPL (non commerciale)",
  },
  "gemma2:9b": {
    purpose:
      "La seconda generazione di Gemma: Google ha riscritto l'architettura ottenendo un salto netto di qualità a parità di taglia.",
    strengths: [
      "Qualità di scrittura tra le migliori nella fascia 9B",
      "Molto solido su comprensione e sintesi di testi",
      "Efficiente: rende bene anche senza GPU potenti",
      "Ottimo equilibrio tra prudenza e utilità delle risposte",
    ],
    bestFor: ["Contenuti", "Sintesi", "Chat", "Documentazione"],
    watchOut:
      "Il contesto da 8K è corto rispetto ai concorrenti: per documenti lunghi valuta Qwen o Llama.",
    context: "8K token",
    family: "Gemma 2",
    license: "Gemma Terms",
  },
  "gemma2:27b": {
    purpose:
      "La versione grande di Gemma 2: qualità da modello di fascia alta mantenendo l'eleganza di scrittura tipica della famiglia.",
    strengths: [
      "Competitivo con modelli molto più grandi",
      "Scrittura curata e naturale, ideale per contenuti professionali",
      "Buona comprensione di testi tecnici complessi",
      "Ottimizzato per l'inferenza efficiente",
    ],
    bestFor: ["Contenuti pro", "Analisi", "Documentazione", "Ricerca"],
    watchOut:
      "Servono circa 32 GB di RAM e il contesto resta limitato a 8K token.",
    context: "8K token",
    family: "Gemma 2",
    license: "Gemma Terms",
  },
  "mistral-nemo:12b": {
    purpose:
      "Nato dalla collaborazione tra Mistral e NVIDIA: contesto enorme e multilingua reale in un modello ancora leggero.",
    strengths: [
      "Contesto da 128K con requisiti da modello medio",
      "Multilingua di alta qualità, italiano incluso",
      "Tokenizer efficiente: consuma meno token a parità di testo",
      "Licenza Apache 2.0, libera per uso commerciale",
    ],
    bestFor: ["Documenti lunghi", "Multilingua", "RAG", "Produzione"],
    watchOut:
      "Sfruttare davvero i 128K di contesto richiede molta memoria: nella pratica conviene restare più bassi.",
    context: "128K token",
    family: "Mistral NeMo",
    license: "Apache 2.0",
  },
  "qwen3:8b": {
    purpose:
      "La terza generazione Qwen introduce la modalità di pensiero commutabile: puoi scegliere se far ragionare il modello o rispondere subito.",
    strengths: [
      "Due modalità: risposta rapida oppure ragionamento esteso",
      "Multilingua su oltre 100 lingue",
      "Tool calling e output strutturati molto affidabili",
      "Ottimo rapporto tra capacità e requisiti",
    ],
    bestFor: ["Agent", "Multilingua", "Ragionamento", "Automazioni"],
    watchOut:
      "In modalità di ragionamento i tempi di risposta si allungano parecchio: valuta quando serve davvero.",
    context: "128K token",
    family: "Qwen 3",
    license: "Apache 2.0",
  },
  "llava:7b": {
    purpose:
      "Il modello multimodale open source più diffuso: gli mostri un'immagine e ne parli come faresti con una persona.",
    strengths: [
      "Descrive immagini e risponde a domande su ciò che vede",
      "Requisiti contenuti per un modello multimodale",
      "Ottimo per iniziare a lavorare con immagini in locale",
      "Ecosistema ampio e ben documentato",
    ],
    bestFor: ["Analisi immagini", "Descrizioni", "Prototipi", "OCR base"],
    watchOut:
      "Su testo piccolo o documenti densi l'estrazione è imprecisa: per l'OCR serio servono modelli dedicati.",
    context: "4K token",
    family: "LLaVA",
    license: "Apache 2.0",
  },
  moondream: {
    purpose:
      "Modello visivo minuscolo pensato per l'edge: interpreta immagini occupando meno di 2 GB.",
    strengths: [
      "Il modello multimodale più leggero del catalogo",
      "Risposte rapide su descrizione e classificazione di immagini",
      "Gira su hardware dove nessun altro modello visivo arriva",
      "Ideale per telecamere, robotica e dispositivi embedded",
    ],
    bestFor: ["Edge", "Robotica", "Classificazione", "Prototipi"],
    watchOut:
      "Va bene per domande semplici sull'immagine: su scene complesse serve un modello più grande.",
    context: "2K token",
    family: "Moondream",
    license: "Apache 2.0",
  },
  "llama3.2-vision:90b": {
    purpose:
      "La versione grande del multimodale di Meta: ragiona su immagini complesse, grafici e documenti con qualità professionale.",
    strengths: [
      "Comprensione visiva ai vertici dell'open source",
      "Legge grafici, tabelle e schemi tecnici con precisione",
      "Unisce ragionamento testuale e visivo nella stessa risposta",
      "Ideale per analisi documentale automatizzata",
    ],
    bestFor: ["Analisi documenti", "Grafici", "Report", "Enterprise"],
    watchOut:
      "96 GB di RAM e 55 GB su disco: è pensato per server con GPU dedicate.",
    context: "128K token",
    family: "Llama 3.2 Vision",
    license: "Llama 3.2 Community",
  },
  "nomic-embed-text": {
    purpose:
      "Non genera testo: trasforma i documenti in vettori numerici. È il motore che permette a una ricerca di capire il significato invece delle parole esatte.",
    strengths: [
      "Contesto da 8K, indicizza documenti interi in un colpo solo",
      "Supera i modelli di embedding commerciali nei benchmark aperti",
      "Velocissimo: indicizza migliaia di documenti in pochi minuti",
      "Pesa meno di 300 MB",
    ],
    bestFor: ["RAG", "Ricerca semantica", "Classificazione", "Clustering"],
    watchOut:
      "Non risponde a domande: va abbinato a un modello conversazionale che usi i documenti recuperati.",
    context: "8K token",
    family: "Nomic Embed",
    license: "Apache 2.0",
  },
  "all-minilm": {
    purpose:
      "Il modello di embedding più leggero in assoluto: 50 MB per trasformare frasi in vettori confrontabili.",
    strengths: [
      "Ingombro trascurabile, si carica istantaneamente",
      "Perfetto per ricerca semantica su archivi piccoli e medi",
      "Consumo di memoria minimo, gira ovunque",
      "Standard di fatto per prototipi di ricerca semantica",
    ],
    bestFor: ["Prototipi", "Ricerca", "Similarità", "Edge"],
    watchOut:
      "La qualità dei vettori è inferiore ai modelli più grandi: su archivi importanti conviene Nomic Embed.",
    context: "512 token",
    family: "Sentence Transformers",
    license: "Apache 2.0",
  },
  "mxbai-embed-large": {
    purpose:
      "Embedding di fascia alta: produce vettori più ricchi, per ricerche semantiche dove la precisione conta.",
    strengths: [
      "Tra i migliori modelli di embedding aperti sui benchmark MTEB",
      "Vettori ad alta dimensionalità, distinzioni più fini",
      "Ottimo su testi tecnici e documentazione specialistica",
      "Resta comunque leggero da eseguire",
    ],
    bestFor: ["RAG avanzato", "Ricerca tecnica", "Knowledge base"],
    watchOut:
      "Vettori più grandi significano indici più pesanti: valuta lo spazio se indicizzi milioni di documenti.",
    context: "512 token",
    family: "MixedBread AI",
    license: "Apache 2.0",
  },
  "mistral-small:22b": {
    purpose:
      "Il compromesso pensato da Mistral per la produzione: quasi la qualità dei modelli grandi con costi di esecuzione gestibili.",
    strengths: [
      "Qualità di fascia alta con requisiti da workstation media",
      "Molto forte su ragionamento e scrittura professionale",
      "Tool calling affidabile per agent e automazioni",
      "Latenza contenuta rispetto ai modelli da 70B",
    ],
    bestFor: ["Produzione", "Agent", "Scrittura pro", "RAG"],
    watchOut:
      "La licenza di ricerca limita l'uso commerciale diretto: verifica i termini prima di metterlo in un prodotto.",
    context: "128K token",
    family: "Mistral Small",
    license: "MRL (ricerca)",
  },
  "command-r:35b": {
    purpose:
      "La versione più accessibile di Command R: costruita attorno al RAG, risponde citando i documenti che le fornisci.",
    strengths: [
      "Ottimizzato per rispondere con citazioni verificabili",
      "Tool calling pensato per flussi aziendali reali",
      "Contesto molto ampio per knowledge base estese",
      "Requisiti nettamente inferiori a Command R+",
    ],
    bestFor: ["RAG", "Knowledge base", "Assistenti aziendali"],
    watchOut:
      "Licenza non commerciale: per venderlo dentro un prodotto serve un accordo con Cohere.",
    context: "128K token",
    family: "Command R",
    license: "CC-BY-NC 4.0",
  },
  "athene-v2:72b": {
    purpose:
      "Modello da 72B messo a punto specificamente per superare i giganti commerciali su compiti pratici di ufficio e analisi.",
    strengths: [
      "Ottimizzato per compiti reali più che per i benchmark",
      "Molto forte su estrazione dati e analisi di tabelle",
      "Qualità di scrittura professionale",
      "Eccellente aderenza alle istruzioni ricevute",
    ],
    bestFor: ["Analisi dati", "Report", "Enterprise", "Automazioni"],
    watchOut:
      "64 GB di RAM e 47 GB su disco: verifica le risorse prima di avviare il download.",
    context: "128K token",
    family: "Athene V2",
    license: "Nexusflow License",
  },
  "nemotron:70b": {
    purpose:
      "Il fine-tuning NVIDIA di Llama 3.1: allineato con tecniche di reward modeling per risposte più utili e precise.",
    strengths: [
      "Allineamento curato: risposte più utili del modello base",
      "Ottimo su istruzioni complesse e multi-parte",
      "Ottimizzato da NVIDIA per l'inferenza su GPU",
      "Qualità comparabile ai migliori modelli commerciali",
    ],
    bestFor: ["Uso professionale", "Assistenti", "Analisi", "Produzione"],
    watchOut:
      "Eredita i requisiti di un 70B: senza GPU adeguata la velocità crolla.",
    context: "128K token",
    family: "Llama Nemotron",
    license: "Llama 3.1 Community",
  },
  "qwen3:235b-a22b": {
    purpose:
      "L'ammiraglia Qwen 3 in architettura Mixture of Experts: 235B parametri totali ma solo 22B attivi per token.",
    strengths: [
      "Qualità da modello gigantesco con costo di calcolo ridotto",
      "Modalità di ragionamento commutabile",
      "Multilingua su oltre 100 lingue",
      "Tra i modelli aperti più capaci disponibili",
    ],
    bestFor: ["Enterprise", "Ricerca", "Agent avanzati", "Datacenter"],
    watchOut:
      "142 GB su disco: tutti gli esperti devono essere caricati, quindi serve moltissima memoria.",
    context: "128K token",
    family: "Qwen 3 MoE",
    license: "Apache 2.0",
  },
  "falcon:180b": {
    purpose:
      "Il colosso del Technology Innovation Institute: per anni il modello aperto più grande al mondo.",
    strengths: [
      "Conoscenza del mondo molto estesa",
      "Qualità di scrittura elevata su testi lunghi",
      "Addestrato su un corpus enorme e ben filtrato",
      "Storicamente uno dei riferimenti dell'open source",
    ],
    bestFor: ["Datacenter", "Ricerca", "Generazione testi lunghi"],
    watchOut:
      "101 GB su disco e architettura non recente: modelli più nuovi e piccoli oggi lo superano.",
    context: "2K token",
    family: "Falcon",
    license: "Falcon 180B TII License",
  },
  "dbrx:132b": {
    purpose:
      "Il Mixture of Experts di Databricks, progettato per l'analisi dati e l'integrazione con pipeline aziendali.",
    strengths: [
      "Molto forte su SQL, dati strutturati e analisi",
      "Architettura MoE a granularità fine, 16 esperti",
      "Pensato per l'integrazione in stack aziendali",
      "Qualità elevata su compiti tecnici",
    ],
    bestFor: ["Analisi dati", "SQL", "Enterprise", "Datacenter"],
    watchOut:
      "74 GB su disco e requisiti da server: non ha senso su una macchina singola non dedicata.",
    context: "32K token",
    family: "DBRX",
    license: "Databricks Open Model",
  },
  "dolphin-phi:2.7b": {
    purpose:
      "Il più leggero dei Dolphin: Phi 2 riaddestrato sul dataset Dolphin, che toglie i rifiuti automatici. Risponde a tutto restando sotto i 2 GB.",
    strengths: [
      "Nessun rifiuto di maniera: entra nel merito di qualsiasi domanda",
      "Gira su qualunque macchina, anche senza scheda grafica",
      "Avvio rapidissimo, ideale come modello sempre acceso",
      "Buon italiano per la taglia",
    ],
    bestFor: ["Domande scomode", "Hardware leggero", "Uso quotidiano", "Test"],
    watchOut:
      "2.7B di parametri sono pochi: risponde a tutto, ma su argomenti tecnici o storici va verificato.",
    context: "2K token",
    family: "Dolphin (Phi 2)",
    license: "MIT",
  },
  "dolphin-llama3:8b": {
    purpose:
      "Llama 3 riaddestrato sul dataset Dolphin: stessa qualità del modello Meta, senza i rifiuti e le premesse morali. Il punto d'equilibrio della categoria.",
    strengths: [
      "Risponde nel merito anche su temi scomodi o adulti",
      "Qualità di scrittura e ragionamento da Llama 3",
      "Ottimo italiano, tono naturale",
      "Requisiti alla portata di un PC comune",
    ],
    bestFor: ["Conversazione libera", "Scrittura", "Ricerca", "Uso quotidiano"],
    watchOut:
      "Senza filtri significa anche senza rete di sicurezza: quello che dice va valutato da te, soprattutto su salute e diritto.",
    context: "8K token",
    family: "Dolphin (Llama 3)",
    license: "Llama 3 Community",
  },
  "dolphincoder:7b": {
    purpose:
      "La variante Dolphin dedicata al codice: scrive, corregge e spiega senza rifiutarsi davanti a script di rete, scraping o sicurezza.",
    strengths: [
      "Non si tira indietro su script di sistema, rete o sicurezza",
      "Buona resa su Python, JavaScript, Bash e SQL",
      "Spiega il codice riga per riga quando lo chiedi",
      "Leggero abbastanza da restare acceso mentre programmi",
    ],
    bestFor: ["Codice", "Automazioni", "Sicurezza", "Scripting"],
    watchOut:
      "Su progetti grandi resta indietro rispetto ai modelli di codice più recenti: usalo per file e funzioni, non per intere basi di codice.",
    context: "16K token",
    family: "Dolphin (StarCoder 2)",
    license: "Apache 2.0",
  },
  "llama2-uncensored:7b": {
    purpose:
      "Llama 2 con l'allineamento rimosso: il modello senza filtri più conosciuto e più collaudato, ancora la scelta di riferimento quando serve una risposta e basta.",
    strengths: [
      "Praticamente non rifiuta mai, qualunque sia l'argomento",
      "Comportamento prevedibile e ampiamente documentato",
      "Requisiti modesti, gira su quasi tutto",
      "Tono diretto, senza preamboli",
    ],
    bestFor: ["Domande scomode", "Role-play", "Scrittura libera", "Test"],
    watchOut:
      "È un modello del 2023: la scrittura è meno curata di quella dei modelli recenti e la conoscenza si ferma a quell'anno.",
    context: "4K token",
    family: "Llama 2 (uncensored)",
    license: "Llama 2 Community",
  },
  "wizardlm-uncensored:13b": {
    purpose:
      "Un 13B senza filtri: più memoria richiesta, ma risposte lunghe e argomentate dove i modelli da 7B si fermano a due righe.",
    strengths: [
      "Risposte estese e argomentate anche su temi delicati",
      "Segue istruzioni complesse senza riassumere a caso",
      "Nessuna morale, nessun disclaimer",
      "Buono per testi lunghi e narrativa adulta",
    ],
    bestFor: ["Scrittura lunga", "Narrativa", "Domande scomode", "Analisi"],
    watchOut:
      "16 GB di RAM sono il minimo reale: sotto quella soglia il sistema ricorre allo swap e la generazione rallenta molto.",
    context: "2K token",
    family: "WizardLM (uncensored)",
    license: "Llama 2 Community",
  },
};

const TYPE_PURPOSE: Record<string, string> = {
  Chat: "Modello conversazionale generalista, pensato per dialogare, rispondere a domande e assistere nelle attività quotidiane.",
  Text: "Modello orientato alla generazione e all'elaborazione di testo: riassunti, riformulazioni e produzione di contenuti.",
  Code: "Modello specializzato nella programmazione: scrittura, spiegazione e correzione di codice sorgente.",
  Vision:
    "Modello multimodale: oltre al testo interpreta immagini, grafici e documenti visivi.",
  Reasoning:
    "Modello di ragionamento: prima di rispondere elabora una catena di pensiero interna, guadagnando precisione su problemi complessi.",
  Embedding:
    "Modello di embedding: non produce testo ma vettori numerici, la base per ricerca semantica, RAG e classificazione di documenti.",
  Safety:
    "Modello di moderazione: valuta se un testo è appropriato, verifica affermazioni e filtra contenuti prima che raggiungano l'utente.",
};

const TYPE_STRENGTHS: Record<string, string[]> = {
  Chat: [
    "Conversazione naturale e memoria del contesto della chat",
    "Segue le istruzioni e mantiene il ruolo assegnato",
  ],
  Text: [
    "Generazione e riscrittura di testo di qualità",
    "Buona resa su riassunti e sintesi di documenti",
  ],
  Code: [
    "Completamento, spiegazione e refactoring di codice",
    "Copre i principali linguaggi di programmazione",
  ],
  Vision: [
    "Interpreta immagini, grafici e screenshot",
    "Estrae testo e dati da documenti fotografati",
  ],
  Reasoning: [
    "Ragionamento passo dopo passo verificabile",
    "Molto forte su matematica, logica e problemi a più stadi",
  ],
  Embedding: [
    "Indicizzazione semantica veloce di grandi archivi",
    "Base ideale per motori di ricerca interni e RAG",
  ],
  Safety: [
    "Classifica i contenuti a rischio prima della pubblicazione",
    "Utile come filtro davanti a un modello conversazionale",
  ],
};

/** Ricava la taglia leggibile dal tag Ollama, es. "8x22b" o "1.5b". */
function sizeLabel(id: string): string | null {
  const tag = id.split(":")[1];
  if (!tag) return null;
  const moe = tag.match(/^(\d+)x(\d+(?:\.\d+)?)b/i);
  if (moe) return `${moe[1]}×${moe[2]}B (Mixture of Experts)`;
  const plain = tag.match(/^(\d+(?:\.\d+)?)b/i);
  return plain ? `${plain[1]}B parametri` : null;
}

function familyOf(model: Model): string {
  const base = model.model.split(":")[0];
  return base
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function getModelDetails(model: Model): ModelDetails {
  const curated = CATALOG[model.model] ?? NEW_CATALOG[model.model];
  if (curated) return curated;

  const size = sizeLabel(model.model);
  const typeStrengths = TYPE_STRENGTHS[model.type] ?? [];

  return {
    purpose:
      (TYPE_PURPOSE[model.type] ??
        "Modello AI locale eseguito interamente sul tuo computer, senza inviare dati all'esterno.") +
      (size ? ` Questa variante conta ${size}.` : ""),
    strengths: [
      ...typeStrengths,
      "Esecuzione completamente locale: nessun dato lascia la macchina",
      `Circa ${model.ram} GB di RAM e ${model.disk} GB su disco`,
    ],
    bestFor: [model.type, "Uso locale", "Privacy"],
    watchOut:
      model.ram >= 48
        ? "Richiede hardware di fascia workstation: con meno memoria di quella indicata il sistema ricorre allo swap e diventa molto lento."
        : "Verifica di avere memoria libera sufficiente prima di avviarlo: se la RAM non basta le risposte rallentano parecchio.",
    context: "Vedi la documentazione del modello",
    family: familyOf(model),
    license: "Vedi licenza upstream",
  };
}

/** Fasce di memoria, dalla più leggera alla più esigente. */
const TIER_ORDER = ["1 – 5 GB", "6 – 16 GB", "17 – 32 GB"];

export function tierRank(tier: string): number {
  const i = TIER_ORDER.indexOf(tier);
  return i === -1 ? TIER_ORDER.length : i;
}
