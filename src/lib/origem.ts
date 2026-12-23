/**
 * Endereço público do site para montar redirecionamentos ("https://dominio").
 *
 * Fora da Vercel, `new URL(request.url).origin` devolve o endereço em que o
 * servidor escuta dentro do contêiner (https://0.0.0.0:3000), e o navegador ia
 * parar lá depois do login. O domínio de verdade vem nos cabeçalhos do proxy.
 */
export function origemPublica(request: Request): string {
  const url = new URL(request.url);
  const primeiro = (nome: string) => request.headers.get(nome)?.split(",")[0].trim();
  const host = primeiro("x-forwarded-host") || primeiro("host");
  if (!host) return url.origin;
  const proto = primeiro("x-forwarded-proto") || url.protocol.replace(":", "");
  try {
    return new URL(`${proto}://${host}`).origin;
  } catch {
    return url.origin;
  }
}
