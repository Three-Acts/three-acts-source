import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { mockPreview } from "./scripts/mock-preview.ts";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const apiOrigin = env.API_ORIGIN?.trim();

  if (env.VERCEL_ENV === "production" && (env.VITE_CMS_BACKEND !== "rest" || !(apiOrigin || env.VITE_API_URL?.trim()))) {
    throw new Error("Source production builds require VITE_CMS_BACKEND=rest and API_ORIGIN or VITE_API_URL.");
  }

  return {
    plugins: [react(), tailwindcss(), mode === "development" && env.VITE_CMS_BACKEND !== "rest" && mockPreview()],
    server: apiOrigin
      ? {
          proxy: {
            "/api": {
              target: apiOrigin,
              changeOrigin: true
            }
          }
        }
      : undefined
  };
});
