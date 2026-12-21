// backend/lib/migrate.js
// Creates/updates tables at startup. Safe to run every time:
// it only CREATEs missing tables and ADDs missing columns — never drops data.
// The same SQL is in backend/sql/schema.sql if you prefer running it by hand.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { pool } from "./db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const TABLES = [
  `CREATE TABLE IF NOT EXISTS quotes (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    email VARCHAR(200) NOT NULL,
    phone VARCHAR(50) NULL,
    preferred_contact VARCHAR(10) NOT NULL DEFAULT 'email',
    quantity INT NULL,
    deadline VARCHAR(50) NULL,
    message TEXT NULL,
    ref_type VARCHAR(50) NULL,
    ref_id VARCHAR(120) NULL,
    ref_name VARCHAR(255) NULL,
    ref_src VARCHAR(500) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS quote_files (
    id INT AUTO_INCREMENT PRIMARY KEY,
    quote_id INT NOT NULL,
    original_name VARCHAR(255) NOT NULL,
    stored_name VARCHAR(255) NOT NULL,
    mime_type VARCHAR(120) NULL,
    size_bytes INT NULL,
    INDEX (quote_id)
  )`,
  `CREATE TABLE IF NOT EXISTS products (
    id VARCHAR(80) PRIMARY KEY,
    title VARCHAR(200) NOT NULL,
    description TEXT NULL,
    price_cents INT NOT NULL,
    category VARCHAR(80) NULL,
    tags TEXT NULL,
    badge VARCHAR(40) NULL,
    featured TINYINT(1) NOT NULL DEFAULT 0,
    active TINYINT(1) NOT NULL DEFAULT 1,
    stock INT NULL,
    holidays TEXT NULL,
    photos TEXT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS orders (
    id INT AUTO_INCREMENT PRIMARY KEY,
    stripe_session_id VARCHAR(255) NULL UNIQUE,
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    items TEXT NOT NULL,
    subtotal_cents INT NOT NULL,
    shipping_cents INT NOT NULL DEFAULT 0,
    total_cents INT NOT NULL,
    customer_name VARCHAR(200) NULL,
    customer_email VARCHAR(200) NULL,
    customer_phone VARCHAR(50) NULL,
    shipping_address TEXT NULL,
    tracking VARCHAR(255) NULL,
    admin_notes TEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    paid_at DATETIME NULL,
    shipped_at DATETIME NULL
  )`,
  `CREATE TABLE IF NOT EXISTS settings (
    k VARCHAR(64) PRIMARY KEY,
    v TEXT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS email_log (
    id INT AUTO_INCREMENT PRIMARY KEY,
    kind VARCHAR(40) NOT NULL,
    quote_id INT NULL,
    order_id INT NULL,
    to_email VARCHAR(200) NOT NULL,
    subject VARCHAR(255) NOT NULL,
    body TEXT NULL,
    ok TINYINT(1) NOT NULL DEFAULT 0,
    error VARCHAR(255) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX (quote_id),
    INDEX (order_id)
  )`,
];

// Columns added to tables that already existed before the admin was built.
const COLUMNS = [
  ["quotes", "status", "VARCHAR(20) NOT NULL DEFAULT 'new'"],
  ["quotes", "admin_notes", "TEXT NULL"],
  ["quotes", "preserve_files", "TINYINT(1) NOT NULL DEFAULT 0"],
  ["quotes", "created_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP"],
  ["quote_files", "uploaded_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP"],
  ["quote_files", "deleted_at", "DATETIME NULL"],
  ["orders", "stock_held", "TINYINT(1) NOT NULL DEFAULT 0"],
  ["quotes", "details", "TEXT NULL"],
  ["orders", "pickup", "TINYINT(1) NOT NULL DEFAULT 0"],
];

// Runs once, right after a column is first added.
const AFTER_ADD = {
  // Orders paid before stock holding existed already had their stock taken.
  "orders.stock_held": "UPDATE orders SET stock_held = 1 WHERE status IN ('paid', 'shipped')",
};

const DEFAULT_SETTINGS = {
  shipping_flat_cents: "599",
  free_shipping_over_cents: "0", // 0 = no free-shipping threshold
  shipping_note: "Ships in 3–5 business days.",
  quote_auto_reply: "1", // email customers a "we got your request" note
};

async function columnExists(table, column) {
  const [rows] = await pool.query(
    `SELECT 1 FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`,
    [table, column]
  );
  return rows.length > 0;
}

async function seedProducts() {
  const [[{ n }]] = await pool.query("SELECT COUNT(*) AS n FROM products");
  if (Number(n) > 0) return 0;

  const file = path.join(__dirname, "..", "seed", "products.json");
  if (!fs.existsSync(file)) return 0;
  const products = JSON.parse(fs.readFileSync(file, "utf8"));

  for (const [i, p] of products.entries()) {
    await pool.execute(
      `INSERT INTO products (id, title, description, price_cents, category, tags, badge, featured, active, stock, holidays, photos, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
      [
        p.id, p.title, p.description || "", p.price_cents, p.category || null,
        JSON.stringify(p.tags || []), p.badge || null, p.featured ? 1 : 0,
        p.stock ?? null, JSON.stringify(p.holidays || []), JSON.stringify(p.photos || []), i,
      ]
    );
  }
  return products.length;
}

export async function migrate() {
  for (const sql of TABLES) await pool.query(sql);

  for (const [table, column, def] of COLUMNS) {
    if (!(await columnExists(table, column))) {
      await pool.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${def}`);
      console.log(`[migrate] Added ${table}.${column}`);
      const after = AFTER_ADD[`${table}.${column}`];
      if (after) await pool.query(after);
    }
  }

  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    await pool.query("INSERT IGNORE INTO settings (k, v) VALUES (?, ?)", [k, v]);
  }

  const seeded = await seedProducts();
  if (seeded) console.log(`[migrate] Imported ${seeded} products from seed/products.json`);
}
