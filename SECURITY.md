# Security policy

## Scope

TLA+ Pad is designed for **local, single-user operation**. It is not intended
to be exposed directly to the Internet.

- The API binds to `127.0.0.1` by default.
- The Docker Compose setup publishes the app on `127.0.0.1:8787` only.
- There is intentionally no built-in authentication. Use an SSH tunnel,
  Tailscale, or an authenticated reverse proxy if you need remote access.

## Sandbox

TLC / SANY / pcal.trans run in the `tlaplus-pad-jre:17` container with:

- no network, read-only root filesystem
- read-only jar, writable workspace only
- unprivileged user, dropped capabilities, no-new-privileges
- memory / CPU / PID limits
- timeout and disk-usage watchdog

The Docker socket is required when running Pad in Docker so it can start
per-run TLC containers. Mounting the Docker socket gives the Pad container
host-level Docker control. Only run it in an environment you trust.

## Reporting

Please report vulnerabilities through GitHub Security Advisories for
`hide5stm/tlaplus-pad` (once the repository is public again), or contact the
maintainer privately. Do not open a public issue with exploit details.

## Supported versions

Security fixes are applied to the latest released version.
