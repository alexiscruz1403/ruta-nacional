import { RouteStrip } from '@/components/route-strip/route-strip';
import { getPublicCompany } from '@/features/public/company';
import { PublicInstallBanner } from '@/features/public/public-install-banner';
import { TripFinder } from '@/features/search/trip-finder';

export default async function HomePage() {
  const company = await getPublicCompany();
  const minutes = company?.seatHoldMinutes ?? 10;
  const steps = [
    { title: 'Buscá', text: 'Elegí dónde subís, dónde bajás y la fecha.' },
    { title: 'Elegí el asiento', text: `Lo reservamos ${minutes} minutos mientras completás.` },
    { title: 'Cargá los pasajeros', text: 'Nombre y documento de cada uno, sin crear cuenta.' },
    { title: 'Pagá y viajá', text: 'Te mandamos los boletos con QR a tu email.' },
  ];

  return (
    <>
      <section aria-labelledby="home-title" className="bg-shell text-on-shell">
        <div className="mx-auto flex max-w-[1280px] flex-col gap-6 px-4 pt-10 pb-12 sm:px-6">
          <h1
            id="home-title"
            className="font-display text-[clamp(30px,4.4vw,46px)] font-bold uppercase leading-none"
          >
            ¿A dónde viajás?
          </h1>
          <TripFinder />
        </div>
      </section>
      {/* Under the search, so it never moves the form when it shows up. */}
      <PublicInstallBanner className="mx-auto w-full max-w-[1280px] px-4 pt-6 sm:px-6" />
      <section
        aria-labelledby="how-title"
        className="mx-auto flex w-full max-w-[1280px] flex-col gap-6 px-4 py-12 sm:px-6"
      >
        <h2 id="how-title" className="h2">
          Cómo funciona
        </h2>
        <RouteStrip
          label="Los cuatro pasos de la compra"
          variant="mini"
          stops={steps.map((s, i) => ({ key: String(i), name: `${i + 1}. ${s.title}` }))}
          className="hidden md:block"
        />
        <ol className="grid gap-6 md:grid-cols-4">
          {steps.map((s, i) => (
            <li key={s.title} className="flex gap-3 md:block">
              <span className="font-display text-[30px] font-bold leading-none text-act md:hidden">
                {i + 1}
              </span>
              <div>
                <p className="font-semibold md:sr-only">{s.title}</p>
                <p className="text-ink-2">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
