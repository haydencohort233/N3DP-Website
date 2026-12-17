// backend/lib/mailer.js — sends email through the shop's Gmail account.
//
// Needs one environment variable (set it in DirectAdmin):
//   GMAIL_APP_PASSWORD  the 16-character app password from the Google account
// Optional:
//   GMAIL_USER          defaults to nashville3dprinting@gmail.com
//   MAIL_TEST_OUTBOX    local testing only: write emails to this file instead of sending
//
// Every email (sent or failed) is saved in the email_log table.
import fs from "fs";
import nodemailer from "nodemailer";
import { pool } from "./db.js";

const GMAIL_USER = process.env.GMAIL_USER || "nashville3dprinting@gmail.com";
const FROM_NAME = "Nashville3DPrints";

let transport = null;

function getTransport() {
  if (transport) return transport;
  if (process.env.MAIL_TEST_OUTBOX) {
    transport = nodemailer.createTransport({ jsonTransport: true });
  } else if (process.env.GMAIL_APP_PASSWORD) {
    transport = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: { user: GMAIL_USER, pass: String(process.env.GMAIL_APP_PASSWORD).replace(/\s+/g, "") },
    });
  }
  return transport;
}

export const mailConfigured = () => !!(process.env.MAIL_TEST_OUTBOX || process.env.GMAIL_APP_PASSWORD);
export const mailFrom = () => GMAIL_USER;

const oneLine = (s, max) => String(s || "").replace(/[\r\n]+/g, " ").trim().slice(0, max);

/**
 * Send a plain-text email. Never throws.
 * @returns {Promise<{ok: boolean, error?: string}>}
 */
export async function sendEmail({ to, subject, text, kind, quoteId = null, orderId = null }) {
  const t = getTransport();
  const cleanTo = oneLine(to, 200);
  const cleanSubject = oneLine(subject, 200);
  const body = String(text || "").slice(0, 20000);
  let result;

  if (!t) {
    result = { ok: false, error: "Email isn't set up yet (GMAIL_APP_PASSWORD is missing)." };
  } else if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(cleanTo)) {
    result = { ok: false, error: "That email address doesn't look valid." };
  } else {
    try {
      const info = await t.sendMail({
        from: { name: FROM_NAME, address: GMAIL_USER },
        to: cleanTo,
        subject: cleanSubject,
        text: body,
      });
      if (process.env.MAIL_TEST_OUTBOX) fs.appendFileSync(process.env.MAIL_TEST_OUTBOX, info.message + "\n");
      result = { ok: true };
    } catch (e) {
      console.error("[mail] send failed:", e.message);
      result = {
        ok: false,
        error: /invalid login|username and password/i.test(e.message)
          ? "Gmail refused the login. Check GMAIL_APP_PASSWORD."
          : "Gmail couldn't send it right now. Try again in a minute.",
      };
    }
  }

  try {
    await pool.execute(
      `INSERT INTO email_log (kind, quote_id, order_id, to_email, subject, body, ok, error)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [kind || "other", quoteId, orderId, cleanTo, cleanSubject, body, result.ok ? 1 : 0, result.error || null]
    );
  } catch (e) {
    console.error("[mail] log failed:", e.message);
  }
  return result;
}
