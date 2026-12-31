/**
 * Chave deste aparelho para "Meus agendamentos", cancelar, endereço salvo,
 * ficha e senha da fila. O banco não aceita o telefone como prova: celular não
 * é segredo, e com ele qualquer um via e cancelava os horários de outra pessoa.
 * O que é feito aqui fica ligado a esta chave; em outro aparelho, não aparece.
 */
export function deviceToken(slug: string, criar: boolean): string | null {
  const k = `zl_device_${slug}`;
  try {
    let t = localStorage.getItem(k);
    if (!t && criar) {
      t = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
      localStorage.setItem(k, t);
    }
    return t;
  } catch {
    return null;
  }
}
