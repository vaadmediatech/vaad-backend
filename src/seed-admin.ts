import { NestFactory } from '@nestjs/core';
import { AdminService } from './admin/service/admin.service';
import { AppModule } from './app.module';
import { UserStatusEnum } from './users/dto/user.dto';
import { AuthService } from '../libs/util/src';

async function seedAdmin() {
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  const expectedDb = process.env.SEED_ADMIN_DB?.trim();

  if (!email || !password || !expectedDb) {
    throw new Error(
      'Set SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD, and SEED_ADMIN_DB.',
    );
  }

  const app = await NestFactory.createApplicationContext(AppModule);

  try {
    const { AdminModel } = app.get(AdminService);
    const authService = app.get(AuthService);

    if (AdminModel.db.name !== expectedDb) {
      throw new Error('Connected database does not match SEED_ADMIN_DB.');
    }

    // Wait for model initialization, including indexes when autoIndex is enabled.
    await AdminModel.init();

    if (await AdminModel.exists({ email })) {
      throw new Error('An admin with this email already exists.');
    }

    const admin = await AdminModel.create({
      email,
      status: UserStatusEnum.AWAITING_EMAIL_VERIFICATION,
    });

    await authService.signUp(admin._id.toString(), password);

    admin.status = UserStatusEnum.ACTIVE;
    await admin.save();

    console.log(`Created active admin ${email} in ${expectedDb}.`);
  } finally {
    await app.close();
  }
}

void seedAdmin().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Admin seed failed.');
  process.exitCode = 1;
});
