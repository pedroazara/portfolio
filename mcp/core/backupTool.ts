import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { listBackups } from "./portfolioDocument.js";
import { reply } from "./reply.js";

/** `list_backups`, igual para posts e projetos: a cópia é do documento inteiro. */
export function registerListBackups(server: McpServer) {
  server.registerTool(
    "list_backups",
    {
      title: "Listar cópias",
      description:
        "Cópias do documento salvas antes de cada gravação feita pelos servidores do portfólio (as 50 mais recentes). " +
        "O nome traz a data (UTC), a ferramenta e o post ou projeto.",
      inputSchema: { filter: z.string().optional().describe("Filtra pelo nome (ex.: código do post ou projeto).") },
      annotations: { readOnlyHint: true },
    },
    async ({ filter }) => {
      const backups = (await listBackups()).filter((name) => !filter || name.includes(filter));
      return reply({ total: backups.length, backups });
    },
  );
}
