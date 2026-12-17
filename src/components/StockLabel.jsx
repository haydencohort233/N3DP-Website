// Shows "Made to order", "Only 2 left", or "Sold out" for a product's stock.
// stock: null = made to order (no limit), number = items on hand
// quiet: show nothing for made-to-order items (used on product cards, where every item would say it)
export default function StockLabel({ stock, className = "", quiet = false }) {
  if (quiet && stock == null) return null;
  let text = "Made to order";
  let tone = "info";
  if (stock === 0) { text = "Sold out"; tone = "danger"; }
  else if (stock != null && stock <= 3) { text = `Only ${stock} left`; tone = "warning"; }
  else if (stock != null) { text = "In stock"; tone = "success"; }
  return <span className={`stock-label stock-label--${tone} ${className}`}>{text}</span>;
}
