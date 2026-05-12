import {
    _decorator,
    Component,
    Node,
    Graphics,
    Color,
    Sprite,
    EventTouch,
    RigidBody2D,
    CircleCollider2D,
} from 'cc';
import { BOLT_RADIUS } from '../data/LevelData';

const { ccclass } = _decorator;

/**
 * Anchor point - a clickable hole in the base plate that may hold a screw.
 * Visuals (bolt sprite, selection highlight) and support body (the static
 * circle the board hooks onto) are wired up by LevelController and stored here
 * for fast access. Click events forward to onAnchorPressed.
 */
@ccclass('AnchorPoint')
export class AnchorPoint extends Component {
    public anchorId: string = '';
    public occupied: boolean = false;
    public onAnchorPressed: ((anchor: AnchorPoint) => void) | null = null;

    private _selected: boolean = false;
    private _coveredByBoard: boolean = false;

    /** Visuals - assigned by LevelController during build. */
    public boltSpriteNode: Node | null = null;
    public boltSprite: Sprite | null = null;
    public highlightGraphics: Graphics | null = null;

    /** Physics support - the static body that boards can pin against. */
    public supportNode: Node | null = null;
    public supportBody: RigidBody2D | null = null;
    public supportCollider: CircleCollider2D | null = null;

    start() {
        this.node.on(Node.EventType.TOUCH_END, this._onTouchEnd, this);
    }

    hasBolt(): boolean { return this.occupied; }

    setBoltPresent(value: boolean) {
        this.occupied = value;
        this._syncSupportBody();
        this._updateVisual();
    }

    setCoveredByBoard(value: boolean) {
        if (this._coveredByBoard === value) return;
        this._coveredByBoard = value;
    }

    isCovered(): boolean { return this._coveredByBoard; }

    setSelected(value: boolean) {
        this._selected = value;
        this._updateVisual();
    }

    isSelected(): boolean { return this._selected; }

    /** Called by LevelController after creating the visual child nodes. */
    initVisuals(boltSpriteNode: Node, boltSprite: Sprite, highlightGfx: Graphics) {
        this.boltSpriteNode = boltSpriteNode;
        this.boltSprite = boltSprite;
        this.highlightGraphics = highlightGfx;
        this._updateVisual();
    }

    /** Called by LevelController after creating the support body child. */
    initSupport(supportNode: Node, body: RigidBody2D, collider: CircleCollider2D) {
        this.supportNode = supportNode;
        this.supportBody = body;
        this.supportCollider = collider;
        this._syncSupportBody();
    }

    private _syncSupportBody() {
        if (this.supportCollider) {
            this.supportCollider.enabled = this.occupied;
        }
        if (this.supportNode) {
            this.supportNode.active = this.occupied;
        }
    }

    private _updateVisual() {
        if (this.boltSpriteNode) {
            this.boltSpriteNode.active = this.occupied;
            // Slight lift when selected; in Cocos, +Y is up so positive Y = up.
            this.boltSpriteNode.setPosition(0, this.occupied && this._selected ? 5 : 0, 0);
        }
        if (this.highlightGraphics) {
            this.highlightGraphics.clear();
            if (this.occupied && this._selected) {
                this.highlightGraphics.lineWidth = 3;
                this.highlightGraphics.strokeColor = new Color(250, 212, 100, 255);
                this.highlightGraphics.circle(0, 0, BOLT_RADIUS + 5);
                this.highlightGraphics.stroke();
            }
        }
    }

    private _onTouchEnd(_event: EventTouch) {
        if (this._coveredByBoard && !this.occupied) return;
        if (this.onAnchorPressed) {
            this.onAnchorPressed(this);
        }
    }
}
