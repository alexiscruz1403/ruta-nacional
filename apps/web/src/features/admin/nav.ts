import { type Role } from '@boleteria/shared';
import {
  Armchair,
  Banknote,
  BarChart3,
  Building,
  Building2,
  Bus,
  CalendarDays,
  Clock,
  History,
  IdCard,
  LayoutDashboard,
  type LucideIcon,
  MapPin,
  Receipt,
  Route,
  Settings,
  TriangleAlert,
  Users,
} from 'lucide-react';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  roles: readonly Role[];
  /** Matches only the exact path (the dashboard is the prefix of everything). */
  exact?: boolean;
  /** Yellow counter next to the label. */
  badge?: 'openIncidents';
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

/** Network and fleet are managed by admins and operations (SPEC §4). */
const NETWORK: readonly Role[] = ['ADMIN', 'OPERATOR'];

/** Back office rail (docs/DESIGN.md §6.2). */
export const NAV: NavGroup[] = [
  {
    label: 'Operación',
    items: [
      {
        href: '/admin',
        label: 'Tablero',
        icon: LayoutDashboard,
        roles: ['ADMIN', 'OPERATOR', 'SELLER'],
        exact: true,
      },
      {
        href: '/admin/viajes',
        label: 'Viajes',
        icon: CalendarDays,
        roles: ['ADMIN', 'OPERATOR', 'SELLER'],
      },
      {
        href: '/admin/ventanilla',
        label: 'Ventanilla',
        icon: Banknote,
        roles: ['ADMIN', 'SELLER'],
      },
      {
        href: '/admin/compras',
        label: 'Compras',
        icon: Receipt,
        roles: ['ADMIN', 'OPERATOR', 'SELLER'],
      },
      {
        href: '/admin/incidencias',
        label: 'Incidencias',
        icon: TriangleAlert,
        roles: ['ADMIN', 'OPERATOR'],
        badge: 'openIncidents',
      },
    ],
  },
  {
    label: 'Análisis',
    items: [
      // Sellers see the sales of their branch on the dashboard, not here.
      { href: '/admin/reportes', label: 'Reportes', icon: BarChart3, roles: ['ADMIN', 'OPERATOR'] },
    ],
  },
  {
    label: 'Red',
    items: [
      { href: '/admin/lineas', label: 'Líneas', icon: Route, roles: NETWORK },
      { href: '/admin/paradas', label: 'Paradas', icon: MapPin, roles: NETWORK },
      { href: '/admin/horarios', label: 'Horarios', icon: Clock, roles: NETWORK },
    ],
  },
  {
    label: 'Flota',
    items: [
      { href: '/admin/vehiculos', label: 'Vehículos', icon: Bus, roles: NETWORK },
      { href: '/admin/planos', label: 'Planos', icon: Armchair, roles: NETWORK },
      { href: '/admin/conductores', label: 'Conductores', icon: IdCard, roles: NETWORK },
    ],
  },
  {
    label: 'Empresa',
    items: [
      { href: '/admin/empresa', label: 'Configuración', icon: Settings, roles: ['ADMIN'] },
      { href: '/admin/usuarios', label: 'Usuarios', icon: Users, roles: ['ADMIN'] },
      { href: '/admin/sucursales', label: 'Sucursales', icon: Building2, roles: ['ADMIN'] },
      { href: '/admin/terminales', label: 'Terminales', icon: Building, roles: ['ADMIN'] },
      { href: '/admin/auditoria', label: 'Auditoría', icon: History, roles: ['ADMIN'] },
    ],
  },
];

/** Groups with only the items the role can open; empty groups are dropped. */
export function navFor(role: Role): NavGroup[] {
  return NAV.map((g) => ({ ...g, items: g.items.filter((i) => i.roles.includes(role)) })).filter(
    (g) => g.items.length > 0,
  );
}

/** The most specific item that matches the path (so /admin does not match everything). */
export function itemForPath(pathname: string): NavItem | undefined {
  return NAV.flatMap((g) => g.items)
    .filter((i) => pathname === i.href || (!i.exact && pathname.startsWith(`${i.href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0];
}

/** Unknown paths are let through so Next can render its 404. */
export function canOpen(role: Role, pathname: string): boolean {
  const item = itemForPath(pathname);
  return item ? item.roles.includes(role) : true;
}
