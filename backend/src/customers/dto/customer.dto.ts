import {
  CreateContactDto,
  ListByNameDto,
  UpdateContactDto,
} from '../../common/dto/contact.dto';

export class CreateCustomerDto extends CreateContactDto {}
export class UpdateCustomerDto extends UpdateContactDto {}
export class ListCustomersDto extends ListByNameDto {}
