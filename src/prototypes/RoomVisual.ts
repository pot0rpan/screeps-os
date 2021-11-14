// ags131 6 February 2017 at 21:14
/*********************************************/
/********** Moved to Screepers repo **********/
/** https://github.com/screepers/RoomVisual **/
/*********************************************/

declare global {
  interface RoomVisual {
    structure(
      x: number,
      y: number,
      type: BuildableStructureConstant,
      opts?: { opacity?: number }
    ): void;
    costMatrix(cm: CostMatrix): void;
  }
}

type TupleArray = [number, number][];

const colors = {
  gray: '#555555',
  light: '#AAAAAA',
  yellow: 'yellow',
  road: '#666', // >:D
  dark: '#181818',
  outline: '#8FBB93',
  rampart: '#44ff88',
};

function relPoly(x: number, y: number, poly: TupleArray) {
  return poly.map(p => {
    p[0] += x;
    p[1] += y;
    return p;
  });
}

export default (() => {
  RoomVisual.prototype.structure = function (x, y, type, opts = {}) {
    opts = Object.assign(
      {
        opacity: 1,
      },
      opts
    );
    switch (type) {
      case STRUCTURE_EXTENSION:
        this.circle(x, y, {
          radius: 0.5,
          fill: colors.dark,
          stroke: colors.outline,
          strokeWidth: 0.05,
          opacity: opts.opacity,
        });
        this.circle(x, y, {
          radius: 0.35,
          fill: colors.gray,
          opacity: opts.opacity,
        });
        break;
      case STRUCTURE_RAMPART:
        this.circle(x, y, {
          radius: 0.55,
          fill: colors.rampart,
          opacity: 0.1,
        });
        break;
      case STRUCTURE_SPAWN:
        this.circle(x, y, {
          radius: 0.6,
          fill: colors.yellow,
          stroke: '#CCCCCC',
          strokeWidth: 0.1,
          opacity: opts.opacity,
        });
        break;
      case STRUCTURE_LINK: {
        let outer: TupleArray = [
          [0.0, -0.5],
          [0.4, 0.0],
          [0.0, 0.5],
          [-0.4, 0.0],
        ];
        let inner: TupleArray = [
          [0.0, -0.3],
          [0.25, 0.0],
          [0.0, 0.3],
          [-0.25, 0.0],
        ];
        outer = relPoly(x, y, outer);
        inner = relPoly(x, y, inner);
        outer.push(outer[0]);
        inner.push(inner[0]);
        this.poly(outer, {
          fill: colors.dark,
          stroke: colors.outline,
          strokeWidth: 0.05,
          opacity: opts.opacity,
        });
        this.poly(inner, {
          fill: colors.gray,
          stroke: undefined,
          opacity: opts.opacity,
        });
        break;
      }
      case STRUCTURE_TERMINAL: {
        let outer: TupleArray = [
          [0.0, -0.8],
          [0.55, -0.55],
          [0.8, 0.0],
          [0.55, 0.55],
          [0.0, 0.8],
          [-0.55, 0.55],
          [-0.8, 0.0],
          [-0.55, -0.55],
        ];
        let inner: TupleArray = [
          [0.0, -0.65],
          [0.45, -0.45],
          [0.65, 0.0],
          [0.45, 0.45],
          [0.0, 0.65],
          [-0.45, 0.45],
          [-0.65, 0.0],
          [-0.45, -0.45],
        ];
        outer = relPoly(x, y, outer);
        inner = relPoly(x, y, inner);
        outer.push(outer[0]);
        inner.push(inner[0]);
        this.poly(outer, {
          fill: colors.dark,
          stroke: colors.outline,
          strokeWidth: 0.05,
          opacity: opts.opacity,
        });
        this.poly(inner, {
          fill: colors.light,
          stroke: undefined,
          opacity: opts.opacity,
        });
        this.rect(x - 0.45, y - 0.45, 0.9, 0.9, {
          fill: colors.gray,
          stroke: colors.dark,
          strokeWidth: 0.1,
          opacity: opts.opacity,
        });
        break;
      }
      case STRUCTURE_LAB:
        this.circle(x, y - 0.025, {
          radius: 0.55,
          fill: colors.dark,
          stroke: colors.outline,
          strokeWidth: 0.05,
          opacity: opts.opacity,
        });
        this.circle(x, y - 0.025, {
          radius: 0.4,
          fill: colors.gray,
          opacity: opts.opacity,
        });
        this.rect(x - 0.45, y + 0.3, 0.9, 0.25, {
          fill: colors.dark,
          stroke: undefined,
          opacity: opts.opacity,
        });
        {
          let box: TupleArray = [
            [-0.45, 0.3],
            [-0.45, 0.55],
            [0.45, 0.55],
            [0.45, 0.3],
          ];
          box = relPoly(x, y, box);
          this.poly(box, {
            stroke: colors.outline,
            strokeWidth: 0.05,
            opacity: opts.opacity,
          });
        }
        break;
      case STRUCTURE_TOWER:
        this.circle(x, y, {
          radius: 0.6,
          fill: 'transparent',
          stroke: colors.outline,
          strokeWidth: 0.05,
          opacity: opts.opacity,
        });
        this.rect(x - 0.4, y - 0.3, 0.8, 0.6, {
          fill: colors.gray,
          opacity: opts.opacity,
        });
        this.rect(x - 0.2, y - 0.9, 0.4, 0.5, {
          fill: colors.light,
          stroke: colors.dark,
          strokeWidth: 0.07,
          opacity: opts.opacity,
        });
        break;
      case STRUCTURE_ROAD:
        this.circle(x, y, {
          radius: 0.1,
          fill: colors.road,
          stroke: 'transparent',
          opacity: opts.opacity,
        });
        break;
      case STRUCTURE_WALL:
        this.circle(x, y, {
          radius: 0.5,
          fill: colors.dark,
          stroke: 'transparent',
          opacity: opts.opacity,
        });
        break;
      case STRUCTURE_CONTAINER:
        this.rect(x - 0.3, y - 0.4, 0.6, 0.8, {
          fill: colors.gray,
          stroke: colors.dark,
          opacity: opts.opacity,
        });
        break;
      case STRUCTURE_STORAGE:
        this.rect(x - 0.5, y - 0.6, 1, 1.2, {
          fill: colors.gray,
          stroke: colors.dark,
          opacity: opts.opacity,
        });
    }
  };

  RoomVisual.prototype.costMatrix = function (cm): void {
    for (let x = 0; x < 50; x++) {
      for (let y = 0; y < 50; y++) {
        this.text('' + cm.get(x, y), x, y, { font: 0.25 });
      }
    }
  };
})();
