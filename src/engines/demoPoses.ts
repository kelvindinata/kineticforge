// Original 2D coach keyframes. Points: head, shoulders, hips, elbows, hands, knees, feet.
// This is a visual demonstration, not a source of camera scoring thresholds.
type P = [number, number];
type Frame = [P,P,P,P,P,P,P,P,P,P,P];
const stand: Frame = [[60,19],[60,34],[60,68],[44,48],[76,48],[45,66],[75,66],[52,88],[68,88],[50,111],[70,111]];
const tabletop: Frame = [[23,62],[38,65],[79,65],[36,86],[41,86],[35,111],[42,111],[77,107],[83,108],[97,111],[105,111]];
const long: Frame = [[103,65],[90,71],[57,82],[91,91],[92,92],[91,111],[96,111],[37,98],[39,99],[13,111],[17,111]];
const lowLunge: Frame = [[64,32],[64,46],[67,76],[49,55],[81,56],[42,70],[91,70],[39,79],[98,106],[31,111],[113,111]];
const modify = (frame: Frame, points: Partial<Record<number,P>>): Frame => frame.map((p,i)=>points[i]??p) as Frame;
const mirror = (frame: Frame): Frame => frame.map(([x,y])=>[120-x,y] as P) as Frame;
const march = modify(stand,{3:[42,46],5:[32,38],4:[72,49],6:[84,56],7:[32,68],9:[28,94]});
const armsUp = modify(stand,{3:[37,22],4:[83,22],5:[27,7],6:[93,7]});
const squat: Frame = [[46,38],[51,51],[70,78],[34,57],[38,59],[17,59],[24,65],[42,83],[47,83],[49,111],[55,111]];
const fold: Frame = [[27,68],[41,67],[74,64],[33,83],[40,85],[27,98],[35,101],[73,87],[77,89],[74,111],[81,111]];
const heel = modify(stand,{8:[75,87],10:[87,60],4:[78,59],6:[87,62]});
const side = modify(stand,{0:[44,26],1:[45,41],2:[51,77],3:[26,52],4:[73,48],5:[16,61],6:[92,54],7:[29,80],9:[22,111],8:[83,93],10:[109,111]});
const child: Frame = [[30,94],[44,87],[78,83],[26,99],[31,101],[10,109],[16,111],[57,108],[62,110],[92,111],[100,111]];
const seated: Frame = [[62,42],[61,56],[60,94],[44,68],[76,68],[44,83],[76,83],[28,88],[93,88],[56,108],[65,108]];
const armCircleA = modify(stand,{3:[33,35],4:[87,35],5:[13,34],6:[107,34]});
const armCircleB = modify(stand,{3:[39,22],4:[79,22],5:[42,7],6:[76,7]});
const chest = modify(stand,{3:[32,41],4:[88,41],5:[29,23],6:[91,23]});
const calf = modify(lowLunge,{0:[53,23],1:[55,38],2:[70,69],3:[39,42],4:[40,45],5:[22,37],6:[23,41],8:[89,91],10:[110,111]});
const reach = modify(lowLunge,{4:[83,30],6:[83,13]});
const twist = modify(lowLunge,{0:[58,54],1:[67,64],3:[59,86],5:[48,111],4:[72,42],6:[75,19]});
const brace = modify(stand,{3:[40,52],4:[80,52],5:[51,55],6:[69,55]});
const jack = modify(armsUp,{7:[40,87],8:[80,87],9:[26,111],10:[94,111]});
const plank = modify(long,{3:[92,109],4:[96,109],5:[110,111],6:[112,111]});
export const demos: Record<string, { frames: Frame[]; seconds: number }> = {};
function add(ids: string, seconds: number, ...frames: Frame[]) {
  for (const id of ids.split(' ')) demos[id] = { frames, seconds };
}
add('wu_march_jacks cd_hiit_walk high_knees', 1.8, stand,march,stand,mirror(march));
add('wu_leg_swings', 3, stand,modify(stand,{7:[34,64],9:[15,58]}),stand,modify(stand,{7:[37,74],9:[14,88]}));
add('wu_worlds_greatest',5,lowLunge,twist,twist,lowLunge);
add('wu_bw_squat_prep',4,stand,squat,squat);
add('wu_fb_squat_twist',4,stand,squat,stand,modify(armsUp,{4:[70,23],6:[66,8]}));
add('wu_arm_circles', 3,stand,armCircleA,armCircleB,armCircleA);
add('wu_fb_arm_hip',4,armCircleA,armCircleB,armCircleA,modify(armCircleA,{7:[33,76],9:[31,94]}));
add('wu_band_pullapart',3,brace,chest,chest);
add('wu_cat_cow',4,tabletop,modify(tabletop,{0:[34,69],1:[39,57],2:[80,57]}),modify(tabletop,{0:[22,55],1:[39,69],2:[80,65]}));
add('wu_scap_pushup',3,long,modify(long,{0:[104,71],1:[92,77],2:[59,84]}));
add('wu_fb_inchworm',5,stand,fold,long,fold);
add('wu_fb_jump',1.6,stand,jack);
add('wu_hiit_bounce',1.2,stand,modify(stand,{0:[60,15],1:[60,29],2:[60,62],7:[52,84],8:[68,84],9:[50,107],10:[70,107]}));
add('wu_hiit_butt_kicks',1.7,stand,heel,stand,mirror(heel));
add('wu_hiit_lateral lateral_skaters',3,stand,side,stand,mirror(side));
add('wu_hiit_arm_swing',3,armCircleA,modify(stand,{3:[43,41],4:[74,41],5:[81,48],6:[43,49]}),armCircleA);
add('cd_quad cd_hiit_quad_hip',8,stand,heel,heel,heel);
add('cd_hamstring cd_fb_hamstring cd_hiit_fold',8,stand,fold,fold,fold);
add('cd_figure4',8,seated,modify(seated,{7:[35,87],9:[77,81],8:[83,91],10:[67,111]}),modify(seated,{7:[35,87],9:[77,81],8:[83,91],10:[67,111]}));
add('cd_calf_breath cd_hiit_calf',8,lowLunge,calf,calf,calf);
add('cd_chest_door',8,stand,chest,chest,chest);
add('cd_cross_shoulder',8,stand,modify(stand,{3:[43,43],5:[76,42],4:[74,62],6:[59,50]}),modify(stand,{3:[43,43],5:[76,42],4:[74,62],6:[59,50]}));
add('cd_childs_pose cd_fb_child',8,tabletop,child,child,child);
add('cd_neck_breath',8,stand,modify(stand,{0:[49,21]}),modify(stand,{0:[49,21]}),stand,modify(stand,{0:[71,21]}),modify(stand,{0:[71,21]}));
add('cd_fb_hip_flexor',8,lowLunge,reach,reach,reach);
add('cd_fb_breath',6,brace,modify(brace,{0:[60,16],1:[60,31],3:[38,50],4:[82,50]}));
add('triceps',8,stand,modify(stand,{3:[45,42],5:[65,12],4:[73,12],6:[65,35]}),modify(stand,{3:[45,42],5:[65,12],4:[73,12],6:[65,35]}));
add('wrist',8,brace,modify(stand,{3:[40,38],5:[21,30],4:[54,50],6:[25,34]}),modify(stand,{3:[40,38],5:[21,30],4:[54,50],6:[25,34]}));
add('bend',8,stand,modify(armsUp,{0:[43,21],1:[48,36],3:[33,52],5:[36,70],4:[56,17],6:[40,6]}),modify(armsUp,{0:[43,21],1:[48,36],3:[33,52],5:[36,70],4:[56,17],6:[40,6]}));
add('butterfly',8,seated,modify(seated,{7:[26,96],8:[97,96],5:[53,91],6:[68,91]}));
add('side',8,stand,side,side,stand,mirror(side),mirror(side));
add('plank_interval',6,tabletop,plank,plank,plank,plank);
add('pike_pushup',3.4,modify(long,{0:[90,77],1:[80,79],2:[48,45],7:[27,79],8:[31,80]}),modify(long,{0:[96,103],1:[84,89],2:[49,52],3:[69,97],4:[71,100],7:[28,81],8:[33,82]}));
add('towel_row',3.3,modify(stand,{0:[82,29],1:[77,43],2:[62,76],3:[61,46],4:[58,49],5:[41,45],6:[38,47]}),modify(stand,{0:[68,20],1:[65,35],2:[57,71],3:[73,54],4:[69,54],5:[45,43],6:[42,45]}));
add('mountain_climbers',1.7,long,modify(long,{7:[72,90],9:[50,109]}),long,modify(long,{8:[73,88],10:[51,109]}));
add('burpees',4.5,stand,squat,long,squat,armsUp);
add('shadow_boxing',2.2,brace,modify(brace,{3:[44,39],5:[24,37]}),brace,modify(brace,{4:[78,40],6:[100,38]}));
// CC0 mobility routine fallbacks (shown when offline before video cache warm or in Camera mode)
add('quadruped_thoracic_rot',5,tabletop,modify(tabletop,{0:[30,52],4:[52,48],6:[48,26]}),tabletop,modify(tabletop,{0:[30,52],3:[52,48],5:[48,26]}));
add('cradle_walk',3.5,stand,march,stand,mirror(march));
add('fire_hydrant_circles',4,tabletop,modify(tabletop,{8:[92,88],10:[96,104]}),tabletop,modify(tabletop,{7:[68,88],9:[64,104]}));
add('cradle_walk_lunge',5,stand,march,lowLunge,reach);
add('lateral_lunge_reach',4.5,stand,modify(side,{5:[36,12],6:[84,12]}),stand,mirror(modify(side,{5:[36,12],6:[84,12]})));
add('hip_crossover_90_90',6,seated,modify(seated,{7:[38,94],8:[82,94],9:[24,106],10:[68,106]}),seated,modify(seated,{7:[44,94],8:[88,94],9:[56,106],10:[98,106]}));
add('deep_squat_pry',6,squat,modify(squat,{3:[30,68],5:[22,82],4:[42,68],6:[50,82]}),squat);
add('rocking_frog_stretch',6,tabletop,child,tabletop,child);
add('hip_capsule_mob',6,tabletop,modify(tabletop,{2:[84,74],8:[86,102]}),tabletop,child);

export function demoFrame(id: string, phase: number): Frame | null {
  const demo = demos[id];
  if (!demo) return null;
  const index = ((phase % 1 + 1) % 1) * demo.frames.length;
  const startIndex = Math.floor(index) % demo.frames.length;
  const start = demo.frames[startIndex];
  const end = demo.frames[(startIndex + 1) % demo.frames.length];
  const blend = (1 - Math.cos((index % 1) * Math.PI)) / 2;
  return start.map(([x,y],i)=>[x+(end[i][0]-x)*blend,y+(end[i][1]-y)*blend]) as Frame;
}
