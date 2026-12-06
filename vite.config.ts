import path from "node:path"
import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"

// Override to run a second dev server next to the default one (see .claude/launch.json).
const API = process.env.API_URL ?? "http://localhost:8080"

// `npm run build:demo`: a static build with the demo router running in the browser,
// for GitHub Pages or any static host. DEMO_BASE is the path it is served under.
export default defineConfig(({ mode }) => ({
  base: mode === "demo" ? (process.env.DEMO_BASE ?? "/") : "/",
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname, "./src") },
  },
  build: { chunkSizeWarningLimit: 1500 },
  server: {
    port: Number(process.env.WEB_PORT ?? 5173),
    proxy: {
      "/api": {
        target: API,
        changeOrigin: true,
        // The API only accepts same-origin mutations; in dev the browser origin is Vite's, so present the API's own.
        configure: (proxy) => proxy.on("proxyReq", (req) => req.setHeader("origin", API)),
      },
    },
  },
}))
