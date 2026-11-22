import { useEffect, useRef, useState } from "react";
import { ArrowRightIcon, StarIcon } from "./icons";

const WORDS = ["bruit.", "hasard."] as const;
const VISUALS = [
  { key: "trading", src: "/images/hero/hero-chrome-trading@2x.webp" },
  { key: "stocks", src: "/images/hero/hero-chrome-stocks@2x.webp" },
  { key: "crypto", src: "/images/hero/hero-chrome-crypto@2x.webp" },
] as const;

const GRID_ROWS = 6;
const GRID_COLS = 10;
const CELL_COUNT = GRID_ROWS * GRID_COLS;

const COLORFLOW_SRC =
  "https://colorflow.ls.graphics/embed.html#eyJjb2xvcnMiOlsiI0ZGRkZGRiIsIiNGOEY4RjgiLCIjRkNGQ0ZDIiwiI0YwRjBGMCJdLCJzcGVlZCI6MC41LCJob3Jpem9udGFsUHJlc3N1cmUiOjMsInZlcnRpY2FsUHJlc3N1cmUiOjMsIndhdmVGcmVxdWVuY3lYIjozLCJ3YXZlRnJlcXVlbmN5WSI6MywiaGlnaGxpZ2h0cyI6NSwiYW1wbGl0dWRlIjoxLCJzaGFkb3dzIjo1LCJuaXR0cyI6MX0=";

export function HeroSection({ onOpenAuth }: { onOpenAuth?: () => void }) {
  const [activeIdx, setActiveIdx] = useState(0);
  const cellEls = useRef<(HTMLDivElement | null)[]>([]);
  const sectionRef = useRef<HTMLElement | null>(null);
  const pausedRef = useRef(false);

  // Word cycling — pauses when hero is off-screen
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!pausedRef.current) setActiveIdx((i) => (i + 1) % WORDS.length);
    }, 3000);
    return () => window.clearInterval(id);
  }, []);

  // Light animation via direct DOM — zero React re-renders
  useEffect(() => {
    // seed initial lights
    for (let i = 0; i < 12; i++) {
      const el = cellEls.current[Math.floor(Math.random() * CELL_COUNT)];
      if (el) el.style.opacity = "0.3";
    }

    const id = window.setInterval(() => {
      if (pausedRef.current) return;
      const toggles = 3 + Math.floor(Math.random() * 3);
      for (let i = 0; i < toggles; i++) {
        const idx = Math.floor(Math.random() * CELL_COUNT);
        const el = cellEls.current[idx];
        if (!el) continue;
        el.style.opacity = el.style.opacity === "0.3" ? "0" : "0.3";
      }
    }, 500);
    return () => window.clearInterval(id);
  }, []);

  // Pause both intervals when hero scrolls off-screen
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || !("IntersectionObserver" in window)) return;
    const obs = new IntersectionObserver(([entry]) => {
      pausedRef.current = !entry.isIntersecting;
    }, { threshold: 0 });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  return (
    <section
      ref={sectionRef}
      className="hero relative overflow-hidden bg-white"
      style={{
        padding: "16px 0 80px",
        letterSpacing: "-0.01em",
      }}
    >
      {/* Floating finance icons */}
      <div aria-hidden="true" className="absolute inset-0 overflow-hidden" style={{ zIndex: 2, pointerEvents: "none" }}>
        <style>{`
          @keyframes floatA { 0%,100%{transform:translateY(0px) rotate(-8deg)} 50%{transform:translateY(-18px) rotate(-8deg)} }
          @keyframes floatB { 0%,100%{transform:translateY(0px) rotate(6deg)} 50%{transform:translateY(-14px) rotate(6deg)} }
          @keyframes floatC { 0%,100%{transform:translateY(0px) rotate(12deg)} 50%{transform:translateY(-22px) rotate(12deg)} }
          @keyframes floatD { 0%,100%{transform:translateY(0px) rotate(-4deg)} 50%{transform:translateY(-16px) rotate(-4deg)} }
          @keyframes floatE { 0%,100%{transform:translateY(0px) rotate(9deg)} 50%{transform:translateY(-12px) rotate(9deg)} }
        `}</style>
        {/* Bitcoin - left */}
        <div className="hero-float-btc" style={{ position:"absolute", left:"3%", top:"18%", width:72, height:72, opacity:0.22, animation:"floatA 5s ease-in-out infinite" }}>
          <svg viewBox="0 0 64 64" fill="none"><circle cx="32" cy="32" r="32" fill="#F7931A"/><path d="M44.5 27.7c.6-4-2.5-6.2-6.7-7.6l1.4-5.5-3.3-.8-1.3 5.3-2.7-.7 1.3-5.3-3.3-.8-1.4 5.5-2.1-.5-4.5-1.1-.9 3.6s2.4.6 2.4.6c1.3.3 1.5 1.2 1.5 1.9l-1.5 6.1c.1 0 .2.1.4.1-.1 0-.3-.1-.4-.1l-2.1 8.5c-.2.4-.6 1.1-1.6.8 0 .1-2.4-.6-2.4-.6l-1.7 3.8 4.3 1.1 2.3.6-1.4 5.6 3.3.8 1.4-5.5 2.7.7-1.4 5.5 3.3.8 1.4-5.5c5.6 1.1 9.8.6 11.6-4.4 1.4-4-.1-6.4-3-7.9 2.2-.5 3.8-1.9 4.2-4.8zm-7.5 10.5c-1 4-7.7 1.8-9.9 1.3l1.8-7c2.2.5 9.2 1.6 8.1 5.7zm1-10.6c-.9 3.6-6.5 1.8-8.3 1.3l1.6-6.4c1.8.5 7.7 1.3 6.7 5.1z" fill="#fff"/></svg>
        </div>
        {/* Ethereum - right top */}
        <div className="hero-float-eth" style={{ position:"absolute", right:"5%", top:"12%", width:60, height:60, opacity:0.20, animation:"floatB 6.5s ease-in-out infinite" }}>
          <svg viewBox="0 0 64 64" fill="none"><circle cx="32" cy="32" r="32" fill="#627EEA"/><path d="M32 10v16.5l13.9 6.2L32 10z" fill="#fff" fillOpacity=".6"/><path d="M32 10L18.1 32.7l13.9-6.2V10z" fill="#fff"/><path d="M32 44.1v9.9l14-19.4L32 44.1z" fill="#fff" fillOpacity=".6"/><path d="M32 54V44.1l-13.9-9.5L32 54z" fill="#fff"/><path d="M32 41.5l13.9-8.8L32 26.5v15z" fill="#fff" fillOpacity=".2"/><path d="M18.1 32.7L32 41.5V26.5L18.1 32.7z" fill="#fff" fillOpacity=".6"/></svg>
        </div>
        {/* Chart icon - left bottom */}
        <div style={{ position:"absolute", left:"8%", bottom:"22%", width:54, height:54, opacity:0.18, animation:"floatC 7s ease-in-out infinite 1s" }}>
          <svg viewBox="0 0 64 64" fill="none"><circle cx="32" cy="32" r="32" fill="#0A9EF3"/><rect x="14" y="38" width="8" height="12" rx="2" fill="#fff"/><rect x="28" y="28" width="8" height="22" rx="2" fill="#fff" fillOpacity=".8"/><rect x="42" y="18" width="8" height="32" rx="2" fill="#fff" fillOpacity=".6"/></svg>
        </div>
        {/* Dollar coin - right bottom */}
        <div style={{ position:"absolute", right:"4%", bottom:"28%", width:64, height:64, opacity:0.19, animation:"floatD 5.5s ease-in-out infinite 0.5s" }}>
          <svg viewBox="0 0 64 64" fill="none"><circle cx="32" cy="32" r="32" fill="#22C55E"/><text x="32" y="43" textAnchor="middle" fontSize="30" fontWeight="bold" fill="#fff">$</text></svg>
        </div>
        {/* Small BTC - far right mid */}
        <div style={{ position:"absolute", right:"14%", top:"55%", width:40, height:40, opacity:0.15, animation:"floatE 8s ease-in-out infinite 2s" }}>
          <svg viewBox="0 0 64 64" fill="none"><circle cx="32" cy="32" r="32" fill="#F7931A"/><path d="M44.5 27.7c.6-4-2.5-6.2-6.7-7.6l1.4-5.5-3.3-.8-1.3 5.3-2.7-.7 1.3-5.3-3.3-.8-1.4 5.5-2.1-.5-4.5-1.1-.9 3.6s2.4.6 2.4.6c1.3.3 1.5 1.2 1.5 1.9l-1.5 6.1c.1 0 .2.1.4.1-.1 0-.3-.1-.4-.1l-2.1 8.5c-.2.4-.6 1.1-1.6.8 0 .1-2.4-.6-2.4-.6l-1.7 3.8 4.3 1.1 2.3.6-1.4 5.6 3.3.8 1.4-5.5 2.7.7-1.4 5.5 3.3.8 1.4-5.5c5.6 1.1 9.8.6 11.6-4.4 1.4-4-.1-6.4-3-7.9 2.2-.5 3.8-1.9 4.2-4.8zm-7.5 10.5c-1 4-7.7 1.8-9.9 1.3l1.8-7c2.2.5 9.2 1.6 8.1 5.7zm1-10.6c-.9 3.6-6.5 1.8-8.3 1.3l1.6-6.4c1.8.5 7.7 1.3 6.7 5.1z" fill="#fff"/></svg>
        </div>
      </div>

      {/* Colorflow animated gradient background — chargé après hydratation */}
      <div
        aria-hidden="true"
        className="absolute inset-0 overflow-hidden"
        style={{ zIndex: -1, clipPath: "inset(0)" }}
      >
        <div
          className="w-full h-full"
          style={{ minHeight: "100%", aspectRatio: "16 / 9", background: "rgb(252, 252, 252)" }}
        >
          {typeof window !== "undefined" && (
            <iframe
              src={COLORFLOW_SRC}
              title="hero background"
              width={800}
              height={600}
              frameBorder={0}
              referrerPolicy="no-referrer"
              sandbox="allow-scripts"
              loading="lazy"
              style={{ width: "100%", height: "100%", border: 0, display: "block" }}
            />
          )}
        </div>
      </div>

      <div
        className="relative mx-auto"
        style={{ maxWidth: 1080, padding: "0 20px" }}
      >
        {/* Billie Jean grid */}
        <div
          aria-hidden="true"
          className="absolute"
          style={{
            zIndex: -2,
            top: 275.016,
            right: -461,
            bottom: -325.977,
            left: 540,
            display: "grid",
            gridTemplateColumns: `repeat(${GRID_COLS}, 100px)`,
            gridTemplateRows: `repeat(${GRID_ROWS}, 100px)`,
            transform: "matrix(1,0,0,1,-500.5,-342.57)",
          }}
        >
          {Array.from({ length: CELL_COUNT }, (_, i) => (
            <div
              key={i}
              ref={(el) => { cellEls.current[i] = el; }}
              style={{
                borderTop: "1px solid rgb(255,255,255)",
                borderRight: "1px solid oklch(0.141 0.005 285.823)",
                borderBottom: "1px solid oklch(0.141 0.005 285.823)",
                borderLeft: "1px solid rgb(255,255,255)",
                backgroundColor: "oklch(0.141 0.005 285.823)",
                opacity: 0,
                transition: "opacity 0.4s ease",
              }}
            />
          ))}
        </div>

        {/* Hero visuals (crossfade) */}
        {VISUALS.map((v, idx) => {
          const isActive = idx === activeIdx;
          return (
            <div
              key={v.key}
              className="absolute"
              style={{
                top: 247.5,
                right: 20,
                left: 540,
                width: 520,
                maxWidth: 520,
                height: 519.5,
                zIndex: -1,
                opacity: isActive ? 1 : 0,
                transition: isActive
                  ? "opacity 0.8s ease-out"
                  : "opacity 0.3s ease-in",
              }}
            >
              <img
                src={v.src}
                alt=""
                width={520}
                height={520}
                loading="lazy"
                style={{ width: "100%", height: "100%", objectFit: "contain" }}
              />
            </div>
          );
        })}

        {/* Hero copy */}
        <div
          className="flex flex-col items-center text-center"
          style={{ paddingBottom: 96, width: "100%" }}
        >
          <h1
            className="hero-headline"
            style={{
              margin: "0 0 32px",
              maxWidth: 692,
              fontSize: 64,
              fontWeight: 600,
              lineHeight: "74.24px",
              letterSpacing: "-0.032em",
              color: "oklch(0.21 0.006 285.885)",
              textAlign: "center",
            }}
          >
            Trader avec précision.<br />
            Sans{" "}
            <span
              className="hero-word-container"
              style={{
                display: "inline-block",
                position: "relative",
                height: "74px",
                overflow: "hidden",
                verticalAlign: "bottom",
              }}
            >
              {/* Spacer invisible inline — force la largeur sur le mot le plus large */}
              <span style={{ visibility: "hidden", lineHeight: "74px", fontWeight: 600, whiteSpace: "nowrap" }}>
                hasard.
              </span>
              {WORDS.map((word, idx) => {
                const isActive = idx === activeIdx;
                return (
                  <span
                    key={word}
                    className="hero-word-span"
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      lineHeight: "74px",
                      whiteSpace: "nowrap",
                      opacity: isActive ? 1 : 0,
                      transform: isActive ? "translateY(0)" : "translateY(74px)",
                      transition: "opacity 0.45s ease, transform 0.45s ease",
                      background: "linear-gradient(90deg, rgb(10, 171, 240), rgb(143, 102, 255), rgb(231, 46, 235))",
                      WebkitBackgroundClip: "text",
                      backgroundClip: "text",
                      color: "transparent",
                      fontWeight: 600,
                    }}
                  >
                    {word}
                  </span>
                );
              })}
            </span>
          </h1>

          <p
            style={{
              marginBottom: 56,
              maxWidth: 480,
              minHeight: 70,
              fontSize: 22,
              fontWeight: 400,
              lineHeight: "33px",
              letterSpacing: "-0.02em",
              color: "oklch(0.442 0.017 285.786)",
              textAlign: "center",
            }}
          >
            Méthode. Journal. Sessions live. <span style={{ whiteSpace: "nowrap" }}>Application mobile.</span><br />
            Un écosystème ultra-complet pour trader avec structure et mesurer chaque progrès.
          </p>

          <div className="flex" style={{ gap: 16 }}>
            <a
              href="#trial"
              className="trial-button flex items-center justify-center"
              style={{
                gap: 6,
                padding: "0 10px 0 12px",
                height: 40,
                background: "#1a6b2a",
                color: "#ffffff",
                fontSize: 15,
                fontWeight: 500,
                lineHeight: "21.43px",
                borderRadius: 9,
                border: "1px solid transparent",
                transition: "0.15s cubic-bezier(0.4, 0, 0.2, 1)",
                cursor: "pointer",
              }}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLElement).style.background = "#155722";
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLElement).style.background = "#1a6b2a";
              }}
            >
              Essayer Gratuitement
              <ArrowRightIcon width={17} height={17} />
            </a>
          </div>

          {/* Trustpilot static pill */}
          <div
            className="flex items-center justify-center"
            style={{ paddingTop: 32, width: 300, height: 52, gap: 8 }}
          >
            <div className="flex items-center" style={{ gap: 2 }}>
              {[0, 1, 2, 3, 4].map((i) => (
                <span
                  key={i}
                  style={{
                    width: 20,
                    height: 20,
                    background: "#00B67A",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "white",
                  }}
                >
                  <StarIcon width={14} height={14} />
                </span>
              ))}
            </div>
            <span
              style={{
                fontSize: 13,
                color: "oklch(0.442 0.017 285.786)",
                fontWeight: 500,
              }}
            >
              Excellent · +150 avis
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
