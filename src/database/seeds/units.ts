import type { SQLiteDatabase } from 'expo-sqlite';

const units = [
  { name: 'Piece', symbol: 'pcs' },
  { name: 'Kilogram', symbol: 'kg' },
  { name: 'Gram', symbol: 'g' },
  { name: 'Litre', symbol: 'L' },
  { name: 'Millilitre', symbol: 'mL' },
  { name: 'Metre', symbol: 'm' },
  { name: 'Centimetre', symbol: 'cm' },
  { name: 'Foot', symbol: 'ft' },
  { name: 'Bag', symbol: 'bag' },
  { name: 'Box', symbol: 'box' },
  { name: 'Pack', symbol: 'pack' },
  { name: 'Roll', symbol: 'roll' },
  { name: 'Pair', symbol: 'pair' },
  { name: 'Dozen', symbol: 'doz' },
];

export async function seedUnits(db: SQLiteDatabase): Promise<void> {
  for (const unit of units) {
    await db.runAsync(
      `
        INSERT INTO units (name, symbol)
        VALUES (?, ?)
        ON CONFLICT(name) DO NOTHING
      `,
      [unit.name, unit.symbol],
    );
  }
}
