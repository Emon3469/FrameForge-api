import { IsJWT, IsNotEmpty } from 'class-validator';

export class GoogleLoginDto {
  @IsJWT()
  @IsNotEmpty()
  idToken!: string;
}
