import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import sharp from 'sharp';
import { createApp } from '../src/app.js';
import {
  Credentials,
  opaqueToken,
  digestToken,
} from '../src/auth/credentials.js';
import { PrismaService } from '../src/database/prisma.service.js';

const databaseUrl = process.env.TEST_COURSE_DATABASE_URL;

test(
  'course authoring, approval, enrollment, and S3-backed delivery over HTTP',
  {
    skip:
      !databaseUrl &&
      'Set TEST_COURSE_DATABASE_URL to a migrated disposable database',
  },
  async (context) => {
    const objects = new Map<string, Buffer>();
    let rejectUpload = false;
    const objectServer = createServer(async (request, response) => {
      try {
        const url = new URL(request.url ?? '/', 'http://test');
        if (request.method === 'PUT') {
          assert.match(
            request.headers.authorization ?? '',
            /^AWS4-HMAC-SHA256/,
          );
          const bytes: Buffer[] = [];
          for await (const part of request) bytes.push(part);
          const body = Buffer.concat(bytes);
          assert.equal(
            request.headers['x-amz-checksum-sha256'],
            createHash('sha256').update(body).digest('base64'),
          );
          assert.equal(Number(request.headers['content-length']), body.length);
          if (rejectUpload) {
            rejectUpload = false;
            response
              .writeHead(500, { 'Content-Type': 'application/xml' })
              .end('<Error><Code>InternalError</Code></Error>');
            return;
          }
          objects.set(url.pathname, body);
          response.writeHead(200).end();
        } else if (request.method === 'DELETE') {
          assert.match(
            request.headers.authorization ?? '',
            /^AWS4-HMAC-SHA256/,
          );
          objects.delete(url.pathname);
          response.writeHead(204).end();
        } else if (
          request.method === 'GET' &&
          url.searchParams.has('X-Amz-Signature') &&
          objects.has(url.pathname)
        ) {
          assert.equal(url.searchParams.get('X-Amz-Expires'), '60');
          assert.equal(
            url.searchParams.get('response-cache-control'),
            'private, no-store',
          );
          response.writeHead(200).end(objects.get(url.pathname));
        } else {
          response.writeHead(403).end();
        }
      } catch {
        response.writeHead(400).end();
      }
    });
    await new Promise<void>((resolve) =>
      objectServer.listen(0, '127.0.0.1', resolve),
    );
    const endpoint = `http://127.0.0.1:${(objectServer.address() as AddressInfo).port}`;
    context.after(() => {
      objectServer.closeAllConnections();
      return new Promise<void>((resolve) =>
        objectServer.close(() => resolve()),
      );
    });
    const app = await createApp(
      {
        host: '127.0.0.1',
        port: 3001,
        logFormat: 'json',
        databaseUrl,
        redisUrl: undefined,
        auth: { jwtSecret: opaqueToken() },
        media: {
          endpoint,
          region: 'us-east-1',
          bucket: 'private-test',
          credentials: {
            accessKeyId: 'fixture-access',
            secretAccessKey: 'fixture-secret',
          },
        },
      },
      { logging: false },
    );
    context.after(() => app.close());
    await app.listen(0, '127.0.0.1');
    const base = `${await app.getUrl()}/api/v1`;
    const prisma = app.get(PrismaService).client;
    const credentials = app.get(Credentials);
    const tag = `course-${randomUUID()}`;

    async function actor(role: 'STUDENT' | 'INSTRUCTOR' | 'ADMIN') {
      const user = await prisma.user.create({
        data: {
          email: `${randomUUID()}@${tag}.example.test`,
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
          expiresAt: new Date(Date.now() + 300_000),
        },
      });
      return {
        id: user.id,
        access: await credentials.sign(user.id, session.id),
      };
    }
    const admin = await actor('ADMIN');
    const owner = await actor('INSTRUCTOR');
    const stranger = await actor('INSTRUCTOR');
    const student = await actor('STUDENT');
    const otherStudent = await actor('STUDENT');
    const request = (
      method: string,
      path: string,
      access?: string,
      payload?: object,
    ) =>
      fetch(`${base}${path}`, {
        method,
        headers: {
          ...(access && { Authorization: `Bearer ${access}` }),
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
      return status === 204 ? undefined : (await response.json()).data;
    }
    const author = (method: string, path: string, payload?: object) =>
      request(method, `/instructor/courses${path}`, owner.access, payload);
    const review = (path: string, reason: string, access = admin.access) =>
      request('POST', `/admin/courses${path}`, access, { reason });
    const unused = await ok(
      await request('POST', '/admin/categories', admin.access, {
        slug: randomUUID(),
        label: 'Temporary category',
      }),
      201,
    );
    await ok(
      await request('DELETE', `/admin/categories/${unused.id}`, admin.access),
      204,
    );
    assert.equal(
      await prisma.courseCategory.findUnique({ where: { id: unused.id } }),
      null,
    );
    const category = await ok(
      await request('POST', '/admin/categories', admin.access, {
        slug: tag,
        label: 'Programming',
      }),
      201,
    );
    const topic = await ok(
      await request('POST', '/admin/topics', admin.access, {
        slug: tag,
        label: tag,
      }),
      201,
    );
    const input = {
      title: `Learning ${tag}`,
      objectives: ['Understand the basics'],
      thumbnailUrl: 'https://images.example.test/thumbnail.png',
      slug: tag,
      summary: 'Course summary',
      level: 'BEGINNER',
      categoryId: category.id,
      topicIds: [topic.id],
    };
    assert.equal(
      (await request('POST', '/instructor/courses', student.access, input))
        .status,
      403,
    );
    assert.equal(
      (await author('POST', '', { ...input, instructorId: stranger.id }))
        .status,
      400,
    );
    const image = await sharp({
      create: { width: 1200, height: 600, channels: 3, background: 'blue' },
    })
      .png()
      .toBuffer();
    const withImage = {
      ...input,
      slug: `image-${tag}`,
      thumbnailUrl: undefined,
      thumbnailImage: image.toString('base64'),
    };
    assert.equal(
      (
        await author('POST', '', {
          ...withImage,
          thumbnailImage: 'bm90YW5pbWFnZQ==',
        })
      ).status,
      400,
    );
    const draft = await ok(await author('POST', '', withImage), 201);
    const imagePath = (url: string) => url.replace(/^\/api\/platform/, '');
    assert.match(draft.thumbnailUrl, /^\/api\/platform\/courses\/thumbnails\//);
    const downloaded = await request('GET', imagePath(draft.thumbnailUrl));
    assert.equal(downloaded.status, 200);
    assert.equal(downloaded.headers.get('content-type'), 'image/webp');
    const metadata = await sharp(
      Buffer.from(await downloaded.arrayBuffer()),
    ).metadata();
    assert.equal(metadata.width, 960);
    const edit = (data: object) => author('PATCH', `/${draft.id}`, data);
    assert.equal(
      (await ok(await edit({ title: 'Renamed' }))).thumbnailUrl,
      draft.thumbnailUrl,
    );
    const replacement = await ok(
      await edit({ thumbnailImage: withImage.thumbnailImage }),
    );
    assert.notEqual(replacement.thumbnailUrl, draft.thumbnailUrl);
    assert.equal(
      (await request('GET', imagePath(draft.thumbnailUrl))).status,
      404,
    );
    assert.equal(
      (await ok(await edit({ thumbnailUrl: null }))).thumbnailUrl,
      null,
    );
    assert.equal(
      (await request('GET', imagePath(replacement.thumbnailUrl))).status,
      404,
    );
    const course = await ok(await author('POST', '', input), 201);
    assert.deepEqual(course.objectives, input.objectives);
    assert.equal(course.thumbnailUrl, input.thumbnailUrl);
    assert.equal(
      (
        await author('PATCH', `/${course.id}`, {
          thumbnailUrl: 'http://example.test/image.png',
        })
      ).status,
      400,
    );
    const id = course.id;
    const path = `/${id}`;
    const publicPath = `/courses${path}`;
    assert.equal((await request('GET', publicPath)).status, 404);
    assert.equal(
      (
        await request('PATCH', `/instructor/courses${path}`, stranger.access, {
          title: 'Forbidden',
        })
      ).status,
      404,
    );
    assert.equal((await author('POST', `${path}/publish`)).status, 409);
    assert.equal((await author('POST', `${path}/submit`)).status, 409);

    const section = await ok(
      await author('POST', `${path}/sections`, { title: 'Basics' }),
      201,
    );
    const other = await ok(
      await author('POST', `${path}/sections`, { title: 'Second' }),
      201,
    );
    const order = await ok(
      await author('PUT', `${path}/sections/order`, {
        ids: [other.id, section.id],
      }),
    );
    assert.deepEqual(
      order.map(({ id }: { id: string }) => id),
      [other.id, section.id],
    );
    assert.equal(
      (await author('PUT', `${path}/sections/order`, { ids: [other.id] }))
        .status,
      400,
    );
    await ok(
      await author('PATCH', `${path}/sections/${section.id}`, {
        title: 'Updated basics',
      }),
    );
    const lessons = `${path}/sections/${section.id}/lessons`;
    assert.equal(
      (await author('POST', lessons, { title: 'Reading', format: 'TEXT' }))
        .status,
      400,
    );
    const preview = await ok(
      await author('POST', lessons, {
        title: 'Preview',
        format: 'DOCUMENT',
        body: 'Public excerpt',
        previewable: true,
      }),
      201,
    );
    const document = await ok(
      await author('POST', lessons, {
        title: 'Private worksheet',
        format: 'DOCUMENT',
      }),
      201,
    );
    const video = await ok(
      await author('POST', lessons, { title: 'Video', format: 'VIDEO' }),
      201,
    );
    assert.equal(
      (await author('PATCH', `${path}/lessons/${video.id}`, { format: 'TEXT' }))
        .status,
      400,
    );
    const removed = await ok(
      await author('POST', `${path}/sections/${other.id}/lessons`, {
        title: 'Remove me',
        body: 'temporary',
      }),
      201,
    );
    assert.equal(removed.format, 'VIDEO');
    await ok(await author('DELETE', `${path}/sections/${other.id}`), 204);
    assert.equal(
      await prisma.lesson.findUnique({ where: { id: removed.id } }),
      null,
    );
    const ordered = await ok(
      await author('PUT', `${lessons}/order`, {
        ids: [video.id, preview.id, document.id],
      }),
    );
    assert.equal(ordered[0].id, video.id);
    await ok(
      await author('PATCH', `${path}/lessons/${document.id}`, {
        body: 'Private notes',
      }),
    );
    assert.equal((await author('POST', `${path}/submit`)).status, 409);

    const pdf = Buffer.from('%PDF-1.7\nfixture\n%%EOF\n');
    const previewPdf = Buffer.from('%PDF-1.7\npublic preview\n%%EOF\n');
    const quicktime = Buffer.from(
      '0000001466747970717420200000020071742020',
      'hex',
    );
    const upload = (type: string, body: Buffer, access = owner.access) =>
      fetch(`${base}/uploads?fileName=lesson-file`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${access}`, 'Content-Type': type },
        body: new Uint8Array(body),
      });
    assert.equal(
      (await upload('application/pdf', pdf, student.access)).status,
      403,
    );
    assert.equal(
      (await upload('application/pdf', Buffer.from('not a PDF'))).status,
      415,
    );
    rejectUpload = true;
    assert.equal((await upload('application/pdf', pdf)).status, 503);
    assert.equal(
      await prisma.mediaAsset.count({
        where: { uploadedById: owner.id, state: 'DELETED' },
      }),
      1,
    );
    const pdfAsset = await ok(await upload('application/pdf', pdf), 201);
    const videoAsset = await ok(await upload('video/mp4', quicktime), 201);
    assert.equal(videoAsset.contentType, 'video/quicktime');
    const publicAsset = await ok(
      await upload('application/pdf', previewPdf),
      201,
    );
    const foreignAsset = await ok(
      await upload('application/pdf', pdf, stranger.access),
      201,
    );
    assert.equal(
      pdfAsset.sha256,
      createHash('sha256').update(pdf).digest('hex'),
    );
    assert.equal(pdfAsset.objectKey, undefined);
    const link = (lesson: string, assetId: string) =>
      author('POST', `${path}/lessons/${lesson}/resources`, {
        assetId,
        label: 'Resource',
      });
    assert.equal((await link(document.id, foreignAsset.id)).status, 404);
    const temporary = await ok(
      await author('POST', lessons, {
        title: 'Temporary lesson',
        body: 'Temporary',
      }),
      201,
    );
    const attempts = await Promise.all([
      link(temporary.id, pdfAsset.id),
      link(temporary.id, publicAsset.id),
    ]);
    assert.deepEqual(
      attempts.map((response) => response.status).sort(),
      [201, 409],
    );
    const attachment = await ok(
      attempts.find((response) => response.status === 201)!,
      201,
    );
    assert.equal(
      await prisma.lessonResource.count({ where: { lessonId: temporary.id } }),
      1,
    );
    const lessonPath = `${path}/lessons/${temporary.id}`;
    await ok(
      await author('DELETE', `${lessonPath}/resources/${attachment.id}`),
      204,
    );
    assert.equal(
      await prisma.lessonResource.findUnique({ where: { id: attachment.id } }),
      null,
    );
    const replacementFile = await ok(
      await link(temporary.id, videoAsset.id),
      201,
    );
    assert.notEqual(replacementFile.id, attachment.id);
    await ok(await author('DELETE', lessonPath), 204);
    assert.equal(
      await prisma.lesson.findUnique({ where: { id: temporary.id } }),
      null,
    );
    const resource = await ok(await link(document.id, pdfAsset.id), 201);
    const videoResource = await ok(await link(video.id, videoAsset.id), 201);
    const previewResource = await ok(
      await link(preview.id, publicAsset.id),
      201,
    );
    assert.equal(
      (await ok(await author('GET', `${path}/lessons/${document.id}`))).body,
      'Private notes',
    );
    assert.equal(
      (
        await ok(
          await request(
            'GET',
            `/admin/courses${path}/lessons/${document.id}`,
            admin.access,
          ),
        )
      ).body,
      'Private notes',
    );
    assert.equal((await link(document.id, pdfAsset.id)).status, 409);

    assert.equal(
      (await ok(await author('POST', `${path}/submit`))).reviewStatus,
      'PENDING',
    );
    assert.equal(
      (
        await author('PATCH', `${path}/lessons/${preview.id}`, {
          body: 'Changed',
        })
      ).status,
      409,
    );
    assert.equal(
      (await review(`${path}/approve`, 'Self approve', owner.access)).status,
      403,
    );
    const queue = await ok(
      await request('GET', '/admin/courses', admin.access),
    );
    assert.ok(queue.items.some((item: { id: string }) => item.id === id));
    const privateDownload = `/lessons/${document.id}/resources/${resource.id}/download`;
    await ok(
      await request(
        'GET',
        `/admin/courses${path}${privateDownload}`,
        admin.access,
      ),
    );
    assert.equal(
      (await ok(await review(`${path}/reject`, 'Revise the summary')))
        .reviewStatus,
      'REJECTED',
    );
    assert.equal(
      (await ok(await author('PATCH', path, { summary: 'Revised summary' })))
        .reviewStatus,
      'UNSUBMITTED',
    );
    await ok(await author('POST', `${path}/submit`));
    await ok(await review(`${path}/approve`, 'Approved for publication'));
    await ok(
      await author('PATCH', `${path}/lessons/${preview.id}`, {
        previewable: true,
      }),
    );
    assert.equal((await author('POST', `${path}/publish`)).status, 409);
    await ok(await author('POST', `${path}/submit`));
    await ok(await review(`${path}/approve`, 'Reviewed latest draft'));
    await ok(await author('POST', `${path}/publish`));
    assert.equal(
      (
        await author('PATCH', `${path}/lessons/${preview.id}`, {
          previewable: false,
        })
      ).status,
      409,
    );

    const timing = await ok(
      await author('PATCH', `${path}/lessons/${video.id}`, {
        durationSeconds: 120,
      }),
    );
    assert.equal(timing.durationSeconds, 120);
    assert.equal(
      (
        await author('PATCH', `${path}/lessons/${video.id}`, {
          durationSeconds: 150,
        })
      ).status,
      409,
    );

    const publicCourse = await ok(await request('GET', publicPath));
    assert.equal(publicCourse.sections[0].lessons[0].id, video.id);
    assert.equal(publicCourse.sections[0].lessons[1].body, undefined);
    assert.equal(publicCourse.sections[0].lessons[1].resources, undefined);
    const filter = `/courses?category=${tag}&topic=${tag}&search=${tag}&level=BEGINNER&limit=1`;
    const initial = await ok(await request('GET', filter));
    assert.equal(initial.items[0].id, id);
    assert.equal(initial.nextCursor, null);
    assert.equal((await request('GET', '/courses?cursor=invalid')).status, 400);
    const second = await ok(
      await author('POST', '', { ...input, slug: `${tag}-second` }),
      201,
    );
    const secondPath = `/${second.id}`;
    const secondSection = await ok(
      await author('POST', `${secondPath}/sections`, { title: 'Only section' }),
      201,
    );
    const secondLesson = await ok(
      await author(
        'POST',
        `${secondPath}/sections/${secondSection.id}/lessons`,
        { title: 'Only lesson', format: 'DOCUMENT' },
      ),
      201,
    );
    await ok(
      await author(
        'POST',
        `${secondPath}/lessons/${secondLesson.id}/resources`,
        { assetId: pdfAsset.id, label: 'Worksheet' },
      ),
      201,
    );
    await ok(await author('POST', `${secondPath}/submit`));
    await ok(await review(`${secondPath}/approve`, 'Ready'));
    await ok(await author('POST', `${secondPath}/publish`));
    const pageOne = await ok(await request('GET', filter));
    assert.equal(pageOne.items[0].id, second.id);
    const pageTwo = await ok(
      await request('GET', `${filter}&cursor=${pageOne.nextCursor}`),
    );
    assert.equal(pageTwo.items[0].id, id);
    assert.equal(pageTwo.nextCursor, null);
    await ok(await author('POST', `${secondPath}/archive`));

    const previewPath = `${publicPath}/previews/${preview.id}`;
    assert.equal(
      (await ok(await request('GET', previewPath))).body,
      'Public excerpt',
    );
    assert.equal(
      (await request('GET', `${publicPath}/previews/${document.id}`)).status,
      404,
    );
    assert.equal(
      (await request('GET', `${previewPath}/resources/${resource.id}/download`))
        .status,
      404,
    );
    const grant = await ok(
      await request(
        'GET',
        `${previewPath}/resources/${previewResource.id}/download`,
      ),
    );
    assert.equal(grant.expiresIn, 60);
    assert.equal(
      new URL(grant.url).searchParams.get('response-content-disposition'),
      'attachment',
    );
    assert.deepEqual(
      Buffer.from(await (await fetch(grant.url)).arrayBuffer()),
      previewPdf,
    );
    assert.equal(
      (await fetch(new URL(grant.url).origin + new URL(grant.url).pathname))
        .status,
      403,
    );
    assert.equal(
      (await request('GET', `${publicPath}${privateDownload}`)).status,
      401,
    );
    assert.equal(
      (
        await request(
          'GET',
          `${publicPath}${privateDownload}`,
          otherStudent.access,
        )
      ).status,
      403,
    );

    const enroll = () =>
      request('POST', `${publicPath}/enrollment`, student.access);
    const enrollments = await Promise.all([enroll(), enroll()]).then(
      (responses) => Promise.all(responses.map((response) => ok(response))),
    );
    assert.equal(enrollments[0].id, enrollments[1].id);
    assert.equal(
      (
        await ok(
          await request(
            'GET',
            `${publicPath}/lessons/${document.id}`,
            student.access,
          ),
        )
      ).body,
      'Private notes',
    );
    await ok(
      await request('GET', `${publicPath}${privateDownload}`, student.access),
    );
    const videoPath = `${publicPath}/lessons/${video.id}/resources/${videoResource.id}/download`;
    const savePath = `${videoPath}?disposition=attachment`;
    assert.equal(
      (await request('GET', savePath, otherStudent.access)).status,
      403,
    );
    const stream = await ok(await request('GET', videoPath, student.access));
    assert.equal(
      new URL(stream.url).searchParams.get('response-content-disposition'),
      'inline',
    );
    const saved = await ok(await request('GET', savePath, student.access));
    assert.equal(
      new URL(saved.url).searchParams.get('response-content-disposition'),
      'attachment; filename="lesson-file.mov"',
    );
    assert.deepEqual(
      Buffer.from(await (await fetch(saved.url)).arrayBuffer()),
      quicktime,
    );
    const completion = (lesson: string) =>
      request(
        'PUT',
        `${publicPath}/lessons/${lesson}/completion`,
        student.access,
      );
    const repeated = await Promise.all([
      completion(preview.id),
      completion(preview.id),
    ]).then((responses) =>
      Promise.all(responses.map((response) => ok(response))),
    );
    assert.equal(repeated[0].completedAt, repeated[1].completedAt);
    await ok(await completion(document.id));
    assert.equal(
      (await ok(await completion(video.id))).completion.completed,
      true,
    );
    const personal = await ok(
      await request('GET', '/me/enrollments', student.access),
    );
    assert.deepEqual(personal.items[0].completion, {
      completedLessons: 3,
      totalLessons: 3,
      percent: 100,
      completed: true,
    });
    assert.equal(
      (await request('GET', `${publicPath}/enrollment`, otherStudent.access))
        .status,
      404,
    );

    await ok(await author('POST', `${path}/unpublish`));
    assert.equal((await request('GET', previewPath)).status, 404);
    assert.equal((await completion(video.id)).status, 404);
    await ok(await author('POST', `${path}/publish`));
    await ok(await review(`${path}/hide`, 'Temporary moderation'));
    assert.equal((await enroll()).status, 404);
    assert.equal((await author('POST', `${path}/publish`)).status, 409);
    await ok(await review(`${path}/restore`, 'Resolved'));
    await ok(await author('POST', `${path}/archive`));
    assert.equal((await request('GET', publicPath)).status, 404);
    assert.equal(
      (
        await ok(
          await request('GET', `${publicPath}/enrollment`, student.access),
        )
      ).completion.completed,
      true,
    );
    assert.equal(
      (
        await request(
          'DELETE',
          `/admin/categories/${category.id}`,
          admin.access,
        )
      ).status,
      409,
    );
    const events = await prisma.auditEvent.findMany({
      where: { courseId: id },
      select: { action: true },
    });
    assert.deepEqual(events.map(({ action }) => action).sort(), [
      'APPROVE_COURSE',
      'APPROVE_COURSE',
      'HIDE_COURSE',
      'REJECT_COURSE',
      'RESTORE_COURSE',
    ]);
  },
);
