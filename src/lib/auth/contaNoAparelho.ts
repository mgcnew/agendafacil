/**
 * Há uma conta conectada neste aparelho? Leitura rápida do cookie de sessão,
 * sem rede e sem carregar o cliente do Supabase na página inicial.
 *
 * Serve só para decidir para onde levar a pessoa. Quem confere a sessão de
 * verdade é o servidor (proxy.ts): se ela não valer mais, /painel manda para
 * /entrar, que tenta reconectar e só então pede a senha.
 */
export type ContaNoAparelho = "conta" | "demo" | null;

/** Contas da demonstração (src/app/demo/[vertical]/route.ts). */
const EMAIL_DEMO = /^demo\.(salao|barbearia)@teste\.com$/;

export function contaNoCookie(cookies: string): ContaNoAparelho {
  const partes = cookies
    .split(";")
    .map((c) => c.trim().match(/^sb-.+-auth-token(?:\.(\d+))?=(.+)$/))
    .filter((m) => m !== null)
    .sort((a, b) => Number(a[1] ?? 0) - Number(b[1] ?? 0));
  if (partes.length === 0) return null;
  try {
    let valor = decodeURIComponent(partes.map((m) => m[2]).join(""));
    if (valor.startsWith("base64-")) valor = atob(valor.slice(7).replace(/-/g, "+").replace(/_/g, "/"));
    const sessao = JSON.parse(valor) as { refresh_token?: string; user?: { email?: string } };
    if (!sessao.refresh_token) return null;
    return EMAIL_DEMO.test(sessao.user?.email ?? "") ? "demo" : "conta";
  } catch {
    return null;
  }
}

/**
 * Roda antes de pintar a página inicial. O app instalado abre em "/", que é a
 * página de vendas: quem já entrou uma vez vai direto ao painel.
 *
 * Fica na página, e não no `start_url` do manifesto, porque quem já instalou
 * continua com o endereço antigo (no iPhone, para sempre). O teste do caminho
 * evita laço: sem internet, o service worker mostra esta página em /painel.
 */
export const ABRIR_NO_PAINEL = `try{if(location.pathname==='/'&&(matchMedia('(display-mode: standalone)').matches||navigator.standalone===true)&&!localStorage.getItem('af:demo')&&localStorage.getItem('af:rt')){document.documentElement.style.visibility='hidden';location.replace('/painel')}}catch(e){}`;
