import { NextResponse } from "next/server";
import { pullStream } from "../../../lib/ollama";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const { model } = (await req.json()) as { model?: string };

    if (!model) {
      return NextResponse.json({ error: "Modello mancante" }, { status: 400 });
    }

    const upstream = await pullStream(model);

    if (!upstream.ok || !upstream.body) {
      return NextResponse.json(
        { error: (await upstream.text()) || "Download non avviato" },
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
