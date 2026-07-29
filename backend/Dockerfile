# Deployable JVM image for bookshelf-server (Quarkus fast-jar).
#
#   Build context is `backend/` (the Gradle root), NOT the repo root:
#     docker build -t starter/bookshelf-server:dev -f backend/Dockerfile backend/
#
# Why a Dockerfile when `quarkus-container-image-jib` is already wired in (backend/build.gradle)?
# jib needs a JDK + the Gradle build on the *host*; this file needs only a Docker daemon, which is
# what a CI runner and a `git clone && docker build` newcomer actually have. Both paths ship the
# same runtime base (registry.access.redhat.com/ubi9/openjdk-21-runtime) on purpose — one runtime
# surface to patch, not two.
#
# NOT covered here (deliberate): the native-image container path. `application.properties` already
# pins the Mandrel builder + `ubi9-quarkus-micro-image` base, and the `native-ci` workflow exercises
# it. A native Dockerfile is a separate stage pair (mandrel builder -> micro image) and a separate
# decision — candidate, not a gap.

# ── Stage 1: build ───────────────────────────────────────────────────────────
# Gradle preinstalled on JDK 21 (the toolchain in build.gradle requires 21 and will not silently
# downgrade). We use the image's `gradle`, not `./gradlew`: the wrapper re-downloads the ~130MB
# distribution on every cold build, and a truncated download fails the checksum and the build with
# it (observed once here). STANDING RULE: this tag must track `gradle/wrapper/gradle-wrapper.properties`
# — bump both together, or the image builds with a different Gradle than every host and CI job.
FROM gradle:9.6.0-jdk21 AS build
WORKDIR /src

# Dependency layer: copy only the build definitions first, resolve, and let Docker cache the
# result. Source edits (the common case) then rebuild without re-resolving the Quarkus platform.
# `dependencies` is a read-only task — it cannot produce a stale artifact.
COPY gradle.properties settings.gradle build.gradle ./
COPY bookshelf-api/build.gradle bookshelf-api/
COPY bookshelf-server/build.gradle bookshelf-server/
COPY fitness-tests/build.gradle fitness-tests/
COPY ts-gen/build.gradle ts-gen/
RUN --mount=type=cache,target=/home/gradle/.gradle,uid=1000 \
    gradle --no-daemon -q :bookshelf-server:dependencies --configuration runtimeClasspath > /dev/null

COPY . .
# `-x test`: @QuarkusTest talks to a real Postgres (docker-compose, host :5435) which does not
# exist inside a build container. Tests are the `backend-ci` job's responsibility, not the image's;
# an image build that silently ran zero tests while *looking* like it gated them is worse than one
# that says so. Output: bookshelf-server/build/quarkus-app/ (fast-jar layout).
RUN --mount=type=cache,target=/home/gradle/.gradle,uid=1000 \
    gradle --no-daemon :bookshelf-server:quarkusBuild -x test

# ── Stage 2: runtime ─────────────────────────────────────────────────────────
# Same base as `quarkus.jib.base-jvm-image` in backend/build.gradle. Ships a JRE only (no javac,
# no build tooling) and defaults to the non-root uid 185.
FROM registry.access.redhat.com/ubi9/openjdk-21-runtime:1.21
WORKDIR /deployments

# Quarkus fast-jar layers, ordered least- to most-frequently-changed so the ~100MB dependency
# layer survives an application-code edit. Order matters; do not collapse into one COPY.
COPY --from=build --chown=185:0 /src/bookshelf-server/build/quarkus-app/lib/     ./lib/
COPY --from=build --chown=185:0 /src/bookshelf-server/build/quarkus-app/*.jar    ./
COPY --from=build --chown=185:0 /src/bookshelf-server/build/quarkus-app/app/     ./app/
COPY --from=build --chown=185:0 /src/bookshelf-server/build/quarkus-app/quarkus/ ./quarkus/

# Non-root. The base image already defaults to uid 185 (group 0); stated explicitly because the
# k8s Deployment asserts `runAsNonRoot: true` + `runAsUser: 185` and the two must not drift.
USER 185

# 8080 = krpc HTTP gateway (agent/MCP); 50051 = krpc gRPC; 8081 = Quarkus HTTP, which here carries
# only /q/health/* for the k8s probes. The 8080/8081 split is not cosmetic — see the "HTTP port
# split" block in application.properties.
EXPOSE 8080 8081 50051

# No JVM heap flags: JDK 21 reads the cgroup limit and sizes the heap from the container's memory
# limit. Tune per-environment with JAVA_TOOL_OPTIONS (the JVM picks it up with no shell wrapper,
# which is why this stays an exec-form ENTRYPOINT — PID 1 is the JVM, so SIGTERM reaches it and
# Quarkus shuts down gracefully).
ENTRYPOINT ["java", "-jar", "/deployments/quarkus-run.jar"]
