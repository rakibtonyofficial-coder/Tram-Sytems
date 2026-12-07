export default function ControlLoading() {
  return (
    <main
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "18px",
        background: "#0a0a0f",
        color: "#ffffff",
        fontFamily: "inherit",
      }}
    >
      <div
        style={{
          width: "54px",
          height: "54px",
          borderRadius: "16px",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: "26px",
          fontWeight: 700,
          background: "linear-gradient(135deg, #ff4d4d, #b91c1c)",
          animation: "tc-loading-pulse 1.1s ease-in-out infinite",
        }}
      >
        B
      </div>
      <p style={{ fontSize: "14px", letterSpacing: "0.08em", opacity: 0.75 }}>
        LOADING…
      </p>
      <style>{`@keyframes tc-loading-pulse { 0%,100% { transform: scale(1); opacity: 1; } 50% { transform: scale(0.92); opacity: 0.7; } }`}</style>
    </main>
  );
}
