# EduBridge Myanmar system architecture

This design expands the [approved overview](architecture-overview.md). NestJS owns all user-facing APIs and business writes. FastAPI provides internal ranking, with an independently reproducible scikit-learn evaluation path. PostgreSQL holds authoritative state, Redis caches ranking results, and a private object store holds files.

```mermaid
flowchart LR
    Web[Next.js web] -->|HTTPS REST| API[NestJS modular monolith]
    App[Expo React Native Android] -->|HTTPS REST| API
    App --> Local[SQLite and private files]
    API -->|Prisma| DB[(PostgreSQL)]
    API -->|Optional ranking cache| Redis[(Redis)]
    API -->|Internal ranking contract| Ranker[FastAPI and scikit-learn]
    API -->|Verify and authorize objects| Media[(Private object store)]
    Web -->|Scoped signed transfers| Media
    App -->|Scoped signed transfers| Media
```

## Backend module boundaries

| NestJS module | Owns | Exposes and depends on |
| --- | --- | --- |
| Identity | User, Role, Permission, RolePermission, StudentProfile, InstructorProfile, RefreshSession | Exposes authenticated actor, capability checks and account status. Owns session issuance and revocation. |
| Courses | CourseCategory, Topic, CourseTopic, Course, CourseSection, Lesson, LessonResource | Exposes catalog, authoring, publication and visibility. Supplies an authorized lesson context. Publication uses Media and Assessments to validate readiness. |
| Learning | Enrollment, LessonProgress, LessonActivity | Exposes enrollment, completion, playback resume, and enrollment entitlement. Depends on Courses for membership and availability. |
| Assessments | Quiz, Question, AnswerOption, QuizAttempt, QuizResponse, QuizSelection, Assignment, AssignmentSubmission | Exposes question sets, attempt grading, submission workflows and passing-attempt facts. Uses Learning entitlement and Media upload finalization. |
| Certificates | Certificate | Uses Learning and Assessments for eligibility and Courses for visibility. Owns atomic issuance and print-view data. |
| Media | MediaAsset and object-store adapter | Issues upload and download grants after the use-case owner authorizes a resource. Checks object size, type and digest and finalizes metadata. |
| Offline | UserDevice, SyncRecord | Exposes device registration, manifests and bounded completion batches. Uses Identity, Courses, Media and Learning. Receipt and completion share a transaction. |
| Recommendations | StudentTopicPreference, RecommendationRun, LearningRecommendation | Uses course metadata, learner completion and candidate eligibility. Calls FastAPI and Redis through adapters and owns fallback. |
| Analytics | Scoped projections over canonical records | Runs read-only queries for own progress, owned-course analytics and platform totals. |
| Administration | AuditEvent | Orchestrates account and course moderation through Identity and Courses. Writes the state transition and audit entry atomically. |
| Future notifications | Notification | Schema reservation for an eventual inbox. No module implementation, API, scheduler or push delivery in this release. |

Controllers handle HTTP validation, status mapping and actor extraction. Application services own authorization, use-case orchestration and transaction boundaries. Persistence adapters encapsulate Prisma queries. Use narrow query ports for workflows that cross module boundaries. For example, a publication coordinator invokes course, assessment and media validation through read ports before updating Course, and media grants receive a pre-authorized resource context. Keep feature modules from importing each other's controllers or repositories. Shared infrastructure supplies Prisma, request logging and error mapping. Analytics may use reviewed SQL projections for joins across modules.

## REST surface and trust boundaries

Paths below illustrate the versioned contract. Both clients use NestJS as the authority for access, content and learning writes.

| Area | Representative endpoints | Boundary |
| --- | --- | --- |
| Identity | `POST /v1/auth/register`, `/login`, `/refresh`, `/logout` under the same prefix | Rate-limit auth and scope sign-in by active account. Use secure HTTP-only web cookies and CSRF protection. Use mobile access credentials and SecureStore for refresh tokens. |
| Catalog and authoring | `GET /v1/courses`, `GET /v1/courses/{id}`, `POST /v1/instructor/courses/{id}/publish` | Public summaries exclude protected data. Authoring requires course ownership. |
| Learning | `POST /v1/courses/{id}/enrollment`, `GET /v1/me/enrollments`, `PUT /v1/lessons/{id}/completion` | Derive student from session. Completion is naturally idempotent by enrollment/lesson. |
| Assessments | `GET /v1/quizzes/{id}`, `POST /v1/quizzes/{id}/attempts`, `PUT /v1/assignments/{id}/submission`, `PUT /v1/instructor/submissions/{enrollmentId}/{assignmentId}/grade` | Quiz DTOs omit correctness. Use stable attempt keys, upload finalization and expected submission revision. |
| Certificates and analytics | `POST /v1/enrollments/{id}/certificate`, `GET /v1/me/certificates`, scoped dashboard endpoints | Recheck learner ownership or instructor course scope. Administrators get platform aggregates. |
| Recommendations | `PUT /v1/me/topic-preferences`, `GET /v1/me/recommendations` | Use at most five current eligible results with explanations. |
| Offline | `POST /v1/devices`, `GET /v1/lessons/{id}/offline-manifest`, `POST /v1/sync/completions` | Require a bound device and authenticated account. Recheck entitlement before confirming progress. |
| Moderation | `PATCH /v1/admin/users/{id}/status`, `PATCH /v1/admin/courses/{id}/visibility` | Require an admin capability and a reason. Store audit with the change. |

Use HTTPS at the deployment edge, private networking for FastAPI, Redis and PostgreSQL, and scoped expiring URLs for private media. Course uploads are staged in a private temporary file and verified before the API writes them to a generated immutable object key. A successful write lets the API mark the asset READY. Downloads use signed URLs. Keep storage operations outside the database transaction. Verify object readiness and domain eligibility when committing its attachment. Use a cleanup job for expired staging objects and unreferenced files, with a grace period and a database state transition that prevents concurrent attachment.

## Key runtime workflows

- **Course delivery** — Author a draft, prepare protected assets, submit for administrator review, and validate the approved course at publication. Freeze curriculum and media references at publish. Hide/restore changes learner availability while retaining history.
- **Enrollment and completion** — Check account and course eligibility in a transaction, then upsert on the unique natural key. Retrieve progress from the ordered outline and completion facts. Use shared locks on authorization rows for protected writes and exclusive locks for status changes, with consistent acquisition order and bounded retries.
- **Assessment and certification** — Start attempts with a server deadline and fixed question order. Grade objective answers against the published answer set and commit responses together. Finalize scores after manual short-answer grading. Grade assignments against an expected revision. Re-evaluate certificate eligibility at claim and insert a single immutable snapshot.
- **Ranking** — NestJS builds eligible course metadata and topic/history features. Send candidate IDs and bounded features to an internal `POST /internal/v1/rank`. FastAPI returns candidate IDs, scores and match evidence. Use a short deadline, cache keyed by student, catalog and preference/history feature versions, and popularity fallback when ranking is unavailable or uninformative. Recheck eligibility before returning either result. FastAPI has no direct database or Redis credentials.
- **Offline reconciliation** — Return a versioned text/PDF manifest with a seven-day entitlement window. The app opens only complete verified downloads and stores pending completions before showing local success. After authentication and reconnect, send up to 50 operations per batch. Return per-item confirmed, permanent rejection or retryable failure. Apply each item atomically and retain unacknowledged work for retry. Return the canonical completion time for confirmed items. Invalidate affected local content on revocation and isolate or clear data on account switch or logout.

## Performance and operations

| Bottleneck | Initial control | Measure before expanding |
| --- | --- | --- |
| Catalog title search and deep pagination | Bounded pages, stable keyset sorting and indexed topic/category filters. | Query plan and p95 on a representative catalog. Add trigram search only if warranted. |
| Per-lesson or per-student query fan-out | Select only required fields. Fetch outlines and progress with joins or a small fixed query count. | Request query counts and PostgreSQL slow-query samples. |
| Quiz aggregates and popularity counts | Aggregate from canonical records with course/quiz indexes. Bound owner dashboards and ranking candidates. | Compare plans and p95. Add refreshable aggregates when measured load justifies their maintenance. |
| Ranker CPU and network latency | Cache results briefly, reuse vectorized metadata by catalog snapshot where useful, and bound the internal request. | Record timeout, fallback and cache hit rates, plus end-to-end p95. |
| Concurrent completion or sync bursts | Short transactions, limited batch size and deduplicated writes. Throttle device last-seen updates. | Lock wait, conflicts, connection-pool utilization and confirmation latency. |
| Video/PDF bandwidth and disk pressure | Signed direct transfers, pre-encoded video, capped PDFs and verified temporary downloads. | Transfer size, failure rate and physical Android low-storage tests. |

Docker Compose runs the web, API, ranker and dependencies for development. Keep Prisma client and database pooling centralized in NestJS. Run reviewed migrations once before serving a release. Monitor access errors, ranker fallback, sync outcomes, database latency and storage cleanup. Validate restoration of relational records and their private objects together. Use the targets defined in [requirements](requirements.md).
