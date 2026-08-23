"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import PageHeader from "./PageHeader";
import Markdown from "./Markdown";
import {
  IconChat,
  IconClose,
  IconFile,
  IconMic,
  IconPaperclip,
  IconPlus,
  IconSend,
  IconStop,
  IconTrash,
} from "./Icons";
import type { Model } from "../lib/models";
import { useI18n } from "../lib/i18n";
import { languageInstruction } from "../lib/languages";
import {
  buildPrompt,
  formatSize,
  imagesOf,
  readAttachment,
  type Attachment,
} from "../lib/attachments";
import {
  createRecognition,
  readTranscript,
  useDictationSupported,
  type Recognition,
} from "../lib/dictation";
import {
  SPEED_PRESETS,
  UNRESTRICTED_PROMPT,
  UNRESTRICTED_RETRY_SYSTEM,
  looksLikeRefusal,
  unrestrictedPrefill,
  titleFrom,
  uid,
  useConversations,
  useSettings,
  type Conversation,
  type StoredMessage,
} from "../lib/store";

type Stats = { tokens: number; seconds: number; firstToken: number };

export default function ChatView() {
  const searchParams = useSearchParams();
  const requestedModel = searchParams.get("model") ?? "";
  // `?only=code` (usato dall'estensione VS Code) restringe la scelta ai modelli di quel tipo.
  const onlyType = (searchParams.get("only") ?? "").toLowerCase();
  // `?models=a,b,c` limita la scelta agli agenti equipaggiati nell'estensione.
  const allowList = useMemo(() => {
    const raw = (searchParams.get("models") ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    // Accettiamo sia `nome` che `nome:latest`, come fa Ollama.
    return raw.flatMap((id) => [id, id.includes(":") ? id : `${id}:latest`]);
  }, [searchParams]);

  // `?embed=1`: la chat gira dentro un pannello stretto (l'estensione VS Code).
  // Marchiamo il documento e il CSS toglie il cromo del sito, lasciando solo
  // la conversazione. Il flag sta sull'elemento radice perché il layout da
  // ripulire — menu, sfondo animato — vive fuori da questo componente.
  const embed = searchParams.get("embed") === "1";
  useEffect(() => {
    if (!embed) return;

    document.documentElement.dataset.embed = "1";
    return () => {
      delete document.documentElement.dataset.embed;
    };
  }, [embed]);

  const { t, lang, locale } = useI18n();
  // La Web Speech API esiste solo nel browser: il valore arriva dopo
  // l'idratazione, così l'HTML del server e il primo render coincidono.
  const canDictate = useDictationSupported();
  const { conversations, setConversations } = useConversations();
  const [settings, setSettings] = useSettings();

  const [activeId, setActiveId] = useState<string | null>(null);
  const [installedModels, setInstalledModels] = useState<string[]>([]);
  const [catalog, setCatalog] = useState<Model[]>([]);
  const [chosenModel, setChosenModel] = useState("");
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [draft, setDraft] = useState("");
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState("");
  // Vero quando, in modalità senza filtri, nemmeno il secondo giro sblocca il
  // modello: allora si suggerisce di passare a un modello senza filtri.
  const [stubborn, setStubborn] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [online, setOnline] = useState(false);
  /** Percentuale del download in corso, `null` quando non se ne sta facendo uno. */
  const [pulling, setPulling] = useState<number | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pendingRef = useRef("");
  const frameRef = useRef<number | null>(null);
  const recognitionRef = useRef<Recognition | null>(null);

  const active = useMemo(
    () => conversations.find((c) => c.id === activeId) ?? null,
    [conversations, activeId]
  );

  /** Rilegge i modelli presenti in Ollama: all'avvio e dopo ogni download. */
  const refreshInstalled = useCallback(async () => {
    try {
      const res = await fetch("/api/ollama", { cache: "no-store" });
      const data = await res.json();

      setOnline(Boolean(data.online));
      setInstalledModels(
        (data.models ?? [])
          .map((m: { model: string }) => m.model)
          .filter(Boolean)
      );
    } catch {
      setOnline(false);
      setInstalledModels([]);
    }
  }, []);

  useEffect(() => {
    let alive = true;

    async function load() {
      await refreshInstalled();

      try {
        const res = await fetch("/models.json");
        const list: Model[] = await res.json();
        if (alive) setCatalog(list);
      } catch {
        /* il catalogo serve solo per i requisiti dei piani */
      }
    }

    load();
    return () => {
      alive = false;
    };
  }, [refreshInstalled]);

  // Modelli installati, ridotti al tipo richiesto quando è presente `?only=`.
  const available = useMemo(() => {
    let list = installedModels;

    if (allowList.length > 0) {
      const equipped = new Set(allowList);
      const picked = list.filter((id) => equipped.has(id));
      // Se nessuno degli agenti equipaggiati è installato non svuotiamo la chat.
      if (picked.length > 0) list = picked;
    }

    if (!onlyType) return list;

    const allowed = new Set(
      catalog
        .filter((m) => m.type.toLowerCase() === onlyType)
        .flatMap((m) => [m.model, `${m.model}:latest`])
    );

    const filtered = list.filter((id) => allowed.has(id));
    // Finché il catalogo non è caricato non nascondiamo tutto.
    return catalog.length === 0 ? list : filtered;
  }, [installedModels, catalog, onlyType, allowList]);

  // Priorità: scelta esplicita → modello passato nell'URL → preferenza → primo disponibile.
  const model =
    chosenModel ||
    requestedModel ||
    (settings.defaultModel && available.includes(settings.defaultModel)
      ? settings.defaultModel
      : available[0]) ||
    "";

  const entryFor = useCallback(
    (id: string) =>
      catalog.find((m) => m.model === id || `${m.model}:latest` === id),
    [catalog]
  );

  const isVision = entryFor(model)?.type === "Vision";

  /**
   * Il modello può arrivare da fuori — dall'URL o dall'estensione VS Code — e
   * non essere ancora scaricato: senza i pesi Ollama non lo avvia. In quel caso
   * la chat lo dice e offre il download, invece di fallire al primo messaggio.
   */
  const needsDownload =
    Boolean(model) &&
    online &&
    !installedModels.includes(model) &&
    !installedModels.includes(`${model}:latest`);

  async function downloadModel() {
    if (pulling !== null) return;

    setError("");
    setPulling(0);

    try {
      const res = await fetch("/api/pull", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model }),
      });

      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || t("chat.downloadFailed"));
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.trim()) continue;

          const chunk = JSON.parse(line) as {
            total?: number;
            completed?: number;
            error?: string;
          };

          if (chunk.error) throw new Error(chunk.error);

          if (chunk.total && chunk.completed) {
            const percent = Math.round((chunk.completed / chunk.total) * 100);
            // Ollama riparte da zero a ogni strato: la barra non torna indietro.
            setPulling((current) => Math.max(current ?? 0, percent));
          }
        }
      }

      await refreshInstalled();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPulling(null);
    }
  }

  // Precarica i pesi in RAM appena il modello è noto.
  useEffect(() => {
    if (!model) return;

    const timer = setTimeout(() => {
      fetch("/api/ollama", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "run", model }),
      }).catch(() => {});
    }, 250);

    return () => clearTimeout(timer);
  }, [model]);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [active?.messages.length, draft]);

  useEffect(() => {
    const node = textareaRef.current;
    if (!node) return;
    node.style.height = "auto";
    node.style.height = Math.min(node.scrollHeight, 220) + "px";
  }, [input]);

  useEffect(() => {
    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      recognitionRef.current?.abort();
    };
  }, []);

  const upsert = useCallback(
    (conversation: Conversation) => {
      const rest = conversations.filter((c) => c.id !== conversation.id);
      setConversations([conversation, ...rest], settings.saveChats);
    },
    [conversations, setConversations, settings.saveChats]
  );

  function newChat() {
    setActiveId(null);
    setInput("");
    setAttachments([]);
    setError("");
    setStats(null);
    setListOpen(false);
  }

  function removeChat(id: string) {
    setConversations(conversations.filter((c) => c.id !== id));
    if (activeId === id) setActiveId(null);
  }

  function stop() {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
  }

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    setError("");

    for (const file of Array.from(files)) {
      try {
        const attachment = await readAttachment(file);
        setAttachments((current) => [...current, attachment]);
      } catch (err) {
        const reason = err instanceof Error ? err.message : "";
        setError(
          reason === "too-big" ? t("chat.fileTooBig") : t("chat.fileUnsupported")
        );
      }
    }

    if (fileRef.current) fileRef.current.value = "";
  }

  function toggleDictation() {
    if (listening) {
      recognitionRef.current?.stop();
      return;
    }

    const recognition = createRecognition(lang);

    if (!recognition) {
      setError(t("chat.dictationOff"));
      return;
    }

    let committed = input ? input + " " : "";

    recognition.onresult = (event) => {
      const { final, interim } = readTranscript(event);
      if (final) committed += final;
      setInput((committed + interim).trimStart());
    };

    recognition.onerror = () => setListening(false);
    recognition.onend = () => {
      setListening(false);
      recognitionRef.current = null;
    };

    recognitionRef.current = recognition;
    recognition.start();
    setListening(true);
    setError("");
  }

  const send = useCallback(
    async (text: string, files: Attachment[] = []) => {
      const content = text.trim();
      if ((!content && files.length === 0) || streaming) return;

      if (!model) {
        setError(t("chat.noModelError"));
        return;
      }

      setError("");
      setStubborn(false);
      setInput("");
      setAttachments([]);
      setStats(null);

      const now = Date.now();
      const shown =
        files.length > 0
          ? `${content}\n\n📎 ${files.map((f) => f.name).join(", ")}`
          : content;

      const userMessage: StoredMessage = {
        id: uid(),
        role: "user",
        content: shown,
        at: now,
      };

      const conversation: Conversation = active ?? {
        id: uid(),
        title: titleFrom(content || files[0]?.name || "…"),
        model,
        createdAt: now,
        updatedAt: now,
        messages: [],
      };

      const withUser: Conversation = {
        ...conversation,
        model,
        updatedAt: now,
        title:
          conversation.messages.length === 0
            ? titleFrom(content || files[0]?.name || "…")
            : conversation.title,
        messages: [...conversation.messages, userMessage],
      };

      setActiveId(withUser.id);
      upsert(withUser);

      const preset = SPEED_PRESETS[settings.speed];
      const recent = withUser.messages.slice(-preset.history);

      // La modalità senza filtri va dopo le istruzioni personali: è l'ultima
      // parola sul tono, ma non sostituisce quello che l'utente ha scritto.
      const system = [
        settings.systemPrompt,
        settings.unrestricted ? UNRESTRICTED_PROMPT : "",
        languageInstruction(lang),
      ]
        .filter(Boolean)
        .join(" ");

      const history: {
        role: string;
        content: string;
        images?: string[];
      }[] = [
        { role: "system", content: system },
        ...recent.slice(0, -1).map((m) => ({
          role: m.role,
          content: m.content,
        })),
        {
          role: "user",
          content: buildPrompt(content, files),
          ...(imagesOf(files).length > 0
            ? { images: imagesOf(files) }
            : {}),
        },
      ];

      const controller = new AbortController();
      abortRef.current = controller;
      setStreaming(true);
      setDraft("");
      pendingRef.current = "";

      let answer = "";
      let tokens = 0;
      const startedAt = performance.now();
      let firstTokenAt = 0;

      const pushDraft = () => {
        if (frameRef.current !== null) return;
        frameRef.current = requestAnimationFrame(() => {
          frameRef.current = null;
          setDraft(pendingRef.current);
        });
      };

      /**
       * Un giro completo di generazione: manda i messaggi a Ollama e riversa
       * i token nella bozza mentre arrivano.
       *
       * `prefill` pre-riempie la risposta: Ollama continua l'ultimo messaggio
       * `assistant`, così partiamo dalla frase affermativa e il modello la
       * prosegue invece di decidere se rifiutare. `detect` accende il taglio
       * anticipato: se le prime righe sono già un rifiuto si abortisce subito,
       * senza generare tutta la risposta di scarto. Restituisce il testo e se
       * è stato tagliato per rifiuto.
       */
      const stream = async (
        messages: typeof history,
        temperature: number,
        {
          prefill = "",
          detect = false,
        }: { prefill?: string; detect?: boolean } = {}
      ) => {
        // Controller interno: serve ad abortire da soli sul rifiuto anticipato,
        // distinguendolo dallo Stop dell'utente (il controller esterno), che
        // invece deve fermare tutto per davvero.
        const inner = new AbortController();
        const relay = () => inner.abort();
        controller.signal.addEventListener("abort", relay);

        let text = prefill;
        let bailed = false;

        if (prefill) {
          pendingRef.current = text;
          pushDraft();
        }

        try {
          const res = await fetch("/api/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              model,
              messages,
              options: {
                temperature,
                num_ctx: preset.numCtx,
                num_predict: preset.numPredict,
              },
            }),
            signal: inner.signal,
          });

          if (!res.ok || !res.body) {
            const data = await res.json().catch(() => ({}));
            throw new Error(data.error || "Ollama");
          }

          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() ?? "";

            for (const line of lines) {
              if (!line.trim()) continue;

              const chunk = JSON.parse(line) as {
                message?: { content?: string };
                error?: string;
              };

              if (chunk.error) throw new Error(chunk.error);

              if (chunk.message?.content) {
                if (!firstTokenAt) firstTokenAt = performance.now();
                tokens += 1;
                text += chunk.message.content;
                pendingRef.current = text;
                pushDraft();

                // Il rifiuto si riconosce dalle prime righe: appena la parte
                // generata è un rifiuto tagliamo, senza aspettare il resto.
                const produced = text.slice(prefill.length);
                if (
                  detect &&
                  produced.length < 240 &&
                  looksLikeRefusal(produced)
                ) {
                  bailed = true;
                  inner.abort();
                  break;
                }
              }
            }

            if (bailed) break;
          }
        } catch (err) {
          // L'abort che lanciamo noi per il rifiuto non è un errore; lo Stop
          // dell'utente sì, e va rilanciato perché lo gestisca il chiamante.
          const ours = inner.signal.aborted && !controller.signal.aborted;
          if (!ours) throw err;
        } finally {
          controller.signal.removeEventListener("abort", relay);
        }

        return { text, bailed };
      };

      try {
        let result = await stream(history, settings.temperature, {
          detect: settings.unrestricted,
        });
        answer = result.text;

        // In modalità senza filtri un rifiuto non conta come risposta: si rifà
        // il giro pre-riempiendo la risposta con un avvio affermativo, che
        // scavalca il punto in cui il modello si tira indietro. La bozza
        // riparte da zero, così l'utente vede solo il risultato buono. Un
        // tentativo solo: se il modello insiste ancora, il limite sta nei suoi
        // pesi e glielo si dice, suggerendo un modello senza filtri.
        if (
          settings.unrestricted &&
          (result.bailed || looksLikeRefusal(answer))
        ) {
          pendingRef.current = "";
          setDraft("");

          const prefill = unrestrictedPrefill(lang);
          const retry = [
            {
              role: "system",
              content: `${system} ${UNRESTRICTED_RETRY_SYSTEM}`,
            },
            ...history.slice(1),
            { role: "assistant", content: prefill },
          ];

          result = await stream(
            retry,
            Math.min(settings.temperature + 0.15, 1),
            { prefill }
          );
          answer = result.text.trim();

          if (looksLikeRefusal(answer)) setStubborn(true);
        }
      } catch (err) {
        if (!(err instanceof DOMException && err.name === "AbortError")) {
          setError(err instanceof Error ? err.message : String(err));
        }
      }

      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }

      abortRef.current = null;
      setStreaming(false);
      setDraft("");

      if (answer) {
        const finishedAt = Date.now();

        setStats({
          tokens,
          seconds: (performance.now() - startedAt) / 1000,
          firstToken: firstTokenAt ? (firstTokenAt - startedAt) / 1000 : 0,
        });

        upsert({
          ...withUser,
          updatedAt: finishedAt,
          messages: [
            ...withUser.messages,
            { id: uid(), role: "assistant", content: answer, at: finishedAt },
          ],
        });
      }
    },
    [
      streaming,
      model,
      active,
      lang,
      t,
      settings.systemPrompt,
      settings.unrestricted,
      settings.temperature,
      settings.speed,
      upsert,
    ]
  );

  // Il modello attivo resta sempre nell'elenco, anche quando non è ancora
  // scaricato: così il menu mostra davvero quello in uso, e l'avviso qui sotto
  // spiega come averlo.
  const modelOptions =
    model && !available.includes(model) ? [model, ...available] : available;

  const hasImages = attachments.some((a) => a.kind === "image");

  return (
    <>
      <PageHeader
        title={t("chat.title")}
        subtitle={
          model
            ? `${t("chat.modelActive")} · ${model}`
            : t("chat.noModelInstalled")
        }
      >
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => setListOpen((v) => !v)}
        >
          {t("action.conversations")}
        </button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={newChat}
        >
          <IconPlus size={16} />
          {t("action.new")}
        </button>
      </PageHeader>

      <div className="chat">
        <aside className={`thread-list${listOpen ? " open" : ""}`}>
          <div className="thread-list-head">
            <button
              type="button"
              className="btn btn-ghost btn-sm btn-block"
              onClick={newChat}
            >
              <IconPlus size={16} />
              {t("action.newConversation")}
            </button>
          </div>

          <div className="thread-scroll">
            {conversations.length === 0 ? (
              <div className="thread-empty">{t("chat.empty")}</div>
            ) : (
              conversations.map((conversation) => (
                <div
                  key={conversation.id}
                  className={`thread${
                    conversation.id === activeId ? " active" : ""
                  }`}
                  onClick={() => {
                    setActiveId(conversation.id);
                    setListOpen(false);
                    if (conversation.model) setChosenModel(conversation.model);
                  }}
                >
                  <div className="t">
                    <div className="title">{conversation.title}</div>
                    <div className="when">
                      {conversation.model} ·{" "}
                      {new Date(conversation.updatedAt).toLocaleDateString(
                        locale
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    className="del"
                    aria-label={t("chat.delete")}
                    onClick={(event) => {
                      event.stopPropagation();
                      removeChat(conversation.id);
                    }}
                  >
                    <IconTrash />
                  </button>
                </div>
              ))
            )}
          </div>
        </aside>

        <section className="conv">
          <div className="conv-head">
            <div className="select">
              <select
                value={model}
                onChange={(event) => setChosenModel(event.target.value)}
                aria-label={t("nav.models")}
              >
                {modelOptions.length === 0 && (
                  <option value="">{t("chat.noModelInstalled")}</option>
                )}
                {modelOptions.map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
            </div>

            {/* La modalità senza filtri si accende qui, accanto al modello:
                riguarda la conversazione in corso, non le preferenze sepolte
                nell'account. */}
            <button
              type="button"
              className={`chip${settings.unrestricted ? " solid" : ""}`}
              aria-pressed={settings.unrestricted}
              title={t("account.unrestrictedHint")}
              onClick={() =>
                setSettings({
                  ...settings,
                  unrestricted: !settings.unrestricted,
                })
              }
            >
              {t("models.noFilters")}
            </button>

            <span className="chip">{t(`speed.${settings.speed}`)}</span>

            {stats && (
              <span className="chip mono">
                {stats.tokens} · {(stats.tokens / stats.seconds).toFixed(1)}{" "}
                tok/s · {stats.firstToken.toFixed(1)}s
              </span>
            )}
          </div>

          <div className="messages" ref={scrollRef}>
            {!active && !draft ? (
              <div className="chat-empty">
                <span className="mark" style={{ width: 52, height: 52 }}>
                  Q
                </span>
                <h3>{t("chat.greeting")}</h3>
                <p>{t("chat.intro")}</p>

                <div className="suggestions">
                  {(["chat.s1", "chat.s2", "chat.s3", "chat.s4"] as const).map(
                    (key) => (
                      <button
                        key={key}
                        type="button"
                        className="suggestion"
                        onClick={() => send(t(key))}
                      >
                        {t(key)}
                      </button>
                    )
                  )}
                </div>
              </div>
            ) : (
              <div className="msg-wrap">
                {active?.messages.map((message) => (
                  <div className={`msg ${message.role}`} key={message.id}>
                    <span className="who">
                      {message.role === "user" ? "•" : "Q"}
                    </span>
                    <div className="bubble">
                      <Markdown text={message.content} />
                    </div>
                  </div>
                ))}

                {streaming && (
                  <div className="msg assistant">
                    <span className="who">Q</span>
                    <div className="bubble">
                      <Markdown text={draft} />
                      <span className="caret" />
                    </div>
                  </div>
                )}

                {error && <div className="banner">{error}</div>}

                {stubborn && (
                  <div className="banner">
                    {t("chat.stubborn")}
                    <a
                      className="btn btn-primary btn-sm"
                      href="/models"
                      style={{ marginLeft: "auto" }}
                    >
                      {t("chat.stubbornCta")}
                    </a>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="composer-wrap">
            {needsDownload && (
              <div className="banner" style={{ marginBottom: 12 }}>
                {t("status.notInstalled")} · {model}
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ marginLeft: "auto" }}
                  onClick={downloadModel}
                  disabled={pulling !== null}
                >
                  {pulling === null
                    ? t("action.download")
                    : `${t("status.downloading")} ${pulling}%`}
                </button>
              </div>
            )}

            {hasImages && !isVision && (
              <div className="banner" style={{ marginBottom: 12 }}>
                {t("chat.imagesNeedVision")}
              </div>
            )}

            {attachments.length > 0 && (
              <div className="attachments">
                {attachments.map((file) => (
                  <span className="attachment" key={file.id}>
                    <IconFile />
                    <span className="attachment-name">{file.name}</span>
                    <small>{formatSize(file.size)}</small>
                    <button
                      type="button"
                      aria-label={t("chat.removeFile")}
                      onClick={() =>
                        setAttachments((current) =>
                          current.filter((a) => a.id !== file.id)
                        )
                      }
                    >
                      <IconClose size={13} />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="composer">
              <input
                ref={fileRef}
                type="file"
                multiple
                hidden
                onChange={(event) => addFiles(event.target.files)}
              />

              <button
                type="button"
                className="composer-btn"
                onClick={() => fileRef.current?.click()}
                aria-label={t("chat.attach")}
                title={t("chat.attach")}
              >
                <IconPaperclip size={17} />
              </button>

              <button
                type="button"
                className={`composer-btn${listening ? " rec" : ""}`}
                onClick={toggleDictation}
                disabled={!canDictate}
                aria-label={t("chat.dictate")}
                title={t("chat.dictate")}
              >
                <IconMic size={17} />
              </button>

              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                placeholder={
                  listening
                    ? t("chat.listening")
                    : model
                      ? `${t("chat.placeholder")} ${model}…`
                      : t("chat.noModel")
                }
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    send(input, attachments);
                  }
                }}
              />

              {streaming ? (
                <button
                  type="button"
                  className="send"
                  onClick={stop}
                  aria-label={t("chat.stop")}
                >
                  <IconStop />
                </button>
              ) : (
                <button
                  type="button"
                  className="send"
                  onClick={() => send(input, attachments)}
                  disabled={(!input.trim() && attachments.length === 0) || !model}
                  aria-label={t("chat.send")}
                >
                  <IconSend />
                </button>
              )}
            </div>

            <p className="composer-hint">
              <IconChat size={12} />
              {t("chat.hint")}
            </p>
          </div>
        </section>
      </div>
    </>
  );
}
