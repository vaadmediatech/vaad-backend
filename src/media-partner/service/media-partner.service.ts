import {
  ConflictException,
  Logger,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { MediaPartner } from '../schema/media-partner.schema';
import { ClientSession, Model, QueryFilter } from 'mongoose';

@Injectable()
export class MediaPartnerService {
  private readonly logger = new Logger(MediaPartnerService.name);

  constructor(
    @InjectModel(MediaPartner.name)
    readonly MediaPartnerModel: Model<MediaPartner>,
  ) {}

  async createUser(user: Partial<MediaPartner>, session?: ClientSession) {
    const email = user?.email?.trim().toLowerCase();
    // Never update an existing account here: signing up again with someone's
    // email must not replace their details or password.
    if (await this.MediaPartnerModel.exists({ email })) {
      throw new ConflictException('An account with this email already exists');
    }
    try {
      const [created] = await this.MediaPartnerModel.create(
        [{ ...user, email }],
        {
          session,
        },
      );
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

  async findOne(query: Partial<MediaPartner & { id: string }>) {
    const filter: QueryFilter<MediaPartner> = {};

    if (query.email) {
      filter.email = query.email.trim().toLowerCase();
    }

    if (query.id) {
      filter._id = query.id;
    }

    const user = await this.MediaPartnerModel.findOne(filter).orFail(
      new NotFoundException('Media partner not found'),
    );

    return user;
  }

  async getPartnerIds(): Promise<string[]> {
    return this.MediaPartnerModel.distinct('partnerId');
  }

  /** A partner that hasn't been deleted, or 404. */
  async findActive(id: string) {
    return this.MediaPartnerModel.findOne({ _id: id, deletedAt: null }).orFail(
      new NotFoundException('Media partner not found'),
    );
  }

  /** Ids of partners whose email, name or business name match. */
  async findIdsMatching(pattern: RegExp) {
    const partners = await this.MediaPartnerModel.find({
      $or: [
        { email: pattern },
        { fullName: pattern },
        { businessName: pattern },
      ],
    })
      .select('_id')
      .lean()
      .exec();

    return partners.map((partner) => partner._id);
  }

  /** Every partner, for the "Assign to existing media partner" dropdown. */
  options() {
    return this.MediaPartnerModel.find({ deletedAt: null })
      .select('email fullName businessName status verificationStatus')
      .sort({ email: 1 })
      .lean()
      .exec();
  }

  /** The "View partner details" dialog. */
  getDetails(id: string) {
    return this.MediaPartnerModel.findOne({ _id: id, deletedAt: null })
      .select(
        'partnerId fullName email businessName address city state country logo status verificationStatus createdAt',
      )
      .lean()
      .orFail(new NotFoundException('Media partner not found'))
      .exec();
  }
}
