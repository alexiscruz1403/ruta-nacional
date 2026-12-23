import { APP_NAME } from '@boleteria/shared';
import { InstallButton } from '@/components/install-button';
import { getPublicCompany } from './company';

/** Company data at the bottom of every public page. */
export async function PublicFooter() {
  const company = await getPublicCompany();
  return (
    <footer className="mt-auto border-t border-rule bg-paper-2">
      <div className="mx-auto flex max-w-[1280px] flex-col gap-2 px-4 py-8 text-[13px] text-ink-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p>
          <span className="font-semibold text-ink-2">{company?.tradeName ?? APP_NAME}</span>
          {company ? ` (${company.legalName}, CUIT ${company.taxId})` : null}
        </p>
        <InstallButton
          app="public"
          className="h-11 self-start font-semibold text-act underline-offset-2 hover:underline sm:self-auto"
        />
        {company && (company.email || company.phone) ? (
          <p className="flex flex-wrap gap-x-4">
            {company.phone ? <a href={`tel:${company.phone}`}>{company.phone}</a> : null}
            {company.email ? <a href={`mailto:${company.email}`}>{company.email}</a> : null}
          </p>
        ) : null}
      </div>
    </footer>
  );
}
