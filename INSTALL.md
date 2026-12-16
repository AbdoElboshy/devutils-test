# Install and validate DevUtils

Use Node 22 and npm (the staging server has Node 22.23.3 and npm 10.9.9).
From a clean checkout, run:

```bash
npm ci                         # install the lockfile exactly
npm audit                      # check currently published advisories
npm run test:site-theme        # instance-local theme storage
npm run test:server            # gateway helper tests; no live database
npm run test:favorites         # favorite request/cache regression tests
npx tsx scripts/verify.ts      # tool and platform verification suite
npx tsc --noEmit               # TypeScript check
npm run build                  # single-file frontend and server operations
npx tsx scripts/generate-registry.ts  # gateway's generated base registry
```

`npm run dev` starts the Vite frontend; it proxies `/api` and runtime config to
the gateway at port 3000 by default. The gateway itself requires real server-side
configuration and a built `dist/index.html` and registry. See `.env.example` for
the actual variables, `docs/backend-setup.md` for backend setup and
`DEPLOYMENT.md` for the existing server process. Do not use production secrets or
data for destructive local testing. The repository has no configured lint script.

Real authentication, email callbacks, Supabase RLS, admin authorization and
migration tests require an appropriately isolated provider and must be checked
separately. The helper test suite is not a substitute for those integration tests.
