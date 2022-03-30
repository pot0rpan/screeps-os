import { unpackId } from 'utils/packrat';
import { ProcessType } from '..';
import { ColonySubProcess, ColonySubProcessData } from './colony';

export interface LinkQueueProcessData extends ColonySubProcessData {}

export class LinkQueueProcess extends ColonySubProcess<LinkQueueProcessData> {
  type: ProcessType = 'LINK_QUEUE';

  private STALE_REQUEST_TIMEOUT = 10;

  run() {
    // Make sure colony still exists and we have a link (center should be constructed first)
    if (!this.colony || !this.colony!.centerLink?.isActive()) {
      this.complete = true;
      return;
    }

    const queue = this.colony.linkQueue;

    const used = new Set<Id<StructureLink>>();

    while (queue.length) {
      const next = queue.shift();
      if (!next) break;

      if (Game.time - next.ts > this.STALE_REQUEST_TIMEOUT) {
        this.colony.cancelLinkTransfer(next.from, next.to);
        continue;
      }

      // Don't run on same tick, `from` link may not actually be full until next tick
      if (Game.time === next.ts) continue;

      // Perform the transfer
      const from = Game.getObjectById(unpackId<StructureLink>(next.from));
      const to = Game.getObjectById(unpackId<StructureLink>(next.to));

      if (!from || !to) {
        this.colony.cancelLinkTransfer(next.from, next.to);
        continue;
      }

      if (
        from.cooldown ||
        used.has(from.id) ||
        used.has(to.id) ||
        !to.store.getFreeCapacity(RESOURCE_ENERGY)
      ) {
        continue;
      }

      used.add(from.id);
      used.add(to.id);

      from.transferEnergy(to);
    }
  }
}
