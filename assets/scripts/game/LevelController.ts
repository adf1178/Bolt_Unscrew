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
} from '../data/LevelData';
import { buildLevels } from '../data/LevelDefinitions';
import { AnchorPoint } from './AnchorPoint';
import { BoardPiece } from './BoardPiece';
import { g2c, g2cAngle, c2g, c2gAngle } from './CoordHelper';
import { GameInspector, InspectorProvider, PhysicsStats } from './GameInspector';

const { ccclass } = _decorator;

const DEFAULT_INSTRUCTION = '先点有螺丝的锚点，再点空位把它挪走。';
const ANCHOR_MIN_DIST = 70.0;

// Collision groups (categoryBits in Box2D). DEFAULT (1) is reserved by Cocos.
// Mirrors Godot's mask configuration: boards collide ONLY with screws, never
// with other boards. Hinge joints created with collideConnected=false suppress
// collision between a board and its OWN attached screws, but other screws
// (anchors a board isn't joined to) physically block the board's motion —
// that's what lets a screw "hold up" a board it's not the support of.
const GROUP_BOARD = 1 << 1;    // 2
const GROUP_SUPPORT = 1 << 2;  // 4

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

        // Boards collide with screws only (not with other boards); screws
        // collide with boards only. Same-group pairs (board-board, support-
        // support) generate no contacts, so overlapping boards at shared
        // anchors don't fight each other.
        const matrix = PhysicsSystem2D.instance.collisionMatrix as any;
        matrix[GROUP_BOARD] = GROUP_SUPPORT;
        matrix[GROUP_SUPPORT] = GROUP_BOARD;

        this.levels = buildLevels();
        this._validateLevels();
        GameInspector.instance.register('bolt', this._inspectorProvider);
    }

    start() {
        this._buildSceneSkeleton();
        this._loadTextures(() => {
            this._loadLevel(0);
        });
    }

    onDestroy() {
        GameInspector.instance.unregister('bolt');
    }

    update(_dt: number) {
        if (!this._root) return;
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

        // Instruction bottom strip.
        const instr = this._makeLabel(hud, 'InstructionLabel', DEFAULT_INSTRUCTION, 18);
        instr.node.setPosition(g2c(270, 900).x, g2c(270, 900).y, 0);
        instr.horizontalAlign = Label.HorizontalAlign.CENTER;
        instr.getComponent(UITransform)!.setContentSize(500, 80);
        instr.overflow = Label.Overflow.RESIZE_HEIGHT;
        instr.enableWrapText = true;
        this._instructionLabel = instr;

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
            for (let a = 0; a < lv.anchors.length; a++) {
                for (let b = a + 1; b < lv.anchors.length; b++) {
                    const A = lv.anchors[a];
                    const B = lv.anchors[b];
                    const dx = A.x - B.x;
                    const dy = A.y - B.y;
                    const dist = Math.sqrt(dx * dx + dy * dy);
                    if (dist < ANCHOR_MIN_DIST) {
                        console.warn(`Level ${i + 1}: anchors ${A.id} and ${B.id} too close (${dist.toFixed(1)} < ${ANCHOR_MIN_DIST})`);
                    }
                }
            }
        }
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
        for (const bd of lv.boards) {
            this._spawnBoard(bd);
        }

        // After anchors and boards are positioned, attach boards to their anchors.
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
        supportCollider.radius = BOLT_RADIUS;
        supportCollider.group = GROUP_SUPPORT;
        // Solid (non-sensor) so boards that aren't joined to this screw get
        // physically blocked by it — that's how an unjoined screw "holds" a
        // board after one of its own bolts is removed.
        supportCollider.apply();
        anchor.initSupport(supportNode, body, supportCollider);

        this._anchors.push(anchor);
        this._anchorById.set(data.id, anchor);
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

        const collider = n.addComponent(BoxCollider2D);
        collider.size = new Size(data.collisionWidth, data.collisionHeight);
        collider.friction = 0.6;
        collider.restitution = 0.05;
        collider.density = 1.0;
        collider.group = GROUP_BOARD;
        collider.apply();

        // BoardPiece component.
        const board = n.addComponent(BoardPiece);
        board.boardId = data.id;
        board.collisionWidth = data.collisionWidth;
        board.collisionHeight = data.collisionHeight;
        board.holeOffsets = data.holeOffsets.map((h) => new Vec2(h.x, h.y));
        board.renderOrder = data.renderOrder;
        board.rigidBody = body;
        board.collider = collider;
        board.spriteNode = spriteNode;
        board.overlayNode = overlay;

        // Z order via siblingIndex (higher renderOrder = drawn last = on top).
        // We'll sort after all boards are added.

        this._boards.push(board);
        this._boardById.set(data.id, board);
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
            // Wake up the board with a tiny impulse so it falls cleanly.
            if (board.rigidBody) {
                board.rigidBody.applyLinearImpulseToCenter(new Vec2(0, -0.05), true);
            }
            const supportCount = this._getBoardSupportCount(board);
            if (supportCount > 0) partial++;
            else releasedCount++;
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
            if (board.blocksAnchorCircle(aw.x, aw.y, BOLT_RADIUS)) return true;
        }
        return false;
    }

    private _refreshAnchorCoverState() {
        for (const anchor of this._anchors) {
            anchor.setCoveredByBoard(this._isAnchorBlocked(anchor));
        }
    }

    private _checkBoardsOutOfBounds() {
        const minX = g2c(PLAY_ZONE.left - 80, 0).x;
        const maxX = g2c(PLAY_ZONE.right + 80, 0).x;
        const minY = g2c(0, PLAY_ZONE.bottom + 200).y;
        const maxY = g2c(0, PLAY_ZONE.top - 200).y;

        const exited: BoardPiece[] = [];
        for (const board of this._boards) {
            if (!board.isValid) continue;
            const wp = board.node.worldPosition;
            // World position is offset by node.parent positions; we authored everything as
            // children of GameRoot (which lives at this.node center). The bounds we computed
            // use g2c, also relative to GameRoot center, so we compare in local-of-root space.
            // Easiest: compare board's local position inside GameRoot (this._root.
            const lp = board.node.position;
            if (lp.x < minX || lp.x > maxX || lp.y < minY || lp.y > maxY) {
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

    // ──────────────────────────────────────────────────────────────────────
    // GameInspector hook — read-only state for GUI-agent monitoring/reward.
    // ──────────────────────────────────────────────────────────────────────
    private _inspectorProvider: InspectorProvider = {
        snapshot: () => {
            const anchors = this._anchors.map(a => {
                const wp = a.node.worldPosition;
                const { x, y } = c2g(wp.x, wp.y);
                return {
                    id: a.anchorId,
                    x, y,
                    hasBolt: a.hasBolt(),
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
            for (const a of this._anchors) parts.push(a.anchorId, a.hasBolt() ? '1' : '0');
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
