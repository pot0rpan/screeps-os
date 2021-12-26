export function average(...numbers: number[]): number {
  if (!numbers.length) return 0;
  return numbers.reduce((total, num) => total + num, 0) / numbers.length;
}

export function formatNumber(number: number): string {
  return number.toLocaleString('en-US');
}
