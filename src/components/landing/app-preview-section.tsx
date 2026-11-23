import { useEffect, useRef, useState } from "react";

const FEATURES = [
  {
    label: "Journal TPLN",
    before: "Ton",
    accent: "journal.",
    src: "/images/ecosystem/tpln-section2-1.webp",
    kind: "img" as const,
  },
  {
    label: "Sessions Live",
    before: "Tes",
    accent: "sessions live.",
    src: "/images/ecosystem/tpln-section3.mp4",
    kind: "video" as const,
  },
  {
    label: "Application TPLN",
    before: "Un seul",
    accent: "environnement.",
    src: "/images/ecosystem/tpln-section4-1.webp",
    kind: "img" as const,
  },
  {
    label: "Modèle TPLN",
    before: "Ta",
    accent: "méthode.",
    src: "/images/ecosystem/tpln-section2-2.webp",
    kind: "img" as const,
  },
];

const INTERVAL = 3000;

export function AppPreviewSection() {
  const [idx, setIdx] = useState(0);
  const [fade, setFade] = useState(true);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const goTo = (next: number) => {
    setFade(false);
    setTimeout(() => {
      setIdx(next);
      setFade(true);
    }, 220);
  };

  useEffect(() => {
    timerRef.current = setInterval(() => {
      setIdx((cur) => {
        const next = (cur + 1) % FEATURES.length;
        setFade(false);
        setTimeout(() => {
          setIdx(next);
          setFade(true);
        }, 220);
        return cur;
      });
    }, INTERVAL);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.load();
      videoRef.current.play().catch(() => {});
    }
  }, [idx]);

  const f = FEATURES[idx];

  return (
    <section
      style={{
        background: "oklch(0.13 0.01 260)",
        padding: "80px 20px",
        overflow: "hidden",
      }}
    >
      <div style={{ maxWidth: 900, margin: "0 auto", textAlign: "center" }}>
        {/* Cycling dots */}
        <div style={{ display: "flex", justifyContent: "center", gap: 8, marginBottom: 48 }}>
          {FEATURES.map((feat, i) => (
            <button
              key={feat.label}
              onClick={() => {
                if (timerRef.current) clearInterval(timerRef.current);
                goTo(i);
                timerRef.current = setInterval(() => {
                  setIdx((cur) => {
                    const next = (cur + 1) % FEATURES.length;
                    setFade(false);
                    setTimeout(() => { setIdx(next); setFade(true); }, 220);
                    return cur;
                  });
                }, INTERVAL);
              }}
              style={{
                width: i === idx ? 24 : 8,
                height: 8,
                borderRadius: 4,
                background: i === idx ? "rgb(10,171,240)" : "rgba(255,255,255,0.2)",
                border: "none",
                cursor: "pointer",
                padding: 0,
                transition: "width 0.3s, background 0.3s",
              }}
            />
          ))}
        </div>

        {/* Headline */}
        <div
          style={{
            opacity: fade ? 1 : 0,
            transition: "opacity 0.22s ease",
            marginBottom: 48,
          }}
        >
          <p
            style={{
              margin: "0 0 12px",
              fontSize: 13,
              fontWeight: 500,
              letterSpacing: "0.1em",
              textTransform: "uppercase",
              color: "rgb(10,171,240)",
            }}
          >
            {f.label}
          </p>
          <h2
            style={{
              margin: 0,
              fontSize: "clamp(44px, 8vw, 72px)",
              fontWeight: 700,
              lineHeight: 1.05,
              letterSpacing: "-0.04em",
              color: "#ffffff",
            }}
          >
            {f.before}{" "}
            <span
              style={{
                backgroundImage: "linear-gradient(90deg, rgb(10,171,240), rgb(143,102,255))",
                WebkitBackgroundClip: "text",
                backgroundClip: "text",
                color: "transparent",
              }}
            >
              {f.accent}
            </span>
          </h2>
        </div>

        {/* Media */}
        <div
          style={{
            opacity: fade ? 1 : 0,
            transition: "opacity 0.22s ease",
            borderRadius: 20,
            overflow: "hidden",
            border: "1px solid rgba(255,255,255,0.08)",
            background: "rgba(255,255,255,0.03)",
            maxWidth: 680,
            margin: "0 auto 48px",
          }}
        >
          {f.kind === "img" ? (
            <img
              key={f.src}
              src={f.src}
              alt={f.label}
              loading="lazy"
              style={{ width: "100%", height: "auto", display: "block" }}
            />
          ) : (
            <video
              ref={videoRef}
              key={f.src}
              autoPlay
              loop
              muted
              playsInline
              style={{ width: "100%", height: "auto", display: "block" }}
            >
              <source src={f.src} type="video/mp4" />
            </video>
          )}
        </div>

        {/* CTA */}
        <a
          href="#trial"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            height: 52,
            padding: "0 28px",
            background: "rgb(10,171,240)",
            color: "#fff",
            fontSize: 16,
            fontWeight: 600,
            letterSpacing: "-0.01em",
            borderRadius: 14,
            textDecoration: "none",
          }}
        >
          Rejoindre TPLN
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
            <path d="M2.5 8h11M9.5 3.5L14 8l-4.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </a>
      </div>
    </section>
  );
}
