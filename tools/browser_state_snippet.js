(() => {
  const state = window.BoltGame?.getState?.();
  if (!state) {
    console.warn('BoltGame state is not ready yet.');
    return null;
  }

  console.log({
    level: `${state.level_number}/${state.level_count}`,
    title: state.level_title,
    progress: state.progress,
    boards: `${state.boards_exited}/${state.boards_total}`,
    selected_anchor_id: state.selected_anchor_id || null,
    instruction: state.instruction,
  });

  console.table(state.anchors.map((anchor) => ({
    id: anchor.id,
    bolt: anchor.has_bolt,
    blocked: anchor.blocked,
    x: anchor.x,
    y: anchor.y,
  })));

  console.table(state.boards.map((board) => ({
    id: board.id,
    supports: board.support_count,
    anchors: board.attached_anchor_ids.join(','),
    exited: board.has_exited,
    x: Number(board.x.toFixed(1)),
    y: Number(board.y.toFixed(1)),
    rotation: Number(board.rotation.toFixed(3)),
  })));

  return state;
})();
