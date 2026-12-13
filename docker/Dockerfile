# TLA+ Pad sandbox runtime.
# Only the JDK lives in the image; the tla2tools.jar and the workspace are
# bind-mounted read-only / read-write respectively at run time.
FROM eclipse-temurin:25-jre-alpine@sha256:69c2a26e9894016e274c880fa542956d005b3755f84db765145185e87405bd89

ENV LANG=C.UTF-8 \
    LC_ALL=C.UTF-8 \
    HOME=/tmp \
    TMPDIR=/tmp

LABEL org.opencontainers.image.title="TLA+ Pad sandbox"
LABEL org.opencontainers.image.description="JRE sandbox used for TLC / SANY / pcal.trans"

WORKDIR /work

# Run as an unprivileged user (the UID/GID are provided by `docker run --user`).
ENTRYPOINT ["java"]
