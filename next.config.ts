import type { NextConfig } from "next";

// Na VPS o Storage responde no nosso domínio, não em *.supabase.co.
const supabaseHost = process.env.NEXT_PUBLIC_SUPABASE_URL
  ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname
  : null;

const nextConfig: NextConfig = {
  // Só o Dockerfile liga: a Vercel e o `npm start` continuam como estavam.
  output: process.env.BUILD_STANDALONE === "1" ? "standalone" : undefined,
  images: {
    qualities: [75, 92],
    // Imagens da galeria/logo vêm do Supabase Storage.
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
      ...(supabaseHost
        ? [
            {
              protocol: "https" as const,
              hostname: supabaseHost,
              pathname: "/storage/v1/object/public/**",
            },
          ]
        : []),
    ],
  },
  experimental: {
    // Melhora o tree-shaking do framer-motion (usado em ~12 telas do painel).
    optimizePackageImports: ["framer-motion"],
    staleTimes: {
      // Router Cache: revisitar/voltar a uma página do painel renderiza
      // instantâneo (sem refetch) por até 30s. Mutações chamam router.refresh()
      // para revalidar, então o risco de dado velho é curto e controlado.
      dynamic: 30,
      // Vale também para a página buscada antes do clique (LinkPainel): curto,
      // para ela nunca abrir com dado de minutos atrás. 30 é o mínimo do Next.
      static: 30,
    },
    // Upload de logo via server action — padrão é 1 MB; permite imagens maiores.
    serverActions: {
      bodySizeLimit: "4mb",
    },
  },
};

export default nextConfig;
