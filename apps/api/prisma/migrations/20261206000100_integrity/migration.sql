-- ===== SLOTTER integrity constraints (not expressible in Prisma schema) =====
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Tenant consistency: an appointment's staff, service and resource must belong to its business.
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_staff_same_business_fkey"
  FOREIGN KEY ("staffId", "businessId") REFERENCES "StaffProfile"("id", "businessId") ON UPDATE CASCADE ON DELETE RESTRICT;
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_resource_same_business_fkey"
  FOREIGN KEY ("resourceId", "businessId") REFERENCES "Resource"("id", "businessId") ON UPDATE CASCADE ON DELETE RESTRICT;

-- Value checks
ALTER TABLE "Service" ADD CONSTRAINT "Service_duration_check" CHECK ("durationMin" BETWEEN 5 AND 720);
ALTER TABLE "Service" ADD CONSTRAINT "Service_price_check" CHECK ("priceCents" >= 0);
ALTER TABLE "Service" ADD CONSTRAINT "Service_prep_buffer_check" CHECK ("prepMin" BETWEEN 0 AND 240 AND "bufferMin" BETWEEN 0 AND 240);
ALTER TABLE "WorkingHours" ADD CONSTRAINT "WorkingHours_range_check" CHECK ("weekday" BETWEEN 1 AND 7 AND "startMin" BETWEEN 0 AND 1439 AND "endMin" BETWEEN 0 AND 1440 AND "startMin" <> "endMin");
ALTER TABLE "BreakTime" ADD CONSTRAINT "BreakTime_range_check" CHECK ("weekday" BETWEEN 1 AND 7 AND "startMin" BETWEEN 0 AND 1439 AND "endMin" BETWEEN 1 AND 1440 AND "endMin" > "startMin");
ALTER TABLE "SpecialHours" ADD CONSTRAINT "SpecialHours_range_check" CHECK ("date" ~ '^\d{4}-\d{2}-\d{2}$' AND ("isClosed" OR ("startMin" BETWEEN 0 AND 1439 AND "endMin" BETWEEN 0 AND 1440 AND "startMin" <> "endMin")));
ALTER TABLE "BlockedTime" ADD CONSTRAINT "BlockedTime_range_check" CHECK ("endsAt" > "startsAt");
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_time_check" CHECK ("endsAt" > "startsAt" AND "occupiedStart" <= "startsAt" AND "occupiedEnd" >= "endsAt");
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_values_check" CHECK ("durationMin" > 0 AND "priceCents" >= 0 AND "version" >= 1);
ALTER TABLE "Business" ADD CONSTRAINT "Business_policy_check" CHECK (
  "pendingExpiryMinutes" BETWEEN 5 AND 10080 AND "minAdvanceMinutes" BETWEEN 0 AND 43200 AND
  "maxAdvanceDays" BETWEEN 1 AND 730 AND "cancellationNoticeMinutes" BETWEEN 0 AND 43200 AND
  "slotIntervalMinutes" IN (5, 10, 15, 20, 30, 45, 60));

-- Double-booking guards. Only statuses that hold time take part.
ALTER TABLE "Appointment" ADD CONSTRAINT "appointment_staff_no_overlap"
  EXCLUDE USING gist ("staffId" WITH =, tstzrange("occupiedStart", "occupiedEnd", '[)') WITH &&)
  WHERE ("status" IN ('PENDING', 'CONFIRMED', 'COMPLETED'));
ALTER TABLE "Appointment" ADD CONSTRAINT "appointment_resource_no_overlap"
  EXCLUDE USING gist ("resourceId" WITH =, tstzrange("occupiedStart", "occupiedEnd", '[)') WITH &&)
  WHERE ("resourceId" IS NOT NULL AND "status" IN ('PENDING', 'CONFIRMED', 'COMPLETED'));

-- Case-insensitive e-mail uniqueness (application also lower-cases).
CREATE UNIQUE INDEX "User_email_lower_key" ON "User" (lower("email"));
-- Discovery search
CREATE INDEX "Business_public_idx" ON "Business" ("publishedAt" DESC) WHERE "status" = 'PUBLISHED' AND "isActive";
