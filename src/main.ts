import Phaser from "phaser";
import {
  BOARD_COLS,
  HIDDEN_ROWS,
  PIECE_COLORS,
  PIECE_SHAPES,
  TetrisEngine,
  VISIBLE_ROWS,
  cellsForPiece,
  type PieceKind,
  type TetrisSnapshot,
} from "./game/TetrisEngine";
import "./styles/main.css";

const CELL_SIZE = 26;
const BOARD_PADDING = 24;
const GAME_WIDTH = BOARD_COLS * CELL_SIZE + BOARD_PADDING * 2;
const GAME_HEIGHT = VISIBLE_ROWS * CELL_SIZE + BOARD_PADDING * 2;
const MOVE_REPEAT_DELAY = 108;
const MOVE_REPEAT_INTERVAL = 34;
const SOFT_DROP_INTERVAL = 24;

type HorizontalDirection = -1 | 1;

const colorCache = new Map<string, number>();

function toColor(hex: string): number {
  const cached = colorCache.get(hex);
  if (cached !== undefined) {
    return cached;
  }
  const value = Number.parseInt(hex.replace("#", ""), 16);
  colorCache.set(hex, value);
  return value;
}

function getElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`Missing element #${id}`);
  }
  return element as T;
}

class TetrisScene extends Phaser.Scene {
  private engine = new TetrisEngine();
  private graphics!: Phaser.GameObjects.Graphics;
  private dirty = true;
  private scoreElement!: HTMLElement;
  private linesElement!: HTMLElement;
  private levelElement!: HTMLElement;
  private holdElement!: HTMLElement;
  private nextElement!: HTMLElement;
  private statusBanner!: HTMLElement;
  private statusChip!: HTMLElement;
  private pauseButton!: HTMLButtonElement;
  private restartButton!: HTMLButtonElement;
  private elapsedMs = 0;
  private horizontalTimer = 0;
  private softDropTimer = 0;
  private impactPulse = 0;
  private clearPulse = 0;
  private previousLines = 0;
  private previousScore = 0;
  private lastHorizontalDirection: HorizontalDirection | null = null;
  private previousHorizontalDirection: HorizontalDirection | null = null;
  private heldSources = {
    left: new Set<string>(),
    right: new Set<string>(),
    down: new Set<string>(),
  };
  private pointerActions = new Map<
    number,
    { action: string; source: string; button: HTMLButtonElement }
  >();

  constructor() {
    super("TetrisScene");
  }

  create(): void {
    this.graphics = this.add.graphics();
    this.resolveHud();
    this.bindKeyboard();
    this.bindButtons();
    this.renderAll();
  }

  update(_time: number, delta: number): void {
    this.elapsedMs += delta;
    const inputChanged = this.processHeldInput(delta);
    const engineChanged = this.engine.tick(delta);
    this.decayEffects(delta);

    if (inputChanged || engineChanged || this.dirty || this.shouldAnimate()) {
      this.renderAll();
    }
  }

  private resolveHud(): void {
    this.scoreElement = getElement("score");
    this.linesElement = getElement("lines");
    this.levelElement = getElement("level");
    this.holdElement = getElement("hold-piece");
    this.nextElement = getElement("next-pieces");
    this.statusBanner = getElement("status-banner");
    this.statusChip = getElement("status-chip");
    this.pauseButton = getElement("pause-button");
    this.restartButton = getElement("restart-button");
  }

  private bindKeyboard(): void {
    this.input.keyboard?.on("keydown", (event: KeyboardEvent) => {
      const handled = this.handleKeyDown(event);
      if (handled) {
        event.preventDefault();
        this.dirty = true;
      }
    });

    this.input.keyboard?.on("keyup", (event: KeyboardEvent) => {
      const handled = this.handleKeyUp(event);
      if (handled) {
        event.preventDefault();
        this.dirty = true;
      }
    });
  }

  private bindButtons(): void {
    this.pauseButton.addEventListener("click", () => {
      this.runAction("pause");
      this.renderAll();
    });
    this.restartButton.addEventListener("click", () => {
      this.runAction("restart");
      this.renderAll();
    });

    const actionButtons = document.querySelectorAll<HTMLButtonElement>("[data-action]");
    actionButtons.forEach((button) => {
      const action = button.dataset.action;
      if (!action) {
        return;
      }

      button.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        button.setPointerCapture(event.pointerId);
        const source = `pointer-${event.pointerId}`;
        this.pointerActions.set(event.pointerId, { action, source, button });
        button.classList.add("is-held");

        if (action === "left" || action === "right") {
          this.pressHorizontal(action === "left" ? -1 : 1, source);
        } else if (action === "down") {
          this.pressSoftDrop(source);
        } else {
          this.runAction(action);
        }

        this.renderAll();
      });

      const stopPointer = (event: PointerEvent) => {
        this.releasePointerAction(event.pointerId);
      };
      button.addEventListener("pointerup", stopPointer);
      button.addEventListener("pointercancel", stopPointer);
      button.addEventListener("pointerleave", stopPointer);
      button.addEventListener("lostpointercapture", stopPointer);
    });
  }

  private releasePointerAction(pointerId: number): void {
    const pointerAction = this.pointerActions.get(pointerId);
    if (!pointerAction) {
      return;
    }

    const { action, source, button } = pointerAction;
    if (action === "left" || action === "right") {
      this.releaseHorizontal(action === "left" ? -1 : 1, source);
    } else if (action === "down") {
      this.releaseSoftDrop(source);
    }

    button.classList.remove("is-held");
    this.pointerActions.delete(pointerId);
    this.dirty = true;
  }

  private handleKeyDown(event: KeyboardEvent): boolean {
    switch (event.code) {
      case "ArrowLeft":
      case "KeyA":
        if (!event.repeat) {
          this.pressHorizontal(-1, "keyboard-left");
        }
        return true;
      case "ArrowRight":
      case "KeyD":
        if (!event.repeat) {
          this.pressHorizontal(1, "keyboard-right");
        }
        return true;
      case "ArrowDown":
      case "KeyS":
        if (!event.repeat) {
          this.pressSoftDrop("keyboard-down");
        }
        return true;
      case "ArrowUp":
      case "KeyX":
        if (!event.repeat) {
          this.runAction("rotate");
        }
        return true;
      case "KeyZ":
        if (!event.repeat) {
          this.engine.rotate(-1);
        }
        return true;
      case "Space":
        if (!event.repeat) {
          this.runAction("hard");
        }
        return true;
      case "ShiftLeft":
      case "ShiftRight":
      case "KeyC":
        if (!event.repeat) {
          this.runAction("hold");
        }
        return true;
      case "KeyP":
      case "Escape":
        if (!event.repeat) {
          this.runAction("pause");
        }
        return true;
      case "KeyR":
        if (!event.repeat) {
          this.runAction("restart");
        }
        return true;
      default:
        return false;
    }
  }

  private handleKeyUp(event: KeyboardEvent): boolean {
    switch (event.code) {
      case "ArrowLeft":
      case "KeyA":
        this.releaseHorizontal(-1, "keyboard-left");
        return true;
      case "ArrowRight":
      case "KeyD":
        this.releaseHorizontal(1, "keyboard-right");
        return true;
      case "ArrowDown":
      case "KeyS":
        this.releaseSoftDrop("keyboard-down");
        return true;
      default:
        return false;
    }
  }

  private pressHorizontal(direction: HorizontalDirection, source: string): void {
    const bucket = direction === -1 ? this.heldSources.left : this.heldSources.right;
    if (bucket.has(source)) {
      return;
    }

    bucket.add(source);
    this.lastHorizontalDirection = direction;
    this.previousHorizontalDirection = direction;
    this.horizontalTimer = MOVE_REPEAT_DELAY;
    if (this.engine.move(direction)) {
      this.impactPulse = Math.max(this.impactPulse, 0.18);
    }
  }

  private releaseHorizontal(direction: HorizontalDirection, source: string): void {
    const bucket = direction === -1 ? this.heldSources.left : this.heldSources.right;
    bucket.delete(source);
    this.previousHorizontalDirection = null;
    this.horizontalTimer = 0;
  }

  private pressSoftDrop(source: string): void {
    const wasDropping = this.isSoftDropping();
    if (this.heldSources.down.has(source)) {
      return;
    }

    this.heldSources.down.add(source);
    this.softDropTimer = SOFT_DROP_INTERVAL;
    if (!wasDropping && this.engine.softDrop()) {
      this.impactPulse = Math.max(this.impactPulse, 0.22);
    }
  }

  private releaseSoftDrop(source: string): void {
    this.heldSources.down.delete(source);
    if (!this.isSoftDropping()) {
      this.softDropTimer = 0;
    }
  }

  private currentHorizontalIntent(): HorizontalDirection | null {
    const left = this.heldSources.left.size > 0;
    const right = this.heldSources.right.size > 0;

    if (left && right) {
      return this.lastHorizontalDirection;
    }
    if (left) {
      return -1;
    }
    if (right) {
      return 1;
    }
    return null;
  }

  private processHeldInput(delta: number): boolean {
    let changed = false;
    const direction = this.currentHorizontalIntent();

    if (direction === null) {
      this.previousHorizontalDirection = null;
      this.horizontalTimer = 0;
    } else if (direction !== this.previousHorizontalDirection) {
      this.previousHorizontalDirection = direction;
      this.horizontalTimer = MOVE_REPEAT_DELAY;
      changed = this.engine.move(direction) || changed;
    } else {
      this.horizontalTimer -= delta;
      let steps = 0;
      while (this.horizontalTimer <= 0 && steps < 8) {
        changed = this.engine.move(direction) || changed;
        this.horizontalTimer += MOVE_REPEAT_INTERVAL;
        steps += 1;
      }
    }

    if (this.isSoftDropping()) {
      this.softDropTimer -= delta;
      let steps = 0;
      while (this.softDropTimer <= 0 && steps < 12) {
        changed = this.engine.softDrop() || changed;
        this.softDropTimer += SOFT_DROP_INTERVAL;
        this.impactPulse = Math.max(this.impactPulse, 0.14);
        steps += 1;
      }
    }

    return changed;
  }

  private runAction(action: string): boolean {
    let changed = false;

    switch (action) {
      case "rotate":
        changed = this.engine.rotate(1);
        break;
      case "hard":
        changed = this.engine.hardDrop();
        if (changed) {
          this.triggerImpact(1);
        }
        break;
      case "hold":
        changed = this.engine.holdPiece();
        break;
      case "pause":
        changed = this.engine.togglePause();
        break;
      case "restart":
        this.engine.reset();
        this.previousLines = 0;
        this.previousScore = 0;
        this.clearPulse = 0;
        this.impactPulse = 0;
        changed = true;
        break;
    }

    this.dirty = this.dirty || changed;
    return changed;
  }

  private triggerImpact(strength: number): void {
    this.impactPulse = Math.max(this.impactPulse, strength);
    this.cameras.main.shake(90, 0.0045 * strength);
  }

  private decayEffects(delta: number): void {
    this.impactPulse = Math.max(0, this.impactPulse - delta / 210);
    this.clearPulse = Math.max(0, this.clearPulse - delta / 420);
  }

  private shouldAnimate(): boolean {
    return this.isSoftDropping() || this.impactPulse > 0 || this.clearPulse > 0;
  }

  private renderAll(): void {
    const snapshot = this.engine.getSnapshot();
    this.updateEffectState(snapshot);
    this.renderBoard(snapshot);
    this.renderHud(snapshot);
    this.previousLines = snapshot.lines;
    this.previousScore = snapshot.score;
    this.dirty = false;
  }

  private updateEffectState(snapshot: TetrisSnapshot): void {
    if (snapshot.lines > this.previousLines) {
      this.clearPulse = 1;
      this.triggerImpact(0.72);
    } else if (snapshot.score > this.previousScore && this.isSoftDropping()) {
      this.impactPulse = Math.max(this.impactPulse, 0.08);
    }
  }

  private renderBoard(snapshot: TetrisSnapshot): void {
    const graphics = this.graphics;
    const boardWidth = BOARD_COLS * CELL_SIZE;
    const boardHeight = VISIBLE_ROWS * CELL_SIZE;
    const boost = this.isSoftDropping() && !snapshot.paused && !snapshot.gameOver;
    const time = this.elapsedMs * 0.001;
    const throb = (Math.sin(time * 3.1) + 1) / 2;
    const surge = Math.max(this.impactPulse, this.clearPulse);

    graphics.clear();
    graphics.fillStyle(0x030511, 1);
    graphics.fillRoundedRect(0, 0, GAME_WIDTH, GAME_HEIGHT, 22);

    graphics.fillStyle(boost ? 0x321120 : 0x07111f, 0.86);
    graphics.fillRoundedRect(
      BOARD_PADDING - 11,
      BOARD_PADDING - 11,
      boardWidth + 22,
      boardHeight + 22,
      16,
    );

    for (let layer = 0; layer < 4; layer += 1) {
      const inset = layer * 4;
      const alpha = 0.16 + surge * 0.24 - layer * 0.025;
      graphics.lineStyle(2, layer % 2 === 0 ? 0x58d7ff : 0xff4fd8, Math.max(0.05, alpha));
      graphics.strokeRoundedRect(
        BOARD_PADDING - 9 - inset,
        BOARD_PADDING - 9 - inset,
        boardWidth + 18 + inset * 2,
        boardHeight + 18 + inset * 2,
        17,
      );
    }

    this.drawBackplane(boardWidth, boardHeight, time, boost, throb);

    for (let row = 0; row < VISIBLE_ROWS; row += 1) {
      for (let col = 0; col < BOARD_COLS; col += 1) {
        const cell = snapshot.board[row + HIDDEN_ROWS][col];
        const x = BOARD_PADDING + col * CELL_SIZE;
        const y = BOARD_PADDING + row * CELL_SIZE;
        this.drawEmptyCell(x, y, col, row, boost);
        if (cell) {
          this.drawBlock(x, y, PIECE_COLORS[cell], 1, false);
        }
      }
    }

    if (snapshot.ghost) {
      for (const [x, y] of cellsForPiece(snapshot.ghost)) {
        this.drawGhostBlock(x, y, boost);
      }
    }

    if (boost && snapshot.active) {
      for (let offset = 1; offset <= 5; offset += 1) {
        for (const [x, y] of cellsForPiece(snapshot.active)) {
          const visibleY = y - HIDDEN_ROWS - offset;
          if (visibleY >= 0) {
            this.drawTrailBlock(
              BOARD_PADDING + x * CELL_SIZE,
              BOARD_PADDING + visibleY * CELL_SIZE,
              PIECE_COLORS[snapshot.active.kind],
              (6 - offset) / 18,
            );
          }
        }
      }
    }

    if (snapshot.active) {
      for (const [x, y] of cellsForPiece(snapshot.active)) {
        const visibleY = y - HIDDEN_ROWS;
        if (visibleY >= 0) {
          this.drawBlock(
            BOARD_PADDING + x * CELL_SIZE,
            BOARD_PADDING + visibleY * CELL_SIZE,
            PIECE_COLORS[snapshot.active.kind],
            1,
            true,
          );
        }
      }
    }

    if (this.clearPulse > 0) {
      graphics.fillStyle(0xffffff, 0.08 * this.clearPulse);
      graphics.fillRect(BOARD_PADDING, BOARD_PADDING, boardWidth, boardHeight);
      graphics.lineStyle(2, 0xffffff, 0.22 * this.clearPulse);
      graphics.strokeRoundedRect(BOARD_PADDING - 2, BOARD_PADDING - 2, boardWidth + 4, boardHeight + 4, 10);
    }
  }

  private drawBackplane(
    boardWidth: number,
    boardHeight: number,
    time: number,
    boost: boolean,
    throb: number,
  ): void {
    const graphics = this.graphics;
    const scanY = BOARD_PADDING + ((this.elapsedMs * (boost ? 0.16 : 0.07)) % boardHeight);

    graphics.fillStyle(0x050914, 1);
    graphics.fillRoundedRect(BOARD_PADDING - 4, BOARD_PADDING - 4, boardWidth + 8, boardHeight + 8, 10);

    for (let band = 0; band < 7; band += 1) {
      const y = BOARD_PADDING + ((time * (boost ? 48 : 18) + band * 83) % boardHeight);
      graphics.fillStyle(band % 2 === 0 ? 0x58d7ff : 0xffd166, boost ? 0.055 : 0.025);
      graphics.fillRect(BOARD_PADDING, y, boardWidth, 2 + (band % 2));
    }

    graphics.fillStyle(boost ? 0xffd166 : 0x58d7ff, boost ? 0.2 : 0.08 + throb * 0.04);
    graphics.fillRect(BOARD_PADDING, scanY, boardWidth, boost ? 4 : 2);
  }

  private drawEmptyCell(
    x: number,
    y: number,
    col: number,
    row: number,
    boost: boolean,
  ): void {
    const shimmer = (Math.sin(this.elapsedMs * 0.002 + col * 0.7 + row * 0.31) + 1) / 2;
    const alpha = boost ? 0.86 : 0.72 + shimmer * 0.12;
    this.graphics.fillStyle(0x10192a, alpha);
    this.graphics.fillRoundedRect(x + 1, y + 1, CELL_SIZE - 2, CELL_SIZE - 2, 6);
    this.graphics.fillStyle(0x04070d, 0.55);
    this.graphics.fillRoundedRect(x + 4, y + 4, CELL_SIZE - 8, CELL_SIZE - 8, 5);
    this.graphics.lineStyle(1, 0x263a57, boost ? 0.55 : 0.28 + shimmer * 0.14);
    this.graphics.strokeRoundedRect(x + 1, y + 1, CELL_SIZE - 2, CELL_SIZE - 2, 6);
  }

  private drawBlock(
    x: number,
    y: number,
    color: string,
    alpha: number,
    active: boolean,
  ): void {
    const size = CELL_SIZE - 2;
    const colorValue = toColor(color);
    const glow = active ? 0.32 + this.impactPulse * 0.22 : 0.17;

    this.graphics.fillStyle(colorValue, glow * alpha);
    this.graphics.fillRoundedRect(x - 3, y - 3, CELL_SIZE + 4, CELL_SIZE + 4, 8);
    this.graphics.fillStyle(0x000000, 0.36 * alpha);
    this.graphics.fillRoundedRect(x + 3, y + 5, size, size, 6);
    this.graphics.fillStyle(colorValue, alpha);
    this.graphics.fillRoundedRect(x + 1, y + 1, size, size, 6);
    this.graphics.fillStyle(0xffffff, 0.28 * alpha);
    this.graphics.fillRoundedRect(x + 5, y + 5, size - 8, 5, 4);
    this.graphics.fillStyle(0xffffff, active ? 0.18 : 0.1);
    this.graphics.fillRoundedRect(x + 7, y + 12, size - 12, size - 17, 4);
    this.graphics.fillStyle(0x000000, 0.22 * alpha);
    this.graphics.fillRoundedRect(x + 5, y + size - 7, size - 8, 5, 4);
    this.graphics.lineStyle(active ? 2 : 1, 0xffffff, active ? 0.5 : 0.24);
    this.graphics.strokeRoundedRect(x + 1.5, y + 1.5, size - 1, size - 1, 6);
  }

  private drawTrailBlock(x: number, y: number, color: string, alpha: number): void {
    this.graphics.fillStyle(toColor(color), alpha);
    this.graphics.fillRoundedRect(x + 4, y + 4, CELL_SIZE - 8, CELL_SIZE - 8, 5);
  }

  private drawGhostBlock(boardX: number, boardY: number, boost: boolean): void {
    const visibleY = boardY - HIDDEN_ROWS;
    if (visibleY < 0) {
      return;
    }

    const x = BOARD_PADDING + boardX * CELL_SIZE;
    const y = BOARD_PADDING + visibleY * CELL_SIZE;
    this.graphics.fillStyle(boost ? 0xffd166 : 0xffffff, boost ? 0.12 : 0.075);
    this.graphics.fillRoundedRect(x + 4, y + 4, CELL_SIZE - 8, CELL_SIZE - 8, 6);
    this.graphics.lineStyle(2, boost ? 0xffd166 : 0xbdd7ff, boost ? 0.58 : 0.34);
    this.graphics.strokeRoundedRect(x + 4, y + 4, CELL_SIZE - 8, CELL_SIZE - 8, 6);
  }

  private renderHud(snapshot: TetrisSnapshot): void {
    const boosting = this.isSoftDropping() && !snapshot.paused && !snapshot.gameOver;
    this.scoreElement.textContent = snapshot.score.toLocaleString();
    this.linesElement.textContent = String(snapshot.lines);
    this.levelElement.textContent = String(snapshot.level);
    this.pauseButton.textContent = snapshot.paused ? ">" : "II";
    this.pauseButton.setAttribute("aria-label", snapshot.paused ? "Resume" : "Pause");
    this.pauseButton.title = snapshot.paused ? "Resume" : "Pause";
    document.body.classList.toggle("is-boosting", boosting);
    document.body.classList.toggle("is-clearing", this.clearPulse > 0);

    if (snapshot.gameOver) {
      this.statusChip.textContent = "Game Over";
      this.showBanner("Game Over");
    } else if (snapshot.paused) {
      this.statusChip.textContent = "Paused";
      this.showBanner("Paused");
    } else if (boosting) {
      this.statusChip.textContent = "Boost";
      this.hideBanner();
    } else {
      this.statusChip.textContent = "Live";
      this.hideBanner();
    }

    this.renderPiecePreview(this.holdElement, snapshot.hold);
    this.nextElement.replaceChildren(
      ...snapshot.next.slice(0, 4).map((kind) => this.createPreview(kind)),
    );
  }

  private showBanner(text: string): void {
    this.statusBanner.textContent = text;
    this.statusBanner.classList.remove("is-hidden");
  }

  private hideBanner(): void {
    this.statusBanner.textContent = "";
    this.statusBanner.classList.add("is-hidden");
  }

  private renderPiecePreview(container: HTMLElement, kind: PieceKind | null): void {
    container.replaceChildren(this.createPreview(kind));
  }

  private createPreview(kind: PieceKind | null): HTMLElement {
    const wrapper = document.createElement("div");
    wrapper.className = "preview-grid";

    for (let index = 0; index < 16; index += 1) {
      const cell = document.createElement("span");
      cell.className = "mini-cell";
      wrapper.append(cell);
    }

    if (!kind) {
      wrapper.classList.add("is-empty");
      return wrapper;
    }

    const color = PIECE_COLORS[kind];
    wrapper.dataset.kind = kind;
    wrapper.style.setProperty("--piece-color", color);
    for (const [x, y] of PIECE_SHAPES[kind][0]) {
      const index = y * 4 + x;
      const cell = wrapper.children.item(index) as HTMLElement | null;
      if (cell) {
        cell.classList.add("is-filled");
        cell.style.setProperty("--piece-color", color);
      }
    }

    return wrapper;
  }

  private isSoftDropping(): boolean {
    return this.heldSources.down.size > 0;
  }
}

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: "game-canvas",
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  backgroundColor: "#030511",
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  scene: [TetrisScene],
};

new Phaser.Game(config);
