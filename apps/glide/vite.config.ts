import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileSync } from "@terratable/file-sync/plugin";
import * as path from "node:path";
import * as fs from "node:fs";

const tableDir = path.resolve(__dirname, "data/coffee-machines.table");

const initialSchema = fs.readFileSync(path.join(tableDir, "schema.jsonc"), "utf8");
const initialData = fs.readFileSync(path.join(tableDir, "data.jsonc"), "utf8");

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    fileSync({ tableDir }),
  ],
  define: {
    // Relative paths (relative to tableDir) — matches what the plugin expects on the wire
    __DATA_REL_PATH__: JSON.stringify("data.jsonc"),
    __SCHEMA_REL_PATH__: JSON.stringify("schema.jsonc"),
    // Initial file contents injected at dev-server start
    __INITIAL_SCHEMA__: JSON.stringify(initialSchema),
    __INITIAL_DATA__: JSON.stringify(initialData),
  },
  server: {
    port: 5173,
    // awaitWriteFinish is also set by the plugin's config() hook — belt and braces
  },
});
