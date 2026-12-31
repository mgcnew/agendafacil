"use client";

import { useMemo, useRef, useState } from "react";
import { ArrowClockwise, CaretLeft, DownloadSimple, Printer } from "@phosphor-icons/react/dist/ssr";
import { Button } from "@/components/ui";
import { LinkPainel as Link } from "@/components/LinkPainel";
import { erroDaFila, linkDoQr } from "@/lib/fila";
import { desenharQr } from "@/lib/qr";
import { createClient } from "@/lib/supabase/client";

/** Nome comprido quebra em duas linhas e encolhe até caber na folha. */
function linhasDoNome(nome: string): { linhas: string[]; tamanho: number } {
  const linhas = [""];
  for (const p of nome.trim().split(/\s+/)) {
    const atual = linhas[linhas.length - 1];
    if (atual && linhas.length < 2 && atual.length + p.length > 20) linhas.push(p);
    else linhas[linhas.length - 1] = atual ? `${atual} ${p}` : p;
  }
  return { linhas, tamanho: Math.min(15, 290 / Math.max(...linhas.map((l) => l.length))) };
}

/** Folha A4 num desenho só: o mesmo serve para imprimir e para baixar como imagem. */
export function Cartaz({ salonId, slug, nome, origem, codigoInicial, podeTrocar }: {
  salonId: string; slug: string; nome: string; origem: string; codigoInicial: string; podeTrocar: boolean;
}) {
  const [codigo, setCodigo] = useState(codigoInicial);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const folha = useRef<SVGSVGElement>(null);
  const qr = useMemo(() => desenharQr(linkDoQr(origem, slug, codigo)), [origem, slug, codigo]);
  const { linhas, tamanho } = linhasDoNome(nome);

  async function trocar() {
    if (!window.confirm("Gerar um QR novo? O cartaz que já está impresso para de funcionar. Quem já tem senha continua na fila.")) return;
    setOcupado(true);
    const { data, error } = await createClient().rpc("queue_new_code", { p_salon: salonId });
    setOcupado(false);
    if (error) return setAviso(erroDaFila(error));
    setCodigo(data as string);
    setAviso("QR novo pronto. Troque o cartaz do salão por este.");
  }

  function baixar() {
    if (!folha.current) return;
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(folha.current)], { type: "image/svg+xml" }));
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = 1240;
      c.height = 1754;
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      const a = document.createElement("a");
      a.href = c.toDataURL("image/png");
      a.download = `senha-${slug}.png`;
      a.click();
    };
    img.onerror = () => { URL.revokeObjectURL(url); setAviso("Não deu para gerar a imagem. Use Imprimir e salve como PDF."); };
    img.src = url;
  }

  return (
    <div className="mx-auto max-w-xl space-y-4">
      {/* Na impressão sai só a folha, sem o menu do painel. */}
      <style>{`@media print { @page { size: A4; margin: 0 } body * { visibility: hidden } #cartaz, #cartaz * { visibility: visible } #cartaz { position: fixed; inset: 0; width: 100vw; height: 100vh; border: 0 } }`}</style>
      <Link href={`/painel/${slug}/fila`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><CaretLeft className="h-4 w-4" /> Fila</Link>
      <div>
        <h1 className="font-display text-2xl font-bold">Cartaz da fila</h1>
        <p className="text-sm text-muted-foreground">Deixe na entrada ou no balcão. O QR é só deste salão e não muda de um dia para o outro.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => window.print()}><Printer className="h-4 w-4" /> Imprimir</Button>
        <Button variant="outline" onClick={baixar}><DownloadSimple className="h-4 w-4" /> Baixar imagem</Button>
        {podeTrocar && <Button variant="ghost" disabled={ocupado} onClick={trocar}><ArrowClockwise className="h-4 w-4" /> Gerar novo QR</Button>}
      </div>
      {aviso && <p role="status" className="text-sm">{aviso}</p>}
      <svg id="cartaz" ref={folha} xmlns="http://www.w3.org/2000/svg" width={1240} height={1754} viewBox="0 0 210 297"
        className="h-auto w-full rounded-[var(--radius)] border border-border bg-white" fontFamily="Arial, Helvetica, sans-serif" textAnchor="middle" role="img" aria-label={`Cartaz com o QR da fila de ${nome}`}>
        <rect width="210" height="297" fill="#fff" />
        {linhas.map((l, i) => <text key={i} x="105" y={34 + i * (tamanho + 2)} fontSize={tamanho} fontWeight="700" fill="#111">{l}</text>)}
        <text x="105" y="76" fontSize="13" fontWeight="700" fill="#111">Pegue sua senha aqui</text>
        <svg x="35" y="84" width="140" height="140" viewBox={`0 0 ${qr.lado} ${qr.lado}`} shapeRendering="crispEdges"><path d={qr.caminho} fill="#000" /></svg>
        <text x="105" y="238" fontSize="7.5" fill="#222">1. Aponte a câmera do celular para o QR</text>
        <text x="105" y="250" fontSize="7.5" fill="#222">2. Escolha o serviço e pegue a senha</text>
        <text x="105" y="262" fontSize="7.5" fill="#222">3. Acompanhe sua vez pelo celular</text>
        <text x="105" y="280" fontSize="5" fill="#666">Sem celular? Peça sua senha no balcão.</text>
      </svg>
    </div>
  );
}
