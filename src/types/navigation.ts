import type { PermissionCode, RoleCode } from './auth';

export interface NavItem {
  id: string;
  label: string;
  path: string;
  icon: string;
  requiredPermission?: PermissionCode;
  children?: Omit<NavItem, 'children'>[];
}

export interface NavGroup {
  groupLabel: string;
  items: NavItem[];
}

export interface RolePortalMeta {
  role: RoleCode;
  label: string;
  portalName: string;
  homePath: string;
  accentNote: string;
}
