import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Model, Types } from 'mongoose';
import {
  ActivityEntityEnum,
  ActivityTypeEnum,
} from 'src/activity/enum/activity.enum';
import { ActivityService } from 'src/activity/service/activity.service';
import {
  DOC,
  DOCX,
  FileService,
  JPEG,
  PDF,
  PNG,
  UploadedFileLike,
  UploadRules,
} from 'src/file/service/file.service';
import {
  registrationApprovedTemplate,
  registrationRejectedTemplate,
} from 'src/notification/templates/account-emails';
import { UserStatusEnum } from 'src/users/dto/user.dto';
import {
  PartnerBusinessDto,
  PartnerContactsDto,
  PartnerLocationsDto,
  ReviewDocumentDto,
  VerifyPartnerDto,
} from '../dto/onboarding.dto';
import {
  DOCUMENT_KEYS,
  DOCUMENT_LABELS,
  DOCUMENT_REJECTION_REASONS,
  DocumentReviewStatusEnum,
  PARTNER_DOCUMENT_KINDS,
  PartnerAccountStatusEnum,
  PartnerDocumentKind,
  PartnerFileKindEnum,
  PartnerLocationEnum,
  PartnerVerificationStatusEnum,
} from '../enum/partner-onboarding.enum';
import { DocumentReview, MediaPartner } from '../schema/media-partner.schema';
import { isDuplicateKey, PartnerCodeService } from './partner-code.service';

const MB = 1024 * 1024;

/** Logo: JPG or PNG up to 5 MB. Documents: PDF, DOC(X) or image up to 10 MB. */
export const PARTNER_FILE_RULES: Record<PartnerFileKindEnum, UploadRules> = {
  [PartnerFileKindEnum.LOGO]: {
    types: [JPEG, PNG],
    maxBytes: 5 * MB,
    typeMessage: 'The logo must be a JPG or PNG file',
    sizeMessage: 'The logo must be 5 MB or smaller',
  },
  ...Object.fromEntries(
    [
      PartnerFileKindEnum.CAC_CERTIFICATE,
      PartnerFileKindEnum.VAT_CERTIFICATE,
      PartnerFileKindEnum.SSAA_LICENSE,
    ].map((kind) => [
      kind,
      {
        types: [PDF, DOC, DOCX, JPEG, PNG],
        maxBytes: 10 * MB,
        typeMessage: 'Upload a PDF, DOC, DOCX, JPG or PNG file',
        sizeMessage: 'The document must be 10 MB or smaller',
      },
    ]),
  ),
} as Record<PartnerFileKindEnum, UploadRules>;

/** The largest upload any kind allows (for the upload limit). */
export const MAX_PARTNER_FILE_BYTES = 10 * MB;

type PartnerRow = MediaPartner & { _id: Types.ObjectId };

/** A partner's status; partners from before self sign-up count as approved. */
export const verificationOf = (partner: {
  verificationStatus?: PartnerVerificationStatusEnum;
}) => partner.verificationStatus ?? PartnerVerificationStatusEnum.APPROVED;

/** Suspended accounts (DEACTIVATED is the older word for it). */
export const SUSPENDED_STATUSES = [
  UserStatusEnum.SUSPENDED,
  UserStatusEnum.DEACTIVATED,
];

/** The list's Status: suspension first, then the registration review. */
export function accountStatusOf(partner: {
  status?: UserStatusEnum;
  verificationStatus?: PartnerVerificationStatusEnum;
}): PartnerAccountStatusEnum {
  if (partner.status && SUSPENDED_STATUSES.includes(partner.status)) {
    return PartnerAccountStatusEnum.SUSPENDED;
  }
  switch (verificationOf(partner)) {
    case PartnerVerificationStatusEnum.APPROVED:
      return PartnerAccountStatusEnum.ACTIVE;
    case PartnerVerificationStatusEnum.PENDING:
      return PartnerAccountStatusEnum.PENDING;
    case PartnerVerificationStatusEnum.REJECTED:
      return PartnerAccountStatusEnum.DECLINED;
    default:
      return PartnerAccountStatusEnum.INCOMPLETE;
  }
}

/** One document's review for the screens; no review yet means PENDING. */
export function documentReviewOf(review?: DocumentReview | null) {
  const status = review?.status ?? DocumentReviewStatusEnum.PENDING;
  const rejected = status === DocumentReviewStatusEnum.REJECTED;
  const preset = review?.reason
    ? DOCUMENT_REJECTION_REASONS[review.reason]
    : undefined;
  return {
    status,
    reason: rejected ? (review?.reason ?? null) : null,
    reasonLabel: rejected ? (preset?.label ?? null) : null,
    /** The red "Reason: ..." line. */
    message: rejected ? review?.note || preset?.message || null : null,
    reviewedAt: review?.reviewedAt ?? null,
  };
}

/** What still blocks Submit, in the words the screens use. */
export function missingForSubmit(partner: Partial<MediaPartner>): string[] {
  const missing: string[] = [];
  if (!partner.businessName) missing.push('OOH Media Agency Name');
  if (!partner.address) missing.push('Business/Office Address');
  if (!partner.documents?.cacCertificate) missing.push('CAC Certificate');
  if (!partner.documents?.vatCertificate) {
    missing.push('VAT Registration Certificate');
  }
  if (!partner.documents?.ssaaLicense) {
    missing.push('State Signage and Advertisement Agencies License');
  }
  if (!partner.primaryContact?.fullName) missing.push('Primary Contact Person');
  if (!partner.locations?.length) missing.push('Billboard locations');
  return missing;
}

/**
 * Media partner registration: the 3 sign-up steps, Submit, and the admin
 * review. Steps save on their own (Skip and Previous keep what was saved);
 * Submit needs the business details, the 3 documents, a primary contact
 * and a location. Details are locked while under review and once approved.
 */
@Injectable()
export class PartnerOnboardingService {
  private readonly logger = new Logger(PartnerOnboardingService.name);

  constructor(
    @InjectModel(MediaPartner.name)
    private readonly partners: Model<MediaPartner>,
    private readonly fileService: FileService,
    private readonly activityService: ActivityService,
    private readonly configService: ConfigService,
    @InjectQueue('EMAIL_QUEUE') private readonly emailQueue: Queue,
    private readonly codes: PartnerCodeService,
  ) {}

  /** Upload one registration file; returns it for the file card. */
  async uploadFile(kind: PartnerFileKindEnum, file?: UploadedFileLike) {
    const stored = await this.fileService.uploadChecked(
      file,
      PARTNER_FILE_RULES[kind],
    );
    return {
      kind,
      fileUrl: stored.url,
      name: stored.name ?? null,
      size: stored.size ?? null,
      contentType: stored.contentType,
      uploadedAt: (stored as { createdAt?: Date }).createdAt ?? null,
    };
  }

  /** Everything saved so far, and each section's status. */
  async get(partnerId: string) {
    return this.view(await this.find(partnerId));
  }

  async updateBusiness(partnerId: string, dto: PartnerBusinessDto) {
    const partner = await this.findEditable(partnerId);
    const set: Record<string, unknown> = {};
    const unset: Record<string, 1> = {};

    if (dto.businessName !== undefined) {
      set.businessName = dto.businessName.trim();
    }
    if (dto.address !== undefined) set.address = dto.address.trim();
    if (dto.businessType !== undefined) {
      set.businessType = dto.businessType.trim();
    }

    const files: [keyof PartnerBusinessDto, string, string | undefined][] = [
      ['logoUrl', 'logo', partner.logo],
      [
        'cacCertificateUrl',
        'cacCertificate',
        partner.documents?.cacCertificate,
      ],
      [
        'vatCertificateUrl',
        'vatCertificate',
        partner.documents?.vatCertificate,
      ],
      ['ssaaLicenseUrl', 'ssaaLicense', partner.documents?.ssaaLicense],
    ];
    for (const [field, key, current] of files) {
      const url = dto[field];
      if (url === undefined) continue;
      const path = key === 'logo' ? key : `documents.${key}`;
      if (url === null) {
        unset[path] = 1;
      } else {
        if (!this.fileService.isStoredUrl(url)) {
          throw new BadRequestException(
            'Upload the file with POST /media-partners/me/files first',
          );
        }
        set[path] = url;
      }
      // A replaced or removed document needs a fresh review.
      if (key !== 'logo' && url !== current) {
        unset[`documentReviews.${key}`] = 1;
      }
    }

    await this.partners
      .updateOne(
        { _id: partner._id },
        {
          ...(Object.keys(set).length ? { $set: set } : {}),
          ...(Object.keys(unset).length ? { $unset: unset } : {}),
        },
        { runValidators: true },
      )
      .exec();
    return this.get(partnerId);
  }

  async updateContacts(partnerId: string, dto: PartnerContactsDto) {
    const partner = await this.findEditable(partnerId);
    const set: Record<string, unknown> = {};
    const unset: Record<string, 1> = {};
    if (dto.primaryContact) set.primaryContact = dto.primaryContact;
    if (dto.secondaryContact) set.secondaryContact = dto.secondaryContact;
    if (dto.secondaryContact === null) unset.secondaryContact = 1;

    await this.partners
      .updateOne(
        { _id: partner._id },
        {
          ...(Object.keys(set).length ? { $set: set } : {}),
          ...(Object.keys(unset).length ? { $unset: unset } : {}),
        },
        { runValidators: true },
      )
      .exec();
    return this.get(partnerId);
  }

  async updateLocations(partnerId: string, dto: PartnerLocationsDto) {
    const partner = await this.findEditable(partnerId);
    const locations = [...new Set(dto.locations)];
    const other = dto.otherLocation?.trim();
    const hasOther = locations.includes(PartnerLocationEnum.OTHER);
    if (hasOther && !other) {
      throw new BadRequestException('Enter the other city or location');
    }

    await this.partners
      .updateOne(
        { _id: partner._id },
        hasOther
          ? { $set: { locations, otherLocation: other } }
          : { $set: { locations }, $unset: { otherLocation: 1 } },
        { runValidators: true },
      )
      .exec();
    return this.get(partnerId);
  }

  /** Submit: everything needed is there and the terms are accepted. */
  async submit(partnerId: string, acceptTerms: boolean) {
    if (acceptTerms !== true) {
      throw new BadRequestException(
        'Agree to the Terms and Conditions and Media Partner Policy to submit',
      );
    }
    const partner = await this.findEditable(partnerId);
    const missing = missingForSubmit(partner);
    if (missing.length) {
      throw new BadRequestException(
        `Complete these first: ${missing.join(', ')}`,
      );
    }

    const now = new Date();
    // Rejected documents go back for review; approved ones that were not
    // replaced stay approved.
    const resetReviews = Object.fromEntries(
      PARTNER_DOCUMENT_KINDS.map((kind) => DOCUMENT_KEYS[kind])
        .filter(
          (key) =>
            partner.documentReviews?.[key]?.status ===
            DocumentReviewStatusEnum.REJECTED,
        )
        .map((key) => [`documentReviews.${key}`, 1 as const]),
    );
    const updated = await this.partners
      .findOneAndUpdate(
        {
          _id: partner._id,
          verificationStatus: {
            $in: [
              PartnerVerificationStatusEnum.NOT_SUBMITTED,
              PartnerVerificationStatusEnum.REJECTED,
            ],
          },
        },
        {
          $set: {
            verificationStatus: PartnerVerificationStatusEnum.PENDING,
            submittedAt: now,
            termsAcceptedAt: now,
            termsAndConditions: true,
          },
          $unset: { verificationNote: 1, ...resetReviews },
        },
        { returnDocument: 'after' },
      )
      .lean<PartnerRow>()
      .exec();
    if (!updated) {
      throw new BadRequestException(
        'Your registration is already under review',
      );
    }

    await this.activityService.record({
      type: ActivityTypeEnum.PARTNER_REGISTRATION_SUBMITTED,
      description: updated.businessName ?? updated.email,
      subDescription: updated.fullName ?? undefined,
      status: PartnerVerificationStatusEnum.PENDING,
      entityType: ActivityEntityEnum.MEDIA_PARTNER,
      entityId: updated._id,
    });
    return this.view(updated);
  }

  /** Admin: registrations to review (PENDING by default), oldest first. */
  async listRegistrations(status = PartnerVerificationStatusEnum.PENDING) {
    const rows = await this.partners
      .find({ deletedAt: null, verificationStatus: status })
      .sort({ submittedAt: 1, createdAt: 1 })
      .select(
        'fullName email businessName verificationStatus submittedAt createdAt',
      )
      .lean<PartnerRow[]>()
      .exec();
    return rows.map((row) => ({
      partnerId: row._id,
      fullName: row.fullName ?? null,
      email: row.email,
      businessName: row.businessName ?? null,
      verificationStatus: verificationOf(row),
      submittedAt: row.submittedAt ?? null,
      createdAt: row.createdAt ?? null,
    }));
  }

  /** Admin: everything the partner sent, with viewable document links. */
  async getRegistration(partnerId: string) {
    return this.view(await this.find(partnerId), { admin: true });
  }

  /**
   * Admin: Approve or Reject one document, while the registration is
   * under review. Approve & Activate needs all 3 approved.
   */
  async reviewDocument(
    partnerId: string,
    kind: PartnerDocumentKind,
    dto: ReviewDocumentDto,
    adminId?: string,
  ) {
    const partner = await this.find(partnerId);
    if (verificationOf(partner) !== PartnerVerificationStatusEnum.PENDING) {
      throw new BadRequestException(
        'Documents can only be reviewed while the registration is under review',
      );
    }
    const key = DOCUMENT_KEYS[kind];
    const fileUrl = partner.documents?.[key];
    if (!fileUrl) {
      throw new BadRequestException(
        `The partner has not uploaded the ${DOCUMENT_LABELS[kind]}`,
      );
    }
    const approved = dto.status === PartnerVerificationStatusEnum.APPROVED;
    const review: DocumentReview = {
      status: approved
        ? DocumentReviewStatusEnum.APPROVED
        : DocumentReviewStatusEnum.REJECTED,
      ...(approved
        ? {}
        : {
            reason: dto.reason,
            ...(dto.note?.trim() ? { note: dto.note.trim() } : {}),
          }),
      reviewedAt: new Date(),
      ...(adminId && Types.ObjectId.isValid(adminId)
        ? { reviewedBy: new Types.ObjectId(adminId) }
        : {}),
    };
    // Only if the same file is still there and still under review.
    const updated = await this.partners
      .findOneAndUpdate(
        {
          _id: partner._id,
          verificationStatus: PartnerVerificationStatusEnum.PENDING,
          [`documents.${key}`]: fileUrl,
        },
        { $set: { [`documentReviews.${key}`]: review } },
        { returnDocument: 'after' },
      )
      .lean<PartnerRow>()
      .exec();
    if (!updated) {
      throw new BadRequestException(
        'This registration was just changed by someone else. Reload and try again',
      );
    }
    return this.view(updated, { admin: true });
  }

  /**
   * Admin: Approve & Activate Partner (all 3 documents approved; makes the
   * Partner ID if they have none), or Decline application (the rejected
   * documents' reasons, or a note, are emailed). Only submitted ones.
   */
  async verify(partnerId: string, dto: VerifyPartnerDto, adminId?: string) {
    const partner = await this.find(partnerId);
    if (verificationOf(partner) !== PartnerVerificationStatusEnum.PENDING) {
      throw new BadRequestException(
        'Only registrations under review can be approved or rejected',
      );
    }
    const approved = dto.status === PartnerVerificationStatusEnum.APPROVED;
    const reviews = PARTNER_DOCUMENT_KINDS.map((kind) => ({
      kind,
      review: documentReviewOf(partner.documentReviews?.[DOCUMENT_KEYS[kind]]),
    }));

    let note: string | undefined;
    if (approved) {
      const notApproved = reviews.filter(
        ({ review }) => review.status !== DocumentReviewStatusEnum.APPROVED,
      );
      if (notApproved.length) {
        throw new BadRequestException(
          `Approve every document first: ${notApproved
            .map(({ kind }) => DOCUMENT_LABELS[kind])
            .join(', ')}`,
        );
      }
    } else {
      const rejected = reviews
        .filter(
          ({ review }) => review.status === DocumentReviewStatusEnum.REJECTED,
        )
        .map(
          ({ kind, review }) => `${DOCUMENT_LABELS[kind]}: ${review.message}`,
        );
      note = [dto.note?.trim(), ...rejected].filter(Boolean).join('\n');
      if (!note) throw new BadRequestException('Give a reason for rejecting');
    }

    const changes = {
      $set: {
        verificationStatus: dto.status,
        verifiedAt: new Date(),
        ...(adminId && Types.ObjectId.isValid(adminId)
          ? { verifiedBy: new Types.ObjectId(adminId) }
          : {}),
        ...(approved ? {} : { verificationNote: note }),
      },
      ...(approved ? { $unset: { verificationNote: 1 as const } } : {}),
    };
    const updated = approved
      ? await this.approve(partner, changes)
      : await this.partners
          .findOneAndUpdate(
            {
              _id: partner._id,
              verificationStatus: PartnerVerificationStatusEnum.PENDING,
            },
            changes,
            { returnDocument: 'after' },
          )
          .lean<PartnerRow>()
          .exec();
    if (!updated) {
      throw new BadRequestException(
        'This registration was just changed by someone else. Reload and try again',
      );
    }

    await this.activityService.record({
      type: ActivityTypeEnum.PARTNER_VERIFICATION_CHANGED,
      description: updated.businessName ?? updated.email,
      subDescription: updated.fullName ?? undefined,
      status: dto.status,
      entityType: ActivityEntityEnum.MEDIA_PARTNER,
      entityId: updated._id,
    });

    const base = this.configService.get<string>(
      'FRONTEND_MEDIA_PARTNER_BASEURL',
      '',
    );
    await this.emailQueue
      .add('send-email', {
        email: updated.email,
        subject: approved
          ? 'Your VAAD registration is approved'
          : 'Your VAAD registration needs changes',
        template: approved
          ? registrationApprovedTemplate(updated.fullName, `${base}/dashboard`)
          : registrationRejectedTemplate(
              updated.fullName,
              updated.verificationNote ?? '',
              `${base}/onboarding`,
            ),
      })
      .catch((error: unknown) =>
        this.logger.error(
          `Could not queue the registration email: ${String(error)}`,
        ),
      );

    return this.view(updated, { admin: true });
  }

  /**
   * Approve and give the partner their Partner ID together, so an approved
   * partner always has one. Retries when two approvals pick the same new
   * code at once.
   */
  private async approve(
    partner: PartnerRow,
    changes: Parameters<Model<MediaPartner>['updateOne']>[1],
  ) {
    for (let attempt = 1; ; attempt++) {
      const session = await this.partners.startSession();
      try {
        let updated: PartnerRow | null = null;
        await session.withTransaction(async () => {
          updated = await this.partners
            .findOneAndUpdate(
              {
                _id: partner._id,
                verificationStatus: PartnerVerificationStatusEnum.PENDING,
              },
              changes,
              { returnDocument: 'after', session },
            )
            .lean<PartnerRow>()
            .exec();
          if (!updated) return;
          await this.codes.ensureCode(updated, session);
        });
        return updated
          ? this.partners.findById(partner._id).lean<PartnerRow>().exec()
          : null;
      } catch (error) {
        if (!isDuplicateKey(error) || attempt >= 5) throw error;
      } finally {
        await session.endSession();
      }
    }
  }

  private async find(partnerId: string): Promise<PartnerRow> {
    if (!Types.ObjectId.isValid(partnerId)) {
      throw new NotFoundException('Media partner not found');
    }
    const partner = await this.partners
      .findOne({ _id: partnerId, deletedAt: null })
      .lean<PartnerRow>()
      .exec();
    if (!partner) throw new NotFoundException('Media partner not found');
    return partner;
  }

  /** The steps can change before submitting, or after a rejection. */
  private async findEditable(partnerId: string) {
    const partner = await this.find(partnerId);
    const status = verificationOf(partner);
    if (status === PartnerVerificationStatusEnum.PENDING) {
      throw new BadRequestException(
        'Your registration is under review and cannot be changed now',
      );
    }
    if (status === PartnerVerificationStatusEnum.APPROVED) {
      throw new BadRequestException(
        'Your registration is approved. Contact VAAD to change these details',
      );
    }
    return partner;
  }

  /** A stored file for the file card, with a 1-hour link. */
  private async fileCard(url?: string | null) {
    if (!url) return null;
    const [record, [link]] = await Promise.all([
      this.fileService.findStored(url),
      this.fileService.toReadableUrls([url]),
    ]);
    return {
      fileUrl: url,
      url: link,
      name: record?.name ?? null,
      size: record?.size ?? null,
      contentType: record?.contentType ?? null,
      uploadedAt: record?.createdAt ?? null,
    };
  }

  /** A document's file card with its review (null when not uploaded). */
  private async documentCard(partner: PartnerRow, kind: PartnerDocumentKind) {
    const key = DOCUMENT_KEYS[kind];
    const card = await this.fileCard(partner.documents?.[key]);
    return card
      ? {
          ...card,
          label: DOCUMENT_LABELS[kind],
          review: documentReviewOf(partner.documentReviews?.[key]),
        }
      : null;
  }

  /** The admin-only part: Partner ID, status, suspension, buttons. */
  private async adminFields(partner: PartnerRow) {
    const status = verificationOf(partner);
    const accountStatus = accountStatusOf(partner);
    const codes =
      (await this.codes.codesFor([partner])).get(partner._id.toString()) ?? [];
    const boardCount =
      (
        await this.codes.boardCounts(new Map([[partner._id.toString(), codes]]))
      ).get(partner._id.toString()) ?? 0;
    const allApproved = PARTNER_DOCUMENT_KINDS.every(
      (kind) =>
        partner.documentReviews?.[DOCUMENT_KEYS[kind]]?.status ===
        DocumentReviewStatusEnum.APPROVED,
    );
    const pending = status === PartnerVerificationStatusEnum.PENDING;
    const suspended = accountStatus === PartnerAccountStatusEnum.SUSPENDED;
    return {
      fullName: partner.fullName ?? null,
      email: partner.email,
      /** The Partner ID column (first code). */
      partnerCode: codes[0] ?? null,
      partnerCodes: codes,
      /** "Generated automatically upon approval": the code approval makes. */
      nextPartnerCode:
        codes.length || status === PartnerVerificationStatusEnum.APPROVED
          ? null
          : await this.codes.nextCode(),
      /** Login state: ACTIVE, AWAITING_EMAIL_VERIFICATION or SUSPENDED. */
      accountStatus: partner.status,
      /** The list's Status: ACTIVE, PENDING, INCOMPLETE, DECLINED, SUSPENDED. */
      status: accountStatus,
      suspension:
        suspended && partner.suspension
          ? {
              reason: partner.suspension.reason,
              note: partner.suspension.note ?? null,
              suspendedAt: partner.suspension.at,
            }
          : null,
      boardCount,
      createdAt: partner.createdAt ?? null,
      /** Approve & Activate Partner: enabled when every document is approved. */
      canApprove: pending && allApproved,
      canDecline: pending,
      canReviewDocuments: pending,
      canSuspend: !suspended,
      canReactivate: suspended,
    };
  }

  /** The registration as the partner (or, with admin, the admin) sees it. */
  async present(partner: PartnerRow, options: { admin?: boolean } = {}) {
    return this.view(partner, options);
  }

  private async view(partner: PartnerRow, { admin = false } = {}) {
    const status = verificationOf(partner);
    const [logo, cacCertificate, vatCertificate, ssaaLicense, adminOnly] =
      await Promise.all([
        this.fileCard(partner.logo),
        this.documentCard(partner, PartnerFileKindEnum.CAC_CERTIFICATE),
        this.documentCard(partner, PartnerFileKindEnum.VAT_CERTIFICATE),
        this.documentCard(partner, PartnerFileKindEnum.SSAA_LICENSE),
        admin ? this.adminFields(partner) : Promise.resolve({}),
      ]);
    const contact = (c?: MediaPartner['primaryContact']) =>
      c?.fullName
        ? {
            fullName: c.fullName,
            designation: c.designation ?? null,
            phoneNumber: c.phoneNumber ?? null,
            email: c.email ?? null,
          }
        : null;

    const businessDone = !!(
      partner.businessName &&
      partner.address &&
      cacCertificate &&
      vatCertificate &&
      ssaaLicense
    );
    const contactsDone = !!partner.primaryContact?.fullName;
    const locationsDone = !!partner.locations?.length;
    const submitted = status !== PartnerVerificationStatusEnum.NOT_SUBMITTED;
    const missing = missingForSubmit(partner);
    const editable =
      status === PartnerVerificationStatusEnum.NOT_SUBMITTED ||
      status === PartnerVerificationStatusEnum.REJECTED;

    return {
      partnerId: partner._id,
      ...adminOnly,
      verificationStatus: status,
      verificationNote: partner.verificationNote ?? null,
      submittedAt: partner.submittedAt ?? null,
      verifiedAt: partner.verifiedAt ?? null,
      business: {
        businessName: partner.businessName ?? null,
        businessType: partner.businessType ?? null,
        address: partner.address ?? null,
        logo,
        documents: { cacCertificate, vatCertificate, ssaaLicense },
        complete: businessDone,
      },
      contacts: {
        primaryContact: contact(partner.primaryContact),
        secondaryContact: contact(partner.secondaryContact),
        complete: contactsDone,
      },
      locations: {
        locations: partner.locations ?? [],
        otherLocation: partner.otherLocation ?? null,
        complete: locationsDone,
      },
      /** The Registration Submitted card. */
      sections: {
        businessInformation:
          submitted && businessDone
            ? 'SUBMITTED'
            : businessDone
              ? 'COMPLETE'
              : 'INCOMPLETE',
        contactDetails:
          submitted && contactsDone
            ? 'SUBMITTED'
            : contactsDone
              ? 'COMPLETE'
              : 'INCOMPLETE',
        documentVerification:
          status === PartnerVerificationStatusEnum.NOT_SUBMITTED
            ? 'NOT_SUBMITTED'
            : status,
      },
      canEdit: editable,
      canSubmit: editable && missing.length === 0,
      missing,
    };
  }
}
