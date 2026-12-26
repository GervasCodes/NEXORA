-- Age of consent (18+). NULL age_verified_at = not yet verified: the API refuses the
-- account's requests until the person confirms their date of birth.
-- For an under-age answer no date of birth is kept (data minimisation), only the restriction time.
ALTER TABLE users
    ADD COLUMN date_of_birth DATE NULL,
    ADD COLUMN age_verified_at TIMESTAMP NULL DEFAULT NULL,
    ADD COLUMN age_restricted_at TIMESTAMP NULL DEFAULT NULL;
