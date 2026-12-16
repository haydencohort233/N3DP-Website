// Usage: node scripts/hash-password.js "your admin password"
// Paste the printed line into the backend's environment variables (cPanel).
import { hashPassword } from "../lib/security.js";

const pw = process.argv[2];
if (!pw || pw.length < 10) {
  console.error('Usage: node scripts/hash-password.js "a password of 10+ characters"');
  process.exit(1);
}
console.log(`ADMIN_PASSWORD_HASH=${hashPassword(pw)}`);
