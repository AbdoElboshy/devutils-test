# Deployment and rollback — DevUtils EC2

## Observed environment and safety

The operator reported: test checkout `/home/ubuntu/test/devutils-test`, staging
service `devutils-staging-20261020` using `/opt/devutils/staging-candidate-20261020`
and `127.0.0.1:3001`, and production service `devutils` using `/opt/devutils/app`
and `127.0.0.1:3000`. Production service user/group is `devutils`; staging was
observed running as root. Both instances were reported to use the same Supabase
project. Production is a copied directory, not assumed to be a Git checkout.
These details are user-provided observations, not direct inspection of the server.
Reconfirm them before each rollout. Never copy local secrets, `.env*`, theme
state, `.git`, or `node_modules` between the instances.

The branch for this work is `arena/abe03837-devutils-test`, based on
`5369c4cd16fc25fcec43dda4bba32634388ed33d` of `master`. Earlier historical
branch/tag references in older reports are not this deployment's rollback point.
The actual deployed production revision and local modifications are not verified.
No database migration is part of this branch's theme/dependency patch. Do not
apply old migrations simply because a historical guide mentions them.

## Required staging gate

Review and build the *exact* candidate commit in the test checkout; run every
command in `INSTALL.md`, including `npm ci` after lockfile changes. Test on staging
with its actual origin: sign-in and refresh, admin and ordinary-user denial,
private preview, publication, restoring Original, persistence after staging restart,
and verify that production's theme remains unchanged. Test light/dark on desktop,
mobile, keyboard and reduced motion. The shared database contains real data:
avoid destructive account/admin tests unless an isolated project is provided.
Verify backups and deployment permissions before changing production. Security
scans do not replace a security audit.

## Theme configuration

`DEVUTILS_THEME_FILE` is optional and must point to an instance-specific file in a
private writable directory outside the deployed tree. Without it, Original is
served and publishing is disabled. Use a dedicated systemd override for `devutils`,
not the shared environment file used by staging. A production directory such as
`/var/lib/devutils-production-appearance` must be owned by `devutils:devutils`
and mode 0700. Staging uses a separate path. Do not copy either setting during
rsync. Publication is explicit from Admin → Appearance, after a private preview;
installing code does not by itself select Aurora. The current implementation does
not write theme changes to the Supabase audit log and assumes one server instance
per site unless an appropriate shared filesystem is used.

## Review before production

On the test checkout, after fetching the branch and before switching anything:

```bash
cd /home/ubuntu/test/devutils-test
git status --short
git fetch origin arena/abe03837-devutils-test
git diff --stat 5369c4cd16fc25fcec43dda4bba32634388ed33d FETCH_HEAD
git diff --check 5369c4cd16fc25fcec43dda4bba32634388ed33d FETCH_HEAD
git log --oneline 5369c4cd16fc25fcec43dda4bba32634388ed33d..FETCH_HEAD
```

If using root against the ubuntu-owned checkout, use `git -c
safe.directory=/home/ubuntu/test/devutils-test ...` for each command rather than
changing global Git config. Do not proceed with unreviewed local changes or an
unexpected commit. Compare an archive of the baseline and the candidate with the
actual production directory, excluding secrets and generated/dependency files;
resolve unexplained production-only changes before copying. Do not print secrets.

## Production procedure and recovery

Prepare and validate the exact candidate in staging first. Back up the *actual*
production directory and any existing service drop-ins in a root-only backup
location; separately verify the Supabase backup/recovery plan. Preserve logs and
server configuration. Copy only reviewed tracked files and the freshly built
`dist` and generated registry; exclude environment files and runtime state. Do
not use `--delete` and do not overwrite the external environment file. Install
with `npm ci`, then restart only `devutils`, wait for readiness, and check
`systemctl is-active devutils`, `curl -f http://127.0.0.1:3000/api/health`,
application login, admin and tools, and relevant logs. A database outage can make
the health endpoint return 503. Capture and review the exact commands for the
server's current state before running; an automated one-size-fits-all rsync
cannot establish production parity or preserve unknown changes safely.

For application rollback: stop `devutils`, preserve the failed release and logs,
restore the verified previous application backup without overwriting external
configuration or deleting newer data, reinstall dependencies if needed, start
`devutils`, and verify health and authentication. Remove or restore only the
specific appearance override if it was introduced by this rollout. A code rollback
does **not** restore database state; database restoration can discard newer data
and requires a separate verified backup and explicit decision. For shared Git
history, use a reviewed revert rather than a force push or destructive reset.
