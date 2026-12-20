# Third-party notices

TLA+ Pad itself is licensed under the MIT License (see `LICENSE`).
The following third-party components are used by TLA+ Pad. This repository
does not bundle the TLA+ Tools jar in Git. It is downloaded by
`scripts/fetch-tla2tools.sh` from a SHA-256-pinned mirror release.

## SPDX License List identifier snapshot

- Component: SPDX License List identifier list (validation metadata only)
- Version: 3.29.0 (releaseDate 2026-09-16T00:00:00Z)
- Source: https://spdx.org/licenses/licenses.json
- Source JSON SHA-256: `001f86240a9eee4fef6fb92911d8daafc3811b24a62859be325d83a8b06de99e`
- License/terms: SPDX License List technical report/documentation license is
  CC-BY-3.0 (https://creativecommons.org/licenses/by/3.0/); see
  https://github.com/spdx/license-list-data and
  https://github.com/spdx/license-list-XML for generated-data terms.
- Use: offline validation of a single SPDX License List identifier in example
  and third-party metadata (`shared/spdx-licenses.js`); no license texts are
  bundled in this snapshot.

## TLA+ Tools (tla2tools.jar)

- Component: TLA+ Tools 2.0 (release v1.8.0)
- Copyright: HP Corporation, Microsoft Corporation, Linux Foundation
- License: MIT (`licenses/tla2tools-MIT.txt`)
- Source: https://github.com/tlaplus/tlaplus
- Upstream release: https://github.com/tlaplus/tlaplus/releases/tag/v1.8.0
- Immutable mirror: https://github.com/hide5stm/tlaplus-pad/releases/tag/tools-tla2tools-v1.8.0-20261213
- Mirror asset: `tla2tools-1.8.0-20261213.jar`
- SHA-256: `a44d1d017b5f3c3c3e55434793e4ab35e740d08f3da2327b4733a184f90ed8b6`
- TLA+ Tools: 2.0 2026-12-13 / TLC build 2026.12.13.190036 / git 5b5eae3
- Use: downloaded at setup time, mounted read-only into the TLC sandbox
- Note: the mirror is a byte-for-byte copy of the official asset; it is not
  stored in this repository's Git history.

TLA+ Pad is an independent project and is not affiliated with or endorsed by
the TLA+ Foundation or the official TLA+ Tools project.

## Apalache (optional container image)

- Component: Apalache v0.63.0
- License: Apache License 2.0 (`licenses/Apache-2.0.txt`)
- Source: https://github.com/apalache-mc/apalache
- Container image: `ghcr.io/apalache-mc/apalache@sha256:b8515bd9200e0824e7cbe55bd0137ec70a4be3a59e3749a5584afa761ffb548b`
- Use: optional symbolic model-checking backend, pulled from the official registry
  with digest pinning; not bundled in this repository
- Note: the image includes a JDK, Z3 and other dependencies under their respective licenses.

## Example models

The textbook-style examples shipped with TLA+ Pad (Counter, Peterson, Dining
Philosophers, Byzantine Generals) are educational models created in this
repository and are distributed under the project's MIT License. They model
classic problems and algorithms; reference bibliographic information is recorded
in `examples/` manifests (and generated into `web/src/learning/examples.generated.js`) and shown in the course modal.

- No textbook prose, figures, or third-party TLA+ source code was intentionally
  copied into these examples. Because an exhaustive similarity audit against
  third-party code has not been performed, their `provenance` metadata is
  conservatively recorded as `unverified`.
- Future third-party examples must keep their own license and attribution and
  must not be described as MIT-licensed project examples. For example, some
  Raft TLA+ specifications are published under CC BY 4.0.
- `third-party` / `adapted` manifests require `author`, `sourceUrl`,
  `sourceRevision`, `modifications` and `attribution` metadata (validated by the
  example generator).
- See `docs/course.md` for the checklist used when adding examples.

## netcat-openbsd (in the TLC sandbox image)

- Component: netcat-openbsd 1.226 (OpenBSD netcat, Debian patchlevel)
- License: BSD-3-Clause
- Source: https://packages.debian.org/sid/netcat-openbsd
- Use: bridges TLC debugger's loopback TCP port to a Unix socket inside the
  `--network none` sandbox image

## Graphviz (via @viz-js/viz)

- Component: Graphviz 16.1.3 (WebAssembly build distributed by @viz-js/viz 3.32.0)
- License: Eclipse Public License 2.0 (`licenses/EPL-2.0.txt`)
- Graphviz source: https://gitlab.com/graphviz/graphviz
- Viz.js wrapper: https://github.com/mdaines/viz-js (MIT)
- Release info: https://github.com/mdaines/viz-js/releases/tag/release-viz-3.32.0
- Use: renders TLC DOT state graphs in the browser

The WASM bundle also contains Expat 2.11.0, which is distributed under the MIT
license (`licenses/Expat-MIT.txt`). The bundle was built with the Emscripten SDK
7.0.4.

`@viz-js/viz` and Graphviz are dependencies of the frontend. Graphviz itself is
not modified. Build output (`web/dist`) is not committed to this repository.

## TLA+ grammar and parser

| Component | License | Source |
|---|---|---|
| tree-sitter-tlaplus | MIT | https://github.com/tlaplus-community/tree-sitter-tlaplus |
| @lumis-sh/wasm-tlaplus | MIT | https://www.npmjs.com/package/@lumis-sh/wasm-tlaplus |
| web-tree-sitter | MIT | https://github.com/tree-sitter/tree-sitter |

## Docker socket proxy

- Component: Tecnativa docker-socket-proxy
- License: Apache-2.0
- Source: https://github.com/Tecnativa/docker-socket-proxy
- Use: restricts the Docker API endpoints exposed to the Pad container

## Docker base images

| Image | License / notes |
|---|---|
| `eclipse-temurin:17-jre-alpine` | Eclipse Temurin binaries (GPLv2 with Classpath Exception), Alpine Linux |
| `node:22-alpine` | Node.js (MIT) and Alpine Linux |
| `apalache-mc/apalache` (optional) | Apalache (Apache-2.0), JDK and Z3 dependencies |

The images are pulled from their official registries when building/running.

## npm dependencies

See `THIRD_PARTY_NPM.md` for the generated list of npm packages, versions and
license identifiers. Full license texts are shipped inside each npm package.

## Emacs key bindings

The Emacs key bindings are an independent implementation using CodeMirror 6
public APIs. No GNU Emacs source code is included. See
`packages/emacs-codemirror/LICENSE`.
