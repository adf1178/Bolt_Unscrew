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
} from 'cc';
import { LevelController } from './LevelController';
import { VIEWPORT_WIDTH, VIEWPORT_HEIGHT } from '../data/LevelData';

const { ccclass } = _decorator;

/**
 * Bootstrap: ensures the launched scene has a working Canvas + Camera + a
 * GameRoot node carrying LevelController. By doing this in code we don't need
 * the .scene file to reference any custom-script UUIDs, so the project can be
 * opened in a fresh Cocos Creator workspace without manual wiring.
 */
@ccclass('GameMain')
export class GameMain extends Component {
    start() {
        // Ensure the level controller is present on this node.
        if (!this.getComponent(LevelController)) {
            this.addComponent(LevelController);
        }
    }
}

/** Bootstrap that fires on every scene launch and wires up the canvas. */
function bootstrap() {
    const scene = director.getScene();
    if (!scene) return;

    // Find or create the Canvas.
    let canvas: Node | null = scene.getChildByName('Canvas');
    if (!canvas) {
        canvas = new Node('Canvas');
        canvas.layer = Layers.Enum.UI_2D;
        canvas.parent = scene;
        const ui = canvas.addComponent(UITransform);
        ui.setContentSize(VIEWPORT_WIDTH, VIEWPORT_HEIGHT);
        ui.setAnchorPoint(0.5, 0.5);
    }
    // Always ensure UITransform / Canvas / Widget.
    if (!canvas.getComponent(UITransform)) {
        canvas.addComponent(UITransform).setContentSize(VIEWPORT_WIDTH, VIEWPORT_HEIGHT);
    }
    if (!canvas.getComponent(Canvas)) {
        canvas.addComponent(Canvas);
    }

    // Camera (child of Canvas, only renders the UI layer).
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
        camera.priority = 1073741824; // high priority for UI
        camera.clearFlags = Camera.ClearFlag.SOLID_COLOR;
        camera.clearColor = new Color(82, 56, 36, 255);
        camera.visibility = Layers.Enum.UI_2D;
        camera.orthoHeight = VIEWPORT_HEIGHT / 2;
        camera.near = -1000;
        camera.far = 1000;
        cameraNode.setPosition(0, 0, 1000);
    }
    // Make sure Canvas knows about the camera (required for hit testing on touch).
    const canvasComp = canvas.getComponent(Canvas)!;
    (canvasComp as any).cameraComponent = camera;

    // GameRoot - hosts the level + HUD via LevelController.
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

// Listen on every scene launch so the bootstrap re-runs if the scene is reloaded.
director.on(Director.EVENT_AFTER_SCENE_LAUNCH, () => {
    // Defer one frame so the engine finishes initialising the launched scene.
    setTimeout(bootstrap, 0);
});

// Also run once now in case the scene already launched before this module ran.
setTimeout(bootstrap, 0);
