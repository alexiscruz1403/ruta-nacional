'use client';

import { type Paginated, ROLES, ROLE_LABELS, type Role, type User } from '@boleteria/shared';
import { useQuery } from '@tanstack/react-query';
import { keepPreviousOnline } from '@/lib/offline/keep-previous';
import { Plus } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { ActiveTag } from '@/components/admin/active-tag';
import { ListToolbar } from '@/components/admin/list-toolbar';
import { Button } from '@/components/ui/button';
import {
  DataCard,
  DataTable,
  Paginator,
  type TableColumn,
  columnHelper,
} from '@/components/ui/data-table';
import { Select } from '@/components/ui/field';
import { PageHeader } from '@/components/ui/page-header';
import { Sheet } from '@/components/ui/sheet';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/ui/states';
import { usePanel } from '@/lib/use-panel';
import { api, toQuery } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { UserForm } from './user-form';

const col = columnHelper<User>();
const columns: TableColumn<User>[] = col.columns([
  col.accessor('fullName', {
    header: 'Usuario',
    cell: (c) => (
      <div>
        <p className="font-semibold">{c.getValue()}</p>
        <p className="text-[13px] text-ink-3">{c.row.original.email}</p>
      </div>
    ),
  }),
  col.accessor('role', { header: 'Rol', cell: (c) => ROLE_LABELS[c.getValue() as Role] }),
  col.accessor('branchName', { header: 'Sucursal', cell: (c) => c.getValue() ?? '—' }),
  col.accessor('lastLoginAt', {
    header: 'Último ingreso',
    cell: (c) => {
      const v = c.getValue();
      return <span className="tabular">{v ? formatDateTime(v) : 'Nunca'}</span>;
    },
  }),
  col.accessor('active', { header: 'Estado', cell: (c) => <ActiveTag active={c.getValue()} /> }),
]);

const LIMIT = 20;

export function UsersPage() {
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [active, setActive] = useState('');
  const [page, setPage] = useState(1);
  const panel = usePanel<User>();

  const params = useMemo(() => ({ q, role, active, page, limit: LIMIT }), [q, role, active, page]);
  const query = useQuery({
    queryKey: ['users', params],
    queryFn: () => api<Paginated<User>>(`/users${toQuery(params)}`),
    placeholderData: keepPreviousOnline,
  });

  const onSearch = useCallback((value: string) => {
    setQ(value);
    setPage(1);
  }, []);
  const open = (user: User | null) => {
    panel.show(user);
  };
  const filtered = Boolean(q || role || active);

  return (
    <>
      <PageHeader
        refresh={[['users']]}
        title="Usuarios"
        description="Cuentas del personal y de los clientes. El rol define qué puede hacer cada uno."
        actions={
          <Button onClick={() => open(null)}>
            <Plus aria-hidden />
            Nuevo usuario
          </Button>
        }
      />
      <Sheet>
        <ListToolbar search={q} onSearch={onSearch} placeholder="Buscar por nombre o email">
          <Select
            aria-label="Rol"
            value={role}
            onChange={(e) => {
              setRole(e.target.value);
              setPage(1);
            }}
            className="w-auto"
          >
            <option value="">Todos los roles</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Estado"
            value={active}
            onChange={(e) => {
              setActive(e.target.value);
              setPage(1);
            }}
            className="w-auto"
          >
            <option value="">Activos e inactivos</option>
            <option value="true">Activos</option>
            <option value="false">Inactivos</option>
          </Select>
        </ListToolbar>
        {query.isPending ? (
          <TableSkeleton columns={5} />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : query.data.data.length === 0 ? (
          <EmptyState title="Sin resultados">
            {filtered
              ? 'No encontramos usuarios con esos filtros. Probá con otra búsqueda.'
              : 'Todavía no hay usuarios.'}
          </EmptyState>
        ) : (
          <>
            <DataTable<User>
              caption="Usuarios"
              columns={columns}
              data={query.data.data}
              getRowId={(u) => u.id}
              onRowClick={open}
              renderCard={(u) => (
                <DataCard
                  title={u.fullName}
                  subtitle={u.email}
                  status={<ActiveTag active={u.active} />}
                  meta={[ROLE_LABELS[u.role as Role], u.branchName].filter(Boolean).join(' · ')}
                />
              )}
            />
            <Paginator
              page={page}
              limit={LIMIT}
              total={query.data.meta.total}
              onPageChange={setPage}
            />
          </>
        )}
      </Sheet>
      <UserForm
        key={panel.formKey}
        open={panel.open}
        onOpenChange={panel.setOpen}
        user={panel.editing}
      />
    </>
  );
}
