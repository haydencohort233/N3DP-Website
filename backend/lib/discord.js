// backend/lib/discord.js
// Never lets customer-provided text ping @everyone / @here / roles / users.
export async function notifyDiscord(content) {
  const url = process.env.DISCORD_WEBHOOK_URL;
  if (!url) return;

  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 2500); // Discord can't slow the API down
  try {
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: ac.signal,
      body: JSON.stringify({
        content: String(content).slice(0, 1900), // stay under Discord's limit
        allowed_mentions: { parse: [] },
      }),
    });
  } catch {
    // Notification failures are never fatal
  } finally {
    clearTimeout(t);
  }
}
