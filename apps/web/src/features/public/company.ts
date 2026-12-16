import { type PublicCompany } from '@boleteria/shared';
import { serverApi } from '@/lib/server-api';

/** Company data for the public pages. Null when the API is down: pages still render. */
export async function getPublicCompany(): Promise<PublicCompany | null> {
  try {
    return await serverApi<PublicCompany>('/company/public', { revalidate: 300 });
  } catch {
    return null;
  }
}
