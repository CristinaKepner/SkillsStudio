// Local primitives shared by the scene inspector and the reconstruction agent.
export const whiteboxAssets = [
  ['chair', '椅子', 'furniture', 'box', [.48, .9, .48]],
  ['table', '桌子', 'furniture', 'box', [1.6, .75, .85]],
  ['sofa', '沙发', 'furniture', 'box', [2, .85, .9]],
  ['wall', '墙面', 'architecture', 'box', [4, 3, .15]],
  ['floor', '地面', 'architecture', 'plane', [8, .04, 8]],
  ['column', '立柱', 'architecture', 'cylinder', [.5, 3, .5]],
  ['box', '方块', 'prop', 'box', [1, 1, 1]],
  ['ball', '球体', 'prop', 'sphere', [.4, .4, .4]],
  ['person', '匿名人偶', 'actor', 'person', [.5, 1.72, .36]],
].map(([id, name, category, kind, size]) => ({ id, name, category, kind, size, color: '#d8dee6' }));
