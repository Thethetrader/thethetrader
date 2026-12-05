import { useEffect, useRef } from "react";

type Pillar = "setup" | "alerts" | "execution";

const PILLAR_BG: Record<Pillar, string> = {
  setup: "rgb(236, 246, 255)",
  alerts: "rgb(252, 236, 222)",
  execution: "rgb(235, 252, 235)",
};

const COPY: Record<Pillar, { badge: string; h3: React.ReactNode; p: React.ReactNode; accentColor: string; items?: string[] }> = {
  setup: {
    badge: "Détection automatique",
    accentColor: "#FF6B2B",
    h3: <>Repère ton setup.<br />En temps réel.</>,
    p: (
      <>
        L'indicateur analyse en continu les graphiques TradingView et détecte automatiquement les configurations validées par la méthode TPLN.
        <br /><br />
        Tu n'as plus à scruter les charts pendant des heures.<br />
        L'indicateur fait le travail de détection à ta place.
      </>
    ),
    items: [
      "Compatible tous actifs (Forex, Indices, Crypto)",
      "Multi-unités de temps",
      "Zéro paramètre à régler",
      "Basé sur la méthode TPLN",
    ],
  },
  alerts: {
    badge: "Alertes temps réel",
    accentColor: "#FFB020",
    h3: <>Reçois l'alerte.<br />Agis.</>,
    p: (
      <>
        Dès qu'un setup se forme, tu reçois une notification directement sur TradingView — et sur ton téléphone si tu le configures.
        <br /><br />
        Tu n'as plus besoin d'être collé à l'écran.<br />
        L'indicateur surveille. Toi, tu exécutes.
      </>
    ),
    items: [
      "Notification instantanée TradingView",
      "Alerte mobile configurable",
      "Aucun signal manqué",
      "Alertes multi-actifs simultanées",
    ],
  },
  execution: {
    badge: "Exécution précise",
    accentColor: "#FF6B2B",
    h3: <>Entre.<br />Coupe.<br />Encaisse.</>,
    p: (
      <>
        L'indicateur t'affiche directement sur le graphique l'entrée, le stop-loss et le take-profit calculés selon les règles TPLN.
        <br /><br />
        Pas d'interprétation.<br />
        Pas de subjectivité.<br />
        Tu appliques. Tu mesures.
      </>
    ),
    items: [
      "Niveaux d'entrée affichés sur le graphique",
      "Stop-loss calculé automatiquement",
      "Take-profit selon le ratio TPLN",
      "Journalisable en un clic",
    ],
  },
};

const PILLARS: Pillar[] = ["setup", "alerts", "execution"];

const baseVisualStyle = (bg: string): React.CSSProperties => ({
  position: "absolute",
  inset: 0,
  background: bg,
  willChange: "transform",
});

import React from "react";

export function IndicatorSection() {
  const copyRefs = useRef<Array<HTMLDivElement | null>>([]);
  const visualRefs = useRef<Array<HTMLDivElement | null>>([]);

  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const vh = window.innerHeight;
      const slideRange = vh * 0.5;

      const progresses = PILLARS.map((_, i) => {
        if (i === 0) return 1;
        const el = copyRefs.current[i];
        if (!el) return 0;
        const rect = el.getBoundingClientRect();
        const raw = (vh - rect.top) / slideRange;
        return Math.max(0, Math.min(1, raw));
      });

      visualRefs.current.forEach((el, i) => {
        if (!el) return;
        const progress = progresses[i];
        const nextProgress = i < progresses.length - 1 ? progresses[i + 1] : 0;
        el.style.transform = `translateY(${((1 - progress) * 101).toFixed(3)}%)`;
        if (nextProgress >= 1) {
          el.style.opacity = "0";
          el.style.visibility = "hidden";
        } else {
          el.style.opacity = "1";
          el.style.visibility = "visible";
        }
      });
    };

    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <section
      style={{
        width: "100%",
        padding: "80px 0 120px",
        letterSpacing: "-0.01em",
        background: "#ffffff",
      }}
    >
      <div className="mx-auto" style={{ maxWidth: 1400, padding: "0 20px" }}>

        {/* Section header */}
        <div style={{ display: "grid", placeItems: "center", paddingBottom: 56 }}>
          <div style={{ marginBottom: 20 }}>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "4px 12px",
                height: 26,
                background: "oklch(0.967 0.001 286.375)",
                color: "oklch(0.21 0.006 285.885)",
                fontSize: 12,
                fontWeight: 500,
                letterSpacing: "0.08px",
                borderRadius: 9999,
              }}
            >
              Indicateur TradingView TPLN
            </span>
          </div>
          <h2
            style={{
              fontSize: 48,
              fontWeight: 600,
              lineHeight: "52.8px",
              letterSpacing: "-0.04em",
              color: "oklch(0.141 0.005 285.823)",
              textAlign: "center",
              maxWidth: 680,
              margin: 0,
            }}
          >
            Le setup se forme.{" "}
            <span
              style={{
                backgroundImage: "linear-gradient(90deg, rgb(10, 171, 240), rgb(143, 102, 255), rgb(231, 46, 235))",
                WebkitBackgroundClip: "text",
                backgroundClip: "text",
                color: "transparent",
              }}
            >
              Tu le sais.
            </span>
          </h2>
        </div>

        {/* Desktop sticky-pin layout */}
        <div
          className="hidden lg:flex"
          style={{ flexDirection: "row", gap: 40, alignItems: "stretch" }}
        >
          {/* LEFT: pinned visual stack */}
          <div style={{ flex: "0 0 768px", position: "relative" }}>
            <div
              style={{
                position: "sticky",
                top: 80,
                width: 768,
                height: 912,
                overflow: "hidden",
                borderRadius: 29,
              }}
            >
              {/* Slide 1 — chart TPLN */}
              <div
                ref={(el) => { visualRefs.current[0] = el; }}
                style={{ ...baseVisualStyle(PILLAR_BG.setup), display: "flex", alignItems: "center", justifyContent: "center", padding: 32 }}
              >
                <img
                  src="/images/tradingview-chart.png"
                  alt="Indicateur TPLN sur TradingView"
                  loading="lazy"
                  style={{ width: "100%", height: "auto", borderRadius: 16, display: "block", border: "1px solid rgba(255,255,255,0.08)" }}
                />
              </div>

              {/* Slide 2 — alert / mobile */}
              <div
                ref={(el) => { visualRefs.current[1] = el; }}
                style={{ ...baseVisualStyle(PILLAR_BG.alerts), display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16, padding: 32 }}
              >
                <img src="/images/ecosystem/tpln-section4-1.webp" alt="Alerte TPLN" loading="lazy" style={{ width: "60%", height: "auto", borderRadius: 16, display: "block" }} />
                <img src="/images/ecosystem/tpln-section4-2.webp" alt="Alerte TPLN mobile" loading="lazy" style={{ width: "60%", height: "auto", borderRadius: 16, display: "block" }} />
              </div>

              {/* Slide 3 — execution */}
              <div
                ref={(el) => { visualRefs.current[2] = el; }}
                style={{ ...baseVisualStyle(PILLAR_BG.execution), display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16, padding: 32 }}
              >
                <img src="/images/ecosystem/tpln-section2-1.webp" alt="Exécution TPLN" loading="lazy" style={{ width: "100%", height: "auto", borderRadius: 16, display: "block", border: "1px solid rgba(255,255,255,0.08)" }} />
                <img src="/images/ecosystem/tpln-section2-2.webp" alt="Exécution TPLN" loading="lazy" style={{ width: "100%", height: "auto", borderRadius: 16, display: "block", border: "1px solid rgba(255,255,255,0.08)" }} />
              </div>
            </div>
          </div>

          {/* RIGHT: scrolling copy stack */}
          <div style={{ flex: "1 1 auto" }}>
            {PILLARS.map((pillar, idx) => {
              const { badge, h3, p, accentColor, items } = COPY[pillar];
              return (
                <div
                  key={pillar}
                  ref={(el) => { copyRefs.current[idx] = el; }}
                  style={{
                    height: 900,
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "center",
                    maxWidth: 544,
                  }}
                >
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      padding: "4px 8px",
                      height: 24,
                      width: "fit-content",
                      background: "oklch(0.967 0.001 286.375)",
                      color: "oklch(0.21 0.006 285.885)",
                      fontSize: 12,
                      lineHeight: "12px",
                      fontWeight: 500,
                      letterSpacing: "0.12px",
                      borderRadius: 9999,
                    }}
                  >
                    {badge}
                  </span>
                  <h3
                    style={{
                      fontSize: 36,
                      fontWeight: 600,
                      lineHeight: "40px",
                      letterSpacing: "-0.03em",
                      color: "oklch(0.141 0.005 285.823)",
                      padding: "16px 0 24px",
                      margin: 0,
                    }}
                  >
                    {h3}
                  </h3>
                  <p
                    style={{
                      fontSize: 19,
                      fontWeight: 400,
                      lineHeight: "28.5px",
                      letterSpacing: "-0.02em",
                      color: "oklch(0.141 0.005 285.823)",
                      margin: 0,
                    }}
                  >
                    {p}
                  </p>
                  {items && (
                    <ul
                      style={{
                        margin: "28px 0 0",
                        padding: 0,
                        listStyle: "none",
                        display: "flex",
                        flexDirection: "column",
                        gap: 12,
                      }}
                    >
                      {items.map((item) => (
                        <li
                          key={item}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 10,
                            fontSize: 15,
                            fontWeight: 400,
                            color: "oklch(0.141 0.005 285.823)",
                          }}
                        >
                          <span
                            style={{
                              width: 7,
                              height: 7,
                              borderRadius: "50%",
                              background: "oklch(0.5 0.15 260)",
                              flexShrink: 0,
                            }}
                          />
                          {item}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Mobile stacked layout */}
        <div className="flex flex-col gap-16 lg:hidden">
          {PILLARS.map((pillar) => {
            const { badge, h3, p, accentColor, items } = COPY[pillar];
            const img = pillar === "setup" ? "/images/tradingview-chart.png"
              : pillar === "alerts" ? "/images/ecosystem/tpln-section4-1.webp"
              : "/images/ecosystem/tpln-section2-1.webp";
            return (
              <div key={pillar}>
                <div
                  style={{
                    background: PILLAR_BG[pillar],
                    borderRadius: 24,
                    overflow: "hidden",
                    marginBottom: 24,
                    padding: 20,
                  }}
                >
                  <img src={img} alt={badge} loading="lazy" style={{ width: "100%", height: "auto", borderRadius: 12, display: "block" }} />
                </div>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    padding: "4px 8px",
                    background: "oklch(0.967 0.001 286.375)",
                    color: "oklch(0.21 0.006 285.885)",
                    fontSize: 12,
                    fontWeight: 500,
                    borderRadius: 9999,
                    marginBottom: 12,
                  }}
                >
                  {badge}
                </span>
                <h3 style={{ fontSize: 28, fontWeight: 600, letterSpacing: "-0.03em", color: "oklch(0.141 0.005 285.823)", margin: "0 0 16px" }}>{h3}</h3>
                <p style={{ fontSize: 17, lineHeight: "26px", color: "oklch(0.141 0.005 285.823)", margin: 0 }}>{p}</p>
                {items && (
                  <ul style={{ margin: "20px 0 0", padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 10 }}>
                    {items.map((item) => (
                      <li key={item} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, color: "oklch(0.141 0.005 285.823)" }}>
                        <span style={{ width: 6, height: 6, borderRadius: "50%", background: "oklch(0.5 0.15 260)", flexShrink: 0 }} />
                        {item}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>

      </div>
    </section>
  );
}
