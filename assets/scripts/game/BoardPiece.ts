import {
    _decorator,
    Component,
    Node,
    Vec2,
    UITransform,
    RigidBody2D,
    BoxCollider2D,
    CircleCollider2D,
} from 'cc';
import { BOLT_RADIUS, BOARD_WIDTH } from '../data/LevelData';

const { ccclass } = _decorator;

// A screw can be inserted as long as the anchor center still falls inside the
// visible drilled hole. A 5px exact-center tolerance is too strict for dynamic
// pieces: after one support is removed, boards/pads can settle slightly while
// the hole is still visually usable.
const ALIGN_TOLERANCE = BOLT_RADIUS;

/**
 * Cocos counterpart of Godot BoardPiece.
 * Holds collision dimensions, hole offsets, and exposes alignment / blocking checks
 * in world coordinates. The collider/rigidbody are added by LevelController during
 * board construction so geometry is data-driven.
 */
@ccclass('BoardPiece')
export class BoardPiece extends Component {
    public boardId: string = '';
    public collisionWidth: number = 176;
    public collisionHeight: number = BOARD_WIDTH;
    public holeOffsets: Vec2[] = [];
    public holeRadius: number = BOLT_RADIUS;
    public renderOrder: number = 0;
    public hasExited: boolean = false;
    public shape: 'rect' | 'capsule' | 'circle' = 'rect';
    public circleRadius: number = 0;
    public capsuleRadius: number = BOARD_WIDTH * 0.5;

    public rigidBody: RigidBody2D | null = null;
    public collider: BoxCollider2D | CircleCollider2D | null = null;
    public spriteNode: Node | null = null;
    public overlayNode: Node | null = null;

    /** Cached UITransform of self (for world<->local conversions matching node anchor). */
    public get uiTransform(): UITransform | null {
        return this.getComponent(UITransform);
    }

    /** Whether this board still owns physical existence in the scene. */
    public get isValid(): boolean {
        return !this.hasExited && this.node && this.node.isValid;
    }

    /** Mark for cleanup; called when the board exits the play zone. */
    markExited() {
        this.hasExited = true;
    }

    /**
     * Convert a world point (in the GameRoot coordinate space - which mirrors Godot's
     * top-left Y-down by using a parent translation) to this board's local space.
     * Uses node worldPosition and node.eulerAngles.z directly.
     */
    private _worldToLocal(wx: number, wy: number): Vec2 {
        const wp = this.node.worldPosition;
        // Cocos angle is CCW degrees; Godot worked in CW degrees - we already negated on insertion.
        const angleRad = (this.node.eulerAngles.z * Math.PI) / 180;
        const dx = wx - wp.x;
        const dy = wy - wp.y;
        const cos = Math.cos(-angleRad);
        const sin = Math.sin(-angleRad);
        return new Vec2(dx * cos - dy * sin, dx * sin + dy * cos);
    }

    /** True iff the board has a hole whose center is within tolerance of (wx, wy). */
    hasAlignedHoleAt(wx: number, wy: number, tolerance: number = ALIGN_TOLERANCE): boolean {
        const lp = this._worldToLocal(wx, wy);
        for (const h of this.holeOffsets) {
            const dx = lp.x - h.x;
            const dy = lp.y - h.y;
            if (Math.sqrt(dx * dx + dy * dy) <= tolerance) return true;
        }
        return false;
    }

    /**
     * True iff the board's solid body overlaps a circle of radius `r` centered at (wx, wy)
     * AND that point is not within any aligned hole. Mirrors Godot blocks_anchor_circle.
     */
    blocksAnchorCircle(
        wx: number,
        wy: number,
        r: number = BOLT_RADIUS,
        solidInset: number = 0,
        holeTolerance: number = ALIGN_TOLERANCE
    ): boolean {
        const lp = this._worldToLocal(wx, wy);
        let outside: number;
        if (this.shape === 'circle') {
            const effectiveRadius = Math.max(this.circleRadius - solidInset, 0);
            outside = Math.max(Math.sqrt(lp.x * lp.x + lp.y * lp.y) - effectiveRadius, 0);
        } else if (this.shape === 'capsule') {
            // Wooden bars are visually rounded. Treat their solid body as a
            // horizontal capsule instead of a sharp-corner rectangle so empty
            // holes and screws near the rounded ends do not get falsely blocked.
            const rCapsule = this.capsuleRadius;
            const halfSegment = Math.max(this.collisionWidth * 0.5 - rCapsule, 0);
            const closestX = Math.max(-halfSegment, Math.min(halfSegment, lp.x));
            const dx = lp.x - closestX;
            outside = Math.max(Math.sqrt(dx * dx + lp.y * lp.y) - rCapsule, 0);
        } else {
            const halfW = this.collisionWidth * 0.5;
            const halfH = this.collisionHeight * 0.5;
            const dx = Math.max(Math.abs(lp.x) - halfW, 0);
            const dy = Math.max(Math.abs(lp.y) - halfH, 0);
            outside = Math.sqrt(dx * dx + dy * dy);
        }
        if (outside >= r) return false;
        if (this.hasAlignedHoleAt(wx, wy, holeTolerance)) return false;
        return true;
    }
}
