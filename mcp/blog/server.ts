import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerListBackups } from "../core/backupTool";
import { trackClient } from "../core/editLog";
import { SITE_URL } from "../core/env";
import { BLOG_INSTRUCTIONS, registerBlogTools } from "./tools";

/** Servidor MCP "portfolio-blog": roda localmente, falando com o cliente por stdio. */
const server = new McpServer({ name: "portfolio-blog", version: "0.1.0" }, { instructions: BLOG_INSTRUCTIONS });
trackClient(server, "portfolio-blog");
registerBlogTools(server);
registerListBackups(server);

await server.connect(new StdioServerTransport());
console.error(`portfolio-blog pronto (${SITE_URL}).`);
