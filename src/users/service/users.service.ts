import {
  ConflictException,
  Logger,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { User } from '../schema/users.schema';
import { ClientSession, Model, QueryFilter } from 'mongoose';

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(@InjectModel(User.name) readonly UserModel: Model<User>) {}

  async createUser(user: Partial<User>, session?: ClientSession) {
    const email = user?.email?.trim().toLowerCase();
    // Never update an existing account here: signing up again with someone's
    // email must not replace their details or password.
    if (await this.UserModel.exists({ email })) {
      throw new ConflictException('An account with this email already exists');
    }
    try {
      const [created] = await this.UserModel.create([{ ...user, email }], {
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

  async findOne(query: Partial<User & { id: string }>) {
    const filter: QueryFilter<User> = {};

    if (query.email) {
      filter.email = query.email.trim().toLowerCase();
    }

    if (query.id) {
      filter._id = query.id;
    }

    const user = await this.UserModel.findOne(filter).orFail(
      new NotFoundException('User not found'),
    );

    return user;
  }
}
