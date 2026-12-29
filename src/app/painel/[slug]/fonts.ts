import localFont from "next/font/local";

// Fontes do painel: Urbanist nos títulos e números grandes, Inter no resto.
// Arquivos locais (versão latina e variável do Google Fonts): ver o porquê em
// app/layout.tsx.
const inter = localFont({
  src: "../../fonts/inter-latin.woff2",
  weight: "400 800",
  variable: "--font-inter",
  display: "swap",
});

const urbanist = localFont({
  src: "../../fonts/urbanist-latin.woff2",
  weight: "400 800",
  variable: "--font-urbanist",
  display: "swap",
  // As letras dela são menores que as da Inter no mesmo tamanho.
  declarations: [{ prop: "size-adjust", value: "106%" }],
  adjustFontFallback: false,
});

export const fontesDoPainel = `${inter.variable} ${urbanist.variable}`;
