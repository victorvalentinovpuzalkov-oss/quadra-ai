import { NextResponse } from "next/server";
import { exec } from "child_process";
import {
  OLLAMA_URL,
  getModels,
  getVersion,
  pullStream,
  warmModel,
  type InstalledModel,
} from "../../../lib/ollama";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Ripiego sulla CLI quando il server HTTP di Ollama non risponde. */
function listFromCli(): Promise<InstalledModel[]> {
  return new Promise((resolve) => {
    exec("ollama list", (error, stdout) => {
      if (error) {
        resolve([]);
        return;
      }

      resolve(
        stdout
          .split("\n")
          .slice(1)
          .filter(Boolean)
          .map((line) => ({ model: line.trim().split(/\s+/)[0] }))
          .filter((m) => m.model.length > 0)
      );
    });
  });
}

export async function GET() {
  try {
    const models = await getModels();
    const version = await getVersion();

    return NextResponse.json({
      online: true,
      host: OLLAMA_URL,
      version,
      models,
    });
  } catch {
    const models = await listFromCli();

    return NextResponse.json({
      online: models.length > 0,
      host: OLLAMA_URL,
      version: null,
      models,
    });
  }
}

export async function POST(req: Request) {
  try {
    const { action, model } = await req.json();

    if (!model) {
      return NextResponse.json({ error: "Modello mancante" }, { status: 400 });
    }

    if (action === "pull") {
      const upstream = await pullStream(model);

      if (!upstream.ok || !upstream.body) {
        return NextResponse.json(
          { error: await upstream.text() },
          { status: 502 }
        );
      }

      // Il download prosegue in background: la risposta torna subito.
      void (async () => {
        const reader = upstream.body!.getReader();
        while (true) {
          const { done } = await reader.read();
          if (done) break;
        }
      })().catch(() => {});

      return NextResponse.json({
        success: true,
        message: "Download avviato",
      });
    }

    if (action === "run") {
      await warmModel(model);

      return NextResponse.json({
        success: true,
        message: "Modello caricato",
        chatUrl: `/chat?model=${encodeURIComponent(model)}`,
      });
    }

    return NextResponse.json({ error: "Azione non valida" }, { status: 400 });
  } catch (err) {
    console.error(err);

    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
