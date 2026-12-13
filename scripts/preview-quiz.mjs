import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

const server = await createServer({
  configFile: false,
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) }, dedupe: ["katex"] },
  server: { host: "127.0.0.1", port: 5193, strictPort: true },
});
await server.listen();
console.log("Quiz preview: http://127.0.0.1:5193/artifacts/quiz-runner-preview/index.html");
