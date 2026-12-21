// src/pages/Gallery.jsx
import { useState, useEffect, useRef, useMemo } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { toSlug } from "./Shop";
import { useShopData } from "../context/ShopContext";
import { makeShopMatcher } from "../utils/shopMatch";
import galleryData from "../config/galleryData";
import SEO from "../components/SEO";
import config from "../config";
import GalleryModal from "../components/GalleryModal";
import "../css/Gallery.css";
import OptimizedImage from "../components/OptimizedImage";

export default function Gallery() {
  const [itemsPerPage, setItemsPerPage] = useState(24);
  const [currentPage, setCurrentPage] = useState(1);

  // Open item comes from the URL: /gallery/<item-id>?photo=<n>
  const { itemId } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedCategories, setSelectedCategories] = useState(() => {
  const category = searchParams.get("category");
    return category ? [category] : [];
  }); // [] = All
  const [searchTerm, setSearchTerm] = useState("");
  const [sortOption, setSortOption] = useState("newest"); // "newest" | "oldest" | "title-asc" | "title-desc"
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const filterRef = useRef(null);

  const handleTagClick = (tag) => {
    setSearchTerm(tag);
    setSelectedCategories([]);
    setCurrentPage(1);
  };

  // Build category counts from full data
  const categoryCounts = useMemo(() => {
    return galleryData.reduce((acc, item) => {
      const cat = item.category || "Uncategorized";
      acc[cat] = (acc[cat] || 0) + 1;
      return acc;
    }, {});
  }, []);

  // 1) Filter by category ([] = all)
  const categoryFiltered = useMemo(() => {
    return selectedCategories.length === 0
      ? galleryData
      : galleryData.filter((img) =>
          selectedCategories.includes(img.category || "Uncategorized")
        );
  }, [selectedCategories]);

  // 2) Filter by search (title, category, tags, per-photo fields)
function normalizePhotosForSearch(item) {
  if (Array.isArray(item.photos) && item.photos.length) {
    return item.photos
      .filter((p) => p && p.src)
      .map((p) => ({
        src: p.src,
        title: p.title || "",
        description: p.description || "",
        tags: Array.isArray(p.tags) ? p.tags : [],
        label: p.label || "",
      }));
  }

  if (Array.isArray(item.images) && item.images.length) {
    return item.images
      .map((im) => (typeof im === "string" ? { src: im } : im))
      .filter((p) => p && p.src)
      .map((p) => ({
        src: p.src,
        title: p.title || "",
        description: p.description || "",
        tags: Array.isArray(p.tags) ? p.tags : [],
        label: p.label || "",
      }));
  }

  return item?.src ? [{ src: item.src, title: "", description: "", tags: [], label: "" }] : [];
}

function buildSearchEntries(items) {
  const entries = [];
  items.forEach((item, itemIndex) => {
    const photos = normalizePhotosForSearch(item);

    photos.forEach((p, photoIndex) => {
      const displayTitle = (p.title && p.title.trim()) ? p.title : (item.title || "");
      const searchText = [
        displayTitle,
        item.category || "",
        item.description || "",
        (Array.isArray(item.tags) ? item.tags.join(" ") : ""),
        p.label || "",
        p.title || "",
        p.description || "",
        (Array.isArray(p.tags) ? p.tags.join(" ") : ""),
      ].join(" ").toLowerCase();

      entries.push({
        key: `${item.id || itemIndex}-${photoIndex}-${p.src}`,
        itemIndex,
        photoIndex,
        displaySrc: p.src,
        displayTitle,
        date: item.date || "",
        category: item.category || "Uncategorized",
        searchText,
      });
    });
  });
  return entries;
}

const normalizedSearch = searchTerm.trim().toLowerCase();

const entriesAll = useMemo(
  () => buildSearchEntries(categoryFiltered),
  [categoryFiltered]
);

const searchEntries = useMemo(() => {
  if (!normalizedSearch) return entriesAll;
  return entriesAll.filter((e) => e.searchText.includes(normalizedSearch));
}, [entriesAll, normalizedSearch]);

// Prints that are also for sale go after the one-offs, with a link to buy
const { products: shopProducts } = useShopData();
const matchShop = useMemo(() => makeShopMatcher(shopProducts), [shopProducts]);

const filteredEntries = useMemo(() => {
  return [...searchEntries].sort((a, b) => {
    if (!normalizedSearch) {
      const sa = matchShop(a.displayTitle) ? 1 : 0;
      const sb = matchShop(b.displayTitle) ? 1 : 0;
      if (sa !== sb) return sa - sb;
    }
    if (sortOption === "newest" || sortOption === "oldest") {
      const da = new Date(a.date || 0).getTime();
      const db = new Date(b.date || 0).getTime();
      if (Number.isNaN(da) || Number.isNaN(db)) return 0;
      return sortOption === "newest" ? db - da : da - db;
    }

    const ta = (a.displayTitle || "").toLowerCase();
    const tb = (b.displayTitle || "").toLowerCase();
    if (sortOption === "title-asc") return ta.localeCompare(tb);
    if (sortOption === "title-desc") return tb.localeCompare(ta);
    return 0;
  });
}, [searchEntries, sortOption, normalizedSearch, matchShop]);

const totalPages = Math.ceil(filteredEntries.length / itemsPerPage);
const startIndex = (currentPage - 1) * itemsPerPage;
const visibleEntries = filteredEntries.slice(startIndex, startIndex + itemsPerPage);

  const allSelected = selectedCategories.length === 0;

useEffect(() => {
  setSearchParams(prev => {
    const next = new URLSearchParams(prev);
    if (selectedCategories.length === 1) {
      next.set("category", selectedCategories[0]);
    } else {
      next.delete("category");
    }
    return next; // preserves ?photo= if present
  }, { replace: true });
}, [selectedCategories, setSearchParams]);

  // Close filter popover when clicking outside
  useEffect(() => {
    if (!isFilterOpen) return;

    const handleClickOutside = (e) => {
      if (filterRef.current && !filterRef.current.contains(e.target)) {
        setIsFilterOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isFilterOpen]);

  // ── Open item (from URL) ──
  // Popup arrows follow the same order as the grid (sort + search + category)
  const gridOrder = [];
  const seen = new Set();
  for (const e of filteredEntries) {
    const item = categoryFiltered[e.itemIndex];
    if (item && !seen.has(item.id)) { seen.add(item.id); gridOrder.push(item); }
  }
  const listForModal = itemId && seen.has(itemId) ? gridOrder : galleryData;
  const openIndex = itemId ? listForModal.findIndex((x) => x.id === itemId) : -1;
  const openItem = openIndex >= 0 ? listForModal[openIndex] : null;
  const photoParam = searchParams.get("photo");
  const openPhotoIndex = Number.isInteger(Number(photoParam)) ? Number(photoParam) : 0;
  const keepCategory = () => (selectedCategories.length === 1 ? `?category=${encodeURIComponent(selectedCategories[0])}` : "");

  const openEntry = (item, photoIndex = 0) => {
    const params = new URLSearchParams();
    if (selectedCategories.length === 1) params.set("category", selectedCategories[0]);
    if (photoIndex) params.set("photo", String(photoIndex));
    const qs = params.toString();
    navigate(`/gallery/${item.id}${qs ? `?${qs}` : ""}`);
  };

  const closeEntry = () => navigate(`/gallery${keepCategory()}`);

  const setPhotoInUrl = (i) => {
    if ((Number(searchParams.get("photo")) || 0) === i) return;
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (i) next.set("photo", String(i));
      else next.delete("photo");
      return next;
    }, { replace: true });
  };

  const toggleCategory = (cat) => {
    setSelectedCategories((prev) => {
      if (prev.includes(cat)) return prev.filter((c) => c !== cat);
      return [...prev, cat];
    });
    setCurrentPage(1);
  };

  const clearCategories = () => {
    setSelectedCategories([]); // back to All
    setCurrentPage(1);
  };

  // Old share links: /gallery?photo=title-slug  ->  /gallery/<id>
  if (!itemId && photoParam && !/^d+$/.test(photoParam)) {
    const match = galleryData.find((item) => toSlug(item.title) === toSlug(photoParam));
    return <Navigate to={match ? `/gallery/${match.id}` : "/gallery"} replace />;
  }
  const itemNotFound = itemId && !openItem;

  return (
    <main className="gallery-page">
    <SEO
      title={
        openItem
          ? `${openItem.title} — ${config.site.name}`
          : selectedCategories.length === 1
            ? `${selectedCategories[0]} 3D Prints — ${config.site.name}`
            : undefined
      }
      description={
        openItem
          ? openItem.description
          : selectedCategories.length === 1
            ? `Browse our ${selectedCategories[0]} 3D printed creations.`
            : undefined
      }
      image={openItem ? (openItem.photos?.[openPhotoIndex]?.src || openItem.src) : undefined}
      noindex={!!itemNotFound}
    />
    <header className="page-head">
      <h1 className="page-title">Things we've printed</h1>
      <p className="page-lede">
        Custom jobs, gifts and one-offs from the shop. See something you'd like?{" "}
        <Link to="/order">Ask for one.</Link>
      </p>
    </header>
    {itemNotFound && (
      <div className="gallery-not-found">
        <span>That photo wasn't found — it may have been removed or renamed.</span>
        <button onClick={() => navigate("/gallery", { replace: true })}>✕</button>
      </div>
    )}

      {/* Row 1: Filters + Display-per-page */}
      <div className="gallery-header">
        {/* Filter button + popover */}
        <div className="gallery-filter-wrapper" ref={filterRef}>
          <button
            className="gallery-filter-button"
            onClick={() => setIsFilterOpen((o) => !o)}
          >
            <span className="gallery-filter-icon">⚙</span>
            <span>Filter</span>
            <span className="gallery-filter-summary">
              {allSelected ? "All" : `${selectedCategories.length} selected`}
            </span>
            <span className="gallery-filter-caret">▾</span>
          </button>

          {isFilterOpen && (
            <div className="gallery-filter-popover">
              <div className="gallery-filter-header">
                <span>Filter by category</span>
                <button
                  className="gallery-filter-close"
                  onClick={() => setIsFilterOpen(false)}
                >
                  ✕
                </button>
              </div>

              <div className="gallery-filter-list">
                {/* All categories */}
                <label className="gallery-filter-option">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={(e) => {
                      if (e.target.checked) clearCategories();
                    }}
                  />
                  <span>All categories ({galleryData.length})</span>
                </label>

                {Object.entries(categoryCounts).map(([cat, count]) => (
                  <label key={cat} className="gallery-filter-option">
                    <input
                      type="checkbox"
                      checked={selectedCategories.includes(cat)}
                      onChange={() => toggleCategory(cat)}
                    />
                    <span>
                      {cat} ({count})
                    </span>
                  </label>
                ))}
              </div>

              <div className="gallery-filter-footer">
                <button className="gallery-filter-clear" onClick={clearCategories}>
                  Clear
                </button>
                <button
                  className="gallery-filter-done"
                  onClick={() => setIsFilterOpen(false)}
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Display-Per-Page */}
        <div className="gallery-controls">
          <label htmlFor="perPageSelect">Per page:</label>
          <select
            id="perPageSelect"
            value={itemsPerPage}
            onChange={(e) => {
              setItemsPerPage(Number(e.target.value));
              setCurrentPage(1);
            }}
          >
            <option value={12}>12</option>
            <option value={24}>24</option>
            <option value={48}>48</option>
          </select>
        </div>
      </div>

      {/* Row 2: Search + Sort */}
      <div className="gallery-toolbar">
        <div className="gallery-search">
          <input
            type="text"
            placeholder="Search titles, tags, categories..."
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setCurrentPage(1);
            }}
          />

          {searchTerm.trim() !== "" && (
            <button
              type="button"
              className="gallery-search-clear"
              onClick={() => {
                setSearchTerm("");
                setCurrentPage(1);
              }}
              aria-label="Clear search"
              title="Clear"
            >
              ✕
            </button>
          )}
        </div>

        <div className="gallery-sort">
          <label htmlFor="sortSelect">Sort:</label>
          <select
            id="sortSelect"
            value={sortOption}
            onChange={(e) => {
              setSortOption(e.target.value);
              setCurrentPage(1);
            }}
          >
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
            <option value="title-asc">Title A–Z</option>
            <option value="title-desc">Title Z–A</option>
          </select>
        </div>
      </div>

      {/* Grid */}
    <div className="gallery-grid">
      {visibleEntries.map((e) => (
        <div
          key={e.key}
          className="gallery-item"
          onClick={() => openEntry(categoryFiltered[e.itemIndex], e.photoIndex)}
        >
          <div className="gallery-image-wrapper">
            <OptimizedImage src={e.displaySrc} variant="thumb" alt={e.displayTitle} loading="lazy" />
          </div>
          <div className="gallery-title">{e.displayTitle}</div>
          {(() => {
            const p = matchShop(e.displayTitle);
            return p ? (
              <Link
                className="gallery-shop-link"
                to={`/shop/${toSlug(p.title)}`}
                onClick={(ev) => ev.stopPropagation()}
              >
                {`In the shop: $${Number(p.price).toFixed(2)}`}
              </Link>
            ) : null;
          })()}
        </div>
      ))}
    </div>

      {/* Pagination */}
      <div className="gallery-pagination">
        {Array.from({ length: totalPages }, (_, i) => (
          <button
            key={i}
            className={currentPage === i + 1 ? "active" : ""}
            onClick={() => setCurrentPage(i + 1)}
          >
            {i + 1}
          </button>
        ))}
      </div>

      {openItem && (
        <GalleryModal
          images={listForModal}
          index={openIndex}
          initialPhotoIndex={openPhotoIndex}
          onClose={closeEntry}
          onIndexChange={(i) => openEntry(listForModal[i], 0)}
          onPhotoChange={setPhotoInUrl}
          allowTagClick
          onTagClick={handleTagClick}
          quoteTo="/order"
          quoteButtonLabel="Order"
        />
      )}
    </main>
  );
}
