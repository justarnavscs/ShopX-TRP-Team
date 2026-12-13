# ShopX Team: what must be in place before Vercel

**Status:** the shipping Team server is for localhost or a trusted private LAN.
This is the migration path, not a Vercel deployment. Do not deploy the Solo
static site as Team or run ShopX's ledger on a temporary Vercel filesystem.

[Vercel Functions use instance-local scratch space](https://vercel.com/docs/functions/runtimes#file-system-support);
a `/tmp/shopx.sqlite` cannot safely hold books shared by multiple users. A
container image on Vercel Functions doesn't make that disk persistent.

## Scope for a first hosted edition

1. Use an application-owned hosted PostgreSQL database with connection pooling.
   Keep the existing local SQLite path separate. The current synchronous
   transactions call `BEGIN IMMEDIATE`; PostgreSQL requires explicit async
   transaction scopes on one checked-out connection, not a swap of connection
   strings. Start with one company per installation. To retain existing write
   semantics, serialize writes by the company row (and serialize owner bootstrap
   before that row exists). Re-read the session, permissions, revision, and
   one-time payment quote at the correct locking boundary. Commit changes to
   the books, receipt ownership, idempotency result, and quote together. Database
   constraints must protect invitations, roles, owner uniqueness and session
   revocation. Keep amounts in integer paise.
2. Use a same-origin HTTPS Node.js function entry point; keep mutable state out
   of process memory. Preserve secure host-only cookies, origin checks,
   authenticated backups and no-store responses. Replace per-instance
   throttling with shared limits or a platform rate limit verified to cover
   credential attempts across instances. Provision first owner through a
   short-lived private setup secret; never print a setup URL or secret in a
   deployment log. Database-backed or versioned secret-backed preview tokens
   must work across invocations with expiry and actor/revision binding.
3. Add an explicit large-file design before replacing the working backup flow.
   The existing server accepts restore JSON up to 20,100,000 bytes and replies
   with whole workspace/backup JSON. [Vercel's function limits](https://vercel.com/docs/functions/limitations#request-body-size)
   are 4.5 MB by default for requests and standard responses; the larger
   request beta is plan-dependent and does not fix the response limit. Verify
   a streamed encrypted export, and an authorized bounded chunked or private
   staging upload with integrity verification, short retention and atomic
   restore. Do not put books in a public object bucket or silently shrink
   allowable backups. Page or stream workspace data as needed.
4. Before publishing a Team URL, verify parallel writes and duplicate retries
   from different function instances, concurrent attempts at owner setup,
   permission changes, restart and restore. Also test unset or expired cloud
   credentials, both 4.5 MB and larger backups, and two distinct authenticated
   clients using the deployed origin. Keep any existing local books read-only
   during a migration; reconcile totals and record counts before switching.

Use synthetic records in an isolated staging database first. A public deploy,
a platform account/plan change, or a transfer of existing books is not required
to run local contract tests.
