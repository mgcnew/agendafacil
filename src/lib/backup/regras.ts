/** Regras da cópia de segurança da plataforma. Sem acesso a disco: a tela e os testes usam. */
export type BackupInfo = {
  /** Quando a cópia foi feita (ISO). */
  feitoEm: string;
  bytes: number;
  /** Último download que chegou ao fim (ISO), de qualquer administrador. */
  baixadoEm: string | null;
  /** A cópia automática deixou de rodar. */
  atrasado: boolean;
  /** Passou uma semana desde o último download. */
  lembrar: boolean;
};

const DIA = 86_400_000;
export const DIAS_PARA_LEMBRAR = 7;

const NOME = /^zulan-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})\.tar\.gz$/;

/** Mais recente entre os pacotes do backup.sh; ignora qualquer outro arquivo. */
export function maisRecente(nomes: string[]): string | null {
  return nomes.filter((n) => NOME.test(n)).sort().at(-1) ?? null;
}

export function avaliar(feitoEm: Date, bytes: number, baixadoEm: string | null, agora: Date): BackupInfo {
  return {
    feitoEm: feitoEm.toISOString(),
    bytes,
    baixadoEm,
    // Roda uma vez por dia: 36 horas dão folga sem esconder uma noite perdida.
    atrasado: agora.getTime() - feitoEm.getTime() > 1.5 * DIA,
    lembrar: !baixadoEm || agora.getTime() - new Date(baixadoEm).getTime() >= DIAS_PARA_LEMBRAR * DIA,
  };
}
