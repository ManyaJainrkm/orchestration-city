import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The site data (manifest.json and data/) is built by the pipeline into .cache/site and
// served as static files beside the app. It is never committed (PLAN 3).
export default defineConfig({
  plugins: [react()],
  publicDir: "../../.cache/site",
  server: { host: "127.0.0.1", port: 5181, strictPort: true },
  preview: { host: "127.0.0.1", port: 5182, strictPort: true },
});
