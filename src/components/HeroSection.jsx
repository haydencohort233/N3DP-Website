// HeroSection.jsx
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import heroConfig from "../config/Hero";
import config from "../config";
import "../css/HeroSection.css";
import Button from "./Button";
import OptimizedImage from "./OptimizedImage";

function useMedia(q, initial = false) {
  const [m, setM] = useState(initial);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const u = () => setM(!!mq.matches);
    u();
    mq.addEventListener?.("change", u);
    return () => mq.removeEventListener?.("change", u);
  }, [q]);
  return m;
}

function DefaultOverlay() {
  const overlay = heroConfig?.overlay ?? {};
  const title = overlay.title ?? config?.site?.name ?? "";

  return (
    <div className="hero__content">
      {/* The headline "prints" in layer by layer once, then stays */}
      <h1 className="hero__title">{title}</h1>
      {overlay.subtitle && <p className="hero__subtitle">{overlay.subtitle}</p>}
      <div className="hero__actions">
        <Button href={overlay.primaryCtaHref ?? "/order"}>{overlay.primaryCtaText ?? "Get a free quote"}</Button>
        {overlay.secondaryCtaText && (
          <Link className="hero__link" to={overlay.secondaryCtaHref ?? "/shop"}>{overlay.secondaryCtaText}</Link>
        )}
      </div>
    </div>
  );
}

export default function HeroSection({
  cycleSeconds = heroConfig.cycleSeconds,
  fadeMs = heroConfig.fadeMs,
  restartOnBreakpointSwitch = heroConfig.restartOnBreakpointSwitch,
  mobileImages = heroConfig.paths.mobile,
  desktopImages = heroConfig.paths.desktop,
  children,
}) {
  const isMobile = useMedia("(max-width: 1024px)");
  const images = useMemo(
    () => (isMobile ? mobileImages : desktopImages),
    [isMobile, mobileImages, desktopImages]
  );

  const [index, setIndex] = useState(0);
  const [mountKey, setMountKey] = useState(() => (isMobile ? "m" : "d"));
  const intervalRef = useRef(null);
  const heroRef = useRef(null);


  // ✅ Efficient preload: only preload the NEXT image (instead of preloading ALL)
  useEffect(() => {
    if (!images?.length || images.length <= 1) return;

    const nextIndex = (index + 1) % images.length;
    const src = images[nextIndex];
    if (!src) return;

    const preload = () => {
      const img = new Image();
      img.src = src;
    };

    // Defer a bit so the first hero image isn't competing with preloads
    if ("requestIdleCallback" in window) {
      window.requestIdleCallback(preload, { timeout: 1200 });
    } else {
      setTimeout(preload, 250);
    }
  }, [images, index]);

  useEffect(() => {
    const k = isMobile ? "m" : "d";
    if (restartOnBreakpointSwitch && mountKey !== k) {
      setMountKey(k);
      setIndex(0);
    }
  }, [isMobile, restartOnBreakpointSwitch, mountKey]);

  useEffect(() => {
    clearInterval(intervalRef.current);
    if (images.length <= 1) return;

    const period = Math.max(1000, (cycleSeconds || 6) * 1000);
    const tick = () => setIndex((i) => (i + 1) % images.length);

    intervalRef.current = setInterval(tick, period);

    const vis = () => {
      const hidden = document.visibilityState !== "visible";
      clearInterval(intervalRef.current);
      if (!hidden) intervalRef.current = setInterval(tick, period);
    };

    document.addEventListener("visibilitychange", vis);
    return () => {
      clearInterval(intervalRef.current);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [images, cycleSeconds]);


  return (
    <section
      ref={heroRef}
      key={mountKey}
      className={`hero ${isMobile ? "hero--mobile" : "hero--desktop"}`}
      style={{
        "--fade-ms": `${fadeMs}ms`,
      }}
      aria-label="Hero"
    >
      <div className="hero__stack" aria-hidden="true">
        {images.map((src, i) => (
          <OptimizedImage
            key={`${src}-${i}`}
            src={src}
            alt=""
            className={`hero__img ${i === index ? "is-visible" : ""}`}
            loading={i === 0 ? "eager" : "lazy"}
            decoding="async"
            fetchPriority={i === 0 ? "high" : "auto"}
          />
        ))}
      </div>

      <div className="hero__overlay">
        {children ?? <DefaultOverlay />}
      </div>

    </section>
  );
}
