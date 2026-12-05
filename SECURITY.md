# Security policy

This application is an anonymous, public pairwise voting service. Public quote text and published results are intentionally visible; session signing keys, database files, origin configuration, and administrative access are not public.

## Reporting a security concern

Report privately to the repository maintainers with the affected version, affected component, expected security boundary and a concise description of the issue. Do not include live secrets, private quote data or destructive tests. Allow time for a fix before public disclosure.

## Deployment responsibilities

- Use the currently supported Node 24 LTS release, the locked dependencies and TLS.
- Set a random 32+ character session signing key and a canonical public origin. Rotate leaked or previously reused example secrets.
- Restrict the quote source to a trusted endpoint and only publish quotes that are approved for public display.
- Keep the SQLite file and backups private. Deploy one writer to a persistent volume, regularly back up and verify restore readiness.
- Apply authenticated voting or an ingress rate limit if election-style integrity or abuse resistance is required. The current model is anonymous by design, not one-person-one-vote.
- Keep dependencies current and run `npm audit` and `npm run validate` before deploying.
