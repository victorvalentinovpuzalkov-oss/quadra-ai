"use client";

type ModelProps = {
  model: {
    name: string;
    model: string;
    ram: number;
    disk: number;
    type: string;
    tier: string;
  };

  installed: boolean;
};

export default function ModelCard({
  model,
  installed,
}: ModelProps) {

  async function downloadModel() {
    try {

      const res = await fetch("/api/ollama", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: "pull",
          model: model.model,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error);
      }

      alert("Download avviato.");

    } catch (err) {

      console.error(err);
      alert(String(err));

    }
  }

  async function startModel() {
    try {

      const res = await fetch("/api/ollama", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: "run",
          model: model.model,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error);
      }

      alert("Modello avviato.");

    } catch (err) {

      console.error(err);
      alert(String(err));

    }
  }

  return (
    <div className="model-card">

      <div className="card-top">
        <h3>{model.name}</h3>

        <div className="card-badges">
          <span className="tier">{model.tier}</span>
          <span className="badge">{model.type}</span>
        </div>
      </div>

      <p className="description">
        Modello AI locale {model.type}
      </p>

      <div className="requirements">

        <div>
          <small>RAM richiesta</small>
          <strong>{model.ram} GB</strong>
        </div>

        <div>
          <small>Spazio disco</small>
          <strong>{model.disk} GB</strong>
        </div>

      </div>

      {installed ? (
        <div className="installed">
          ✓ Installato
        </div>
      ) : (
        <div className="not-installed">
          ○ Non installato
        </div>
      )}

      <div className="actions">

        {installed ? (
          <button
            className="primary"
            onClick={startModel}
          >
            Avvia
          </button>
        ) : (
          <button
            className="primary"
            onClick={downloadModel}
          >
            Scarica
          </button>
        )}

        <button className="secondary">
          Dettagli
        </button>

      </div>

    </div>
  );
}