import { UserRole } from '../generated/prisma/enums';

const owners = [UserRole.OWNER];
const managers = [...owners, UserRole.MANAGER];
const members = [...managers, UserRole.EMPLOYEE];

// Controllers and services share the same sets of permitted roles.
export const readAccess = { roles: members, mode: 'read' } as const;
export const managementRead = { roles: managers, mode: 'read' } as const;
export const manageAccess = { roles: managers, mode: 'write' } as const;
export const ownerRead = { roles: owners, mode: 'read' } as const;
export const ownerWrite = { roles: owners, mode: 'write' } as const;
