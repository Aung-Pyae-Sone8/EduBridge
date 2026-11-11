# EduBridge Myanmar development roadmap

Plan for 12 weeks of part-time work by one developer. Weeks are relative to the start of implementation. Keep weeks 11–12 available for integration, evaluation and handoff. If schedule pressure develops, reduce authoring polish and dashboard presentation first. Preserve the end-to-end student journey and both research evaluations.

| Weeks | Milestone | Exit evidence |
| --- | --- | --- |
| 1 | Reconcile repository and database design. Inspect the two IDE-referenced Prisma schema paths, custom constraints and recommender views when available. Define the pilot catalog, research protocol and acceptance fixtures. | One authoritative migration path, reproducible schema replay, agreed MVP and versioned evaluation plan. |
| 2 | Establish Docker environment, REST contract and identity. | Student registration and sign-in work on web. Instructor and administrator roles, account disablement and object ownership checks have tests. |
| 3–4 | Deliver course authoring, publishing, protected media, enrollment and progress. | An instructor publishes a course and a student studies it on web. An Android device proves PDF download and local access during an early offline spike. |
| 5–6 | Deliver quizzes, assignments, certificates, dashboards and moderation. | Seeded course runs from enrollment to certificate. Assignment and quiz grades match fixtures. Admin hide and restore and concurrent writes pass integration checks. |
| 7–8 | Deliver the Android learning slice and productionize the offline queue. | Real-device restart, reconnect, duplicate delivery, expiry and revocation cases pass. Confirmed progress matches web. |
| 9–10 | Integrate ranking and popularity fallback. Freeze evaluation fixtures and run ranking and offline experiments. | Recommendation cards explain results, dependency-outage demo succeeds and evaluation outputs are reproducible. |
| 11–12 | Fix findings, rehearse backup restore, finalize dissertation and prepare the defense. | Critical use cases, access tests and quality targets checked. Demo script, dataset provenance, results and limitations recorded. |

## Research objectives and evaluation

### RQ1 · Does content-based ranking improve relevance over popularity?

- Compare TF-IDF cosine ranking with popularity ranking on the same eligible candidate set. Derive popularity counts and profile history from data available before evaluation. Use stable tie-breaking. Include separate preference-only, history-aware and no-signal cohorts. The no-signal cohort verifies fallback behavior.
- Aim for at least 20 preference or history profiles against at least 15 courses. Rate all eligible candidates on a 0–2 relevance scale using predefined criteria. Recruit two independent raters if feasible, hide algorithm scores and rankings during labeling, and record agreement and adjudication. Lock labels and algorithm settings before comparing held-out profiles. If using temporal interaction data, build features at the cutoff and reserve later interactions for evaluation.
- Use mean NDCG@5 for graded relevance and mean Precision@5 with grades 1 and 2 treated as relevant. For profiles with fewer than five candidates, divide precision by the available top-k slots and record the count. Report catalog coverage as the fraction of distinct eligible courses surfaced, and report cohort sizes and paired score differences. Use paired bootstrap intervals when sample size supports them. [scikit-learn NDCG reference](https://scikit-learn.org/stable/modules/generated/sklearn.metrics.ndcg_score.html)
- Pre-register a target of at least 0.05 absolute mean NDCG@5 improvement in profiles with usable signals. Report inconclusive and negative outcomes alongside positive ones. If participant recruitment is unavailable, use documented expert judgments over synthetic profiles and limit conclusions to benchmark relevance. Relevance scores do not establish learning gains.

### RQ2 · How reliably does offline learning preserve progress?

- Compare an online-only baseline with the offline-enabled app for the same download-ready lesson and connectivity trace. Run at least 30 attempts across normal reconnect, app restart, temporary API failure, lost acknowledgement with retry, duplicate or out-of-order delivery, and access revocation. Record the Android device, app build, PDF size, network settings and reconnect definition.
- Measure offline lesson-open success, correct final outcomes, duplicate completion records and elapsed time from usable reconnect to confirmed state with the app foregrounded. Target successful local open for every valid complete download, zero lost or duplicate completions for accepted events, visible rejection for revoked access, and p95 confirmation within 10 seconds after the network and API become usable. Report baseline and offline outcomes per scenario.
- Preserve anonymized event traces and reproducible fixtures. Use synthetic accounts for fault injection. If volunteers contribute profiles or feedback, obtain institutional approval where required and document consent, access and retention before collection.

## Defense demonstration

Publish a course as an instructor. Switch to a student with topic preferences, inspect a recommendation and enroll. Download a lesson on Android, restart in airplane mode, complete it and reconnect. Verify progress on the web, pass a quiz, claim a certificate and open the instructor dashboard. Show the popularity fallback with FastAPI unavailable and present the measured ranking and synchronization results.
