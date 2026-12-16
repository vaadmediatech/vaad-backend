import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, mongo, Types } from 'mongoose';
import { Billboard } from 'src/billboard/schema/billboard.schema';
import { MediaPartnerId } from 'src/media-partner-id/schema/media-partner-id.schema';
import { MediaPartner } from '../schema/media-partner.schema';

/** Codes made on approval: MP-VAAD-001, MP-VAAD-002, ... */
export const PARTNER_CODE_PREFIX = 'MP-VAAD-';
const GENERATED = /^MP-VAAD-(\d+)$/;

type PartnerRef = { _id: Types.ObjectId; partnerId?: string | null };

export const isDuplicateKey = (error: unknown) =>
  error instanceof mongo.MongoServerError && error.code === 11000;

/**
 * A partner's Partner IDs: the codes assigned to them on the Partner IDs
 * page (oldest first), plus the older partnerId field on the partner.
 * Boards point at a code (Billboard.partnerId).
 */
@Injectable()
export class PartnerCodeService {
  constructor(
    @InjectModel(MediaPartnerId.name)
    private readonly ids: Model<MediaPartnerId>,
    @InjectModel(MediaPartner.name)
    private readonly partners: Model<MediaPartner>,
    @InjectModel(Billboard.name)
    private readonly boards: Model<Billboard>,
  ) {}

  /** Each partner's codes, keyed by partner id. */
  async codesFor(partners: PartnerRef[]) {
    const result = new Map<string, string[]>();
    if (!partners.length) return result;
    const rows = await this.ids
      .find({ mediaPartnerId: { $in: partners.map((p) => p._id) } })
      .sort({ createdAt: 1, _id: 1 })
      .select('code mediaPartnerId')
      .lean()
      .exec();
    for (const partner of partners) result.set(partner._id.toString(), []);
    for (const row of rows) {
      result.get(String(row.mediaPartnerId))?.push(row.code);
    }
    for (const partner of partners) {
      const codes = result.get(partner._id.toString())!;
      const legacy = partner.partnerId?.trim().toUpperCase();
      if (legacy && !codes.includes(legacy)) codes.push(legacy);
    }
    return result;
  }

  /** How many boards use each partner's codes, keyed by partner id. */
  async boardCounts(codes: Map<string, string[]>) {
    const all = [...new Set([...codes.values()].flat())];
    const perCode = new Map<string, number>();
    if (all.length) {
      const rows = await this.boards
        .aggregate<{
          _id: string;
          count: number;
        }>([
          { $match: { partnerId: { $in: all } } },
          { $group: { _id: '$partnerId', count: { $sum: 1 } } },
        ])
        .exec();
      for (const row of rows) perCode.set(row._id, row.count);
    }
    const result = new Map<string, number>();
    for (const [partnerId, list] of codes) {
      result.set(
        partnerId,
        list.reduce((sum, code) => sum + (perCode.get(code) ?? 0), 0),
      );
    }
    return result;
  }

  /** Partners owning a code that matches (for search). */
  async partnersWithCode(pattern: RegExp): Promise<Types.ObjectId[]> {
    const rows = await this.ids
      .find({ code: pattern, mediaPartnerId: { $ne: null } })
      .select('mediaPartnerId')
      .lean()
      .exec();
    return rows.map((row) => row.mediaPartnerId as Types.ObjectId);
  }

  /** The code approval would make now (shown before approving). */
  async nextCode(session?: ClientSession) {
    const rows = await this.ids
      .find({ code: { $regex: GENERATED } })
      .select('code')
      .session(session ?? null)
      .lean()
      .exec();
    const highest = rows.reduce((max, row) => {
      const number = Number(GENERATED.exec(row.code)?.[1] ?? 0);
      return number > max ? number : max;
    }, 0);
    return `${PARTNER_CODE_PREFIX}${String(highest + 1).padStart(3, '0')}`;
  }

  /**
   * On approval: the partner's first code, or a new MP-VAAD-xxx assigned
   * to them. Also fills the partner's partnerId field when empty. A clash
   * with a code made at the same moment throws a duplicate key error; the
   * caller retries.
   */
  async ensureCode(partner: PartnerRef, session: ClientSession) {
    const existing = await this.ids
      .findOne({ mediaPartnerId: partner._id })
      .sort({ createdAt: 1, _id: 1 })
      .session(session)
      .lean()
      .exec();
    let code = existing?.code ?? partner.partnerId?.trim().toUpperCase();
    if (!code) {
      code = await this.nextCode(session);
      await this.ids.create([{ code, mediaPartnerId: partner._id }], {
        session,
      });
    }
    if (!partner.partnerId) {
      await this.partners
        .updateOne({ _id: partner._id }, { $set: { partnerId: code } })
        .session(session)
        .exec();
    }
    return code;
  }
}
