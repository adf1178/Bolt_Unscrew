import { LevelData, AnchorData, BoardData, BOLT_DIAMETER, BOARD_WIDTH, boardLen } from './LevelData';

const W = BOARD_WIDTH; // 56

function a(id: string, x: number, y: number, occupied: boolean): AnchorData {
    return { id, x, y, occupied };
}

function b(
    id: string, x: number, y: number, rotDeg: number, texIdx: number,
    cw: number, ch: number, holes: { x: number; y: number }[],
    order: number, linDamp: number, angDamp: number, attached: string[]
): BoardData {
    return {
        id, x, y, rotationDegrees: rotDeg, textureIndex: texIdx,
        collisionWidth: cw, collisionHeight: ch, holeOffsets: holes,
        renderOrder: order, linearDamp: linDamp, angularDamp: angDamp,
        attachedAnchors: attached,
    };
}

export function buildLevels(): LevelData[] {
    const levels: LevelData[] = [];

    // ── 第1关：入门 ──
    levels.push({
        title: '第1关：入门',
        instruction: '点击螺丝选中它，再点空孔洞把螺丝移走，让木条掉落。',
        completeTitle: '第1关通关',
        completeSubtitle: '接下来会有更多螺丝和木条！',
        anchors: [
            a('a1', 270, 420, true),
            a('a2', 400, 230, false),
        ],
        boards: [
            b('b1', 270, 420, 0, 1, boardLen(1), W,
                [{ x: 0, y: 0 }], 1, 0.25, 0.9, ['a1']),
        ],
    });

    // ── 第2关：双螺丝停车位 ──
    levels.push({
        title: '第2关：停车位',
        instruction: '木条有两颗螺丝，先移一颗到空位，再移另一颗。',
        completeTitle: '第2关通关',
        completeSubtitle: '下一关有遮挡关系。',
        anchors: [
            a('a1', 190, 420, true),
            a('a2', 350, 420, true),
            a('p1', 420, 230, false),
        ],
        boards: [
            b('b1', 270, 420, 0, 2, 160 + BOLT_DIAMETER + 28, W,
                [{ x: -80, y: 0 }, { x: 80, y: 0 }], 1, 0.2, 0.4, ['a1', 'a2']),
        ],
    });

    // ── 第3关：先开路 ──
    levels.push({
        title: '第3关：先开路',
        instruction: '上方木条遮住了下方停车位。先把它的螺丝搬走让它掉下来。',
        completeTitle: '第3关通关',
        completeSubtitle: '接下来是多层结构。',
        anchors: [
            a('gate', 200, 260, true),
            a('gate_park', 430, 220, false),
            a('main_park', 270, 260, false),
            a('main_l', 180, 460, true),
            a('main_r', 360, 460, true),
        ],
        boards: [
            b('gate_b', 235, 260, 0, 2, 150, W,
                [{ x: -35, y: 0 }], 3, 0.25, 0.9, ['gate']),
            b('main_b', 270, 460, 0, 4, 180 + BOLT_DIAMETER + 28, W,
                [{ x: -90, y: 0 }, { x: 90, y: 0 }], 1, 0.18, 0.35, ['main_l', 'main_r']),
        ],
    });

    // ── 第4关：纵横交错 ──
    levels.push({
        title: '第4关：纵横交错',
        instruction: '横板压在竖板之上。先拆开横板，才能拆竖板。',
        completeTitle: '第4关通关',
        completeSubtitle: '接下来有共享螺丝。',
        anchors: [
            a('t1', 180, 240, true), a('t2', 360, 240, true),
            a('m1', 180, 440, true), a('m2', 360, 440, true),
            a('b1', 180, 640, true), a('b2', 360, 640, true),
            a('p1', 90, 200, false), a('p2', 450, 200, false),
            a('p3', 270, 740, false),
        ],
        boards: [
            b('h_top', 270, 240, 0, 5, 180 + BOLT_DIAMETER + 28, W,
                [{ x: -90, y: 0 }, { x: 90, y: 0 }], 3, 0.18, 0.35, ['t1', 't2']),
            b('v_l1', 180, 340, 90, 7, 200 + BOLT_DIAMETER + 28, W,
                [{ x: -100, y: 0 }, { x: 100, y: 0 }], 2, 0.2, 0.4, ['t1', 'm1']),
            b('v_r1', 360, 340, 90, 7, 200 + BOLT_DIAMETER + 28, W,
                [{ x: -100, y: 0 }, { x: 100, y: 0 }], 2, 0.2, 0.4, ['t2', 'm2']),
            b('v_l2', 180, 540, 90, 6, 200 + BOLT_DIAMETER + 28, W,
                [{ x: -100, y: 0 }, { x: 100, y: 0 }], 1, 0.2, 0.4, ['m1', 'b1']),
            b('v_r2', 360, 540, 90, 6, 200 + BOLT_DIAMETER + 28, W,
                [{ x: -100, y: 0 }, { x: 100, y: 0 }], 1, 0.2, 0.4, ['m2', 'b2']),
            b('h_bot', 270, 640, 0, 4, 180 + BOLT_DIAMETER + 28, W,
                [{ x: -90, y: 0 }, { x: 90, y: 0 }], 3, 0.18, 0.35, ['b1', 'b2']),
        ],
    });

    // ── 第5关：共享螺丝 ──
    levels.push({
        title: '第5关：共享螺丝',
        instruction: '中间螺丝同时固定两块木条。先拆独立螺丝，最后移走共享螺丝。',
        completeTitle: '第5关通关',
        completeSubtitle: '接下来更复杂。',
        anchors: [
            a('left', 150, 430, true), a('shared', 270, 430, true),
            a('right', 390, 430, true),
            a('p1', 90, 230, false), a('p2', 270, 230, false),
            a('p3', 450, 230, false), a('p4', 270, 640, false),
        ],
        boards: [
            b('left_b', 210, 430, 0, 2, 120 + BOLT_DIAMETER + 28, W,
                [{ x: -60, y: 0 }, { x: 60, y: 0 }], 1, 0.22, 0.42, ['left', 'shared']),
            b('right_b', 330, 430, 0, 2, 120 + BOLT_DIAMETER + 28, W,
                [{ x: -60, y: 0 }, { x: 60, y: 0 }], 2, 0.2, 0.36, ['shared', 'right']),
        ],
    });

    // ── 第6关：梯田 ──
    levels.push({
        title: '第6关：梯田',
        instruction: '三层水平木条错位堆叠，逐层拆除。',
        completeTitle: '第6关通关',
        completeSubtitle: '接下来上更复杂的层叠。',
        anchors: [
            a('t1', 180, 240, true), a('t2', 360, 240, true),
            a('m1', 150, 420, true), a('m2', 390, 420, true),
            a('bb1', 200, 600, true), a('bb2', 340, 600, true),
            a('p1', 90, 340, false), a('p2', 450, 340, false),
            a('p3', 270, 750, false),
        ],
        boards: [
            b('b_top', 270, 240, 0, 4, 180 + BOLT_DIAMETER + 28, W,
                [{ x: -90, y: 0 }, { x: 90, y: 0 }], 3, 0.2, 0.4, ['t1', 't2']),
            b('b_mid', 270, 420, 0, 5, 240 + BOLT_DIAMETER + 28, W,
                [{ x: -120, y: 0 }, { x: 120, y: 0 }], 2, 0.2, 0.4, ['m1', 'm2']),
            b('b_bot', 270, 600, 0, 4, 140 + BOLT_DIAMETER + 28, W,
                [{ x: -70, y: 0 }, { x: 70, y: 0 }], 1, 0.22, 0.4, ['bb1', 'bb2']),
        ],
    });

    // ── 第7关：门型结构 ──
    levels.push({
        title: '第7关：门型结构',
        instruction: '两侧竖板被顶部横板压着。先拆顶板，再拆竖板。',
        completeTitle: '第7关通关',
        completeSubtitle: '最后一关是终极挑战！',
        anchors: [
            a('t1', 150, 220, true), a('t2', 390, 220, true),
            a('m1', 150, 480, true), a('m2', 390, 480, true),
            a('b1', 190, 660, true), a('b2', 350, 660, true),
            a('p_top', 270, 220, false),
            a('p_bl', 90, 400, false), a('p_br', 450, 400, false),
            a('p_bot', 270, 740, false),
        ],
        boards: [
            b('h_top', 270, 220, 0, 5, 240 + BOLT_DIAMETER + 28, W,
                [{ x: -120, y: 0 }, { x: 120, y: 0 }], 3, 0.18, 0.35, ['t1', 't2']),
            b('v_l', 150, 350, 90, 7, 260 + BOLT_DIAMETER + 28, W,
                [{ x: -130, y: 0 }, { x: 130, y: 0 }], 2, 0.2, 0.4, ['t1', 'm1']),
            b('v_r', 390, 350, 90, 7, 260 + BOLT_DIAMETER + 28, W,
                [{ x: -130, y: 0 }, { x: 130, y: 0 }], 2, 0.2, 0.4, ['t2', 'm2']),
            b('h_mid', 270, 480, 0, 6, 240 + BOLT_DIAMETER + 28, W,
                [{ x: -120, y: 0 }, { x: 120, y: 0 }], 1, 0.18, 0.35, ['m1', 'm2']),
            b('h_bot', 270, 660, 0, 4, 160 + BOLT_DIAMETER + 28, W,
                [{ x: -80, y: 0 }, { x: 80, y: 0 }], 1, 0.18, 0.35, ['b1', 'b2']),
        ],
    });

    // ── 第8关：终极挑战 ──
    levels.push({
        title: '第8关：终极挑战',
        instruction: '共享螺丝 + 多层门型结构。仔细规划拆解顺序。',
        completeTitle: '全部通关！',
        completeSubtitle: '恭喜你完成了所有关卡！',
        anchors: [
            a('t1', 150, 200, true), a('t2', 270, 200, true), a('t3', 390, 200, true),
            a('u_l', 150, 380, true), a('u_share', 270, 380, true), a('u_r', 390, 380, true),
            a('d_l', 150, 560, true), a('d_r', 390, 560, true),
            a('bb1', 180, 720, true), a('bb2', 360, 720, true),
            a('p1', 90, 300, false), a('p2', 450, 300, false),
            a('p3', 90, 640, false), a('p4', 450, 640, false),
        ],
        boards: [
            b('h_top', 270, 200, 0, 6, 240 + BOLT_DIAMETER + 28, W,
                [{ x: -120, y: 0 }, { x: 0, y: 0 }, { x: 120, y: 0 }], 4, 0.18, 0.35, ['t1', 't2', 't3']),
            b('v_tl', 150, 290, 90, 3, 180 + BOLT_DIAMETER + 28, W,
                [{ x: -90, y: 0 }, { x: 90, y: 0 }], 3, 0.2, 0.4, ['t1', 'u_l']),
            b('v_tm', 270, 290, 90, 3, 180 + BOLT_DIAMETER + 28, W,
                [{ x: -90, y: 0 }, { x: 90, y: 0 }], 3, 0.2, 0.4, ['t2', 'u_share']),
            b('v_tr', 390, 290, 90, 3, 180 + BOLT_DIAMETER + 28, W,
                [{ x: -90, y: 0 }, { x: 90, y: 0 }], 3, 0.2, 0.4, ['t3', 'u_r']),
            b('m_lshare', 210, 380, 0, 2, 120 + BOLT_DIAMETER + 28, W,
                [{ x: -60, y: 0 }, { x: 60, y: 0 }], 2, 0.22, 0.42, ['u_l', 'u_share']),
            b('m_rshare', 330, 380, 0, 2, 120 + BOLT_DIAMETER + 28, W,
                [{ x: -60, y: 0 }, { x: 60, y: 0 }], 2, 0.22, 0.42, ['u_share', 'u_r']),
            b('v_bl', 150, 470, 90, 4, 180 + BOLT_DIAMETER + 28, W,
                [{ x: -90, y: 0 }, { x: 90, y: 0 }], 1, 0.2, 0.4, ['u_l', 'd_l']),
            b('v_br', 390, 470, 90, 4, 180 + BOLT_DIAMETER + 28, W,
                [{ x: -90, y: 0 }, { x: 90, y: 0 }], 1, 0.2, 0.4, ['u_r', 'd_r']),
            b('h_bot', 270, 720, 0, 5, 180 + BOLT_DIAMETER + 28, W,
                [{ x: -90, y: 0 }, { x: 90, y: 0 }], 1, 0.18, 0.35, ['bb1', 'bb2']),
        ],
    });

    return levels;
}
