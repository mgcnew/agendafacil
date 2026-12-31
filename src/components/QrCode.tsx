import { useMemo } from "react";
import { desenharQr } from "@/lib/qr";

/** Preto no branco sempre, também no tema escuro: é o que a câmera lê melhor. */
export function QrCode({ texto, className }: { texto: string; className?: string }) {
  const { lado, caminho } = useMemo(() => desenharQr(texto), [texto]);
  return (
    <svg viewBox={`0 0 ${lado} ${lado}`} role="img" aria-label="QR code para entrar na fila" shapeRendering="crispEdges" className={className}>
      <rect width={lado} height={lado} fill="#fff" />
      <path d={caminho} fill="#000" />
    </svg>
  );
}
