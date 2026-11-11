# EduBridge Myanmar use cases

Role and ownership rules are defined in [requirements](requirements.md). Course references below mean the specific published course whose learning structure is frozen at publication.

| ID | Goal | Primary actor | Requirements |
| --- | --- | --- | --- |
| UC-01 | Create an account and start a session | Student | FR-01 |
| UC-02 | Publish a course | Instructor | FR-02 |
| UC-03 | Discover and enroll | Student | FR-03 |
| UC-04 | Study and record progress | Student | FR-04 |
| UC-05 | Submit and grade a quiz | Student | FR-05 |
| UC-06 | Submit and grade an assignment | Student, instructor | FR-06 |
| UC-07 | Claim a completion certificate | Student | FR-07 |
| UC-08 | Review learning analytics | Student, instructor, administrator | FR-08 |
| UC-09 | Find a recommended course | Student | FR-09 |
| UC-10 | Learn offline and reconcile progress | Student | FR-10 |
| UC-11 | Manage accounts and moderate courses | Administrator | FR-11 |

## UC-01 · Create an account and start a session

- **Trigger and preconditions** — A visitor registers or a provisioned user signs in with an enabled account.
- **Main flow** — The student registers with name, email and password. The API validates fields and creates a student account. Sign-in validates credentials and starts a role-scoped session. The client renews the session when required and signs out on request.
- **Alternatives** — Duplicate registration receives a neutral response. Invalid credentials fail without revealing account status. An expired or revoked session requires sign-in again.
- **Outcome** — The API recognizes the authenticated actor and enforces permissions on subsequent requests.

## UC-02 · Publish a course

- **Trigger and preconditions** — An enabled instructor opens an owned draft or starts a new one.
- **Main flow** — Enter metadata, order sections and lessons, attach materials, and configure optional quizzes and assignments. Preview the course. On publish, the API validates the complete structure and referenced assets, then makes the course discoverable.
- **Alternatives** — Missing lessons, incomplete uploads or invalid quiz rules leave the draft unchanged and identify fields to correct. Another instructor's draft is inaccessible.
- **Outcome** — The published learning structure and assessment rules are frozen, with listing metadata still editable.

## UC-03 · Discover and enroll

- **Trigger and preconditions** — A visitor or student opens the published catalog.
- **Main flow** — Search or filter, open a course summary, sign in if needed, and request enrollment. The API checks visibility and creates or returns the student's enrollment. The course appears under My Learning.
- **Alternatives** — Repeated requests resolve to the existing enrollment. A course hidden between browsing and enrollment is rejected. Visitors can read the summary before signing in.
- **Outcome** — An enabled student with a valid enrollment can open the published lessons.

## UC-04 · Study and record progress

- **Trigger and preconditions** — An enrolled student opens a visible course.
- **Main flow** — Open a lesson, read text or PDF or play video, and select Mark complete. The API validates enrollment and lesson membership, records completion once and returns updated progress and the next incomplete lesson.
- **Alternatives** — The client retries an interrupted completion with the same operation ID. Hidden courses or disabled accounts reject online requests. Mobile offline completion follows UC-10.
- **Outcome** — Lesson completion is durable and visible to the student on either client.

## UC-05 · Submit and grade a quiz

- **Trigger and preconditions** — An enrolled student opens a quiz in a visible course while online.
- **Main flow** — The API serves questions and options. The student submits selected answers with an attempt key. The server validates the payload, calculates score and pass status against the frozen key, and stores the attempt and result atomically.
- **Alternatives** — Invalid choices are rejected. A repeated submission with the same key and answers returns the stored result. A changed payload with that key is rejected. An intentional retake uses a new key.
- **Outcome** — The result is available to the learner, instructor analytics and certificate eligibility.

## UC-06 · Submit and grade an assignment

- **Trigger and preconditions** — An enrolled student opens an assignment in a visible course. Its deadline is displayed.
- **Main flow** — The student selects a PDF and uploads it to private storage. Finalization checks file validity, ownership, enrollment and server deadline, then records the submission. The course owner reviews the file and publishes a score and feedback. The student views the published result.
- **Alternatives** — Failed or invalid uploads leave any existing submission intact. An ungraded submission can be replaced before the deadline. If grading and replacement race, the first successful committed update governs the outcome. Late or already graded replacements are rejected.
- **Outcome** — One current submission and its published feedback are accessible to the student and course owner.

## UC-07 · Claim a completion certificate

- **Trigger and preconditions** — A student requests a certificate for an enrollment.
- **Main flow** — For a visible course, the API checks all lesson completions and every required quiz's passing-attempt status. It issues or retrieves the unique certificate. The student opens the print view.
- **Alternatives** — If requirements are incomplete, show remaining lessons or required quizzes. Concurrent requests return the same certificate. A hidden course blocks new issuance, while an existing certificate remains accessible to an enabled holder.
- **Outcome** — The certificate records the issued name, course title, date and reference.

## UC-08 · Review learning analytics

- **Trigger and preconditions** — An enabled user opens a dashboard for their role.
- **Main flow** — The student sees confirmed completion and own results. The instructor sees owned-course enrollment, certified enrollment rate and per-quiz mean best score. The administrator sees totals for accounts, published visible courses, enrollments and issued certificates.
- **Alternatives** — Empty cohorts display zero counts and unavailable rates or averages when the denominator is zero. Attempts to access another instructor's course are rejected.
- **Outcome** — Dashboard metrics can be reconciled with server records. Instructor certification rate is issued certificates divided by enrollments.

## UC-09 · Find a recommended course

- **Trigger and preconditions** — An enabled student opens recommendations while online.
- **Main flow** — The student can save or update preferred topics. The API builds eligible candidates and supplies topic preferences and completed-course features to the ranker. It rechecks returned IDs, displays up to five eligible courses and explains each match with a relevant topic. Selecting a card opens the published summary.
- **Alternatives** — With no usable signals, or if the service times out, eligible courses are ranked by enrollment count with stable tie-breaking. If there are no candidates, show an empty state.
- **Outcome** — The student has an actionable course list and can enroll through UC-03.

## UC-10 · Learn offline and reconcile progress

- **Trigger and preconditions** — An enrolled student selects Download on mobile while online.
- **Main flow** — The API authorizes the manifest. The app saves text and validated PDFs, then shows the lesson as available offline. In airplane mode, the student opens it and records completion as pending. On reconnect, the app refreshes authentication, rechecks access and submits queued completions. Accepted items become confirmed.
- **Alternatives** — Interrupted downloads remain unavailable until complete. Transient errors keep progress pending. Replaying a batch after a lost response is safe. Permanent rejection is shown and the affected content is invalidated when access has been revoked. Offline expiry requires online entitlement renewal.
- **Outcome** — Acknowledged progress persists server-side, and the student can distinguish pending, confirmed and rejected updates.

## UC-11 · Manage accounts and moderate courses

- **Trigger and preconditions** — An enabled administrator opens the web console.
- **Main flow** — Provision an instructor, change an account's status, or hide or restore a published course. Enter a reason. The API authorizes the operation and commits the change and audit record together.
- **Alternatives** — Duplicate or unchanged requests return the current state. Attempts by other roles are rejected. The system protects the last enabled administrator.
- **Outcome** — Authorization and course visibility reflect the change on subsequent server requests.

## End-to-end workflows

| Workflow | State transitions |
| --- | --- |
| Course delivery | Draft → published and visible → optionally hidden → restored. Enrollment, lesson and assessment history persists through visibility changes. |
| Learning and certification | Enrolled → lesson completion recorded → required quizzes passed → certificate eligible → certificate issued on claim. |
| Assignment review | No submission → submitted before deadline → optionally replaced while ungraded → grade published. |
| Offline reconciliation | Downloading → available → offline completion pending → confirmed or rejected after reconnect. Transient failures remain pending. |
| Personalized discovery | Eligible candidates → ranked with profile signals or popularity fallback → eligibility recheck → course summary → enrollment. |
