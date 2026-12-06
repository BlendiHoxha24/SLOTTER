-- Marks rows created by the demo seeder so demo:reset can remove exactly those and nothing else.
ALTER TABLE "Business" ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT false;

-- Room for the car-service and photography-studio categories (added by the seed) before the catch-alls.
UPDATE "Category" SET "sortOrder" = 8 WHERE "slug" = 'consulting' AND "sortOrder" = 6;
UPDATE "Category" SET "sortOrder" = 9 WHERE "slug" = 'other' AND "sortOrder" = 7;
