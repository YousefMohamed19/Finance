import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types, SchemaTypes } from 'mongoose';
import { encryptedString } from '../common/crypto';
import { schemaOptions } from './base';
import { Payment, PaymentSchema } from './payment.schema';

export type TransactionType = 'income' | 'expense' | 'transfer';
export type TransactionOrigin = 'manual' | 'quick' | 'telegram' | 'recurring' | 'bank' | 'sms' | 'draft';

@Schema({ _id: false })
export class Split {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Jar', required: true }) jar: Types.ObjectId;
  @Prop({ required: true }) amount: number;
}

/** All amounts are integers in minor units (piasters). Never floats. */
@Schema(schemaOptions)
export class Transaction {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true }) user: Types.ObjectId;
  @Prop({ type: String, required: true, enum: ['income', 'expense', 'transfer'] }) type: TransactionType;
  @Prop({ required: true, min: 1, validate: Number.isInteger }) amount: number;
  @Prop({ required: true }) date: Date;

  /** expense: the jar it is paid from. */
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Jar' }) jar?: Types.ObjectId;
  /** transfer: from -> to. */
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Jar' }) fromJar?: Types.ObjectId;
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Jar' }) toJar?: Types.ObjectId;
  /** income: how it was split, frozen at the time it arrived. */
  @Prop({ type: [Split], default: undefined }) splits?: Split[];
  @Prop({ type: SchemaTypes.ObjectId, ref: 'AllocationVersion' }) allocationVersion?: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Counterparty' }) counterparty?: Types.ObjectId;
  @Prop(encryptedString) note?: string;
  /** How it was paid (Visa, cash, InstaPay...). Null when unknown. */
  @Prop({ type: PaymentSchema, default: null }) payment?: Payment | null;
  @Prop({ type: String, default: 'manual' }) origin: TransactionOrigin;
  @Prop({ type: SchemaTypes.ObjectId, ref: 'RecurringRule' }) recurringRule?: Types.ObjectId;
  /** Soft delete: nothing is ever lost by accident. */
  @Prop({ type: Date, default: null }) deletedAt: Date | null;
}
export type TransactionDocument = HydratedDocument<Transaction>;
export const TransactionSchema = SchemaFactory.createForClass(Transaction);
TransactionSchema.index({ user: 1, deletedAt: 1, date: -1 });
