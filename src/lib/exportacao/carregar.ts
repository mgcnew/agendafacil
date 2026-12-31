import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ArquivoZip } from "./zip";
import { leiaMe, montarPlanilhas, type DadosDoSalao } from "./planilhas";

type Admin = ReturnType<typeof createAdminClient>;

/** O banco devolve no máximo 1000 linhas por pedido. */
const PAGINA = 1000;

/** Ordem fixa e única por linha: sem isso, duas páginas podem repetir ou pular linhas. */
const CHAVE: Partial<Record<keyof DadosDoSalao, string>> = { client_anamnesis: "client_id" };

const TABELAS = [
  "clients", "appointments", "appointment_services", "services", "service_categories", "products", "stock_movements",
  "client_packages", "client_package_items", "client_credit_entries", "cash_transactions",
  "package_redemptions", "commission_payments", "club_subscriptions", "club_cycles", "club_cycle_items", "club_usages", "queue_days", "queue_tickets", "queue_ticket_services", "fixed_costs", "salon_members", "client_anamnesis", "client_allergies", "client_service_notes",
] as const satisfies readonly (keyof DadosDoSalao)[];

async function todas(admin: Admin, tabela: keyof DadosDoSalao, salonId: string): Promise<unknown[]> {
  const linhas: unknown[] = [];
  for (;;) {
    const { data, error } = await admin
      .from(tabela as "clients")
      .select("*")
      .eq("salon_id", salonId)
      .order((CHAVE[tabela] ?? "id") as "id")
      .range(linhas.length, linhas.length + PAGINA - 1);
    // Planilha faltando linhas sem avisar é pior do que não baixar.
    if (error) throw new Error(`exportação: ${tabela}: ${error.message}`);
    if (!data.length) return linhas;
    linhas.push(...data);
  }
}

/**
 * Lê tudo de UM salão. Usa a chave de serviço porque o dono sem acesso ao painel
 * também pode baixar: quem chama precisa ter confirmado que é o dono.
 */
export async function carregarDados(admin: Admin, salonId: string): Promise<DadosDoSalao> {
  const partes = await Promise.all(TABELAS.map((t) => todas(admin, t, salonId)));
  return Object.fromEntries(TABELAS.map((t, i) => [t, partes[i]])) as unknown as DadosDoSalao;
}

const seguro = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "sem-nome";

/** Só arquivos dos nossos dois buckets; qualquer outro endereço é ignorado. */
export function noStorage(url: string | null): { bucket: string; caminho: string } | null {
  const m = url?.match(/\/storage\/v1\/object\/public\/(logos|gallery)\/([^?#]+)/);
  if (!m) return null;
  try {
    return { bucket: m[1], caminho: decodeURIComponent(m[2]) };
  } catch {
    return null;
  }
}

/** Arquivos do pacote. As fotos vêm uma a uma, para não encher a memória do servidor. */
export async function* arquivosDaExportacao(
  admin: Admin,
  salao: { id: string; name: string; logo_url: string | null },
  dados: DadosDoSalao,
  galeria: { id: string; url: string }[],
): AsyncGenerator<ArquivoZip> {
  const texto = new TextEncoder();
  const planilhas = montarPlanilhas(dados);
  for (const p of planilhas) yield { nome: p.nome, dados: texto.encode(p.texto), comprimir: true };

  const fotos = [
    { nome: "fotos/logo", url: salao.logo_url },
    ...dados.clients.map((c) => ({ nome: `fotos/clientes/${seguro(c.full_name)}-${c.id.slice(0, 8)}`, url: c.photo_url })),
    ...galeria.map((g, i) => ({ nome: `fotos/galeria/${String(i + 1).padStart(3, "0")}-${g.id.slice(0, 8)}`, url: g.url })),
  ];
  let baixadas = 0;
  const falhas: string[] = [];
  for (const f of fotos) {
    const onde = noStorage(f.url);
    if (!onde) continue;
    const { data } = await admin.storage.from(onde.bucket).download(onde.caminho);
    if (!data) {
      falhas.push(f.nome);
      continue;
    }
    baixadas++;
    const extensao = onde.caminho.match(/\.([a-z0-9]{2,5})$/i)?.[1]?.toLowerCase() ?? "jpg";
    yield { nome: `${f.nome}.${extensao}`, dados: new Uint8Array(await data.arrayBuffer()), comprimir: false };
  }

  yield { nome: "LEIA-ME.txt", dados: texto.encode("\uFEFF" + leiaMe(salao.name, planilhas, baixadas, falhas, new Date())), comprimir: true };
}
