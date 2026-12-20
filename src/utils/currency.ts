const formatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
});

export function toPaise(value: string): number {
  const normalized = value.trim();

  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
    throw new Error('Invalid monetary amount.');
  }

  const [whole, fraction = ''] = normalized.split('.');

  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));

  if (!Number.isSafeInteger(paise)) {
    throw new Error('Monetary amount is too large.');
  }

  return paise;
}

export function fromPaise(value: number): number {
  return value / 100;
}

export function formatCurrency(paise: number): string {
  return formatter.format(fromPaise(paise));
}
