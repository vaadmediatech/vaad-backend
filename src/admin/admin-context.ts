import { AsyncLocalStorage } from 'node:async_hooks';
import { SetMetadata } from '@nestjs/common';
import { AdminSectionEnum } from './enum/admin-access.enum';

/**
 * The admin making the current request, set by AdminAccessGuard. The
 * Activity History reads it, so every line recorded during an admin's
 * request shows on that team member's Activity Log.
 */
export const adminContext = new AsyncLocalStorage<{ adminId?: string }>();

export const currentAdminId = () => adminContext.getStore()?.adminId;

export const ADMIN_SECTION_KEY = 'adminSection';
export const ANY_ADMIN = 'ANY_ADMIN';

/**
 * The sidebar section an admin route belongs to. Team members need VIEW
 * on it for GET requests and MANAGE for anything else; Super Admins pass.
 * Customer and partner tokens are not affected.
 */
export const AdminSection = (section: AdminSectionEnum) =>
  SetMetadata(ADMIN_SECTION_KEY, section);

/** Any signed-in admin may use the route (their own profile, uploads). */
export const AnyAdmin = () => SetMetadata(ADMIN_SECTION_KEY, ANY_ADMIN);
