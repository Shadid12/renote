import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";

function syncDevVars() {
  try {
    const source = readFileSync(fileURLToPath(new URL("../../.env", import.meta.url)), "utf8");
    const lines = source
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => /^(RESEND_API_KEY|RESEND_FROM|APP_ORIGIN)=/.test(line));
    if (lines.length) {
      writeFileSync(
        fileURLToPath(new URL("./.dev.vars", import.meta.url)),
        `${lines.join("\n")}\n`,
      );
    }
  } catch {
    /* CI and previews may not have a local email secret. */
  }
}

syncDevVars();

export default defineConfig(({ command, isPreview }) => ({
  // Local requests use the API's Wrangler server; deployed builds use service bindings.
  plugins: [react(), tailwindcss(), ...(command === "build" || isPreview ? [cloudflare()] : [])],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": { target: "http://127.0.0.1:8787" },
      "/collab": { target: "http://127.0.0.1:8787", ws: true },
    },
  },
}));
