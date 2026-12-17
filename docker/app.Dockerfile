# TLA+ Pad application image: Node API + built frontend.
# TLC itself runs in the separate tlaplus-pad-jre:17 image via the Docker socket.

FROM docker.io/library/node:22-alpine@sha256:2dcba0c1231f6aeb65339ab6c76a46f4c1e5f697de5a48243abdcbf50edbc498 AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages ./packages
COPY examples ./examples
COPY web ./web
COPY shared ./shared
COPY scripts ./scripts
RUN npm ci
RUN npm run licenses:collect
RUN npm run build

FROM docker.io/library/node:22-alpine@sha256:2dcba0c1231f6aeb65339ab6c76a46f4c1e5f697de5a48243abdcbf50edbc498
RUN apk add --no-cache docker-cli unzip
LABEL org.opencontainers.image.title="TLA+ Pad"
LABEL org.opencontainers.image.description="TLA+ Pad API and web UI"

WORKDIR /app

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8787 \
    PAD_RUNTIME_DIR=/app/runtime

COPY package.json package-lock.json ./
COPY packages ./packages
RUN npm ci --omit=dev && npm cache clean --force

COPY server ./server
COPY shared ./shared
COPY --from=build /app/web/dist ./web/dist
COPY LICENSE THIRD_PARTY_NOTICES.md THIRD_PARTY_NPM.md ./
COPY licenses ./licenses
COPY --from=build /app/licenses/npm ./licenses/npm

USER node
EXPOSE 8787
CMD ["node", "server/index.mjs"]
