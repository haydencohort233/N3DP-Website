// Hero.js
// Configuration for the home page banner: words, photos and slideshow timing.
// Most users will only need to edit the "Overlay content" section below.

const heroConfig = {
  // -----------------------------
  // Overlay content (edit first)
  // -----------------------------
  overlay: {
    // Big headline. Keep it short: it's drawn with "print layer" lines.
    title: "Custom 3D printing, made in Nashville.",

    subtitle: "Replacement parts, gifts and retro gaming displays. Send a file, a photo or just an idea, and we'll print it.",

    primaryCtaText: "Get a free quote",
    primaryCtaHref: "/order",

    secondaryCtaText: "Shop ready-made prints",
    secondaryCtaHref: "/shop",
  },

  // -----------------------------
  // Slideshow timing
  // -----------------------------
  // Seconds between image changes (only used when more than one image is provided)
  cycleSeconds: 6,

  // Cross-fade duration (milliseconds)
  fadeMs: 600,

  // Restarts the slideshow when switching between mobile and desktop view
  restartOnBreakpointSwitch: true,

  // Banner height and shading live in src/css/HeroSection.css

  // -----------------------------
  // Image sources
  // -----------------------------
  // Replace these paths with your own assets
  paths: {
    mobile: [
      "/assets/hero1-tall.png",
    ],
    desktop: [
      "/assets/hero1-wide.png",
      "/assets/hero2-wide.png",
    ],
  },
};

export default heroConfig;
