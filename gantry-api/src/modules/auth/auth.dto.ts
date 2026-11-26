import { IsIn, IsString, MaxLength, MinLength } from 'class-validator';
import { HUMAN_ROLES } from '../identity/approval-policy';

export class LoginDto {
  @IsString()
  @MaxLength(100)
  username: string;

  @IsString()
  @MaxLength(200)
  password: string;
}

export class CreateUserDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name: string;

  @IsString()
  @MinLength(8)
  @MaxLength(200)
  password: string;

  @IsIn(HUMAN_ROLES)
  role: string;
}
