export const BOARD_COLS = 10;
export const VISIBLE_ROWS = 20;
export const HIDDEN_ROWS = 2;
export const BOARD_ROWS = VISIBLE_ROWS + HIDDEN_ROWS;

export type PieceKind = "I" | "O" | "T" | "S" | "Z" | "J" | "L";
export type CellValue = PieceKind | null;

export type ActivePiece = {
  kind: PieceKind;
  rotation: number;
  x: number;
  y: number;
};

export type TetrisSnapshot = {
  board: CellValue[][];
  active: ActivePiece | null;
  ghost: ActivePiece | null;
  hold: PieceKind | null;
  next: PieceKind[];
  score: number;
  lines: number;
  level: number;
  paused: boolean;
  gameOver: boolean;
};

const PIECES: PieceKind[] = ["I", "O", "T", "S", "Z", "J", "L"];

export const PIECE_COLORS: Record<PieceKind, string> = {
  I: "#58d7ff",
  O: "#ffd166",
  T: "#b388ff",
  S: "#73e36c",
  Z: "#ff6b6b",
  J: "#5c7cfa",
  L: "#ff9f43",
};

export const PIECE_SHAPES: Record<PieceKind, Array<Array<[number, number]>>> = {
  I: [
    [
      [0, 1],
      [1, 1],
      [2, 1],
      [3, 1],
    ],
    [
      [2, 0],
      [2, 1],
      [2, 2],
      [2, 3],
    ],
    [
      [0, 2],
      [1, 2],
      [2, 2],
      [3, 2],
    ],
    [
      [1, 0],
      [1, 1],
      [1, 2],
      [1, 3],
    ],
  ],
  O: [
    [
      [1, 0],
      [2, 0],
      [1, 1],
      [2, 1],
    ],
    [
      [1, 0],
      [2, 0],
      [1, 1],
      [2, 1],
    ],
    [
      [1, 0],
      [2, 0],
      [1, 1],
      [2, 1],
    ],
    [
      [1, 0],
      [2, 0],
      [1, 1],
      [2, 1],
    ],
  ],
  T: [
    [
      [1, 0],
      [0, 1],
      [1, 1],
      [2, 1],
    ],
    [
      [1, 0],
      [1, 1],
      [2, 1],
      [1, 2],
    ],
    [
      [0, 1],
      [1, 1],
      [2, 1],
      [1, 2],
    ],
    [
      [1, 0],
      [0, 1],
      [1, 1],
      [1, 2],
    ],
  ],
  S: [
    [
      [1, 0],
      [2, 0],
      [0, 1],
      [1, 1],
    ],
    [
      [1, 0],
      [1, 1],
      [2, 1],
      [2, 2],
    ],
    [
      [1, 1],
      [2, 1],
      [0, 2],
      [1, 2],
    ],
    [
      [0, 0],
      [0, 1],
      [1, 1],
      [1, 2],
    ],
  ],
  Z: [
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [2, 1],
    ],
    [
      [2, 0],
      [1, 1],
      [2, 1],
      [1, 2],
    ],
    [
      [0, 1],
      [1, 1],
      [1, 2],
      [2, 2],
    ],
    [
      [1, 0],
      [0, 1],
      [1, 1],
      [0, 2],
    ],
  ],
  J: [
    [
      [0, 0],
      [0, 1],
      [1, 1],
      [2, 1],
    ],
    [
      [1, 0],
      [2, 0],
      [1, 1],
      [1, 2],
    ],
    [
      [0, 1],
      [1, 1],
      [2, 1],
      [2, 2],
    ],
    [
      [1, 0],
      [1, 1],
      [0, 2],
      [1, 2],
    ],
  ],
  L: [
    [
      [2, 0],
      [0, 1],
      [1, 1],
      [2, 1],
    ],
    [
      [1, 0],
      [1, 1],
      [1, 2],
      [2, 2],
    ],
    [
      [0, 1],
      [1, 1],
      [2, 1],
      [0, 2],
    ],
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [1, 2],
    ],
  ],
};

const LINE_SCORES = [0, 100, 300, 500, 800];

export function cellsForPiece(piece: ActivePiece): Array<[number, number]> {
  return PIECE_SHAPES[piece.kind][piece.rotation].map(([x, y]) => [
    piece.x + x,
    piece.y + y,
  ]);
}

export class TetrisEngine {
  private board: CellValue[][] = [];
  private queue: PieceKind[] = [];
  private active: ActivePiece | null = null;
  private hold: PieceKind | null = null;
  private canHold = true;
  private dropTimer = 0;
  private lockTimer = 0;
  private score = 0;
  private lines = 0;
  private paused = false;
  private gameOver = false;
  private readonly lockDelay = 420;

  constructor() {
    this.reset();
  }

  reset(): void {
    this.board = Array.from({ length: BOARD_ROWS }, () =>
      Array<CellValue>(BOARD_COLS).fill(null),
    );
    this.queue = [];
    this.active = null;
    this.hold = null;
    this.canHold = true;
    this.dropTimer = 0;
    this.lockTimer = 0;
    this.score = 0;
    this.lines = 0;
    this.paused = false;
    this.gameOver = false;
    this.ensureQueue();
    this.spawnNext();
  }

  tick(deltaMs: number): boolean {
    if (this.paused || this.gameOver) {
      return false;
    }

    if (this.isGrounded()) {
      this.lockTimer += deltaMs;
      if (this.lockTimer >= this.lockDelay) {
        this.lockActive();
        return true;
      }
      return false;
    }

    this.lockTimer = 0;
    this.dropTimer += deltaMs;
    if (this.dropTimer < this.dropInterval) {
      return false;
    }

    this.dropTimer %= this.dropInterval;
    this.tryStepDown();
    return true;
  }

  move(dx: number): boolean {
    if (!this.active || this.paused || this.gameOver) {
      return false;
    }

    const next = { ...this.active, x: this.active.x + dx };
    if (!this.isValid(next)) {
      return false;
    }

    this.active = next;
    this.relaxLockTimer();
    return true;
  }

  softDrop(): boolean {
    if (!this.active || this.paused || this.gameOver) {
      return false;
    }

    const moved = this.tryStepDown();
    if (moved) {
      this.score += 1;
      this.dropTimer = 0;
    } else {
      this.lockTimer += 80;
      if (this.lockTimer >= this.lockDelay) {
        this.lockActive();
      }
    }
    return true;
  }

  hardDrop(): boolean {
    if (!this.active || this.paused || this.gameOver) {
      return false;
    }

    let distance = 0;
    while (this.active && this.isValid({ ...this.active, y: this.active.y + 1 })) {
      this.active = { ...this.active, y: this.active.y + 1 };
      distance += 1;
    }

    this.score += distance * 2;
    this.lockActive();
    return true;
  }

  rotate(direction: 1 | -1): boolean {
    if (!this.active || this.paused || this.gameOver) {
      return false;
    }

    const nextRotation = (this.active.rotation + direction + 4) % 4;
    const kicks = this.active.kind === "I"
      ? [0, -1, 1, -2, 2, 0, -1, 1]
      : [0, 1, -1, 2, -2, 0, 1, -1];
    const verticalKicks = this.active.kind === "I"
      ? [0, 0, 0, 0, 0, -1, -1, -1]
      : [0, 0, 0, 0, 0, -1, -1, -1];

    for (let index = 0; index < kicks.length; index += 1) {
      const candidate = {
        ...this.active,
        rotation: nextRotation,
        x: this.active.x + kicks[index],
        y: this.active.y + verticalKicks[index],
      };
      if (this.isValid(candidate)) {
        this.active = candidate;
        this.relaxLockTimer();
        return true;
      }
    }

    return false;
  }

  holdPiece(): boolean {
    if (!this.active || !this.canHold || this.paused || this.gameOver) {
      return false;
    }

    const outgoing = this.active.kind;
    if (this.hold === null) {
      this.hold = outgoing;
      this.spawnNext();
    } else {
      const incoming = this.hold;
      this.hold = outgoing;
      this.active = this.createPiece(incoming);
      if (!this.isValid(this.active)) {
        this.endGame();
      }
    }

    this.canHold = false;
    this.dropTimer = 0;
    this.lockTimer = 0;
    return true;
  }

  togglePause(): boolean {
    if (this.gameOver) {
      return false;
    }

    this.paused = !this.paused;
    return true;
  }

  getSnapshot(): TetrisSnapshot {
    return {
      board: this.board.map((row) => [...row]),
      active: this.active ? { ...this.active } : null,
      ghost: this.getGhost(),
      hold: this.hold,
      next: this.queue.slice(0, 5),
      score: this.score,
      lines: this.lines,
      level: this.level,
      paused: this.paused,
      gameOver: this.gameOver,
    };
  }

  private get level(): number {
    return Math.floor(this.lines / 10) + 1;
  }

  private get dropInterval(): number {
    return Math.max(70, 760 - (this.level - 1) * 62);
  }

  private tryStepDown(): boolean {
    if (!this.active) {
      return false;
    }

    const next = { ...this.active, y: this.active.y + 1 };
    if (this.isValid(next)) {
      this.active = next;
      this.lockTimer = 0;
      return true;
    }

    return false;
  }

  private lockActive(): void {
    if (!this.active) {
      return;
    }

    for (const [x, y] of cellsForPiece(this.active)) {
      if (y < 0 || y >= BOARD_ROWS || x < 0 || x >= BOARD_COLS) {
        this.endGame();
        return;
      }
      this.board[y][x] = this.active.kind;
    }

    this.clearLines();
    this.spawnNext();
    this.dropTimer = 0;
    this.lockTimer = 0;
  }

  private clearLines(): void {
    let cleared = 0;

    for (let y = BOARD_ROWS - 1; y >= 0; y -= 1) {
      if (this.board[y].every(Boolean)) {
        this.board.splice(y, 1);
        this.board.unshift(Array<CellValue>(BOARD_COLS).fill(null));
        cleared += 1;
        y += 1;
      }
    }

    if (cleared > 0) {
      this.lines += cleared;
      this.score += LINE_SCORES[cleared] * this.level;
    }
  }

  private spawnNext(): void {
    this.ensureQueue();
    const kind = this.queue.shift();
    if (!kind) {
      this.endGame();
      return;
    }

    this.ensureQueue();
    this.active = this.createPiece(kind);
    this.canHold = true;

    if (!this.isValid(this.active)) {
      this.endGame();
    }
  }

  private createPiece(kind: PieceKind): ActivePiece {
    return {
      kind,
      rotation: 0,
      x: kind === "O" ? 3 : 3,
      y: HIDDEN_ROWS - 1,
    };
  }

  private isValid(piece: ActivePiece): boolean {
    return cellsForPiece(piece).every(([x, y]) => {
      if (x < 0 || x >= BOARD_COLS || y >= BOARD_ROWS) {
        return false;
      }
      if (y < 0) {
        return true;
      }
      return this.board[y][x] === null;
    });
  }

  private getGhost(): ActivePiece | null {
    if (!this.active) {
      return null;
    }

    let ghost = { ...this.active };
    while (this.isValid({ ...ghost, y: ghost.y + 1 })) {
      ghost = { ...ghost, y: ghost.y + 1 };
    }
    return ghost;
  }

  private isGrounded(): boolean {
    return this.active !== null && !this.isValid({ ...this.active, y: this.active.y + 1 });
  }

  private relaxLockTimer(): void {
    if (this.isGrounded()) {
      this.lockTimer = 0;
      return;
    }
    this.lockTimer = 0;
  }

  private ensureQueue(): void {
    while (this.queue.length < 7) {
      this.queue.push(...this.createBag());
    }
  }

  private createBag(): PieceKind[] {
    const bag = [...PIECES];
    for (let index = bag.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [bag[index], bag[swapIndex]] = [bag[swapIndex], bag[index]];
    }
    return bag;
  }

  private endGame(): void {
    this.gameOver = true;
    this.paused = false;
    this.active = null;
  }
}
