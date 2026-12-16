import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

/** How a transaction was paid: card (network, kind, last 4), cash, ATM, InstaPay, mobile wallet, transfer. */
@Schema({ _id: false })
export class Payment {
  @Prop({ type: String, enum: ['card', 'cash', 'atm', 'instapay', 'wallet', 'transfer', 'cheque', null], default: null }) method: string | null;
  @Prop({ type: String, enum: ['visa', 'mastercard', 'meeza', 'amex', null], default: null }) network: string | null;
  @Prop({ type: String, enum: ['credit', 'debit', 'prepaid', null], default: null }) cardKind: string | null;
  @Prop({ type: String, match: /^\d{4}$/, default: null }) last4: string | null;
  @Prop({ type: String, enum: ['pos', 'online', 'contactless', 'apple_pay', 'google_pay', null], default: null }) channel: string | null;
  @Prop({ type: String, default: null }) bank: string | null;
  @Prop({ type: String, default: null }) wallet: string | null;
}
export const PaymentSchema = SchemaFactory.createForClass(Payment);

/** A card the user owns, so "ending 4421" in an SMS can be shown as "CIB Visa credit". */
@Schema({ _id: false })
export class PaymentCard {
  @Prop({ required: true, match: /^\d{4}$/ }) last4: string;
  @Prop() label?: string;
  @Prop({ type: String, enum: ['visa', 'mastercard', 'meeza', 'amex', null], default: null }) network?: string | null;
  @Prop({ type: String, enum: ['credit', 'debit', 'prepaid', null], default: null }) cardKind?: string | null;
  @Prop({ type: String, default: null }) bank?: string | null;
}
export const PaymentCardSchema = SchemaFactory.createForClass(PaymentCard);
