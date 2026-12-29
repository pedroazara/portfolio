import http from "node:http";
import type { AddressInfo } from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** Supabase de mentira: só as rotas que o servidor remoto usa. */
const USERS: Record<string, string> = { "tok-a": "admin-a", "tok-b": "admin-b", "tok-x": "intruso" };
const db = {
  doc: {} as any,
  version: "",
  backups: [] as { name: string; data: any; token: string }[],
  writes: [] as { token: string; edit: any }[],
  reads: [] as string[],
  backupsMissing: false,
  loseRace: 0,
  authDown: false,
};

const supabase = http.createServer((req, res) => {
  let raw = "";
  req.on("data", (d) => (raw += d));
  req.on("end", async () => {
    const url = new URL(req.url!, "http://x");
    const token = (req.headers.authorization || "").replace("Bearer ", "");
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (url.pathname === "/auth/v1/user") {
      if (db.authDown) return send(500, { msg: "fora do ar" });
      return USERS[token] ? send(200, { id: USERS[token], email: "a@b.c" }) : send(403, { error_code: "bad_jwt", msg: "invalid" });
    }
    if (url.pathname === "/rest/v1/portfolio") {
      if (req.method === "GET") {
        db.reads.push(token);
        await new Promise((r) => setTimeout(r, 10)); // força as chamadas simultâneas a se cruzarem
        return send(200, [{ data: db.doc, updated_at: db.version }]);
      }
      if (db.loseRace-- > 0 || url.searchParams.get("updated_at") !== `eq.${db.version}`) return send(200, []);
      const body = JSON.parse(raw);
      db.doc = body.data;
      db.version = `v${db.writes.length + 2}`;
      const edit = JSON.parse(Buffer.from(String(req.headers["x-portfolio-edit"]), "base64").toString());
      db.writes.push({ token, edit });
      return send(200, [{ updated_at: db.version }]);
    }
    if (url.pathname === "/rest/v1/portfolio_mcp_backups") {
      if (db.backupsMissing) return send(404, { code: "PGRST205", message: "missing" });
      const name = url.searchParams.get("name")?.slice(3);
      if (req.method === "POST") {
        db.backups.push({ ...JSON.parse(raw), token });
        return send(201, null);
      }
      if (req.method === "DELETE") {
        db.backups = db.backups.filter((b) => b.name !== name);
        return send(200, []);
      }
      return send(200, db.backups.filter((b) => !name || b.name === name).map(({ name, data }) => ({ name, data })));
    }
    send(404, { message: `rota inesperada ${req.method} ${url.pathname}` });
  });
});

let app: http.Server;
let base = "";
const listen = (s: http.Server) => new Promise<string>((r) => s.listen(0, "127.0.0.1", () => r(`http://127.0.0.1:${(s.address() as AddressInfo).port}`)));

beforeAll(async () => {
  vi.stubEnv("SUPABASE_URL", await listen(supabase));
  vi.stubEnv("SUPABASE_ANON_KEY", "anon");
  vi.stubEnv("VITE_SITE_URL", "https://site.test");
  const { default: mcp, protectedResourceMetadata } = await import("./mcp");
  const web = express();
  web.get("/.well-known/oauth-protected-resource/api/mcp", protectedResourceMetadata);
  web.all("/api/mcp", express.json({ limit: "4mb" }), mcp);
  app = http.createServer(web);
  base = await listen(app);
});
afterAll(() => {
  app.close();
  supabase.close();
  vi.unstubAllEnvs();
});
beforeEach(() => {
  vi.stubEnv("ADMIN_USER_IDS", "admin-a, admin-b");
  Object.assign(db, { version: "v1", backups: [], writes: [], reads: [], backupsMissing: false, loseRace: 0, authDown: false });
  db.doc = {
    profile: { name: "P", title: "T", bio: "B", email: "a@b.c" },
    projects: [{ id: "p1", codigo: "p1", title: "Projeto" }],
    categories: [], experiences: [], educations: [], skills: [],
    posts: [{ id: "b1", codigo: "ola", title: "Olá", summary: "s", content: "texto", date: "2026-01-01", category: "Geral" }],
  };
});

const post = (token?: string) =>
  fetch(`${base}/api/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });

async function withClient<T>(token: string, run: (call: (name: string, args?: object) => Promise<any>, client: Client) => Promise<T>) {
  const client = new Client({ name: "teste", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/api/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}`, "user-agent": `Claude-${token}/1 x` } } }));
  try {
    return await run(async (name, args = {}) => {
      const result: any = await client.callTool({ name, arguments: args as any });
      return result.isError ? { error: result.content[0].text } : JSON.parse(result.content[0].text);
    }, client);
  } finally {
    await client.close();
  }
}

describe("autorização", () => {
  it("sem token: 401 apontando para os metadados, que apontam para o Supabase", async () => {
    const res = await post();
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toBe('Bearer resource_metadata="https://site.test/.well-known/oauth-protected-resource/api/mcp"');
    const meta = await (await fetch(`${base}/.well-known/oauth-protected-resource/api/mcp`)).json();
    expect(meta.resource).toBe("https://site.test/api/mcp");
    expect(meta.authorization_servers).toEqual([`${process.env.SUPABASE_URL}/auth/v1`]);
  });
  it("token inválido: 401", async () => {
    const res = await post("falso");
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain('error="invalid_token"');
  });
  it("usuário logado que não é administrador: 403, sem ler nada", async () => {
    expect((await post("tok-x")).status).toBe(403);
    expect(db.reads).toEqual([]);
  });
  it("sem ADMIN_USER_IDS ninguém entra", async () => {
    vi.stubEnv("ADMIN_USER_IDS", "");
    expect((await post("tok-a")).status).toBe(503);
  });
  it("Supabase fora do ar não vira pedido de login", async () => {
    db.authDown = true;
    expect((await post("tok-a")).status).toBe(503);
  });
  it("GET não abre fluxo", async () => {
    expect((await fetch(`${base}/api/mcp`, { headers: { authorization: "Bearer tok-a" } })).status).toBe(405);
  });
});

describe("ferramentas", () => {
  it("oferece posts e projetos, sem nada que leia o disco", async () => {
    await withClient("tok-a", async (call, client) => {
      const { tools } = await client.listTools();
      const names = tools.map((t) => t.name);
      expect(names).toEqual(expect.arrayContaining(["list_posts", "create_post", "list_projects", "update_project", "list_backups"]));
      expect(names).not.toContain("apply_cover_pack");
      expect(JSON.stringify(tools)).not.toContain("filePath");
      await call("upload_post_image", { slug: "ola", filePath: "package.json" }).then((r) => expect(r.error).toBeTruthy());
      expect((await call("list_posts")).total).toBe(1);
    });
  });

  it("grava com o token de quem chamou, guarda cópia e desfaz", async () => {
    await withClient("tok-a", async (call) => {
      const saved = await call("update_post", { slug: "ola", changes: { title: "Novo" }, note: "teste" });
      expect(saved.status).toBe("gravado");
      expect(db.doc.posts[0].title).toBe("Novo");
      expect(db.writes[0]).toMatchObject({ token: "tok-a", edit: { tool: "update_post", note: "teste", agent: "Claude-tok-a/1 · portfolio (remoto)" } });
      expect((await call("list_backups")).backups).toEqual([saved.backupPath]);
      expect((await call("restore_post", { slug: "ola", backup: saved.backupPath })).status).toBe("gravado");
      expect(db.doc.posts[0].title).toBe("Olá");
    });
  });

  it("sem a tabela de cópias, lê mas não grava", async () => {
    db.backupsMissing = true;
    await withClient("tok-a", async (call) => {
      expect((await call("update_post", { slug: "ola", changes: { title: "Novo" } })).error).toContain("mcp_remote.sql");
      expect((await call("list_posts")).total).toBe(1);
    });
    expect(db.writes).toEqual([]);
  });

  it("dryRun não grava nem guarda cópia", async () => {
    await withClient("tok-a", (call) => call("update_post", { slug: "ola", changes: { title: "Novo" }, dryRun: true }));
    expect(db.writes).toEqual([]);
    expect(db.backups).toEqual([]);
  });

  it("se o painel gravou antes, tenta de novo sem deixar cópia sobrando", async () => {
    db.loseRace = 1;
    await withClient("tok-a", (call) => call("update_post", { slug: "ola", changes: { title: "Novo" } }));
    expect(db.writes).toHaveLength(1);
    expect(db.backups).toHaveLength(1);
  });

  it("chamadas simultâneas não trocam credencial nem autoria", async () => {
    await Promise.all(["tok-a", "tok-b"].map((token) => withClient(token, (call) => call("update_project", { slug: "p1", changes: { title: `Projeto ${token}` } }))));
    expect(db.writes).toHaveLength(2);
    expect(db.writes.map((w) => w.token).sort()).toEqual(["tok-a", "tok-b"]);
    for (const w of db.writes) expect(w.edit.agent).toContain(w.token);
    for (const b of db.backups) expect(b.name).toContain("update_project");
  });
});
