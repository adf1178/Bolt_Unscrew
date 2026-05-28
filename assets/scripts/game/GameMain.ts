import {
    _decorator,
    Component,
    Node,
    Canvas,
    Camera,
    UITransform,
    Color,
    Director,
    director,
    Layers,
    PhysicsSystem2D,
    Button,
    Label,
    Graphics,
    view,
    screen,
    ResolutionPolicy,
} from 'cc';
import { LevelController } from './LevelController';
import { TruckGameController } from './TruckGameController';
import { HomePage } from './HomePage';
import { VIEWPORT_WIDTH, VIEWPORT_HEIGHT } from '../data/LevelData';
import { GameInspector } from './GameInspector';

const { ccclass } = _decorator;

/** 当前展示的子游戏 / 主菜单 */
type View = 'home' | 'bolt' | 'truck';

/**
 * 入口组件：负责挂载主菜单与各子游戏控制器，并在它们之间路由。
 *
 * - 主菜单（HomePage）由代码动态构建，列表展示《螺丝专家》《卡车出库》等
 *   子游戏入口；
 * - 选中入口后销毁主菜单子树，挂上对应的游戏控制器；
 * - 子游戏控制器通过 `onRequestExit` 回调请求返回主菜单。
 */
@ccclass('GameMain')
export class GameMain extends Component {
    private _currentView: View | null = null;
    private _viewRoot: Node | null = null;

    start() {
        GameInspector.instance.install();
        this._showHome();
    }

    /** 销毁当前视图节点及其组件 */
    private _disposeCurrentView() {
        if (this._viewRoot && this._viewRoot.isValid) {
            // 先彻底关闭交互：清掉子树里所有节点的事件监听 + 禁用 Button
            this._stripInputs(this._viewRoot);
            // 立即从父节点上卸下，避免在 destroy 异步执行前还能继续命中事件
            this._viewRoot.active = false;
            this._viewRoot.removeFromParent();
            this._viewRoot.destroy();
        }
        // 兜底：把 this.node 上残留的任何子节点（不该存在的）一并清掉，
        // 防止上一帧 destroy 还未真正生效或有其它地方意外加了节点
        for (const child of this.node.children.slice()) {
            this._stripInputs(child);
            child.active = false;
            child.removeFromParent();
            child.destroy();
        }
        this._viewRoot = null;
        this._currentView = null;
        // 关闭物理（卡车小游戏不需要 Box2D；螺丝游戏会在 onLoad 时自行打开）
        try {
            PhysicsSystem2D.instance.enable = false;
        } catch (_) {
            // 某些平台早期可能尚未初始化，忽略
        }
    }

    /** 递归把子树里所有事件监听 + Button 组件清掉，防止销毁前残余触摸命中 */
    private _stripInputs(n: Node) {
        if (!n || !n.isValid) return;
        n.targetOff(this);
        n.off(Node.EventType.TOUCH_START);
        n.off(Node.EventType.TOUCH_END);
        n.off(Node.EventType.TOUCH_MOVE);
        n.off(Node.EventType.TOUCH_CANCEL);
        const btn = n.getComponent(Button);
        if (btn) btn.interactable = false;
        for (const c of n.children) this._stripInputs(c);
    }

    private _showHome() {
        this._disposeCurrentView();
        const view = new Node('HomeView');
        view.layer = this.node.layer;
        view.parent = this.node;
        view.addComponent(UITransform).setContentSize(VIEWPORT_WIDTH, VIEWPORT_HEIGHT);
        view.setPosition(0, 0, 0);
        const home = view.addComponent(HomePage);
        home.onSelectGame = (id) => this._onSelectGame(id);
        this._viewRoot = view;
        this._currentView = 'home';
        GameInspector.instance.setView('home');
    }

    private _onSelectGame(id: string) {
        if (id === 'bolt') this._showBoltGame();
        else if (id === 'truck') this._showTruckGame();
    }

    private _showBoltGame() {
        this._disposeCurrentView();
        const view = new Node('BoltGameView');
        view.layer = this.node.layer;
        view.parent = this.node;
        view.addComponent(UITransform).setContentSize(VIEWPORT_WIDTH, VIEWPORT_HEIGHT);
        view.setPosition(0, 0, 0);
        const ctrl = view.addComponent(LevelController);
        // LevelController 自带 “重开” 按钮但没有 “返回主菜单”，
        // 我们额外塞一个返回按钮节点放在 view 顶层，避免修改 LevelController 本身。
        this._addBackToMenuButton(view);
        // ctrl 仅引用以避免 unused 警告
        void ctrl;
        this._viewRoot = view;
        this._currentView = 'bolt';
        GameInspector.instance.setView('bolt');
    }

    private _showTruckGame() {
        this._disposeCurrentView();
        const view = new Node('TruckGameView');
        view.layer = this.node.layer;
        view.parent = this.node;
        view.addComponent(UITransform).setContentSize(VIEWPORT_WIDTH, VIEWPORT_HEIGHT);
        view.setPosition(0, 0, 0);
        const ctrl = view.addComponent(TruckGameController);
        ctrl.onRequestExit = () => this._showHome();
        this._viewRoot = view;
        this._currentView = 'truck';
        GameInspector.instance.setView('truck');
    }

    /** 在 BoltGame 视图右下角加一个 “主菜单” 按钮（不修改 LevelController） */
    private _addBackToMenuButton(parent: Node) {
        // 延迟到下一帧再添加，避免 LevelController 的 HUD 把它盖住
        this.scheduleOnce(() => {
            if (!parent || !parent.isValid) return;
            const n = new Node('BackToHomeBtn');
            n.layer = parent.layer;
            n.parent = parent;
            n.addComponent(UITransform).setContentSize(110, 38);
            // 屏幕坐标：右下角附近
            n.setPosition(VIEWPORT_WIDTH / 2 - 80, -VIEWPORT_HEIGHT / 2 + 40, 0);

            const g = n.addComponent(Graphics);
            g.fillColor = new Color(196, 142, 73, 255);
            g.roundRect(-55, -19, 110, 38, 8);
            g.fill();
            g.lineWidth = 2;
            g.strokeColor = new Color(115, 71, 36, 255);
            g.roundRect(-55, -19, 110, 38, 8);
            g.stroke();

            const lblNode = new Node('Lbl');
            lblNode.layer = n.layer;
            lblNode.parent = n;
            lblNode.addComponent(UITransform).setContentSize(110, 38);
            const lbl = lblNode.addComponent(Label);
            lbl.fontSize = 18;
            lbl.lineHeight = 22;
            lbl.string = '主菜单';
            lbl.color = new Color(40, 22, 10, 255);
            lbl.horizontalAlign = Label.HorizontalAlign.CENTER;
            lbl.verticalAlign = Label.VerticalAlign.CENTER;

            n.addComponent(Button);
            n.on(Button.EventType.CLICK, () => this._showHome(), this);
        }, 0);
    }
}

/** 启动场景 bootstrap：构建 Canvas / Camera / GameRoot，并锁定 9:16 设计分辨率 */
function bootstrap() {
    const scene = director.getScene();
    if (!scene) return;

    // 锁定 540×960 (9:16) 设计分辨率：使用 SHOW_ALL 在不同设备屏幕上等比缩放后留黑边，
    // 确保游戏画面始终是竖屏 9:16 比例，不会被拉伸或裁切。
    try {
        view.setDesignResolutionSize(VIEWPORT_WIDTH, VIEWPORT_HEIGHT, ResolutionPolicy.SHOW_ALL);
        // 兼容窗口 resize：监听屏幕尺寸变化重新应用分辨率策略
        screen.on('window-resize', () => {
            view.setDesignResolutionSize(VIEWPORT_WIDTH, VIEWPORT_HEIGHT, ResolutionPolicy.SHOW_ALL);
        }, undefined);
    } catch (_) {
        // 某些早期初始化阶段 view 可能未就绪，忽略
    }

    let canvas: Node | null = scene.getChildByName('Canvas');
    if (!canvas) {
        canvas = new Node('Canvas');
        canvas.layer = Layers.Enum.UI_2D;
        canvas.parent = scene;
        const ui = canvas.addComponent(UITransform);
        ui.setContentSize(VIEWPORT_WIDTH, VIEWPORT_HEIGHT);
        ui.setAnchorPoint(0.5, 0.5);
    }
    if (!canvas.getComponent(UITransform)) {
        canvas.addComponent(UITransform).setContentSize(VIEWPORT_WIDTH, VIEWPORT_HEIGHT);
    }
    if (!canvas.getComponent(Canvas)) {
        canvas.addComponent(Canvas);
    }

    let cameraNode = canvas.getChildByName('Camera');
    if (!cameraNode) {
        cameraNode = new Node('Camera');
        cameraNode.layer = Layers.Enum.UI_2D;
        cameraNode.parent = canvas;
    }
    let camera = cameraNode.getComponent(Camera);
    if (!camera) {
        camera = cameraNode.addComponent(Camera);
        camera.projection = Camera.ProjectionType.ORTHO;
        camera.priority = 1073741824;
        camera.clearFlags = Camera.ClearFlag.SOLID_COLOR;
        camera.clearColor = new Color(82, 56, 36, 255);
        camera.visibility = Layers.Enum.UI_2D;
        camera.orthoHeight = VIEWPORT_HEIGHT / 2;
        camera.near = -1000;
        camera.far = 1000;
        cameraNode.setPosition(0, 0, 1000);
    }
    const canvasComp = canvas.getComponent(Canvas)!;
    (canvasComp as any).cameraComponent = camera;

    let gameRoot = canvas.getChildByName('GameRoot');
    if (!gameRoot) {
        gameRoot = new Node('GameRoot');
        gameRoot.layer = Layers.Enum.UI_2D;
        gameRoot.parent = canvas;
        gameRoot.setPosition(0, 0, 0);
        gameRoot.addComponent(UITransform).setContentSize(VIEWPORT_WIDTH, VIEWPORT_HEIGHT);
    }
    if (!gameRoot.getComponent(GameMain)) {
        gameRoot.addComponent(GameMain);
    }
}

director.on(Director.EVENT_AFTER_SCENE_LAUNCH, () => {
    setTimeout(bootstrap, 0);
});
setTimeout(bootstrap, 0);
