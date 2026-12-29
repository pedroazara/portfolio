import "dotenv/config";
import express from "express";
import path from "node:path";
import { createServer as createViteServer } from "vite";
import translate from "./server/translate";
import image from "./server/image";
import googleAgenda, { googleAgendaCallback } from "./server/googleAgenda";
import mcp, { protectedResourceMetadata } from "./server/mcp";
import { securityHeaders } from "./server/securityHeaders";

const app = express();
if (process.argv.includes("--production")) process.env.NODE_ENV = "production";
app.disable("x-powered-by");
app.use((_req, res, next) => { res.set(securityHeaders); next(); });
// Antes do limite geral: um post inteiro em Markdown passa de 128 kB.
app.all("/api/mcp", express.json({ limit: "4mb" }), mcp);
app.get(["/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/api/mcp"], protectedResourceMetadata);
app.use(express.json({ limit: "128kb" }));
app.all("/api/translate", translate);
app.all("/api/image", image);
app.all("/api/google-agenda", googleAgenda);
app.get("/api/google-agenda-callback", googleAgendaCallback);
app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    // O Vite não serve o index.html das pastas de public/: sem isto, a demo cairia no app React.
    app.use("/demos", express.static(path.join(process.cwd(), "public/demos")));
    const vite = await createViteServer({ server: { middlewareMode: true, hmr: process.env.DISABLE_HMR === "true" ? false : { port: 24678 } }, appType: "spa" });
    app.use(vite.middlewares);
  } else {
    const dist = path.join(process.cwd(), "dist");
    app.use(express.static(dist));
    app.get("*", (_req, res) => res.sendFile(path.join(dist, "index.html")));
  }
  app.listen(Number(process.env.PORT) || 3000, "127.0.0.1", () => console.log(`Server running on http://localhost:${process.env.PORT || 3000}`));
}
startServer();
