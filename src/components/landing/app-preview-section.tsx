import { useEffect, useRef, useState } from "react";

const FEATURES = [
  {
    label: "Journal TPLN",
    before: "Ton",
    accent: "journal.",
    accentColor: "#0AABF0",
    src: "/images/ecosystem/tpln-section2-1.webp",
    kind: "img" as const,
  },
  {
    label: "Sessions Live",
    before: "Tes",
    accent: "sessions live.",
    accentColor: "#8F66FF",
    src: "/images/ecosystem/tpln-section4-1.webp",
    kind: "img" as const,
  },
  {
    label: "Application TPLN",
    before: "Un seul",
    accent: "environnement.",
    accentColor: "#0AABF0",
    src: "/images/ecosystem/tpln-section4-2.webp",
    kind: "img" as const,
  },
  {
    label: "Modèle TPLN",
    before: "Ta",
    accent: "méthode.",
    accentColor: "#8F66FF",
    src: "/images/ecosystem/tpln-section2-2.webp",
    kind: "img" as const,
  },
];

const INTERVAL = 3200;

export function AppPreviewSection() {
  const [idx, setIdx] = useState(0);
  const [animating, setAnimating] = useState(false);
  const [displayIdx, setDisplayIdx] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const advance = (next: number) => {
    if (animating) return;
    setAnimating(true);
    setTimeout(() => {
      setDisplayIdx(next);
      setAnimating(false);
    }, 300);
    setIdx(next);
  };

  const startTimer = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setIdx((cur) => {
        const next = (cur + 1) % FEATURES.length;
        setAnimating(true);
        setTimeout(() => {
          setDisplayIdx(next);
          setAnimating(false);
        }, 300);
        return next;
      });
    }, INTERVAL);
  };

  useEffect(() => {
    startTimer();
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, []);

  const f = FEATURES[displayIdx];

  return (
    <section
      style={{
        background: "#F7F5F0",
        padding: "80px 20px 100px",
        overflow: "hidden",
      }}
    >
      <div style={{ maxWidth: 800, margin: "0 auto", textAlign: "center" }}>

        {/* Headline with slide-up animation */}
        <div style={{ marginBottom: 56, minHeight: 160 }}>
          <div
            style={{
              transform: animating ? "translateY(16px)" : "translateY(0)",
              opacity: animating ? 0 : 1,
              transition: "transform 0.3s cubic-bezier(0.4,0,0.2,1), opacity 0.3s ease",
            }}
          >
            <h2
              style={{
                margin: 0,
                fontSize: "clamp(56px, 10vw, 96px)",
                fontWeight: 800,
                lineHeight: 1.0,
                letterSpacing: "-0.05em",
                color: "#111",
              }}
            >
              {f.before}{" "}
              <span style={{ color: f.accentColor }}>{f.accent}</span>
            </h2>
          </div>
        </div>

        {/* Screenshot card */}
        <div
          style={{
            position: "relative",
            maxWidth: 560,
            margin: "0 auto 56px",
          }}
        >
          {/* Floating shadow */}
          <div
            style={{
              position: "absolute",
              inset: "16px 24px -16px",
              background: "rgba(0,0,0,0.12)",
              borderRadius: 24,
              filter: "blur(20px)",
              zIndex: 0,
            }}
          />
          <div
            style={{
              position: "relative",
              zIndex: 1,
              borderRadius: 20,
              overflow: "hidden",
              border: "1px solid rgba(0,0,0,0.06)",
              background: "#fff",
              transform: animating ? "translateY(12px) scale(0.98)" : "translateY(0) scale(1)",
              opacity: animating ? 0 : 1,
              transition: "transform 0.35s cubic-bezier(0.4,0,0.2,1), opacity 0.3s ease",
            }}
          >
            <img
              key={f.src}
              src={f.src}
              alt={f.label}
              loading="lazy"
              style={{ width: "100%", height: "auto", display: "block" }}
            />
          </div>
        </div>

        {/* Dots */}
        <div style={{ display: "flex", justifyContent: "center", gap: 8 }}>
          {FEATURES.map((feat, i) => (
            <button
              key={feat.label}
              onClick={() => {
                advance(i);
                startTimer();
              }}
              style={{
                width: i === idx ? 28 : 8,
                height: 8,
                borderRadius: 4,
                background: i === idx ? "#111" : "rgba(0,0,0,0.18)",
                border: "none",
                cursor: "pointer",
                padding: 0,
                transition: "width 0.3s, background 0.3s",
              }}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
