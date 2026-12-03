/**
 * Sprinkle gesture: a pinched hand (thumb + index together, or a closed fist)
 * swept across the frame, as if scattering glitter over the tree. Sweeps must
 * alternate (left→right, right→left, …) so the hand naturally zig-zags back and
 * forth.
 *
 * The detector anchors each stroke at the last *turning point* rather than at
 * a fixed start position: users usually arc the hand back from one edge before
 * sweeping again, and anchoring at the turn keeps the reverse stroke measurable
 * without requiring the hand to leave the frame.
 */

const MIN_TRAVEL = 0.16;     // fraction of the frame width for one stroke
const MAX_TRAVEL = 0.95;
const MIN_HORIZONTAL = 0.75; // share of the motion that must be sideways
const MIN_SWEEP_MS = 100;
const MAX_SWEEP_MS = 2400;
const COOLDOWN = 120;

export class SweepDetector {
  constructor() {
    this.expectedDirection = 0; // 0 = any, 1 = left→right, -1 = right→left
    this.reset({ keepDirection: false });
  }

  /**
   * Forget the current stroke but keep the alternation, and start the next
   * stroke from an explicit hand position (used when a stage change happens
   * mid-sweep, so the hand does not look like it is still arcing from the old
   * anchor).
   */
  reanchor(hand, now = performance.now()) {
    this.strokeDir = 0;
    this.bestTravel = 0;
    if (hand && Number.isFinite(hand.x)) {
      this.anchorX = hand.x;
      this.anchorY = hand.y;
      this.anchorAt = now;
      this.lastX = hand.x;
    } else {
      this.anchorX = null;
      this.lastX = null;
    }
  }

  reset({ keepDirection = true } = {}) {
    this.anchorX = null;   // x where this stroke started
    this.anchorY = null;
    this.anchorAt = 0;
    this.lastX = null;
    this.peakX = null;     // furthest x reached in the current stroke
    this.bestTravel = 0;
    this.strokeDir = 0;    // -1 / 1: way the hand is currently moving
    if (!keepDirection) {
      this.expectedDirection = 0;
      this.coolingUntil = 0;
    }
  }

  update(hand, now = performance.now()) {
    // No pose requirement: any hand moving sideways sprinkles. Pose detection
    // proved too fragile here (a pinch often reads as a fist), and the stage
    // only wants "came close, swept across, swept back".
    if (!hand || !Number.isFinite(hand.x)) {
      // Frames without a hand are common (tracker drops, brief occlusion).
      // Only forget the stroke if the gap is real, otherwise a single dropped
      // frame would reset the anchor mid-sweep and nothing ever fires.
      if (this.anchorX !== null && now - (this.anchorAt || 0) > 450) this.reset();
      return null;
    }

    const x = hand.x;
    const y = hand.y;
    if (this.anchorX === null) {
      this.anchorX = x;
      this.anchorY = y;
      this.anchorAt = now;
      this.lastX = x;
      this.peakX = x;
      return null;
    }

    // Direction of this step (ignore tiny jitter).
    if (this.lastX !== null && Math.abs(x - this.lastX) > 0.002) {
      this.strokeDir = x > this.lastX ? 1 : -1;
    }

    // A genuine reversal means the hand is heading back past where the stroke
    // started. Movement that merely drifts back toward the anchor is ignored,
    // so a completed stroke keeps its measured travel and still counts.
    const dx = x - this.anchorX;
    const reversed = this.strokeDir !== 0
      && Math.abs(dx) > 0.02
      && Math.sign(dx) !== 0
      && Math.sign(dx) !== this.strokeDir;
    if (reversed) {
      // Keep the furthest point reached: a stroke that ends by slowing down at
      // the edge must still measure the distance it already covered.
      this.anchorX = this.peakX ?? this.lastX ?? x;
      this.anchorY = y;
      this.anchorAt = now;
      this.bestTravel = 0;
      this.peakX = x;
      this.lastX = x;
      return null;
    }

    const travel = Math.abs(dx);
    this.bestTravel = Math.max(this.bestTravel || 0, travel);
    // Remember the furthest x of this stroke (used when it reverses).
    if (this.peakX === null) this.peakX = x;
    else if (this.strokeDir > 0 ? x > this.peakX : x < this.peakX) this.peakX = x;
    const dy = Math.abs(y - this.anchorY);
    const elapsed = now - this.anchorAt;

    if (elapsed > MAX_SWEEP_MS) {
      this.anchorX = x; this.anchorY = y; this.anchorAt = now; this.bestTravel = 0;
      this.lastX = x;
      return null;
    }

    const direction = dx > 0 ? 1 : -1;
    // Only the direction gate can refuse a stroke; the short cooldown just
    // stops a single flick from counting twice. A finished stroke re-anchors
    // at the far edge, so the next one is the return sweep.
    const ready = travel >= MIN_TRAVEL
      && elapsed >= MIN_SWEEP_MS
      && dy <= travel * MIN_HORIZONTAL
      && now >= (this.coolingUntil || 0)
      && (this.expectedDirection === 0 || direction === this.expectedDirection);

    this.lastX = x;

    if (!ready) return null;

    const from = this.anchorX;
    const to = x;
    // Re-anchor a little behind the edge we reached: the return sweep starts
    // there, so it still has to cover the full width.
    this.anchorX = x + (direction > 0 ? -0.015 : 0.015);
    this.anchorY = y;
    this.anchorAt = now;
    this.strokeDir = 0;
    this.lastX = x;
    this.bestTravel = 0;
    this.coolingUntil = now + COOLDOWN;
    this.expectedDirection = -direction;
    return { direction, from, to };
  }
}
