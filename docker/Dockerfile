# TLA+ Pad sandbox runtime.
# Only the JDK lives in the image; the tla2tools.jar and the workspace are
# bind-mounted read-only / read-write respectively at run time.
FROM docker.io/library/eclipse-temurin:17-jre-alpine@sha256:2b4113ae80e31f103b284dd3bc3e008add670cf8555417b5b289fa1128f2f0a3

# OpenBSD netcat is used only to bridge the TLC debugger's loopback TCP port
# to a Unix socket in /work (containers run with --network none).
RUN apk add --no-cache netcat-openbsd

ENV LANG=C.UTF-8 \
    LC_ALL=C.UTF-8 \
    HOME=/tmp \
    TMPDIR=/tmp

LABEL org.opencontainers.image.title="TLA+ Pad sandbox"
LABEL org.opencontainers.image.description="JRE sandbox used for TLC / SANY / pcal.trans"

WORKDIR /work

# Run as an unprivileged user (the UID/GID are provided by `docker run --user`).
ENTRYPOINT ["java"]
