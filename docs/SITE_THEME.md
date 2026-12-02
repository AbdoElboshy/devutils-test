# Site theme

The original theme remains the default. Aurora uses an alternate responsive homepage, illustrated editor, ocean-blue/cyan light palette and graphite/amber dark palette, glass navigation, shared tool surfaces, and dark-mode DevOps shortcuts. It supports both light and dark preferences and reduced motion. Administrators can open Admin → Appearance, preview Original or Aurora in the current browser tab, end the preview, or publish to all visitors of that server instance. Preview is stored in sessionStorage, is not shared with other tabs or users, and does not publish. Each visitor retains their light/dark/system preference. Visitors fetch the published setting at startup and every 30 seconds; a network failure preserves the current selection.

Publishing requires an admin or super-admin session, origin and CSRF checks. Moderators cannot publish. Changes to this instance-local setting are not currently written to the Supabase audit log. Browser preview is client-side only and is not an authorization boundary.

## Storage and isolation

Set `DEVUTILS_THEME_FILE` to an absolute path in a directory writable by the service account. Do not put it in the application checkout, deploy/rsync tree, or a shared directory used by staging and production. Use distinct files **and directories** for staging and production. Ensure only trusted service users can write these directories. The server creates the file on the first publish and replaces it atomically; missing file or unset variable means Original. An unset variable disables publishing; storage read/write errors are reported rather than silently reporting success. Back up the file if its setting needs to survive a host migration. Multiple replicas of the same site need a shared durable filesystem or a different configuration mechanism; this implementation is intended for one server instance per site. No Supabase migration is required.

Configure the variable with a systemd override for the appropriate service; do not edit the shared environment file used by both services. Confirm the effective service user, directory ownership, and service port before restarting. A staging override does not configure production. Never copy the setting file during deployment.

## Verification

Run `npm run test:site-theme`, `npm run test:server`, `npm run test:favorites`, `npx tsx scripts/verify.ts`, `npx tsc --noEmit`, and `npm run build`. Before production, visually test on staging in both light and dark modes, on desktop and mobile, with reduced motion enabled; check private preview, publish, rollback, an unauthenticated visitor, non-admin denial, persistence across restart, and isolation from production. Browser/session integration with the actual staging origin and live Supabase was not verified in this checkout.
