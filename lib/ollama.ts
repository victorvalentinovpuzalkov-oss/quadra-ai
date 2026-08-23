export const OLLAMA_URL =
  process.env.OLLAMA_HOST?.replace(/\/+$/, "") || "http://127.0.0.1:11434";

export type InstalledModel = {
  model: string;
  size?: number;
  modifiedAt?: string;
};

export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export async function getModels(): Promise<InstalledModel[]> {
  const response = await fetch(`${OLLAMA_URL}/api/tags`, {
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error("Ollama non disponibile");
  }

  const data = await response.json();

  return (data.models ?? []).map(
    (m: { name?: string; model?: string; size?: number; modified_at?: string }) => ({
      model: m.model ?? m.name ?? "",
      size: m.size,
      modifiedAt: m.modified_at,
    })
  );
}

export async function getVersion(): Promise<string | null> {
  try {
    const res = await fetch(`${OLLAMA_URL}/api/version`, { cache: "no-store" });
    if (!res.ok) return null;
    const data = await res.json();
    return data.version ?? null;
  } catch {
    return null;
  }
}

/**
 * Quanto a lungo Ollama tiene il modello in RAM dopo l'ultima richiesta.
 * Il default è 5 minuti: alzarlo evita di ricaricare i pesi da disco a ogni
 * messaggio, che è la causa principale delle risposte lente.
 */
export const KEEP_ALIVE = "30m";

/** Carica il modello in memoria senza generare testo (prompt vuoto). */
export async function warmModel(model: string) {
  const response = await fetch(`${OLLAMA_URL}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      prompt: "",
      stream: false,
      keep_alive: KEEP_ALIVE,
    }),
  });

  if (!response.ok) {
    throw new Error(await response.text());
  }

  return response.json();
}

export async function runModel(model: string, prompt: string) {
  const response = await fetch(`${OLLAMA_URL}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, prompt, stream: false }),
  });

  const data = await response.json();

  return data.response;
}

export async function chatStream(
  model: string,
  messages: ChatMessage[],
  options: Record<string, unknown> | undefined,
  signal?: AbortSignal
) {
  return fetch(`${OLLAMA_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      messages,
      stream: true,
      keep_alive: KEEP_ALIVE,
      options,
    }),
    signal,
  });
}

export async function pullStream(model: string, signal?: AbortSignal) {
  return fetch(`${OLLAMA_URL}/api/pull`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, stream: true }),
    signal,
  });
}
