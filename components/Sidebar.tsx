export default function Sidebar() {
  return (
    <aside
      style={{
        width: 280,
        height: "100vh",
        position: "fixed",
        left: 0,
        top: 0,
        background: "#fafafa",
        borderRight: "1px solid #e8e8e8",
        padding: 28,
        display: "flex",
        flexDirection: "column",
      }}
    >
      <h1
        style={{
          fontSize: 32,
          fontWeight: 800,
          marginBottom: 40,
        }}
      >
        Quadra AI
      </h1>

      <button className="sidebarButton">
        💬 Chat
      </button>

      <button className="sidebarButton">
        🤖 Modelli
      </button>

      <button className="sidebarButton">
        📥 Download
      </button>

      <button className="sidebarButton">
        🖥 Hardware
      </button>

      <button className="sidebarButton">
        ⚙️ Impostazioni
      </button>

      <div style={{ flex: 1 }} />

      <button className="sidebarButton">
        👤 Profilo
      </button>
    </aside>
  );
}