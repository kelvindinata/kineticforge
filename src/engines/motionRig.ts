// Each entry selects a specific demonstration. Never guess from movementPattern.
type Gear = 'none'|'dumbbell'|'barbell'|'bell'|'band'|'rail';
type Move = 'squat'|'goblet'|'rack'|'split'|'push'|'incline'|'decline'|'hinge'|'balance'|
  'row'|'press'|'curl'|'lateral'|'raise'|'shrug'|'calf'|'pull'|'jack'|'rope';
export type Clip = {move:Move; gear:Gear};
export const clips = new Map<string,Clip>();
function add(move:Move,gear:Gear,...ids:string[]) {
  for(const id of ids) clips.set(id,{move,gear});
}
add('squat','none','bodyweight_squat');
add('goblet','dumbbell','goblet_squat','ext_1760');
add('goblet','bell','ext_0534');
add('rack','barbell','barbell_squat');
add('split','dumbbell','db_lunge');
add('push','none','pushup','ext_0662');
add('incline','none','incline_pushup','ext_0493');
add('decline','none','archer_pushup');
add('hinge','barbell','rdl','ext_0085');
add('hinge','dumbbell','db_rdl','ext_1459');
add('balance','none','bodyweight_hinge');
add('row','dumbbell','db_row','ext_0293');
add('row','barbell','ext_0027');
add('press','dumbbell','db_overhead_press');
add('press','band','ext_0997');
add('curl','dumbbell','ext_0294','ext_0313');
add('lateral','dumbbell','ext_0334');
add('raise','dumbbell','ext_0310');
add('raise','band','ext_0978');
add('raise','barbell','ext_0041');
add('shrug','dumbbell','ext_0406');
add('shrug','barbell','ext_0095');
add('shrug','band','ext_1018');
add('calf','none','ext_1373');
add('calf','dumbbell','ext_0417');
add('calf','barbell','ext_1372');
add('pull','rail','pullup','ext_0652','ext_1326');
add('jack','none','jumping_jacks');
add('rope','none','ghost_jump_rope');

export type Point = [number,number];
export type Limb = {shoulder:Point; elbow:Point; wrist:Point; hip:Point; knee:Point; ankle:Point};
const offset = ([x,y]:Point,dx:number,dy:number):Point=>[x+dx,y+dy];
// Angles measured from vertical down. Two equal rigid segments meet at the bend.
function bone(p:Point,length:number,degrees:number) {
  const a=degrees*Math.PI/180;
  return offset(p,length*Math.sin(a),length*Math.cos(a));
}
function bend([x,y]:Point,[u,v]:Point,length:number,sign:number):Point {
  const d=Math.hypot(u-x,v-y);
  const scale=sign*Math.sqrt(Math.max(0,length*length-d*d/4))/d;
  return [(x+u)/2-(v-y)*scale,(y+v)/2+(u-x)*scale];
}

export function pose({move,gear}:Clip,phase:number) {
  const t=(1-Math.cos(phase*Math.PI*2))/2;
  const front=['press','lateral','shrug','calf','pull','jack','rope'].includes(move);
  function limb(side:number):Limb {
    const shift=front?side*10:side*2;
    const lift=move==='calf'?8*t:move==='rope'?9*t:move==='pull'?35*t:0;
    const spread=move==='jack'?25*t:0;
    let ankle:Point=[85+shift+side*spread,162-lift];
    let knee=bone(ankle,30,180+side*spread);
    let hip=bone(knee,30,180+side*spread);
    let tilt=0;
    if(['squat','goblet','rack','split'].includes(move)) {
      const split=move==='split';
      if(split) ankle=offset(ankle,23,0);
      knee=bone(ankle,30,180-(split?7:28)*t);
      hip=bone(knee,30,180+(split?38+50*t:88*t));
      tilt=(split?12:36)*t;
      if(split && side<0) {
        ankle=[53,155];
        knee=bend(hip,ankle,30,-1);
      }
    }
    if(['hinge','balance','row'].includes(move)) {
      const depth=move==='row'?1:t;
      knee=bone(ankle,30,180-6*depth);
      hip=bone(knee,30,180+34*depth);
      tilt=(move==='row'?50:72)*depth;
      if(move==='balance' && side<0) {
        knee=bone(hip,30,-tilt);
        ankle=bone(knee,30,-tilt);
      }
    }
    if(['push','incline','decline'].includes(move)) {
      const rise=move==='incline'?27:0;
      const heel=move==='decline'?26:0;
      ankle=[28+shift,154-heel];
      const angle=90+Math.asin((35+rise-heel-26*t)/99)*180/Math.PI;
      knee=bone(ankle,30,angle);
      hip=bone(knee,30,angle);
      const shoulder=bone(hip,39,angle);
      const wrist:Point=[121+shift-(rise?14:0),162-rise];
      return {ankle,knee,hip,shoulder,wrist,elbow:bend(shoulder,wrist,22,1)};
    }
    const shoulder=offset(bone(hip,39,180-tilt),front?side*6:0,move==='shrug'?-7*t:0);
    let upper=front?side*5:0, lower=upper;
    switch(move) {
      case 'squat': upper=lower=25+65*t; break;
      case 'goblet': {
        const wrist=bone(shoulder,14,66-tilt);
        return {ankle,knee,hip,shoulder,wrist,elbow:bend(shoulder,wrist,22,1)};
      }
      case 'rack': upper=-28; lower=158; break;
      case 'row': upper=-126*t; lower=-4*t; break;
      case 'curl': upper=8; lower=8+153*t; break;
      case 'raise': upper=lower=6+84*t; break;
      case 'lateral': upper=side*(9+81*t); lower=upper-side*7; break;
      case 'jack': upper=lower=side*(10+176*t); break;
      case 'rope': upper=side*12; lower=side*(36+14*t); break;
      case 'press': upper=side*(76+103*t); lower=side*185; break;
      case 'calf': if(gear==='barbell'){upper=side*29;lower=side*174} break;
    }
    if(move==='pull') {
      const wrist:Point=[85+side*24,20];
      return {ankle,knee,hip,shoulder,wrist,elbow:bend(shoulder,wrist,22,side)};
    }
    const elbow=bone(shoulder,22,upper);
    return {ankle,knee,hip,shoulder,elbow,wrist:bone(elbow,22,lower)};
  }
  const left=limb(-1),right=limb(1);
  const neck:Point=[(left.shoulder[0]+right.shoulder[0])/2,right.shoulder[1]];
  const head=front?offset(neck,0,-15):offset(neck,(right.shoulder[0]-right.hip[0])*0.39,(right.shoulder[1]-right.hip[1])*0.39);
  return {left,right,head,neck,front};
}

export function angle(a:Point,b:Point,c:Point) {
  const direction=([x,y]:Point)=>Math.atan2(y-b[1],x-b[0]);
  return Math.round(Math.acos(Math.cos(direction(a)-direction(c)))*180/Math.PI);
}
