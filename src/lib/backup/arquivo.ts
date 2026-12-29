import "server-only";
import { readdir, stat } from "node:fs/promises";
import { createAdminClient } from "@/lib/supabase/admin";
import { avaliar, maisRecente, type BackupInfo } from "./regras";

/** Pasta do backup.sh, montada só para leitura no contêiner (deploy/docker-compose.zulan.yml). */
const PASTA = process.env.BACKUP_DIR || "/backups";

export const ACAO_BACKUP = "baixar_backup";

/** Último pacote pronto, ou null onde não há pasta de backup (Vercel, computador local). */
export async function ultimoPacote(): Promise<{ nome: string; caminho: string; bytes: number; feitoEm: Date } | null> {
  try {
    const nome = maisRecente(await readdir(/*turbopackIgnore: true*/ PASTA));
    if (!nome) return null;
    const caminho = `${PASTA}/${nome}`;
    const s = await stat(/*turbopackIgnore: true*/ caminho);
    return { nome, caminho, bytes: s.size, feitoEm: s.mtime };
  } catch {
    return null;
  }
}

/** Situação para a tela. Só chamar depois de confirmar que é admin da plataforma. */
export async function situacaoBackup(): Promise<BackupInfo | null> {
  const pacote = await ultimoPacote();
  if (!pacote) return null;
  const { data } = await createAdminClient()
    .from("admin_audit_log")
    .select("created_at")
    .eq("action", ACAO_BACKUP)
    .eq("detail->>situacao", "completo")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return avaliar(pacote.feitoEm, pacote.bytes, data?.created_at ?? null, new Date());
}
