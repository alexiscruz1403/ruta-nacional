import { type Role } from '@boleteria/shared';
import {
  Building,
  Building2,
  LayoutDashboard,
  type LucideIcon,
  Settings,
  Users,
} from 'lucide-react';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  roles: readonly Role[];
  /** Matches only the exact path (the dashboard is the prefix of everything). */
  exact?: boolean;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

/**
 * Back office rail (docs/DESIGN.md §6.2). Items are added stage by stage; the groups
 * Operación, Red, Flota and Análisis fill up from stage 2 on.
 */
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
    ],
  },
  {
    label: 'Empresa',
    items: [
      { href: '/admin/empresa', label: 'Configuración', icon: Settings, roles: ['ADMIN'] },
      { href: '/admin/usuarios', label: 'Usuarios', icon: Users, roles: ['ADMIN'] },
      { href: '/admin/sucursales', label: 'Sucursales', icon: Building2, roles: ['ADMIN'] },
      { href: '/admin/terminales', label: 'Terminales', icon: Building, roles: ['ADMIN'] },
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
