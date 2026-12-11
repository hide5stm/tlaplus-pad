# TLA+ Studio sandbox runtime.
# Only the JDK lives in the image; the tla2tools.jar and the workspace are
# bind-mounted read-only / read-write respectively at run time.
FROM eclipse-temurin:17-jre-alpine

ENV LANG=C.UTF-8 \
    LC_ALL=C.UTF-8 \
    HOME=/tmp \
    TMPDIR=/tmp

WORKDIR /work

# Run as an unprivileged user (the UID/GID are provided by `docker run --user`).
ENTRYPOINT ["java"]
