import type { Metadata } from 'next';
import { CompanyPage } from '@/features/company/company-page';

export const metadata: Metadata = { title: 'Configuración' };

export default function Page() {
  return <CompanyPage />;
}
