import { type Branch, type Paginated } from '@boleteria/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';

/** Active branches for selects (there are few: one page is enough). */
export function useBranchOptions() {
  return useQuery({
    queryKey: ['branches', 'options'],
    queryFn: () => api<Paginated<Branch>>('/branches?active=true&limit=100'),
    select: (res) => res.data,
    staleTime: 5 * 60_000,
  });
}
