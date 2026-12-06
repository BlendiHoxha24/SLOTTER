/**
 * Creates the first administrator, or promotes an existing account.
 *
 *   ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='...' ADMIN_NAME='Your Name' npm run admin:create -w @slotter/api
 *
 * Without ADMIN_PASSWORD the script asks for it (input hidden). No default password exists.
 * Run it from a trusted machine with the production DATABASE_URL, or locally.
 */
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { passwordSchema, emailSchema } from '@slotter/shared';
import { createInterface } from 'node:readline';
import { createPrismaClient } from '../prisma/prisma.service.js';

function ask(question: string, hidden = false): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      const out = rl as unknown as { _writeToOutput: (s: string) => void; output: NodeJS.WriteStream };
      out._writeToOutput = (s: string) => out.output.write(s.includes(question) ? s : '*');
    }
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer.trim());
    });
  });
}

async function main() {
  const email = emailSchema.parse(process.env.ADMIN_EMAIL || (await ask('Admin e-mail: ')));
  const prisma = createPrismaClient();
  try {
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      await prisma.user.update({ where: { id: existing.id }, data: { platformRole: 'ADMIN', isActive: true } });
      await prisma.auditLog.create({ data: { actorId: existing.id, action: 'admin.bootstrap_promoted', entityType: 'User', entityId: existing.id } });
      console.log(`Promoted existing account ${email} to ADMIN.`);
      return;
    }
    const name = process.env.ADMIN_NAME || (await ask('Admin name: ')) || 'Administrator';
    const password = passwordSchema.parse(process.env.ADMIN_PASSWORD || (await ask('Password (min 10 chars, letters + numbers/symbols): ', true)));
    const user = await prisma.user.create({ data: { email, name, platformRole: 'ADMIN', passwordHash: await bcrypt.hash(password, 12) } });
    await prisma.auditLog.create({ data: { actorId: user.id, action: 'admin.bootstrap_created', entityType: 'User', entityId: user.id } });
    console.log(`Created administrator ${email}.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
