import {
  ConflictException,
  Logger,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Admin } from '../schema/admin.schema';
import { ClientSession, Model, QueryFilter } from 'mongoose';

@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);

  constructor(@InjectModel(Admin.name) readonly AdminModel: Model<Admin>) {}

  async createUser(admin: Partial<Admin>, session?: ClientSession) {
    const email = admin?.email?.trim().toLowerCase();
    // Never update an existing account here: signing up again with someone's
    // email must not replace their details or password.
    if (await this.AdminModel.exists({ email })) {
      throw new ConflictException('An account with this email already exists');
    }
    try {
      const [created] = await this.AdminModel.create([{ ...admin, email }], {
        session,
      });
      return created;
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        throw new ConflictException(
          'An account with this email already exists',
        );
      }
      throw error;
    }
  }

  async findOne(query: Partial<Admin & { id: string }>) {
    const filter: QueryFilter<Admin> = {};

    if (query.email) {
      filter.email = query.email.trim().toLowerCase();
    }

    if (query.id) {
      filter._id = query.id;
    }

    return this.AdminModel.findOne(filter).orFail(
      new NotFoundException('Admin not found'),
    );
  }
}
