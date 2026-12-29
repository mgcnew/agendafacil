import { createReadStream } from "node:fs";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ACAO_BACKUP, ultimoPacote } from "@/lib/backup/arquivo";

const erro = (mensagem: string, status: number) => Response.json({ error: mensagem }, { status });

/**
 * Baixa a última cópia completa do sistema. Tem os dados de todos os salões:
 * só admin da plataforma, só a partir do próprio site, e todo pedido fica no
 * registro ANTES de o primeiro byte sair (sem registro, sem arquivo).
 */
export async function POST(req: Request) {
  if (req.headers.get("sec-fetch-site") !== "same-origin") return erro("Pedido inválido.", 403);

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return erro("Entre de novo para baixar.", 401);
  const { data: isAdmin } = await supabase.rpc("is_platform_admin" as never);
  if (isAdmin !== true) return erro("Não autorizado.", 403);

  const pacote = await ultimoPacote();
  if (!pacote) return erro("Nenhuma cópia disponível ainda.", 404);

  const admin = createAdminClient();
  const { data: registro, error } = await admin
    .from("admin_audit_log")
    .insert({ actor: user.id, action: ACAO_BACKUP, detail: { situacao: "iniciado", arquivo: pacote.nome } })
    .select("id")
    .single();
  if (error) return erro("Não foi possível registrar o download. Tente de novo.", 500);

  const arquivo = createReadStream(/*turbopackIgnore: true*/ pacote.caminho);
  const leitor = arquivo[Symbol.asyncIterator]();
  const corpo = new ReadableStream<Uint8Array>({
    async pull(controle) {
      try {
        const { value, done } = await leitor.next();
        if (!done) return controle.enqueue(new Uint8Array(value));
        // Só o que saiu inteiro conta para o lembrete semanal.
        await admin
          .from("admin_audit_log")
          .update({ detail: { situacao: "completo", arquivo: pacote.nome } })
          .eq("id", registro.id);
        controle.close();
      } catch (e) {
        controle.error(e);
      }
    },
    cancel() { arquivo.destroy(); },
  });

  return new Response(corpo, {
    headers: {
      "Content-Type": "application/gzip",
      "Content-Length": String(pacote.bytes),
      "Content-Disposition": `attachment; filename="${pacote.nome}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
