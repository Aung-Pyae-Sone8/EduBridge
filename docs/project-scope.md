# EduBridge Myanmar project scope

## MVP release

The MVP is a closed, single-institution pilot for one developer. It demonstrates a student moving from personalized course discovery through enrollment, learning during a connectivity interruption, online assessment and certification. An instructor can create the course and assess work. An administrator can manage access and moderation.

| Surface | Release capabilities |
| --- | --- |
| Student web | Catalog, enrollment, lessons with video and PDF, progress, quizzes, PDF assignment submission and feedback, printable certificates and recommended courses. |
| Instructor web | Course authoring and publication, quiz and assignment setup, submission review and grading, and an owned-course dashboard. |
| Administrator web | Instructor provisioning, account status, course visibility and platform totals. |
| Student mobile | Android pilot with sign-in, catalog, enrollment, online learning, recommendations, downloadable lesson text and PDFs, and queued lesson completion. Quiz attempts, assignments and certificates are available through student web. |
| Backend and ranker | Versioned REST API, relational system of record, protected media, deterministic certificate rules, personalized ranking, popularity fallback and an evaluation workflow. |

Assume free enrollment, instructor-owned courses, one role per account, English interface with English and Myanmar Unicode course content, a single deployment environment and a small invited pilot. Use permitted or original media. Seed at least 15 courses for ranking demonstrations, with two fully authored courses that exercise the learning workflow and at least one ready lesson in each remaining publishable course. Give every candidate consistent topic tags and enough summary text for meaningful comparison.

## Deliberate limits

- Start with single-answer quizzes and one current PDF submission per assignment. Support printable web certificates with a unique reference.
- Use pre-encoded online video with captions or a transcript and a text alternative. Cap lesson PDFs at 10 MB and assignment PDFs at 10 MB. Show download sizes before starting. Revisit caps after the device test.
- Use explicit lesson completion and scoped counts, rates and quiz averages. The research compares ranking methods and tests offline continuity.
- Keep payments, live classes, messaging, proctoring, additional question types, full interface localization, iOS release, offline video and offline assessments outside the pilot. Defer adaptive lesson sequencing and collaborative filtering until there is enough interaction history to justify evaluation.

## MVP acceptance

1. An instructor publishes a valid course. A student discovers and enrolls in it. An administrator hides it and learner access is revoked on the next online check.
2. On Android, a student downloads a lesson, restarts the app in airplane mode, opens the lesson and marks it complete. After reconnecting, repeated delivery produces one confirmed record on both clients.
3. On the web, a student passes a quiz, submits an assignment, receives instructor feedback and obtains exactly one certificate once eligible. Two students and two instructors verify cross-account isolation.
4. Recommendations change with usable profile signals, exclude ineligible courses, explain matches and show a popularity fallback during ranker failure.
5. The project delivers a reproducible evaluation with baselines, failure scenarios and stated limitations. Pilot thresholds and checks are in the [requirements](requirements.md) and [roadmap](development-roadmap.md).
