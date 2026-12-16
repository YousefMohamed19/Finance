import { Body, Controller, Delete, Get, Headers, HttpCode, Post, Put, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsOptional, IsString, Length, Matches, ValidateNested } from 'class-validator';
import { AuthUser, CurrentUser, Public } from '../common/auth.decorators';
import { PaymentsService } from './payments.service';

class CardDto {
  @Matches(/^\d{4}$/) last4: string;
  @IsOptional() @IsString() @Length(0, 40) label?: string;
  @IsOptional() @IsIn(['visa', 'mastercard', 'meeza', 'amex', null]) network?: string | null;
  @IsOptional() @IsIn(['credit', 'debit', 'prepaid', null]) cardKind?: string | null;
  @IsOptional() @IsString() @Length(0, 40) bank?: string | null;
}

class SaveCardsDto {
  @IsArray() @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => CardDto) cards: CardDto[];
}

@Controller()
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get('payment-cards')
  cards(@CurrentUser() u: AuthUser) {
    return this.payments.listCards(u.userId);
  }

  @Put('payment-cards')
  saveCards(@CurrentUser() u: AuthUser, @Body() dto: SaveCardsDto) {
    return this.payments.saveCards(u.userId, dto.cards);
  }

  @Get('payment-cards/banks')
  banks() {
    return this.payments.banks();
  }

  @Get('sms/status')
  status(@CurrentUser() u: AuthUser) {
    return this.payments.status(u.userId);
  }

  @Post('sms/token')
  createToken(@CurrentUser() u: AuthUser) {
    return this.payments.createToken(u.userId);
  }

  @Delete('sms/token')
  revokeToken(@CurrentUser() u: AuthUser) {
    return this.payments.revokeToken(u.userId);
  }

  /**
   * Where your phone forwards bank SMS. Auth is the personal token, in the "Authorization: Bearer" or
   * "X-SMS-Token" header, or in ?token= for forwarder apps that can only set a URL.
   * The body is free-form JSON: {"text": "...", "from": "CIB"} (also accepts message/msg/body and sender/address).
   */
  @Public()
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @HttpCode(200)
  @Post('sms/ingest')
  ingest(
    @Headers('authorization') auth: string | undefined,
    @Headers('x-sms-token') headerToken: string | undefined,
    @Query('token') queryToken: string | undefined,
    @Body() body: Record<string, unknown>,
  ) {
    const bearer = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : undefined;
    return this.payments.ingest(headerToken ?? bearer ?? queryToken, body);
  }
}
