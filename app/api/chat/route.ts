import { NextResponse } from "next/server";
import { chatStream, type ChatMessage } from "../../../lib/ollama";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const { model, messages, options } = (await req.json()) as {
      model?: string;
      messages?: ChatMessage[];
      options?: Record<string, unknown>;
    };

    if (!model) {
      return NextResponse.json({ error: "Modello mancante" }, { status: 400 });
    }

    if (!Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json({ error: "Nessun messaggio" }, { status: 400 });
    }

    const upstream = await chatStream(model, messages, options, req.signal);

    if (!upstream.ok || !upstream.body) {
      return NextResponse.json(
        { error: (await upstream.text()) || "Ollama non ha risposto" },
        { status: 502 }
      );
    }

    return new Response(upstream.body, {
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          "Impossibile contattare Ollama. Verifica che sia in esecuzione: " +
          String(err),
      },
      { status: 502 }
    );
  }
}
