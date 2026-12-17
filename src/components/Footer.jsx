import { useMemo, useState, useEffect } from "react";
import "../css/Footer.css";
import { Link } from "react-router-dom";
import config from "../config";

function buildSocialLinks(social = {}) {
  const facebook = social.facebook
    ? social.facebook.startsWith("http") ? social.facebook : `https://www.facebook.com/${social.facebook}`
    : null;
  const instagram = social.instagram
    ? social.instagram.startsWith("http") ? social.instagram : `https://www.instagram.com/${social.instagram}`
    : null;
  const etsy = social.etsy
    ? social.etsy.startsWith("http") ? social.etsy
      : social.etsy.includes("etsy.com") ? `https://${social.etsy.replace(/^https?:\/\//, "")}`
      : `https://www.etsy.com/shop/${social.etsy}`
    : null;
  return { facebook, instagram, etsy };
}

export default function Footer() {
  const [showTop, setShowTop] = useState(false);

  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 200);
    window.addEventListener("scroll", onScroll);
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const { facebook, instagram, etsy } = useMemo(
    () => buildSocialLinks(config?.social), []
  );

  const scrollToTop = () => window.scrollTo({ top: 0, behavior: "smooth" });

  const phoneHref = config.site.phone ? `tel:${String(config.site.phone).replace(/[^\d+]/g, "")}` : "";
  const socials = [
    instagram && { href: instagram, icon: "/assets/social/instagram.png", label: "Instagram" },
    etsy && { href: etsy, icon: "/assets/social/etsy.png", label: "Etsy" },
    facebook && { href: facebook, icon: "/assets/social/facebook.png", label: "Facebook" },
  ].filter(Boolean);

  return (
    <footer className="footer">
      <div className="footer-content">
        <div className="footer-brand">
          <Link to="/" className="footer-home">
            {config.site.logoSrc && <img src={config.site.logoSrc} alt="" width="34" height="34" />}
            <span>{config.site.name}</span>
          </Link>
          <p>Custom 3D printing and ready-made prints from Nashville, Tennessee.</p>
          <Link to="/order" className="footer-cta">Get a free quote</Link>
        </div>

        <nav className="footer-col" aria-label="Footer">
          <h2>Pages</h2>
          <Link to="/shop">Shop</Link>
          <Link to="/gallery">Gallery</Link>
          <Link to="/faq">FAQ</Link>
          <Link to="/about">About</Link>
        </nav>

        <div className="footer-col">
          <h2>Contact</h2>
          <a href={`mailto:${config.site.email}`}>{config.site.email}</a>
          {phoneHref && <a href={phoneHref}>{config.site.phone}</a>}
          {socials.length > 0 && (
            <div className="footer-social" aria-label="Social links">
              {socials.map((x) => (
                <a key={x.label} className="footer-social-link" href={x.href} target="_blank" rel="noopener noreferrer" aria-label={x.label} title={x.label}>
                  <img className="footer-social-icon" src={x.icon} alt="" />
                </a>
              ))}
            </div>
          )}
        </div>
      </div>

      <p className="footer-legal">© {new Date().getFullYear()} {config.site.name}. Printed in Nashville.</p>

      {showTop && (
        <button className="scroll-top" onClick={scrollToTop} aria-label="Scroll to top">↑</button>
      )}
    </footer>
  );
}
