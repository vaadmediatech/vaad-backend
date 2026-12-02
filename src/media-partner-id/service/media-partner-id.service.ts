import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, mongo } from 'mongoose';
import { MediaPartnerId } from '../schema/media-partner-id.schema';
import { MediaPartnerService } from 'src/media-partner/service/media-partner.service';
import { CreateMediaPartnerIdDto } from '../dto/create-media-partner-id.dto';

@Injectable()
export class MediaPartnerIdService {
  constructor(
    @InjectModel(MediaPartnerId.name)
    private readonly ids: Model<MediaPartnerId>,
    private readonly partners: MediaPartnerService,
  ) {}

  async create(dto: CreateMediaPartnerIdDto) {
    const code = dto.code.trim().toUpperCase();
    const partner = dto.mediaPartnerId
      ? await this.partners.findOne({ id: dto.mediaPartnerId })
      : null;

    try {
      return await this.ids.create({
        code,
        mediaPartnerId: partner?._id ?? null,
      });
    } catch (error: unknown) {
      if (error instanceof mongo.MongoServerError && error.code === 11000) {
        throw new ConflictException('This media partner ID already exists');
      }
      throw error;
    }
  }

  list() {
    return this.ids
      .find()
      .select('code mediaPartnerId')
      .sort({ code: 1 })
      .lean()
      .exec();
  }

  async findByCode(code: string) {
    return this.ids
      .findOne({ code: code.trim().toUpperCase() })
      .orFail(new NotFoundException('Media partner ID not found'))
      .exec();
  }
}
