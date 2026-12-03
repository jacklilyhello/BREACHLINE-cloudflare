(() => {
  'use strict';

  const boxes = [];
  function add(kind, x, z, w, d, h, color) {
    boxes.push({ kind, x, z, w, d, h, color });
  }

  // Boundary walls and the two depot service buildings.
  add('wall', 21.5, 0.325, 43, 0.65, 3.65, '#b6b9ab');
  add('wall', 21.5, 42.675, 43, 0.65, 3.65, '#a7aea4');
  add('wall', 0.325, 21.5, 0.65, 41.7, 3.65, '#b7b7a7');
  add('wall', 42.675, 21.5, 0.65, 41.7, 3.65, '#aeb4a7');
  add('building', 5.15, 7, 7, 8, 5.3, '#96a6a0');
  add('building', 37.4, 34.6, 7.4, 8, 4.8, '#b2ad98');

  // Freight stacks line three offset routes across the yard.
  add('container', 14.7, 6.7, 3.7, 9.6, 3.1, '#b56637');
  add('container', 29.7, 9.1, 9.3, 3.45, 3.05, '#627e79');
  add('container', 7, 16.5, 8.6, 3.35, 3.12, '#6d8582');
  add('container', 12.7, 24.9, 3.35, 9.0, 3.12, '#9e6041');
  add('container', 21.1, 20.1, 8.4, 3.4, 3.15, '#bb6b3e');
  add('container', 29.4, 21, 3.35, 7.7, 3.05, '#587879');
  add('container', 6.4, 32.9, 7.8, 3.25, 3.02, '#a4a192');
  add('container', 14.6, 35.2, 3.3, 6.8, 3.1, '#557577');
  add('container', 27.8, 32, 7.75, 3.45, 3.06, '#aa653e');

  // Low loads and barriers break up the open loading apron.
  add('crate', 20.9, 5.15, 2.15, 2, 1.5, '#b09d76');
  add('crate', 37.2, 6.3, 3.1, 3.8, 2.2, '#b29c73');
  add('crate', 4.6, 23.2, 2.5, 2.25, 1.55, '#ac936d');
  add('crate', 18.3, 23.0, 2.75, 2.1, 1.8, '#b49a73');
  add('crate', 38.75, 22.9, 2.75, 3.5, 1.85, '#b3a07d');
  add('crate', 31.0, 38.6, 2.3, 2.55, 1.4, '#a89372');
  add('concrete', 19.9, 12.3, 3.7, 0.95, 1.04, '#aeafa3');
  add('concrete', 35.9, 16.7, 4.05, 0.95, 1.04, '#acae9e');
  add('concrete', 18.6, 30.25, 1.0, 3.55, 1.04, '#abad9d');

  const depot = {
    id: 'depot', theme: 'depot', name: '零号货场', english: 'DEPOT ZERO', biome: '工业区', englishBiome:'Industrial district', chineseKicker:'工业货场',
    kicker: 'INDUSTRIAL YARD', cover: 'depot.webp', plan: 'map.svg', zoneCenter: { x: 23, z: 24 },
    width: 43,
    depth: 43,
    boxes,
    spawn: { x: 21.5, z: 37.8, yaw: 0 },
    spawns: [
      { x: 22.6, z: 27.3 },
      { x: 23.5, z: 14.3 },
      { x: 8.7, z: 22.3 },
      { x: 35.4, z: 26.4 },
      { x: 14.0, z: 15.5 },
      { x: 7.2, z: 38.4 },
      { x: 38.0, z: 12.3 },
      { x: 25.0, z: 4.15 },
      { x: 3.8, z: 12.5 }, { x: 19.7, z: 8.9 }, { x: 33.8, z: 4.2 },
      { x: 29.0, z: 27.5 }, { x: 3.5, z: 27.7 }, { x: 36.2, z: 40.7 }
    ]
  };
  const points = pairs => pairs.map(([x,z]) => ({x,z}));

  function createArena(meta, width, depth, start, center, spawnPoints, features) {
    const arena = {
      ...meta, theme: meta.id, width, depth,
      cover: 'maps/' + meta.id + '.webp',
      plan: 'maps/' + meta.id + '-plan.svg',
      spawn: {x:start[0], z:start[1], yaw:start[2]},
      zoneCenter: {x:center[0], z:center[1]},
      spawns: points(spawnPoints),
      boxes: []
    };
    const put = (kind,x,z,w,d,h,color) => arena.boxes.push({kind,x,z,w,d,h,color});
    const border = .72, wallHeight = 2.9;
    put('wall', width/2, border/2, width, border, wallHeight, meta.edge);
    put('wall', width/2, depth-border/2, width, border, wallHeight, meta.edge);
    put('wall', border/2, depth/2, border, depth-2*border, wallHeight, meta.edge);
    put('wall', width-border/2, depth/2, border, depth-2*border, wallHeight, meta.edge);
    for (const [kind, color, pieces] of features) {
      for (const [x,z,w,d,h] of pieces) put(kind,x,z,w,d,h,color);
    }
    return arena;
  }

  // A mossy research outpost above a winding central forest trail.
  const rainforest = createArena({
    id:'rainforest', name:'翡翠雨林', english:'EMERALD CANOPY', biome:'热带林地', englishBiome:'Tropical forest', chineseKicker:'雨林前哨',
    kicker:'CANOPY OUTPOST', edge:'#566650'
  }, 48,50,[24,45,.10],[25,25],[
    [25,35],[15,43],[5,42],[6,30],[8,19],[4,8.7],[17,6],[27,6],
    [41,6],[40,17],[43,28],[41,44],[32,39],[16,31],[27,17],[18,23]
  ],[
    ['tree','#755d40',[[8,9,1.7,1.6,4.6],[13,13,1.9,1.7,5.3],[22,8,1.6,1.7,4.8],
      [6,22,1.6,1.7,4.7],[18,19,1.8,1.7,5.6],[29,20,1.7,1.8,5.1],[39,12,2,1.7,5.5],
      [43,32,1.8,1.6,4.9],[30,43,1.7,1.8,4.8],[12,39,2,1.9,5.4],[23,38,1.6,1.7,5.2]]],
    ['rock','#738270',[[8,34,6.7,3.8,2.6],[13,27,4.1,5.3,3.0],[8,13,3.5,2.8,1.8],
      [22,13,6.2,3.7,2.9],[34,7,3.2,4.1,2.4],[33.6,26,5.5,3.8,2.8],[36.6,37,3.9,3.7,2.3]]],
    ['hut','#8b7255',[[5.65,4.4,5.9,3.9,3.6],[35.5,14.3,5.1,5.5,3.6]]],
    ['log','#71513c',[[12,18,4,1.3,1.05],[20.2,32.7,1.4,5.4,1.2],[28,30,4.6,1.35,1.2],[41,21.9,4.8,1.3,1.25]]]
  ]);

  // A broken sandstone enclosure opens into a colonnade and two flanking passages.
  const desert = createArena({
    id:'desert', name:'赤沙遗迹', english:'SUNFALL RUINS', biome:'砂岩遗迹', englishBiome:'Sandstone ruins', chineseKicker:'赤色沙丘',
    kicker:'RED DUNE BASIN', edge:'#ae805c'
  }, 54,48,[26,43,.06],[28,24],[
    [24,33],[12,41],[4,37],[7,26],[4,16],[8,5],[21.2,4.5],[33.4,6.0],
    [44,5],[49,15],[48,29],[48,42],[36,39],[21,22],[34,16],[32,29]
  ],[
    ['ruin','#c4956e',[[14,11,13.6,2.5,4.0],[8.4,15.4,2.4,6.3,3.0],
      [16.7,20.8,2.4,8.9,3.8],[10.5,30.9,11.5,2.5,3.2],[25.4,15.5,2.8,7.3,4.1],
      [40,11.1,10.4,2.6,3.5],[44.1,20.3,2.3,9.2,3.9],[35.6,32.6,8.3,2.7,3.0],
      [20,37,6.7,1.9,2.4]]],
    ['pillar','#d0ac86',[[24.2,22.8,2,2.2,4.3],[24.2,27.4,2,2.2,3.7],
      [36.2,21.0,2.3,2.1,4.0],[36.2,25.6,2.3,2.1,2.3],[41.7,38.5,2.4,2.5,3.8],
      [17.7,6.7,2.1,2.3,2.7]]],
    ['rock','#a97958',[[5,22.5,3.7,2.1,1.7],[29.4,6.4,2.7,3.8,1.8],[48,34.5,4.5,2.6,2.2]]],
    ['crate','#957249',[[10.5,35.3,2.4,2.3,1.4],[17.6,27.6,2.8,2.2,1.6],[32,12,2.4,2.1,1.65]]]
  ]);

  // Two fishing-hut clusters, a central boulder ridge and an open coconut grove.
  const island = createArena({
    id:'island', name:'潮汐海岛', english:'TIDELINE CAY', biome:'海岸渔村', englishBiome:'Coastal village', chineseKicker:'潟湖海岸',
    kicker:'LAGOON COAST', edge:'#b5a28b'
  }, 52,48,[24,43,.15],[25,24],[
    [26,35],[14,41],[4,40],[4,28],[4,15],[5,6],[15,7],[28,5],
    [44,6],[47,17],[46,27],[47,41],[37,38],[20,24],[27,16],[12,28]
  ],[
    ['hut','#a38352',[[9.2,11,6.4,4.6,3.7],[18.5,12.5,5.5,4.4,3.3],
      [10.8,33.7,5.8,4.7,3.8],[38.4,31.6,6.8,5.1,3.8],[44,35.8,3.3,3.7,2.6]]],
    ['rock','#797f76',[[12.4,21.9,6.3,3.7,2.55],[21.5,29.5,5.6,4.3,2.9],
      [31.4,21.0,4.9,5.8,3.25],[39.7,13,4.9,3.8,2.6],[31.8,39.9,3.5,2.7,1.9]]],
    ['palm','#8f7554',[[6,20,1.45,1.4,4.6],[7,43,1.4,1.4,4.8],[18.5,37,1.4,1.45,5.0],
      [26,10,1.4,1.45,4.6],[38,5,1.55,1.55,4.9],[35.8,18.1,1.4,1.4,4.6],
      [42,23,1.4,1.5,4.9],[47.7,9,1.45,1.45,4.9],[29,27,1.4,1.4,4.7]]],
    ['crate','#ac8355',[[13.8,17,2.9,2.3,1.4],[17.9,32.5,2.3,2.7,1.55],
      [36.0,26.2,3.2,2.2,1.5],[44.0,20.3,2.9,1.9,1.25]]]
  ]);

  // A glacial pass splits around ice fins, with two log cabins on opposite slopes.
  const snow = createArena({
    id:'snow', name:'霜线雪地', english:'FROSTLINE PASS', biome:'高山雪原', englishBiome:'Alpine snowfield', chineseKicker:'冰川山口',
    kicker:'GLACIER PASS', edge:'#a0b9c0'
  }, 50,54,[26,49,.02],[24,27],[
    [26,39],[15,47],[5,47],[5,34],[6,20],[6,6],[19.1,4.7],[29.7,4.5],[44,5],
    [44,17],[45,30],[44,46],[34,42],[14,32],[19,20],[31,20]
  ],[
    ['ice','#a5c8d6',[[12.5,13.5,5.4,6.5,3.1],[18.4,25.4,4.2,7,3.55],
      [28.0,14.4,6.2,4.2,3.7],[35.5,24.5,4.5,6.0,3.25],[29.5,34.2,5.5,3.8,3.0],
      [10.7,38.5,4.9,3.4,2.5],[37.7,47.3,4.5,3.5,2.8]]],
    ['pine','#6c7f77',[[6,11.6,1.7,1.7,5.6],[16.4,6.0,1.6,1.6,5.1],[22,9.9,1.7,1.7,5.4],
      [9.9,25.5,1.65,1.65,5.6],[6.9,41,1.6,1.6,5.0],[18.5,43,1.6,1.6,5.7],
      [37,7,1.8,1.8,6.1],[43,21,1.65,1.65,5.4],[41.8,37.1,1.7,1.7,5.5]]],
    ['cabin','#8e7869',[[7.6,27.9,6.0,4.1,3.8],[39.4,12.1,6.9,4.85,4.05]]],
    ['rock','#89979d',[[18.6,34.6,3.8,2.6,2.0],[34.6,37.9,3.4,3.7,2.1],
      [27,7.9,2.8,3.2,1.8],[43.4,50.3,3.0,2.3,1.6]]]
  ]);

  window.ARENA_WORLD = depot;
  window.ARENA_WORLDS = {depot, rainforest, desert, island, snow};
})();
