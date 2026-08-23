"use client";

export type Attachment = {
  id: string;
  name: string;
  kind: "text" | "image";
  /** Contenuto testuale, oppure base64 puro per le immagini. */
  content: string;
  size: number;
};

export const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;

const TEXT_EXTENSIONS = [
  "txt", "md", "markdown", "csv", "tsv", "json", "jsonl", "yaml", "yml",
  "xml", "html", "htm", "css", "scss", "js", "jsx", "ts", "tsx", "py",
  "rb", "go", "rs", "java", "kt", "c", "h", "cpp", "hpp", "cs", "php",
  "sh", "bash", "ps1", "sql", "toml", "ini", "cfg", "conf", "log", "env",
  "vue", "svelte", "swift", "dart", "r", "lua", "pl", "ex", "exs",
];

export function extensionOf(name: string) {
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot + 1).toLowerCase();
}

export function kindOf(file: File): Attachment["kind"] | null {
  if (file.type.startsWith("image/")) return "image";
  if (file.type.startsWith("text/")) return "text";
  if (TEXT_EXTENSIONS.includes(extensionOf(file.name))) return "text";
  // Alcuni browser non assegnano un MIME type ai file di codice.
  if (!file.type && file.size < MAX_ATTACHMENT_BYTES) return "text";
  return null;
}

export function readAttachment(file: File): Promise<Attachment> {
  const kind = kindOf(file);

  if (!kind) return Promise.reject(new Error("unsupported"));
  if (file.size > MAX_ATTACHMENT_BYTES) return Promise.reject(new Error("too-big"));

  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onerror = () => reject(new Error("read-failed"));

    reader.onload = () => {
      const result = String(reader.result ?? "");

      resolve({
        id: `${file.name}-${file.size}-${Date.now()}`,
        name: file.name,
        kind,
        // Ollama vuole il base64 senza il prefisso "data:...;base64,".
        content: kind === "image" ? result.split(",")[1] ?? "" : result,
        size: file.size,
      });
    };

    if (kind === "image") reader.readAsDataURL(file);
    else reader.readAsText(file);
  });
}

/** I file di testo diventano un blocco di contesto davanti al messaggio. */
export function buildPrompt(text: string, attachments: Attachment[]) {
  const documents = attachments.filter((a) => a.kind === "text");
  if (documents.length === 0) return text;

  const blocks = documents
    .map((doc) => `--- ${doc.name} ---\n${doc.content}`)
    .join("\n\n");

  return `${blocks}\n\n---\n\n${text}`;
}

export function imagesOf(attachments: Attachment[]) {
  return attachments.filter((a) => a.kind === "image").map((a) => a.content);
}

export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
