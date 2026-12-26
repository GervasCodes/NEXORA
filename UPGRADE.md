# Upgrade notes (December 2026)

## Before deploying
1. Back up your database.
2. Database:
   - New PostgreSQL database: import `nexora_postgres.sql` (delivered separately; it holds real user data, so do not commit it). It already includes migrations 167-169.
     `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f nexora_postgres.sql`
   - That file is a copy taken from your MySQL backup. Anything written to the live site after the backup is not in it. To copy the live data, run `npm run to-postgres` in `database/`, then `npm run migrate:pg`.
   - Staying on MySQL: run `npm run migrate` in `database/`.
3. Set `MESSAGE_ENCRYPTION_KEY` on the backend (see `backend/.env.example`). Keep a safe copy: without it, encrypted messages cannot be read.
4. After deploying, run `node scripts/encryptMessages.js` once in `backend/` to encrypt older messages.
5. Set the backend to PostgreSQL with `DB_CLIENT=postgres` (if switching).

## What users will notice
- Everyone, including existing users, is asked for their date of birth (18+) before continuing.
- Themes are under Settings.

## Legal
- Fill in the `[to complete]` items in the Data Protection Policy (`frontend/src/legal/data-protection-policy.md`).
- Have a lawyer review both new policies, and check PDPC registration and cross-border transfer permit requirements (Personal Data Protection Act, 2022).
