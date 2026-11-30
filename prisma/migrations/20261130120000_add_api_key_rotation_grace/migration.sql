-- Grace period and rotation tracking for API keys (key rotation, #685).
-- Replaces the misnamed 1_add_api_key_rotation migration, which sorted before
-- the api_keys table existed and contained invalid SQL, so it never applied.
ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "graceExpiresAt" TIMESTAMP(3);
ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "rotatedFromId" TEXT;

CREATE INDEX IF NOT EXISTS "api_keys_rotatedFromId_idx" ON "api_keys"("rotatedFromId");

COMMENT ON COLUMN "api_keys"."graceExpiresAt" IS 'When the predecessor key''s grace period expires; null if the key has never been rotated';
COMMENT ON COLUMN "api_keys"."rotatedFromId" IS 'ID of the predecessor key this key was rotated from; null for an original key';
