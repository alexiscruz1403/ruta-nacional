import { ApiStatus } from '@/features/status/api-status';

/** Stage 0 placeholder: the real home (search band and results) arrives in stage 4. */
export default function HomePage() {
  return (
    <>
      <header className="sticky top-0 bg-shell text-on-shell">
        <div className="mx-auto flex h-[var(--shell-h)] max-w-[1280px] items-center px-6">
          <span className="font-display text-[22px] font-bold uppercase tracking-[0.02em]">
            Boletería
          </span>
        </div>
      </header>
      <main className="mx-auto flex max-w-[1280px] flex-col gap-6 px-6 py-12">
        <h1 className="font-display text-[clamp(30px,4.4vw,46px)] font-bold uppercase leading-none">
          Pasajes de media y larga distancia
        </h1>
        <p className="max-w-[70ch] text-ink-2">
          Estamos preparando la venta online. Pronto vas a poder buscar tu viaje, elegir el asiento
          y pagar con Mercado Pago.
        </p>
        <section
          aria-labelledby="status-title"
          className="rounded-lg border border-rule bg-paper p-6"
        >
          <h2 id="status-title" className="mb-4 font-display text-[22px] font-bold uppercase">
            Estado del sistema
          </h2>
          <ApiStatus />
        </section>
      </main>
    </>
  );
}
