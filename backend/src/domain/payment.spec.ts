import { analyzeBankMessage, applyKnownCards, detectPayment, looksLikeBankMessage, paymentGroup, paymentLabel } from './payment';

describe('analyzeBankMessage', () => {
  it('reads an English card purchase: network, kind, last 4, bank, amount, balance', () => {
    const r = analyzeBankMessage(
      'Your Visa credit card ending 4421 was charged EGP 250.00 at CARREFOUR on 12/10/2026 at 14:22. Available limit EGP 10,000.00',
      { sender: 'CIB' },
    );
    expect(r).toMatchObject({ direction: 'debit', amount: 25000, currency: 'EGP', balance: 1000000, skip: null, internalMove: null });
    expect(r.payment).toMatchObject({ method: 'card', network: 'visa', cardKind: 'credit', last4: '4421', bank: 'CIB' });
    expect(paymentLabel(r.payment)).toBe('CIB Visa credit •4421');
  });

  it('reads an Arabic card purchase', () => {
    const r = analyzeBankMessage('تم خصم مبلغ 250.00 جنيه من بطاقتك رقم ****1234 لدى CARREFOUR بتاريخ 12/10/2026 الرصيد المتاح 5000.00 جنيه', {
      sender: 'NBE',
    });
    expect(r).toMatchObject({ direction: 'debit', amount: 25000, balance: 500000 });
    expect(r.payment).toMatchObject({ method: 'card', last4: '1234', bank: 'NBE' });
  });

  it('flags ATM withdrawals as cash moving, not spending', () => {
    const r = analyzeBankMessage('تم سحب مبلغ 1000 جنيه من ماكينة الصراف الآلي ببطاقتك المنتهية ب 5521. رصيدك الحالي 3,200.50 جنيه');
    expect(r).toMatchObject({ direction: 'debit', amount: 100000, balance: 320050, internalMove: 'atm_withdrawal' });
    expect(r.payment.method).toBe('atm');
  });

  it('detects InstaPay in and out', () => {
    expect(analyzeBankMessage('تم تحويل 500 جنيه عبر انستاباي الى ahmed@instapay رقم مرجعي 88771')).toMatchObject({
      direction: 'debit',
      amount: 50000,
      payment: { method: 'instapay' },
    });
    expect(analyzeBankMessage('You have received EGP 1,500.00 via InstaPay from MOHAMED ALI. Ref 99812')).toMatchObject({
      direction: 'credit',
      amount: 150000,
      payment: { method: 'instapay' },
    });
  });

  it('detects mobile wallets', () => {
    const r = analyzeBankMessage('تم استلام مبلغ 300 جنيه من رقم 01012345678 رصيدك 450 جنيه. فودافون كاش');
    expect(r).toMatchObject({ direction: 'credit', amount: 30000, balance: 45000, payment: { method: 'wallet', wallet: 'Vodafone Cash' } });
  });

  it('keeps foreign currency and the online channel', () => {
    const r = analyzeBankMessage('Your Mastercard debit card XXXX-XXXX-XXXX-7788 was used for an online purchase of USD 15.49 at NETFLIX.COM');
    expect(r).toMatchObject({ amount: 1549, currency: 'USD', direction: 'debit' });
    expect(r.payment).toMatchObject({ method: 'card', network: 'mastercard', cardKind: 'debit', last4: '7788', channel: 'online' });
  });

  it('never imports OTP codes or declined payments', () => {
    expect(analyzeBankMessage('Your OTP for purchase of EGP 250.00 at AMAZON is 482913. Do not share it.').skip).toBe('otp');
    expect(analyzeBankMessage('كود التحقق الخاص بك هو 5521 لعملية شراء بمبلغ 300 جنيه').skip).toBe('otp');
    expect(analyzeBankMessage('Transaction of EGP 900.00 on card ending 4421 at ZARA was declined due to insufficient funds').skip).toBe('declined');
    expect(analyzeBankMessage('Dear customer, our branches will be closed on Friday').skip).toBe('not_transaction');
  });

  it('flags credit card bill payments', () => {
    const r = analyzeBankMessage('Payment of EGP 5,000.00 received for your credit card ending 4421. Thank you');
    expect(r.internalMove).toBe('card_bill_payment');
  });

  it('reads Apple Pay over a Meeza card', () => {
    const r = analyzeBankMessage('Apple Pay purchase: EGP 85.00 at UBER *TRIP with Meeza card ending 1010');
    expect(r.payment).toMatchObject({ method: 'card', network: 'meeza', last4: '1010', channel: 'apple_pay' });
  });

  it('does not mistake merchant names for reference numbers or banks', () => {
    expect(analyzeBankMessage('Card ending 4421 charged EGP 99 at CARREFOUR MAADI').rest.toLowerCase()).toContain('carrefour');
  });
});

describe('detectPayment (quick add)', () => {
  it('understands how you paid in a typed line', () => {
    expect(detectPayment('uber 85 cash').payment.method).toBe('cash');
    expect(detectPayment('lunch 150 visa').payment).toMatchObject({ method: 'card', network: 'visa' });
    expect(detectPayment('netflix 120 فيزا').payment).toMatchObject({ method: 'card', network: 'visa' });
    expect(detectPayment('rent 6000 instapay').payment.method).toBe('instapay');
    expect(detectPayment('gave 200 via vodafone cash to sara').payment).toMatchObject({ method: 'wallet', wallet: 'Vodafone Cash' });
    expect(detectPayment('uber 85').payment.method).toBeNull();
  });

  it('removes the payment words so they do not become the merchant', () => {
    expect(detectPayment('lunch 150 visa').rest.trim()).toBe('lunch 150');
  });
});

describe('cards and labels', () => {
  it('fills in a saved card from its last 4 digits', () => {
    const { payment } = detectPayment('card ending 4421');
    const filled = applyKnownCards(payment, [{ last4: '4421', network: 'visa', cardKind: 'credit', bank: 'CIB', label: 'CIB Visa Platinum' }]);
    expect(filled).toMatchObject({ network: 'visa', cardKind: 'credit', bank: 'CIB' });
    expect(paymentLabel(filled, [{ last4: '4421', label: 'CIB Visa Platinum' }])).toBe('CIB Visa Platinum');
  });

  it('groups payments for insights', () => {
    expect(paymentGroup(detectPayment('x 1 visa credit card').payment)).toBe('card:visa:credit');
    expect(paymentGroup(detectPayment('x 1 cash').payment)).toBe('cash');
    expect(paymentGroup(null)).toBe('unknown');
  });

  it('tells a bank SMS from a quick-add line', () => {
    expect(looksLikeBankMessage('Your card ending 4421 was charged EGP 250.00 at CARREFOUR')).toBe(true);
    expect(looksLikeBankMessage('uber 85 cash')).toBe(false);
    expect(looksLikeBankMessage('got 5000 from freelance client Ahmed')).toBe(false);
  });
});
