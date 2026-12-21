import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { MediaPartnerId } from 'src/media-partner-id/schema/media-partner-id.schema';
import { MediaPartner } from 'src/media-partner/schema/media-partner.schema';

/**
 * Board pages show the Media Partner ID (a code like VAAD-MP-0049) as a
 * link to that partner's page, which needs the partner's account _id. The
 * code is assigned on the Partner IDs page; older partners may have it on
 * their own partnerId field instead.
 */
@Injectable()
export class PartnerLinkService {
  constructor(
    @InjectModel(MediaPartnerId.name)
    private readonly ids: Model<MediaPartnerId>,
    @InjectModel(MediaPartner.name)
    private readonly partners: Model<MediaPartner>,
  ) {}

  /**
   * The account _id of the partner a code belongs to, or null when the
   * code is unassigned, unknown, or its partner was deleted.
   */
  async accountIdOf(code?: string | null): Promise<Types.ObjectId | null> {
    const normalized = code?.trim().toUpperCase();
    if (!normalized) return null;

    const assigned = await this.ids
      .findOne({ code: normalized, mediaPartnerId: { $ne: null } })
      .select('mediaPartnerId')
      .lean()
      .exec();
    const accountId =
      (assigned?.mediaPartnerId as Types.ObjectId | undefined) ?? null;

    const partner = await this.partners
      .findOne(
        accountId
          ? { _id: accountId, deletedAt: null }
          : { partnerId: normalized, deletedAt: null },
      )
      .select('_id')
      .lean()
      .exec();
    return partner?._id ?? null;
  }
}
