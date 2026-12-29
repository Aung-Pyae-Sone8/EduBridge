# EduBridge Myanmar database design

PostgreSQL owns transactional records. The [ERD](erd.mmd) shows entities, fields, nullability and relationship cardinalities. The [Prisma draft](../apps/api/prisma/schema.prisma) specifies scalar types, defaults, foreign keys, uniqueness and indexes. This document defines how the relationships work and which integrity rules need SQL migrations or transactional enforcement.

## Data conventions

- Entity IDs are UUIDs. Profile and certificate rows use shared primary keys. Junctions and single-state dependent records use composite keys. The ERD marks individual unique fields with UK. Composite uniqueness is defined in Prisma and described below.
- Use UTC-backed `timestamptz(3)` for instants. The server sets authoritative lifecycle times. Client time in a sync receipt is diagnostic. User and Course have creation and update timestamps. Prisma updates `updatedAt` on ORM writes, so direct SQL writers must set it explicitly. Immutable facts carry an event timestamp. Frozen curriculum children and seed lookup tables use their parent lifecycle without redundant timestamps.
- Normalize email to trimmed lowercase on registration and sign-in. Keep emails and course slugs unique even when disabled or hidden. Record password and refresh-token hashes only.
- Business-history foreign keys default to restrict. The explicit cascades cover role-permission links, refresh sessions, future notifications and recommendation-run items. Public APIs never expose credentials, correct-option flags, private object keys or audit details to unauthorized callers.

## Entities and relationships

| Entity | Identity and attributes | Relationship and purpose |
| --- | --- | --- |
| User | UUID; role, normalized email, display name, password hash, disable time, creation/update times | Many users share one role. A user has at most one student profile and at most one instructor profile structurally. Identity creates the matching profile for each learner or instructor and enforces exclusivity. |
| Role, Permission, RolePermission | UUID and unique code for each lookup; composite role and permission key for the join | Many-to-many permission grants. Seed three roles and capability codes. Resource ownership remains separate from capability grants. |
| StudentProfile | PK and FK to User | Role subtype anchors enrollment, topic preferences and recommendation runs without duplicating account data. |
| InstructorProfile | PK and FK to User | Role subtype anchors owned courses and grading attribution. |
| RefreshSession | UUID; user, unique token hash, expiry, revocation and creation | Many sessions per user. Refresh rotates the token transactionally and account disablement revokes active sessions. |
| CourseCategory | UUID; unique slug and display label | One category classifies many courses. Seed a small taxonomy. |
| Topic, CourseTopic, StudentTopicPreference | Topic UUID, unique slug and label; composite keys on course/topic and student/topic | Course and student each have a many-to-many relationship with the same vocabulary. Categories support browsing and topics support matching and preferences. |
| Course | UUID; instructor, category, slug, title, summary, level, state and publication time | One owner and category per course. Owns sections, quizzes and assignments. Published structure freezes even when hidden. |
| CourseSection, Lesson | UUIDs; titles and position; lesson body | Course to section to lesson are one-to-many. A composite section reference ensures a lesson belongs to its declared course. Positions are unique within the parent. A video may have a configured duration for playback validation. |
| LessonResource, MediaAsset | Resource UUID with lesson, asset, kind, label and position; asset UUID with uploader, object key, original name, MIME type, bytes, SHA-256, state and lifecycle times | A lesson has many ordered resources. One asset can be referenced from many resource rows. A submission references one asset. The Media module authorizes an asset via the requested resource or submission context. |
| Enrollment | UUID; student, course and enrollment time | Joins students to courses many-to-many. Unique student/course pair supplies a stable anchor for attempts, progress and submissions. |
| LessonProgress | Composite enrollment/lesson key; shared course scope and confirmed time | One monotonic completion fact per enrolled lesson. Absence means incomplete. LessonActivity stores the first start, last heartbeat, revision, credited seconds, and optional playback position. Composite FKs reject a lesson from a different course. |
| Quiz, Question, AnswerOption | UUIDs; quiz course, title, requirement flag and pass threshold; question prompt and position; option text, position and correctness flag | Course to quiz to question to option are one-to-many. Quiz definitions can belong to a course or one of its lessons. The definition determines question kinds, time limit, pass threshold, and randomization. |
| QuizAttempt, QuizResponse | Attempt UUID with enrollment, quiz, course, retry key, request hash, score counts, pass flag and submission time; response PK is attempt/question | Enrollment and quiz each have many attempts, restricted to the same course. QuizSelection holds selected options and scopes them to the submitted question. QuizResponse stores short-answer text or grading feedback and belongs to a question in the attempted quiz. Omitted answers score zero. |
| Assignment, AssignmentSubmission | Assignment UUID with course, title, prompt and submission rules; submission PK is enrollment/assignment with course, asset, revision, submission time and nullable grade fields | Course has many assignments. Each enrollment has one current submission per assignment. An optional instructor FK records who graded it. A submission contains text or one verified assignment-scoped PDF. The first successful submission is final. |
| Certificate | Enrollment PK; unique reference, issued name, title and time | Optional one-to-one with enrollment. Issued name and title are historical snapshots. |
| RecommendationRun, LearningRecommendation | Run UUID with student, method, ranker version and time; item PK is run/course with rank, score and reason | A student can have multiple retained runs. Each run links several distinct courses with unique ranks. Optional persistence captures approved research snapshots. Live serving can use Redis without writing these tables. |
| Notification | UUID; recipient, kind, message, created/read timestamps | User has many notifications. Reserved for a future in-app inbox. No MVP producers or delivery pipeline. |
| UserDevice, SyncRecord | Device UUID with user, installation ID and lifecycle times; receipt PK is device/operation with progress FK, request hash and times | One user can register multiple installations. A device has many accepted receipts. Several receipts can refer to one completion after repeated work on different devices. |
| AuditEvent | UUID; actor, action, reason, time and one target | One actor can write many immutable moderation events. Each event targets either one account or one course. |

## Integrity and write rules

| Invariant | Enforcement |
| --- | --- |
| Scope matches enrollment, lesson, quiz, question, response and assignment | Prisma composite FKs share `courseId` or `quizId`. An option FK includes `questionId`. Parent compound unique keys exist to support these FKs. |
| Valid order, scores and states | Add named SQL CHECKs for positive positions, assignment revision ≥ 1, grade and pass threshold in 0–100, 0 ≤ correct count ≤ positive question count, nonblank normalized email and audit reason, and recommendation rank in 1–5. Require all grading fields together or all null. Enforce publication timestamp present exactly for PUBLISHED/HIDDEN. Enforce media state shape and chronology described below. |
| Question answer shapes | The quiz authoring transaction validates option count, labels, and correct choices by question kind. Multiple-answer questions can have more than one correct option. |
| Valid target for each audit action | SQL CHECK requires user target only for provision, enable and disable and course target only for hide and restore. |
| Role, ownership and state transitions | Identity provisions role and profile together. Instructors own courses and grade only their own submissions. Transactions recheck course/account availability before protected writes. The last-admin rule serializes concurrent administrator disables. Draft edit and publish share a course lock. |
| Valid upload and submission | Media finalization validates bytes, SHA-256 and allowed file type. PENDING has no ready/deleted timestamp or verified metadata. READY has positive bytes, digest and ready time and no deletion timestamp. DELETING disallows new attachment and has no deletion timestamp. DELETED has a deletion time. Both states retain any previously verified metadata. Verify creation ≤ ready ≤ deletion when timestamps coexist. Submission finalization uses database time after acquiring locks and requires a ready PDF owned by the submitting user. Grading checks the expected revision and requires ungraded work. |
| Correct retry and grading behavior | Allow one in-progress attempt per enrollment and quiz. Persist the shuffled presentation and deadline. Canonicalize submitted answers for hashing and reject a retry that changes the payload. Freeze submitted answers and let the owner resolve pending short answers once. Compare integer counts against the pass threshold without rounding. |
| Eligible certificate | In a transaction check lesson completions, submissions for every assignment and passing attempts for required quizzes, then insert or retrieve the one certificate keyed by enrollment. Progress and passes are monotonic. A hidden course can return an existing certificate to its enabled owner. |
| Device ownership and retry integrity | Resolve device by authenticated user. Verify the enrollment is owned by that user in the same transaction that creates the progress fact and receipt. Reject mismatched hashes for a reused operation ID. |

PostgreSQL CHECKs apply to the current row. Multirow publication, deadline and permission rules run inside application transactions. Use reviewed custom migrations for SQL-only constraints and test them with negative fixtures before implementation rollout. [PostgreSQL constraints](https://www.postgresql.org/docs/current/ddl-constraints.html)

## Indexes and query shapes

| Query | Supporting key or index |
| --- | --- |
| Catalog sorted by latest publication | Course status, descending publication time and ID. Separate level and category prefixes support those filters. Use stable keyset cursors. |
| Course owner list and nested outline | Course instructor/status and unique section, lesson and resource positions within parents. |
| Topic filtering and candidate exclusion | Reverse CourseTopic index on topic/course and unique Enrollment on student/course. |
| Course enrollment and certification rate | Enrollment course/time/ID and Certificate enrollment PK. |
| Completion and next lesson | Progress PK enrollment/lesson with reverse lesson index. Read ordered outline and join learner completion once per outline query. |
| Quiz analytics and pass checks | Attempt quiz/enrollment and enrollment/quiz/passed indexes. Aggregate each enrollment's best score before computing averages. |
| Grading queue | Submission assignment/graded time/submitted time index. |
| Sync replay and maintenance | Sync receipt PK device/operation, reverse completion lookup and received time for retention. |
| Moderation, media and research cleanup | Audit target/time indexes, media state/creation index and recommendation-run creation index. |

Start with bounded title matching and indexed topic joins. Add a measured PostgreSQL trigram search index if substring search becomes a bottleneck and confirm Myanmar Unicode behavior with fixtures. Inspect plans on representative data before adding indexes. New indexes increase write and maintenance costs.

## Offline data

| Store | Records and fields |
| --- | --- |
| Android SQLite | Account-scoped manifest keyed by lesson ID with version/digest, course ID, text, last entitlement check, expiry and download state. Asset rows store ID, path, expected bytes and digest. Queue rows store operation ID, lesson ID, device ID, client timestamp, state and optional error. |
| App-private filesystem | Verified PDFs at account-scoped paths. Download to a temporary path and expose the manifest only after verification. On startup reconcile orphaned files or manifest rows after interruption. |
| PostgreSQL | UserDevice binds an installation to an account. SyncRecord captures accepted operation identity and hash. LessonProgress is authoritative, independent of whether a receipt is later purged. |

## Retention and deletion

Disable users and hide published courses with lifecycle fields. Retain learning facts, certificate snapshots and moderation history. Remove unreferenced draft content and obsolete preferences with explicit writes. Revoke sessions and devices and purge expired sessions. Propose 90 days for sync receipts and 30 days for authorized research ranking snapshots, subject to pilot approval. After receipt expiry, the completion PK still prevents duplicates, but the original request hash is no longer available. Keep notification retention deferred with the inbox. Reserve unreferenced media for cleanup by setting DELETING under the same asset lock used for attachment. Remove the object outside the transaction, retry transient failures, then set DELETED and retain the metadata as a tombstone. Define any participant erasure or anonymization procedure before real-data collection.
