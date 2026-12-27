# Backups and alerts

## Setup (GitHub repository > Settings > Secrets and variables > Actions)

Secrets:

| Name | Value |
|---|---|
| `BACKUP_DATABASE_URL` | Aiven "Service URI" (starts with `postgres://`, ends with `?sslmode=require`) |
| `BACKUP_PASSPHRASE` | A long passphrase. **Keep a copy offline. Without it the backups cannot be opened.** |
| `ALERT_PHONE` | Phone for SMS alerts, e.g. `255712345678` (optional) |
| `SMS_GATEWAY_API_KEY`, `SMS_GATEWAY_SECRET_KEY` | Beem keys (optional) |

Variables:

| Name | Value |
|---|---|
| `BACKEND_HEALTH_URL` | `https://api.nexoramarketplace.online/health` |
| `SMS_GATEWAY_SENDER_ID` | Your approved Beem sender name (optional) |

Then open **Actions > Database Backup > Run workflow** and check that it turns green.

## What happens

- Every night the database is dumped, restored into a throwaway database to prove it works,
  encrypted (AES-256) and stored as a workflow artifact for 30 days.
- Every 10 minutes `/health` is checked. On failure GitHub opens an issue assigned to the owner
  (which emails you) and sends one SMS. Another SMS follows on recovery.
- GitHub can delay scheduled runs, and pauses schedules in a public repository after 60 days with no
  activity. Add an outside monitor too (see UPTIME_MONITORING.md).
- Once a month download one backup and keep it on your own disk: 30 days is all GitHub keeps.

## Restoring

1. Download the artifact from the workflow run and unzip it.
2. `gpg -o nexora.dump -d nexora_<date>.dump.gpg`
3. Restore into a **new, empty** database, never over the live one:
   `pg_restore -d "<new database URI>" --no-owner --no-privileges nexora.dump`
4. Point Render's `DB_*` variables at the new database and redeploy.

Encrypted messages also need the same `MESSAGE_ENCRYPTION_KEY`. Keep a copy of it offline too.
