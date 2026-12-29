import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerListBackups } from "../core/backupTool";
import { trackClient } from "../core/editLog";
import { SITE_URL } from "../core/env";
import { PROJECTS_INSTRUCTIONS, registerProjectTools } from "./tools";

/** Servidor MCP "portfolio-projects": roda localmente, falando com o cliente por stdio. */
const server = new McpServer({ name: "portfolio-projects", version: "0.1.0" }, { instructions: PROJECTS_INSTRUCTIONS });
trackClient(server, "portfolio-projects");
registerProjectTools(server);
registerListBackups(server);

await server.connect(new StdioServerTransport());
console.error(`portfolio-projects pronto (${SITE_URL}).`);
