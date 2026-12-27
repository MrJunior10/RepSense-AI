import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Serve the exact runtime from the npm lockfile, including its redistribution notices.
const vision = dirname(fileURLToPath(import.meta.resolve("@mediapipe/tasks-vision")));
const assets = join(import.meta.dirname, "public", "mediapipe");
const model = readFileSync(join(import.meta.dirname, "public", "models", "pose_lite_v1.task"));
if (
  createHash("sha256").update(model).digest("hex") !==
  "59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a"
) {
  throw new Error("Unexpected pose model. Restore pose_lite_v1.task from the pinned source.");
}
mkdirSync(assets, { recursive: true });
for (const variant of ["vision_wasm_internal", "vision_wasm_module_internal"]) {
  for (const ext of ["js", "wasm"]) {
    const file = `${variant}.${ext}`;
    copyFileSync(join(vision, "wasm", file), join(assets, file));
  }
}
for (const name of ["LICENSE", "NOTICE"])
  copyFileSync(join(vision, name), join(assets, `${name}.txt`));

const local = {
  host: "127.0.0.1",
  strictPort: true,
  cors: false,
  proxy: {
    "^/api/companion/stream$": { target: "http://127.0.0.1:8000", ws: true },
    "/api/": "http://127.0.0.1:8000",
  },
  headers: {
    "Permissions-Policy": "camera=(self), microphone=(self), geolocation=()",
    "Content-Security-Policy":
      "connect-src 'self' ws://127.0.0.1:*; worker-src 'self'; img-src 'self' data:; media-src 'self' blob:; font-src 'self'; frame-ancestors 'none'; object-src 'none'",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
  },
};

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: "serve-pose-worker-loader",
      configureServer(server) {
        // The SDK dynamically imports this public module. Vite otherwise tries to transform it.
        const loader = "/mediapipe/vision_wasm_module_internal.js";
        const code = readFileSync(join(assets, "vision_wasm_module_internal.js"));
        server.middlewares.use((req, res, next) => {
          if (req.url?.split("?")[0] !== loader) return next();
          res.setHeader("Content-Type", "text/javascript");
          res.end(code);
        });
      },
    },
  ],
  worker: { format: "es" },
  envDir: false,
  server: { ...local, port: 5173 },
  preview: { ...local, port: 4173 },
  test: { environment: "jsdom" },
});
