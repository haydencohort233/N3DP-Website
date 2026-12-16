// Startup file for the host (DirectAdmin "Setup Node.js App": Application startup file = server.js).
// LiteSpeed loads this file with require(), which can't load a module that uses top-level await,
// so the real server lives in app.js and is loaded here with import().
import("./app.js").catch((e) => {
  console.error(e);
  process.exit(1);
});
