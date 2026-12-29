import { z } from "zod";

export interface ToolOptions {
  /** true quando as ferramentas são servidas pela nuvem: sem acesso a arquivos do usuário. */
  remote?: boolean;
}

/** `filePath` só existe no servidor local; na nuvem ele apontaria para o disco do servidor. */
export function localFileParam(remote: boolean): { filePath?: z.ZodOptional<z.ZodString> } {
  return remote ? {} : { filePath: z.string().optional().describe("Caminho absoluto do arquivo nesta máquina.") };
}
