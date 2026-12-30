import { createClient as criarCliente } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { arquivosDaExportacao, carregarDados } from "@/lib/exportacao/carregar";
import { gerarZip } from "@/lib/exportacao/zip";

const ACAO = "exportar_dados";
const ACAO_SENHA_ERRADA = "exportar_dados_senha_errada";
const TENTATIVAS = 5;
const JANELA_MIN = 15;

const erro = (mensagem: string, status: number) => Response.json({ error: mensagem }, { status });

/** Confere a senha sem mexer na sessão aberta: a que nasce aqui é encerrada na hora. */
async function senhaConfere(email: string, senha: string): Promise<boolean | null> {
  const avulso = criarCliente(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { error } = await avulso.auth.signInWithPassword({ email, password: senha });
  if (!error) {
    await avulso.auth.signOut({ scope: "local" });
    return true;
  }
  return error.code === "invalid_credentials" ? false : null;
}

/**
 * Baixa todos os dados do salão em planilhas. Funciona também com o painel
 * pausado ou a assinatura cancelada: os dados são do salão, não do plano.
 *
 * Só o dono, só a partir do próprio site e com a senha digitada de novo, porque
 * o pacote tem fichas de saúde. O pedido é registrado antes de sair.
 */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  if (req.headers.get("sec-fetch-site") !== "same-origin") return erro("Pedido inválido.", 403);
  const { slug } = await params;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.email) return erro("Entre de novo para baixar.", 401);

  const { data: salao } = await supabase
    .from("salons")
    .select("id, name, slug, logo_url, owner_id, is_demo")
    .eq("slug", slug)
    .maybeSingle();
  if (!salao || salao.owner_id !== user.id) return erro("Só o dono do salão pode baixar os dados.", 403);
  if (salao.is_demo) return erro("O download não está disponível no salão de demonstração.", 403);

  const corpo = (await req.json().catch(() => null)) as { senha?: unknown } | null;
  const senha = typeof corpo?.senha === "string" ? corpo.senha : "";
  if (!senha) return erro("Digite sua senha.", 400);

  const admin = createAdminClient();
  const { count, error: erroConta } = await admin
    .from("admin_audit_log")
    .select("id", { count: "exact", head: true })
    .eq("actor", user.id)
    .eq("action", ACAO_SENHA_ERRADA)
    .gte("created_at", new Date(Date.now() - JANELA_MIN * 60_000).toISOString());
  if (erroConta) return erro("Não foi possível preparar o download. Tente de novo.", 500);
  if ((count ?? 0) >= TENTATIVAS) return erro(`Muitas tentativas. Espere ${JANELA_MIN} minutos e tente de novo.`, 429);

  const confere = await senhaConfere(user.email, senha);
  if (confere === null) return erro("Não foi possível conferir a senha agora. Tente de novo em instantes.", 503);
  if (!confere) {
    await admin.from("admin_audit_log").insert({ actor: user.id, action: ACAO_SENHA_ERRADA, salon_id: salao.id });
    return erro("Senha incorreta.", 403);
  }

  const { data: registro, error: erroRegistro } = await admin
    .from("admin_audit_log")
    .insert({ actor: user.id, action: ACAO, salon_id: salao.id, detail: { situacao: "iniciado" } })
    .select("id")
    .single();
  if (erroRegistro) return erro("Não foi possível registrar o download. Tente de novo.", 500);

  let partes: AsyncGenerator<Uint8Array>;
  try {
    // Lê o banco antes de responder: se falhar, a pessoa recebe a mensagem, não um arquivo quebrado.
    const [dados, galeria] = await Promise.all([
      carregarDados(admin, salao.id),
      admin.from("salon_gallery").select("id, url").eq("salon_id", salao.id).order("sort_order").order("id"),
    ]);
    if (galeria.error) throw galeria.error;
    partes = gerarZip(arquivosDaExportacao(admin, salao, dados, galeria.data));
  } catch (e) {
    console.error("[exportar dados]", e);
    return erro("Não foi possível juntar os dados agora. Tente de novo em instantes.", 500);
  }

  const zip = new ReadableStream<Uint8Array>({
    async pull(controle) {
      try {
        const { value, done } = await partes.next();
        if (!done) return controle.enqueue(value);
        await admin.from("admin_audit_log").update({ detail: { situacao: "completo" } }).eq("id", registro.id);
        controle.close();
      } catch (e) {
        console.error("[exportar dados]", e);
        controle.error(e);
      }
    },
    async cancel() {
      await partes.return(undefined);
    },
  });

  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  return new Response(zip, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="zulan-${salao.slug.replace(/[^a-z0-9-]/gi, "")}-${hoje}.zip"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
