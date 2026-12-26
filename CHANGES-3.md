# Phase 3 (core): saved mobile money numbers
Done: migration 163, payment-numbers API, picker (list, default, remove, label, use once, save with SMS OTP) in checkout, order balance/pre-order retry, booking, wallet top-up and seller subscription; en/sw strings; tests.
Assumption: saving requires SMS OTP. Numbers are stored unencrypted, like users.phone.
Verified: build and syntax check only (final round).
Not verified: no tests run after the final changes, including the new ones and existing page tests that typed into the old phone fields; migration on MySQL; SMS delivery; browser UI. New picker strings aside, seller subscription and order pages keep their existing hardcoded English.
