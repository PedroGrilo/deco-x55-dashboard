import path from "node:path"
import { defineConfig, type Plugin } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import pkg from "./package.json" with { type: "json" }

// Override to run a second dev server next to the default one (see .claude/launch.json).
const API = process.env.API_URL ?? "http://localhost:8080"

const DEMO_TITLE = "TP-Link Deco Dashboard: live demo"
const DEMO_DESCRIPTION =
  "Self-hosted web dashboard for TP-Link Deco mesh Wi-Fi: clients, Decos, Wi-Fi, firmware and live traffic in your browser. Try the demo with sample data."

/** The public demo should be found by search engines; a self-hosted install should not. */
function demoHead(): Plugin {
  return {
    name: "demo-head",
    transformIndexHtml(html) {
      const url = process.env.DEMO_URL
      const meta = [
        `<meta name="description" content="${DEMO_DESCRIPTION}" />`,
        `<meta property="og:type" content="website" />`,
        `<meta property="og:title" content="${DEMO_TITLE}" />`,
        `<meta property="og:description" content="${DEMO_DESCRIPTION}" />`,
        ...(url ? [`<meta property="og:url" content="${url}" />`, `<link rel="canonical" href="${url}" />`] : []),
      ].join("\n    ")
      return html
        .replace(/\s*<meta name="robots" content="noindex" \/>/, "")
        .replace(/<title>.*<\/title>/, `<title>${DEMO_TITLE}</title>\n    ${meta}`)
    },
  }
}

// `npm run build:demo`: a static build with the demo router running in the browser,
// for GitHub Pages or any static host. DEMO_BASE is the path it is served under.
export default defineConfig(({ mode }) => ({
  base: mode === "demo" ? (process.env.DEMO_BASE ?? "/") : "/",
  plugins: [react(), tailwindcss(), ...(mode === "demo" ? [demoHead()] : [])],
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname, "./src") },
  },
  define: { "import.meta.env.VITE_APP_VERSION": JSON.stringify(pkg.version) },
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
