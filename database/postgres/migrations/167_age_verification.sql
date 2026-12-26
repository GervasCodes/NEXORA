-- Age of consent (18+). NULL age_verified_at = not yet verified.
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS date_of_birth date,
    ADD COLUMN IF NOT EXISTS age_verified_at timestamptz,
    ADD COLUMN IF NOT EXISTS age_restricted_at timestamptz;
