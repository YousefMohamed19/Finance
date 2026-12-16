/** How something was paid. Mirrors backend/src/domain/payment.ts. */
export type PaymentMethod = 'card' | 'cash' | 'atm' | 'instapay' | 'wallet' | 'transfer' | 'cheque';
export type CardNetwork = 'visa' | 'mastercard' | 'meeza' | 'amex';
export type CardKind = 'credit' | 'debit' | 'prepaid';

export interface Payment {
  method: PaymentMethod | null;
  network: CardNetwork | null;
  cardKind: CardKind | null;
  last4: string | null;
  channel: 'pos' | 'online' | 'contactless' | 'apple_pay' | 'google_pay' | null;
  bank: string | null;
  wallet: string | null;
}

export interface PaymentCard {
  last4: string;
  label?: string;
  network?: CardNetwork | null;
  cardKind?: CardKind | null;
  bank?: string | null;
}

export const METHODS: { value: PaymentMethod; label: string; icon: string }[] = [
  { value: 'card', label: 'Card', icon: '💳' },
  { value: 'cash', label: 'Cash', icon: '💵' },
  { value: 'instapay', label: 'InstaPay', icon: '⚡' },
  { value: 'wallet', label: 'Mobile wallet', icon: '📱' },
  { value: 'transfer', label: 'Bank transfer', icon: '🏦' },
  { value: 'atm', label: 'ATM withdrawal', icon: '🏧' },
  { value: 'cheque', label: 'Cheque', icon: '🧾' },
];
export const NETWORKS: { value: CardNetwork; label: string }[] = [
  { value: 'visa', label: 'Visa' },
  { value: 'mastercard', label: 'Mastercard' },
  { value: 'meeza', label: 'Meeza' },
  { value: 'amex', label: 'Amex' },
];
export const WALLETS = ['Vodafone Cash', 'Etisalat Cash', 'Orange Cash', 'WE Pay', 'Fawry', 'ValU', 'Telda'];

const CHANNELS = { pos: 'in store', online: 'online', contactless: 'contactless', apple_pay: 'Apple Pay', google_pay: 'Google Pay' };

export const emptyPayment = (): Payment => ({ method: null, network: null, cardKind: null, last4: null, channel: null, bank: null, wallet: null });

export function hasPayment(p?: Partial<Payment> | null): p is Payment {
  return !!p && Object.values(p).some((v) => v !== null && v !== undefined && v !== '');
}

export function methodIcon(p?: Partial<Payment> | null) {
  return METHODS.find((m) => m.value === p?.method)?.icon ?? (p?.network ? '💳' : '❔');
}

/** "CIB Visa credit •4421 (online)", "Vodafone Cash", "Cash". */
export function paymentLabel(p?: Partial<Payment> | null, cards: PaymentCard[] = []): string {
  if (!hasPayment(p)) return 'Not set';
  const saved = p.last4 ? cards.find((c) => c.last4 === p.last4 && c.label) : undefined;
  const parts: string[] = [];
  if (saved) parts.push(saved.label!);
  else if (p.method === 'wallet' && p.wallet) parts.push(p.wallet);
  else if (p.method === 'card' || p.network) {
    if (p.bank) parts.push(p.bank);
    parts.push(NETWORKS.find((n) => n.value === p.network)?.label ?? 'Card');
    if (p.cardKind) parts.push(p.cardKind);
  } else if (p.method) {
    parts.push(METHODS.find((m) => m.value === p.method)!.label);
    if (p.bank && p.method !== 'cash') parts.push(`(${p.bank})`);
  } else if (p.bank) parts.push(p.bank);
  if (p.last4 && !saved) parts.push(`•${p.last4}`);
  if (p.channel) parts.push(`(${CHANNELS[p.channel]})`);
  return parts.join(' ');
}
