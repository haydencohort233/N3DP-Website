import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // Keep the existing REACT_APP_* variable names in .env so nothing else has to change
  envPrefix: ["VITE_", "REACT_APP_"],
  build: {
    outDir: "build", // same folder you already upload to cPanel
    assetsDir: "static", // JS/CSS go in build/static, photos stay in build/assets
  },
  server: {
    port: 5173,
    // In development, forward /api calls to the local backend (cd backend && npm start)
    proxy: {
      "/api": "http://localhost:3000",
    },
  },
});
