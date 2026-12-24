import Link from "next/link";

export default function NaoEncontrada() {
  return (
    <main className="grid min-h-dvh w-full place-items-center p-6 text-center">
      <div>
        <h1 className="font-display text-2xl font-bold">Página não encontrada</h1>
        <p className="mt-2 text-sm text-muted-foreground">Confira o endereço. O link pode ter mudado ou estar incompleto.</p>
        <Link
          href="/"
          className="mt-6 inline-flex h-11 items-center rounded-[var(--radius)] bg-primary px-5 text-sm font-medium text-primary-foreground hover:brightness-110"
        >
          Ir para o início
        </Link>
      </div>
    </main>
  );
}
