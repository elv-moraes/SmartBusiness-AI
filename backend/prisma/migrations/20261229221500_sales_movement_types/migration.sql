-- Commit the enum values before using them in any check constraint.
BEGIN;
ALTER TYPE "StockMovementType" ADD VALUE 'SALE';
ALTER TYPE "StockMovementType" ADD VALUE 'SALE_RETURN';
COMMIT;
