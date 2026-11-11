# EduBridge Myanmar requirements

EduBridge Myanmar serves students who need to discover and complete self-paced courses, instructors who publish and assess learning, and administrators who manage access and course visibility. The web app supports all three roles. The student mobile app supports learning online and selected lesson activities during connectivity interruptions.

The [MVP scope](project-scope.md) sets release boundaries. The [use cases](use-cases.md) define observable behavior and exceptions. Limits and policy choices below are proposed for a closed university pilot.

## Actors and permissions

| Actor | Surface | Permissions and boundaries |
| --- | --- | --- |
| Visitor | Web | Browse published course summaries and register as a student. |
| Student | Web and mobile | Browse published courses, enroll, access enrolled lessons, view own progress and recommendations, and use the web to submit work and view grades and certificates. Download eligible lessons on mobile. |
| Instructor | Web | Create, edit, and publish owned courses. View participation and grades for enrolled students in those courses and grade their assignments. |
| Administrator | Web | Provision instructors, disable or re-enable accounts, hide or restore published courses, and view platform-level aggregates. Course moderation actions require a reason. |
| Recommendation service | Internal API | Rank the supplied candidate IDs using limited course metadata and preference or activity features. |

Students self-register. An administrator provisions instructor accounts and the first administrator is provisioned through deployment setup. Each account has one role in the pilot. The API checks both role and object scope on every protected operation, including file access. A disabled account loses server access on its next request. [OWASP API Security Top 10](https://owasp.org/API-Security/editions/2023/en/0x11-t10/)

## Functional requirements

| ID | Requirement | Acceptance evidence |
| --- | --- | --- |
| FR-01 | Register students, sign in and out, and renew authenticated sessions on web and mobile. | A registered student can sign in on both clients. Disabled users and requests with insufficient privileges are rejected. |
| FR-02 | Author courses with a title, summary, topic tags, level, ordered sections and lessons. Support lesson text, video and PDFs. Publish only when at least one lesson is present and attached media are ready. | Visitors see published summaries. Only the owner can edit the draft. Protected lesson files require course access. |
| FR-03 | Browse and search published courses by title or topic and filter by level. Allow free self-enrollment. | Repeated or concurrent enrollment requests return the same enrollment. Hidden courses disappear from the catalog and reject new enrollments. |
| FR-04 | Record explicit lesson completion and show course progress and the first incomplete lesson. | An enrolled student sees the same confirmed progress on both clients after synchronization. Duplicate completion leaves the percentage unchanged. |
| FR-05 | Author timed course or lesson quizzes with single-answer, multiple-answer, true/false, and manually graded short-answer questions. Grade objective answers on the server and return score, pass status, and submitted-answer explanations. | Known answers produce the expected score. A retry of the same submission returns the original result. Student payloads omit answer keys. |
| FR-06 | Set an assignment prompt, due time, permitted PDF or text formats, and resubmission policy. Publish a manual grade and feedback. | A student can replace a submission before the deadline while it remains ungraded if the assignment allows it. The API rejects late uploads and prevents other students from accessing the submission. |
| FR-07 | Issue one printable completion certificate per enrollment after all required lessons and quizzes are passed. | An eligible student sees one certificate with name, course, issue date and unique reference, even under concurrent requests. |
| FR-08 | Show student progress, per-course instructor analytics and administrator platform totals. | Student progress matches lesson records. Instructor enrollment counts, certification rates and mean best quiz scores match a seeded fixture. Administrator totals match platform records. |
| FR-09 | Let students optionally save or change topic preferences. Show up to five eligible course recommendations with a short reason. Use topic preferences and completed-course history when available. | Profiles with different interests can receive different rankings. With no usable profile or ranking service, show the popularity fallback. Already enrolled and hidden courses are excluded. |
| FR-10 | Download lesson text and PDFs on mobile, open them offline, and queue completions for sync. | A student can reopen downloaded content after an offline restart and reconcile queued completions after reconnecting. |
| FR-11 | Manage account status and moderate course visibility on the web. | Only administrators can perform these actions. Each change records actor, time, target and reason. |

## Business rules

- Published courses are discoverable and open to enrollment. Hiding a course blocks catalog, new enrollment, learner content access and progress writes online until restored. Previously issued certificates remain available to enabled holders.
- Publication freezes lesson order and membership, required quiz rules and answer keys, and assignment deadlines. Listing metadata can still be edited. An instructor can prepare a replacement course for curriculum changes.
- Completion is the count of completed lessons divided by the published lesson count. A certificate additionally requires a passing attempt on every required quiz. Assignments provide instructor feedback and are optional for certification. Quiz retakes are allowed. For analytics, average each learner's best score per quiz across learners who attempted it, and display the denominator.
- Deadlines use server time. Store instants in UTC and render in the user's local time zone. A submission counts only when finalization succeeds by the deadline.
- Offline access is limited to a previously signed-in student and previously downloaded material. A download may be opened offline for up to seven days after its last successful entitlement check. Logout clears that account's downloaded content and pending work after warning if work is unsynced. Server-side revocation takes effect on the device at the next successful entitlement check or offline expiry. Local expiry is a pilot usability policy and can be affected by device clock changes.

## Non-functional requirements

| ID | Proposed pilot acceptance target | Verification |
| --- | --- | --- |
| NFR-01 Security | HTTPS in pilot deployment, hashed passwords, expiring sessions, rate limits on sign-in, private file storage and server-side role and ownership checks. | Automated access matrix tests cover cross-student and cross-instructor access, disabled users and protected media. |
| NFR-02 Responsiveness | p95 at most 500 ms for catalog, lesson metadata and progress requests at 20 concurrent simulated users. Recommendations return or fall back within a 750 ms end-to-end p95 target. | Record pilot-equivalent host, dataset, traffic mix, duration and per-route results. Measure media transfers separately. |
| NFR-03 Resilience | Core learning stays available during Redis or ranking-service outages. Replaying a completed offline batch produces zero duplicate completion records. | Stop dependencies individually and test interrupted requests, app restart and duplicate delivery. |
| NFR-04 Accessibility and language | Apply relevant WCAG 2.2 AA criteria to critical web journeys. Check keyboard and screen-reader use, visible focus and contrast. Supply captions or a transcript for demo videos. Verify Myanmar Unicode and English text entry, display and supported search fixtures. | Manual and automated accessibility checks, plus Myanmar and English fixtures on web and Android. [WCAG 2.2](https://www.w3.org/TR/WCAG22/) |
| NFR-05 Privacy | Send only ranking features and candidate IDs to FastAPI. Restrict exports to approved research datasets and omit direct identifiers. Exclude credentials, answer keys and submission bodies from logs. | Inspect internal requests, exported fixtures and logs before pilot use. |
| NFR-06 Recoverability | Restore a PostgreSQL backup and corresponding protected media in a clean environment within 60 minutes in a pilot rehearsal. | Verify enrollment, progress, certificate and file access after restore. |
| NFR-07 Maintainability | Version the REST contract, document startup and migration steps, and run automated tests for grading, eligibility, authorization and sync in CI. | A clean checkout can run the documented pilot setup and automated checks. |
