declare module 'virtual:staff-routes' {
  import type { ComponentType } from 'react';
  export interface StaffRouteEntry {
    path: string;
    unavailable: boolean;
    load: () => Promise<{ default: ComponentType }>;
  }
  export const STAFF_ROUTES: StaffRouteEntry[];
}
