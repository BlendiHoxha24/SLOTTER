import { Global, Injectable, Module, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { config } from '../config.js';

export type Tx = Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$extends'>;

// Small pool: Neon free compute is small, Render free runs one instance. Idle connections are kept for
// a minute (pg's default is 10 s), so the next burst of requests does not pay a new TCP + TLS handshake
// to Neon for every query.
const poolOptions = { max: 5, idleTimeoutMillis: 60_000 };

export function createPrismaClient(url = config().DATABASE_URL) {
  const adapter = new PrismaPg({ connectionString: url, ...poolOptions });
  return new PrismaClient({ adapter });
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    super({ adapter: new PrismaPg({ connectionString: config().DATABASE_URL, ...poolOptions }) });
  }
  async onModuleDestroy() {
    await this.$disconnect();
  }
}

@Global()
@Module({ providers: [PrismaService], exports: [PrismaService] })
export class PrismaModule {}
