import { describe, expect, it } from "vitest";
import { crc32, inflateRawSync } from "node:zlib";
import { gerarZip, type ArquivoZip } from "./zip";
import { celula, leiaMe, montarPlanilhas, type DadosDoSalao } from "./planilhas";

async function junta(arquivos: ArquivoZip[]) {
  const partes: Uint8Array[] = [];
  for await (const p of gerarZip(arquivos)) partes.push(p);
  return Buffer.concat(partes);
}

/** Leitor pelo índice final, como fazem o Windows e o Excel. */
function abre(zip: Buffer) {
  const fim = zip.lastIndexOf("PK\x05\x06", undefined, "latin1");
  const arquivos: Record<string, Buffer> = {};
  let p = zip.readUInt32LE(fim + 16);
  for (let i = 0; i < zip.readUInt16LE(fim + 10); i++) {
    const metodo = zip.readUInt16LE(p + 10), tam = zip.readUInt32LE(p + 20), n = zip.readUInt16LE(p + 28);
    const local = zip.readUInt32LE(p + 42);
    const nome = zip.toString("utf8", p + 46, p + 46 + n);
    const ini = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const corpo = zip.subarray(ini, ini + tam);
    arquivos[nome] = metodo === 8 ? inflateRawSync(corpo) : Buffer.from(corpo);
    expect(crc32(arquivos[nome])).toBe(zip.readUInt32LE(p + 16));
    p += 46 + n;
  }
  return arquivos;
}

const vazio: DadosDoSalao = {
  clients: [], appointments: [], appointment_services: [], services: [], service_categories: [], products: [],
  stock_movements: [], client_packages: [], client_package_items: [], client_credit_entries: [], cash_transactions: [],
  package_redemptions: [], commission_payments: [], fixed_costs: [], salon_members: [], client_anamnesis: [],
  client_allergies: [], client_service_notes: [], club_subscriptions: [], club_cycles: [], club_cycle_items: [], club_usages: [],
  queue_days: [], queue_tickets: [], queue_ticket_services: [],
};
const parte = <T,>(o: object) => o as T;

describe("gerarZip", () => {
  it("devolve os mesmos arquivos, com acento no nome", async () => {
    const texto = Buffer.from("ação ".repeat(500));
    const foto = Buffer.from([0, 255, 1, 2, 3]);
    const lido = abre(await junta([
      { nome: "ção.csv", dados: texto, comprimir: true },
      { nome: "fotos/a.jpg", dados: foto, comprimir: false },
    ]));
    expect(lido["ção.csv"].equals(texto)).toBe(true);
    expect(lido["fotos/a.jpg"].equals(foto)).toBe(true);
  });

  it("falha no meio não fecha o pacote", async () => {
    async function* quebra(): AsyncGenerator<ArquivoZip> {
      yield { nome: "a", dados: Buffer.from("a"), comprimir: false };
      throw new Error("caiu");
    }
    await expect(async () => { for await (const _ of gerarZip(quebra())) void _; }).rejects.toThrow("caiu");
  });
});

describe("celula", () => {
  it("texto de cliente não vira fórmula", () => {
    expect(celula('=HYPERLINK("http://x")')).toBe(`"'=HYPERLINK(""http://x"")"`);
    expect(celula("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(celula("+cmd|x")).toBe("'+cmd|x");
    expect(celula("-2+3+cmd")).toBe("'-2+3+cmd");
  });
  it("telefone e valor negativo ficam como estão", () => {
    expect(celula("+55 (11) 99999-0000")).toBe("+55 (11) 99999-0000");
    expect(celula("-12,50")).toBe("-12,50");
  });
  it("separador, aspas e quebra de linha ficam dentro da célula", () => {
    expect(celula('a;b "c"\nd')).toBe('"a;b ""c""\nd"');
  });
});

describe("montarPlanilhas", () => {
  const linhas = (d: Partial<DadosDoSalao>, nome: string) =>
    montarPlanilhas({ ...vazio, ...d }).find((p) => p.nome === nome)!.texto.split("\r\n");

  it("salão vazio gera só os títulos", () => {
    for (const p of montarPlanilhas(vazio)) {
      expect(p.linhas).toBe(0);
      expect(p.texto.startsWith("\uFEFF")).toBe(true);
    }
  });

  it("senha da fila sai com serviços na ordem, profissional e horários", () => {
    const l = linhas({
      queue_days: [parte({ id: "d", day: "2027-01-04" })],
      salon_members: [parte({ id: "m", display_name: "Bia" })],
      queue_tickets: [parte({ id: "t", day_id: "d", number: 7, name: "Ana", phone: "+5511988880001", called_member_id: "m", state: "done",
        created_at: "2027-01-04T13:00:00Z", called_at: "2027-01-04T13:20:00Z", started_at: "2027-01-04T13:22:00Z", ended_at: null })],
      queue_ticket_services: [parte({ ticket_id: "t", name: "Barba", position: 2 }), parte({ ticket_id: "t", name: "Corte", position: 1 })],
    }, "fila-de-senhas.csv");
    expect(l[1]).toBe("04/01/2027;7;Ana;+5511988880001;Corte + Barba;Bia;10:00;10:20;10:22;;Atendida");
  });

  it("agendamento sai com nomes e no horário de Brasília", () => {
    const l = linhas({
      clients: [parte({ id: "c1", full_name: "Ana", phone: "11 9" })],
      salon_members: [parte({ id: "m1", display_name: "Bia", role: "professional" })],
      appointments: [parte({ id: "a1", client_id: "c1", member_id: "m1", status: "completed", starts_at: "2027-01-11T01:30:00Z", ends_at: "2027-01-11T02:00:00Z", total_price: 80, payment_method: "pix", service_mode: "salon" })],
      appointment_services: [parte({ appointment_id: "a1", name: "Corte" }), parte({ appointment_id: "a1", name: "Escova" })],
    }, "agendamentos.csv");
    expect(l[1]).toBe("10/01/2027;22:30;23:00;Ana;11 9;Bia;Corte + Escova;Concluído;80,00;;Pix;Não;;");
  });

  it("comissão vem do atendimento concluído e do uso de pacote", () => {
    const l = linhas({
      salon_members: [parte({ id: "m1", display_name: "Bia" })],
      appointments: [
        parte({ id: "a1", member_id: "m1", status: "completed", starts_at: "2027-01-11T15:00:00Z", ends_at: "2027-01-11T16:00:00Z" }),
        parte({ id: "a2", member_id: "m1", status: "cancelled", starts_at: "2027-01-12T15:00:00Z", ends_at: "2027-01-12T16:00:00Z" }),
      ],
      appointment_services: [
        parte({ appointment_id: "a1", name: "Corte", price: 100, commission_percent: 40, commission_amount: 40 }),
        parte({ appointment_id: "a2", name: "Corte", price: 100, commission_percent: 40, commission_amount: 40 }),
      ],
      client_packages: [parte({ id: "p1", name: "5 escovas", purchased_at: "2027-01-01T15:00:00Z" })],
      package_redemptions: [parte({ client_package_id: "p1", member_id: "m1", commission_amount: 12.5, used_at: "2027-01-10T15:00:00Z" })],
    }, "comissoes.csv");
    expect(l.slice(1, -1)).toEqual(["10/01/2027;Bia;;Pacote: 5 escovas;;;12,50", "11/01/2027;Bia;;Corte;100,00;40,00;40,00"]);
  });

  it("nascimento não muda de dia e o saldo é somado em centavos", () => {
    const l = linhas({
      clients: [parte({ id: "c1", full_name: "Ana", birth_date: "1990-05-01", whatsapp_opt_out: false, created_at: "2027-01-01T12:00:00Z" })],
      client_credit_entries: [parte({ client_id: "c1", amount: 0.1, created_at: "x" }), parte({ client_id: "c1", amount: 0.2, created_at: "y" })],
    }, "clientes.csv");
    expect(l[1]).toContain(";01/05/1990;");
    expect(l[1]).toContain(";0,30;");
  });
});

it("o LEIA-ME avisa quais fotos faltaram", () => {
  const t = leiaMe("Salão", montarPlanilhas(vazio), 1, ["fotos/logo"], new Date("2027-01-10T15:00:00Z"));
  expect(t).toContain("10/01/2027 12:00");
  expect(t).toContain("- fotos/logo");
});
