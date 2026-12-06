import { Global, Injectable, Module } from '@nestjs/common';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /** Records a security-relevant action. Metadata must not contain secrets or passwords. */
  async log(
    entry: { actorId: string | null; businessId?: string | null; action: string; entityType: string; entityId?: string | null; metadata?: Record<string, unknown> },
    tx: Tx = this.prisma,
  ) {
    await tx.auditLog.create({
      data: {
        actorId: entry.actorId,
        businessId: entry.businessId ?? null,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        metadata: (entry.metadata ?? {}) as object,
      },
    });
  }
}

@Global()
@Module({ providers: [AuditService], exports: [AuditService] })
export class AuditModule {}
