/** World layout (GAME_BIBLE §5). 1 unit = 1 m, Y up, north = −Z, east = +X. */
export const WORLD_SEED = 1899;

export const WORLD = Object.freeze({
  seed: WORLD_SEED, size: 2048, half: 1024, wall: 1000, waterLevel: 2, maxHeight: 260, snowLine: 180,
  /** New game starts at dawn where the Fort Granger road enters the map. */
  start: { x: 975, z: -80, hour: 6 + 10 / 60 },
  locations: {
    copperbell: { name: 'Copperbell', x: 40, z: 60, radius: 120, type: 'town' },
    ranch: { name: 'Rourke Ranch', x: -420, z: -160, radius: 60, type: 'home' },
    blackstoneEstate: { name: 'Blackstone Estate', x: 620, z: 180, radius: 70, type: 'estate' },
    saltmesaPost: { name: 'Saltmesa Trading Post', x: -560, z: 640, radius: 60, type: 'outpost' },
    cinderHideout: { name: 'Cinder Boys hideout', x: -820, z: 860, radius: 50, type: 'hideout' },
    lumberCamp: { name: 'Greywind Lumber Camp', x: 320, z: -720, radius: 70, type: 'camp', padY: 157.5 }, // padY: Part 26b, level with Falkenrath
    hangingOak: { name: 'Hanging Oak', x: -150, z: 380, radius: 15, type: 'landmark' },
    oldMission: { name: 'Old Mission ruins', x: 480, z: 620, radius: 30, type: 'landmark' },
    stoneArch: { name: 'Stone Arch', x: -700, z: 420, radius: 25, type: 'landmark' },
    mirrorLake: { name: 'Mirror Lake', x: -260, z: -560, radius: 70, type: 'lake' },
    fortGrangerRoad: { name: 'Fort Granger road', x: 1000, z: -80, radius: 20, type: 'edge' },
    // Added in Part 18: the railroad's towns and stations, a mine and three homesteads
    ironhornJunction: { name: 'Ironhorn Junction', x: 118, z: 420, radius: 70, type: 'town' },
    copperbellDepot: { name: 'Copperbell Depot', x: 150, z: 190, radius: 30, type: 'station' },
    saltmesaHalt: { name: 'Saltmesa Halt', x: -425, z: 650, radius: 30, type: 'station' },
    copperGulchMine: { name: 'Copper Gulch Mine', x: 470, z: 430, radius: 45, type: 'mine' },
    mccallHomestead: { name: 'McCall homestead', x: -330, z: 240, radius: 35, type: 'homestead' },
    ortegaHomestead: { name: 'Ortega homestead', x: -640, z: 300, radius: 35, type: 'homestead' },
    vossHomestead: { name: 'Voss homestead', x: 340, z: -160, radius: 35, type: 'homestead' },
    // Added in Part 26b: the castle town above the great falls
    castleTown: { name: 'Falkenrath', x: 270, z: -660, radius: 50, type: 'town', padY: 157 },
    castle: { name: 'Falkenrath Castle', x: 203, z: -650, radius: 30, type: 'castle' }, // after the town: its pad is the crag's flat top
    falconLookout: { name: "Falcon's Lookout", x: 54, z: -618, radius: 14, type: 'landmark', padY: 157 }, // the far end of the castle's suspension bridge
    // Added in Part 26c: the warm-spring valley north of Mirror Lake and its temple (src/data/jadeHollow.js)
    jadeHollow: { name: 'Jade Hollow', x: -295, z: -805, radius: 70, type: 'temple', padY: 62 },
    // Added in Part 26d: a snowy ledge above the lumber camp where Sigrun Vik plays her bowed lyre (src/world/Bard.js)
    singingStone: { name: 'The Singing Stone', x: 434, z: -828, radius: 12, type: 'landmark', padY: 204.5 },
  },
  /** River control points, north to south; it fades into the salt pan at the last point. */
  river: [[120, -1000], [150, -640], [60, -380], [-10, -120], [-20, 60], [-60, 300], [-200, 560], [-420, 880]],
  waterfall: { x: 150, z: -640 },
  /** Road splines (Catmull-Rom through these points), 6 m wide. Trails are narrower dirt paths. */
  roads: [
    { id: 'fortGranger', from: 'fortGrangerRoad', to: 'copperbell', points: [[1000, -80], [820, -60], [640, -10], [420, 30], [220, 50], [40, 60]] },
    { id: 'ranchRoad', from: 'copperbell', to: 'ranch', bridge: [-16, -30], points: [[40, 60], [10, 10], [-16, -30], [-120, -90], [-280, -150], [-420, -160]] },
    { id: 'estateRoad', from: 'copperbell', to: 'blackstoneEstate', points: [[40, 60], [200, 90], [400, 140], [620, 180]] },
    { id: 'saltmesaRoad', from: 'copperbell', to: 'saltmesaPost', ford: [-76, 330], points: [[40, 60], [10, 200], [-76, 330], [-250, 470], [-420, 580], [-560, 640]] },
    { id: 'hideoutTrail', from: 'saltmesaPost', to: 'cinderHideout', trail: true, points: [[-560, 640], [-650, 740], [-760, 800], [-820, 860]] },
    { id: 'greywindRoad', from: 'copperbell', to: 'lumberCamp', switchbacks: true, points: [[40, 60], [70, -100], [110, -300], [170, -460], [230, -560], [242, -612], [266, -650], [294, -684], [320, -720]] }, // Part 26b: through Falkenrath, past the castle gate
    { id: 'lakeTrail', from: 'ranch', to: 'mirrorLake', trail: true, points: [[-420, -160], [-380, -300], [-300, -440], [-260, -560]] },
    { id: 'hollowTrail', from: 'mirrorLake', to: 'jadeHollow', trail: true, branch: true, points: [[-300, -440], [-328, -478], [-346, -530], [-347, -585], [-333, -635], [-310, -690], [-296, -740], [-291, -772], [-290, -792]] }, // Part 26c: off the lake trail, round the west shore, up into the hollow
    // Added in Part 18
    { id: 'mineRoad', from: 'blackstoneEstate', to: 'copperGulchMine', points: [[620, 180], [585, 260], [540, 340], [494, 402]] },
    { id: 'depotStreet', from: 'ironhornJunction', to: 'ironhornJunction', points: [[146, 421], [104, 422], [62, 423]] },
    { id: 'junctionRoad', from: 'copperbell', to: 'ironhornJunction', points: [[18, 202], [60, 216], [100, 252], [118, 330], [128, 412]] },
    { id: 'homesteadTrail', from: 'ranch', to: 'ortegaHomestead', trail: true, points: [[-420, -160], [-360, -60], [-300, 0], [-320, 140], [-330, 240], [-480, 280], [-640, 300]] },
    { id: 'vossTrail', from: 'copperbell', to: 'vossHomestead', trail: true, points: [[420, 21], [390, -60], [340, -160]] },
  ],
  /**
   * Added in Part 18: the railroad (standard gauge 1.435 m). The main line comes in from the south edge (Fort Granger
   * and the world beyond), stops at Ironhorn Junction and ends in a balloon loop past Copperbell Depot, so trains turn
   * without a turntable; the Saltmesa branch leaves the main line just south of the junction, crosses the river on a
   * trestle, stops at Saltmesa Halt and turns on a second loop out on the salt flat. Carved like roads, 2 % grades.
   */
  railways: [
    { id: 'mainLine', from: 'south', to: 'copperbellDepot', points: [[100, 1030], [100, 880], [105, 760], [118, 640], [140, 530], [160, 455], [160, 340], [155, 260], [150, 175]] },
    { id: 'copperbellLoop', from: 'copperbellDepot', to: 'mainLine', loop: true, points: [[150, 175], [158, 140], [185, 122], [215, 135], [228, 170], [222, 215], [200, 245], [175, 268], [163, 284], [157.6, 300]] },
    { id: 'saltmesaBranch', from: 'ironhornJunction', to: 'saltmesaHalt', bridge: [-130, 450], points: [[160, 455], [155, 478], [138, 497], [110, 505], [60, 495], [-40, 460], [-135, 455], [-240, 520], [-340, 600], [-450, 662], [-505, 690]] },
    { id: 'saltmesaLoop', from: 'saltmesaHalt', to: 'saltmesaBranch', loop: true, points: [[-505, 690], [-545, 715], [-565, 750], [-550, 785], [-515, 795], [-485, 775], [-476, 740], [-474, 708], [-468, 684], [-455, 664.5]] },
  ],
  /** Added in Part 18: stations (the train stops with the middle of the platform here). */
  stations: [
    { id: 'ironhorn', name: 'Ironhorn Junction', line: 'mainLine', x: 160, z: 405, side: 1 },
    { id: 'copperbell', name: 'Copperbell Depot', line: 'mainLine', x: 152, z: 214, side: 1 },
    { id: 'saltmesa', name: 'Saltmesa Halt', line: 'saltmesaBranch', x: -420, z: 645, side: 1 },
  ],
  /** Bounty regions; terrain.getRegionAt returns the nearest center. */
  regions: {
    copperbell: { name: 'Ashwater Valley', x: 0, z: 0 },
    blackstone: { name: 'Blackstone Hills', x: 620, z: 120 },
    saltmesa: { name: 'Saltmesa', x: -600, z: 650 },
    greywind: { name: 'Greywind Range', x: 180, z: -760 },
  },
});
