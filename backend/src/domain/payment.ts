/**
 * Works out HOW money was paid or received, from a bank SMS / app notification or a quick-add line.
 * Rule-based like the rest of the parser: no AI model, no API keys, works offline.
 *
 *   "Your Visa credit card ending 4421 was charged EGP 250.00 at CARREFOUR"  -> card, visa, credit, 4421
 *   "تم سحب مبلغ 1000 جنيه من ماكينة الصراف الآلي"                         -> atm (cash withdrawal)
 *   "تم تحويل 500 جنيه عبر انستاباي الى ahmed@instapay"                       -> instapay
 *   "uber 85 cash", "lunch 150 visa", "netflix 120 فيزا"                       -> cash / card visa
 */

export type PaymentMethod = 'card' | 'cash' | 'atm' | 'instapay' | 'wallet' | 'transfer' | 'cheque';
export type CardNetwork = 'visa' | 'mastercard' | 'meeza' | 'amex';
export type CardKind = 'credit' | 'debit' | 'prepaid';
export type PaymentChannel = 'pos' | 'online' | 'contactless' | 'apple_pay' | 'google_pay';

export interface PaymentInfo {
  method: PaymentMethod | null;
  network: CardNetwork | null;
  cardKind: CardKind | null;
  last4: string | null;
  channel: PaymentChannel | null;
  bank: string | null;
  wallet: string | null; // Vodafone Cash, Etisalat Cash...
}

/** Why a bank message should not become a transaction at all. */
export type SkipReason = 'otp' | 'declined' | 'not_transaction';

/** Bank events that move money between your own pockets rather than spending or earning it. */
export type InternalMove = 'atm_withdrawal' | 'card_bill_payment' | 'own_transfer';

export interface BankMessageInfo {
  payment: PaymentInfo;
  direction: 'debit' | 'credit' | null;
  amount: number | null; // minor units, in `currency`
  currency: string; // ISO code, EGP by default
  balance: number | null; // available balance / limit after the transaction, minor units
  skip: SkipReason | null;
  internalMove: InternalMove | null;
  /** The message with balances, card numbers, times and the amount taken out: what is left names the merchant. */
  rest: string;
}

/** A user's saved card, so "ending 4421" can be shown as "CIB Visa credit". */
export interface KnownCard {
  last4: string;
  label?: string;
  network?: CardNetwork | null;
  cardKind?: CardKind | null;
  bank?: string | null;
}

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

function normalize(text: string): string {
  return text
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
    .replace(/٫/g, '.')
    .replace(/٬/g, ',')
    .replace(/[إأآ]/g, 'ا')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Like \b, but also works next to Arabic letters. */
const W = (pattern: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${pattern})(?![\\p{L}\\p{N}])`, 'iu');

/** Sender IDs / names of common Egyptian banks and wallets. Extend freely. */
export const BANKS: Array<[string, RegExp]> = [
  ['CIB', W('cib|commercial international bank|التجاري الدولي')],
  ['NBE', W('nbe|national bank of egypt|الاهلي المصري|البنك الاهلي')],
  ['Banque Misr', W('banque ?misr|بنك مصر')],
  ['QNB', W('qnb|qnb alahli|qnb الاهلي')],
  ['HSBC', W('hsbc')],
  ['AAIB', W('aaib|arab african')],
  ['Alex Bank', W('alex ?bank|بنك الاسكندرية')],
  ['Banque du Caire', W('banque du caire|بنك القاهرة')],
  ['ADIB', W('adib|abu dhabi islamic')],
  ['Emirates NBD', W('emirates ?nbd|enbd')],
  ['FAB', W('first abu dhabi|fab bank')],
  ['Faisal Bank', W('faisal|فيصل')],
  ['Credit Agricole', W('credit agricole|ca ?egypt|كريدي اجريكول')],
  ['Attijariwafa', W('attijari')],
  ['Mashreq', W('mashreq')],
  ['NBK', W('nbk')],
  ['Housing & Development Bank', W('hdb|الاسكان والتعمير')],
  ['Suez Canal Bank', W('suez canal bank|بنك قناة السويس')],
];

const WALLETS: Array<[string, RegExp]> = [
  ['Vodafone Cash', W('vodafone ?cash|فودافون ?كاش')],
  ['Etisalat Cash', W('etisalat ?cash|e& ?cash|e& money|اتصالات ?كاش')],
  ['Orange Cash', W('orange ?(?:cash|money)|اورنج ?(?:كاش|موني)')],
  ['WE Pay', W('we ?pay|وي ?باي')],
  ['Fawry', W('fawry|myfawry|فوري')],
  ['ValU', W('valu|فاليو')],
  ['Telda', W('telda|تيلدا')],
];

const CURRENCIES: Array<[string, string]> = [
  ['EGP', 'egp|e\\.g\\.p|l\\.e\\.?|le|جنيه(?:ا|ات)?|جم|ج\\.م\\.?'],
  ['USD', 'usd|us\\$|\\$|دولار'],
  ['EUR', 'eur|€|يورو'],
  ['GBP', 'gbp|£|استرليني'],
  ['SAR', 'sar|ريال سعودي|ر\\.س'],
  ['AED', 'aed|درهم'],
  ['KWD', 'kwd|دينار كويتي'],
];
const ANY_CURRENCY = CURRENCIES.map(([, re]) => re).join('|');
const NUMBER = '\\d{1,3}(?:,\\d{3})+(?:\\.\\d{1,2})?|\\d+(?:\\.\\d{1,2})?';

const BALANCE_WORDS =
  'available(?: balance| limit| credit limit| bal)?|avail(?:able)?\\.? (?:bal|limit)|avl\\.? ?(?:bal|lmt|limit)?|a/?c bal|bal(?:ance)?|current balance|remaining limit|limit|الرصيد(?: المتاح| الحالي)?|رصيدك(?: المتاح| الحالي)?|رصيد(?: متاح)?|الحد(?: الائتماني)?(?: المتاح)?|المتاح';

function toMinor(numberText: string): number {
  const [whole, frac = ''] = numberText.replace(/,/g, '').split('.');
  return Number(whole) * 100 + Number(frac.padEnd(2, '0').slice(0, 2) || 0);
}

function currencyCode(token: string): string {
  for (const [code, re] of CURRENCIES) if (new RegExp(`^(?:${re})$`, 'iu').test(token.trim())) return code;
  return 'EGP';
}

function cut(text: string, start: number, end: number) {
  return `${text.slice(0, start)} ${text.slice(end)}`;
}

/** Card number fragments: "ending 4421", "**4421", "XXXX-4421", "رقم ****4421", "المنتهية ب 4421". */
function extractLast4(text: string): { last4: string | null; rest: string } {
  const patterns = [
    /(?:ending(?: with| in)?|ends with|last 4(?: digits)?|no\.?|number|card|acct|a\/c|account|رقم|المنتهية(?: ب| بـ| برقم)?|المنتهي(?: ب)?|بطاقة)\s*[:#]?\s*[x*•.\-#]*\s*(\d{4})(?!\d)/iu,
    /[x*•#]{2,}[\s\-]*(?:[x*•#]{2,}[\s\-]*)*(\d{4})(?!\d)/iu,
    /\b\d{4,6}[x*•]{4,}(\d{4})(?!\d)/iu,
  ];
  for (const re of patterns) {
    const m = re.exec(text);
    if (m) return { last4: m[1], rest: cut(text, m.index, m.index + m[0].length) };
  }
  return { last4: null, rest: text };
}

/** Detects the method from wording alone. Used for bank messages and for quick-add lines like "uber 85 cash". */
export function detectPayment(input: string, opts: { sender?: string } = {}): { payment: PaymentInfo; rest: string } {
  let text = normalize(input);
  const payment: PaymentInfo = { method: null, network: null, cardKind: null, last4: null, channel: null, bank: null, wallet: null };
  const take = (re: RegExp) => {
    const m = re.exec(text);
    if (!m) return false;
    text = cut(text, m.index, m.index + m[0].length);
    return true;
  };

  const sender = opts.sender ? normalize(opts.sender) : '';
  for (const [name, re] of BANKS) {
    if ((sender && re.test(sender)) || take(re)) {
      payment.bank = name;
      break;
    }
  }

  for (const [name, re] of WALLETS) {
    if ((sender && re.test(sender)) || take(re)) {
      payment.wallet = name;
      payment.method = 'wallet';
      break;
    }
  }

  if (take(W('apple ?pay|ابل ?باي'))) payment.channel = 'apple_pay';
  else if (take(W('google ?pay|gpay|جوجل ?باي'))) payment.channel = 'google_pay';
  else if (take(W('contactless|tap to pay|nfc|لاتلامسي'))) payment.channel = 'contactless';
  else if (take(W('online|e-?commerce|internet (?:purchase|transaction)|web purchase|اونلاين|عبر الانترنت|الشراء عبر الانترنت'))) payment.channel = 'online';
  else if (W('pos|purchase at|point of sale|نقاط البيع').test(text)) payment.channel = 'pos';

  if (take(W('visa|فيزا'))) payment.network = 'visa';
  else if (take(W('master ?card|ماستر ?كارد|ماستركارد'))) payment.network = 'mastercard';
  else if (take(W('meeza|ميزة|ميزه'))) payment.network = 'meeza';
  else if (take(W('amex|american express'))) payment.network = 'amex';

  if (take(W('credit card|بطاقة الائتمان|البطاقة الائتمانية|بطاقتك الائتمانية|كريديت(?: كارد)?|كارت الائتمان|ائتمان'))) payment.cardKind = 'credit';
  else if (take(W('debit card|دبت|بطاقة الخصم|كارت الخصم'))) payment.cardKind = 'debit';
  else if (take(W('prepaid(?: card)?|مسبقة الدفع'))) payment.cardKind = 'prepaid';

  const card = extractLast4(text);
  if (card.last4) {
    payment.last4 = card.last4;
    text = card.rest;
  }

  if (payment.method === null) {
    if (W('atm|cash withdrawal|withdrawn? from atm|صراف|ماكينة|ماكينه|سحب نقدي').test(text)) payment.method = 'atm';
    else if (take(W('insta ?pay|انستا ?باي|انستاباي|ipn'))) payment.method = 'instapay';
    else if (W('cheque|check deposit|شيك').test(text)) payment.method = 'cheque';
    else if (
      payment.network || payment.cardKind || payment.channel || payment.last4 && /card|بطاق|كارت/iu.test(input) ||
      W('card|بطاقة|بطاقتك|كارت|الكارت|الفيزا').test(text)
    ) {
      payment.method = 'card';
    } else if (W('transfer(?:red)?|ach|swift|iban|wire|حوالة|حواله|تحويل').test(text)) payment.method = 'transfer';
    else if (take(W('cash|كاش|نقدي|نقدا|نقدًا|كاش في ايدي'))) payment.method = 'cash';
  }
  // A plain "Visa" in a quick-add line means a card.
  if (payment.method === 'card' || (payment.method === null && payment.network)) payment.method = 'card';

  return { payment, rest: text };
}

export function hasPayment(p: PaymentInfo | null | undefined): boolean {
  return !!p && Object.values(p).some((v) => v !== null && v !== undefined);
}

/** Fills in network/kind/bank from a saved card when the SMS only says "ending 4421". */
export function applyKnownCards(payment: PaymentInfo, cards: KnownCard[]): PaymentInfo {
  if (!payment.last4) return payment;
  const card = cards.find((c) => c.last4 === payment.last4);
  if (!card) return payment;
  return {
    ...payment,
    method: payment.method ?? 'card',
    network: payment.network ?? card.network ?? null,
    cardKind: payment.cardKind ?? card.cardKind ?? null,
    bank: payment.bank ?? card.bank ?? null,
  };
}

const METHOD_LABELS: Record<PaymentMethod, string> = {
  card: 'Card',
  cash: 'Cash',
  atm: 'ATM withdrawal',
  instapay: 'InstaPay',
  wallet: 'Mobile wallet',
  transfer: 'Bank transfer',
  cheque: 'Cheque',
};
const NETWORK_LABELS: Record<CardNetwork, string> = { visa: 'Visa', mastercard: 'Mastercard', meeza: 'Meeza', amex: 'Amex' };
const CHANNEL_LABELS: Record<PaymentChannel, string> = {
  pos: 'in store',
  online: 'online',
  contactless: 'contactless',
  apple_pay: 'Apple Pay',
  google_pay: 'Google Pay',
};

/** "CIB Visa credit •4421 (online)", "Vodafone Cash", "Cash". */
export function paymentLabel(p: PaymentInfo | null | undefined, cards: KnownCard[] = []): string {
  if (!hasPayment(p)) return 'Not set';
  const saved = p!.last4 ? cards.find((c) => c.last4 === p!.last4 && c.label) : undefined;
  const parts: string[] = [];
  if (saved) parts.push(saved.label!);
  else if (p!.method === 'wallet' && p!.wallet) parts.push(p!.wallet);
  else if (p!.method === 'card' || p!.network) {
    if (p!.bank) parts.push(p!.bank);
    parts.push(p!.network ? NETWORK_LABELS[p!.network] : 'Card');
    if (p!.cardKind) parts.push(p!.cardKind);
  } else if (p!.method) {
    parts.push(METHOD_LABELS[p!.method]);
    if (p!.bank && p!.method !== 'cash') parts.push(`(${p!.bank})`);
  } else if (p!.bank) parts.push(p!.bank);
  if (p!.last4 && !saved) parts.push(`•${p!.last4}`);
  if (p!.channel) parts.push(`(${CHANNEL_LABELS[p!.channel]})`);
  return parts.join(' ');
}

/** Grouping key for "spending by payment method" insights. */
export function paymentGroup(p: PaymentInfo | null | undefined): string {
  if (!hasPayment(p) || !p!.method) return 'unknown';
  if (p!.method === 'card') return p!.network ? `card:${p!.network}${p!.cardKind ? `:${p!.cardKind}` : ''}` : 'card';
  if (p!.method === 'wallet' && p!.wallet) return `wallet:${p!.wallet}`;
  return p!.method;
}

const OTP = W(
  'otp|one[- ]time (?:password|passcode|pin)|verification code|activation code|security code|authentication code|do not share|don\'t share|لا تشارك|لا تعطي|كود التحقق|رمز التحقق|كلمة المرور المؤقتة|الرقم السري المؤقت|كود التفعيل|رمز التفعيل',
);
const DECLINED = W(
  'declined|rejected|failed|unsuccessful|was not completed|insufficient (?:funds|balance)|could not be processed|مرفوضة|مرفوض|رفض|لم تتم|فشلت|غير كاف(?:ي)?',
);
const CREDIT_WORDS = W(
  'credited|credit(?:ed)? to|received|deposit(?:ed)?|refund(?:ed)?|reversal|reversed|cashback|salary|incoming transfer|transfer(?:red)? to your (?:account|card|wallet)|added to your|تم ايداع|ايداع|تم استلام|استلمت|تم اضافة|اضافة|تمت اضافة|مرتب|راتب|استرداد|مرتجع|وارد|اليك|إليك|لحسابك',
);
const DEBIT_WORDS = W(
  'debited|charged|purchase|spent|paid|payment (?:to|of|at)|withdrawn|withdrawal|sent|transfer(?:red)? (?:to|of)|outgoing|deducted|تم خصم|خصم|سحب|شراء|تم الشراء|عملية شراء|تم تحويل|تم دفع|دفع|سداد|صادر|ارسال|تم ارسال',
);

/** True when a pasted line looks like a bank or wallet message rather than a quick-add like "uber 85". */
export function looksLikeBankMessage(input: string): boolean {
  const text = normalize(input);
  if (text.length < 30) return false;
  const signals = [
    /(ending|card|acct|account|a\/c|بطاق|كارت|حساب|محفظ)/iu,
    new RegExp(`(?<![\\p{L}])(?:${ANY_CURRENCY})\\s*(?:${NUMBER})|(?:${NUMBER})\\s*(?:${ANY_CURRENCY})(?![\\p{L}])`, 'iu'),
    /(debited|credited|charged|purchase|withdraw|transaction|balance|خصم|ايداع|سحب|شراء|عملية|رصيد|تحويل|تم)/iu,
    /(dear|customer|عميل|عزيزي)/iu,
    /([x*•]{2,}\d{4}|ending\s*\d{4})/iu,
  ];
  return signals.filter((re) => re.test(text)).length >= 3;
}

/**
 * Reads a bank / wallet SMS or app notification: amount, currency, debit or credit, how it was paid,
 * and the balance after. Messages that are not a money movement (OTP codes, declined attempts) are flagged
 * with `skip` so they are never saved.
 */
export function analyzeBankMessage(input: string, opts: { sender?: string } = {}): BankMessageInfo {
  const { payment, rest: afterPayment } = detectPayment(input, opts);
  let text = afterPayment;
  const original = normalize(input);

  // Times like 14:22, 2:05 PM.
  text = text.replace(/\b\d{1,2}:\d{2}(?::\d{2})?\s*(?:[ap]\.?m\.?|ص|م)?/giu, ' ');
  // Reference numbers.
  text = text.replace(
    /(?<![\p{L}\p{N}])(?:ref(?:erence)?(?: no\.?| number)?|trx(?: id)?|txn(?: id)?|rrn|auth(?: code)?|رقم العملية|الرقم المرجعي|رقم مرجعي|مرجع)(?![\p{L}])\s*[:#.]?\s*[\w-]*\d[\w-]*/giu,
    ' ',
  );
  // Phone numbers (wallet transfers).
  text = text.replace(/(?:\+?20)?0?1[0125]\d{8}\b/g, ' ');

  // Balances: "Available balance EGP 5,000", "الرصيد المتاح 5000 جنيه" -> remember and remove.
  let balance: number | null = null;
  const balanceRe = new RegExp(
    `(?:${BALANCE_WORDS})\\s*(?:is|:|=|هو|بعد العملية)?\\s*(?:(?:${ANY_CURRENCY})\\s*)?(${NUMBER})(?:\\s*(?:${ANY_CURRENCY}))?`,
    'iu',
  );
  const bm = balanceRe.exec(text);
  if (bm) {
    balance = toMinor(bm[1]);
    text = text.slice(0, bm.index); // Everything after the balance is boilerplate.
  }

  // Amount: the first number written next to a currency; otherwise the first "amount/مبلغ N".
  let amount: number | null = null;
  let currency = 'EGP';
  const withCurrency = new RegExp(
    `(?<![\\p{L}])(${ANY_CURRENCY})\\s*(${NUMBER})|(${NUMBER})\\s*(${ANY_CURRENCY})(?![\\p{L}])`,
    'iu',
  ).exec(text);
  if (withCurrency) {
    amount = toMinor(withCurrency[2] ?? withCurrency[3]);
    currency = currencyCode(withCurrency[1] ?? withCurrency[4]);
    text = cut(text, withCurrency.index, withCurrency.index + withCurrency[0].length);
  } else {
    const labelled = new RegExp(`(?:amount(?: of)?|amt|مبلغ|بمبلغ|بقيمة|قيمة)\\s*[:=]?\\s*(${NUMBER})`, 'iu').exec(text);
    if (labelled) {
      amount = toMinor(labelled[1]);
      text = cut(text, labelled.index, labelled.index + labelled[0].length);
    }
  }
  if (amount === 0) amount = null;

  const credit = CREDIT_WORDS.test(original);
  const debit = DEBIT_WORDS.test(original);
  let direction: 'debit' | 'credit' | null = null;
  if (credit && !debit) direction = 'credit';
  else if (debit && !credit) direction = 'debit';
  else if (credit && debit) {
    // "تم تحويل 500 جنيه اليك من" / "transfer to your account" are incoming; "refund" wins over "purchase".
    direction = W('اليك|إليك|لحسابك|to your (?:account|card|wallet)|refund|reversal|reversed|استرداد|مرتجع|received|استلام|ايداع|deposited|credited').test(original)
      ? 'credit'
      : 'debit';
  }

  let skip: SkipReason | null = null;
  if (OTP.test(original)) skip = 'otp';
  else if (DECLINED.test(original)) skip = 'declined';
  else if (amount === null || direction === null) skip = 'not_transaction';

  let internalMove: InternalMove | null = null;
  if (payment.method === 'atm' && direction !== 'credit') internalMove = 'atm_withdrawal';
  else if (
    W('(?:credit )?card (?:bill )?payment (?:received|credited)|payment\\b.{0,40}\\b(?:received|credited)\\b.{0,20}\\b(?:for|to|on) your (?:credit )?card|سداد (?:مستحقات|فاتورة)? ?(?:البطاقة|بطاقة)|تم سداد').test(original) &&
    (payment.cardKind === 'credit' || /credit|ائتمان|البطاقة|بطاقة/iu.test(original))
  ) {
    internalMove = 'card_bill_payment';
  } else if (W('own account|between your accounts|to your (?:savings|current) account|بين حساباتك|لحسابك الاخر').test(original)) {
    internalMove = 'own_transfer';
  }

  return { payment, direction, amount, currency, balance, skip, internalMove, rest: text.replace(/\s+/g, ' ').trim() };
}
