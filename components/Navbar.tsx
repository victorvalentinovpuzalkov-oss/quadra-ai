export default function Navbar() {
  return (
    <header
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        height: 76,
        display: "flex",
        justifyContent: "center",
        zIndex: 999,
        backdropFilter: "blur(18px)",
        background: "rgba(255,255,255,.82)",
        borderBottom: "1px solid #ececec"
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 1400,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 40px"
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 16
          }}
        >
          <div
            style={{
              width: 42,
              height: 42,
              borderRadius: 14,
              background: "#111",
              color: "#fff",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontWeight: 800,
              fontSize: 20
            }}
          >
            Q
          </div>

          <h2
            style={{
              fontSize: 24,
              fontWeight: 700
            }}
          >
            Quadra AI
          </h2>
        </div>

        <div
          style={{
            display: "flex",
            gap: 42,
            color: "#666",
            fontSize: 15
          }}
        >
          <a>Modelli</a>
          <a>Categorie</a>
          <a>Download</a>
          <a>Community</a>
        </div>

        <button
          style={{
            border: "none",
            background: "#111",
            color: "#fff",
            borderRadius: 999,
            padding: "14px 24px",
            fontWeight: 600
          }}
        >
          Accedi
        </button>
      </div>
    </header>
  );
}