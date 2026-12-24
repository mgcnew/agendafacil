import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { PWARegister } from "@/components/PWARegister";
import { AvisoVersaoNova } from "@/components/AvisoVersaoNova";
import { MotionProvider } from "@/components/MotionProvider";
import { SITE_URL } from "@/lib/siteUrl";

// As fontes moram no repositório (src/app/fonts, versão latina e variável do
// Google Fonts). Com next/font/google o build baixava do Google na hora, e na
// Vercel isso quebrou o deploy várias vezes ("next/font/google queries have
// exactly one entry") — com o mesmo código passando aqui.

// Fonte padrão do produto — moderna, levemente arredondada e familiar.
const jakarta = localFont({
  src: "./fonts/plus-jakarta-sans-latin.woff2",
  weight: "200 800",
  variable: "--font-jakarta",
  display: "swap",
});

// Fonte condensada para títulos — identidade de barbearia (placa/oficina).
const oswald = localFont({
  src: "./fonts/oswald-latin.woff2",
  weight: "500 700",
  variable: "--font-oswald",
  display: "swap",
  // Só é usada em títulos de barbearia — não pré-carregar (peso morto na
  // landing/SEO). Carrega sob demanda (swap) quando uma página de barbearia usa.
  preload: false,
});

// Display serifado elegante para os títulos dos nichos de beleza
// (feminino/estética) — dá o ar de spa/salão sofisticado. Só em títulos;
// não pré-carrega (a landing usa Jakarta).
const playfair = localFont({
  src: "./fonts/playfair-display-latin.woff2",
  weight: "500 700",
  variable: "--font-serif",
  display: "swap",
  preload: false,
  adjustFontFallback: "Times New Roman",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Zulan — Sistema de agendamento online para salões e barbearias",
    template: "%s · Zulan",
  },
  description:
    "Software de agendamento online para salões de beleza, barbearias e clínicas de estética. Agenda, link de agendamento para clientes, comissões, caixa, estoque e relatórios. Veja o sistema por dentro numa demonstração, sem cadastro.",
  applicationName: "Zulan",
  keywords: [
    "sistema de agendamento para salão",
    "agendamento online salão de beleza",
    "software para barbearia",
    "app de agendamento para barbearia",
    "agenda online para salão",
    "sistema para salão de beleza",
    "controle de comissão salão",
    "caixa e estoque para salão",
    "agendamento para estética",
    "link de agendamento WhatsApp",
  ],
  authors: [{ name: "Zulan" }],
  creator: "Zulan",
  publisher: "Zulan",
  category: "business",
  alternates: { canonical: "/" },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    url: SITE_URL,
    siteName: "Zulan",
    title: "Zulan — Agendamento online para salões e barbearias",
    description:
      "A cliente agenda pelo seu link, recebe confirmação automática e você só aparece para atender. Agenda, comissões, caixa e estoque. Entre na demonstração, sem cadastro.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Zulan — Agendamento online para salões e barbearias",
    description:
      "Menos WhatsApp, mais clientes na cadeira. Agenda online, comissões, caixa e estoque. Entre na demonstração, sem cadastro.",
  },
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Zulan", statusBarStyle: "default" },
  // Favicon/apple-touch vêm da convenção de arquivos do Next: src/app/icon.png
  // e src/app/apple-icon.png (gerados de icon-zulan.webp por scripts/gen-icons.mjs).
};

export const viewport: Viewport = {
  themeColor: "#0e6f78",
  width: "device-width",
  initialScale: 1,
  // Necessário para env(safe-area-inset-*) funcionar no iOS (barra inferior do painel)
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    // O modo noturno é aplicado por um script inline (painel/[slug]/layout.tsx)
    // que escreve `data-theme` aqui antes do primeiro paint — é o que evita o
    // flash de tela clara. O servidor não tem como saber a escolha, então o
    // atributo sempre difere na hidratação. Sem isto, todas as páginas do
    // painel no escuro despejam um erro de hidratação no console, que acaba
    // escondendo erro de verdade.
    <html
      lang="pt-BR"
      className={`${jakarta.variable} ${oswald.variable} ${playfair.variable} h-full`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col bg-background text-foreground font-body">
        <MotionProvider>{children}</MotionProvider>
        <AvisoVersaoNova />
        <PWARegister />
      </body>
    </html>
  );
}
