import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createApp } from '../src/app.js';
import {
  Credentials,
  digestToken,
  opaqueToken,
} from '../src/auth/credentials.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { MediaStorage } from '../src/uploads/media-storage.js';

const databaseUrl = process.env.TEST_LEARNING_DATABASE_URL;

test(
  'progress, quiz attempts, assignments and analytics respect enrollment and ownership over HTTP',
  {
    skip:
      !databaseUrl &&
      'Set TEST_LEARNING_DATABASE_URL to a migrated disposable database',
  },
  async (context) => {
    const app = await createApp(
      {
        host: '127.0.0.1',
        port: 3001,
        logFormat: 'json',
        databaseUrl,
        redisUrl: undefined,
        auth: { jwtSecret: opaqueToken() },
        media: {
          bucket: 'private-test',
          region: 'us-east-1',
          credentials: { accessKeyId: 'fixture', secretAccessKey: 'fixture' },
        },
      },
      { logging: false },
    );
    context.after(() => app.close());
    const stored = new Map<string, Buffer>();
    const storage = app.get(MediaStorage);
    context.mock.method(
      storage,
      'put',
      async (
        key: string,
        path: string,
        type: string,
        length: number,
        sha256: string,
      ) => {
        const bytes = await readFile(path);
        assert.equal(type, 'application/pdf');
        assert.equal(bytes.length, length);
        assert.equal(createHash('sha256').update(bytes).digest('hex'), sha256);
        stored.set(key, bytes);
      },
    );
    context.mock.method(storage, 'download', async (key: string) => {
      assert.ok(stored.has(key));
      return {
        url: 'https://fixture.example.test/private-signed-pdf',
        expiresIn: 60,
      };
    });
    await app.listen(0, '127.0.0.1');
    const base = `${await app.getUrl()}/api/v1`;
    const prisma = app.get(PrismaService).client;
    const [connection] = await prisma.$queryRaw<{ timezone: string }[]>`
      SELECT current_setting('TimeZone') AS timezone
    `;
    assert.equal(connection?.timezone, 'UTC');
    const credentials = app.get(Credentials);
    const label = `assessment-${randomUUID()}`;

    async function actor(role: 'STUDENT' | 'INSTRUCTOR' | 'ADMIN') {
      const user = await prisma.user.create({
        data: {
          email: `${randomUUID()}@${label}.example.test`,
          displayName: role,
          passwordHash: 'fixture',
          emailVerifiedAt: new Date(),
          role: { connect: { code: role } },
          studentProfile: role === 'STUDENT' ? { create: {} } : undefined,
          instructorProfile: role === 'INSTRUCTOR' ? { create: {} } : undefined,
        },
      });
      const device = await prisma.userDevice.create({
        data: { userId: user.id, installationId: randomUUID() },
      });
      const session = await prisma.refreshSession.create({
        data: {
          userId: user.id,
          deviceId: device.id,
          tokenHash: digestToken(opaqueToken()),
          expiresAt: new Date(Date.now() + 300000),
        },
      });
      return {
        id: user.id,
        access: await credentials.sign(user.id, session.id),
      };
    }
    const instructor = await actor('INSTRUCTOR');
    const stranger = await actor('INSTRUCTOR');
    const student = await actor('STUDENT');
    const peer = await actor('STUDENT');
    const admin = await actor('ADMIN');
    const call = (
      method: string,
      path: string,
      access: string,
      payload?: object,
    ) =>
      fetch(`${base}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${access}`,
          ...(payload && { 'Content-Type': 'application/json' }),
        },
        body: payload ? JSON.stringify(payload) : undefined,
      });
    async function ok(response: Response, status = 200) {
      assert.equal(
        response.status,
        status,
        response.status !== status ? await response.text() : undefined,
      );
      return (await response.json()).data;
    }
    const category = await prisma.courseCategory.create({
      data: { slug: label, label },
    });
    const topic = await prisma.topic.create({ data: { slug: label, label } });
    const course = await prisma.course.create({
      data: {
        instructorId: instructor.id,
        categoryId: category.id,
        slug: label,
        title: label,
        level: 'BEGINNER',
        summary: 'Assessment fixture',
        topics: { create: { topicId: topic.id } },
      },
    });
    const authored = `/instructor/courses/${course.id}`;
    const learning = `/courses/${course.id}`;
    const section = await ok(
      await call('POST', `${authored}/sections`, instructor.access, {
        title: 'Section',
      }),
      201,
    );
    const lessonRoute = `${authored}/sections/${section.id}/lessons`;
    const video = await ok(
      await call('POST', lessonRoute, instructor.access, {
        title: 'Video',
        format: 'VIDEO',
        durationSeconds: 120,
      }),
      201,
    );
    // Previously authored text lessons must remain accessible to enrolled students.
    const text = await prisma.lesson.create({
      data: {
        courseId: course.id,
        sectionId: section.id,
        title: 'Text',
        format: 'TEXT',
        body: 'Read me',
        previewable: true,
        position: 2,
      },
    });
    const fixtureTime = new Date();
    const media = await prisma.mediaAsset.create({
      data: {
        uploadedById: instructor.id,
        objectKey: `fixture/${label}`,
        originalName: 'video.mp4',
        contentType: 'video/mp4',
        byteSize: 100n,
        sha256: 'a'.repeat(64),
        state: 'READY',
        createdAt: fixtureTime,
        readyAt: fixtureTime,
      },
    });
    await ok(
      await call(
        'POST',
        `${authored}/lessons/${video.id}/resources`,
        instructor.access,
        { assetId: media.id, label: 'Video' },
      ),
      201,
    );

    const quizInput = {
      title: 'Mixed quiz',
      lessonId: video.id,
      passPercent: 75,
      timeLimitSeconds: 60,
      randomizeQuestions: true,
      randomizeOptions: true,
      required: true,
      questions: [
        {
          kind: 'SINGLE',
          prompt: 'Single',
          explanation: 'Single explanation',
          options: [
            { text: 'A', correct: true },
            { text: 'B', correct: false },
          ],
        },
        {
          kind: 'MULTIPLE',
          prompt: 'Multiple',
          explanation: 'Multiple explanation',
          options: [
            { text: 'A', correct: true },
            { text: 'B', correct: true },
            { text: 'C', correct: false },
          ],
        },
        {
          kind: 'TRUE_FALSE',
          prompt: 'Boolean',
          options: [
            { text: 'True', correct: true },
            { text: 'False', correct: false },
          ],
        },
        {
          kind: 'SHORT_ANSWER',
          prompt: 'Manual',
          explanation: 'Manual explanation',
        },
      ],
    };
    assert.equal(
      (await call('POST', `${authored}/quizzes`, stranger.access, quizInput))
        .status,
      404,
    );
    assert.equal(
      (
        await call('POST', `${authored}/quizzes`, instructor.access, {
          ...quizInput,
          lessonId: randomUUID(),
        })
      ).status,
      404,
    );
    for (const [kind, input] of [
      ['quizzes', quizInput],
      [
        'assignments',
        {
          title: 'Temporary assignment',
          prompt: 'Write a summary',
          allowText: true,
        },
      ],
    ] as const) {
      const endpoint = `${authored}/${kind}`;
      const draft = await ok(
        await call('POST', endpoint, instructor.access, input),
        201,
      );
      const remove = () =>
        call('DELETE', `${endpoint}/${draft.id}`, instructor.access);
      assert.equal((await remove()).status, 204);
      assert.equal((await remove()).status, 404);
    }
    const quiz = await ok(
      await call('POST', `${authored}/quizzes`, instructor.access, quizInput),
      201,
    );
    assert.equal(
      (
        await call(
          'DELETE',
          `${authored}/lessons/${video.id}`,
          instructor.access,
        )
      ).status,
      409,
    );
    const assignment = await ok(
      await call('POST', `${authored}/assignments`, instructor.access, {
        title: 'Project',
        prompt: 'Submit your project',
        allowFile: true,
        allowText: true,
      }),
      201,
    );
    const otherAssignment = await ok(
      await call('POST', `${authored}/assignments`, instructor.access, {
        title: 'Another project',
        prompt: 'Submit your project',
        allowText: true,
      }),
      201,
    );
    await ok(await call('POST', `${authored}/submit`, instructor.access));
    await ok(
      await call('POST', `/admin/courses/${course.id}/approve`, admin.access, {
        reason: 'Reviewed',
      }),
    );
    await ok(await call('POST', `${authored}/publish`, instructor.access));
    assert.equal(
      (
        await call(
          'PUT',
          `${authored}/quizzes/${quiz.id}`,
          instructor.access,
          quizInput,
        )
      ).status,
      409,
    );
    assert.equal(
      (await call('GET', `${learning}/quizzes`, peer.access)).status,
      403,
    );

    const reportLesson = (id: string, reason: string) =>
      call('POST', `${learning}/lessons/${id}/reports`, student.access, {
        reason,
      });
    assert.equal((await reportLesson(video.id, 'Private video')).status, 403);
    const previewReport = await ok(
      await reportLesson(text.id, 'Review this preview.'),
      201,
    );

    const enrollment = await ok(
      await call('POST', `${learning}/enrollment`, student.access),
    );
    await ok(await call('POST', `${learning}/enrollment`, peer.access));
    const progressRoute = `${learning}/lessons/${video.id}/progress`;
    assert.equal(
      (
        await call('PUT', progressRoute, student.access, {
          expectedRevision: 0,
          positionSeconds: 121,
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await call(
          'PUT',
          `${learning}/lessons/${text.id}/progress`,
          student.access,
          { expectedRevision: 0, positionSeconds: 1 },
        )
      ).status,
      400,
    );
    const progress = await ok(
      await call('PUT', progressRoute, student.access, {
        expectedRevision: 0,
        positionSeconds: 50,
      }),
    );
    assert.equal(progress.revision, 1);
    assert.equal(progress.secondsSpent, 0);
    await prisma.lessonActivity.update({
      where: {
        enrollmentId_lessonId: {
          enrollmentId: enrollment.id,
          lessonId: video.id,
        },
      },
      data: {
        startedAt: new Date(Date.now() - 60000),
        lastSeenAt: new Date(Date.now() - 20000),
      },
    });
    const updates = await Promise.all(
      [12, 15].map((positionSeconds) =>
        call('PUT', progressRoute, student.access, {
          expectedRevision: 1,
          positionSeconds,
        }),
      ),
    );
    assert.deepEqual(updates.map(({ status }) => status).sort(), [200, 409]);
    const update = await ok(updates.find(({ status }) => status === 200)!);
    assert.ok(update.secondsSpent >= 19 && update.secondsSpent <= 30);
    const resume = await ok(
      await call('GET', `${learning}/resume`, student.access),
    );
    assert.equal(resume.positionSeconds, update.positionSeconds);
    assert.equal(resume.lesson.id, video.id);
    const finish = await ok(
      await call(
        'PUT',
        `${learning}/lessons/${video.id}/completion`,
        student.access,
      ),
    );
    assert.equal(finish.completion.percent, 50);
    const progressAfter = await ok(
      await call('GET', progressRoute, student.access),
    );
    assert.equal(progressAfter.completedAt, finish.completedAt);
    assert.equal(progressAfter.revision, 2);
    await ok(
      await call(
        'PUT',
        `${learning}/lessons/${text.id}/completion`,
        student.access,
      ),
    );

    const dashboard = await ok(
      await call('GET', '/me/learning-dashboard', student.access),
    );
    assert.ok(
      dashboard.recent.some(
        (item: { lessonId: string }) => item.lessonId === video.id,
      ),
    );
    assert.ok(
      dashboard.pendingAssignments.some(
        (item: { id: string }) => item.id === assignment.id,
      ),
    );
    assert.equal(
      (await call('GET', '/me/learning-dashboard', instructor.access)).status,
      403,
    );
    assert.equal(
      (await call('POST', `${learning}/certificate`, student.access)).status,
      409,
    );
    const suggestedCourse = await prisma.course.create({
      data: {
        title: 'Related course',
        slug: `${label}-related`,
        summary: 'Recommendation fixture',
        instructorId: instructor.id,
        categoryId: category.id,
        level: 'BEGINNER',
        status: 'PUBLISHED',
        reviewStatus: 'APPROVED',
        reviewReason: 'Fixture',
        submittedAt: fixtureTime,
        reviewedAt: fixtureTime,
        publishedAt: new Date(Date.now() + 1000),
        topics: { create: { topicId: topic.id } },
      },
    });
    const recommendations = await ok(
      await call('GET', '/me/recommendations', student.access),
    );
    assert.equal(recommendations[0].id, suggestedCourse.id);
    assert.equal(
      recommendations.some((item: { id: string }) => item.id === course.id),
      false,
    );
    const catalogPath = `/courses?category=${label}&limit=1`;
    const catalog = await ok(
      await call('GET', `${catalogPath}&sort=popular`, student.access),
    );
    assert.equal(catalog.items[0].id, course.id);
    const nextCatalog = await ok(
      await call(
        'GET',
        `${catalogPath}&sort=popular&cursor=${catalog.nextCursor}`,
        student.access,
      ),
    );
    assert.equal(nextCatalog.items[0].id, suggestedCourse.id);
    assert.equal(nextCatalog.nextCursor, null);
    const newestCatalog = await ok(
      await call('GET', `${catalogPath}&sort=newest`, student.access),
    );
    assert.equal(newestCatalog.items[0].id, suggestedCourse.id);

    const quizBase = `${learning}/quizzes/${quiz.id}/attempts`;
    const attemptKey = randomUUID();
    const started = await Promise.all(
      [1, 2].map(async () =>
        ok(await call('POST', quizBase, student.access, { attemptKey })),
      ),
    );
    assert.deepEqual(started[0], started[1]);
    const attempt = started[0];
    assert.equal(
      Date.parse(attempt.expiresAt) - Date.parse(attempt.startedAt),
      60000,
    );
    assert.doesNotMatch(
      JSON.stringify(attempt),
      /isCorrect|explanation|requestHash/,
    );
    const attemptRoute = `${quizBase}/${attempt.id}`;
    const opened = await ok(await call('GET', attemptRoute, student.access));
    assert.deepEqual(opened.responses, []);
    assert.deepEqual(opened.questions, attempt.questions);
    assert.ok(Date.parse(opened.serverNow));
    assert.doesNotMatch(
      JSON.stringify(opened),
      /isCorrect|explanation|requestHash/,
    );
    assert.equal((await call('GET', attemptRoute, peer.access)).status, 404);
    const assertRetakeBlocked = async (access: string) => {
      assert.equal(
        (await call('POST', quizBase, access, { attemptKey: randomUUID() }))
          .status,
        409,
      );
    };
    await assertRetakeBlocked(student.access);
    const [single, multiple, boolean, manual] = quiz.questions;
    const responses = [
      { questionId: single.id, optionIds: [single.options[0].id] },
      {
        questionId: multiple.id,
        optionIds: [multiple.options[0].id, multiple.options[1].id],
      },
      { questionId: boolean.id, optionIds: [boolean.options[1].id] },
      { questionId: manual.id, text: 'Written response' },
    ];
    const submit = `${attemptRoute}/submission`;
    assert.equal(
      (
        await call('PUT', submit, student.access, {
          responses: [
            { questionId: single.id, optionIds: [multiple.options[0].id] },
          ],
        })
      ).status,
      400,
    );
    const submitted = await ok(
      await call('PUT', submit, student.access, { responses }),
    );
    assert.equal(submitted.status, 'PENDING_GRADE');
    await assertRetakeBlocked(student.access);
    assert.equal(submitted.percent, null);
    assert.equal(
      submitted.responses[0].question.explanation,
      'Single explanation',
    );
    const manualGrade = `${authored}/quizzes/${quiz.id}/attempts/${attempt.id}/grade`;
    const grading = {
      answers: [
        { questionId: manual.id, correct: true, feedback: 'Good reasoning' },
      ],
    };
    assert.equal(
      (await call('PUT', manualGrade, stranger.access, grading)).status,
      404,
    );
    const result = await ok(
      await call('PUT', manualGrade, instructor.access, grading),
    );
    assert.equal(result.percent, 75);
    assert.equal(result.passed, true);
    assert.equal(result.responses[3].feedback, 'Good reasoning');
    const replay = responses
      .slice()
      .reverse()
      .map((item) => ({
        ...item,
        optionIds: item.optionIds?.slice().reverse(),
      }));
    assert.equal(
      (
        await ok(
          await call('PUT', submit, student.access, { responses: replay }),
        )
      ).percent,
      75,
    );
    assert.equal(
      (await call('PUT', submit, student.access, { responses: [] })).status,
      409,
    );
    await assertRetakeBlocked(student.access);
    const replayStart = await ok(
      await call('POST', quizBase, student.access, { attemptKey }),
    );
    assert.equal(replayStart.id, attempt.id);
    assert.equal(replayStart.questions, null);
    const expired = await ok(
      await call('POST', quizBase, peer.access, {
        attemptKey: randomUUID(),
      }),
    );
    await prisma.quizAttempt.update({
      where: { id: expired.id },
      data: {
        startedAt: new Date(Date.now() - 120000),
        expiresAt: new Date(Date.now() - 60000),
      },
    });
    await assertRetakeBlocked(peer.access);
    assert.equal(
      (
        await call('PUT', `${quizBase}/${expired.id}/submission`, peer.access, {
          responses,
        })
      ).status,
      410,
    );
    assert.equal(
      (
        await prisma.quizAttempt.findUniqueOrThrow({
          where: { id: expired.id },
        })
      ).status,
      'EXPIRED',
    );

    const work = `${learning}/assignments/${assignment.id}`;
    const instructorWork = `${authored}/assignments/${assignment.id}/submissions/${enrollment.id}`;
    assert.equal(
      (
        await call('PUT', `${work}/submission`, student.access, {
          expectedRevision: 0,
        })
      ).status,
      400,
    );
    assert.equal(
      (await call('POST', `${learning}/certificate`, student.access)).status,
      409,
    );
    const pdf = Buffer.from('%PDF-1.7\nassignment\n%%EOF\n');
    const file = await ok(
      await fetch(`${base}${work}/uploads?fileName=project.pdf`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${student.access}`,
          'Content-Type': 'application/pdf',
        },
        body: new Uint8Array(pdf),
      }),
      201,
    );
    assert.equal(
      (
        await call('PUT', `${work}/submission`, peer.access, {
          expectedRevision: 0,
          assetId: file.id,
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await call(
          'PUT',
          `${learning}/assignments/${otherAssignment.id}/submission`,
          student.access,
          { expectedRevision: 0, assetId: file.id },
        )
      ).status,
      404,
    );
    const submissions = await Promise.all(
      [0, 1].map(() =>
        call('PUT', `${work}/submission`, student.access, {
          expectedRevision: 0,
          assetId: file.id,
        }),
      ),
    );
    assert.deepEqual(submissions.map((r) => r.status).sort(), [200, 409]);
    const first = await ok(submissions.find((r) => r.ok)!);
    assert.equal(first.revision, 1);
    assert.equal(first.asset.id, file.id);
    assert.equal(
      (await ok(await call('GET', work, peer.access))).submission,
      null,
    );
    assert.equal(
      (
        await call('PUT', `${work}/submission`, student.access, {
          expectedRevision: 1,
          text: 'Replacement',
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await fetch(`${base}${work}/uploads?fileName=again.pdf`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${student.access}`,
            'Content-Type': 'application/pdf',
          },
          body: new Uint8Array(pdf),
        })
      ).status,
      409,
    );
    assert.equal(
      (await call('GET', `${work}/submission/download`, peer.access)).status,
      404,
    );
    await ok(await call('GET', `${work}/submission/download`, student.access));
    assert.equal(
      (await call('GET', `${instructorWork}/download`, stranger.access)).status,
      404,
    );
    await ok(
      await call('GET', `${instructorWork}/download`, instructor.access),
    );
    const grade = {
      expectedRevision: 1,
      gradePercent: 90,
      feedback: 'Well done',
    };
    assert.equal(
      (
        await call('PUT', `${instructorWork}/grade`, instructor.access, {
          ...grade,
          expectedRevision: 2,
        })
      ).status,
      409,
    );
    await ok(
      await call('PUT', `${instructorWork}/grade`, instructor.access, grade),
    );
    assert.equal(
      (await ok(await call('GET', work, student.access))).submission.feedback,
      'Well done',
    );
    assert.equal(
      (
        await call('PUT', `${work}/submission`, student.access, {
          expectedRevision: 1,
          text: 'Too late',
        })
      ).status,
      409,
    );
    const courseEnrollment = async () =>
      ok(await call('GET', `${learning}/enrollment`, student.access));
    assert.equal((await courseEnrollment()).pendingAssignments, 1);
    assert.equal(
      (await call('POST', `${learning}/certificate`, student.access)).status,
      409,
    );
    await ok(
      await call(
        'PUT',
        `${learning}/assignments/${otherAssignment.id}/submission`,
        student.access,
        { expectedRevision: 0, text: 'Final project' },
      ),
    );
    assert.equal((await courseEnrollment()).pendingAssignments, 0);

    const certificate = await ok(
      await call('POST', `${learning}/certificate`, student.access),
      201,
    );
    assert.equal(certificate.issuedCourseTitle, course.title);
    assert.equal(
      (
        await ok(
          await call('POST', `${learning}/certificate`, student.access),
          201,
        )
      ).reference,
      certificate.reference,
    );
    const certificates = await ok(
      await call('GET', '/me/certificates', student.access),
    );
    assert.equal(certificates.items[0].reference, certificate.reference);
    assert.deepEqual(
      (await ok(await call('GET', '/me/certificates', peer.access))).items,
      [],
    );

    const notifications = await ok(
      await call('GET', '/me/notifications', student.access),
    );
    assert.deepEqual(
      notifications.items.map((item: { kind: string }) => item.kind).sort(),
      ['ASSIGNMENT_GRADED', 'QUIZ_GRADED'],
    );
    const unreadCount = async (access: string) =>
      (await ok(await call('GET', '/me/notifications?limit=1', access)))
        .unreadCount;
    assert.equal(await unreadCount(student.access), 2);
    assert.equal(await unreadCount(peer.access), 0);
    const notificationRoute = `/me/notifications/${notifications.items[0].id}/read`;
    assert.equal(
      (await call('PATCH', notificationRoute, peer.access)).status,
      404,
    );
    const marked = await ok(
      await call('PATCH', notificationRoute, student.access),
    );
    assert.ok(marked.readAt);
    assert.equal(
      (await ok(await call('PATCH', notificationRoute, student.access))).readAt,
      marked.readAt,
    );
    assert.equal(await unreadCount(student.access), 1);
    await ok(
      await call(
        'PATCH',
        `/me/notifications/${notifications.items[1].id}/read`,
        student.access,
      ),
    );
    assert.equal(await unreadCount(student.access), 0);
    const scores = await ok(
      await call('GET', '/me/learning-dashboard', student.access),
    );
    assert.ok(
      scores.scores.some((item: { id: string }) => item.id === attempt.id),
    );

    const roster = await ok(
      await call('GET', `${authored}/enrollments`, instructor.access),
    );
    assert.equal(
      roster.items.find((item: { id: string }) => item.id === enrollment.id)
        .completedLessons,
      2,
    );
    assert.equal(
      (await call('GET', `${authored}/enrollments`, stranger.access)).status,
      404,
    );
    assert.equal(
      (await call('GET', `${authored}/enrollments`, student.access)).status,
      403,
    );

    const videoReport = await ok(
      await reportLesson(video.id, 'Review this video.'),
      201,
    );
    assert.equal(
      (await ok(await reportLesson(video.id, 'Duplicate'), 201)).id,
      videoReport.id,
    );
    assert.notEqual(videoReport.id, previewReport.id);
    assert.equal(
      (await reportLesson(randomUUID(), 'Missing lesson')).status,
      404,
    );
    const reportPath = `${learning}/reports`;
    const report = await ok(
      await call('POST', reportPath, student.access, {
        reason: 'Please review this course.',
      }),
      201,
    );
    assert.equal(
      (
        await ok(
          await call('POST', reportPath, student.access, {
            reason: 'Duplicate report',
          }),
          201,
        )
      ).id,
      report.id,
    );
    assert.equal(
      (await call('GET', '/admin/reports', instructor.access)).status,
      403,
    );
    const openReports = await ok(
      await call('GET', '/admin/reports?status=open', admin.access),
    );
    const reportedVideo = openReports.items.find(
      (item: { id: string }) => item.id === videoReport.id,
    );
    assert.deepEqual(reportedVideo.lesson, {
      id: video.id,
      title: video.title,
    });
    assert.equal(reportedVideo.reason, 'Review this video.');
    assert.equal(
      openReports.items.find((item: { id: string }) => item.id === report.id)
        .lesson,
      null,
    );
    await ok(
      await call('PATCH', `/admin/reports/${videoReport.id}`, admin.access, {
        reason: 'Checked the video.',
        notifyReporter: true,
      }),
    );
    assert.ok(
      openReports.items.some((item: { id: string }) => item.id === report.id),
    );
    assert.equal(
      (
        await call('PATCH', `/admin/reports/${report.id}`, student.access, {
          reason: 'Ignore',
        })
      ).status,
      403,
    );
    await ok(
      await call('PATCH', `/admin/reports/${report.id}`, admin.access, {
        reason: 'Reviewed the curriculum.',
      }),
    );
    assert.equal(
      (
        await call('PATCH', `/admin/reports/${report.id}`, admin.access, {
          reason: 'Duplicate resolution',
          notifyReporter: true,
        })
      ).status,
      409,
    );
    const studentInbox = await ok(
      await call('GET', '/me/notifications', student.access),
    );
    assert.equal(studentInbox.unreadCount, 1);
    assert.equal(studentInbox.items[0].kind, 'REPORT_RESPONSE');
    assert.equal(
      studentInbox.items[0].message,
      `Admin reply to your report on “${course.title} — ${video.title}”\nChecked the video.`,
    );
    assert.equal(await unreadCount(peer.access), 0);

    const instructorReport = await ok(
      await call('POST', reportPath, stranger.access, {
        reason: 'Review the introduction.',
      }),
      201,
    );
    const reply = 'A'.repeat(500);
    const replyPath = `/admin/reports/${instructorReport.id}`;
    const replies = await Promise.all(
      [1, 2].map(() =>
        call('PATCH', replyPath, admin.access, {
          reason: reply,
          notifyReporter: true,
        }),
      ),
    );
    assert.deepEqual(replies.map((r) => r.status).sort(), [200, 409]);
    const inbox = await ok(
      await call('GET', '/me/notifications', stranger.access),
    );
    assert.equal(inbox.unreadCount, 1);
    assert.equal(inbox.items.length, 1);
    assert.equal(
      inbox.items[0].message,
      `Admin reply to your report on “${course.title}”\n${reply}`,
    );
    const readReply = `/me/notifications/${inbox.items[0].id}/read`;
    assert.equal((await call('PATCH', readReply, student.access)).status, 404);
    await ok(await call('PATCH', readReply, stranger.access));
    assert.equal(await unreadCount(stranger.access), 0);
    assert.equal(await unreadCount(student.access), 1);
    const resolvedReports = await ok(
      await call('GET', '/admin/reports?status=resolved', admin.access),
    );
    assert.equal(
      resolvedReports.items.find(
        (item: { id: string }) => item.id === report.id,
      ).resolution,
      'Reviewed the curriculum.',
    );

    const platform = await ok(
      await call('GET', '/admin/analytics/overview', admin.access),
    );
    assert.equal(platform.activity.length, 14);
    assert.ok(
      platform.students >= 2 &&
        platform.instructors >= 2 &&
        platform.publishedCourses >= 1,
    );
    assert.ok(
      platform.activity.some(
        (point: { enrollments: number }) => point.enrollments >= 2,
      ),
    );
    assert.equal(
      (await call('GET', '/admin/analytics/overview', instructor.access))
        .status,
      403,
    );
    const analytics = await ok(
      await call('GET', `/me/courses/${course.id}/analytics`, student.access),
    );
    assert.equal(analytics.completionPercent, 100);
    assert.equal(analytics.attempts, 1);
    assert.equal(analytics.meanBestQuizPercent, 75);
    assert.ok(analytics.secondsSpent >= 19);
    const instructorAnalytics = await ok(
      await call('GET', `${authored}/analytics`, instructor.access),
    );
    assert.equal(instructorAnalytics.enrollments, 2);
    assert.equal(instructorAnalytics.completionPercent, 50);
    assert.equal(
      (await call('GET', `${authored}/analytics`, stranger.access)).status,
      404,
    );
    const topics = await ok(
      await call('GET', '/me/analytics/topics', student.access),
    );
    assert.equal(topics.items[0].topic.id, topic.id);
    assert.equal(topics.items[0].meanBestQuizPercent, 75);
    assert.equal(
      (await call('GET', '/admin/analytics/learning', student.access)).status,
      403,
    );
    await ok(await call('GET', '/admin/analytics/learning', admin.access));

    // A course without assignments needs no submissions.
    const courseId = suggestedCourse.id;
    const standalone = await prisma.courseSection.create({
      data: { courseId, title: 'Introduction', position: 1 },
    });
    const lesson = await prisma.lesson.create({
      data: {
        courseId,
        sectionId: standalone.id,
        title: 'Welcome',
        body: 'Welcome',
        position: 1,
      },
    });
    const baseCourse = `/courses/${courseId}`;
    await ok(await call('POST', `${baseCourse}/enrollment`, peer.access));
    await ok(
      await call(
        'PUT',
        `${baseCourse}/lessons/${lesson.id}/completion`,
        peer.access,
      ),
    );
    await ok(await call('POST', `${baseCourse}/certificate`, peer.access), 201);
  },
);
