import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  ChatBubbleIcon,
  ConstructIcon,
  PeopleIcon,
  SchoolIcon,
} from "./icons";

type Pillar = "learning" | "coachings" | "indicator" | "community" | "resources";

const PILLAR_BG: Record<Pillar, string> = {
  learning: "rgb(236, 246, 255)",
  coachings: "rgb(252, 236, 222)",
  indicator: "rgb(232, 245, 232)",
  community: "rgb(246, 241, 253)",
  resources: "rgb(235, 252, 235)",
};

const COPY: Record<
  Pillar,
  { badge: string; Icon: (p: { className?: string }) => ReactNode; h3: ReactNode; p: ReactNode }
> = {
  learning: {
    badge: "Journal TPLN",
    Icon: (p) => <SchoolIcon {...p} />,
    h3: <>Ce que tu mesures,<br />tu peux l&apos;améliorer.</>,
    p: (
      <>
        Le Journal TPLN analyse la qualité de tes décisions, pas uniquement tes résultats.
        <br />
        <br />
        Il identifie ce que tu répètes, ce que tu dois corriger, et ce qui génère réellement ta progression.
        <br />
        <br />
        <strong>Un trader discipliné ne gère pas ses émotions.</strong>
        <br />
        <strong>Il gère ses données.</strong>
      </>
    ),
  },
  coachings: {
    badge: "Modèle TPLN",
    Icon: (p) => <PeopleIcon {...p} />,
    h3: (
      <>
        Un modèle clair.
        <br />
        Reproductible.
        <br />
        Maîtrisé.
      </>
    ),
    p: (
      <>
        TPLN repose sur un cadre simple à comprendre et rigoureux dans son exécution.
        <br />
        <br />
        Pas d&apos;indicateurs superflus. Pas de complexité artificielle.
        Un protocole structuré, applicable avec constance sur n&apos;importe quel marché.
        <br />
        <br />
        Tu comprends chaque décision.
        <br />
        Tu sais ce que tu valides.
        <br />
        Tu sais quand tu exécutes.
      </>
    ),
  },
  indicator: {
    badge: "Indicateur TradingView",
    Icon: (p) => <ConstructIcon {...p} />,
    h3: <>L&apos;indicateur<br />qui trade avec toi.</>,
    p: (
      <>
        L&apos;indicateur TPLN affiche directement sur le graphique tout ce dont tu as besoin : setup validé, niveau d&apos;entrée, stop-loss et objectif.
        <br /><br />
        Aucune interprétation. Aucune hésitation.
        Le graphique parle. Tu exécutes.
        <br /><br />
        Une alerte en temps réel sur TradingView te prévient dès qu&apos;une opportunité se forme, même si tu n&apos;es pas devant l&apos;écran.
      </>
    ),
  },
  community: {
    badge: "Sessions Live",
    Icon: (p) => <ChatBubbleIcon {...p} />,
    h3: <>Voir le modèle<br />en action change tout.</>,
    p: (
      <>
        Chaque opportunité est analysée et exécutée en direct, avec le raisonnement complet derrière chaque décision.
        <br />
        <br />
        5 sessions live par semaine.
        <br />
        Opportunités validées et expliquées en temps réel.
        <br />
        Notification instantanée via l&apos;application.
        <br />
        Performances partagées en toute transparence.
      </>
    ),
  },
  resources: {
    badge: "Application",
    Icon: (p) => <ConstructIcon {...p} />,
    h3: <>Tout ce qu&apos;il faut.<br />En un seul endroit.</>,
    p: (
      <>
        L&apos;application TPLN centralise l&apos;ensemble de ton environnement de trading : exécution live, journal de performance, historique des sessions et suivi de progression.
        <br />
        <br />
        Un accès unique. Zéro dispersion.
      </>
    ),
  },
};

const PILLARS: Pillar[] = ["learning", "coachings", "indicator", "community", "resources"];

const LEARNING_TILES: { src: string; kind: "img" | "video"; poster?: string }[] = [
  { src: "/images/hero/hero-tpln-1.webp", kind: "img" },
  { src: "/images/hero/hero-mobile-1.webp", kind: "img" },
  { src: "/images/hero/hero-tpln-2.webp", kind: "img" },
  { src: "/images/hero/hero-mobile-2.webp", kind: "img" },
  { src: "/images/hero/hero-tpln-3.webp", kind: "img" },
  { src: "/images/hero/hero-mobile-3.webp", kind: "img" },
  { src: "/images/hero/hero-tpln.mov", kind: "video" },
  { src: "/images/hero/hero-tpln-1.webp", kind: "img" },
  { src: "/images/hero/hero-mobile-1.webp", kind: "img" },
];

type TileMedia = { src: string; kind: "img" | "video" };

const SWIPE_TILE_GROUPS: TileMedia[][] = [
  [{ src: "/images/hero/hero-tpln-1.webp", kind: "img" }, { src: "/images/hero/hero-mobile-3.webp", kind: "img" }],
  [{ src: "/images/hero/hero-mobile-1.webp", kind: "img" }, { src: "/images/ecosystem/tpln-section2-1.webp", kind: "img" }],
  [{ src: "/images/hero/hero-tpln-2.webp", kind: "img" }, { src: "/images/hero/hero-tpln-3.webp", kind: "img" }],
  [{ src: "/images/hero/hero-mobile-2.webp", kind: "img" }, { src: "/images/ecosystem/tpln-section4-1.webp", kind: "img" }],
  [{ src: "/images/hero/hero-tpln.mov", kind: "video" }, { src: "/images/hero/hero-tpln-1.webp", kind: "img" }],
  [{ src: "/images/hero/hero-mobile-2.webp", kind: "img" }, { src: "/images/hero/hero-tpln-2.webp", kind: "img" }],
  [{ src: "/images/hero/hero-tpln-3.webp", kind: "img" }, { src: "/images/hero/hero-mobile-3.webp", kind: "img" }],
  [{ src: "/images/ecosystem/tpln-section2-1.webp", kind: "img" }, { src: "/images/hero/hero-mobile-1.webp", kind: "img" }],
  [{ src: "/images/ecosystem/tpln-section4-1.webp", kind: "img" }, { src: "/images/hero/hero-tpln.mov", kind: "video" }],
];

function SwipeTile({ items, onExpand }: { items: TileMedia[]; onExpand?: (item: TileMedia) => void }) {
  const [idx, setIdx] = useState(0);
  const startXRef = useRef<number | null>(null);
  const [liveOffset, setLiveOffset] = useState(0);

  const handleTouchStart = (e: React.TouchEvent) => {
    startXRef.current = e.touches[0].clientX;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (startXRef.current === null) return;
    e.stopPropagation();
    setLiveOffset(e.touches[0].clientX - startXRef.current);
  };

  const handleTouchEnd = () => {
    const delta = liveOffset;
    setLiveOffset(0);
    startXRef.current = null;
    if (delta < -30 && idx < items.length - 1) setIdx(idx + 1);
    else if (delta > 30 && idx > 0) setIdx(idx - 1);
  };

  return (
    <div
      style={{ width: 160, height: 90, borderRadius: 8, overflow: "hidden", background: "#111", flexShrink: 0, position: "relative", touchAction: "pan-y" }}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onClick={() => onExpand?.(items[idx])}
    >
      <div style={{
        display: "flex",
        height: "100%",
        transform: `translateX(calc(${-idx * 160}px + ${liveOffset}px))`,
        transition: liveOffset !== 0 ? "none" : "transform 0.3s cubic-bezier(0.25, 0.46, 0.45, 0.94)",
        willChange: "transform",
      }}>
        {items.map((t, i) => (
          <div key={i} style={{ width: 160, height: 90, flexShrink: 0 }}>
            {t.kind === "img" ? (
              <img src={t.src} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
            ) : (
              <video autoPlay loop muted playsInline style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}>
                <source src={t.src} type="video/mp4" />
              </video>
            )}
          </div>
        ))}
      </div>
      {items.length > 1 && (
        <div style={{ position: "absolute", bottom: 5, left: 0, right: 0, display: "flex", justifyContent: "center", gap: 3, pointerEvents: "none" }}>
          {items.map((_, i) => (
            <div key={i} style={{
              width: i === idx ? 10 : 3, height: 3, borderRadius: 2,
              background: i === idx ? "#fff" : "rgba(255,255,255,0.5)",
              transition: "width 0.2s, background 0.2s",
            }} />
          ))}
        </div>
      )}
    </div>
  );
}

function Tile({
  src,
  kind,
  poster,
}: {
  src: string;
  kind: "img" | "video";
  poster?: string;
}) {
  return (
    <div
      style={{
        width: 372,
        height: 209.25,
        borderRadius: 10,
        overflow: "hidden",
        boxShadow: "rgba(24, 0, 231, 0.04) 0px 8px 12px 0px",
        background: "#fff",
      }}
    >
      {kind === "img" ? (
        <img
          src={src}
          alt=""
          width={372}
          height={210}
          loading="lazy"
          style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
        />
      ) : (
        <video
          autoPlay
          loop
          muted
          playsInline
          poster={poster}
          style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
        >
          <source src={src} type={src.endsWith(".mov") ? "video/mp4" : "video/webm"} />
          {!src.endsWith(".mov") && <source src={src.replace(".webm", ".mp4")} type="video/mp4" />}
        </video>
      )}
    </div>
  );
}

function baseVisualStyle(pillar: Pillar, initialTranslate: string): React.CSSProperties {
  return {
    position: "absolute",
    inset: 0,
    background: PILLAR_BG[pillar],
    borderRadius: 24,
    overflow: "hidden",
    transform: `translateY(${initialTranslate})`,
    opacity: 1,
    visibility: "visible",
    transition: "opacity 0.3s ease, visibility 0s linear 0s",
    willChange: "transform, opacity",
  };
}

const JOURNAL_TILES = [
  { icon: "BarChart", title: "Performance chiffrée", desc: "Métriques précises de tes résultats" },
  { icon: "Clock", title: "Discipline par session", desc: "Mesure ta rigueur réelle, pas ton ressenti." },
  { icon: "AlertTriangle", title: "Erreurs comportementales", desc: "Détecte les schémas qui sabotent ta performance." },
  { icon: "TrendingUp", title: "Drawdown maîtrisé", desc: "Contrôle ton risque. Protège ton capital." },
  { icon: "CheckCircle", title: "Performance mesurée", desc: "Win rate, profit factor, rentabilité réelle." },
  { icon: "Check", title: "Qualité d'exécution", desc: "Précision de tes entrées et sorties" },
];

const JOURNAL_ICONS: Record<string, React.ReactNode> = {
  BarChart: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="12" width="4" height="9" rx="1"/><rect x="10" y="8" width="4" height="13" rx="1"/><rect x="17" y="3" width="4" height="18" rx="1"/></svg>
  ),
  Clock: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
  ),
  AlertTriangle: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
  ),
  TrendingUp: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>
  ),
  CheckCircle: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 11.08V12a10 10 0 11-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
  ),
  Check: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
  ),
};

function JournalTile({ title, desc }: { icon: string; title: string; desc: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 3, paddingBottom: 14, borderBottom: "1px solid oklch(0.93 0.004 286.32)" }}>
      <div style={{ fontSize: 14, fontWeight: 600, color: "oklch(0.141 0.005 285.823)", lineHeight: "20px", letterSpacing: "-0.01em" }}>
        {title}
      </div>
      <div style={{ fontSize: 13, fontWeight: 400, color: "oklch(0.552 0.016 285.938)", lineHeight: "18px" }}>
        {desc}
      </div>
    </div>
  );
}

function LearningVisual({
  innerRef,
}: {
  innerRef: (el: HTMLDivElement | null) => void;
}) {
  return (
    <div ref={innerRef} style={baseVisualStyle("learning", "0%")}>
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 320,
          display: "grid",
          gridTemplateColumns: "repeat(3, 372px)",
          gridTemplateRows: "repeat(3, 209.25px)",
          gap: 32,
          transform:
            "matrix(0.840991, -0.103842, 0.194158, 0.845724, -273.456, -1.62392)",
          transformOrigin: "0 0",
        }}
      >
        {LEARNING_TILES.map((t) => (
          <Tile key={t.src} {...t} />
        ))}
      </div>
    </div>
  );
}

function CenteredImageVisual({
  innerRef,
  pillar,
  src,
  width,
  height,
  alt,
}: {
  innerRef: (el: HTMLDivElement | null) => void;
  pillar: Pillar;
  src: string;
  width: number;
  height: number;
  alt: string;
}) {
  return (
    <div
      ref={innerRef}
      style={{
        ...baseVisualStyle(pillar, "101%"),
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <img
        src={src}
        alt={alt}
        width={width}
        height={height}
        loading="lazy"
        style={{ width, height, display: "block" }}
      />
    </div>
  );
}

function Lightbox({ src, kind, onClose }: { src: string; kind: "img" | "video"; onClose: () => void }) {
  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed", inset: 0, zIndex: 9999,
        background: "rgba(0,0,0,0.85)",
        display: "flex", alignItems: "center", justifyContent: "center",
        padding: 16,
        backdropFilter: "blur(6px)",
      }}
    >
      <button
        onClick={onClose}
        style={{
          position: "absolute", top: 16, right: 16,
          width: 36, height: 36, borderRadius: "50%",
          background: "rgba(255,255,255,0.15)",
          border: "none", cursor: "pointer",
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: 20, color: "#fff",
        }}
      >×</button>
      {kind === "video" ? (
        <video
          autoPlay loop muted playsInline
          onClick={(e) => e.stopPropagation()}
          style={{ maxWidth: "100%", maxHeight: "90vh", borderRadius: 12, display: "block" }}
        >
          <source src={src} type="video/mp4" />
        </video>
      ) : (
        <img
          src={src}
          alt=""
          onClick={(e) => e.stopPropagation()}
          style={{ maxWidth: "100%", maxHeight: "90vh", borderRadius: 12, objectFit: "contain", display: "block" }}
        />
      )}
    </div>
  );
}

export function EcosystemSection() {
  const copyRefs = useRef<Array<HTMLDivElement | null>>([]);
  const visualRefs = useRef<Array<HTMLDivElement | null>>([]);
  const [lightbox, setLightbox] = useState<{ src: string; kind: "img" | "video" } | null>(null);
  const [resourceIdx, setResourceIdx] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setResourceIdx(i => (i + 1) % 4), 3200);
    return () => clearInterval(t);
  }, []);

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
    <>
    {lightbox && <Lightbox src={lightbox.src} kind={lightbox.kind} onClose={() => setLightbox(null)} />}
    <section
      id="services"
      className="ecosystem"
      style={{ width: "100%", padding: "80px 0 120px", letterSpacing: "-0.01em" }}
    >
      <div className="mx-auto" style={{ maxWidth: 1400, padding: "0 20px" }}>
        {/* Section header */}
        <div style={{ display: "grid", placeItems: "center", paddingBottom: 56 }}>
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
            Une méthode d&apos;apprentissage conçue pour{" "}
            <span
              style={{
                backgroundImage:
                  "linear-gradient(90deg, rgb(10, 171, 240), rgb(143, 102, 255), rgb(231, 46, 235))",
                WebkitBackgroundClip: "text",
                backgroundClip: "text",
                color: "transparent",
              }}
            >
              votre réussite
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
              <div
                style={{
                  width: 640,
                  height: 760,
                  transform: "scale(1.2)",
                  transformOrigin: "0 0",
                  position: "relative",
                }}
              >
              <LearningVisual
                innerRef={(el) => {
                  visualRefs.current[0] = el;
                }}
              />
              <div
                ref={(el) => { visualRefs.current[1] = el; }}
                style={{ ...baseVisualStyle("coachings", "101%"), display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16, padding: "40px 44px", overflow: "hidden" }}
              >
                <img src="/images/ecosystem/tpln-section2-1.webp" alt="TPLN" loading="lazy" style={{ width: "100%", maxHeight: 240, objectFit: "contain", borderRadius: 10, display: "block" }} />
                <img src="/images/ecosystem/tpln-section2-2.webp" alt="TPLN" loading="lazy" style={{ width: "100%", maxHeight: 240, objectFit: "contain", borderRadius: 10, display: "block" }} />
              </div>
              <div
                ref={(el) => { visualRefs.current[2] = el; }}
                style={{ ...baseVisualStyle("indicator", "101%"), display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "40px 44px", overflow: "hidden" }}
              >
                <img src="/indicateur.png" alt="Indicateur TradingView TPLN" loading="lazy" style={{ width: "100%", height: "auto", borderRadius: 14, display: "block" }} />
              </div>
              <div
                ref={(el) => { visualRefs.current[3] = el; }}
                style={{ ...baseVisualStyle("community", "101%"), display: "flex", alignItems: "center", justifyContent: "center", padding: "40px 44px" }}
              >
                <video autoPlay loop muted playsInline poster="/images/ecosystem/tpln-section3-poster.jpg" style={{ width: "100%", height: "auto", borderRadius: 14, display: "block" }}>
                  <source src="/images/ecosystem/tpln-section3.mp4" type="video/mp4" />
                </video>
              </div>
              <div
                ref={(el) => { visualRefs.current[4] = el; }}
                style={{ ...baseVisualStyle("resources", "101%"), overflow: "hidden" }}
              >
                <div
                  style={{
                    display: "flex",
                    width: "400%",
                    height: "100%",
                    transform: `translateX(-${resourceIdx * 25}%)`,
                    transition: "transform 0.55s cubic-bezier(0.4, 0, 0.2, 1)",
                  }}
                >
                  {["tpln-section4-1.webp","tpln-section4-2.webp","tpln-section4-3.webp","tpln-section4-4.webp"].map((f) => (
                    <div key={f} style={{ width: "25%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", padding: "40px 56px" }}>
                      <img
                        src={`/images/ecosystem/${f}`}
                        alt="App TPLN"
                        loading="lazy"
                        style={{ width: "100%", maxWidth: 220, height: "auto", maxHeight: "90%", objectFit: "contain", borderRadius: 14, display: "block", boxShadow: "0 8px 32px rgba(0,0,0,0.22)" }}
                      />
                    </div>
                  ))}
                </div>
              </div>
              </div>
            </div>
          </div>

          {/* RIGHT: scrolling copy stack */}
          <div style={{ flex: "1 1 auto" }}>
            {PILLARS.map((pillar, idx) => {
              const { badge, Icon, h3, p } = COPY[pillar];
              return (
                <div
                  key={pillar}
                  ref={(el) => {
                    copyRefs.current[idx] = el;
                  }}
                  data-pillar={pillar}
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
                    <Icon />
                    {badge}
                  </span>
                  <h3
                    style={{
                      fontSize: 36,
                      fontWeight: 600,
                      lineHeight: "40px",
                      letterSpacing: "-0.03em",
                      color: "oklch(0.141 0.005 285.823)",
                      padding: "16px 0 40px",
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
                  {pillar === "learning" && (
                    <div style={{ marginTop: 28, display: "flex", flexDirection: "column", gap: 14 }}>
                      {JOURNAL_TILES.map((t) => (
                        <JournalTile key={t.title} {...t} />
                      ))}
                    </div>
                  )}
                  {pillar === "community" && (
                    <div
                      style={{
                        marginTop: 32,
                        padding: 28,
                        borderRadius: 16,
                        border: "1px solid oklch(0.92 0.004 286.32)",
                        background: "oklch(0.98 0 0)",
                      }}
                    >
                      <div
                        style={{
                          fontSize: 18,
                          fontWeight: 700,
                          lineHeight: "24px",
                          color: "oklch(0.141 0.005 285.823)",
                          marginBottom: 20,
                        }}
                      >
                        Inclus dans le plan
                      </div>
                      <ul
                        style={{
                          margin: 0,
                          padding: 0,
                          listStyle: "none",
                          display: "flex",
                          flexDirection: "column",
                          gap: 14,
                        }}
                      >
                        {[
                          "Sessions live 5 jours / semaine",
                          "Opportunités validées et expliquées",
                          "Notification instantanée via l'application",
                          "Journal public des performances partagées",
                        ].map((item) => (
                          <li
                            key={item}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 12,
                              fontSize: 15,
                              fontWeight: 400,
                              lineHeight: "21px",
                              color: "oklch(0.141 0.005 285.823)",
                            }}
                          >
                            <span
                              style={{
                                width: 8,
                                height: 8,
                                borderRadius: "50%",
                                background: "oklch(0.5 0.15 260)",
                                flexShrink: 0,
                              }}
                            />
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Mobile stacked layout */}
        <div className="flex flex-col gap-20 lg:hidden">
          {PILLARS.map((pillar) => {
            const { badge, Icon, h3, p } = COPY[pillar];
            if (pillar === "learning") {
              return (
                <div key={pillar}>
                  <div
                    style={{
                      position: "relative",
                      background: PILLAR_BG[pillar],
                      borderRadius: 24,
                      overflow: "hidden",
                    }}
                  >
                    <div style={{ padding: "16px 0", display: "flex", flexDirection: "column", gap: 12, overflow: "hidden",
                      WebkitMaskImage: "linear-gradient(to right, transparent 0, #000 40px, #000 calc(100% - 40px), transparent 100%)",
                      maskImage: "linear-gradient(to right, transparent 0, #000 40px, #000 calc(100% - 40px), transparent 100%)",
                    }}>
                      <style>{`
                        @keyframes slide-left { from { transform: translateX(0); } to { transform: translateX(-50%); } }
                        @keyframes slide-right { from { transform: translateX(-50%); } to { transform: translateX(0); } }
                      `}</style>
                      {[
                        { tiles: [SWIPE_TILE_GROUPS[0], SWIPE_TILE_GROUPS[1], SWIPE_TILE_GROUPS[2], SWIPE_TILE_GROUPS[3]], dir: "left", dur: "50s" },
                        { tiles: [SWIPE_TILE_GROUPS[4], SWIPE_TILE_GROUPS[5], SWIPE_TILE_GROUPS[6], SWIPE_TILE_GROUPS[7]], dir: "right", dur: "60s" },
                        { tiles: [SWIPE_TILE_GROUPS[8], SWIPE_TILE_GROUPS[0], SWIPE_TILE_GROUPS[4], SWIPE_TILE_GROUPS[2]], dir: "left", dur: "45s" },
                      ].map((row, rowIdx) => (
                        <div key={rowIdx} style={{ overflow: "hidden" }}>
                          <div style={{
                            display: "flex",
                            gap: 12,
                            width: "max-content",
                            animation: `${row.dir === "left" ? "slide-left" : "slide-right"} ${row.dur} linear infinite`,
                          }}>
                            {[...row.tiles, ...row.tiles].map((group, i) => (
                              <SwipeTile key={i} items={group} onExpand={(item) => setLightbox({ src: item.src, kind: item.kind })} />
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                    <div style={{ padding: "24px 24px 32px" }}>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                          padding: "4px 8px",
                          height: 24,
                          background: "rgba(255,255,255,0.85)",
                          color: "oklch(0.21 0.006 285.885)",
                          fontSize: 12,
                          lineHeight: "12px",
                          fontWeight: 500,
                          letterSpacing: "0.12px",
                          borderRadius: 9999,
                        }}
                      >
                        <Icon />
                        {badge}
                      </span>
                      <h3
                        style={{
                          fontSize: 28,
                          fontWeight: 600,
                          lineHeight: 1.15,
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
                          fontSize: 17,
                          fontWeight: 400,
                          lineHeight: 1.5,
                          letterSpacing: "-0.02em",
                          color: "oklch(0.141 0.005 285.823)",
                          margin: 0,
                        }}
                      >
                        {p}
                      </p>
                    </div>
                  </div>
                </div>
              );
            }
            return (
              <div key={pillar}>
                <div
                  style={{
                    position: "relative",
                    background: PILLAR_BG[pillar],
                    borderRadius: 24,
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      position: "relative",
                      height: (pillar === "indicator" || pillar === "community") ? "auto" : 380,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      overflow: "hidden",
                    }}
                  >
                    {pillar === "coachings" ? (
                      <div style={{ display: "flex", flexDirection: "column", gap: 12, padding: "16px 24px", width: "100%" }}>
                        <img src="/images/ecosystem/tpln-section2-1.webp" alt="" loading="lazy" style={{ width: "100%", maxHeight: 160, objectFit: "contain", borderRadius: 10, display: "block" }} />
                        <img src="/images/ecosystem/tpln-section2-2.webp" alt="" loading="lazy" style={{ width: "100%", maxHeight: 160, objectFit: "contain", borderRadius: 10, display: "block" }} />
                      </div>
                    ) : pillar === "indicator" ? (
                      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "16px 24px", width: "100%" }}>
                        <img src="/indicateur.png" alt="Indicateur TradingView TPLN" loading="lazy" style={{ width: "100%", height: "auto", borderRadius: 14, display: "block" }} />
                      </div>
                    ) : pillar === "community" ? (
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: "16px 24px", width: "100%" }}>
                        <video autoPlay loop muted playsInline poster="/images/ecosystem/tpln-section3-poster.jpg" style={{ width: "100%", height: "auto", borderRadius: 14, display: "block" }}>
                          <source src="/images/ecosystem/tpln-section3.mp4" type="video/mp4" />
                        </video>
                      </div>
                    ) : (
                      <div style={{
                        overflow: "hidden", width: "100%", padding: "16px 0",
                        WebkitMaskImage: "linear-gradient(to right, transparent 0, #000 40px, #000 calc(100% - 40px), transparent 100%)",
                        maskImage: "linear-gradient(to right, transparent 0, #000 40px, #000 calc(100% - 40px), transparent 100%)",
                      }}>
                        <div style={{
                          display: "flex", gap: 16, width: "max-content",
                          animation: "slide-left 28s linear infinite",
                        }}>
                          {[..."tpln-section4-1.webp,tpln-section4-2.webp,tpln-section4-3.webp,tpln-section4-4.webp,tpln-section4-1.webp,tpln-section4-2.webp,tpln-section4-3.webp,tpln-section4-4.webp".split(",")].map((f, i) => (
                            <img key={i} src={`/images/ecosystem/${f}`} alt="App TPLN" loading="lazy" onClick={() => setLightbox({ src: `/images/ecosystem/${f}`, kind: "img" })} style={{ width: 140, height: "auto", borderRadius: 12, display: "block", flexShrink: 0, cursor: "pointer" }} />
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                  <div style={{ padding: "24px 24px 32px" }}>
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        padding: "4px 8px",
                        height: 24,
                        background: "rgba(255,255,255,0.85)",
                        color: "oklch(0.21 0.006 285.885)",
                        fontSize: 12,
                        lineHeight: "12px",
                        fontWeight: 500,
                        letterSpacing: "0.12px",
                        borderRadius: 9999,
                      }}
                    >
                      <Icon />
                      {badge}
                    </span>
                    <h3
                      style={{
                        fontSize: 28,
                        fontWeight: 600,
                        lineHeight: 1.15,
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
                        fontSize: 17,
                        fontWeight: 400,
                        lineHeight: 1.5,
                        letterSpacing: "-0.02em",
                        color: "oklch(0.141 0.005 285.823)",
                        margin: 0,
                      }}
                    >
                      {p}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
    </>
  );
}
