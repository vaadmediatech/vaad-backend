import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Billboard } from 'src/billboard/schema/billboard.schema';
import { MediaPartnerId } from 'src/media-partner-id/schema/media-partner-id.schema';

type PartnerRef = { _id: Types.ObjectId; partnerId?: string | null };

/**
 * A partner's Partner IDs: the codes assigned to them on the Partner IDs
 * page (oldest first), plus the older partnerId field on the partner.
 * Boards point at a code (Billboard.partnerId). Codes are only ever made
 * by an admin (POST /media-partner-ids/admins), never automatically.
 */
@Injectable()
export class PartnerCodeService {
  constructor(
    @InjectModel(MediaPartnerId.name)
    private readonly ids: Model<MediaPartnerId>,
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
}
