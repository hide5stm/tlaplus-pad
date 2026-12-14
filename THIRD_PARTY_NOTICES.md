# Third-party notices

TLA+ Pad itself is licensed under the MIT License (see `LICENSE`).
The following third-party components are used by TLA+ Pad. This repository
does not bundle the TLA+ Tools jar; it is downloaded from the official release
by `scripts/fetch-tla2tools.sh`.

## TLA+ Tools (tla2tools.jar)

- Component: TLA+ Tools 2.0 (release v1.8.0)
- Copyright: HP Corporation, Microsoft Corporation, Linux Foundation
- License: MIT (`licenses/tla2tools-MIT.txt`)
- Source: https://github.com/tlaplus/tlaplus
- Distribution: https://github.com/tlaplus/tlaplus/releases/tag/v1.8.0
- SHA-256 (accepted assets):
  - `60f4f0a3d591b159868005c3a00c76859b4cd709a8a7817a414b6e9380f0875f` (2026-12-12 build)
  - `a44d1d017b5f3c3c3e55434793e4ab35e740d08f3da2327b4733a184f90ed8b6` (2026-12-13 build)
- Use: downloaded at setup time, mounted read-only into the TLC sandbox

TLA+ Pad is an independent project and is not affiliated with or endorsed by
the TLA+ Foundation or the official TLA+ Tools project.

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

The images are pulled from their official registries when building/running.

## npm dependencies

See `THIRD_PARTY_NPM.md` for the generated list of npm packages, versions and
license identifiers. Full license texts are shipped inside each npm package.

## Emacs key bindings

The Emacs key bindings are an independent implementation using CodeMirror 6
public APIs. No GNU Emacs source code is included. See
`packages/emacs-codemirror/LICENSE`.
