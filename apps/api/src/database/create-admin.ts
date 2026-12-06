/**
 * Creates the first administrator, or promotes an existing account.
 *
 *   ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='...' ADMIN_NAME='Your Name' npm run admin:create -w @slotter/api
 *
 * Without ADMIN_PASSWORD the script asks for it (input hidden). No default password exists.
 * Run it from a trusted machine with the production DATABASE_URL, or locally.
 *
 * Production, with the git-ignored apps/api/.env.production:
 *   ADMIN_EMAIL=you@example.com npm run admin:create:prod -w @slotter/api
 * For an account the operator has just registered on the site themselves (so the password is
 * only ever typed into the sign-up form), add ADMIN_SELF_REGISTERED=yes.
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
      // E-mail ownership is never verified, so anyone could have registered this address first.
      // Promote only when the operator proves they know the account's password, and end every
      // session that existed before (an attacker's session must not become an admin session).
      if (existing.deletedAt) throw new Error('That account was deleted. Use another e-mail address.');
      // ADMIN_SELF_REGISTERED=yes: the operator has just registered this address on the site
      // themselves (registration fails for an address that is already taken, so nobody else holds
      // it). Their password then never has to be typed anywhere but the sign-up form.
      if (process.env.ADMIN_SELF_REGISTERED === 'yes') {
        console.log(`Account ${email} was created ${existing.createdAt.toISOString()}; promoting it because ADMIN_SELF_REGISTERED=yes.`);
      } else {
        const password = process.env.ADMIN_PASSWORD || (await ask(`An account for ${email} exists. Its password: `, true));
        if (!(await bcrypt.compare(password, existing.passwordHash))) {
          throw new Error('Password does not match the existing account. Nothing was changed. If you did not create this account, someone else did: use another e-mail address.');
        }
      }
      await prisma.$transaction([
        prisma.user.update({ where: { id: existing.id }, data: { platformRole: 'ADMIN', isActive: true } }),
        prisma.session.deleteMany({ where: { userId: existing.id } }),
        prisma.auditLog.create({ data: { actorId: existing.id, action: 'admin.bootstrap_promoted', entityType: 'User', entityId: existing.id } }),
      ]);
      console.log(`Promoted existing account ${email} (created ${existing.createdAt.toISOString()}) to ADMIN. Its sessions were ended; sign in again.`);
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
