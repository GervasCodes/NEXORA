# Moving NEXORA from MySQL to PostgreSQL (Aiven)

The application code still speaks MySQL-style SQL. When `DB_CLIENT=postgres` it is translated to PostgreSQL at run time
(`backend/src/config/pgCompat`), so **the same code runs on either engine and switching, or rolling back, is only
environment variables**. The MySQL database is never modified by any of the tools below.

## What is in the box

| Piece | Where |
|---|---|
| Engine switch (`DB_CLIENT`) | `backend/src/config/db.js` -> `db.mysql.js` / `db.postgres.js` |
| SQL translator + mysql2-compatible pool | `backend/src/config/pgCompat/` |
| Schema + data migrator with verification | `database/postgres/mysql-to-postgres.js` |
| Phone-friendly runner | `.github/workflows/migrate-mysql-to-postgres.yml` |
| Empty-database schema (DDL only) | `database/postgres/schema.pg.sql` |
| Future migrations / backup (PostgreSQL) | `database/postgres/migrate.js`, `database/postgres/backup.js`, `database/postgres/migrations/` |

## What was verified (on real MySQL 8 and PostgreSQL 16)

* All 166 migrations were applied to MySQL, then migrated: **135 tables, every row, every unique index, foreign key and
  CHECK constraint** arrived; per table the tool compares row counts, numeric sums, text-content hashes (so emoji,
  quotes and Swahili text are proven intact), timestamps and non-null counts per column. Any difference fails the run.
* The backend's own real-database suite (`tests/db-integration`, 74 tests): **identical result on both engines**
  (73 pass; the one failure, a refund test, fails the same way on MySQL).
* The real server was started on both engines and 242 public requests compared: 237 byte-identical; the other 5 are
  the search *relevance score* (different scale), two lists ordered differently where test rows tie, a timestamp and a
  group-buys bug that exists on MySQL too (`products.image_url` does not exist).
* Every SQL statement found in the backend source was prepared against the migrated PostgreSQL schema: 1,223 of 1,265 pass. The other
  42 are fragments or statements assembled from variable parts (`${...}`) that cannot be checked in isolation (plus one genuine MySQL-side
  bug, `products.image_url`) - exercise those flows in staging.

## Honest limits

* PostgreSQL is stricter. A query that only a rarely used screen runs can still hit a MySQL-ism the translator does not
  know. **Test on a staging service first** (below) and watch the logs for `error:` lines after cutover.
* Searches that compared text case-insensitively keep working for `LIKE` and for email/username/slug/code/name/number/
  reference/phone columns that are unique (they become `citext`). A plain `= 'Abc'` on any other text column is now
  case-sensitive.
* Sorting by text uses PostgreSQL's collation (Aiven: `en_US.UTF-8`), so rare ties/punctuation can order differently.
* Full-text search now uses PostgreSQL text search (prefix matching kept). The `relevance` number is on another scale.
* Multi-table `DELETE a FROM a JOIN b` is refused with a clear error (three such queries were rewritten already).
  Write deletes with `WHERE id IN (SELECT ...)` and they work on both engines.
* Inside a transaction a failed statement does not abort the whole transaction (MySQL behaviour) - the adapter
  wraps each write in a savepoint. Turn off with `DB_PG_STATEMENT_SAVEPOINTS=false` if you ever want the stricter behaviour.

## What PostgreSQL gives you (not all enabled yet)

* **Safer schema changes**: DDL runs inside a transaction, so a failed migration leaves nothing half-applied (MySQL commits DDL immediately).
* **Better concurrency**: MVCC without gap locks - fewer deadlocks on wallet/stock/escrow updates.
* **`RETURNING`, `ON CONFLICT`, CTEs, window functions, partial and expression indexes, `jsonb` + GIN** for analytics and flexible attributes.
* **Search**: `pg_trgm` (typo-tolerant "did you mean"), `unaccent`, ranking - the GIN full-text indexes are already created.
* **Geo**: PostGIS (delivery-agent matching by real distance) is available on Aiven.
* **AI assistant**: `pgvector` for retrieval over products/FAQs without a second database.
* **Operations**: Aiven PostgreSQL has point-in-time recovery, read replicas and connection pooling (PgBouncer) built in.

## Step by step (everything can be done from a phone)

**0. Keep your dumps.** They stay your safety net. Nothing below deletes MySQL or its backups.

**1. Create the PostgreSQL service** in the Aiven console (Create service -> PostgreSQL, same cloud/region as the MySQL one, a plan with
at least the disk of your MySQL data x2). Open it -> *Overview* -> copy the **Service URI** (`postgres://avnadmin:...@...:PORT/defaultdb?sslmode=require`).
Also copy the MySQL service's URI (`mysql://avnadmin:...?ssl-mode=REQUIRED`).

**2. Add two GitHub secrets**: repository -> Settings -> Secrets and variables -> Actions -> *New repository secret*:
`MYSQL_URL` and `POSTGRES_URL` (the two URIs). Make sure both Aiven services allow connections from anywhere (default) or from GitHub.

**3. Put the new code in GitHub** (all files of this change). Production keeps running on MySQL because `DB_CLIENT` is not set. Deploy it on Render (manual deploy).

**4. Rehearsal.** Actions -> *Migrate MySQL to PostgreSQL* -> Run workflow:
1. `mode = dry-run` - checks both connections, lists what will be created.
2. `mode = migrate` - copies everything. The log ends with `OK - all N tables match`. A mismatch stops with exit code 2 and says which table/column.

**5. Staging.** In Render create a second web service from the same repo (copy the env vars of `nexora-api`), then set
`DB_CLIENT=postgres`, `DB_HOST/DB_PORT/DB_USER/DB_PASSWORD/DB_NAME` of the **PostgreSQL** service and `DB_SSL=true`
and `DB_SSL_CA` = the Aiven CA certificate of the PostgreSQL service, exactly as you do for MySQL today (the app refuses to start in production with unverified TLS unless `STRICT_SECURITY_CHECKS=false`). Click through login, search, a test order, wallet, chat, admin pages.
Watch the logs for `error:`.

**6. Cutover (a few minutes of downtime).**
1. Suspend `nexora-api` (and any other Render service that uses the database, e.g. a worker) so no new orders arrive.
2. Run the workflow again: `mode = migrate`, **`drop_target = true`** (a fresh, final copy), then `mode = verify`.
3. On `nexora-api` set `DB_CLIENT=postgres` and replace `DB_HOST/DB_PORT/DB_USER/DB_PASSWORD/DB_NAME` with the PostgreSQL values; keep the old MySQL values in a note.
4. Resume + deploy. Check `/health`, log in, place a test order.

**7. Rollback** (if anything looks wrong): put the old `DB_*` values back and delete `DB_CLIENT` (or set it to `mysql`), redeploy.
MySQL is exactly as you left it; data written to PostgreSQL after cutover is not copied back.

## Using your dump files

Preferred: migrate straight from the live Aiven MySQL as above - dumps are then only a backup. If the live database is gone and you only have
a dump: create a small MySQL service (or any MySQL 8), restore the dump into it
(`gunzip -c dump.sql.gz | mysql -h HOST -P PORT -u avnadmin -p --ssl-mode=REQUIRED DBNAME` - on Android this works in Termux after `pkg install mariadb`),
point `MYSQL_URL` at it and run the same workflow. Do not commit dumps to GitHub: they contain customer data.

## Environment variables

| Variable | Meaning |
|---|---|
| `DB_CLIENT` | `mysql` (default) or `postgres` |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | the database of the chosen engine (PostgreSQL port is usually not 3306) |
| `DB_SSL`, `DB_SSL_CA`, `DB_SSL_CA_PATH`, `DB_SSL_REJECT_UNAUTHORIZED` | TLS, same meaning as before |
| `DB_POOL_CONNECTION_LIMIT` | pool size (keep it under the Aiven plan's connection limit) |
| `DB_MAX_EXECUTION_MS`, `DB_LOCK_WAIT_TIMEOUT_S` | become `statement_timeout` / `lock_timeout` |
| `DB_PG_STATEMENT_SAVEPOINTS`, `DB_PG_LOG_SQL` | see above / print translated SQL while debugging |

## Daily work after the move

* New schema changes: add `database/postgres/migrations/167_xxx.sql` in PostgreSQL syntax, run `npm run migrate:pg` (in `database/`). The 166 old MySQL migrations are history; do not rerun them.
* Backups: Aiven's automatic backups + `npm run backup:pg` (needs `pg_dump`). The MySQL `backup.js`/`restore.js` refuse to run when `DB_CLIENT=postgres`.
* Tests against PostgreSQL: `docker-compose.test.yml` has a `postgres-test` service; `npm run test:db:pg`.
* When a query misbehaves: set `DB_PG_LOG_SQL=true` briefly to see the translated statement.
