import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";

// Scroll to top on page changes — but not when opening/closing an item on
// the same page (/shop <-> /shop/<id>, /gallery <-> /gallery/<id>), so the
// list keeps its scroll position behind the popup.
const section = (path) => path.split("/")[1] || "";
const ITEM_SECTIONS = new Set(["shop", "gallery"]);

export default function ScrollToTop() {
  const { pathname } = useLocation();
  const prev = useRef(pathname);

  useEffect(() => {
    const from = prev.current;
    prev.current = pathname;
    if (from !== pathname && section(from) === section(pathname) && ITEM_SECTIONS.has(section(pathname))) return;
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [pathname]);

  return null;
}
