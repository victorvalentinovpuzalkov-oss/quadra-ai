export default function SearchBar() {
  return (
    <div
      style={{
        width: "100%",
        marginBottom: 50,
      }}
    >
      <input
        placeholder="Cerca un modello..."
        style={{
          width: "100%",
          height: 64,
          borderRadius: 20,
          border: "1px solid #e5e5e5",
          background: "#fafafa",
          padding: "0 24px",
          fontSize: 18,
          outline: "none",
        }}
      />
    </div>
  );
}