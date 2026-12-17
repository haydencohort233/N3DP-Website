import { Link } from "react-router-dom";
import SEO from "../components/SEO";
import config from "../config";
import "../css/About.css";
import OptimizedImage from "../components/OptimizedImage";

export default function About() {
  const { site } = config;
  const highlightImg  = "/assets/gallery/photo5.png";
  const highlightImg2 = "/assets/gallery/photo10.png";

  return (
    <main className="about-page">
      <SEO />

      {/* ── Hero ── */}
      <header className="page-head">
        <p className="page-note">Nashville, Tennessee, since 2020</p>
        <h1 className="page-title">Made in Nashville, printed for everyone.</h1>
        <p className="page-lede">
          From a pandemic side project to a full 3D printing service — prototypes,
          custom parts, and one-of-a-kind pieces, made locally.
        </p>
      </header>

      {/* ── Story (the numbers read as one sentence, not stat tiles) ── */}
      <section className="about-story" aria-label="Our story">
        <p className="about-tally">
          <b>1,500+</b> customers, <b>35+</b> local businesses and <b>6+</b> years of printing.
        </p>
        <div className="about-letter">
          <p>
            Nashville3DPrints started in <strong>June 2020</strong> during the pandemic,
            selling door openers and straw covers. It grew into a full service covering
            prototyping, custom print requests, and CAD work. We've even taught small
            classes on the basics of 3D printing.
          </p>
          <p>
            The shop was known as <strong>Valley3DPrints</strong> until <strong>January 2026</strong>,
            when we rebranded as <strong>Nashville3DPrints</strong> to better reflect where we operate.
          </p>
          <p className="about-sign">Hayden Janes, owner</p>
        </div>
      </section>

      {/* ── Highlights ── */}
      <section className="about-proof" aria-label="Project highlights">
        <div className="about-section-head">
          <h2>Two jobs we're proud of</h2>
        </div>
        <div className="proof-grid">
          <article className="proof-card">
            <div className="proof-media">
              <OptimizedImage src={highlightImg} alt="McHenry Museum horse carousel gear" loading="lazy" />
            </div>
            <div className="proof-body">
              <div className="proof-title">The McHenry Museum — Horse Carousel</div>
              <p className="proof-text">
                A discontinued gear broke on their exhibit carousel. We reverse-engineered
                and printed a replacement — the carousel spins freely again.
              </p>
            </div>
          </article>
          <article className="proof-card">
            <div className="proof-media">
              <OptimizedImage src={highlightImg2} alt="Candle wick holders for TheSoiCo" loading="lazy" />
            </div>
            <div className="proof-body">
              <div className="proof-title">TheSoiCo Candle Co. — Wick Holders</div>
              <p className="proof-text">
                Designed and printed custom wick holders for consistent placement
                during candle assembly. Simple part, significant time saved.
              </p>
            </div>
          </article>
        </div>
      </section>

      {/* ── CTA ── */}
      <section className="about-bottom" aria-label="Get started">
        <div className="bottom-card">
          <h2>Want something made?</h2>
          <p>
            Send a photo, rough dimensions, and when you need it.
            We'll reply with a price within 24–72 hours.
          </p>
          <div className="bottom-actions">
            <Link className="about-cta" to="/order">Get a quote</Link>
            <Link className="about-link" to="/gallery">See more of our work</Link>
          </div>
        </div>
      </section>

    </main>
  );
}