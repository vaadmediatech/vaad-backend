import { Body, Controller, Post } from '@nestjs/common';
import { ContactUsService } from '../service/contact-us.service';
import { CreateContactUsDTO } from '../dto/contact-us.dto';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ApiBadRequest,
  ApiCreated,
} from '@app/util/swagger/api-docs.decorators';

@ApiTags('Contact Us')
@Controller('contact-us')
export class ContactUsController {
  constructor(private readonly contactUsService: ContactUsService) {}

  @Post()
  @ApiOperation({
    summary: 'Send a Contact Us message',
    description:
      'No login needed. Saves the message for the VAAD team (replied starts false). Send name, email and message; phoneNumber is optional. Nobody is emailed.',
  })
  @ApiCreated('The saved message', {
    email: 'ada@example.com',
    phoneNumber: '+2348012345678',
    name: 'Ada Obi',
    message: 'I want a quote for 3 boards in Lekki.',
    replied: false,
    _id: '6b2a31c09e1d4a3b2c1d0f20',
    createdAt: '2026-12-18T10:00:00.000Z',
    updatedAt: '2026-12-18T10:00:00.000Z',
    __v: 0,
  })
  @ApiBadRequest(
    'name should not be empty',
    'email must be an email',
    'message must be a string',
  )
  async createContactUs(@Body() contactUs: CreateContactUsDTO) {
    return this.contactUsService.createContactUs(contactUs);
  }
}
