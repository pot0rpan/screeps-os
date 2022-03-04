/*
 * Ripped from https://github.com/CarsonBurke/The-International-Screeps-Bot
 * who ripped from from https://github.com/AlinaNova21/ZeSwarm
 * and slightly modified and adjusted for Typescript,
 * then more slight modifications were made here
 * Usage:
 * At top of main: import Memhack from 'utils/MemHack
 * At top of loop() in main: MemHack.pretick()
 */

import { isSim } from 'utils';

declare var RawMemory: {
  _parsed: Memory;
};
declare var global: { Memory?: Memory };

interface IMemHack {
  memory: Memory;
  init: () => void;
  pretick: () => void;
}

export const MemHack: IMemHack = {
  memory: null!,

  init() {
    if (isSim()) return;
    const cpu = Game.cpu.getUsed();

    this.memory = Memory;

    console.log(
      'Memory deserialization CPU:',
      (Game.cpu.getUsed() - cpu).toFixed(3)
    );

    this.memory = RawMemory._parsed;
  },

  pretick() {
    if (isSim()) return;
    delete global.Memory;
    global.Memory = this.memory;
    RawMemory._parsed = this.memory;
  },
};

MemHack.init();
