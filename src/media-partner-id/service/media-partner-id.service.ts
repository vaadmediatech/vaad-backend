import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, mongo, QueryFilter, Types } from 'mongoose';
import { MediaPartnerId } from '../schema/media-partner-id.schema';
import { MediaPartnerService } from 'src/media-partner/service/media-partner.service';
import {
  CreateMediaPartnerIdDto,
  ListMediaPartnerIdsQuery,
  MediaPartnerIdOptionsQuery,
  MediaPartnerIdStatus,
  UpdateMediaPartnerIdDto,
} from '../dto/create-media-partner-id.dto';
import { Billboard } from 'src/billboard/schema/billboard.schema';
import { UNVERIFIED_PARTNER_STATUSES } from 'src/media-partner/enum/partner-onboarding.enum';

/** The partner fields the Partner IDs table and dropdown show. */
const PARTNER_FIELDS = 'email fullName businessName';

type PartnerSummary = {
  _id: Types.ObjectId;
  email: string;
  fullName?: string;
  businessName?: string;
};

type IdWithPartner = {
  _id: Types.ObjectId;
  code: string;
  mediaPartnerId: PartnerSummary | null;
  createdAt?: Date;
  updatedAt?: Date;
};

function escapeRegex(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeCode(code: string) {
  return code.trim().toUpperCase();
}

@Injectable()
export class MediaPartnerIdService {
  constructor(
    @InjectModel(MediaPartnerId.name)
    private readonly ids: Model<MediaPartnerId>,
    // Boards store the code as a string: renamed with it, and they block
    // deleting it.
    @InjectModel(Billboard.name)
    private readonly boards: Model<Billboard>,
    private readonly partners: MediaPartnerService,
  ) {}

  async create(dto: CreateMediaPartnerIdDto) {
    const code = normalizeCode(dto.code);
    const partner = dto.mediaPartnerId
      ? await this.partners.findActive(dto.mediaPartnerId)
      : null;

    try {
      const created = await this.ids.create({
        code,
        mediaPartnerId: partner?._id ?? null,
      });
      return this.getOne(created._id.toString());
    } catch (error: unknown) {
      throw this.mapDuplicate(error);
    }
  }

  /** The Partner IDs table: ?page, ?limit, ?search, ?status. */
  async list(query: ListMediaPartnerIdsQuery) {
    const filter: QueryFilter<MediaPartnerId> = {};

    if (query.status === MediaPartnerIdStatus.ASSIGNED) {
      filter.mediaPartnerId = { $ne: null };
    } else if (query.status === MediaPartnerIdStatus.UNASSIGNED) {
      filter.mediaPartnerId = null;
    }

    if (query.search) {
      const pattern = new RegExp(escapeRegex(query.search), 'i');
      const partnerIds = await this.partners.findIdsMatching(pattern);

      filter.$or = [
        { code: pattern },
        ...(partnerIds.length ? [{ mediaPartnerId: { $in: partnerIds } }] : []),
      ];
    }

    const { page, limit } = query;

    const [count, items] = await Promise.all([
      this.ids.countDocuments(filter).exec(),
      this.ids
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('mediaPartnerId', PARTNER_FIELDS)
        .lean<IdWithPartner[]>()
        .exec(),
    ]);

    const totalPages = Math.ceil(count / limit);

    return {
      count,
      limit,
      totalPages,
      nextPage: page + 1 > totalPages ? null : page + 1,
      currentPage: page,
      foundItems: await this.withBoardCounts(items),
    };
  }

  /**
   * Codes for dropdowns: the board form's Partner ID, and "Reassign
   * billboards to" in the Delete dialog (?exclude= the ID being deleted).
   */
  options(query: MediaPartnerIdOptionsQuery = {}) {
    const filter: QueryFilter<MediaPartnerId> = {};
    if (query.search) {
      filter.code = new RegExp(escapeRegex(query.search), 'i');
    }
    if (query.exclude) filter._id = { $ne: new Types.ObjectId(query.exclude) };
    return this.ids
      .find(filter)
      .select('code mediaPartnerId')
      .sort({ code: 1 })
      .lean()
      .exec();
  }

  async getOne(id: string) {
    const item = await this.ids
      .findById(id)
      .populate('mediaPartnerId', PARTNER_FIELDS)
      .lean<IdWithPartner>()
      .orFail(new NotFoundException('Media partner ID not found'))
      .exec();

    const boardCount = await this.boards
      .countDocuments({ partnerId: item.code })
      .exec();
    return this.toView(item, boardCount);
  }

  /**
   * Edit ID, Assign to partner and Unassign ID. A new code is written to
   * the boards that use the old one in the same transaction, so no board
   * is left pointing at a code that no longer exists.
   */
  async update(id: string, dto: UpdateMediaPartnerIdDto) {
    const current = await this.ids
      .findById(id)
      .orFail(new NotFoundException('Media partner ID not found'))
      .exec();

    const set: Partial<MediaPartnerId> = {};

    if (dto.mediaPartnerId !== undefined) {
      set.mediaPartnerId = dto.mediaPartnerId
        ? (await this.partners.findActive(dto.mediaPartnerId))._id
        : null;
    }

    const newCode =
      dto.code === undefined ? undefined : normalizeCode(dto.code);
    const renamed = newCode !== undefined && newCode !== current.code;
    if (renamed) set.code = newCode;

    if (Object.keys(set).length === 0) return this.getOne(id);

    const session = await this.ids.startSession();
    try {
      await session.withTransaction(async () => {
        await this.ids.updateOne(
          { _id: current._id },
          { $set: set },
          { session },
        );

        if (renamed) {
          await this.boards.updateMany(
            { partnerId: current.code },
            { $set: { partnerId: newCode } },
            { session },
          );
        }
      });
    } catch (error: unknown) {
      throw this.mapDuplicate(error);
    } finally {
      await session.endSession();
    }

    return this.getOne(id);
  }

  /**
   * Delete ID. When boards use the code they must be moved first: pass
   * reassignTo (another Partner ID record id) and the boards are moved to
   * that code and this ID deleted in one transaction ("Delete & Reassign").
   * Without it the delete is refused with 409.
   */
  async remove(id: string, reassignTo?: string) {
    const current = await this.ids
      .findById(id)
      .orFail(new NotFoundException('Media partner ID not found'))
      .exec();

    const boardCount = await this.boards
      .countDocuments({ partnerId: current.code })
      .exec();

    let target: { _id: Types.ObjectId; code: string } | null = null;
    if (reassignTo) {
      if (reassignTo === id) {
        throw new BadRequestException(
          'Choose a different partner ID to move the billboards to',
        );
      }
      target = await this.ids
        .findById(reassignTo)
        .select('code')
        .lean<{ _id: Types.ObjectId; code: string }>()
        .orFail(
          new NotFoundException(
            'The partner ID to move billboards to was not found',
          ),
        )
        .exec();
    } else if (boardCount > 0) {
      throw new ConflictException(
        `${current.code} is used by ${boardCount} board${boardCount === 1 ? '' : 's'}. Choose another partner ID to move ${boardCount === 1 ? 'it' : 'them'} to (reassignTo).`,
      );
    }

    let boardsMoved = 0;
    const session = await this.ids.startSession();
    try {
      await session.withTransaction(async () => {
        boardsMoved = 0;
        if (target) {
          const moved = await this.boards.updateMany(
            { partnerId: current.code },
            { $set: { partnerId: target.code } },
            { session },
          );
          boardsMoved = moved.modifiedCount ?? 0;
        }
        await this.ids.deleteOne({ _id: current._id }, { session });
      });
    } finally {
      await session.endSession();
    }

    return {
      id,
      deleted: true,
      code: current.code,
      boardsMoved,
      reassignedTo: target ? target.code : null,
    };
  }

  /**
   * False when the code belongs to a partner whose registration is not
   * approved yet. Codes without a partner, and partners from before self
   * sign-up, count as verified.
   */
  async isPartnerVerified(code?: string | null) {
    if (!code) return true;
    const item = await this.ids
      .findOne({ code: normalizeCode(code) })
      .populate<{
        mediaPartnerId: { verificationStatus?: string } | null;
      }>('mediaPartnerId', 'verificationStatus')
      .lean()
      .exec();
    const status = item?.mediaPartnerId?.verificationStatus;
    return (
      !status || !(UNVERIFIED_PARTNER_STATUSES as string[]).includes(status)
    );
  }

  /** The partner account a code is assigned to, or null. */
  async partnerOfCode(code?: string | null): Promise<PartnerSummary | null> {
    if (!code) return null;
    const item = await this.ids
      .findOne({ code: normalizeCode(code) })
      .populate<{
        mediaPartnerId: PartnerSummary | null;
      }>('mediaPartnerId', PARTNER_FIELDS)
      .lean()
      .exec();
    return item?.mediaPartnerId ?? null;
  }

  /** The codes assigned to one partner account. */
  async codesOf(partnerAccountId: string) {
    if (!Types.ObjectId.isValid(partnerAccountId)) return [];
    const rows = await this.ids
      .find({ mediaPartnerId: new Types.ObjectId(partnerAccountId) })
      .select('code')
      .lean()
      .exec();
    return rows.map((row) => row.code);
  }

  async findByCode(code: string) {
    return this.ids
      .findOne({ code: normalizeCode(code) })
      .orFail(new NotFoundException('Media partner ID not found'))
      .exec();
  }

  /** Adds each row's board count with one query for the whole page. */
  private async withBoardCounts(items: IdWithPartner[]) {
    const codes = items.map((item) => item.code);
    const counts = new Map<string, number>();
    if (codes.length) {
      const rows = await this.boards
        .aggregate<{
          _id: string;
          count: number;
        }>([
          { $match: { partnerId: { $in: codes } } },
          { $group: { _id: '$partnerId', count: { $sum: 1 } } },
        ])
        .exec();
      for (const row of rows) counts.set(row._id, row.count);
    }
    return items.map((item) => this.toView(item, counts.get(item.code) ?? 0));
  }

  private toView(item: IdWithPartner, boardCount = 0) {
    const partner = item.mediaPartnerId;

    return {
      _id: item._id.toString(),
      code: item.code,
      status: partner
        ? MediaPartnerIdStatus.ASSIGNED
        : MediaPartnerIdStatus.UNASSIGNED,
      partner: partner
        ? {
            _id: partner._id.toString(),
            email: partner.email,
            fullName: partner.fullName ?? null,
            businessName: partner.businessName ?? null,
          }
        : null,
      boardCount,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    };
  }

  private mapDuplicate(error: unknown) {
    if (error instanceof mongo.MongoServerError && error.code === 11000) {
      return new ConflictException('This media partner ID already exists');
    }
    return error;
  }
}
