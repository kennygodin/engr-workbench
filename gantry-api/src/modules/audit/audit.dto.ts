import { IsUUID } from 'class-validator';

export class AssistAuditDto {
  @IsUUID()
  itemId: string;
}
