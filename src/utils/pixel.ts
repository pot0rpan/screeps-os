export function generatePixel(): void {
  if (
    Game.cpu.bucket === 10000 &&
    typeof Game.cpu.generatePixel === 'function'
  ) {
    console.log('<span style="color: #ff7378">Generating pixel</span>');
    Game.cpu.generatePixel();
  }
}
