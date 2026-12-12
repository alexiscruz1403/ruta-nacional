import type { Metadata } from 'next';
import { UsersPage } from '@/features/users/users-page';

export const metadata: Metadata = { title: 'Usuarios' };

export default function Page() {
  return <UsersPage />;
}
