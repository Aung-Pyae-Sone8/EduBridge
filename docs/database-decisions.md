# EduBridge Myanmar database decisions

## 1. One transactional database with module-owned writes

Use one PostgreSQL database and Prisma schema. Give each NestJS module control of its tables while sharing transaction infrastructure. Enrollment, progress, grading, certification and moderation depend on immediate relational consistency. A separate database for each module would complicate these guarantees and deployment. FastAPI can scale or change independently because it ranks a supplied request and owns no transactional records.

## 2. Normalize operational data and keep only meaningful snapshots

Use explicit junctions for role permissions, course topics and student preferences. Anchor learning records to the enrollment. Derive completion percentage, quiz score percentage and analytics from canonical facts. Preserve issued certificate text and committed quiz outcome as historical facts. Carry the minimal repeated course and quiz IDs needed for composite FKs to enforce same-scope references without triggers. The added indexes and storage cost are acceptable for a pilot.

## 3. Single-role accounts with explicit subtype profiles

Each account has one role, with seeded permission mappings. Shared-PK profiles enforce one profile of each type, while an Identity transaction matches role and profile and prevents a user from having both. This avoids a multi-role UI and authorization policy in the pilot. If multiple roles become a requirement, add a UserRole join and migrate role/profile policy explicitly. Permission codes govern capabilities and resource checks govern ownership.

## 4. Freeze published learning structure

Freeze curriculum, resources, grading rules and quiz time limits at publication. Allow listing metadata and moderation changes. Progress denominator, attempt results and certificates then remain meaningful for the same course. Author a replacement as a new course when structural changes are needed. Add explicit revisions and pin enrollments to them if future requirements call for upgrades within one course identity.

## 5. Keep lifecycle state specific to the entity

Disable accounts, hide published courses, revoke sessions/devices and tombstone deleted media. Preserve stable identifiers and referenced learning history. Physically remove unused draft rows or expired technical records in controlled jobs. This keeps the meaning of hidden, revoked and deleted explicit and avoids adding a global soft-delete filter to every relationship. Account recovery and data erasure need separate, documented procedures.

## 6. Separate files from relational metadata

Store content bytes privately in object storage and persist ownership, immutable keys, verification data and lifecycle state in PostgreSQL. Issue authorization through the resource context and use short-lived grants. This reduces database backup size and API bandwidth. Because the database and object store commit independently, finalize verified assets before attachment and reconcile abandoned or deleted objects separately.

## 7. Use monotonic progress and bounded operation receipts

A unique enrollment/lesson pair represents completion. An operation receipt detects retries and conflicting payloads within the retention window. When multiple devices finish the same lesson, the first confirmed timestamp remains authoritative. This avoids clock-based conflict resolution. If future work supports resetting progress or editing offline submissions, introduce explicit versions and a conflict policy.

## 8. Treat recommendation data as derived

Use Redis for low-latency serving and PostgreSQL enrollment and preference records as canonical signals. Persist RecommendationRun and LearningRecommendation only for approved snapshots that need model provenance. Ranker version, method and item order make a saved response interpretable. Research evaluation fixtures also need a frozen catalog, split and labels, which belong in the approved evaluation dataset. Cache expiry and current eligibility checks prevent stale results from opening unavailable courses.

## 9. Add SQL-only invariants through reviewed migrations

The schema draft expresses keys, relations, defaults and indexes. Add the named CHECKs and apply the partial unique index for active quiz attempts listed in [database design](database-design.md) with reviewed SQL migrations. PostgreSQL CHECKs cover row-level predicates. Role/profile matching, minimum correct options, visibility transitions, deadline rules and certificate eligibility need transaction-scoped checks. Test against a fresh database and include negative cross-scope and race fixtures. [PostgreSQL constraints](https://www.postgresql.org/docs/current/ddl-constraints.html)

## 10. Reconcile the draft with the existing migration history

The [Prisma schema](../apps/api/prisma/schema.prisma) targets Prisma ORM 7. The migration chain in `apps/api/prisma/migrations` establishes the baseline and SQL constraints for an empty database. The previously referenced migrations and recommender views were unavailable when this baseline was created. Before using the chain with an existing database, reconcile its schema and migration history and review any required additive migrations and backfills.

The partial unique index for active quiz attempts is declared in Prisma using the `partialIndexes` preview feature. The custom CHECKs are defined in SQL. Generate future development migrations with `pnpm db:migrate:dev --create-only`, review the SQL for changes to these invariants, then apply it. Set `SHADOW_DATABASE_URL` to a separate disposable database when Prisma cannot create a shadow database automatically.
