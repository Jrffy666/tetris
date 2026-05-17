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
  private repeatTimer: number | undefined;
  private repeatDelayTimer: number | undefined;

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
    if (this.engine.tick(delta) || this.dirty) {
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
      const handled = this.handleKey(event);
      if (handled) {
        event.preventDefault();
        this.renderAll();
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
        this.runAction(action);
        this.renderAll();

        if (action === "left" || action === "right" || action === "down") {
          this.clearRepeat();
          this.repeatDelayTimer = window.setTimeout(() => {
            this.repeatTimer = window.setInterval(() => {
              this.runAction(action);
              this.renderAll();
            }, 95);
          }, 180);
        }
      });

      const stopRepeat = () => this.clearRepeat();
      button.addEventListener("pointerup", stopRepeat);
      button.addEventListener("pointercancel", stopRepeat);
      button.addEventListener("pointerleave", stopRepeat);
      button.addEventListener("lostpointercapture", stopRepeat);
    });
  }

  private clearRepeat(): void {
    if (this.repeatTimer !== undefined) {
      window.clearInterval(this.repeatTimer);
      this.repeatTimer = undefined;
    }
    if (this.repeatDelayTimer !== undefined) {
      window.clearTimeout(this.repeatDelayTimer);
      this.repeatDelayTimer = undefined;
    }
  }

  private handleKey(event: KeyboardEvent): boolean {
    switch (event.code) {
      case "ArrowLeft":
      case "KeyA":
        return this.engine.move(-1);
      case "ArrowRight":
      case "KeyD":
        return this.engine.move(1);
      case "ArrowDown":
      case "KeyS":
        return this.engine.softDrop();
      case "ArrowUp":
      case "KeyX":
        return this.engine.rotate(1);
      case "KeyZ":
        return this.engine.rotate(-1);
      case "Space":
        if (!event.repeat) {
          return this.engine.hardDrop();
        }
        return true;
      case "ShiftLeft":
      case "ShiftRight":
      case "KeyC":
        if (!event.repeat) {
          return this.engine.holdPiece();
        }
        return true;
      case "KeyP":
      case "Escape":
        if (!event.repeat) {
          return this.engine.togglePause();
        }
        return true;
      case "KeyR":
        if (!event.repeat) {
          this.engine.reset();
          return true;
        }
        return true;
      default:
        return false;
    }
  }

  private runAction(action: string): void {
    switch (action) {
      case "left":
        this.engine.move(-1);
        break;
      case "right":
        this.engine.move(1);
        break;
      case "down":
        this.engine.softDrop();
        break;
      case "rotate":
        this.engine.rotate(1);
        break;
      case "hard":
        this.engine.hardDrop();
        break;
      case "hold":
        this.engine.holdPiece();
        break;
      case "pause":
        this.engine.togglePause();
        break;
      case "restart":
        this.engine.reset();
        break;
    }
  }

  private renderAll(): void {
    const snapshot = this.engine.getSnapshot();
    this.renderBoard(snapshot);
    this.renderHud(snapshot);
    this.dirty = false;
  }

  private renderBoard(snapshot: TetrisSnapshot): void {
    const graphics = this.graphics;
    graphics.clear();
    graphics.fillStyle(0x090d14, 1);
    graphics.fillRoundedRect(0, 0, GAME_WIDTH, GAME_HEIGHT, 18);
    graphics.lineStyle(1, 0x263243, 1);
    graphics.strokeRoundedRect(
      BOARD_PADDING - 4,
      BOARD_PADDING - 4,
      BOARD_COLS * CELL_SIZE + 8,
      VISIBLE_ROWS * CELL_SIZE + 8,
      10,
    );

    for (let row = 0; row < VISIBLE_ROWS; row += 1) {
      for (let col = 0; col < BOARD_COLS; col += 1) {
        const cell = snapshot.board[row + HIDDEN_ROWS][col];
        const x = BOARD_PADDING + col * CELL_SIZE;
        const y = BOARD_PADDING + row * CELL_SIZE;
        this.drawEmptyCell(x, y);
        if (cell) {
          this.drawBlock(x, y, PIECE_COLORS[cell], 1);
        }
      }
    }

    if (snapshot.ghost) {
      for (const [x, y] of cellsForPiece(snapshot.ghost)) {
        this.drawGhostBlock(x, y);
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
          );
        }
      }
    }
  }

  private drawEmptyCell(x: number, y: number): void {
    this.graphics.fillStyle(0x111824, 1);
    this.graphics.fillRoundedRect(x + 1, y + 1, CELL_SIZE - 2, CELL_SIZE - 2, 5);
    this.graphics.lineStyle(1, 0x1c2634, 0.7);
    this.graphics.strokeRoundedRect(x + 1, y + 1, CELL_SIZE - 2, CELL_SIZE - 2, 5);
  }

  private drawBlock(x: number, y: number, color: string, alpha: number): void {
    const size = CELL_SIZE - 2;
    this.graphics.fillStyle(toColor(color), alpha);
    this.graphics.fillRoundedRect(x + 1, y + 1, size, size, 5);
    this.graphics.fillStyle(0xffffff, 0.18 * alpha);
    this.graphics.fillRoundedRect(x + 5, y + 5, size - 8, 7, 4);
    this.graphics.fillStyle(0x000000, 0.2 * alpha);
    this.graphics.fillRoundedRect(x + 5, y + size - 7, size - 8, 5, 4);
    this.graphics.lineStyle(1, 0xffffff, 0.25 * alpha);
    this.graphics.strokeRoundedRect(x + 1.5, y + 1.5, size - 1, size - 1, 5);
  }

  private drawGhostBlock(boardX: number, boardY: number): void {
    const visibleY = boardY - HIDDEN_ROWS;
    if (visibleY < 0) {
      return;
    }

    const x = BOARD_PADDING + boardX * CELL_SIZE;
    const y = BOARD_PADDING + visibleY * CELL_SIZE;
    this.graphics.fillStyle(0xffffff, 0.08);
    this.graphics.fillRoundedRect(x + 4, y + 4, CELL_SIZE - 8, CELL_SIZE - 8, 5);
    this.graphics.lineStyle(2, 0xffffff, 0.28);
    this.graphics.strokeRoundedRect(x + 4, y + 4, CELL_SIZE - 8, CELL_SIZE - 8, 5);
  }

  private renderHud(snapshot: TetrisSnapshot): void {
    this.scoreElement.textContent = snapshot.score.toLocaleString();
    this.linesElement.textContent = String(snapshot.lines);
    this.levelElement.textContent = String(snapshot.level);
    this.pauseButton.textContent = snapshot.paused ? ">" : "II";
    this.pauseButton.setAttribute("aria-label", snapshot.paused ? "Resume" : "Pause");
    this.pauseButton.title = snapshot.paused ? "Resume" : "Pause";

    if (snapshot.gameOver) {
      this.statusChip.textContent = "Game Over";
      this.showBanner("Game Over");
    } else if (snapshot.paused) {
      this.statusChip.textContent = "Paused";
      this.showBanner("Paused");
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
}

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: "game-canvas",
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  backgroundColor: "#070a10",
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  scene: [TetrisScene],
};

new Phaser.Game(config);
