import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsMongoId, IsOptional, IsString, Length, Matches, Max, Min, ValidateNested } from 'class-validator';

/** How it was paid. Every field is optional; send null to clear one. */
export class PaymentDto {
  @IsOptional() @IsIn(['card', 'cash', 'atm', 'instapay', 'wallet', 'transfer', 'cheque', null]) method?: string | null;
  @IsOptional() @IsIn(['visa', 'mastercard', 'meeza', 'amex', null]) network?: string | null;
  @IsOptional() @IsIn(['credit', 'debit', 'prepaid', null]) cardKind?: string | null;
  @IsOptional() @Matches(/^\d{4}$/) last4?: string | null;
  @IsOptional() @IsIn(['pos', 'online', 'contactless', 'apple_pay', 'google_pay', null]) channel?: string | null;
  @IsOptional() @IsString() @Length(1, 40) bank?: string | null;
  @IsOptional() @IsString() @Length(1, 40) wallet?: string | null;
}

const MAX_AMOUNT = 1_000_000_000_00; // 1 billion in minor units

export class CreateIncomeDto {
  /** Minor units (piasters). 85 EGP = 8500. */
  @IsInt() @Min(1) @Max(MAX_AMOUNT) amount: number;
  @IsDateString() date: string;
  @IsOptional() @IsString() @Length(1, 80) counterparty?: string;
  @IsOptional() @IsString() @Length(0, 500) note?: string;
  @IsOptional() @ValidateNested() @Type(() => PaymentDto) payment?: PaymentDto | null;
}

export class CreateExpenseDto extends CreateIncomeDto {
  @IsMongoId() jar: string;
}

export class CreateTransferDto {
  @IsInt() @Min(1) @Max(MAX_AMOUNT) amount: number;
  @IsDateString() date: string;
  @IsMongoId() fromJar: string;
  @IsMongoId() toJar: string;
  @IsOptional() @IsString() @Length(0, 500) note?: string;
}

export class UpdateTransactionDto {
  @IsOptional() @IsInt() @Min(1) @Max(MAX_AMOUNT) amount?: number;
  @IsOptional() @ValidateNested() @Type(() => PaymentDto) payment?: PaymentDto | null;
  @IsOptional() @IsDateString() date?: string;
  @IsOptional() @IsMongoId() jar?: string;
  @IsOptional() @IsString() @Length(1, 80) counterparty?: string;
  @IsOptional() @IsString() @Length(0, 500) note?: string;
}

export class ListTransactionsQuery {
  @IsOptional() @IsIn(['income', 'expense', 'transfer']) type?: string;
  @IsOptional() @IsMongoId() jar?: string;
  @IsOptional() @IsMongoId() counterparty?: string;
  @IsOptional() @IsIn(['card', 'cash', 'atm', 'instapay', 'wallet', 'transfer', 'cheque', 'unknown']) paymentMethod?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @IsIn(['true', 'false']) deleted?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(500) limit?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) skip?: number;
}
