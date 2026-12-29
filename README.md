# EduBridge Myanmar

EduBridge Myanmar is a final-year project for course delivery, personalized discovery and offline student learning. This repository contains the development foundation. The apps currently expose starter screens and service health checks.

## Run on a client machine with Docker

Install and start Docker Desktop, or Docker Engine with Compose v2.20 or newer. Unzip or copy this project to the client machine. Place the private mail configuration file named `.env` beside `compose.yaml` on each client machine. Obtain it from the deployment owner over a secure channel. Then run from that folder:

```sh
docker compose up --build --wait
```

The first launch needs internet access to download images and dependencies. Docker builds the web app, API and recommendation service, creates the database and private media bucket, generates credentials, and applies database migrations. Docker provides all application runtimes.

Open [EduBridge](http://localhost:3000) in the browser on that machine. Register a student account and check the email address you registered for its verification code. Verification, password reset and instructor invitation messages use the configured SMTP account. The [API documentation](http://localhost:3001/api/v1/docs) and [recommendation service health check](http://localhost:8000/health) are also available locally. Keep ports 3000, 3001, 8000 and 9000 free. The Android app runs separately on a device or emulator.

For the deployment owner, the private `.env` contains only `AUTH_SMTP_URL` and `AUTH_MAIL_FROM`. For Gmail, use `smtps://YOUR_EMAIL_URL_ENCODED:YOUR_APP_PASSWORD@smtp.gmail.com:465` and `EduBridge <your-address@gmail.com>`. Percent-encode reserved characters in the credentials. The app password is accessible to administrators of each machine that runs the API. After changing it, run `docker compose up -d --wait` to apply it.

To create the first administrator, run the following and enter the requested email, name and password:

```sh
docker compose exec api sh /admin.sh
```

Stop with `docker compose down` and start again with `docker compose up --wait`. Docker volumes preserve accounts, courses, uploads and generated credentials between runs. Adding `-v` to the down command deletes those volumes. To diagnose a startup failure, run `docker compose ps -a` and `docker compose logs`.

## Web app manuals

- [User manual for students](docs/user-manual.md)
- [Administrator manual](docs/admin-manual.md)
- [Instructor manual](docs/instructor-manual.md)

## Repository layout

| Path                          | Responsibility                                        |
| ----------------------------- | ----------------------------------------------------- |
| `apps/web`                    | Next.js and TypeScript web app                        |
| `apps/mobile`                 | Expo and React Native Android student app             |
| `apps/api`                    | NestJS REST API, Prisma schema and PostgreSQL adapter |
| `apps/recommendation-service` | Python, FastAPI and scikit-learn environment          |
| `packages/shared-types`       | Shared TypeScript contracts                           |
| `packages/shared-validation`  | Shared Zod schemas                                    |
| `infrastructure/docker`       | Local PostgreSQL and Redis configuration              |
| `docs`                        | Requirements, architecture, ERD and roadmap           |

## Prerequisites for development outside Docker

- Node.js 22.13 or later in the 22.x line and pnpm 10.33.0. The tested Node release is in `.node-version`. Use `corepack enable` if pnpm is unavailable.
- Python 3.12–3.14, with virtual environments and pip.
- Docker Engine and Docker Compose v2 for PostgreSQL and Redis.
- An Android emulator or a device with an Expo Go release compatible with SDK 55 for interactive mobile testing. [Expo SDK compatibility](https://docs.expo.dev/versions/v55.0.0/)

## Install

From the repository root:

```sh
pnpm install --frozen-lockfile
python3 -m venv apps/recommendation-service/.venv
apps/recommendation-service/.venv/bin/python -m pip install -e 'apps/recommendation-service[dev]'
```

The shell examples use Unix virtual environment paths. On Windows, use the corresponding `.venv\Scripts\python.exe` path. Prisma may download its schema engine on first use. The workspace permits install scripts for Prisma and esbuild.

## Environment and local infrastructure

```sh
cp infrastructure/docker/.env.example infrastructure/docker/.env
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
cp apps/mobile/.env.example apps/mobile/.env
cp apps/recommendation-service/.env.example apps/recommendation-service/.env
```

Set `POSTGRES_PASSWORD` in `infrastructure/docker/.env` to a local secret. In `apps/api/.env`, uncomment `DATABASE_URL` and replace the placeholder with the same password. Percent-encode reserved URL characters in the API URL. Keep its host, port, database and user aligned with Compose. If host port 5432 or 6379 is occupied, set an available `POSTGRES_PORT` or `REDIS_PORT` in the Compose env file and update the corresponding API URL.

```sh
pnpm infra:config
pnpm infra:up
pnpm db:validate
pnpm db:migrate:deploy
pnpm db:generate
```

Compose binds both services to loopback. Redis runs without authentication for local development. Use authenticated, private infrastructure for deployments. `pnpm infra:down` stops the services and retains the PostgreSQL volume.

Web and mobile can start independently. The API liveness endpoint also works without PostgreSQL or Redis. Client API URL examples are reserved for feature implementation. Any variable prefixed `EXPO_PUBLIC_` or `NEXT_PUBLIC_` is public. Only local env examples belong in Git.

## Run locally

| App     | Command                                                                                | Default                 |
| ------- | -------------------------------------------------------------------------------------- | ----------------------- |
| Web     | `pnpm dev:web`                                                                         | `http://localhost:3000` |
| NestJS  | `pnpm dev:api`                                                                         | `http://127.0.0.1:3001` |
| Android | `pnpm dev:mobile`                                                                      | Expo Metro server       |
| FastAPI | From `apps/recommendation-service`, run `.venv/bin/edubridge-recommendations --reload` | `http://127.0.0.1:8000` |

`pnpm dev` starts web and API together. Restart those apps after changing shared packages to rebuild their outputs. For Android, press **a** in Expo CLI to open an emulator or use the QR code on a compatible device. If a future mobile feature calls the API, set the API `HOST` to an interface reachable by the emulator or device, then use `10.0.2.2` on the Android emulator or the host LAN address on a device.

### API, health and logs

Swagger UI is available at `http://127.0.0.1:3001/api/v1/docs`, with the OpenAPI document at `/api/v1/docs-json`. Versioned endpoints return successful payloads under `data` and failures under `error`, with a `requestId` that matches the `X-Request-Id` response header.

```sh
curl -fsS http://localhost:3000/api/health
curl -fsS http://127.0.0.1:3001/api/v1/health
curl -fsS http://127.0.0.1:3001/api/v1/health/ready
curl -fsS http://127.0.0.1:8000/health
```

NestJS readiness probes PostgreSQL and Redis. PostgreSQL unavailable or unconfigured returns HTTP 503. Redis unavailable with PostgreSQL healthy returns HTTP 200 with a degraded status because Redis is optional for core learning. Health responses omit connection details. The existing `/health` and `/health/ready` routes retain their infrastructure probe format.

Set `LOG_FORMAT=json` for structured NestJS logs. Each HTTP request logs its request ID, method, route when matched, response status and duration. Next.js logs to its server console. Expo exposes Metro and device logs. FastAPI runs with Uvicorn startup and access logs, configurable through `RECOMMENDATION_LOG_LEVEL`.

### Web application

Copy `apps/web/.env.example` to `apps/web/.env.local`. Set `API_BASE_URL` to the backend origin or versioned base URL and `WEB_ORIGIN` to the exact browser origin. For the default local ports, run `pnpm dev` and open `http://localhost:3000`.

The public website includes the homepage, catalog, course details, and About page. Students register at `/register`, and all roles sign in at `/login`. The role workspaces live under `/student`, `/instructor`, and `/admin`. The backend determines the account's role and permissions.

The Next.js server maps browser requests under `/api/platform` to explicitly allowed backend routes under `/api/v1`. It stores access and refresh tokens in HttpOnly cookies and uses HTTPS-only cookies when the web origin is HTTPS. Keep `API_BASE_URL` server-side. Configure `WEB_ORIGIN` with the public HTTPS origin in production so the server can check the origin of browser writes. The Swagger UI remains on the backend at `/api/v1/docs`. The web production build uses Next.js with Webpack.

Catalog and workspace lists use backend data. The notification dropdown shows an unavailable state until a backend feed exists. Student registration and recovery require the backend SMTP settings below.

<details>
<summary>Homepage photograph</summary>

The built-in image generation tool produced `apps/web/public/images/learning-at-home.jpg` from this brief.

> Use case: photorealistic-natural. Asset type: landscape hero photograph for a modern education platform for Myanmar. A young adult Myanmar woman with dark hair in a loose bun and a muted forest-green sweater at a light wood desk, looking at her open laptop with a relaxed natural smile, taking notes on a notebook. Authentic Yangon home study corner with broad side window, soft afternoon sunlight, muted cream plaster, leafy houseplant and simple wood textures. Premium candid editorial photography, subtle warm film tones and natural skin, chest-up medium wide composition with the subject centered slightly to the right, laptop and hands visible, room around subject for a 5:4 landscape crop. Quiet and optimistic. No text, logos, badges, or watermark.

</details>

### Student web application

Sign in as a verified student and open `/student`. Browse and enroll from `/courses`, then use My Courses to open the course workspace. The workspace includes lessons, saved video positions, quizzes, and assignment submissions. The dashboard summarizes recent learning activity and quiz scores.

The course catalog supports search, category filters, and skill level filters.

Each student gets one timed attempt per quiz. Submission or expiry closes the attempt permanently. Quiz drafts stay in the browser for the signed-in student and attempt. The API controls quiz timers and grades, and supplies explanations after submission. Assignment PDFs are limited to 15 MiB and use the configured private object store. Quiz and assignment grades appear in Notifications. Students can claim a certificate once they have completed every lesson, passed every required quiz and submitted every assignment. Assignment grades are not required.

### Instructor and administrator dashboards

Instructors start at `/instructor`. Create a draft, add its curriculum and assessments, and submit it for approval. After approval, publish from the course workspace. The Enrollments and Analytics tabs show course performance. The Assignments and Quizzes tabs include grading for submitted work and written quiz answers.

Administrators start at `/admin`. The sidebar includes user and instructor management, course approval and visibility controls, categories, and reports. Instructor invitations use the configured email relay. Signed course resources use the private object store, while uploaded course thumbnails are resized and stored in PostgreSQL. Existing HTTPS thumbnails remain supported.

Signed-in students and instructors can report a published course from its detail page. They can also report individual lesson previews, and enrolled students can report private lessons. In Reported content, administrators can reply to the reporter through Notifications or resolve privately. Course visibility is managed separately in Course moderation. Analytics count active users by device activity in the last 30 days and group daily enrollment and lesson completions in UTC.

Apply the management migration with `pnpm db:migrate:deploy`. The added management endpoints are documented in Swagger at `/api/v1/docs`.

### Authentication setup

Apply the database migrations to seed the `STUDENT`, `INSTRUCTOR` and `ADMIN` permissions. Set `AUTH_JWT_SECRET` and `REDIS_URL` for authentication, and set `AUTH_SMTP_URL` and `AUTH_MAIL_FROM` for account email. Configure the SMTP relay to accept the sender over TLS. When deploying behind a reverse proxy, set `AUTH_TRUST_PROXY_IPS` to the ingress IPs that replace client-supplied forwarding headers.

Supply `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_NAME` and `BOOTSTRAP_ADMIN_PASSWORD` through the deployment environment, then run `pnpm --filter @edubridge/api auth:bootstrap-admin` once. This creates the initial verified administrator. The command refuses to create another administrator if one already exists.

All routes below are under `/api/v1`.

| Flow                          | Routes                                                                                                                                                                                                        |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Student onboarding            | `POST /auth/register` emails a code. Submit it with the registration password to `POST /auth/verify-email`.                                                                                                   |
| Instructor onboarding         | An administrator provisions the account at `POST /admin/users/instructors`. The instructor submits the emailed code and a new password to `POST /auth/accept-invitation`.                                     |
| Email and password recovery   | `POST /auth/resend-verification` replaces an unused verification or invitation code. `POST /auth/forgot-password` requests a reset code and `POST /auth/reset-password` consumes it and revokes all sessions. |
| Session lifecycle             | `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`. Reuse of a rotated refresh token revokes that session. Clients must serialize refresh requests.                                                |
| Profile and device management | `GET/PATCH /me`, `GET /me/sessions`, `GET /me/devices`, and `DELETE /me/sessions/{id}` or `DELETE /me/devices/{id}`.                                                                                          |
| Account administration        | `GET /admin/users` and `PATCH /admin/users/{id}/status`. Status changes require a reason and are audited.                                                                                                     |

Use a stable installation UUID for each browser or mobile installation. Send the access JWT as `Authorization: Bearer <token>`. Web clients can set `transport` to `cookie` at login and use credentialed HTTPS requests from `AUTH_WEB_ORIGIN` with a same-site API. Mobile clients receive the refresh token in the response and store it in SecureStore. The identity migration revokes pre-existing sessions without a device and requires existing accounts to verify their email.

### Course and learning content APIs

All paths are under `/api/v1`. Swagger lists the complete routes and request fields.

| Area           | Routes and behavior                                                                                                                                                                                                                                    |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Public catalog | `GET /courses` accepts `search`, `category` and `topic` slugs, `level`, `limit`, and `cursor` from the previous response's `nextCursor`. `GET /courses/{courseId}` returns the public outline. `GET /categories` and `GET /topics` list filter values. |
| Authoring      | Create, update, submit, publish, unpublish, and archive under `/instructor/courses`. Section and lesson reorder requests send every sibling ID in the desired order. Individual lesson routes return content and resources.                            |
| Administration | `/admin/courses` lists the review queue and supports approval, rejection, hiding, and restoration with audited reasons. Admins manage categories under `/admin/categories`.                                                                            |
| Enrollment     | `POST /courses/{courseId}/enrollment` is idempotent. `GET /me/enrollments` and `GET /courses/{courseId}/enrollment` report lesson completion. Record completion with `PUT /courses/{courseId}/lessons/{lessonId}/completion`.                          |
| Delivery       | Published previews use `/courses/{courseId}/previews/{lessonId}`. Other published lessons and their downloads require enrollment. Instructors can read their own drafts and administrators can access lessons for review.                              |

A course requires administrator approval before its first publication. The curriculum freezes at first publication. Unpublishing, moderation, and archiving block new learner access and retain enrollment and completion history.

#### Private media storage

Set `S3_BUCKET` and `S3_REGION`. Set `S3_ENDPOINT` for a custom provider and supply its credentials if it does not use the AWS credential chain. Use a private bucket with GET, PUT, and DELETE permissions scoped to `course-assets/`. The endpoint must be reachable by download clients. Configure the bucket's CORS policy for browser delivery if the application uses a different origin.

Instructors upload raw bytes to `POST /uploads?fileName=example.pdf` with a supported Content-Type and a known Content-Length. Limits are 300 MiB for MP4, WebM, or MOV, 15 MiB for PDF, and 256 KiB for WebVTT. For video uploads, the API detects the format from the file header and stores the original bytes with the detected type. Playback depends on the browser and codecs. The API stages each file locally, validates its type and size, and stores a SHA-256 checksum with the media metadata. Each lesson accepts one attached file. Detach the existing resource before attaching a replacement. Authorized download requests return a signed URL valid for 60 seconds. A grant issued before a visibility change remains valid until it expires.

### Progress and assessment APIs

All paths are under `/api/v1`. Open `/api/v1/docs` for request DTOs and the complete route list.

| Area                  | Routes and behavior                                                                                                                                                                                                                                                                                                            |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Lesson progress       | `GET/PUT /courses/{courseId}/lessons/{lessonId}/progress` reads or records activity. Send `expectedRevision` from the last read, or `0` for a new lesson. A video with `durationSeconds` accepts playback positions from zero through its duration. `GET /courses/{courseId}/resume` returns the last active lesson.           |
| Completion            | `PUT /courses/{courseId}/lessons/{lessonId}/completion` preserves the first completion timestamp. Enrollment details calculate completion from completed lessons divided by all lessons in the course.                                                                                                                         |
| Quiz authoring        | `/instructor/courses/{courseId}/quizzes` accepts full quiz definitions for a course or an optional lesson. Supported kinds are `SINGLE`, `MULTIPLE`, `TRUE_FALSE`, and `SHORT_ANSWER`. True/false options use the labels `True` and `False`.                                                                                   |
| Quiz attempts         | `POST /courses/{courseId}/quizzes/{quizId}/attempts` starts the only allowed attempt. Reuse the same `attemptKey` to resume its question and option order. Submit to `PUT .../attempts/{attemptId}/submission` before `expiresAt`. An unchanged retry returns the persisted result.                                                     |
| Quiz grading          | Objective questions are scored on the server. Multiple-answer questions require the exact correct option set. Instructors submit one correct/incorrect decision per pending short answer at `PUT /instructor/courses/{courseId}/quizzes/{quizId}/attempts/{attemptId}/grade`. Explanations are available on submitted results. |
| Assignment authoring  | Use `/instructor/courses/{courseId}/assignments` to set accepted formats. Each student can submit once per assignment. Assignments have no deadline. Quiz and assignment definitions follow the course review and publication freeze.                                                                                   |
| Assignment submission | Send `expectedRevision: 0` and text or one PDF asset to `PUT /courses/{courseId}/assignments/{assignmentId}/submission`. For a file, first upload raw PDF bytes with a known Content-Length to `POST .../{assignmentId}/uploads?fileName=work.pdf`. The returned asset is scoped to the assignment and uploader.                                         |
| Assignment grading    | Instructors list submissions and publish a grade with feedback under `/instructor/courses/{courseId}/assignments/{assignmentId}/submissions`. Grades require the expected submission revision.                                                                                                                |
| Analytics             | `GET /me/courses/{courseId}/analytics`, `GET /me/analytics/topics`, `GET /instructor/courses/{courseId}/analytics`, and `GET /admin/analytics/learning` expose role-scoped counts, completion, learning time, and best graded quiz averages.                                                                                   |

Record activity periodically while a lesson is active. Learning time is estimated from server-timed heartbeats, with at most 30 seconds credited per update and no credit after more than 60 seconds of inactivity. Topic reports group activity by the course's topic tags, so a course with several tags contributes to each tag. A published video with missing duration can be given `durationSeconds` once through a duration-only instructor lesson patch.

## Verify changes

```sh
pnpm build
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test

cd apps/recommendation-service
.venv/bin/python -m build --wheel --no-isolation
.venv/bin/python -m ruff check .
.venv/bin/python -m pytest
```

The workspace build compiles shared packages, builds Next.js and NestJS, and exports an Android bundle with Expo. The Android export checks JavaScript bundling and does not require an emulator. Tests exercise the API over HTTP, the web and FastAPI health handlers, the shared validation schema, and Expo configuration.

Set `TEST_DATABASE_URL` to a disposable PostgreSQL database with the migrations applied to include the database integration tests in `pnpm test`. Set `TEST_REDIS_URL` to a running Redis instance to verify the healthy Redis readiness response. Set `TEST_AUTH_DATABASE_URL` to a separate migrated disposable database with no administrator to run the authentication integration suite. That suite captures email codes in a test mailer. Set `TEST_COURSE_DATABASE_URL` to a migrated disposable database to test course authoring and delivery. The course suite uses a local S3-compatible HTTP fixture. Set `TEST_LEARNING_DATABASE_URL` to a migrated disposable database to run the progress and assessment integration suite.

## Troubleshooting local startup

- If Docker cannot read an image layer, validate the Compose file with `pnpm infra:config` and check the Docker host's free space and engine logs. The API can also use existing local PostgreSQL and Redis instances through `DATABASE_URL` and `REDIS_URL`.
- If no Android device is connected and the emulator cannot start, check host storage. Android Emulator requires at least 5 GB free at startup. [Android Emulator troubleshooting](https://developer.android.com/studio/run/emulator-troubleshooting)

## Production commands and database lifecycle

After `pnpm build`, use `pnpm start:web` and `pnpm start:api` with deployment environment variables. Install the Python wheel built under `apps/recommendation-service/dist` into the target environment, then run `edubridge-recommendations` without `--reload`. Configure the API and FastAPI bind addresses for the deployment network. Place web and API behind HTTPS and keep FastAPI private. The Expo output in `apps/mobile/dist` is a bundle export. Packaging an installable release requires an Android or EAS build and signing configuration.

The Prisma schema is the approved design draft. Generation, validation and migration commands are wired. PostgreSQL readiness checks connectivity with `SELECT 1`. Prisma 7 uses the PostgreSQL driver adapter for API connections and `prisma.config.ts` for CLI connections. [Prisma PostgreSQL configuration](https://www.prisma.io/docs/orm/v7/core-concepts/supported-databases/postgresql) Reconcile the earlier migration history and add the SQL-only invariants before applying an initial migration. Then use `pnpm db:migrate:dev` against a disposable development database and `pnpm db:migrate:deploy` to apply reviewed migrations in deployment.

See [requirements](docs/requirements.md), [system architecture](docs/system-architecture.md), and [database design](docs/database-design.md).
