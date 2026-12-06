import { serverTime } from '../database/database-time.js';
import { requireActiveActor } from '../auth/account-lock.js';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, open, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  BadRequestException,
  HttpException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { Prisma } from '../../generated/prisma/client.js';
import type { Actor } from '../auth/authorization.js';
import { PrismaService } from '../database/prisma.service.js';
import {
  uploadHeaders,
  validateSignature,
  type MediaType,
} from './media-policy.js';
import { MediaStorage } from './media-storage.js';

interface AssignmentUpload {
  assignmentId: string;
  authorize(tx: Prisma.TransactionClient): Promise<void>;
}

@Injectable()
export class UploadsService {
  private readonly logger = new Logger(UploadsService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(MediaStorage) private readonly storage: MediaStorage,
  ) {}

  async upload(
    actor: Actor,
    fileName: string,
    request: Request,
    assignment?: AssignmentUpload,
  ) {
    const { contentType: declaredType, size } = uploadHeaders(
      request.get('content-type'),
      request.get('content-length'),
      request.get('content-encoding'),
    );
    if (assignment && declaredType !== 'application/pdf') {
      throw new UnsupportedMediaTypeException(
        'Assignment uploads require a PDF',
      );
    }
    this.storage.assertConfigured();
    if (assignment)
      await this.prisma.transaction((tx) => assignment.authorize(tx));
    const directory = await mkdtemp(join(tmpdir(), 'edubridge-upload-'));
    const path = join(directory, 'blob');
    try {
      const { contentType, sha256 } = await this.receive(
        request,
        path,
        declaredType,
        size,
      );
      const objectKey = `course-assets/${randomUUID()}`;
      const asset = await this.prisma.transaction(async (tx) => {
        await (assignment
          ? assignment.authorize(tx)
          : requireActiveActor(tx, actor));
        return tx.mediaAsset.create({
          data: {
            uploadedById: actor.userId,
            objectKey,
            originalName: fileName,
            contentType,
            assignmentUploadId: assignment?.assignmentId,
          },
          select: { id: true },
        });
      });
      try {
        await this.storage.put(objectKey, path, contentType, size, sha256);
        const ready = await this.prisma.transaction(async (tx) => {
          await (assignment
            ? assignment.authorize(tx)
            : requireActiveActor(tx, actor));
          return tx.mediaAsset.update({
            where: { id: asset.id, state: 'PENDING' },
            data: {
              state: 'READY',
              readyAt: await serverTime(tx),
              byteSize: BigInt(size),
              sha256,
            },
            select: {
              id: true,
              originalName: true,
              contentType: true,
              readyAt: true,
            },
          });
        });
        return { ...ready, byteSize: size, sha256 };
      } catch (error) {
        await this.discardPending(asset.id, objectKey);
        if (error instanceof HttpException) throw error;
        this.logger.warn({ event: 'media.upload_failed', assetId: asset.id });
        throw new ServiceUnavailableException(
          'Media upload could not be finalized',
        );
      }
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }

  private async receive(
    request: Request,
    path: string,
    type: MediaType,
    expected: number,
  ) {
    const digest = createHash('sha256');
    const file = await open(path, 'wx+', 0o600);
    let received = 0;
    try {
      for await (const chunk of request as AsyncIterable<Buffer>) {
        received += chunk.length;
        if (received > expected)
          throw new BadRequestException(
            'Upload length does not match Content-Length',
          );
        digest.update(chunk);
        await file.writeFile(chunk);
      }
      if (received !== expected)
        throw new BadRequestException(
          'Upload length does not match Content-Length',
        );
      const head = Buffer.alloc(
        type === 'text/vtt' ? received : Math.min(4096, received),
      );
      const tail = Buffer.alloc(
        type === 'application/pdf' ? Math.min(2048, received) : 0,
      );
      const prefix = await file.read(head, 0, head.length, 0);
      const suffix = tail.length
        ? await file.read(tail, 0, tail.length, received - tail.length)
        : undefined;
      if (
        prefix.bytesRead !== head.length ||
        (suffix && suffix.bytesRead !== tail.length)
      ) {
        throw new BadRequestException(
          'Upload length does not match Content-Length',
        );
      }
      const contentType = validateSignature(type, head, tail, received);
      return { contentType, sha256: digest.digest('hex') };
    } finally {
      await file.close();
    }
  }

  private async discardPending(id: string, objectKey: string) {
    try {
      const client = this.prisma.client;
      // An ambiguous database commit must never cause deletion of a READY asset.
      const claimed = await client.mediaAsset.updateMany({
        where: { id, state: 'PENDING' },
        data: { state: 'DELETING' },
      });
      if (!claimed.count) return;
      await this.storage.remove(objectKey);
      await this.prisma.transaction(async (tx) => {
        await tx.mediaAsset.update({
          where: { id },
          data: { state: 'DELETED', deletedAt: await serverTime(tx) },
        });
      });
    } catch {
      this.logger.warn({ event: 'media.cleanup_pending', assetId: id });
    }
  }
}
