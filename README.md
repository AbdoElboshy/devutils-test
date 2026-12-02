# devutils-test

[![CI](https://github.com/AbdoElboshy/devutils-test/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/AbdoElboshy/devutils-test/actions/workflows/ci.yml)

DevUtils is a local-first collection of developer, operations and data tools.
The frontend uses React, TypeScript, Vite and Tailwind. A Node/Express gateway
handles account sessions, the public API, and privileged admin requests; Supabase
provides authentication and PostgreSQL. Most individual tools run locally in the
browser; network tools are identified in the UI.

- [Installation and verification](INSTALL.md)
- [Deployment and rollback](DEPLOYMENT.md)
- [Tool registration and management](docs/TOOLS_MANAGEMENT.md)
- [Theme administration and storage](docs/SITE_THEME.md)
- [Implementation report](docs/IMPLEMENTATION_REPORT.md)

Production sessions are managed by the gateway using HttpOnly cookies, origin
checks and CSRF protection; clients do not store Supabase session tokens.
Configuration is described in `.env.example`. Database changes use the existing
Supabase migrations under `supabase/migrations`; check actual migration history
before applying any. Never put production credentials in the repository.
