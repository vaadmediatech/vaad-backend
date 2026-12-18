import { Body, Controller, Post } from '@nestjs/common';
import { MediaPlanRequestService } from '../service/media-plan-request.service';
import { MediaPlanRequest } from '../schema/media-plan-request.schema';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ApiBadRequest,
  ApiCreated,
} from '@app/util/swagger/api-docs.decorators';
import { RequestMediaPlanDTO } from '../dto/media-request.dto';
import { ConsultationRequestService } from '../service/consultation-request.service';
import { ConsultationRequest } from '../schema/consultation-request.schema';
import { RequestConsultationDTO } from '../dto/consulation-request.dto';

@ApiTags('Requests')
@Controller('requests')
export class RequestController {
  constructor(
    private readonly requestService: MediaPlanRequestService,
    private readonly consultationRequestService: ConsultationRequestService,
  ) {}

  @Post('media-plans')
  @ApiOperation({
    summary: 'Request a media plan',
    description:
      'No login needed. Saves the request for the VAAD team. name and email are required; the rest is optional. budget is a number in naira.',
  })
  @ApiCreated('The saved request', {
    name: 'Ada Obi',
    email: 'ada@example.com',
    phoneNumber: '+2348012345678',
    companyName: 'Obi Foods',
    location: 'Lagos',
    budget: 2500000,
    preferredTimeToCall: 'Weekdays, 10am - 12pm',
    interest: 'LED billboards on Lekki-Epe Expressway',
    _id: '6b2a31c09e1d4a3b2c1d0f20',
    createdAt: '2026-12-18T10:00:00.000Z',
    updatedAt: '2026-12-18T10:00:00.000Z',
    __v: 0,
  })
  @ApiBadRequest(
    'name should not be empty',
    'email must be an email',
    'budget must be a number conforming to the specified constraints',
  )
  async createMediaPlanRequest(
    @Body() media: RequestMediaPlanDTO,
  ): Promise<MediaPlanRequest> {
    return this.requestService.createMedia(media);
  }

  @Post('consultations')
  @ApiOperation({
    summary: 'Request a consultation',
    description:
      'No login needed. Saves the email so the VAAD team can reach out (replied starts false).',
  })
  @ApiCreated('The saved request', {
    email: 'ada@example.com',
    replied: false,
    _id: '6b2a31c09e1d4a3b2c1d0f20',
    createdAt: '2026-12-18T10:00:00.000Z',
    updatedAt: '2026-12-18T10:00:00.000Z',
    __v: 0,
  })
  @ApiBadRequest('email must be an email')
  async createConsultationRequest(
    @Body() consultation: RequestConsultationDTO,
  ): Promise<ConsultationRequest> {
    return this.consultationRequestService.createConsultationRequest(
      consultation,
    );
  }
}
