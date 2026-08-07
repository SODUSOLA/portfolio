import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import { projects } from "./src/data/projects.ts";
import { site } from "./src/config/site.ts";

/** Emits sitemap.xml from the route table, so it can't drift from the data. */
function sitemap(): Plugin {
  return {
    name: "generate-sitemap",
    apply: "build",
    generateBundle() {
      const today = new Date().toISOString().slice(0, 10);
      const urls = ["/", ...projects.map((project) => `/work/${project.id}`)];
      const body = urls
        .map(
          (url) =>
            `  <url>\n` +
            `    <loc>${site.url}${url}</loc>\n` +
            `    <lastmod>${today}</lastmod>\n` +
            `    <priority>${url === "/" ? "1.0" : "0.8"}</priority>\n` +
            `  </url>`
        )
        .join("\n");

      this.emitFile({
        type: "asset",
        fileName: "sitemap.xml",
        source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`,
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), sitemap()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    // Fonts are already compressed; inlining them as base64 would only inflate the CSS.
    assetsInlineLimit: 2048,
  },
});
