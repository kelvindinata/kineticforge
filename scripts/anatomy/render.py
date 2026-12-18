"""Render KineticForge's original anatomical guides (Blender 4.3+, Python).
Run blender -b scripts/anatomy/coach.blend -t 4 --python scripts/anatomy/render.py.
Optional KF_MOVES comma-separated IDs, KF_RENDER_DIR and KF_FRAME_COUNT.
"""
import bpy, math, os, sys
from mathutils import Vector, Quaternion
from math import sin,cos,pi,sqrt
import numpy as np
S=bpy.context.scene
rig=bpy.data.objects['KineticForge coach rig'];rig.animation_data_clear()
P=rig.pose.bones
body=bpy.data.objects['Skin • anatomical adult']
V=lambda x,y,z:Vector((x,y,z))
def update():bpy.context.view_layer.update()
def reset():
 for p in P:p.matrix_basis.identity()
 update()
reset()
baseRoot=P['root'].matrix.copy()
rest={b:P[b].matrix.copy() for b in P.keys()}
def rotate(pb,q):
 m=pb.matrix.copy();new=q.to_matrix().to_4x4()@m;new.translation=m.translation;pb.matrix=new;update()
def aim(pb,a,b):
 if a.length>.0001 and b.length>.0001:rotate(pb,a.normalized().rotation_difference(b.normalized()))
def orientation(pb,m):
 new=m.copy();new.translation=pb.head;pb.matrix=new;update()
def move_root(x=0,y=0,z=0,lean=0):
 m=Quaternion(V(1,0,0),lean).to_matrix().to_4x4()@baseRoot
 m.translation=baseRoot.translation+V(x,y,z);P['root'].matrix=m;update()
def lean(a):rotate(P['spine04'],Quaternion(V(1,0,0),a));rotate(P['neck01'],Quaternion(V(1,0,0),-a*.4))
def solve(start,end,l1,l2,pole):
 d=end-start;D=max(.005,min(d.length,l1+l2-.002));u=d.normalized()
 end=start+u*D
 a=(l1*l1-l2*l2+D*D)/(2*D)
 b=pole-u*pole.dot(u)
 if b.length<.01:b=V(0,0,1)-u*u.z
 if b.length<.01:b=V(1,0,0)-u*u.x
 return start+u*a+b.normalized()*sqrt(max(0,l1*l1-a*a)),end
def feet(side,target,pole=V(0,-1,0),flat=True):
 u=P['upperleg01.'+side];k=P['lowerleg01.'+side];f=P['foot.'+side]
 h=u.head;k0=k.head;a0=f.head
 L1=(k0-h).length;L2=(a0-k0).length
 joint,end=solve(h,target,L1,L2,pole)
 aim(u,k.head-u.head,joint-u.head)
 aim(k,f.head-k.head,end-k.head)
 if flat:orientation(f,rest['foot.'+side])
def arm_vec(side,upper,lower):
 u=P['upperarm01.'+side];e=P['lowerarm01.'+side];w=P['wrist.'+side]
 aim(u,e.head-u.head,upper);aim(e,w.head-e.head,lower)
def hand(side,target,pole):
 u=P['upperarm01.'+side];e=P['lowerarm01.'+side];w=P['wrist.'+side]
 l1=(e.head-u.head).length;l2=(w.head-e.head).length
 joint,end=solve(u.head,target,l1,l2,pole)
 aim(u,e.head-u.head,joint-u.head);aim(e,w.head-e.head,end-e.head)
def shoulder(side):return P['upperarm01.'+side].head.copy()
def wrist(side):return P['wrist.'+side].head.copy()
def palm(side):return wrist(side)+(P['wrist.'+side].tail-wrist(side))*.55
sides=[('L',1),('R',-1)]
foot={side:P['foot.'+side].head.copy() for side,_ in sides}
def planted(left=None,right=None):
 feet('L',left or foot['L']);feet('R',right or foot['R'])
def grip(side):
 # Fold each finger towards the palm; compute the inward normal from the hand itself.
 index=P['finger2-1.'+side].head;little=P['finger5-1.'+side].head
 middle=P['finger3-1.'+side].head
 forward=(middle-wrist(side)).normalized()
 width=(little-index).normalized()
 normal=width.cross(forward).normalized()*(1 if side=='L' else -1)
 # At rest the palm faces slightly toward the trunk; preserve this anatomical side after arm rotation.
 for j in range(2,6):
  for k,angle_deg in [(1,51),(2,62),(3,42)]:
   pb=P.get(f'finger{j}-{k}.{side}')
   if not pb:continue
   d=(pb.tail-pb.head).normalized();axis=d.cross(normal)
   if axis.length>.01:rotate(pb,Quaternion(axis.normalized(),math.radians(angle_deg)))
 update()
 return (index+little+middle+wrist(side))/4+normal*.018,width
def equip(name,rad,depth,color):
 bpy.ops.mesh.primitive_cylinder_add(vertices=20,radius=rad,depth=depth)
 ob=bpy.context.object;ob.name=name
 a=ob.data.color_attributes.new(name='Gear colour',type='FLOAT_COLOR',domain='POINT');ob.data.color_attributes.active_color=a
 for x in a.data:x.color=(*color,1)
 return ob
# Lightweight weights with distinct handles and plates; never show a wrong tool.
parts={}
for key in ['L','R','goblet','bar']:
 r=.045 if key!='bar' else .095
 parts[key]=[equip(key+'-handle',.011,.12 if key!='bar' else 1.12,(.35,.40,.45)),
             equip(key+'-plateA',r,.045,(.065,.08,.10)),equip(key+'-plateB',r,.045,(.065,.08,.10))]
def weight(key,center,axis):
 axis=axis.normalized()
 a,b,c=parts[key]
 for ob in [a,b,c]:
  ob.hide_render=False;ob.rotation_euler=axis.to_track_quat('Z','Y').to_euler()
 a.location=center;offset=.07 if key!='bar' else .49;b.location=center+axis*offset;c.location=center-axis*offset
def dumbbells():
 for side,sign in sides:
  c,axis=grip(side);weight(side,c,axis)
def clear_props():
 for trio in parts.values():
  for ob in trio:ob.hide_render=True
def squat(t,gear='',reach=True):
 move_root(y=.13*t,z=-.23*t);planted();lean(.39*t)
 if gear=='goblet':
  sh=(shoulder('L')+shoulder('R'))*.5
  c=sh+V(0,-.24,-.16)
  for side,sign in sides:hand(side,c+V(.075*sign,0,0),V(sign*.7,0,-1))
  weight('goblet',c,V(0,0,1))
 elif gear=='bar':
  sh=(shoulder('L')+shoulder('R'))*.5;c=sh+V(0,.075,.02)
  for side,sign in sides:hand(side,c+V(.35*sign,0,0),V(sign,0,-.8));grip(side)
  weight('bar',c,V(1,0,0))
 else:
  for side,sign in sides:arm_vec(side,V(.12*sign,-.8*t,-.85+.7*t),V(.10*sign,-.8*t,-.9+.85*t))
def hinge(t,gear='',row=False):
 depth=.85 if row else t
 move_root(y=.15*depth,z=-.04*depth,lean=.97*depth);planted()
 for side,sign in sides:
  if row:
   sh=shoulder(side);target=sh+V(.025*sign,.12*t,-.46+.26*t)
   hand(side,target,V(.12*sign,.8,-.1))
  else:arm_vec(side,V(.06*sign,0,-1),V(.03*sign,-.05,-1))
 if gear=='db':dumbbells()
 elif gear=='bar':
  for side,sign in sides:grip(side)
  c=(palm('L')+palm('R'))*.5;weight('bar',c,V(1,0,0))
def lunge(t):
 f=foot['L']+V(0,-.26,0);b=foot['R']+V(0,.29,.045)
 move_root(y=.02,z=-.105-.21*t);feet('L',f);feet('R',b,flat=False)
 rotate(P['foot.R'],Quaternion(V(1,0,0),.8))
 for side,sign in sides:arm_vec(side,V(.14*sign,0,-1),V(.04*sign,-.02,-1))
 dumbbells()
def press(t):
 for side,sign in sides:
  a=pi/2+pi/2*t
  arm_vec(side,V(sign*sin(a),-.08, -cos(a)),V(sign*.12,-.05,1))
 dumbbells()
def march(phase,amount):
 for side,sign in sides:
  wave=sin(phase*2*pi)*sign;lift=max(0,wave)
  dest=foot[side]+V(0,-.18*lift,amount*lift)
  feet(side,dest)
  u=-wave
  arm_vec(side,V(.1*sign,-.55*u,-1),V(.05*sign,-.65*max(0,u),-.8))
def jacks(phase,amount=1,rope=False):
 t=(1-cos(2*pi*phase))/2
 jump=.12*sin(pi*t)**2
 move_root(z=jump)
 for side,sign in sides:
  dest=foot[side]+V(sign*.19*t*(0 if rope else 1),0,jump)
  feet(side,dest)
  a=(.16+2.55*t)*amount
  arm_vec(side,V(sign*sin(a),0,-cos(a)),V(sign*sin(a),-.08,-cos(a)))
  if rope:arm_vec(side,V(.25*sign,0,-1),V(.65*sign,-.50,-.6))
def armcircles(phase,small=False):
 for side,sign in sides:
  a=2*pi*phase
  arm_vec(side,V(.85*sign, .48*cos(a),.48*sin(a)),V(.83*sign,.48*cos(a),.48*sin(a)))
def chest(t):
 for side,sign in sides:
  arm_vec(side,V(.35*sign+.6*sign*t,-.92+.98*t,0),V(.18*sign,-.8+.85*t,.32*t))
def legswings(phase):
 # One leg swings forward/back; show one side, loop cleanly.
 feet('L',foot['L']+V(0,-.28*sin(2*pi*phase),.08+.1*abs(sin(2*pi*phase))),flat=False)
 arm_vec('L',V(.4,-.3,-1),V(.15,-.3,-1))
 arm_vec('R',V(-.5,0,-1),V(-.4,-.15,-1))
def calfpump(phase):
 t=(1-cos(2*pi*phase))/2
 move_root(z=.045*t)
 for side,_ in sides:
  feet(side,foot[side]+V(0,0,.045*t))
  rotate(P['foot.'+side],Quaternion(V(1,0,0),.35*t))
def cooldown(kind,t):
 if kind=='hamstring':
  move_root(y=.12*t,z=-.025*t);planted();lean(.85*t)
  for side,sign in sides:arm_vec(side,V(.08*sign,0,-1),V(.04*sign,0,-1))
 elif kind=='calf':
  move_root(y=-.05*t,z=-.07*t);feet('L',foot['L']+V(0,-.25,0));feet('R',foot['R']+V(0,.25,0));lean(.18*t)
  for side,sign in sides:arm_vec(side,V(.07*sign,-.55,-.85),V(.02*sign,-.42,-.8))
 elif kind=='shoulder':
  main,other,sign=('L','R',1)
  a=shoulder(main)
  hand(main,a+V(-.40*sign,-.32,-.06),V(.15*sign,-.8,-.3))
  hand(other,a+V(-.16*sign,-.34,-.08),V(-sign,-.15,-.6))
 elif kind=='triceps':
  sh=shoulder('L');hand('L',sh+V(.01,.06,.39),V(.05,0,1))
  sh2=shoulder('R');hand('R',sh+V(.03,-.04,.40),V(-1,0,.3))
 elif kind=='neck':
  rotate(P['neck01'],Quaternion(V(0,1,0),.22*sin(2*pi*t)))
 elif kind=='breath':
  for side,sign in sides:arm_vec(side,V(.15*sign,0,-1),V(.15*sign,-.2,-1))
  rotate(P['spine01'],Quaternion(V(1,0,0),.035*sin(2*pi*t)))
 elif kind=='chest':
  sh=(shoulder('L')+shoulder('R'))*.5
  for side,sign in sides:hand(side,sh+V(.06*sign,.25,-.39),V(sign,.2,-.7))
 elif kind=='side':
  move_root(x=.13*t,z=-.10*t)
  feet('L',foot['L']+V(.16,0,0));feet('R',foot['R']+V(-.16,0,0));lean(.2*t)
  for side,sign in sides:arm_vec(side,V(.1*sign,-.5,-1),V(.1*sign,-.5,-.8))
def flatten_palm(side):
 w=P['wrist.'+side]
 aim(w,w.tail-w.head,V(0,-1,0))
 forward=(P['finger3-1.'+side].head-w.head).normalized()
 width=(P['finger5-1.'+side].head-P['finger2-1.'+side].head).normalized()
 normal=width.cross(forward).normalized()*(1 if side=='L' else -1)
 target=V(0,0,-1);target=(target-forward*target.dot(forward)).normalized()
 if normal.dot(target)<.98:rotate(w,normal.rotation_difference(target))
def pushup(t,plank=False,incline=False):
 # Straight torso and legs (no kneeling). Anchor the rear foot in the floor.
 a=.40-.27*(0 if plank else t)+(.15 if incline else 0)
 phi=pi/2-a
 move_root(y=.10,z=-.42,lean=phi)
 direction=V(0,cos(a),-sin(a))
 for side,sign in sides:
  u=P['upperleg01.'+side];k=P['lowerleg01.'+side];f=P['foot.'+side]
  aim(u,k.head-u.head,direction+V(.02*sign,0,0))
  aim(k,f.head-k.head,direction)
  q=Quaternion(V(1,0,0),1.25).to_matrix().to_4x4()
  orientation(f,q@rest['foot.'+side])
 # Position the ankles so the toes contact the floor.
 z=(P['foot.L'].head.z+P['foot.R'].head.z)/2
 m=P['root'].matrix.copy();m.translation.z+=.139-z;P['root'].matrix=m;update()
 for side,sign in sides:
  sh=shoulder(side)
  hand(side,V(.24*sign,sh.y-.06,.045+(.22 if incline else 0)),V(sign*.45,.9,.05));flatten_palm(side)
def pullup(t):
 move_root(y=.04,z=.16+.32*t)
 for side,sign in sides:
  hand(side,V(.35*sign,-.07,2.05),V(sign,.28,-.8));grip(side)
  # Let the feet clear the floor; no swing.
  u=P['upperleg01.'+side];k=P['lowerleg01.'+side];f=P['foot.'+side]
  aim(u,k.head-u.head,V(.10*sign,0,-1))
  aim(k,f.head-k.head,V(.05*sign,.14,-1))
def singlehinge(t):
 move_root(y=.045*t,z=-.025*t,lean=1.10*t)
 feet('R',foot['R'])
 u=P['upperleg01.L'];k=P['lowerleg01.L'];f=P['foot.L']
 vec=V(.04,sin(1.1*t),-cos(1.1*t))
 aim(u,k.head-u.head,vec);aim(k,f.head-k.head,vec)
 for side,sign in sides:arm_vec(side,V(.07*sign,0,-1),V(.04*sign,0,-1))
def side_lunge(phase):
 wave=sin(2*pi*phase);amount=abs(wave);move_root(x=.16*wave,z=-.09-.13*amount)
 feet('L',foot['L']+V(.19,0,0));feet('R',foot['R']+V(-.19,0,0));lean(.18*amount)
 for side,sign in sides:arm_vec(side,V(.09*sign,-.5,-.6),V(.035*sign,-1,0))
def torso_swing(phase):
 wave=sin(phase*2*pi)
 rotate(P['spine04'],Quaternion(V(0,0,1),.36*wave))
 for side,sign in sides: arm_vec(side,V(.60*sign,-.55*wave*sign,-.6),V(.53*sign,-.5*wave*sign,-.55))
def quadruped(t,child=False):
 # Knees under the hips, wrists under the shoulders. Sit back for child's pose.
 move_root(y=.09+(.22*t if child else 0),z=-.43-(.24*t if child else 0),lean=1.38 if child else 1.48)
 for side,sign in sides:
  thigh=P['upperleg01.'+side];shin=P['lowerleg01.'+side];footbone=P['foot.'+side]
  aim(thigh,shin.head-thigh.head,V(.08*sign,.22*t if child else 0,-1))
  aim(shin,footbone.head-shin.head,V(0,1,-.07))
  orientation(footbone,Quaternion(V(1,0,0),-1.40).to_matrix().to_4x4()@rest['foot.'+side])
 if not child:rotate(P['spine02'],Quaternion(V(1,0,0),.10*(2*t-1)))
 for side,sign in sides:
  sh=shoulder(side);hand(side,V(.19*sign,sh.y-(.19+.22*t if child else .03),.05),V(sign*.15,.9,0));flatten_palm(side)
def decline(t):
 a=.23-.18*t;phi=pi/2-a
 move_root(y=.10,z=-.32,lean=phi)
 d=V(0,cos(a),-sin(a))
 for side,sign in sides:
  u=P['upperleg01.'+side];k=P['lowerleg01.'+side];f=P['foot.'+side]
  aim(u,k.head-u.head,d);aim(k,f.head-k.head,d)
  orientation(f,Quaternion(V(1,0,0),1.25).to_matrix().to_4x4()@rest['foot.'+side])
 z=(P['foot.L'].head.z+P['foot.R'].head.z)/2
 m=P['root'].matrix.copy();m.translation.z+=.36-z;P['root'].matrix=m;update()
 for side,sign in sides:
  sh=shoulder(side);hand(side,V(.24*sign,sh.y-.06,.045),V(sign*.45,.9,.05));flatten_palm(side)
def pike(t):
 move_root(y=.19,z=-.12-.07*t,lean=2.03+.17*t)
 for side,sign in sides:
  feet(side,V(.14*sign,.59,.105))
  sh=shoulder(side);hand(side,V(.23*sign,-.28,.045),V(sign*.35,.9,0));flatten_palm(side)
def climber(phase):
 pushup(0,True);wave=sin(2*pi*phase)
 for side,sign in sides:
  a=max(0,wave*sign)
  f=P['foot.'+side].head.copy()
  if a>.005:
   feet(side,f+V(0,-.48*a,.26*a),V(0,-1,.8),False)
def boxing(phase):
 wave=sin(phase*2*pi)
 move_root(z=-.06)
 feet('L',foot['L']+V(0,-.13,0));feet('R',foot['R']+V(0,.15,0))
 rotate(P['spine04'],Quaternion(V(0,0,1),.25*wave))
 for side,sign in sides:
  sh=shoulder(side);reach=max(0,wave*sign)
  hand(side,sh+V(.04*sign,-.20-.26*reach,.04+.03*reach),V(.35*sign,.14,-1));grip(side)
def warm_scap(t):
 pushup(0,True)
 rotate(P['spine02'],Quaternion(V(1,0,0),.07*(2*t-1)))
 for side,sign in sides:
  sh=shoulder(side);hand(side,V(.24*sign,sh.y-.06,.045),V(sign*.3,.9,.05));flatten_palm(side)
def stretch_ham(t):
 move_root(y=.08,z=-.06,lean=.52)
 feet('L',foot['L']+V(0,-.23,.025));rotate(P['foot.L'],Quaternion(V(1,0,0),-.38))
 feet('R',foot['R']+V(0,.08,0))
 for side,sign in sides:arm_vec(side,V(.08*sign,0,-1),V(.08*sign,0,-1))
def sidebend(phase):
 wave=sin(phase*2*pi);side='L' if wave>0 else 'R';other='R' if side=='L' else 'L';sign=1 if side=='L' else -1
 a=abs(wave)
 rotate(P['spine04'],Quaternion(V(0,1,0),.27*wave))
 arm_vec(side,V(-.6*sign*a,0,-1+2*a),V(-.6*sign*a,0,-1+2*a))
 arm_vec(other,V(.07*(-sign),0,-1),V(.07*(-sign),0,-1))
def wrist_stretch(t):
 sh=shoulder('L');hand('L',sh+V(.03,-.44,-.04),V(.1,0,-1))
 hand('R',wrist('L')+V(-.02,0,.035),V(-1,0,-.6))
 rotate(P['wrist.L'],Quaternion(V(1,0,0),-.48))
def triceps_hold(t):
 arm_vec('L',V(.08,0,1),V(-.08,.60,-1))
 elbow=P['lowerarm01.L'].head
 hand('R',elbow+V(-.02,-.02,-.04),V(-1,0,.2))
def highlight(region):
 attr=body.data.color_attributes.active_color
 def sm(a,b,x):
  r=max(0,min(1,(x-a)/(b-a)));return r*r*(3-2*r)
 for i,v in enumerate(body.data.vertices):
  x,y,z=v.co;X=x*10;Y=z*10-8.4488;Z=-y*10;ax=abs(X)
  skin=np.array([.83,.86,.90]);dark=np.array([.025,.031,.042]);hot=np.array([1,.18,.035])
  shorts=sm(-1.52,-1.42,Y)*(1-sm(1.37,1.47,Y))*(1-sm(1.92,2.02,ax))
  if region=='quad':p=math.exp(-((ax-(1.19+.06*(-Y-2.4)))/.52)**2-((Y+2.4)/1.16)**4)*sm(.3,.68,Z)*sm(-3.55,-3.13,Y)
  elif region=='hamstrings':p=math.exp(-((ax-1.16)/.55)**2-((Y+2.1)/1.4)**4)*(1-sm(-.35,.15,Z))
  elif region=='shoulders':p=math.exp(-((ax-1.82)/.64)**2-((Y-4.58)/.65)**2)
  elif region=='back':p=math.exp(-((ax-.95)/.75)**2-((Y-3.6)/1.25)**2)*(1-sm(-.34,.1,Z))
  elif region=='chest':p=math.exp(-((ax-.81)/.72)**2-((Y-4.05)/.72)**2)*sm(.2,.66,Z)
  elif region=='calf':p=math.exp(-((ax-1.54)/.44)**2-((Y+5.25)/1.05)**2)*(1-sm(-.2,.25,Z))
  elif region=='core':p=math.exp(-(X/.92)**4-((Y-2.4)/.73)**2)*sm(.2,.55,Z)
  else:p=0
  p=sm(.13,.75,p)*(1-shorts)
  c=skin*(1-p)+hot*p;c=c*(1-shorts)+dark*shorts;attr.data[i].color=(*c,1)
# id -> pose and target region. Rotations/stretches are separate animations.
moves={
'archer_pushup':('decline','chest'),'pike_pushup':('pike','shoulders'),'mountain_climbers':('climber','core'),'shadow_boxing':('boxing','none'),'wu_scap_pushup':('scap','none'),'cd_fb_hamstring':('hamheel','none'),'wrist':('wrist','none'),'bend':('bend','none'),'bodyweight_squat':('squat','quad'),'goblet_squat':('goblet','quad'),'barbell_squat':('bar','quad'),
'db_lunge':('lunge','quad'),'db_rdl':('rdldb','hamstrings'),'rdl':('rdl','hamstrings'),'db_row':('row','back'),
'db_overhead_press':('press','shoulders'),'pullup':('pullup','back'),'bodyweight_hinge':('singlehinge','hamstrings'),'pushup':('pushup','chest'),'incline_pushup':('incline','chest'),'plank_interval':('plank','core'),
'jumping_jacks':('jacks','none'),'ghost_jump_rope':('rope','calf'),'high_knees':('highknees','none'),
'wu_march_jacks':('march','none'),'wu_leg_swings':('legswings','none'),'wu_bw_squat_prep':('pause_squat','quad'),
'wu_arm_circles':('circles','none'),'wu_cat_cow':('catcow','none'),'wu_band_pullapart':('chest','none'),'wu_fb_jump':('jacks','none'),
'wu_fb_arm_hip':('circles','none'),'wu_fb_squat_twist':('squatreach','quad'),'wu_hiit_bounce':('calfpump','calf'),
'wu_hiit_arm_swing':('torsoswing','none'),'wu_hiit_lateral':('sidelunge','none'),'wu_hiit_butt_kicks':('march','none'),'cd_quad':('quadstretch','none'),'cd_hamstring':('hamstring','none'),
'cd_calf_breath':('calf','none'),'cd_chest_door':('chesthold','none'),'cd_cross_shoulder':('shoulder','none'),
'cd_neck_breath':('neck','none'),'cd_childs_pose':('childpose','none'),'cd_fb_breath':('breath','none'),'cd_hiit_walk':('march','none'),
'cd_hiit_calf':('calf','none'),'cd_hiit_fold':('hamstring','none'),'triceps':('triceps','none'),'side':('side','none'),
}
def frame(kind,phase):
 reset();clear_props();t=(1-cos(phase*2*pi))/2
 if kind in ('squat','goblet','bar'):squat(t,kind if kind!='squat' else '')
 elif kind in ('pause_squat','squatreach'):
  f=(min(1,phase/.3) if phase<.3 else max(0,(1-phase)/.3) if phase>.7 else 1) if kind=='pause_squat' else t
  squat(f)
  if kind=='squatreach':
   for side,sign in sides:
    angle=2.75*(1-t)+1.2*t;arm_vec(side,V(.10*sign,-sin(angle),-cos(angle)),V(.08*sign,-sin(angle),-cos(angle)))
 elif kind=='lunge':lunge(t)
 elif kind in ('rdl','rdldb','row'):hinge(t,'bar' if kind=='rdl' else 'db',kind=='row')
 elif kind=='press':press(t)
 elif kind=='decline':decline(t)
 elif kind=='pike':pike(t)
 elif kind=='climber':climber(phase)
 elif kind=='boxing':boxing(phase)
 elif kind=='scap':warm_scap(t)
 elif kind=='hamheel':stretch_ham(t)
 elif kind=='wrist':wrist_stretch(t)
 elif kind=='bend':sidebend(phase)
 elif kind=='triceps':triceps_hold(t)
 elif kind=='pullup':pullup(t)
 elif kind=='singlehinge':singlehinge(t)
 elif kind=='sidelunge':side_lunge(phase)
 elif kind=='torsoswing':torso_swing(phase)
 elif kind in ('pushup','incline','plank'):pushup(t,kind=='plank',kind=='incline')
 elif kind in ('march','highknees'):march(phase,.18 if kind=='march' else .34)
 elif kind in ('jacks','rope'):jacks(phase,1,kind=='rope')
 elif kind=='circles':armcircles(phase)
 elif kind in ('catcow','childpose'):quadruped(t,kind=='childpose')
 elif kind=='chest':chest(t)
 elif kind=='legswings':legswings(phase)
 elif kind=='calfpump':calfpump(phase)
 elif kind=='quadstretch':
  # standing behind-the-body quad stretch, one side visible.
  move_root(x=-.06,z=-.015);feet('R',foot['R']);a=foot['L']+V(0,.16,.50);feet('L',a,flat=False)
  hand('L',P['foot.L'].head+V(0,0,.025),V(.7,.25,-1))
 else: cooldown('chest' if kind=='chesthold' else kind,.85 if kind not in ('neck','breath','side') else (t if kind=='side' else phase))
 update()
# for incline show stable raised platform (height matches hands)
bpy.ops.mesh.primitive_cube_add(size=1,location=(0,-.45,.11))
platform=bpy.context.object;platform.name='Incline support';platform.scale=(.75,.42,.22)
a=platform.data.color_attributes.new(name='Bench colour',type='FLOAT_COLOR',domain='POINT');platform.data.color_attributes.active_color=a
for d in a.data:d.color=(.065,.09,.13,1)
rail=equip('Fixed pullup rail',.013,1.45,(.19,.23,.28));rail.rotation_euler=(0,pi/2,0);rail.location=(0,-.07,2.05)
cam=S.camera
def setup_cam(kind):
 floor=kind in ('pushup','incline','plank','catcow','childpose','decline','pike','climber','scap')
 loc=V(3.6,-5,2.15) if not floor else V(4.2,-3,2.0)
 if kind in ('rdl','rdldb','row','singlehinge','pullup'):loc=V(5.6,2.7,2.15)
 tgt=V(0,-.03,.85) if not floor else V(0,.1,.43)
 cam.location=loc;cam.rotation_euler=(tgt-loc).to_track_quat('-Z','Y').to_euler();cam.data.ortho_scale=1.98 if not floor else 1.95
 if kind in ('press','pullup','jacks','squatreach','triceps','bend'):cam.data.ortho_scale=2.42;tgt.z=1.18;cam.rotation_euler=(tgt-loc).to_track_quat('-Z','Y').to_euler()
 platform.hide_render=(kind not in ('incline','decline'));platform.location=(0,.79 if kind=='decline' else -.45,.11);rail.hide_render=(kind!='pullup')
S.render.resolution_x=400;S.render.resolution_y=400;S.render.resolution_percentage=100;S.display.render_aa='OFF';S.render.image_settings.file_format='PNG'
dest=os.environ.get('KF_RENDER_DIR','/tmp/kf-anatomy-frames')
selected=os.environ.get('KF_MOVES',','.join(moves)).split(',')
N=int(os.environ.get('KF_FRAME_COUNT','32'))
for name in selected:
 if name not in moves:continue
 kind,region=moves[name];highlight(region);setup_cam(kind)
 path=os.path.join(dest,name);os.makedirs(path,exist_ok=True)
 for i in range(N):
  frame(kind,i/N)
  S.render.filepath=os.path.join(path,f'{i:03d}.png')
  bpy.ops.render.render(write_still=True)
 print('COMPLETE',name,flush=True)
