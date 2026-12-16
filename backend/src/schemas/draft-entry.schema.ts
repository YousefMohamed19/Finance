import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types, SchemaTypes } from 'mongoose';
import { encryptedString } from '../common/crypto';
import { schemaOptions } from './base';
import { Payment, PaymentSchema } from './payment.schema';

/** Entries the parser was not sure about. They wait here for a one-tap confirmation. */
@Schema(schemaOptions)
export class DraftEntry {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true, index: true }) user: Types.ObjectId;
  @Prop({ ...encryptedString, required: true }) raw: string;
  @Prop({ type: String, required: true, enum: ['income', 'expense'] }) type: 'income' | 'expense';
  @Prop() amount?: number;
  @Prop() jarKey?: string;
  @Prop(encryptedString) counterparty?: string;
  @Prop({ required: true }) date: string;
  @Prop({ default: 0 }) confidence: number;
  @Prop({ type: [String], default: [] }) reasons: string[];
  @Prop({ type: PaymentSchema, default: null }) payment?: Payment | null;
  /** Currency the bank reported. Not EGP means the user must enter the EGP amount before confirming. */
  @Prop({ type: String, default: 'EGP' }) currency: string;
  /** Balance or available limit the bank reported after this transaction (minor units). */
  @Prop() balance?: number;
  @Prop({ type: String, default: null }) internalMove?: string | null;
  /** Keyed hash of the raw message, so the same SMS forwarded twice is only imported once. */
  @Prop() rawHash?: string;
  @Prop({ type: String, default: 'quick' }) origin: 'quick' | 'telegram' | 'bank' | 'sms';
  @Prop({ type: String, default: 'pending', enum: ['pending', 'confirming', 'confirmed', 'discarded'] }) status: string;
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Transaction' }) transaction?: Types.ObjectId;
}
export type DraftEntryDocument = HydratedDocument<DraftEntry>;
export const DraftEntrySchema = SchemaFactory.createForClass(DraftEntry);
DraftEntrySchema.index({ user: 1, rawHash: 1 });
