import { crc32, deflateRawSync } from "node:zlib";

export type ArquivoZip = {
  nome: string;
  dados: Uint8Array;
  /** Foto já vem comprimida: guardar como está poupa processador. */
  comprimir: boolean;
};

const LIMITE = 0xffffffff;
const NOMES_UTF8 = 0x0800;

/**
 * Gera um ZIP comum, um arquivo por vez, sem montar o pacote inteiro na memória.
 * Se a origem falhar no meio, o erro sobe e o índice final não é escrito: o
 * download quebra em vez de entregar um pacote incompleto que parece bom.
 */
export async function* gerarZip(
  arquivos: AsyncIterable<ArquivoZip> | Iterable<ArquivoZip>,
  quando: Date = new Date(),
): AsyncGenerator<Uint8Array> {
  // O formato guarda o horário local, sem fuso.
  const br = new Date(quando.getTime() - 3 * 3_600_000);
  const hora = (br.getUTCHours() << 11) | (br.getUTCMinutes() << 5) | (br.getUTCSeconds() >> 1);
  const data = ((br.getUTCFullYear() - 1980) << 9) | ((br.getUTCMonth() + 1) << 5) | br.getUTCDate();

  const indice: Buffer[] = [];
  let posicao = 0;

  for await (const a of arquivos) {
    const nome = Buffer.from(a.nome, "utf8");
    const corpo = a.comprimir ? deflateRawSync(a.dados) : a.dados;

    // Trecho igual no cabeçalho do arquivo e no índice.
    const comum = Buffer.alloc(26);
    comum.writeUInt16LE(20, 0);
    comum.writeUInt16LE(NOMES_UTF8, 2);
    comum.writeUInt16LE(a.comprimir ? 8 : 0, 4);
    comum.writeUInt16LE(hora, 6);
    comum.writeUInt16LE(data, 8);
    comum.writeUInt32LE(crc32(a.dados), 10);
    comum.writeUInt32LE(corpo.length, 14);
    comum.writeUInt32LE(a.dados.length, 18);
    comum.writeUInt16LE(nome.length, 22);

    const local = Buffer.concat([Buffer.from("PK\x03\x04", "latin1"), comum, nome]);
    const resto = Buffer.alloc(14);
    resto.writeUInt32LE(posicao, 10);
    indice.push(Buffer.concat([Buffer.from("PK\x01\x02\x14\x00", "latin1"), comum, resto, nome]));

    posicao += local.length + corpo.length;
    if (posicao > LIMITE || indice.length > 0xffff) throw new Error("Exportação grande demais para um ZIP comum.");
    yield local;
    yield corpo;
  }

  const tamanho = indice.reduce((s, b) => s + b.length, 0);
  const fim = Buffer.alloc(22);
  fim.write("PK\x05\x06", 0, "latin1");
  fim.writeUInt16LE(indice.length, 8);
  fim.writeUInt16LE(indice.length, 10);
  fim.writeUInt32LE(tamanho, 12);
  fim.writeUInt32LE(posicao, 16);
  yield Buffer.concat([...indice, fim]);
}
