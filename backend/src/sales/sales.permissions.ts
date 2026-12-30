import { UserRole } from '../generated/prisma/enums';

// Both the signed role and the current membership must permit the operation.
export const saleWriters: readonly UserRole[] = [
  UserRole.OWNER,
  UserRole.MANAGER,
];
export const saleReaders: readonly UserRole[] = [
  ...saleWriters,
  UserRole.EMPLOYEE,
];
