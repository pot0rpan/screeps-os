import { config } from 'config';
import { Process } from 'pos/os/Process';
import { average, formatNumber } from 'utils/calculations/math';
import { ProcessType } from '..';

type ResourceCache = {
  [roomName: string]: Partial<Record<ResourceConstant, number>>;
};

type ColonyNeeds = Partial<
  Record<
    ResourceConstant,
    {
      needs: { roomName: string; amount: number }[];
      has: { roomName: string; amount: number }[];
    }
  >
>;

// Share only basic resources with each other,
// Rely on own labs for other resources
const RESOURCES_TO_SHARE: ResourceConstant[] = [
  RESOURCE_ENERGY,
  RESOURCE_HYDROGEN,
  RESOURCE_OXYGEN,
  RESOURCE_CATALYST,
  RESOURCE_UTRIUM,
  RESOURCE_LEMERGIUM,
  RESOURCE_KEANIUM,
  RESOURCE_ZYNTHIUM,
];

const MIN_TO_SEND = 3000;
const MAX_TO_SEND = 20000;

function minResourceAmount(roomName: string, resourceType: string): number {
  if (resourceType === RESOURCE_ENERGY) {
    return global.kernel.data.empire
      .getColony(roomName)!
      .budget.targetEnergyStorage();
  } else {
    return 5000;
  }
}

function maxResourceAmount(roomName: string, resourceType: string): number {
  if (resourceType === RESOURCE_ENERGY) {
    return (
      global.kernel.data.empire
        .getColony(roomName)!
        .budget.targetEnergyStorage() + 100000
    );
  } else {
    return 15000;
  }
}

export class MarketProcess extends Process {
  type: ProcessType = 'MARKET';

  private resourceCache: ResourceCache = {};
  private terminalsTransferring: { [roomName: string]: true } = {};
  private purgeRooms: { [roomName: string]: true } = {};

  private init(): void {
    this.resourceCache = this.checkRoomResources();

    this.purgeRooms = this.kernel.data.empire.colonies.reduce<{
      [roomName: string]: true;
    }>((obj, roomName) => {
      if (this.kernel.data.empire.getColony(roomName)?.memory.abandon) {
        obj[roomName] = true;
        this.logger.info('Attempting to purge', roomName);
      }
      return obj;
    }, {});

    this.terminalsTransferring = {};
  }

  run(): void {
    if (Game.cpu.bucket < 500) {
      this.suspend = (config.ticks.MARKET || 100) / 2;
      return;
    }

    this.init();

    const colonyNeeds = this.getColonyNeeds();

    global.ex({ resources: this.resourceCache, colonyNeeds });

    this.handleColonyTransfers(colonyNeeds);
    this.handleBuyingLowResources(colonyNeeds);
    this.handleSellingExcessResources();

    // Suspend half as long if we're purging any colonies
    this.suspend =
      (config.ticks.MARKET || 100) /
      (Object.keys(this.purgeRooms).length ? 2 : 1);
  }

  private checkRoomResources(): ResourceCache {
    const resources: ResourceCache = {};

    for (const roomName of this.kernel.data.empire.colonies) {
      const room = Game.rooms[roomName];
      if (!room.terminal || !room.terminal.isActive()) continue;

      if (!resources[roomName]) resources[roomName] = {};

      for (const resourceType in room.terminal.store) {
        if (room.terminal.store[resourceType as ResourceConstant]) {
          resources[roomName][resourceType as ResourceConstant] =
            room.terminal.store[resourceType as ResourceConstant];

          if (
            resourceType === RESOURCE_ENERGY &&
            room.storage?.store[RESOURCE_ENERGY]
          ) {
            resources[roomName][resourceType as ResourceConstant]! +=
              room.storage.store[RESOURCE_ENERGY];
          }
        }
      }
    }

    return resources;
  }

  private getColonyNeeds(): ColonyNeeds {
    const colonyNeeds: ColonyNeeds = {};

    for (const roomName in this.resourceCache) {
      const colonyResourceCache = this.resourceCache[roomName];

      if (!colonyResourceCache) continue; // Room must not have terminal yet

      for (const resourceType of this.purgeRooms[roomName]
        ? (Object.keys(colonyResourceCache) as ResourceConstant[])
        : RESOURCES_TO_SHARE) {
        const amount = colonyResourceCache[resourceType] || 0;

        // Initialize count object
        if (!colonyNeeds[resourceType]) {
          colonyNeeds[resourceType] = { needs: [], has: [] };
        }

        if (this.purgeRooms[roomName]) {
          colonyNeeds[resourceType]!.has.push({ roomName, amount });
          continue;
        }

        // Check if already in target range
        if (
          amount >= minResourceAmount(roomName, resourceType) &&
          amount <= maxResourceAmount(roomName, resourceType)
        ) {
          continue;
        }

        if (
          (amount > maxResourceAmount(roomName, resourceType) &&
            amount - maxResourceAmount(roomName, resourceType) < MIN_TO_SEND) ||
          (amount < minResourceAmount(roomName, resourceType) &&
            minResourceAmount(roomName, resourceType) - amount < MIN_TO_SEND)
        ) {
          // If not in target range, make sure it's far enough outside of it
          continue;
        }

        if (amount > maxResourceAmount(roomName, resourceType)) {
          colonyNeeds[resourceType]!.has.push({
            roomName,
            amount: Math.min(
              amount - maxResourceAmount(roomName, resourceType),
              MAX_TO_SEND
            ),
          });
        } else {
          colonyNeeds[resourceType]!.needs.push({
            roomName,
            amount: minResourceAmount(roomName, resourceType) - amount,
          });
        }
      }
    }

    return colonyNeeds;
  }

  private handleColonyTransfers(colonyNeeds: ColonyNeeds): void {
    for (const resourceType in colonyNeeds) {
      const resource = colonyNeeds[resourceType as ResourceConstant];

      if (resource?.has.length && resource.needs.length) {
        // Get colony which has the most to spare and isn't already sending this tick
        const has = _.max(
          resource.has.filter(
            ({ roomName }) => !this.terminalsTransferring[roomName]
          ),
          'amount'
        );

        if (!has || typeof has === 'number') continue;

        // Get colony most in need of the resource
        const needs = _.max(resource.needs, 'amount');

        if (!needs || typeof needs === 'number') continue;

        // Perform transfer
        const fromTerminal = Game.rooms[has.roomName].terminal!;
        const amount = Math.min(has.amount, needs.amount);

        console.log(
          `<span style="color: yellow">[Market] Sending ${amount} excess ${resourceType} from ${has.roomName} to ${needs.roomName}</span>`
        );

        fromTerminal.send(
          resourceType as ResourceConstant,
          amount,
          needs.roomName
        );

        this.terminalsTransferring[has.roomName] = true;
      }
    }
  }

  private handleBuyingLowResources(colonyNeeds: ColonyNeeds): void {
    const takenOrders: { [orderId: string]: true } = {};
    let creditsRemaining = Game.market.credits;
    if (creditsRemaining < 1000) return;

    for (const roomName of this.kernel.data.empire.colonies) {
      if (creditsRemaining < 1000) return; // Don't overspend

      // Don't buy if we're abandoning this colony
      if (this.kernel.data.empire.getColony(roomName)?.memory.abandon) {
        continue;
      }

      if (this.terminalsTransferring[roomName]) continue;

      // Only allow spending up to N% of total credits + this colony's balance
      if (
        (Memory.POS.colonies![roomName]!.marketBudget ?? 0) +
          creditsRemaining * 0.05 <=
        1000
      ) {
        console.log(roomName + ' market budget exceeded, blocking purchases');
        continue;
      }

      const terminal = Game.rooms[roomName].terminal;
      if (!terminal || terminal.cooldown) continue;

      for (const resourceType in colonyNeeds) {
        // TODO: Implement creating our own orders for buying energy
        // Otherwise the transaction cost is too high to be worth it
        if (resourceType === RESOURCE_ENERGY) continue;

        const { has, needs } = colonyNeeds[resourceType as ResourceConstant]!;

        // Make sure colony isn't possibly receiving from other colony this tick
        if (has.length) continue;

        // Make sure colony needs this resource
        const needsAmount = needs.find(
          colony => colony.roomName === roomName
        )?.amount;
        if (!needsAmount || needsAmount < MIN_TO_SEND) continue;

        const transactionCostCache: { [orderId: string]: number } = {};

        // Colony needs this resource, and no other colonies have it to share: buy it
        const bestSellOrder = this.getSellOrders(
          resourceType as ResourceConstant
        )
          .filter(order => {
            // Make sure we can use this order
            if (!order.roomName) return false;
            if (takenOrders[order.id]) return false;

            // Make sure price isn't too far above average of last 3 days
            const avgPrice = average(
              ...Game.market
                .getHistory(resourceType as ResourceConstant)
                .slice(-3) // Last 3 of 14 days
                .map(history => history.avgPrice)
            );

            if (order.price > avgPrice * 1.25) return false;

            const maxCanBuy = Math.min(
              needsAmount,
              order.remainingAmount,
              Math.floor(creditsRemaining / order.price)
            );

            if (maxCanBuy < 500) return false;

            // Make sure transaction won't cost too much to be worth it
            // Cache it for sorting in next step
            transactionCostCache[order.id] = Game.market.calcTransactionCost(
              maxCanBuy,
              roomName,
              order.roomName
            );

            // Filter out orders where transaction cost is too high
            if (
              transactionCostCache[order.id] > maxCanBuy * order.price ||
              (resourceType === RESOURCE_ENERGY &&
                transactionCostCache[order.id] > maxCanBuy) // Don't spend more energy than we buy
            ) {
              return false;
            }
            return true;
          })
          // Sort by lowest credit + transaction cost
          .sort(
            (a, b) =>
              a.price * Math.min(needsAmount, a.remainingAmount) +
              transactionCostCache[a.id] -
              (b.price * Math.min(needsAmount, b.remainingAmount) +
                transactionCostCache[b.id])
          )[0];

        if (!bestSellOrder) {
          console.log(
            `[Market] [${roomName}] No good sell orders found for ${formatNumber(
              needsAmount
            )} needed ${resourceType}`
          );
          continue;
        }

        const buyAmount = Math.min(needsAmount, bestSellOrder.remainingAmount);

        console.log(
          `<span style="color: yellow">[Market] [${roomName}] Initiating purchase of ${formatNumber(
            buyAmount
          )} ${resourceType}: will cost ${formatNumber(
            bestSellOrder.price * buyAmount
          )} credits plus ${
            transactionCostCache[bestSellOrder.id]
          } energy cost</span>`
        );

        if (Game.market.deal(bestSellOrder.id, buyAmount, roomName) === OK) {
          this.updateColonyBudget(
            roomName,
            bestSellOrder.price * buyAmount * -1
          );
          takenOrders[bestSellOrder.id] = true;
          this.terminalsTransferring[roomName] = true;
          break;
        }
      }
    }
  }

  private handleSellingExcessResources(): void {
    const takenOrders: { [orderId: string]: true } = {};

    for (const roomName of this.kernel.data.empire.colonies) {
      if (this.terminalsTransferring[roomName]) continue;
      const cache = this.resourceCache[roomName];
      const excessResources: { type: ResourceConstant; amount: number }[] = [];
      const terminal = Game.rooms[roomName].terminal;
      if (!terminal || terminal.cooldown) return;

      for (const resourceType in cache) {
        // Save energy for controller or other colonies in need
        if (resourceType === RESOURCE_ENERGY) continue;

        const amount = cache[resourceType as ResourceConstant]!;
        const excess =
          amount -
          (this.purgeRooms[roomName]
            ? 0
            : maxResourceAmount(roomName, resourceType));

        if (excess > MIN_TO_SEND) {
          excessResources.push({
            type: resourceType as ResourceConstant,
            amount: excess,
          });
        }
      }

      if (!excessResources.length) continue;

      // Try to sell resource with most excess first
      for (const toSell of excessResources.sort(
        (a, b) => b.amount - a.amount
      )) {
        const transactionCostCache: Record<string, number> = {};

        // Look for best sell order based on total profit
        const bestBuyOrder = this.getBuyOrders(toSell.type)
          .filter(order => {
            if (!order.roomName) return false;
            if (takenOrders[order.id]) return false;

            // Make sure price isn't too far below average of last 3 days
            const avgPrice = average(
              ...Game.market
                .getHistory(toSell.type)
                .slice(11) // Last 3 of 14 days: 11, 12, 13
                .map(history => history.avgPrice)
            );

            if (order.price < avgPrice * 0.75) return false;

            const maxCanSell = Math.min(toSell.amount, order.remainingAmount);

            // Make sure transaction won't cost too much to be worth it
            // Cache it for sorting in next step
            transactionCostCache[order.id] = Game.market.calcTransactionCost(
              maxCanSell,
              roomName,
              order.roomName
            );

            // Filter out orders where transaction cost is too high
            if (transactionCostCache[order.id] > maxCanSell * order.price) {
              return false;
            }
            return true;
          })
          // Sort by max sell profit by subtracting cost
          .sort(
            (a, b) =>
              b.price * Math.min(toSell.amount, b.remainingAmount) -
              transactionCostCache[b.id] -
              (a.price * Math.min(toSell.amount, a.remainingAmount) -
                transactionCostCache[a.id])
          )[0];

        if (!bestBuyOrder) {
          console.log(
            `[Market] [${roomName}] No good buy orders found for ${formatNumber(
              toSell.amount
            )} excess ${toSell.type}`
          );
          continue;
        }

        const sellAmount = Math.min(
          toSell.amount,
          bestBuyOrder.remainingAmount
        );

        console.log(
          `<span style="color: yellow">[Market] [${roomName}] Initiating sale of ${formatNumber(
            sellAmount
          )} ${toSell.type}: will make ${formatNumber(
            bestBuyOrder.price * sellAmount
          )} credits with ${
            transactionCostCache[bestBuyOrder.id]
          } energy cost</span>`
        );

        if (Game.market.deal(bestBuyOrder.id, sellAmount, roomName) === OK) {
          this.updateColonyBudget(roomName, bestBuyOrder.price * sellAmount);
          takenOrders[bestBuyOrder.id] = true;
          this.terminalsTransferring[roomName] = true;
          break;
        }
      }
    }
  }

  private getBuyOrders(resourceType: ResourceConstant): Order[] {
    return Game.market.getAllOrders({ type: ORDER_BUY, resourceType });
  }

  private getSellOrders(resourceType: ResourceConstant): Order[] {
    return Game.market.getAllOrders({ type: ORDER_SELL, resourceType });
  }

  private updateColonyBudget(roomName: string, transactionValue: number): void {
    if (Memory.POS.colonies![roomName].marketBudget === undefined) {
      Memory.POS.colonies![roomName].marketBudget = 0;
    }
    Memory.POS.colonies![roomName].marketBudget! +=
      Math.round(transactionValue);
  }
}
