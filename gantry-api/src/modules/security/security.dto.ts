import { IsUUID } from 'class-validator';

export class AssistSecurityDto {
  @IsUUID()
  findingId: string;
}
