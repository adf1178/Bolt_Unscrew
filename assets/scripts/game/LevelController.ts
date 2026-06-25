import {
    _decorator,
    Component,
    Node,
    Vec2,
    Graphics,
    Color,
    UITransform,
    Sprite,
    SpriteFrame,
    Label,
    Button,
    RigidBody2D,
    ERigidBody2DType,
    BoxCollider2D,
    CircleCollider2D,
    HingeJoint2D,
    PhysicsSystem2D,
    resources,
    Size,
    input,
    Input,
    EventKeyboard,
    KeyCode,
} from 'cc';
import {
    BOLT_RADIUS,
    BOLT_DIAMETER,
    VIEWPORT_WIDTH,
    VIEWPORT_HEIGHT,
    PLAY_ZONE,
    LevelData,
    BoardData,
    AnchorData,
    AnchorPadData,
} from '../data/LevelData';
import { BoltDifficulty, buildLevelsForDifficulty } from '../data/LevelDefinitions';
import { AnchorPoint } from './AnchorPoint';
import { BoardPiece } from './BoardPiece';
import { g2c, g2cAngle, c2g, c2gAngle } from './CoordHelper';
import { GameInspector, InspectorProvider, PhysicsStats } from './GameInspector';

const { ccclass } = _decorator;

const DEFAULT_INSTRUCTION = '先点有螺丝的锚点，再点空位把它挪走。';
const ANCHOR_MIN_DIST = 70.0;

// Collision groups (categoryBits in Box2D). DEFAULT (1) is reserved by Cocos.
// Boards in these reference levels are visually layered and often overlap at
// start. Hard board-board contacts make dense levels explode apart, especially
// level 6. Treat boards as layered wood pieces that physically interact with
// screw pegs/supports only; release motion is then governed by gravity, joints
// being removed, and peg contacts instead of unstable inter-board impulses.
const GROUP_BOARD_PINNED = 1 << 1;    // 2
const GROUP_SUPPORT = 1 << 2;         // 4
const GROUP_BOARD_RELEASED = 1 << 3;  // 8
const SUPPORT_COLLISION_RADIUS = BOLT_RADIUS - 4;
// Empty-hole insertion should follow what the player can see. Full screw radius
// was too strict, but the previous 2px probe was too loose and allowed clearly
// covered holes. Use a middle visual probe: tiny edge grazes pass, visible wood
// overlap blocks. Hole centers still need to be visually aligned, not merely
// nearby.
const ANCHOR_INSERT_BLOCK_RADIUS = 12;
const ANCHOR_INSERT_HOLE_TOLERANCE = BOLT_RADIUS + 8;
// Circular pads use a true CircleCollider2D for physics, but their rendered
// disk edge/wood grain makes near-edge empty holes look open sooner than the
// physical circle says. Use a smaller visual hit-test only for insertion.
const CIRCLE_PAD_INSERT_BLOCK_RADIUS = 8;
const CIRCLE_PAD_INSERT_SOLID_INSET = 36;
const CIRCLE_PAD_INSERT_HOLE_TOLERANCE = BOLT_RADIUS + 10;

// Wood sprites have rounded ends, but a full rectangular collider creates
// sharp-corner contacts against screw pegs. Those contacts are the main source
// of "卡住/不丝滑". Use a slightly inset capsule approximation instead.
const WOOD_COLLISION_SKIN = 6;
const WOOD_FRICTION = 0.12;
const WOOD_RESTITUTION = 0.02;
const WOOD_DENSITY = 0.9;

const RELEASE_FREE_GRACE = 0.55;
const RELEASE_STALL_TIME = 0.42;
const RELEASE_STALL_LINEAR_SPEED = 18;
const RELEASE_STALL_ANGULAR_SPEED = 0.24;
const RELEASE_MAX_LINEAR_SPEED = 520;
const RELEASE_MAX_ANGULAR_SPEED = 8;
const PARTIAL_MAX_LINEAR_SPEED = 85;
const PARTIAL_MAX_ANGULAR_SPEED = 1.8;
const HORIZONTAL_STALL_ANGLE_DEG = 8;
const HORIZONTAL_STALL_SIDE_IMPULSE = 0.04;
const HORIZONTAL_STALL_DOWN_IMPULSE = 0.018;
const HORIZONTAL_STALL_MAX_SIDE_SPEED = 18;
const HORIZONTAL_SLIDE_ASSIST_DELAY = 0.55;
const HORIZONTAL_SLIDE_TARGET_SPEED = 2.2;
const HORIZONTAL_SLIDE_MAX_SPEED = 8;
const HORIZONTAL_SLIDE_IMPULSE = 0.0025;
const HORIZONTAL_SLIDE_MIN_DOWN_SPEED = 0.25;
const VERTICAL_FALL_ANGLE_DEG = 8;
const VERTICAL_PIVOT_SIDE_IMPULSE = 0.08;
const VERTICAL_PIVOT_ANGULAR_IMPULSE = 0.032;
const VERTICAL_ANCHORED_PIVOT_ANGULAR_IMPULSE = 0.0035;
const VERTICAL_RELEASE_ASSIST_DELAY = 0.32;
const VERTICAL_MIN_TOPPLE_SPEED = 0.34;
const EXIT_MARGIN_X = 180;
const EXIT_MARGIN_Y = 260;
const EXIT_BOUNDS_EXTRA_RADIUS = 20;
const TEMP_JUMP_LEVEL_4_TITLE = '困难第4关：密集竖栅';
const TEMP_JUMP_LEVEL_5_TITLE = '困难第5关：吊架圆盘';
const TEMP_JUMP_LEVEL_6_TITLE = '困难第6关：斜拉木桥';

type ValidationPieceShape = 'capsule' | 'circle';

interface ValidationPieceSpec {
    id: string;
    kind: 'board' | 'anchorPad';
    x: number;
    y: number;
    rotationDegrees: number;
    collisionWidth: number;
    collisionHeight: number;
    circleRadius: number;
    shape: ValidationPieceShape;
    holeOffsets: { x: number; y: number }[];
    attachedAnchors: string[];
}

/**
 * Master controller. Owns the level data array, the GameRoot subtree (anchors,
 * boards, joints), and the HUD. It rebuilds everything from data on level load.
 *
 * Coordinate system: levels are authored in Godot top-left/Y-down pixel space.
 * GameRoot is positioned so its (0,0) lives at the top-left of the viewport in
 * Cocos world space. `g2c(godot_x, godot_y)` converts authoring coords to the
 * local-position we hand to nodes.
 */
@ccclass('LevelController')
export class LevelController extends Component {
    public levelDifficulty: BoltDifficulty = 'easy';
    private levels: LevelData[] = [];
    private _currentIndex: number = 0;
    private _levelComplete: boolean = false;
    private _boardsTotal: number = 0;
    private _boardsExited: number = 0;
    private _currentInstruction: string = DEFAULT_INSTRUCTION;

    private _anchors: AnchorPoint[] = [];
    private _boards: BoardPiece[] = [];
    private _anchorById: Map<string, AnchorPoint> = new Map();
    private _boardById: Map<string, BoardPiece> = new Map();
    /** anchor -> list of boards currently pinned to it. */
    private _anchorBoardLinks: Map<AnchorPoint, BoardPiece[]> = new Map();
    /** anchor -> list of hinge joint components currently pinning boards. */
    private _anchorJointLinks: Map<AnchorPoint, HingeJoint2D[]> = new Map();
    private _selectedAnchor: AnchorPoint | null = null;
    private _releasedAges: Map<BoardPiece, number> = new Map();
    private _releasedStallAges: Map<BoardPiece, number> = new Map();
    private _releasedNudgeSigns: Map<BoardPiece, number> = new Map();

    /** Container nodes inside GameRoot. */
    private _root: Node | null = null;       // GameRoot (top-left origin)
    private _anchorsRoot: Node | null = null;
    private _boardsRoot: Node | null = null;
    private _backgroundRoot: Node | null = null;

    /** HUD references. */
    private _levelLabel: Label | null = null;
    private _instructionLabel: Label | null = null;
    private _boardsOutLabel: Label | null = null;
    private _completeOverlay: Node | null = null;
    private _completeTitleLabel: Label | null = null;
    private _completeSubLabel: Label | null = null;
    private _completeNextButton: Button | null = null;

    /** Sprite frames for wood textures keyed by 1..10. */
    private _woodFrames: Map<number, SpriteFrame> = new Map();
    private _boltUpFrame: SpriteFrame | null = null;
    private _boltInHoleFrame: SpriteFrame | null = null;

    onLoad() {
        // Gravity is needed for boards to fall once detached.
        PhysicsSystem2D.instance.gravity = new Vec2(0, -640);
        PhysicsSystem2D.instance.enable = true;

        // Boards collide with screw supports only. Board-board contacts are
        // intentionally disabled because the authored puzzle uses visual
        // overlap/layers; enabling hard contacts creates non-physical explosions.
        const matrix = PhysicsSystem2D.instance.collisionMatrix as any;
        matrix[GROUP_BOARD_PINNED] = GROUP_SUPPORT;
        matrix[GROUP_BOARD_RELEASED] = GROUP_SUPPORT;
        matrix[GROUP_SUPPORT] = GROUP_BOARD_PINNED | GROUP_BOARD_RELEASED;

        this._applyDifficulty(this.levelDifficulty);
        input.on(Input.EventType.KEY_DOWN, this._onKeyDown, this);
        GameInspector.instance.register('bolt', this._inspectorProvider);
    }

    start() {
        this._buildSceneSkeleton();
        this._loadTextures(() => {
            this._loadLevel(0);
        });
    }

    onDestroy() {
        input.off(Input.EventType.KEY_DOWN, this._onKeyDown, this);
        GameInspector.instance.unregister('bolt');
    }

    public setDifficulty(difficulty: BoltDifficulty) {
        if (this.levelDifficulty === difficulty && this.levels.length > 0) return;
        this.levelDifficulty = difficulty;
        this._applyDifficulty(difficulty);
        if (this._root && this._anchorsRoot && this._boardsRoot) {
            this._loadLevel(0);
        }
    }

    private _applyDifficulty(difficulty: BoltDifficulty) {
        this.levels = buildLevelsForDifficulty(difficulty);
        this._currentIndex = 0;
        this._validateLevels();
    }

    update(_dt: number) {
        if (!this._root) return;
        this._assistReleasedPieces(_dt);
        this._refreshAnchorCoverState();
        this._checkBoardsOutOfBounds();
    }

    // ──────────────────────────────────────────────────────────────────────
    // Scene skeleton: build GameRoot, HUD nodes, complete overlay.
    // ──────────────────────────────────────────────────────────────────────
    private _buildSceneSkeleton() {
        const root = this.node;
        const ui = root.getComponent(UITransform) ?? root.addComponent(UITransform);
        ui.setContentSize(VIEWPORT_WIDTH, VIEWPORT_HEIGHT);
        ui.setAnchorPoint(0.5, 0.5);
        this._root = root;

        // Background (board + holes drawing).
        const bg = new Node('Background');
        bg.layer = root.layer;
        bg.parent = root;
        bg.setPosition(0, 0, 0);
        const bgUI = bg.addComponent(UITransform);
        bgUI.setContentSize(VIEWPORT_WIDTH, VIEWPORT_HEIGHT);
        bgUI.setAnchorPoint(0.5, 0.5);
        const bgGfx = bg.addComponent(Graphics);
        this._drawBackground(bgGfx);
        this._backgroundRoot = bg;

        const boards = new Node('Boards');
        boards.layer = root.layer;
        boards.parent = root;
        this._boardsRoot = boards;

        const anchors = new Node('Anchors');
        anchors.layer = root.layer;
        anchors.parent = root;
        this._anchorsRoot = anchors;

        this._buildHud();
    }

    private _drawBackground(g: Graphics) {
        // The Graphics origin is the node center. Convert PLAY_ZONE (godot pixel rect)
        // to local rectangle inside GameRoot.
        // Outer brown background.
        g.fillColor = new Color(82, 56, 36, 255);
        g.rect(-VIEWPORT_WIDTH / 2, -VIEWPORT_HEIGHT / 2, VIEWPORT_WIDTH, VIEWPORT_HEIGHT);
        g.fill();

        // Play zone (tan).
        const zoneTopLeft = g2c(PLAY_ZONE.left, PLAY_ZONE.top);
        g.fillColor = new Color(235, 191, 122, 255);
        g.rect(zoneTopLeft.x, zoneTopLeft.y - PLAY_ZONE.height, PLAY_ZONE.width, PLAY_ZONE.height);
        g.fill();

        // Play zone border.
        g.lineWidth = 6;
        g.strokeColor = new Color(115, 71, 36, 255);
        g.rect(zoneTopLeft.x, zoneTopLeft.y - PLAY_ZONE.height, PLAY_ZONE.width, PLAY_ZONE.height);
        g.stroke();
    }

    /** Draws the dark hole rings for each anchor on top of the play zone. */
    private _drawAnchorHoles() {
        if (!this._backgroundRoot) return;
        let gfx = this._backgroundRoot.getChildByName('AnchorHoles');
        if (!gfx) {
            gfx = new Node('AnchorHoles');
            gfx.layer = this._root!.layer;
            gfx.parent = this._backgroundRoot;
            gfx.addComponent(UITransform).setContentSize(VIEWPORT_WIDTH, VIEWPORT_HEIGHT);
            gfx.addComponent(Graphics);
        }
        const g = gfx.getComponent(Graphics)!;
        g.clear();
        for (const anchor of this._anchors) {
            if (!anchor || !anchor.node || !anchor.node.isValid) continue;
            const lp = anchor.node.position;
            g.fillColor = new Color(64, 41, 20, 255);
            g.circle(lp.x, lp.y, BOLT_RADIUS + 1);
            g.fill();
            g.fillColor = new Color(13, 8, 5, 255);
            g.circle(lp.x, lp.y, BOLT_RADIUS - 1);
            g.fill();
        }
    }

    private _buildHud() {
        const parent = this.node;
        const hud = new Node('HUD');
        hud.layer = parent.layer;
        hud.parent = parent;
        hud.addComponent(UITransform).setContentSize(VIEWPORT_WIDTH, VIEWPORT_HEIGHT);
        hud.setPosition(0, 0, 0);

        // Level title (top-left).
        const levelLabel = this._makeLabel(hud, 'LevelLabel', '', 26);
        levelLabel.node.setPosition(g2c(190, 32).x, g2c(190, 32).y, 0);
        levelLabel.horizontalAlign = Label.HorizontalAlign.LEFT;
        levelLabel.verticalAlign = Label.VerticalAlign.CENTER;
        levelLabel.getComponent(UITransform)!.setContentSize(340, 36);
        this._levelLabel = levelLabel;

        // Boards out counter.
        const boardsOut = this._makeLabel(hud, 'BoardsOutLabel', '', 18);
        boardsOut.node.setPosition(g2c(160, 70).x, g2c(160, 70).y, 0);
        boardsOut.horizontalAlign = Label.HorizontalAlign.LEFT;
        boardsOut.getComponent(UITransform)!.setContentSize(280, 30);
        this._boardsOutLabel = boardsOut;

        // Restart button (top-right).
        const restartBtn = this._makeButton(hud, 'RestartButton', '重开', 80, 36);
        restartBtn.node.setPosition(g2c(470, 34).x, g2c(470, 34).y, 0);
        restartBtn.node.on(Button.EventType.CLICK, () => this._restartLevel(), this);

        // Complete overlay (hidden by default).
        const overlay = new Node('CompleteOverlay');
        overlay.layer = parent.layer;
        overlay.parent = hud;
        overlay.active = false;
        const overlayUI = overlay.addComponent(UITransform);
        overlayUI.setContentSize(VIEWPORT_WIDTH, VIEWPORT_HEIGHT);
        overlay.setPosition(0, 0, 0);
        // Tint background.
        const dim = new Node('Dim');
        dim.layer = parent.layer;
        dim.parent = overlay;
        dim.addComponent(UITransform).setContentSize(VIEWPORT_WIDTH, VIEWPORT_HEIGHT);
        const dimGfx = dim.addComponent(Graphics);
        dimGfx.fillColor = new Color(0, 0, 0, 160);
        dimGfx.rect(-VIEWPORT_WIDTH / 2, -VIEWPORT_HEIGHT / 2, VIEWPORT_WIDTH, VIEWPORT_HEIGHT);
        dimGfx.fill();
        // Panel.
        const panel = new Node('Panel');
        panel.layer = parent.layer;
        panel.parent = overlay;
        panel.setPosition(0, 0, 0);
        const panelUI = panel.addComponent(UITransform);
        panelUI.setContentSize(380, 240);
        const panelGfx = panel.addComponent(Graphics);
        panelGfx.fillColor = new Color(245, 226, 195, 255);
        panelGfx.roundRect(-190, -120, 380, 240, 14);
        panelGfx.fill();
        panelGfx.lineWidth = 3;
        panelGfx.strokeColor = new Color(115, 71, 36, 255);
        panelGfx.roundRect(-190, -120, 380, 240, 14);
        panelGfx.stroke();

        const completeLabel = this._makeLabel(panel, 'CompleteLabel', '关卡完成', 24);
        completeLabel.node.setPosition(0, 60, 0);
        completeLabel.color = new Color(60, 36, 16, 255);
        completeLabel.horizontalAlign = Label.HorizontalAlign.CENTER;
        this._completeTitleLabel = completeLabel;

        const completeSub = this._makeLabel(panel, 'CompleteSubLabel', '', 16);
        completeSub.node.setPosition(0, 20, 0);
        completeSub.color = new Color(80, 50, 28, 255);
        completeSub.horizontalAlign = Label.HorizontalAlign.CENTER;
        completeSub.enableWrapText = true;
        completeSub.getComponent(UITransform)!.setContentSize(320, 50);
        this._completeSubLabel = completeSub;

        const restartLevelBtn = this._makeButton(panel, 'RestartLevelButton', '重玩本关', 140, 40);
        restartLevelBtn.node.setPosition(-80, -60, 0);
        restartLevelBtn.node.on(Button.EventType.CLICK, () => this._restartLevel(), this);

        const nextBtn = this._makeButton(panel, 'NextLevelButton', '下一关', 140, 40);
        nextBtn.node.setPosition(80, -60, 0);
        nextBtn.node.on(Button.EventType.CLICK, () => this._goToNextLevel(), this);
        this._completeNextButton = nextBtn;

        this._completeOverlay = overlay;
    }

    private _makeLabel(parent: Node, name: string, text: string, fontSize: number): Label {
        const n = new Node(name);
        n.layer = parent.layer;
        n.parent = parent;
        const ui = n.addComponent(UITransform);
        ui.setContentSize(VIEWPORT_WIDTH, 40);
        const label = n.addComponent(Label);
        label.fontSize = fontSize;
        label.lineHeight = fontSize + 4;
        label.string = text;
        label.color = new Color(255, 245, 220, 255);
        return label;
    }

    private _makeButton(parent: Node, name: string, text: string, w: number, h: number): Button {
        const n = new Node(name);
        n.layer = parent.layer;
        n.parent = parent;
        const ui = n.addComponent(UITransform);
        ui.setContentSize(w, h);

        const bg = n.addComponent(Graphics);
        bg.fillColor = new Color(196, 142, 73, 255);
        bg.roundRect(-w / 2, -h / 2, w, h, 6);
        bg.fill();
        bg.lineWidth = 2;
        bg.strokeColor = new Color(115, 71, 36, 255);
        bg.roundRect(-w / 2, -h / 2, w, h, 6);
        bg.stroke();

        const labelNode = new Node('Label');
        labelNode.layer = parent.layer;
        labelNode.parent = n;
        labelNode.addComponent(UITransform).setContentSize(w, h);
        const label = labelNode.addComponent(Label);
        label.fontSize = 16;
        label.lineHeight = 20;
        label.string = text;
        label.color = new Color(40, 22, 10, 255);
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;

        return n.addComponent(Button);
    }

    // ──────────────────────────────────────────────────────────────────────
    // Texture loading
    // ──────────────────────────────────────────────────────────────────────
    private _loadTextures(done: () => void) {
        const paths: { key: string; path: string }[] = [
            ...Array.from({ length: 10 }, (_, i) => ({
                key: `wood_${i + 1}`,
                path: `textures/wood_len_${i + 1}/spriteFrame`,
            })),
            { key: 'bolt_up', path: 'textures/luosi_up/spriteFrame' },
            { key: 'bolt_in', path: 'textures/luosi_in_hole/spriteFrame' },
        ];
        let pending = paths.length;
        for (const p of paths) {
            resources.load(p.path, SpriteFrame, (err, frame) => {
                if (!err && frame) {
                    if (p.key.startsWith('wood_')) {
                        this._woodFrames.set(parseInt(p.key.split('_')[1], 10), frame);
                    } else if (p.key === 'bolt_up') {
                        this._boltUpFrame = frame;
                    } else if (p.key === 'bolt_in') {
                        this._boltInHoleFrame = frame;
                    }
                } else {
                    console.warn(`[LevelController] Failed to load ${p.path}: ${err}`);
                }
                if (--pending === 0) done();
            });
        }
    }

    // ──────────────────────────────────────────────────────────────────────
    // Validation
    // ──────────────────────────────────────────────────────────────────────
    private _validateLevels() {
        for (let i = 0; i < this.levels.length; i++) {
            const lv = this.levels[i];
            const levelLabel = `${this.levelDifficulty} level ${i + 1} "${lv.title}"`;
            const anchorsById: Map<string, AnchorData> = new Map();
            const anchorIds: Set<string> = new Set();

            for (const anchor of lv.anchors) {
                if (anchorIds.has(anchor.id)) {
                    console.warn(`[LevelController] ${levelLabel}: duplicate anchor id "${anchor.id}"`);
                }
                anchorIds.add(anchor.id);
                anchorsById.set(anchor.id, anchor);
            }

            for (let a = 0; a < lv.anchors.length; a++) {
                for (let b = a + 1; b < lv.anchors.length; b++) {
                    const A = lv.anchors[a];
                    const B = lv.anchors[b];
                    const dx = A.x - B.x;
                    const dy = A.y - B.y;
                    const dist = Math.sqrt(dx * dx + dy * dy);
                    if (dist < ANCHOR_MIN_DIST) {
                        console.warn(`[LevelController] ${levelLabel}: anchors ${A.id} and ${B.id} too close (${dist.toFixed(1)} < ${ANCHOR_MIN_DIST})`);
                    }
                }
            }

            const pieces: ValidationPieceSpec[] = [
                ...(lv.anchorPads ?? []).map((pad) => this._validationSpecFromPad(pad)),
                ...lv.boards.map((board) => this._validationSpecFromBoard(board)),
            ];
            const pieceIds: Set<string> = new Set();
            const occupiedAnchors = lv.anchors.filter((anchor) => anchor.occupied);

            for (const piece of pieces) {
                this._validatePieceLinks(levelLabel, piece, anchorsById, occupiedAnchors, pieceIds);
            }
        }
    }

    private _validationSpecFromBoard(data: BoardData): ValidationPieceSpec {
        return {
            id: data.id,
            kind: 'board',
            x: data.x,
            y: data.y,
            rotationDegrees: data.rotationDegrees,
            collisionWidth: data.collisionWidth,
            collisionHeight: data.collisionHeight,
            circleRadius: 0,
            shape: 'capsule',
            holeOffsets: data.holeOffsets,
            attachedAnchors: data.attachedAnchors,
        };
    }

    private _validationSpecFromPad(data: AnchorPadData): ValidationPieceSpec {
        const diameter = data.radius * 2;
        return {
            id: data.id,
            kind: 'anchorPad',
            x: data.x,
            y: data.y,
            rotationDegrees: 0,
            collisionWidth: diameter,
            collisionHeight: diameter,
            circleRadius: data.radius,
            shape: 'circle',
            holeOffsets: data.holeOffsets ?? [{ x: 0, y: 0 }],
            attachedAnchors: data.attachedAnchors,
        };
    }

    private _validatePieceLinks(
        levelLabel: string,
        piece: ValidationPieceSpec,
        anchorsById: Map<string, AnchorData>,
        occupiedAnchors: AnchorData[],
        pieceIds: Set<string>
    ) {
        if (pieceIds.has(piece.id)) {
            console.warn(`[LevelController] ${levelLabel}: duplicate piece id "${piece.id}"`);
        }
        pieceIds.add(piece.id);

        for (const anchorId of piece.attachedAnchors) {
            const anchor = anchorsById.get(anchorId);
            if (!anchor) {
                console.warn(`[LevelController] ${levelLabel}: ${piece.kind} "${piece.id}" attaches missing anchor "${anchorId}"`);
                continue;
            }
            if (!anchor.occupied) {
                console.warn(`[LevelController] ${levelLabel}: ${piece.kind} "${piece.id}" attaches empty anchor "${anchorId}"`);
            }
            if (!this._hasValidationHoleAt(piece, anchor.x, anchor.y, 3)) {
                console.warn(`[LevelController] ${levelLabel}: ${piece.kind} "${piece.id}" is attached to "${anchorId}" but has no aligned hole there`);
            }
        }

        for (const anchor of occupiedAnchors) {
            const hasAlignedHole = this._hasValidationHoleAt(piece, anchor.x, anchor.y, 3);
            const isAttached = piece.attachedAnchors.indexOf(anchor.id) >= 0;
            if (hasAlignedHole && !isAttached) {
                console.warn(`[LevelController] ${levelLabel}: ${piece.kind} "${piece.id}" has a hole at occupied anchor "${anchor.id}" but is not attached`);
                continue;
            }
            if (!isAttached && this._validationPieceBlocksAnchor(piece, anchor, SUPPORT_COLLISION_RADIUS)) {
                console.warn(`[LevelController] ${levelLabel}: ${piece.kind} "${piece.id}" overlaps occupied anchor "${anchor.id}" without a drilled hole/attachment`);
            }
        }
    }

    private _validationWorldToLocal(piece: ValidationPieceSpec, x: number, y: number): { x: number; y: number } {
        const dx = x - piece.x;
        // Authored coordinates are Y-down, but board-local hole Y is Cocos-style Y-up.
        const dy = -(y - piece.y);
        const angleRad = (-piece.rotationDegrees * Math.PI) / 180;
        const cos = Math.cos(-angleRad);
        const sin = Math.sin(-angleRad);
        return {
            x: dx * cos - dy * sin,
            y: dx * sin + dy * cos,
        };
    }

    private _hasValidationHoleAt(piece: ValidationPieceSpec, x: number, y: number, tolerance: number): boolean {
        const local = this._validationWorldToLocal(piece, x, y);
        for (const hole of piece.holeOffsets) {
            const dx = local.x - hole.x;
            const dy = local.y - hole.y;
            if (Math.sqrt(dx * dx + dy * dy) <= tolerance) return true;
        }
        return false;
    }

    private _validationPieceBlocksAnchor(piece: ValidationPieceSpec, anchor: AnchorData, radius: number): boolean {
        if (this._hasValidationHoleAt(piece, anchor.x, anchor.y, BOLT_RADIUS + 2)) return false;

        const local = this._validationWorldToLocal(piece, anchor.x, anchor.y);
        let outside: number;
        if (piece.shape === 'circle') {
            outside = Math.max(Math.sqrt(local.x * local.x + local.y * local.y) - piece.circleRadius, 0);
        } else {
            const rCapsule = this._woodCapsuleRadius(piece.collisionWidth, piece.collisionHeight);
            const halfSegment = Math.max(piece.collisionWidth * 0.5 - rCapsule, 0);
            const closestX = Math.max(-halfSegment, Math.min(halfSegment, local.x));
            const dx = local.x - closestX;
            outside = Math.max(Math.sqrt(dx * dx + local.y * local.y) - rCapsule, 0);
        }
        return outside < radius;
    }

    // ──────────────────────────────────────────────────────────────────────
    // Level load
    // ──────────────────────────────────────────────────────────────────────
    private _loadLevel(index: number) {
        if (index < 0 || index >= this.levels.length) return;
        this._currentIndex = index;
        this._clearSelection();
        this._clearLevelNodes();

        this._levelComplete = false;
        this._boardsExited = 0;
        if (this._completeOverlay) this._completeOverlay.active = false;

        const lv = this.levels[index];
        this._currentInstruction = lv.instruction || DEFAULT_INSTRUCTION;

        for (const ad of lv.anchors) {
            this._spawnAnchor(ad);
        }
        for (const pad of lv.anchorPads ?? []) {
            this._spawnAnchorPad(pad);
        }
        for (const bd of lv.boards) {
            this._spawnBoard(bd);
        }
        this._sortBoardsByRenderOrder();

        // After anchors and boards are positioned, attach boards to their anchors.
        for (const pad of lv.anchorPads ?? []) {
            const board = this._boardById.get(pad.id);
            if (!board) continue;
            for (const anchorId of pad.attachedAnchors) {
                const anchor = this._anchorById.get(anchorId);
                if (anchor) this._attachBoardIfPossible(board, anchor);
            }
        }
        for (const bd of lv.boards) {
            const board = this._boardById.get(bd.id);
            if (!board) continue;
            for (const anchorId of bd.attachedAnchors) {
                const anchor = this._anchorById.get(anchorId);
                if (anchor) this._attachBoardIfPossible(board, anchor);
            }
        }

        this._boardsTotal = this._boards.length;
        if (this._levelLabel) this._levelLabel.string = lv.title;
        if (this._completeTitleLabel) this._completeTitleLabel.string = lv.completeTitle;
        if (this._completeSubLabel) this._completeSubLabel.string = lv.completeSubtitle;
        if (this._completeNextButton) this._completeNextButton.node.active = index < this.levels.length - 1;

        this._updateHud();
        this._drawAnchorHoles();
        this._refreshAnchorCoverState();
        this._setInstruction(this._currentInstruction);
    }

    private _clearLevelNodes() {
        this._anchors = [];
        this._boards = [];
        this._anchorById.clear();
        this._boardById.clear();
        this._anchorBoardLinks.clear();
        this._anchorJointLinks.clear();
        this._releasedAges.clear();
        this._releasedStallAges.clear();
        this._releasedNudgeSigns.clear();
        this._selectedAnchor = null;

        if (this._anchorsRoot) this._anchorsRoot.removeAllChildren();
        if (this._boardsRoot) this._boardsRoot.removeAllChildren();
    }

    private _spawnAnchor(data: AnchorData) {
        const n = new Node(data.id);
        n.layer = this._root!.layer;
        n.parent = this._anchorsRoot!;
        const local = g2c(data.x, data.y);
        n.setPosition(local.x, local.y, 0);

        // Touchable area - UITransform sized larger than bolt radius for easy tapping.
        const ui = n.addComponent(UITransform);
        ui.setContentSize(BOLT_DIAMETER + 20, BOLT_DIAMETER + 20);
        ui.setAnchorPoint(0.5, 0.5);

        // Highlight + bolt sprite children.
        const highlightNode = new Node('Highlight');
        highlightNode.layer = n.layer;
        highlightNode.parent = n;
        highlightNode.addComponent(UITransform).setContentSize(60, 60);
        const highlightGfx = highlightNode.addComponent(Graphics);

        const boltNode = new Node('Bolt');
        boltNode.layer = n.layer;
        boltNode.parent = n;
        boltNode.addComponent(UITransform).setContentSize(BOLT_DIAMETER, BOLT_DIAMETER);
        const boltSprite = boltNode.addComponent(Sprite);
        boltSprite.spriteFrame = this._boltInHoleFrame;
        boltSprite.sizeMode = Sprite.SizeMode.CUSTOM;
        boltNode.getComponent(UITransform)!.setContentSize(BOLT_DIAMETER, BOLT_DIAMETER);

        // Component setup.
        const anchor = n.addComponent(AnchorPoint);
        anchor.anchorId = data.id;
        anchor.occupied = data.occupied;
        anchor.onAnchorPressed = (a) => this._onAnchorPressed(a);
        anchor.initVisuals(boltNode, boltSprite, highlightGfx);

        // Support body (static circle the board pins onto).
        const supportNode = new Node('Support');
        supportNode.layer = n.layer;
        supportNode.parent = n;
        supportNode.addComponent(UITransform).setContentSize(BOLT_DIAMETER, BOLT_DIAMETER);
        const body = supportNode.addComponent(RigidBody2D);
        body.type = ERigidBody2DType.Static;
        const supportCollider = supportNode.addComponent(CircleCollider2D);
        supportCollider.radius = SUPPORT_COLLISION_RADIUS;
        supportCollider.group = GROUP_SUPPORT;
        supportCollider.friction = 0.03;
        supportCollider.restitution = 0.01;
        // Solid (non-sensor) so boards that aren't joined to this screw get
        // physically blocked by it — that's how an unjoined screw "holds" a
        // board after one of its own bolts is removed.
        supportCollider.apply();
        anchor.initSupport(supportNode, body, supportCollider);

        this._anchors.push(anchor);
        this._anchorById.set(data.id, anchor);
    }

    private _spawnAnchorPad(data: AnchorPadData) {
        const n = new Node(data.id);
        n.layer = this._root!.layer;
        n.parent = this._boardsRoot!;
        const local = g2c(data.x, data.y);
        n.setPosition(local.x, local.y, 0);

        const diameter = data.radius * 2;
        const ui = n.addComponent(UITransform);
        ui.setContentSize(diameter, diameter);
        ui.setAnchorPoint(0.5, 0.5);

        const gfx = n.addComponent(Graphics);
        gfx.fillColor = new Color(188, 119, 55, 245);
        gfx.circle(0, 0, data.radius);
        gfx.fill();
        gfx.lineWidth = 2.5;
        gfx.strokeColor = new Color(13, 8, 5, 245);
        gfx.circle(0, 0, data.radius);
        gfx.stroke();

        // Concentric wood-grain rings, matching the reference-image circular pads.
        gfx.lineWidth = 1.2;
        gfx.strokeColor = new Color(135, 82, 39, 100);
        gfx.circle(data.radius * 0.08, -data.radius * 0.02, data.radius * 0.56);
        gfx.stroke();
        gfx.circle(-data.radius * 0.10, data.radius * 0.04, data.radius * 0.82);
        gfx.stroke();

        const padHoles = data.holeOffsets ?? [{ x: 0, y: 0 }];
        // Holes are visible after the screw leaves, covered by screw sprites
        // while occupied because the Anchors root is drawn above Boards.
        for (const h of padHoles) {
            gfx.fillColor = new Color(40, 24, 12, 255);
            gfx.circle(h.x, h.y, BOLT_RADIUS - 2);
            gfx.fill();
            gfx.lineWidth = 2.5;
            gfx.strokeColor = new Color(64, 38, 20, 220);
            gfx.circle(h.x, h.y, BOLT_RADIUS - 1);
            gfx.stroke();
        }

        const body = n.addComponent(RigidBody2D);
        body.type = ERigidBody2DType.Dynamic;
        body.linearDamping = 0.08;
        body.angularDamping = 0.04;
        body.gravityScale = 1.0;
        body.allowSleep = false;
        body.enabledContactListener = false;

        const collider = n.addComponent(CircleCollider2D);
        collider.radius = data.radius;
        collider.friction = 1.2;
        collider.restitution = 0.08;
        collider.density = 0.85;
        collider.group = GROUP_BOARD_PINNED;
        collider.apply();

        const board = n.addComponent(BoardPiece);
        board.boardId = data.id;
        board.collisionWidth = diameter;
        board.collisionHeight = diameter;
        board.holeOffsets = padHoles.map((h) => new Vec2(h.x, h.y));
        board.renderOrder = data.renderOrder;
        board.shape = 'circle';
        board.circleRadius = data.radius;
        board.rigidBody = body;
        board.collider = collider;

        this._boards.push(board);
        this._boardById.set(data.id, board);
    }

    private _spawnBoard(data: BoardData) {
        const n = new Node(data.id);
        n.layer = this._root!.layer;
        n.parent = this._boardsRoot!;
        const local = g2c(data.x, data.y);
        n.setPosition(local.x, local.y, 0);
        // Rotation: Godot rotation_degrees is clockwise; Cocos is counter-clockwise.
        n.setRotationFromEuler(0, 0, g2cAngle(data.rotationDegrees));

        const ui = n.addComponent(UITransform);
        ui.setContentSize(data.collisionWidth, data.collisionHeight);
        ui.setAnchorPoint(0.5, 0.5);

        // Sprite child (visual stretched to collision dims).
        const spriteNode = new Node('Sprite');
        spriteNode.layer = n.layer;
        spriteNode.parent = n;
        const spriteUI = spriteNode.addComponent(UITransform);
        spriteUI.setContentSize(data.collisionWidth, data.collisionHeight);
        spriteUI.setAnchorPoint(0.5, 0.5);
        const sprite = spriteNode.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.spriteFrame = this._woodFrames.get(data.textureIndex) ?? this._woodFrames.get(1)!;
        spriteUI.setContentSize(data.collisionWidth, data.collisionHeight);

        // Hole overlay (we can't punch holes through the sprite via shader in this simple
        // port, but we draw a dark hole ring on top of the wood at each hole offset).
        const overlay = new Node('Holes');
        overlay.layer = n.layer;
        overlay.parent = n;
        overlay.addComponent(UITransform).setContentSize(data.collisionWidth, data.collisionHeight);
        const overlayGfx = overlay.addComponent(Graphics);
        for (const h of data.holeOffsets) {
            // hole offsets are authored in board-local space (X along board length, Y across width).
            // Draw a deep socket: dark fill + bright rim shadow.
            overlayGfx.fillColor = new Color(40, 24, 12, 255);
            overlayGfx.circle(h.x, h.y, BOLT_RADIUS - 2);
            overlayGfx.fill();
            overlayGfx.lineWidth = 2.5;
            overlayGfx.strokeColor = new Color(64, 38, 20, 220);
            overlayGfx.circle(h.x, h.y, BOLT_RADIUS - 1);
            overlayGfx.stroke();
        }

        // Physics.
        const body = n.addComponent(RigidBody2D);
        body.type = ERigidBody2DType.Dynamic;
        body.linearDamping = data.linearDamp;
        body.angularDamping = data.angularDamp;
        body.gravityScale = 1.0;
        body.allowSleep = false;
        body.enabledContactListener = false;

        const colliders = this._addWoodCapsuleColliders(n, data.collisionWidth, data.collisionHeight);

        // BoardPiece component.
        const board = n.addComponent(BoardPiece);
        board.boardId = data.id;
        board.collisionWidth = data.collisionWidth;
        board.collisionHeight = data.collisionHeight;
        board.holeOffsets = data.holeOffsets.map((h) => new Vec2(h.x, h.y));
        board.renderOrder = data.renderOrder;
        board.rigidBody = body;
        board.collider = colliders[0] ?? null;
        board.shape = 'capsule';
        board.capsuleRadius = this._woodCapsuleRadius(data.collisionWidth, data.collisionHeight);
        board.spriteNode = spriteNode;
        board.overlayNode = overlay;

        // Z order via siblingIndex (higher renderOrder = drawn last = on top).
        // We'll sort after all boards are added.

        this._boards.push(board);
        this._boardById.set(data.id, board);
    }

    private _woodCapsuleRadius(collisionWidth: number, collisionHeight: number): number {
        const insetHeight = Math.max(collisionHeight - WOOD_COLLISION_SKIN, 12);
        return Math.max(6, Math.min(insetHeight * 0.5, collisionWidth * 0.5));
    }

    private _addWoodCapsuleColliders(
        node: Node,
        collisionWidth: number,
        collisionHeight: number
    ): (BoxCollider2D | CircleCollider2D)[] {
        const radius = this._woodCapsuleRadius(collisionWidth, collisionHeight);
        const coreLength = Math.max(collisionWidth - radius * 2, 1);
        const colliders: (BoxCollider2D | CircleCollider2D)[] = [];

        const core = node.addComponent(BoxCollider2D);
        core.size = new Size(coreLength, radius * 2);
        core.offset = new Vec2(0, 0);
        this._applyWoodColliderMaterial(core);
        colliders.push(core);

        // Two circular caps remove the old 90-degree rectangle corners. This
        // still blocks screws like a physical wooden strip, but lets it slide
        // around pegs instead of wedging on a sharp AABB corner.
        const capOffset = coreLength * 0.5;
        for (const x of [-capOffset, capOffset]) {
            const cap = node.addComponent(CircleCollider2D);
            cap.radius = radius;
            cap.offset = new Vec2(x, 0);
            this._applyWoodColliderMaterial(cap);
            colliders.push(cap);
        }

        return colliders;
    }

    private _applyWoodColliderMaterial(collider: BoxCollider2D | CircleCollider2D) {
        collider.friction = WOOD_FRICTION;
        collider.restitution = WOOD_RESTITUTION;
        collider.density = WOOD_DENSITY;
        collider.group = GROUP_BOARD_PINNED;
        collider.apply();
    }

    private _setBoardCollisionGroup(board: BoardPiece, group: number) {
        if (!board.node || !board.node.isValid) return;
        const colliders: (BoxCollider2D | CircleCollider2D)[] = [
            ...board.node.getComponents(BoxCollider2D),
            ...board.node.getComponents(CircleCollider2D),
        ];
        for (const collider of colliders) {
            collider.group = group;
            collider.apply();
        }
    }

    private _sortBoardsByRenderOrder() {
        if (!this._boardsRoot) return;
        const ordered = this._boards
            .map((board, index) => ({ board, index }))
            .sort((a, b) => {
                const byOrder = a.board.renderOrder - b.board.renderOrder;
                return byOrder !== 0 ? byOrder : a.index - b.index;
            });
        for (let i = 0; i < ordered.length; i++) {
            ordered[i].board.node.setSiblingIndex(i);
        }
    }

    // ──────────────────────────────────────────────────────────────────────
    // Click handling - mirrors Godot _on_anchor_pressed
    // ──────────────────────────────────────────────────────────────────────
    private _onAnchorPressed(anchor: AnchorPoint) {
        if (this._levelComplete) return;

        if (!this._selectedAnchor) {
            if (!anchor.hasBolt()) {
                this._setInstruction('先选一颗有螺丝的锚点。');
                return;
            }
            this._selectedAnchor = anchor;
            anchor.setSelected(true);
            this._setInstruction('已选中螺丝，点击一个空位把它放过去。');
            return;
        }

        if (anchor === this._selectedAnchor) {
            this._clearSelection();
            this._setInstruction(this._currentInstruction);
            return;
        }

        if (anchor.hasBolt()) {
            this._selectedAnchor.setSelected(false);
            this._selectedAnchor = anchor;
            anchor.setSelected(true);
            this._setInstruction('已切换螺丝，选择一个空位继续。');
            return;
        }

        if (this._isAnchorBlocked(anchor)) {
            this._setInstruction('这个空位被木条的实体部分挡住了。');
            return;
        }

        this._moveSelectedBolt(anchor);
    }

    private _moveSelectedBolt(target: AnchorPoint) {
        const source = this._selectedAnchor!;
        const detached = this._detachAnchor(source);
        source.setBoltPresent(false);
        source.setSelected(false);
        target.setBoltPresent(true);
        this._selectedAnchor = null;

        const attached = this._attachAllPossibleBoards(target);
        this._refreshAnchorCoverState();

        let releasedCount = 0;
        let partial = 0;
        for (const board of detached) {
            if (!board.isValid) continue;
            if (this._isBoardAttachedToAnchor(board, target)) continue;
            this._reattachBoardToOccupiedAnchors(board);
            const supportCount = this._getBoardSupportCount(board);
            if (supportCount > 0) {
                partial++;
                this._wakePartiallyReleasedPiece(board);
            } else {
                releasedCount++;
                this._wakeFullyReleasedPiece(board);
            }
        }

        if (releasedCount > 0) {
            this._setInstruction(releasedCount > 1
                ? '共享螺丝被挪开了，多块木条都松开了！'
                : '木条松开了，等它掉出区域。');
            return;
        }
        if (partial > 0) {
            this._setInstruction(detached.length > 1
                ? '共享螺丝同时固定多块木条，先处理剩下的支撑。'
                : '木条还挂着，继续拆下一颗支撑螺丝。');
            return;
        }
        if (attached.length > 0) {
            this._setInstruction(attached.length > 1
                ? '螺丝穿过了重叠孔位，同时固定了多块木条。'
                : '螺丝移动成功。');
            return;
        }
        this._setInstruction('停车位腾出来了，继续拆剩下的螺丝。');
    }

    private _wakePartiallyReleasedPiece(board: BoardPiece) {
        const rb = board.rigidBody;
        if (!rb) return;
        // A piece with remaining screws must stay pinned by those screws. Do
        // not apply a center linear impulse here: for vertical 3-hole strips it
        // can pull against the middle hinge and look like the second screw did
        // not hold. Only wake/settle it and, in the single-lower-pivot case,
        // add a tiny angular-only nudge so it may start rotating around the
        // still-attached screw without translating away from it.
        rb.wakeUp();
        this._setBoardCollisionGroup(board, GROUP_BOARD_PINNED);
        this._clampPartiallySupportedVelocity(board);

        if (this._isNearVerticalWood(board) && this._hasSingleLowerSupport(board)) {
            this._applyAnchoredVerticalPivotNudge(board);
        }
    }

    private _wakeFullyReleasedPiece(board: BoardPiece) {
        const rb = board.rigidBody;
        if (!rb) return;
        this._trackReleasedPiece(board);
        rb.wakeUp();
        if (board.shape !== 'circle') {
            if (this._isNearVerticalWood(board)) {
                this._applyVerticalToppleKick(board, 0.9);
                return;
            }
            const releaseSign = board.node.position.x < 0 ? -1 : 1;
            rb.applyLinearImpulseToCenter(new Vec2(releaseSign * 0.025, -0.055), true);
            rb.applyAngularImpulse(releaseSign * 0.006, true);
            return;
        }

        // Circular pads use a real CircleCollider2D; once no screw supports
        // remain, add a tangential impulse + angular velocity so the visible
        // grain rolls instead of sliding/falling like a rectangular board.
        const rollSign = board.node.position.x < 0 ? -1 : 1;
        rb.applyLinearImpulseToCenter(new Vec2(rollSign * 0.10, -0.04), true);
        rb.applyAngularImpulse(-rollSign * 0.018, true);
        rb.angularVelocity = -rollSign * Math.max(Math.abs(rb.angularVelocity), 1.8);
    }

    private _trackReleasedPiece(board: BoardPiece) {
        this._setBoardCollisionGroup(board, GROUP_BOARD_RELEASED);
        this._releasedAges.set(board, 0);
        this._releasedStallAges.set(board, 0);
        this._releasedNudgeSigns.set(board, board.node.position.x < 0 ? -1 : 1);
    }

    private _untrackReleasedPiece(board: BoardPiece) {
        this._releasedAges.delete(board);
        this._releasedStallAges.delete(board);
        this._releasedNudgeSigns.delete(board);
        if (board.isValid && this._getBoardSupportCount(board) > 0) {
            this._setBoardCollisionGroup(board, GROUP_BOARD_PINNED);
        }
    }

    private _assistReleasedPieces(dt: number) {
        if (this._releasedAges.size === 0) return;
        const step = dt > 0 && dt < 0.1 ? dt : 1 / 60;
        for (const board of Array.from(this._releasedAges.keys())) {
            if (!board.isValid || !board.rigidBody) {
                this._untrackReleasedPiece(board);
                continue;
            }
            if (this._getBoardSupportCount(board) > 0) {
                this._untrackReleasedPiece(board);
                continue;
            }

            this._clampReleasedVelocity(board);
            const age = (this._releasedAges.get(board) ?? 0) + step;
            this._releasedAges.set(board, age);
            this._assistNearHorizontalSlide(board, age);
            this._assistNearVerticalFall(board, age);
            if (age < RELEASE_FREE_GRACE) continue;

            const rb = board.rigidBody;
            const velocity = rb.linearVelocity;
            const linearSpeed = Math.hypot(velocity.x, velocity.y);
            const angularSpeed = Math.abs(rb.angularVelocity);
            const stalled = linearSpeed < RELEASE_STALL_LINEAR_SPEED
                && angularSpeed < RELEASE_STALL_ANGULAR_SPEED;

            if (!stalled) {
                this._releasedStallAges.set(board, 0);
                continue;
            }

            const stallAge = (this._releasedStallAges.get(board) ?? 0) + step;
            if (stallAge < RELEASE_STALL_TIME) {
                this._releasedStallAges.set(board, stallAge);
                continue;
            }

            // Last-resort anti-deadlock assist: only unsupported pieces that
            // have already stopped moving receive a tiny shove.
            // This preserves normal puzzle logic while preventing a released
            // wood strip from permanently balancing on screw pegs.
            const sign = this._releasedNudgeSigns.get(board) ?? 1;
            this._releasedStallAges.set(board, 0);
            if (board.shape === 'circle') {
                this._releasedNudgeSigns.set(board, -sign);
                rb.applyLinearImpulseToCenter(new Vec2(sign * 0.045, -0.025), true);
                rb.applyAngularImpulse(-sign * 0.012, true);
                rb.angularVelocity = -sign * Math.max(Math.abs(rb.angularVelocity), 1.2);
            } else if (this._isNearHorizontalWood(board)) {
                // Horizontal strips can balance flat on screw pegs. Prefer a
                // very small sideways shove in the current inertia direction,
                // not an alternating left/right wiggle.
                const slideSign = this._horizontalInertiaSign(board);
                const currentVx = rb.linearVelocity.x;
                const sideImpulse = Math.abs(currentVx) < HORIZONTAL_STALL_MAX_SIDE_SPEED
                    ? slideSign * HORIZONTAL_STALL_SIDE_IMPULSE
                    : 0;
                rb.applyLinearImpulseToCenter(new Vec2(sideImpulse, -HORIZONTAL_STALL_DOWN_IMPULSE), true);
                rb.applyAngularImpulse(slideSign * 0.0015, true);
            } else if (this._isNearVerticalWood(board)) {
                this._applyVerticalToppleKick(board, 1.0);
            } else {
                this._releasedNudgeSigns.set(board, -sign);
                rb.applyLinearImpulseToCenter(new Vec2(sign * 0.045, -0.065), true);
                rb.applyAngularImpulse(sign * 0.008, true);
            }
            this._clampReleasedVelocity(board);
        }
    }

    private _clampReleasedVelocity(board: BoardPiece) {
        const rb = board.rigidBody;
        if (!rb) return;
        const v = rb.linearVelocity;
        const speed = Math.hypot(v.x, v.y);
        if (speed > RELEASE_MAX_LINEAR_SPEED) {
            const scale = RELEASE_MAX_LINEAR_SPEED / speed;
            rb.linearVelocity = new Vec2(v.x * scale, v.y * scale);
        }
        const av = rb.angularVelocity;
        if (Math.abs(av) > RELEASE_MAX_ANGULAR_SPEED) {
            rb.angularVelocity = Math.sign(av) * RELEASE_MAX_ANGULAR_SPEED;
        }
    }

    private _clampPartiallySupportedVelocity(board: BoardPiece) {
        const rb = board.rigidBody;
        if (!rb) return;
        this._releasedAges.delete(board);
        this._releasedStallAges.delete(board);

        const v = rb.linearVelocity;
        const speed = Math.hypot(v.x, v.y);
        if (speed > PARTIAL_MAX_LINEAR_SPEED) {
            const scale = PARTIAL_MAX_LINEAR_SPEED / speed;
            rb.linearVelocity = new Vec2(v.x * scale, v.y * scale);
        }
        const av = rb.angularVelocity;
        if (Math.abs(av) > PARTIAL_MAX_ANGULAR_SPEED) {
            rb.angularVelocity = Math.sign(av) * PARTIAL_MAX_ANGULAR_SPEED;
        }
    }

    private _assistNearHorizontalSlide(board: BoardPiece, age: number) {
        if (age < HORIZONTAL_SLIDE_ASSIST_DELAY) return;
        if (!this._isNearHorizontalWood(board) || !board.rigidBody) return;

        const rb = board.rigidBody;
        const velocity = rb.linearVelocity;
        // Once it is already falling clearly, normal gravity should own the
        // motion. The assist is only for flat strips balancing on pegs.
        if (velocity.y < -90) return;

        const sign = this._horizontalInertiaSign(board);
        const speedAlongSlide = velocity.x * sign;
        if (speedAlongSlide < HORIZONTAL_SLIDE_MAX_SPEED) {
            rb.applyLinearImpulseToCenter(new Vec2(sign * HORIZONTAL_SLIDE_IMPULSE, -0.001), true);
        }

        // Keep a tiny visible slide so static peg contacts do not swallow every
        // impulse. This is intentionally slow and follows the existing inertia.
        const minSlideSpeed = HORIZONTAL_SLIDE_TARGET_SPEED * 0.6;
        if (speedAlongSlide < minSlideSpeed) {
            rb.linearVelocity = new Vec2(
                sign * minSlideSpeed,
                Math.min(velocity.y, -HORIZONTAL_SLIDE_MIN_DOWN_SPEED)
            );
        }
    }

    private _assistNearVerticalFall(board: BoardPiece, age: number) {
        if (age < VERTICAL_RELEASE_ASSIST_DELAY) return;
        if (!this._isNearVerticalWood(board) || !board.rigidBody) return;

        const rb = board.rigidBody;
        const v = rb.linearVelocity;
        // If it is already moving/rotating meaningfully, let gravity and pegs
        // own the motion. The assist only breaks the artificial upright balance.
        if (Math.abs(rb.angularVelocity) > 0.45 || Math.hypot(v.x, v.y) > 80) return;

        this._applyVerticalToppleKick(board, 0.55);
    }

    private _horizontalInertiaSign(board: BoardPiece): number {
        const vx = board.rigidBody?.linearVelocity.x ?? 0;
        if (Math.abs(vx) > 1.2) {
            const sign = vx > 0 ? 1 : -1;
            this._releasedNudgeSigns.set(board, sign);
            return sign;
        }
        return this._releasedNudgeSigns.get(board) ?? (board.node.position.x < 0 ? -1 : 1);
    }

    private _isNearHorizontalWood(board: BoardPiece): boolean {
        if (board.shape === 'circle') return false;
        const angle = board.node.eulerAngles.z;
        const normalized = ((angle % 180) + 180) % 180;
        const distanceToHorizontal = Math.min(normalized, 180 - normalized);
        return distanceToHorizontal <= HORIZONTAL_STALL_ANGLE_DEG;
    }

    private _isNearVerticalWood(board: BoardPiece): boolean {
        if (board.shape === 'circle') return false;
        const angle = board.node.eulerAngles.z;
        const normalized = ((angle % 180) + 180) % 180;
        return Math.abs(normalized - 90) <= VERTICAL_FALL_ANGLE_DEG;
    }

    private _hasSingleLowerSupport(board: BoardPiece): boolean {
        const supports = this._getBoardSupportAnchors(board);
        if (supports.length !== 1) return false;
        // Cocos Y grows upward. Only a single lower pivot needs a tiny nudge to
        // avoid the artificial perfectly-upright zero-torque state. Never
        // auto-detach multiple remaining screws: those are still real supports.
        return supports[0].node.position.y < board.node.position.y - 2;
    }

    private _applyAnchoredVerticalPivotNudge(board: BoardPiece) {
        const rb = board.rigidBody;
        if (!rb) return;
        rb.wakeUp();
        rb.applyAngularImpulse(
            this._toppleSign(board) * VERTICAL_ANCHORED_PIVOT_ANGULAR_IMPULSE,
            true
        );
        this._clampPartiallySupportedVelocity(board);
    }

    private _applyVerticalToppleKick(board: BoardPiece, scale: number) {
        const rb = board.rigidBody;
        if (!rb) return;
        const sign = this._toppleSign(board);
        rb.wakeUp();
        rb.applyLinearImpulseToCenter(new Vec2(
            sign * VERTICAL_PIVOT_SIDE_IMPULSE * scale,
            -0.018 * scale
        ), true);
        rb.applyAngularImpulse(sign * VERTICAL_PIVOT_ANGULAR_IMPULSE * scale, true);

        // Ensure the kick is visible but still slow; otherwise Box2D can absorb
        // the tiny impulse in stacked screw contacts and leave the strip upright.
        const minAngular = VERTICAL_MIN_TOPPLE_SPEED * scale;
        if (Math.abs(rb.angularVelocity) < minAngular) {
            rb.angularVelocity = sign * minAngular;
        }
        const v = rb.linearVelocity;
        const minVx = 2.4 * scale;
        if (Math.abs(v.x) < minVx) {
            rb.linearVelocity = new Vec2(sign * minVx, Math.min(v.y, -0.35 * scale));
        }
    }

    private _getBoardSupportAnchors(board: BoardPiece): AnchorPoint[] {
        const anchors: AnchorPoint[] = [];
        for (const [anchor, boards] of this._anchorBoardLinks.entries()) {
            if (boards.indexOf(board) >= 0) anchors.push(anchor);
        }
        return anchors;
    }

    private _toppleSign(board: BoardPiece): number {
        const rb = board.rigidBody;
        const vx = rb?.linearVelocity.x ?? 0;
        if (Math.abs(vx) > 0.6) {
            const sign = vx > 0 ? 1 : -1;
            this._releasedNudgeSigns.set(board, sign);
            return sign;
        }
        const av = rb?.angularVelocity ?? 0;
        if (Math.abs(av) > 0.05) {
            const sign = av > 0 ? 1 : -1;
            this._releasedNudgeSigns.set(board, sign);
            return sign;
        }
        return this._releasedNudgeSigns.get(board) ?? (board.node.position.x < 0 ? 1 : -1);
    }

    // ──────────────────────────────────────────────────────────────────────
    // Attach / detach
    // ──────────────────────────────────────────────────────────────────────
    private _attachBoardIfPossible(board: BoardPiece, anchor: AnchorPoint): boolean {
        if (!board.isValid) return false;
        if (!anchor.hasBolt()) return false;
        const aw = anchor.node.worldPosition;
        if (!board.hasAlignedHoleAt(aw.x, aw.y)) return false;
        if (this._isBoardAttachedToAnchor(board, anchor)) return false;
        if (!anchor.supportBody || !board.rigidBody) return false;

        // HingeJoint2D must live on the same node as the dynamic RigidBody2D.
        const joint = board.node.addComponent(HingeJoint2D);
        if (!joint) {
            console.warn(`[LevelController] Failed to add HingeJoint2D to board ${board.boardId}`);
            return false;
        }
        const localHole = this._closestHoleLocal(board, aw.x, aw.y);
        joint.anchor = new Vec2(localHole.x, localHole.y);
        joint.connectedAnchor = new Vec2(0, 0);
        joint.connectedBody = anchor.supportBody;
        joint.collideConnected = false;
        // Required for Box2D backend: rebuilds the underlying joint with the values
        // we set. Without this, the joint was created with connectedBody=null and
        // never holds the board, so it falls instantly.
        joint.apply();

        let boards = this._anchorBoardLinks.get(anchor);
        if (!boards) { boards = []; this._anchorBoardLinks.set(anchor, boards); }
        boards.push(board);

        let joints = this._anchorJointLinks.get(anchor);
        if (!joints) { joints = []; this._anchorJointLinks.set(anchor, joints); }
        joints.push(joint);

        this._untrackReleasedPiece(board);
        return true;
    }

    private _closestHoleLocal(board: BoardPiece, wx: number, wy: number): Vec2 {
        const wp = board.node.worldPosition;
        const angleRad = (board.node.eulerAngles.z * Math.PI) / 180;
        const dx = wx - wp.x;
        const dy = wy - wp.y;
        const cos = Math.cos(-angleRad);
        const sin = Math.sin(-angleRad);
        const lx = dx * cos - dy * sin;
        const ly = dx * sin + dy * cos;
        let best: Vec2 = board.holeOffsets[0];
        let bestDist = Number.MAX_VALUE;
        for (const h of board.holeOffsets) {
            const d = (h.x - lx) ** 2 + (h.y - ly) ** 2;
            if (d < bestDist) { bestDist = d; best = h; }
        }
        return best;
    }

    private _attachAllPossibleBoards(anchor: AnchorPoint): BoardPiece[] {
        const attached: BoardPiece[] = [];
        for (const board of this._boards) {
            if (this._attachBoardIfPossible(board, anchor)) attached.push(board);
        }
        return attached;
    }

    private _reattachBoardToOccupiedAnchors(board: BoardPiece): number {
        let attached = 0;
        for (const anchor of this._anchors) {
            if (!anchor.hasBolt()) continue;
            if (this._attachBoardIfPossible(board, anchor)) attached++;
        }
        return attached;
    }

    private _detachAnchor(anchor: AnchorPoint): BoardPiece[] {
        const boards = (this._anchorBoardLinks.get(anchor) ?? []).slice();
        for (const board of boards) {
            this._detachBoardFromAnchor(anchor, board);
        }
        return boards;
    }

    private _detachBoardFromAnchor(anchor: AnchorPoint, board: BoardPiece) {
        const boards = this._anchorBoardLinks.get(anchor);
        if (!boards) return;
        const idx = boards.indexOf(board);
        if (idx < 0) return;

        const joints = this._anchorJointLinks.get(anchor);
        let joint: HingeJoint2D | undefined;
        if (joints && idx < joints.length) {
            joint = joints[idx];
            joints.splice(idx, 1);
        }
        boards.splice(idx, 1);
        // Destroying just the joint component (not the board node) breaks the link.
        if (joint && joint.node && joint.node.isValid) {
            joint.destroy();
        }
        if (boards.length === 0) {
            this._anchorBoardLinks.delete(anchor);
            this._anchorJointLinks.delete(anchor);
        }
    }

    private _isBoardAttachedToAnchor(board: BoardPiece, anchor: AnchorPoint): boolean {
        const boards = this._anchorBoardLinks.get(anchor);
        return !!boards && boards.indexOf(board) >= 0;
    }

    private _getBoardSupportCount(board: BoardPiece): number {
        let count = 0;
        for (const boards of this._anchorBoardLinks.values()) {
            for (const b of boards) {
                if (b === board) count++;
            }
        }
        return count;
    }

    // ──────────────────────────────────────────────────────────────────────
    // Misc state
    // ──────────────────────────────────────────────────────────────────────
    private _isAnchorBlocked(anchor: AnchorPoint): boolean {
        const aw = anchor.node.worldPosition;
        for (const board of this._boards) {
            if (!board.isValid) continue;
            if (board.shape === 'circle') {
                if (board.blocksAnchorCircle(
                    aw.x,
                    aw.y,
                    CIRCLE_PAD_INSERT_BLOCK_RADIUS,
                    CIRCLE_PAD_INSERT_SOLID_INSET,
                    CIRCLE_PAD_INSERT_HOLE_TOLERANCE
                )) return true;
                continue;
            }
            if (board.blocksAnchorCircle(
                aw.x,
                aw.y,
                ANCHOR_INSERT_BLOCK_RADIUS,
                0,
                ANCHOR_INSERT_HOLE_TOLERANCE
            )) return true;
        }
        return false;
    }

    private _refreshAnchorCoverState() {
        for (const anchor of this._anchors) {
            anchor.setCoveredByBoard(this._isAnchorBlocked(anchor));
        }
    }

    private _checkBoardsOutOfBounds() {
        const minX = g2c(PLAY_ZONE.left - EXIT_MARGIN_X, 0).x;
        const maxX = g2c(PLAY_ZONE.right + EXIT_MARGIN_X, 0).x;
        const minY = g2c(0, PLAY_ZONE.bottom + EXIT_MARGIN_Y).y;
        const maxY = g2c(0, PLAY_ZONE.top - EXIT_MARGIN_Y).y;

        const exited: BoardPiece[] = [];
        for (const board of this._boards) {
            if (!board.isValid) continue;

            // A board that is still pinned by any screw is not "cleared" even if
            // its visible body swings beyond the background. Removing it here
            // also removed the remaining bolt, which created false progress and
            // broken puzzle states in dense reference levels.
            if (this._getBoardSupportCount(board) > 0) continue;

            const radius = (board.shape === 'circle'
                ? board.circleRadius
                : Math.hypot(board.collisionWidth, board.collisionHeight) * 0.5
            ) + EXIT_BOUNDS_EXTRA_RADIUS;

            // Compare against the board's whole bounding circle, not just its
            // center. Long strips often have their center outside while one end
            // is still visibly inside the play/background area.
            const lp = board.node.position;
            const fullyOutside = lp.x + radius < minX
                || lp.x - radius > maxX
                || lp.y + radius < minY
                || lp.y - radius > maxY;
            if (fullyOutside) {
                exited.push(board);
            }
        }
        for (const board of exited) {
            this._onBoardExited(board);
        }
    }

    private _onBoardExited(board: BoardPiece) {
        if (board.hasExited) return;
        board.markExited();
        this._untrackReleasedPiece(board);
        this._detachAllBoardAnchors(board, true);
        const idx = this._boards.indexOf(board);
        if (idx >= 0) this._boards.splice(idx, 1);
        this._boardById.delete(board.boardId);
        this._boardsExited++;
        this._updateHud();
        this._refreshAnchorCoverState();

        if (this._boardsExited >= this._boardsTotal) {
            this._levelComplete = true;
            if (this._completeOverlay) this._completeOverlay.active = true;
            this._setInstruction('所有木条都已离场！');
        } else {
            this._setInstruction('有木条离场了，继续清空剩下的。');
        }

        if (board.node && board.node.isValid) board.node.destroy();
    }

    private _detachAllBoardAnchors(board: BoardPiece, clearBolts: boolean) {
        const anchorsToClear: AnchorPoint[] = [];
        for (const [anchor, boards] of this._anchorBoardLinks.entries()) {
            if (boards.indexOf(board) >= 0) anchorsToClear.push(anchor);
        }
        for (const anchor of anchorsToClear) {
            this._detachBoardFromAnchor(anchor, board);
            if (clearBolts && !(this._anchorBoardLinks.get(anchor)?.length)) {
                anchor.setBoltPresent(false);
            }
        }
    }

    private _clearSelection() {
        if (this._selectedAnchor) {
            this._selectedAnchor.setSelected(false);
            this._selectedAnchor = null;
        }
    }

    private _setInstruction(text: string) {
        if (this._instructionLabel) this._instructionLabel.string = text;
    }

    private _updateHud() {
        if (this._boardsOutLabel) {
            this._boardsOutLabel.string = `木条出界：${this._boardsExited} / ${this._boardsTotal}`;
        }
    }

    private _restartLevel() {
        this._loadLevel(this._currentIndex);
    }

    private _goToNextLevel() {
        if (this._currentIndex < this.levels.length - 1) {
            this._loadLevel(this._currentIndex + 1);
        }
    }

    private _onKeyDown(event: EventKeyboard) {
        // Temporary development shortcuts: press 4/5/6 to jump straight to the
        // matching reference recreation levels. Safe to delete with this method,
        // the TEMP_JUMP_LEVEL_* constants, and the input on/off lines.
        if (event.keyCode === KeyCode.DIGIT_4 || event.keyCode === KeyCode.NUM_4) {
            this._jumpToLevelByTitle(TEMP_JUMP_LEVEL_4_TITLE);
            return;
        }
        if (event.keyCode === KeyCode.DIGIT_5 || event.keyCode === KeyCode.NUM_5) {
            this._jumpToLevelByTitle(TEMP_JUMP_LEVEL_5_TITLE);
            return;
        }
        if (event.keyCode === KeyCode.DIGIT_6 || event.keyCode === KeyCode.NUM_6) {
            this._jumpToLevelByTitle(TEMP_JUMP_LEVEL_6_TITLE);
        }
    }

    private _jumpToLevelByTitle(title: string) {
        let index = this.levels.findIndex(level => level.title === title);
        if (index < 0 && title.startsWith('困难第')) {
            this.setDifficulty('hard');
            index = this.levels.findIndex(level => level.title === title);
        }
        if (index < 0 || !this._root || !this._anchorsRoot || !this._boardsRoot) return;
        this._loadLevel(index);
    }

    // ──────────────────────────────────────────────────────────────────────
    // GameInspector hook — read-only state for GUI-agent monitoring/reward.
    // ──────────────────────────────────────────────────────────────────────
    private _inspectorProvider: InspectorProvider = {
        snapshot: () => {
            const anchors = this._anchors.map(a => {
                const wp = a.node.worldPosition;
                const { x, y } = c2g(wp.x, wp.y);
                const hasBolt = a.hasBolt();
                const coveredByBoard = a.isCovered();
                return {
                    id: a.anchorId,
                    x, y,
                    hasBolt,
                    coveredByBoard,
                    insertable: !hasBolt && !coveredByBoard,
                };
            });
            const boards = this._boards.map(b => {
                const wp = b.node.worldPosition;
                const { x, y } = c2g(wp.x, wp.y);
                return {
                    id: b.boardId,
                    x, y,
                    angleDeg: c2gAngle(b.node.eulerAngles.z),
                    holes: b.holeOffsets.length,
                    exited: !b.isValid,
                };
            });
            return {
                difficulty: this.levelDifficulty,
                level: this._currentIndex,
                levelTitle: this.levels[this._currentIndex]?.title ?? '',
                complete: this._levelComplete,
                boardsTotal: this._boardsTotal,
                boardsExited: this._boardsExited,
                selectedAnchorId: this._selectedAnchor?.anchorId ?? null,
                anchors,
                boards,
            };
        },

        outcomeHash: () => {
            // Outcome-affecting fields only: level index, completion, exit count,
            // per-anchor bolt occupancy, per-board liveness. Position drift from
            // a perpetually-swinging board does NOT enter the hash, so the
            // inspector reports outcome_stable in bounded time.
            const parts: string[] = [
                String(this._currentIndex),
                this._levelComplete ? '1' : '0',
                String(this._boardsExited),
            ];
            for (const a of this._anchors) parts.push(a.anchorId, a.hasBolt() ? '1' : '0', a.isCovered() ? 'c' : 'o');
            for (const b of this._boards) parts.push(b.boardId, b.isValid ? '1' : '0');
            return parts.join(',');
        },

        physicsStats: (): PhysicsStats => {
            let maxV = 0;
            let moving = 0;
            for (const b of this._boards) {
                if (!b.isValid) continue;
                const rb = b.rigidBody;
                if (!rb) continue;
                const v = rb.linearVelocity;
                const lin = Math.hypot(v.x, v.y);
                if (lin > maxV) maxV = lin;
                if (lin > 1.0 || Math.abs(rb.angularVelocity) > 0.05) moving++;
            }
            return { quiet: moving === 0, maxLinearVelocity: maxV, movingBodies: moving };
        },
    };
}
