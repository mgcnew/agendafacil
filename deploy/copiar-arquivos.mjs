// Copia os arquivos do Storage da nuvem para a VPS pela API, e não pelo disco:
// é a API que cria o registro no banco junto com o arquivo.
// Os dois buckets são públicos, então ler não exige chave da nuvem.
import { readFileSync } from "node:fs";

const { ORIGEM_URL, DESTINO_URL, CHAVE } = process.env;
const linhas = readFileSync("/lista.tsv", "utf8").split("\n").filter(Boolean);
const caminho = (nome) => nome.split("/").map(encodeURIComponent).join("/");
let falhas = 0;

for (const linha of linhas) {
  const [bucket, nome, tipo] = linha.split("\t");
  const alvo = `${bucket}/${caminho(nome)}`;
  try {
    const de = await fetch(`${ORIGEM_URL}/storage/v1/object/public/${alvo}`);
    if (!de.ok) throw new Error(`leitura ${de.status}`);
    const corpo = Buffer.from(await de.arrayBuffer());
    const para = await fetch(`${DESTINO_URL}/object/${alvo}`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${CHAVE}`,
        "content-type": tipo,
        "cache-control": "max-age=3600",
        "x-upsert": "true",
      },
      body: corpo,
    });
    if (!para.ok) throw new Error(`gravação ${para.status}: ${await para.text()}`);
    console.log(`  ok    ${bucket}/${nome} (${Math.ceil(corpo.length / 1024)} KB)`);
  } catch (e) {
    falhas++;
    console.error(`  ERRO  ${bucket}/${nome}: ${e.message}`);
  }
}
console.log(`\n${linhas.length - falhas} de ${linhas.length} arquivos copiados.`);
process.exit(falhas ? 1 : 0);
