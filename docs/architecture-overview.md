# EduBridge Myanmar architecture overview

Use a modular NestJS monolith for learning operations and an internal FastAPI service for ranking. Keeping learning transactions in one API and one PostgreSQL database simplifies correctness for one developer. Python isolates scikit-learn dependencies and supports a separately reproducible experiment. The additional network call introduces latency and failure modes, so the API owns the fallback.

```mermaid
flowchart LR
  Web[Next.js web] -->|HTTPS REST| API[NestJS modular API]
  Mobile[Expo student app] -->|HTTPS REST| API
  Mobile --> Local[SQLite and app-private files]
  API -->|Prisma| DB[(PostgreSQL)]
  API --> Cache[(Redis)]
  API -->|Internal ranking request| Rank[FastAPI and scikit-learn]
  API --> Media[(Private object storage)]
  Web -->|Authorized media transfer| Media
  Mobile -->|Authorized media transfer| Media
```

## Module boundaries

| NestJS module | Owns | Collaboration |
| --- | --- | --- |
| Identity and access | Accounts, credentials, roles, sessions and enablement | Exposes authenticated actor and access checks. Administration requests account changes through this module. |
| Courses | Course metadata, sections, lessons, publication and visibility | Exposes course membership and availability checks to downstream modules. |
| Media | Asset metadata, upload finalization, and short-lived download authorization | Validates course and submission access through the owning module. |
| Learning | Enrollment, lesson completion and sync receipts | Supplies confirmed progress and enrolled-course IDs. |
| Assessments | Quizzes, attempts, assignments, submissions and grades | Uses enrollment and course rules, exposes passing attempts and results. |
| Certificates | Eligibility and issuance snapshots | Reads Learning and Assessments through explicit module interfaces. |
| Analytics | Scoped aggregate queries | Reads canonical records through query interfaces or reviewed read-only SQL views. |
| Recommendations | Candidate filtering, feature preparation, popularity fallback and ranking integration | Reads allowed metadata and learning signals. FastAPI returns ranked course IDs, scores and match evidence. |
| Administration | Moderation orchestration and audit trail | Calls Identity and Courses for state changes within the same transaction as the audit entry. |

## Interfaces and persistence

- NestJS owns the versioned REST contract and publishes OpenAPI. Web and mobile share request and response types where practical. Clients use explicit request statuses for forbidden access, validation errors, retries and sync outcomes.
- Use hashed credentials, short-lived access sessions and revocable refresh sessions. Keep browser session credentials in secure HTTP-only cookies with CSRF protection on cookie-authenticated writes. Store mobile refresh credentials in Expo SecureStore. Resolve account status and role at the API on protected requests. [Expo SecureStore](https://docs.expo.dev/versions/latest/sdk/securestore/)
- PostgreSQL is authoritative. Enforce uniqueness for enrollment per student and course, completion per enrollment and lesson, quiz attempt keys within an enrollment and quiz, current assignment submission per enrollment and assignment, and certificate per enrollment. Use conditional writes or row locking when concurrent operations contend, such as finalizing replacement and publishing a grade. Validate state and ownership within writes that race with moderation. [PostgreSQL constraints](https://www.postgresql.org/docs/current/ddl-constraints.html)
- Store media in a private S3-compatible object store. Issue scoped, short-lived URLs after authorization and verify size, type and upload completion before exposing assets. Serve PDFs as downloads or via a controlled viewer. Expiring URLs bound the interval during which previously granted online file access can survive revocation. Pre-encoded video avoids a transcoding pipeline.
- Redis caches recommendation results briefly using a key that includes a pseudonymous user key and feature snapshot version. Recheck course eligibility on every response. If Redis is unavailable, bypass cache and rank directly within the request budget. If ranking fails, query the same eligible candidate set ordered by enrollment count. Keep authentication rate limits effective independently of the recommendation cache.
- Docker Compose runs web, API, ranker, PostgreSQL, Redis and local object storage. Run Expo on a connected Android device against a reachable API. Pilot deployment uses a single host or equivalent managed setup with HTTPS, private service networking, backups and a documented restore path. Track request latency, ranking fallback rate, sync outcomes and migration failures with redacted logs.

## Offline synchronization

The API supplies a versioned manifest with authorized lesson text, asset identifiers, sizes and checksums. The app writes PDFs to app-private files and stores manifests and queued completions in SQLite. Publish local availability only after all files pass validation. Partition storage by account and remove stale files when entitlement checks fail or the student logs out. [Expo data storage](https://docs.expo.dev/develop/user-interface/store-data/)

A completion has a stable operation ID, lesson ID and local timestamp. The API checks current entitlement, validates membership and inserts completion and its receipt in one transaction. Repeated matching operations return their recorded outcome when the caller still has access. The same operation ID with a different payload is rejected. Server time records confirmation. Completion is monotonic and merges by enrollment and lesson, so two devices completing the same lesson converge without device-clock ordering. The client deletes acknowledged operations and retains transient failures for retry after reconnect or foreground resume.

## Recommendation design

Start with cosine similarity between a student profile and course vectors. Build vectors with scikit-learn TF-IDF over normalized course titles, summaries and topic tags. Build the student profile from selected topic features and completed-course vectors. Use curated topic tags for reliable overlap across languages and evaluate character n-grams if Myanmar text segmentation limits word matching. Return matched topic evidence where available and use popularity when the profile has no usable overlap. Keep the API responsible for filtering hidden and enrolled courses and cap ranking requests to the pilot catalog. FastAPI receives no database credentials or direct learner identifiers. [scikit-learn TF-IDF reference](https://scikit-learn.org/stable/modules/generated/sklearn.feature_extraction.text.TfidfVectorizer.html)

## Risks and verification

| Risk | Response | Evidence |
| --- | --- | --- |
| Offline data loss, duplicate retries or stale access | Persist queue before confirming locally, use idempotent writes and recheck entitlement. | Restart offline, lose a sync response, replay requests and revoke access before reconnection. |
| Cold start, sparse data or poor Myanmar tokenization | Use curated tags, compare with popularity and report cold-start separately. | Fixed judgment set with Myanmar and English examples and independent relevance labels. |
| Authorization mistakes around IDs and files | Enforce role and object scope at the API before generating links. | Automated access matrix and media authorization tests. |
| Changing course structure invalidates progress | Freeze published structure and snapshot certificate details. | Publication, grading and concurrent issuance tests. |
| Large transfers or constrained devices | Use small PDFs, pre-encoded video, download size indicators and an interrupted-transfer retry. | Physical Android test with throttled network and low-storage scenario. |
| Existing Prisma migrations or views conflict with proposed ownership | Review the IDE-referenced schemas, migration histories and recommender views once available. Select one authoritative schema and verify a clean replay before adding migrations. | Recorded schema mapping and successful empty-database migration run. |
