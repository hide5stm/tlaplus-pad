# TLA+ Pad application image: Node API + built frontend.
# TLC itself runs in the separate tlaplus-pad-jre:17 image via the Docker socket.

FROM node:26-alpine@sha256:86e5f875d14818ce8131f24a3e8936c20694140045b8f03b645e60534852424e AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages ./packages
COPY web ./web
RUN npm ci
RUN npm run build

FROM node:26-alpine@sha256:86e5f875d14818ce8131f24a3e8936c20694140045b8f03b645e60534852424e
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
COPY --from=build /app/web/dist ./web/dist

USER node
EXPOSE 8787
CMD ["node", "server/index.mjs"]
