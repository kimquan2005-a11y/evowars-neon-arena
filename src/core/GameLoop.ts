/**
 * Fixed-timestep loop with render interpolation helper.
 * Pure timing logic: no DOM access, so it can be reused/tested anywhere.
 */
export class FixedStepClock {
  private accumulator = 0;
  private lastTime = -1;
  private alpha = 0;

  constructor(
    public step: number,
    private maxFrame = 0.1,
  ) {}

  reset(): void {
    this.accumulator = 0;
    this.lastTime = -1;
    this.alpha = 0;
  }

  /**
   * Advance the clock. Calls `update` zero or more times and returns the
   * interpolation alpha (0..1), which callers pass to `render`.
   */
  advance(nowSeconds: number, update: (dt: number) => void): number {
    if (this.lastTime < 0) {
      this.lastTime = nowSeconds;
      return 0;
    }
    let frame = nowSeconds - this.lastTime;
    this.lastTime = nowSeconds;
    if (frame > this.maxFrame) frame = this.maxFrame;
    if (frame < 0) frame = 0;
    this.accumulator += frame;
    let guard = 0;
    while (this.accumulator >= this.step && guard < 8) {
      update(this.step);
      this.accumulator -= this.step;
      guard++;
    }
    this.alpha = this.accumulator / this.step;
    return this.alpha;
  }

  get interpolation(): number {
    return this.alpha;
  }
}

export interface LoopHooks {
  /** Called at most once per animation frame with seconds since previous frame. */
  frame: (dtSeconds: number, nowMs: number) => void;
  /** Called once per fixed step. */
  fixed?: (dtSeconds: number) => void;
  /** Fixed step size for `fixed`; defaults to 1/60. */
  step?: number;
}

/**
 * rAF-driven host loop. Keeps DOM concerns in one place while the step logic
 * stays in `FixedStepClock`.
 */
export class GameLoop {
  private raf = 0;
  private last = 0;
  private running = false;
  private readonly clock: FixedStepClock;

  constructor(private readonly hooks: LoopHooks) {
    this.clock = new FixedStepClock(hooks.step ?? 1 / 60);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.clock.reset();
    this.last = 0;
    this.raf = requestAnimationFrame(this.frame);
  }

  stop(): void {
    this.running = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  get isRunning(): boolean {
    return this.running;
  }

  private frame = (nowMs: number): void => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.frame);
    let dt = this.last > 0 ? (nowMs - this.last) / 1000 : 1 / 60;
    this.last = nowMs;
    if (dt > 0.1) dt = 0.1;
    if (this.hooks.fixed) {
      this.clock.advance(nowMs / 1000, (stepDt) => this.hooks.fixed?.(stepDt));
    }
    this.hooks.frame(dt, nowMs);
  };
}
