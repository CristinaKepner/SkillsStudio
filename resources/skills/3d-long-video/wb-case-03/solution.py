"""Two performers in the exhibition hall.  24 fps, frame numbers start at 1.

The set is dressed separately for each camera. Staging coordinates for the
performances are (u,v) in the 320 x 137 active gate, plus a depth calibration
in gate units per metre. The skeletal solver unprojects those marks into each
travelling camera, builds a body frame and solves the arms and legs in space.
Only authored data, native meshes and baked object keys are needed for replay.
"""
from pathlib import Path
import bpy
from math import sin, cos, atan2, pi, radians, sqrt
from mathutils import Vector as V, Matrix, Quaternion as Q
from bisect import bisect_right
import random

REPRESENTATION = "G2"
OUT = Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
s = bpy.context.scene
s.render.engine = 'BLENDER_WORKBENCH'
s.render.resolution_x = 960
s.render.resolution_y = 528
s.render.resolution_percentage = 100
s.render.fps = 24
s.render.fps_base = 1
s.frame_start = 1
s.frame_end = 240
s.render.image_settings.media_type = 'VIDEO'
s.render.ffmpeg.format = 'MPEG4'
s.render.ffmpeg.codec = 'H264'
s.render.ffmpeg.constant_rate_factor = 'MEDIUM'
s.render.ffmpeg.audio_codec = 'NONE'
s.render.filepath = str(OUT / 'L2.mp4')
s.render.use_file_extension = True
s.render.film_transparent = False
s.view_settings.view_transform = 'Standard'
s.display.render_aa = '5'
d=s.display.shading
d.light='STUDIO'
d.studio_light='paint.sl'
d.color_type='MATERIAL'
d.show_specular_highlight=False
d.show_cavity=True
d.cavity_type="SCREEN"
d.cavity_ridge_factor=.23
d.cavity_valley_factor=.66
s.display.matcap_ssao_distance=.30
s.display.matcap_ssao_samples=8
d.curvature_ridge_factor=.28
d.curvature_valley_factor=.38
d.show_shadows=False
s.world=bpy.data.worlds.new('Gallery')
s.world.color=(.29,.33,.38)
s.render.threads_mode='FIXED'
s.render.threads=3
bpy.context.preferences.filepaths.save_version=0

rng = random.Random(624)
R = rng.uniform
X,Y,Z=V((1,0,0)),V((0,1,0)),V((0,0,1))
I=Q((1,0,0,0))
def rx(a):return Q(X,radians(a))
def ry(a):return Q(Y,radians(a))
def rz(a):return Q(Z,radians(a))
def clamp(x,a,b):return max(a,min(x,b))
def unit(v,fallback=Z):return v.normalized() if v.length>1.e-6 else fallback.copy()
def triad(x,z):
    z=unit(z)
    y=unit(z.cross(x),Y)
    return Matrix((y.cross(z),y,z)).transposed().to_quaternion()
def spline(keys,t):
    if t<=keys[0][0]:return keys[0][1:]
    if t>=keys[-1][0]:return keys[-1][1:]
    i=bisect_right([k[0] for k in keys],t)-1
    a,b=keys[max(0,i-1)],keys[i]
    c,e=keys[i+1],keys[min(len(keys)-1,i+2)]
    dt=c[0]-b[0]
    f=(t-b[0])/dt
    def axis(a,b,c,e):
        lim=abs(c-b)*2
        m0=clamp((c-a)*k0,-lim,lim)
        m1=clamp((e-b)*k1,-lim,lim)
        return b+(c-b)*f*f*(3-2*f)+f*(1-f)*((1-f)*m0-f*m1)
    k0=dt/(c[0]-a[0]);k1=dt/(e[0]-b[0])
    return [axis(*v) for v in list(zip(a,b,c,e))[1:]]

def group(name):
    col=bpy.data.collections.new(name)
    s.collection.children.link(col)
    return col
collection=group('Camera and matte')
def obj(name,data=None,parent=None):
    ob=bpy.data.objects.new(name,data)
    collection.objects.link(ob)
    ob.parent=parent
    ob.rotation_mode='QUATERNION'
    return ob
def key(ob,t,p,q=I,scale=None):
    ob.location=p
    if ob.rotation_quaternion.dot(q)<0:q=-q
    ob.rotation_quaternion=q
    ob.keyframe_insert('location',frame=t)
    ob.keyframe_insert('rotation_quaternion',frame=t)
    if scale is not None:
        ob.scale=scale
        ob.keyframe_insert('scale',frame=t)

materials=[]
def paint(name,hex):
    m=bpy.data.materials.new(name)
    m.diffuse_color=tuple((int(hex[i:i+2],16)/255)**2.2 for i in (0,2,4))+(1.,)
    m.roughness=1.
    materials.append(m)
    return len(materials)-1
black=paint('Matte','000000')
plaster=paint('Porcelain','f4f1e7')
ivory=paint('Warm white','e4e1d8')
concrete=paint('Concrete','b6b9c0')
stone=paint('Paving','d2cdbd')
carpet=paint('Carpet','7e86a0')
steel=paint('Steel','67768a')
shadow=paint('Soft contact','596579')
deep=paint('Graphite','3b4556')
ceiling=paint('Ceiling','414961')
window=paint('Clerestory','acbfc6')
glass=paint('Glazing edges','c9eff1')
leaf=paint('Planting','738f82')
jade=paint('Sage','9bb2a0')
accent=paint('Sign clay','b87e73')
ochre=paint('Sand','dfbd86')
sky=paint('Powder','90abc2')
rose=paint('Peach','dba79d')
lilac=paint('Lavender','b4a5c4')
paper=paint('Paper','e5d5b6')
red=paint('A / Terracotta','d87454')
redfront=paint('A / Orientation','ffc59e')
blue=paint('B / Petrol blue','3f8fa9')
bluefront=paint('B / Orientation','9ddbe2')
chip=paint('Shard','90bac7')
brick=[ochre,sky,jade,rose,lilac]
def circles(n): return [(cos(2*pi*i/n),sin(2*pi*i/n)) for i in range(n)]
class Batch:
    """Build a set of solids in a single mesh. Every polygon is matte."""
    def __init__(self):
        self.v=[];self.f=[];self.m=[];self.sm=[]
    def face(self,f,m,sm=False):
        self.f.append(f);self.m.append(m);self.sm.append(sm)
    def box(self,p,size,m=ivory,q=I):
        a,b,c=(q@(axis*(w/2)) for axis,w in zip((X,Y,Z),size))
        p=V(p);n=len(self.v)
        self.v.extend([p-a-b-c,p+a-b-c,p+a+b-c,p-a+b-c,p-a-b+c,p+a-b+c,p+a+b+c,p-a+b+c])
        for f in ((3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)):
            self.face(tuple(n+j for j in f),m)
    def tube(self,p,prof,m,q=I,n=12,smooth=True):
        p=V(p);k=len(self.v)
        ring=circles(n)
        for j,row in enumerate(prof):
            z,a,b=row[:3];dy=row[3] if len(row)>3 else 0
            self.v.extend([p+q@V((a*u,b*v+dy,z)) for u,v in ring])
            if not j: self.face(tuple(range(k+n-1,k-1,-1)),m)
            else:
                h=k+j*n
                for i in range(n):
                    u=h+i; v=h+(i+1)%n
                    self.face((u-n,v-n,v,u),m,smooth)
        self.face(tuple(range(len(self.v)-n,len(self.v))),m)
    def ball(self,p,r,m,q=I,n=12):
        if isinstance(r,(int,float)): r=(r,r,r)
        a,b,c=r
        step=max(4,n//2)
        self.tube(p,[(c*sin(u),a*cos(u),b*cos(u)) for u in [pi*(i/step-.499)*.999 for i in range(step+1)]],m,q,n)
    def rod(self,a,b,r,m,n=8):
        a,b=V(a),V(b)
        h=(b-a).length/2
        self.tube((a+b)/2,[(-h,r,r),(h,r,r)],m,(b-a).to_track_quat('Z','Y'),n)
    def make(self,name,parent=None):
        data=bpy.data.meshes.new(name)
        data.from_pydata(self.v,[],self.f)
        mats=sorted(set(self.m))
        ids={x:i for i,x in enumerate(mats)}
        for i in mats:data.materials.append(materials[i])
        data.polygons.foreach_set('material_index',[ids[m] for m in self.m])
        data.polygons.foreach_set('use_smooth',self.sm)
        data.update()
        return obj(name,data,parent)
def piece(name,size,m,parent=None):
    b=Batch(); b.box((0,0,0),size,m)
    return b.make(name,parent)

# Focal length in gate units, horizon, lens height, then image drift of
# the central architectural landmark and the small forward camera travel.
views=[
(1,40,208,101,.445,[(1,0,0,0),(4,0,.4,0),(10,2,.5,0),(16,3,3,0),(21,4.3,4.5,0),(27,8.6,8.2,0),(31,10.2,9.5,0),(40,12,9.6,0)]),
(41,66,214,94,.55,[(41,0,0,0),(45,.2,1.3,0),(49,.3,3,0),(54,.3,1.7,0),(60,.4,.5,0),(66,.5,-.9,0)]),
(67,111,221,106,.55,[(67,0,0,0),(72,1.7,4.8,0),(75,3.3,6.4,0),(78,7.5,8,0),(81,18.5,7.5,0),(84,27.5,5.2,0),(87,34.6,2.6,0),(93,46,4,0),(96,45,5,0),(99,46,6,0),(105,55,9,0),(111,63,9,0)]),
(112,142,222,96,.54,[(112,0,0,0),(117,0,1.2,0),(123,-3,-1.2,.02),(129,-7,-1,.1),(132,-9,.6,.15),(135,-13,.6,.21),(138,-18,-1.6,.28),(142,-23,0,.36)]),
(143,158,260,55,1.36,[(143,0,0,0),(147,-3,4,0),(150,-11,10,0),(153,-25,19,0),(156,-41,30,.02),(158,-49,35,.06)]),
(159,200,205,108,.687,[(159,0,0,0),(162,-9,-1,0),(165,-19,-3,0),(168,-27,-6,0),(171,-32,-8,0),(174,-36,-10,0),(177,-39,-13,0),(183,-43,-16,0),(186,-46,-16.5,0),(192,-53,-18,0),(197,-56,-18,0),(200,-56,-18,0)]),
(201,240,251,82,.76,[(201,0,0,0),(204,-.5,4.9,0),(207,-.8,6.3,0),(210,-1.3,6.3,0),(216,-2.3,5.4,0),(222,-2.6,4.7,0),(228,-2.5,3.4,0),(231,-2,1.4,0),(237,-1,-5.6,0),(240,-.9,-7.6,0)])]
class Gate:
    def __init__(self,i,t):
        self.i=i
        start,end,F,horizon,h,drift=views[i]
        self.F=F
        dx,dy,push=spline(drift,t)
        self.o=V((i*55,push,h))
        self.q=rz(atan2(dx,F)*180/pi)@rx(atan2(horizon-68.5,F)*180/pi+atan2(dy,F)*180/pi)
        self.fw=self.q@Y
        self.right=self.q@X
        self.up=self.q@Z
    def ray(self,x,y):
        return (self.right*(x-160)+self.up*(68.5-y))/self.F+self.fw
    def pos(self,x,y,depth):
        return self.o+self.ray(x,y)*depth
    def floor(self,x,y,z=0):
        r=self.ray(x,y)
        return self.o+r*((z-self.o.z)/r.z)
    def depth(self,p):return (p-self.o).dot(self.fw)
    def uv(self,p):
        v=p-self.o
        k=self.F/self.depth(p)
        return 160+v.dot(self.right)*k,68.5-v.dot(self.up)*k

cam=obj('Performance camera',bpy.data.cameras.new('35 mm horizontal gate'))
cam.data.sensor_width=36
cam.data.sensor_fit='HORIZONTAL'
cam.data.clip_start=.028
cam.data.clip_end=32
s.camera=cam
for j in [-1,1]:
    bar=piece('Gate mask',(.2,.055,.0002),black,cam)
    bar.location=(0,j*.05,-.08)
    # Compensate the two physical gate blades for each lens.
    for a,b,f,*unused in views:
        for t in (a,b):
            bar.location.y=j*(.0275+.0799*68.5/f)
            bar.keyframe_insert('location',frame=t)
for i,(a,b,f,*_) in enumerate(views):
    s.timeline_markers.new(['Exchange','Airborne turn','Reverse kick','Counter','Run','Vault','Impact'][i],frame=a)
    for t in range(a,b+1):
        g=Gate(i,t)
        key(cam,t,g.o,g.q@rx(90))
    for t in (a,b):
        cam.data.lens=f*36/320
        cam.data.keyframe_insert('lens',frame=t)

# ----- Gallery kit -----
def at(u,floor_v,scale):
    # Place a scenic unit by its apparent scale and baseline.
    p=G.pos(u,floor_v,G.F/scale)
    p.z=0
    return p
def block(p,whd,m,q=I,count=4):
    w,h,l=whd
    B.box(p,whd,m,q)
    r=min(w/count*.36,l*.23)
    for i in range(count):
        for j in ([-.21,.21] if l/h>.7 else [0]):
            a=p+q@V((w*((i+.5)/count-.5),-h*.5,l*j))
            B.rod(a,a-q@Y*(r*.48),r,m,10)
def logo(p,w,h,q=I):
    B.box(p,(w,.024,h),accent,q)
    # Simple raised store signage, cast as one material.
    font=bpy.data.curves.new('Store label','FONT')
    font.body='LEGO'
    font.align_x='CENTER';font.align_y='CENTER'
    font.shear=.19
    font.size=min(w*.345,h*.94)
    font.extrude=.002
    font.materials.append(materials[plaster])
    tag=obj('Exhibition sign',font)
    tag.rotation_quaternion=q@rx(90)
    tag.location=p-q@Y*.016
def glazing(b,p,w,a,h,q=I,m=glass):
    def pt(x,y,z):return p+q@V((x,y,z))
    for x in (-w/2,w/2):
        for y in (-a/2,a/2):
            b.rod(pt(x,y,0),pt(x,y,h),.008,m)
    for z in (h,.008):
        for i in [-1,1]:
            b.rod(pt(-w/2,i*a/2,z),pt(w/2,i*a/2,z),.008,m)
            b.rod(pt(i*w/2,-a/2,z),pt(i*w/2,a/2,z),.008,m)
    # Narrow highlights on the two return panes keep the box visually open.
    for i in [-1,1]:
        b.box(pt(i*w/2,0,h/2),(.004,.035,h),m,q)
        for j in [.07,.11]:
            b.rod(pt(i*w/2-i*j,-a/2,h*.7),pt(i*w/2-i*j*.42,-a/2,h*.93),.004,plaster)
def toys(b,p,w,a,q=I,kind=0):
    if kind==0:
        for j in range(4):
            for k in range(6):
                if j>1 and k in [0,5]:continue
                m=ochre if j==1 or k in [2,3] else accent
                b.box(p+q@V(((k-2.5)*w*.108,.01,(j+.5)*w*.077)),(.105*w,.32*a,.076*w),m,q)
    for j in range(27 if kind else 10):
        b.box(p+q@V((R(-.41,.41)*w,R(-.37,.37)*a,R(.024,.082))), (R(.04,.14),.07,R(.035,.115)),rng.choice(brick+[steel,accent]),q@rz(R(-35,35)))
def plinth(u,v,wid,ht,angle=0,kind=0):
    scale=ht/.70
    p=at(u,v,scale)
    q=rz(angle)
    w=wid/scale/(1+abs(sin(radians(angle)))*.55)
    a=w*.82
    B.box(p+Z*.014,(w*.94,a*.96,.028),steel,q)
    B.box(p+Z*.31,(w*.86,a*.88,.59),ivory,q)
    B.box(p+Z*.592,(w*.91,a*.92,.038),concrete,q)
    B.box(p+Z*.661,(w,a,.134),plaster,q)
    logo(p-q@Y*(a*.44+.012)+Z*.424,min(.34,w*.32),.206,q)
    glazing(B,p+Z*.73,w*.96,a*.96,.50,q)
    toys(B,p+Z*.74,w,a,q,kind)
def bunch(p,r=.17):
    for i in range(7):
        a=i*2.39
        dp=V((cos(a)*r*1.65,sin(a)*r*1.3,r*(i%3-1)*1.4))
        B.ball(p+dp,(r,r,r*1.06),brick[i%5])
        B.rod(p+dp,p+Z*.52,.006,ivory,5)
def gantry(u,v,scale,top,sgn,rack=True):
    p=at(u,v,scale)
    h=G.pos(u,top,G.F/scale).z
    for offset in (-.133,0,.133):
        B.box(p+X*offset+Z*(h/2),(.032,.038,h),steel)
    B.box(p+Z*.012,(.345,.078,.024),steel)
    if not rack:return
    for j in [0,.125]:
        B.rod(p+Z*(h+j),p+Z*(h+j)+V((sgn*6,0,2.9)),.025,steel)
    for f in [1.1,2.7,4.4]:
        c=p+V((sgn*f,0,f*.483-.038))+Z*h
        B.rod(c,c-Z*.13,.024,deep)
        B.ball(c-Z*.155,.068,plaster)
    block(p+Z*h,(.76,.30,.32),ochre,count=4)
    bunch(p-Z*.48+Z*h,.159)
    c=p+Z*(h+.8)
    B.box(c,(.82,.78,.64),accent,rz(29))
    logo(c-rz(29)@Y*.397,.8,.58,rz(29))
    logo(c-rz(-61)@Y*.416,.76,.58,rz(-61))
    for dx in [-.22,.22]:
        base=p+X*dx+Z*(h+.16)
        B.box(base+Z*.154,(.196,.11,.296),accent if dx<0 else sky)
        B.ball(base+Z*.39,(.093,.094,.105),ochre)
        for f in [-1,1]:
            B.rod(base+Z*.26+X*f*.08,base+Z*.173+X*f*.162,.042,ochre)
def column(u,wid,scale):
    p=at(u,111,scale)
    w=wid/scale*.85
    B.box(p+Z*2.7,(w,w*.69,5.4),concrete)
    for h in [.38,1.65,3.36,5.18]:
        B.box(p+Z*h,(w+.024,w*.69+.024,.043),steel)
    c=p-Y*(w*.345+.015)+Z*2.37
    B.box(c,(w*.85,.03,1.29),sky if u<160 else ochre)
    for h in [0,.45]:
        B.box(c-Y*.02+Z*(h-.23),(w*(.63-h*.42),.028,.154),ivory)
def stack(u,v,wid,ht):
    sc=ht/3.5
    p=at(u,v,sc)
    unit=wid/sc/11
    q=rz(20)
    for j in range(13):
        n=10-int(j*.53)
        for k in range(n):
            c=p+q@X*((k-(n-1)*.5)*unit)+Z*((j+.5)*3.5/13)
            m=(sky,accent,steel,ochre)[j%4]
            B.box(c,(unit*.97,.47,.265),m,q)
            B.box(c-q@Y*.24,(unit*.61,.019,.165),ivory,q)
            B.box(c-q@Y*.25,(unit*.44,.012,.05),m,q)
        B.box(p+Z*((j+1)*3.5/13),(unit*(n+.17),.55,.027),accent if j%2 else steel,q)
def brickwall(u,cy,w,pitch,depth,n):
    sc=G.F/depth
    ww=w/sc;hh=pitch/sc
    c=G.pos(u,cy,depth)
    B.box(c+Y*.18,(ww*(n*2+2),.32,hh*16),ivory)
    for i in range(-n,n+1):
        p=c+X*i*ww
        if i%4==0:
            for j in range(-1,2):
                logo(p+Z*(j*hh*3.05),ww*.978,hh*1.91)
        elif i%4!=2:
            for j in range(-6,7):
                m=[accent,jade,steel,ochre][(j+i*2)%4]
                a=p+Z*(hh*(j-.5))
                if j%2==0:
                    block(a,(ww*.996,.115,hh*.98),m,I,5)
                else:B.box(a,(ww*.996,.115,hh*.98),m)
def canopy(u,base,wide,dep,flag_u,flag_v):
    # suspended decorative balloon net, with a shallow cable of signs below
    sc=G.F/dep
    p=G.pos(u,base,dep)
    a=wide*.5/sc
    for j in range(7):
        rad=a*(j/6)**.70
        h=.49*a*(j/6)**1.3
        n=max(2,int(j*5.7))
        for i in range(n):
            x=i*2*pi/n+R(-.05,.05)
            c=p+V((rad*cos(x),rad*sin(x)*.65,h+R(-.045,.045)+.09*a))
            B.ball(c,(.11*a,.11*a,.121*a),rng.choice(brick),n=10)
    for j in [-1,0,1]:
        last=None
        for i in range(-16,17):
            x=i/16
            c=p+V((a*x,j*.33*a,.47*x*x*a+.054*a*j*j))
            if last is not None:B.rod(last,c,.009,concrete)
            last=c
    last=None
    for i in range(-16,17):
        x=flag_u+14*i
        y=flag_v-.00204*(x-flag_u)**2
        depth=5.5-.008*abs(x-flag_u)
        c=G.pos(x,y,depth)
        q=ry(-.224*(x-flag_u))@rx(7)
        w=11.6*depth/G.F
        B.box(c,(w,.013,w*.72),accent,q)
        B.box(c-q@Y*.008,(w*.62,.009,w*.205),ivory,q)
        a=c+q@Z*(w*.37)
        if last is not None:B.rod(last,a,.008,concrete)
        last=a
def atrium(u,base,height):
    d=G.F/(height/3.16)
    p=at(u,base,G.F/d)
    B.box(p+Z*.19,(8.8,1.65,.38),accent)
    B.box(p+Z*.402,(8.91,1.81,.061),leaf)
    # Stepped island and foliage
    for k in range(3):
        c=p-Y*(.56+k*.46)
        B.box(c+Z*(.29-k*.099),(4.6-k*.3,.94,.57-k*.198),leaf)
        for j in range(19):
            r=R(.137,.32)
            a=c+V((R(-1.89,1.89),R(-.32,.32),.6-k*.19+R(.02,.21)))
            B.ball(a,(r,r*.89,r*.94),rng.choice([leaf,jade,leaf]),n=8)
            B.ball(a+Z*(r*.65),(.072,.088,.217),jade,ry(R(-77,77)),8)
    # Block-built dinosaur sculpture
    p=p-Y*.36
    for j in range(12):
        z=.54+.213*j
        w=[.95,1.09,1.08,.9,.75,.64,.45,.405,.41,.69,.86,.72][j]
        c=p+Z*z-X*(.0 if j<9 else .19)
        B.box(c,(w,.46,.221),leaf)
        if j<8:B.box(c-Y*.24-X*(w*.29),(.24,.072,.216),jade)
        if j%2:B.box(c+X*(w*.5),(.169,.27,.175),accent)
    B.box(p-X*.66+Z*1.646,(.91,.30,.168),leaf)
    B.box(p-X*.61+Z*2.58,(.65,.42,.171),leaf)
    B.box(p+X*.95+Z*1.1,(1.28,.41,.26),leaf,ry(-21))
    B.box(p-X*.335-Y*.26+Z*2.86,(.087,.04,.104),ivory)
def windows():
    center=G.o.x
    B.box((center,13.6,3.4),(34,.19,7),window)
    for j in range(-9,10):
        B.box((center+j*1.83,13.46,3.6),(.056,.1,7.2),steel)
        for k in range(3):
            B.box((center+j*1.83+.92,13.48,1.02+1.75*k),(1.76,.065,1.69),rng.choice([window,concrete,window,ivory]))
    for h in [1.9,3.66,5.42]:
        B.box((center,13.32,h),(34,.22,.063),steel)
    B.box((center,12.35,5.55),(34,.65,3.12),ceiling)
    B.box((center,6,7.1),(35,18,.21),ceiling)
    for k in range(-6,7):
        B.box((center+k*1.66,6,6.89),(.086,18,.22),deep)
def floor_carpet(far):
    B.box((G.o.x,6,-.102),(36,26,.19),stone)
    B.box((G.o.x,far*.5-.85,-.017),(21,far+1.7,.034),carpet)
def money(num,near,far,center,span):
    for _ in range(num):
        x=R(-span,span)
        y=R(near,far)
        if abs(x)<.85 and y<near+(far-near)*.6 and rng.random()<.81:continue
        p=V((G.o.x+center+x,y,R(.006,.021)))
        q=rz(R(0,180))@rx(R(-7,7))
        B.box(p,(.183,.087,.003),rng.choice([paper,ivory,plaster]),q)
        if rng.random()<.45:B.box(p+Z*.002,(.087,.062,.002),stone,q)
def bag(u,v,sc):
    p=at(u,v,sc)
    B.box(p+Z*.065,(.64,.36,.13),deep)
    for i in [-1,1]:
        B.box(p+X*.18*i+Z*.075,(.062,.37,.153),steel)
        B.rod(p+X*.18*i+Z*.144,p+Z*.206,.015,deep)
def side_booth(u,v,sc):
    p=at(u,v,sc)
    B.box(p+Z*1.25,(1.1,.59,2.5),plaster)
    B.box(p-Y*.31+Z*1.31,(.96,.03,2.12),window)
    for i in range(4):B.box(p-Y*.44+Z*(.46+i*.52),(1,.35,.046),plaster)
    for i in range(3):B.ball(p-Y*.48+Z*(.63+i*.52),(.198,.094,.14),brick[i])
    logo(p-Y*.31+Z*2.37,.46,.23)
def dress(i):
    global B,G,collection
    collection=group('Set %02d • Gallery'%(i+1))
    G=Gate(i,views[i][0]);B=Batch()
    windows()
    if i in (0,1,2,3,5):
        floor_carpet([5.6,5.8,5.84,5.75,0,6.09][i])
        if i==0:
            atrium(104,111,72)
            column(17,36,29);column(191,34,31)
            brickwall(315,52,21,15,8.15,3)
            gantry(-9,119,40,35,-1);gantry(261,116,39,41,1)
            plinth(38,122,65,35,31);plinth(144,118,48,25,-15,1)
            plinth(253,118,37,29,-15,1);plinth(293,114,27,19,4,1)
            plinth(204,116,31,21,0,1)
            canopy(132,21,119,4.26,147,29)
            money(410,2.62,4.72,.2,2);bag(257,126,55)
        elif i==1:
            atrium(271,112,73)
            column(199,33,31);column(138,28,25)
            brickwall(11,59,23,16,11.8,6)
            stack(93,110,64,83)
            gantry(36,162,137,-32,1,False);gantry(71,121,49,19,1,False)
            gantry(174,115,37,54,-1)
            plinth(164,119,44,27,16);plinth(250,121,40,29,-18,1)
            plinth(201,114,27,19,0,1)
            canopy(249,18,109,4.8,242,29)
            money(281,2.62,4.45,1.2,1.5)
        elif i==2:
            atrium(113,119,73)
            column(29,35,32);column(201,35,29)
            brickwall(337,49,23,14,8.93,3)
            side_booth(304,121,32)
            gantry(-32,143,55,30,-1);gantry(13,126,39,41,-1);gantry(269,124,36,40,1)
            plinth(44,134,54,35,7);plinth(135,125,36,28,-4,1)
            plinth(244,133,62,32,-21,1);plinth(211,126,28,22,1,1)
            plinth(317,121,30,21,0,1)
            canopy(139,25,126,4.24,141,32)
            money(320,2.87,4.67,.3,1.82);bag(188,135,50)
        elif i==3:
            atrium(230,111,71)
            column(153,34,31);column(290,32,30)
            stack(24,111,83,101)
            gantry(48,127,57,-2,1,False);gantry(120,116,37,31,-1)
            gantry(342,119,40,26,1)
            plinth(162,122,44,27,17);plinth(249,121,37,29,-15,1)
            plinth(340,121,38,28,9,1)
            canopy(227,19,120,4.28,221,30)
            money(333,2.44,4.75,1.7,2.04);bag(291,128,55)
        else:
            atrium(164,126,70)
            column(108,34,31);column(241,35,30)
            brickwall(354,62,24,14,8.33,3)
            brickwall(-35,60,23,15,8.61,2)
            gantry(85,130,35,51,-1);gantry(300,131,41,50,1);gantry(441,155,105,0,1,False)
            plinth(62,134,42,29,12);plinth(106,124,28,22,3,1)
            plinth(153,130,37,28,0,1);plinth(218,127,35,24,0,1)
            plinth(347,127,32,24,-14,1)
            side_booth(272,128,35)
            canopy(148,36,98,4.36,161,51)
            money(501,2.18,4.65,.18,2.69);bag(135,157,79)
    elif i==4:
        floor_carpet(11)
        brickwall(176,34,22,13,10.2,10)
        column(84,52,36);column(332,35,28)
        stack(235,98,65,100)
        gantry(73,119,43,18,-1);gantry(264,106,38,26,-1)
        plinth(250,130,57,34,26)
        plinth(37,93,16,15,-13,1)
        money(331,3.48,6.61,0,1.8)
    else:
        # A straight strip of carpet terminating at the studded wall.
        B.box((G.o.x,6,-.108),(36,26,.20),stone)
        B.box((G.o.x+1.19,4,-.017),(4.31,11.75,.034),carpet,rz(-6))
        brickwall(56,17,33,16,10.55,10)
        column(242,34,26)
        plinth(-3,136,77,45,0,1)
        gantry(298,131,50,29,-1,False);gantry(248,111,33,42,1,False)
        p=at(124,113,29)
        for j in range(6):
            block(p+Z*(.128+j*.25),([1.36,.72,.73,1.35,.75,1.27][j],.36,.25),[leaf,accent,ochre,steel,ochre,accent][j],I,4)
        logo(p-Y*.21+Z*.35,.39,.23)
        for u,sc in [(274,39),(318,52)]:
            p=at(u,117,sc);q=rz(-55)
            B.box(p+Z*1.12,(1.16,.35,2.24),ivory,q)
            B.box(p+Z*1.17-q@Y*.191,(.91,.026,1.72),concrete,q)
            logo(p+Z*2.48-q@Y*.095,.77,.55,rz(-16))
            block(p+Z*2.22,(.67,.31,.27),accent,q)
    B.make('Architecture • %02d'%(i+1))
for i in range(len(views)):dress(i)

# ----- Articulated figures -----
# Profiles give radius in the sagittal / coronal planes per section.  Limb
# profiles run along the local Z axis from proximal joint (0) to distal (1).
def profile(name,rows,material,n=24):
    b=Batch(); b.tube((0,0,0),rows,material,I,n)
    return b.make(name)
def shade_disc(name,w,a):
    b=Batch()
    for i,m in enumerate((steel,shadow)):
        r=1-i*.26
        b.ball((0,0,.0015*i),(w*r,a*r,.001),m,n=16)
    return b.make(name)
def link(ob,t,a,b,x=None):
    v=b-a
    key(ob,t,a,triad(x,v) if x is not None else v.to_track_quat('Z','Y'),(1,1,max(.001,v.length)))
def solve(a,b,pole,L):
    # Two equal-length links; slight softness near extension. A pole point
    # determines the plane, including when a knee crosses the optical axis.
    v=b-a
    u=unit(v)
    p=pole-a
    ortho=p-u*p.dot(u)
    x=min(v.length,.999*L*2)
    y=sqrt(max(.0,L*L-(x*.5)**2))
    return (a+b)*.5+unit(ortho,-Y)*y
def make_hand(name,m,side):
    b=Batch()
    b.tube((0,0,0),[(-.024,.029,.024),(.012,.043,.03),(.066,.047,.027),(.096,.038,.023),(.104,.026,.015)],m,n=16)
    b.ball((.046*side,-.008,.056),(.021,.022,.047),m,ry(26*side),14)
    palm=b.make(name+' palm')
    b=Batch()
    for j in range(4):
        l=[.064,.077,.082,.076][j]
        p=V(((j-1.5)*.0215*side,0,0))
        e=p+V(((j-1.5)*.002*side,-.008,l))
        b.rod(p,e,.0117,m,10)
        b.ball(e,.0118,m,n=10)
    fingers=b.make(name+' fingers',palm)
    fingers.location=(0,.0,.081)
    return palm,fingers
class Actor:
    def __init__(self,name,m,front):
        global collection
        collection=group(name)
        self.name=name
        self.m=m
        self.is_A=(m==red)
        self.chest=profile('Rib cage',[(0,.122,.091),(.16,.146,.11),(.45,.181,.122),(.73,.205,.129),(.85,.206,.12),(.93,.186,.105),(.983,.125,.088),(1,.078,.064)],m,32)
        self.stomach=profile('Abdomen',[(-.10,.127,.085),(.15,.142,.104),(.48,.138,.10),(.72,.142,.105),(1.11,.149,.108)],m)
        self.pelvis=profile('Pelvis',[(-.095,.081,.069),(-.079,.131,.09),(-.037,.161,.113),(.013,.164,.119),(.066,.157,.111),(.111,.136,.1),(.116,.117,.086)],m)
        self.neck=profile('Neck',[(-.17,.079,.073),(.21,.072,.067),(.67,.062,.063),(1.1,.067,.063)],m)
        b=Batch()
        b.tube((0,0,0),[(-.131,.021,.031,-.043),(-.119,.052,.062,-.032),(-.087,.076,.09,-.012),(-.044,.088,.102),(.011,.094,.109,.004),(.054,.091,.103,.006),(.093,.074,.086,.008),(.119,.048,.059,.007),(.131,.017,.023,.006),(.132,.002,.003,.006)],m,n=32)
        b.tube((0,-.104,0),[(-.012,.05,.072),(.004,.05,.072)],front,rx(90),32,False)
        self.head=b.make('Head • flat front disc')
        self.drop=shade_disc('Matte shadow',.48,.274)
        self.parts=[]
        for sign in (-1,1):
            lr='R ' if sign==-1 else 'L '
            def segment(n,profile_list):
                return profile(lr+n,[(z,r,r*ratio) for z,r,ratio in profile_list],m)
            arm=segment('upper arm',[(-.21,.018,1),(-.16,.053,1),(-.07,.072,1),(.08,.08,1),(.29,.075,1),(.55,.065,1),(.78,.056,1),(.96,.05,1),(1.09,.032,1)])
            fore=segment('forearm',[(-.13,.021,1),(-.064,.046,1),(.06,.056,1),(.26,.059,1),(.51,.051,1),(.84,.037,1),(1.03,.032,1)])
            thigh=segment('upper leg',[(-.14,.057,1),(-.05,.091,1),(.16,.102,1),(.42,.095,1),(.72,.076,1),(.96,.064,1),(1.08,.043,1)])
            shin=segment('lower leg',[(-.12,.029,1),(-.062,.057,1),(.021,.064,1),(.14,.063,1),(.33,.073,1),(.51,.064,1),(.79,.044,1),(.98,.041,1),(1.044,.033,1)])
            foot=profile(lr+'foot',[(-.074,.043,.099,-.061),(-.067,.054,.13,-.069),(-.044,.056,.139,-.072),(-.019,.053,.133,-.069),(.006,.047,.083,-.023),(.036,.039,.043)],m)
            hand,fingers=make_hand(lr,m,-sign)
            contact=shade_disc(lr+'contact',.115,.181)
            self.parts.append((arm,fore,hand,fingers,thigh,shin,foot,contact))
    def pose(self,t,g,k,opt):
        S,u,v,hx,hy,yaw,look,rw,rv,lw,lv,rkx,rky,rax,ray,lkx,lky,lax,lay=k
        d=g.F/S
        root=g.pos(u,v,d)
        def param(name,default):
            return spline(opt[name],t) if name in opt else default
        xy=V((hx-u,v-hy)).length/S
        bend=clamp(sqrt(max(0,.72**2-xy**2)),.06,.48)
        dz,tilt,roll=param('nod',[-bend*cos(radians(yaw)),4,0])
        head=g.pos(hx,hy,d+dz)
        axis=unit(head-root)
        theta=g.q.to_euler().z*180/pi
        side=rz(yaw+theta)@X
        # Parallel transport the lateral axis when the trunk is horizontal.
        q=triad(side,axis)
        across=q@X;front=q@(-Y)
        lower_yaw=param('hips',[yaw])[0]
        hip_q=triad(rz(lower_yaw+theta)@X,unit(axis+Z*.24))
        sideH=hip_q@X
        shoulder=root.lerp(head,.706)-front*.025
        belly=root.lerp(shoulder,.307)-front*.015
        key(self.pelvis,t,root,hip_q)
        link(self.stomach,t,root+axis*.028,belly+axis*.049,across)
        link(self.chest,t,belly-axis*.01,shoulder+axis*.079,across)
        link(self.neck,t,shoulder,head,across)
        hq=rz(look+theta)@rx(tilt)@ry(roll)
        if "arc" in opt:hq=ry(param("arc",[0])[0])@hq
        key(self.head,t,head,hq)
        ground=V((root.x+.043,root.y+.006,.002))
        weight=clamp((1.76-root.z)*1.2,.46,1.0)
        key(self.drop,t,ground,I,(weight,weight,1))
        ankles=param('ankle_depth',[None,None])
        wrists=param('hand_depth',[None,None])
        poles=param('elbows',[None]*4)
        toes=param('feet',[None]*4)
        curls=param('grip',[53,53])
        for j,sign in enumerate((-1,1)):
            arm,fore,hand,fingers,thigh,shin,foot,contact=self.parts[j]
            wx,wy,kx,ky,ax,ay=((rw,rv,rkx,rky,rax,ray),(lw,lv,lkx,lky,lax,lay))[j]
            a=shoulder+across*(.196*sign)
            b=root+sideH*(.096*sign)
            r=g.ray(wx,wy)
            arm_depth=g.depth(a)+clamp(front.dot(g.fw)*.25,-.28,.28)
            if wrists[j] is not None:arm_depth=d+wrists[j]
            end=g.pos(wx,wy,arm_depth)
            if 'touch' in opt and t in opt['touch']:
                end=opt['touch'][t][j]
            # Hand centre marks are constrained by the available reach.
            if (end-a).length>.769:end=a+unit(end-a)*.769
            pole=a+across*(.195*sign)-Z*.34-front*.21
            if poles[2*j] is not None:
                pole=g.pos(*poles[j*2:j*2+2],g.depth(a)+sign*across.dot(g.fw)*.11)
            # A planted palm must support from its heel; keep the fingers
            # tangent to the carpet instead of driving them into the floor.
            floor_hold = ((self.is_A and j==0 and 114<=t<=118)
                     or (not self.is_A and (43<=t<=48 or 169<=t<=175
                         or (183<=t<=187) or (j==0 and 188<=t<=195))))
            if floor_hold:
                end.z=.044
            el=solve(a,end,pole,.339)
            if el.z<.068:
                # Slide the pole around the line between shoulder and
                # palm onto the intersection with the horizontal plane.
                line=unit(end-a)
                mid=(end+a)*.5
                ortho=unit(line.cross(Z),X)
                vert=unit(ortho.cross(line),Z)
                radius=(el-mid).length
                elev=clamp((.068-mid.z)/max(.001,vert.z),-radius,radius)
                lateral=sqrt(max(0,radius**2-elev**2))
                sense=1 if ortho.dot(el-mid)>0 else -1
                el=mid+vert*elev+ortho*(lateral*sense)
                el.z=max(el.z,.068)
            vec=unit(end-el)
            wrist=end-vec*.074
            if floor_hold:
                wrist=end+Z*.009
            link(arm,t,a,el)
            link(fore,t,el,wrist)
            handq=triad(vec.cross(unit(-across*sign-front*.36)),vec)
            if 'palms' in opt:
                ht=param('palms',[])[j*3:j*3+3]
                if ht[0] is not None:handq=rz(ht[0]+theta)@rx(ht[1])@ry(ht[2])
            if floor_hold:
                handq=rz(theta+sign*18)@rx(96)
            key(hand,t,wrist,handq)
            fingers.rotation_quaternion=rx(-4 if floor_hold else curls[j])
            fingers.keyframe_insert('rotation_quaternion',frame=t)
            # Constrain the ankle to the floor on the supporting beats.
            depth=g.depth(b)
            if ankles[j] is not None:depth=d+ankles[j]
            ankle=g.pos(ax,ay,depth)
            ankle.z=max(.075,ankle.z)
            # A narrow soft contact band locks loaded feet without
            # affecting the free ankle during a jump.
            if ankle.z<.131:
                ankle.z=.075+max(0,ankle.z-.108)*2.43
            guide=g.pos(kx,ky,(depth+g.depth(b))*.5)
            guide+=g.fw*clamp((hip_q@(-Y)).dot(g.fw)*.16,-.15,.15)
            if (ankle-b).length>.93:
                ankle=b+unit(ankle-b)*.93
            knee=solve(b,ankle,guide,.431)
            # Keep the on-screen knee target while retaining the spatial bend.
            gk=g.pos(kx,ky,g.depth(knee))
            knee=knee.lerp(gk,.34)
            knee.z=max(.066,knee.z)
            link(thigh,t,b,knee)
            link(shin,t,knee,ankle)
            direction=lower_yaw+sign*10
            pitch=clamp((ankle.z-.075)*97,0,55)
            if toes[2*j] is not None:direction,pitch=toes[2*j:2*j+2]
            if ankle.z<.115:pitch=clamp(pitch,-10,clamp((ankle.z-.075)*280,0,20))
            fq=rz(direction+theta)@rx(pitch)
            ankle.z=max(ankle.z,.052*cos(radians(pitch))+.192*sin(radians(pitch)))
            key(foot,t,ankle,fq)
            sh=clamp(1.5-ankle.z*6,.003,1)
            key(contact,t,V((ankle.x,ankle.y,.003))-(rz(direction+theta)@Y)*.06,rz(direction+theta),(sh,sh,1))

A=Actor('A • Terracotta',red,redfront)
C=Actor('B • Petrol blue',blue,bluefront)
def perform(actor,index,keys,**opt):
    rows=[list(map(float,r.split())) for r in keys.strip().splitlines() if r.strip()]
    for row in rows:assert len(row)==20,(actor.name,row)
    a,b=views[index][0:2]
    assert rows[0][0]==a and rows[-1][0]==b
    for t in range(a,b+1):
        actor.pose(t,Gate(index,t),spline(rows,t),opt)
# Rows: frame | image scale | pelvis | head | thorax yaw, gaze yaw |
# right and left hand centres | right knee & ankle | left knee & ankle.
# Ancillary knots describe axial roll, reach, occluded joint depths and feet.

# 1. Low wide view. The red performer completes a turn, then checks the
# return with both hands. The blue performer drops out of the upper arc.
perform(A,0,"""
1 78 151 67 144 18  38 74  103 59 188 17  150 85 137 124 164 66 162 92
3 77 149 70 151 18  48 78  104 54 177 39  146 92 137 125 160 90 155 121
5 76 149 74 159 20  81 87  148 39 174 65  147 100 136 127 163 100 158 125
7 75 153 73 164 19  125 102 194 37 166 62 163 99 138 126 163 92 164 123
9 74 162 67 161 20  172 123 182 56 127 28 183 81 166 107 160 97 175 128
10 74 163 65 161 20 181 119 184 51 127 28 192 61 198 81 160 96 176 128
11 74 162 64 161 19 193 121 184 49 124 26 193 61 218 66 161 96 176 129
12 74 161 63 162 19 199 120 185 47 133 30 192 58 222 59 161 95 177 129
13 74 160 63 166 19 204 122 183 43 142 35 189 54 213 53 162 95 178 129
15 74 162 66 165 19 216 137 178 40 144 44 169 70 154 82 162 96 178 129
17 75 163 67 160 16 238 234 158 39 141 48 146 89 129 108 164 97 179 130
19 76 162 70 157 14 288 318 143 42 169 56 144 93 128 128 168 99 180 131
21 77 161 74 160 21 355 403 162 51 147 39 146 98 131 132 175 103 177 133
23 77 160 78 164 27 387 438 169 55 175 38 145 101 132 133 178 106 174 134
25 77 160 78 161 25 405 441 174 43 178 31 145 100 131 133 178 106 175 135
27 78 159 77 161 25 413 441 183 51 186 42 148 100 130 133 176 107 176 135
29 79 158 74 163 22 424 443 183 68 181 54 145 101 130 134 173 105 178 136
31 79 154 79 169 27 431 441 191 53 176 65 145 102 129 134 169 106 177 136
33 78 151 82 171 31 456 445 194 52 179 80 143 104 127 136 168 107 173 136
35 79 153 85 172 34 401 431 131 52 190 72 144 107 128 136 173 113 164 136
37 80 157 69 169 16 351 348 131 66 176 26 140 100 129 134 170 99 163 136
38 80 159 57 171 6 304 268 135 53 145 25 140 88 125 124 170 92 165 135
40 79 158 47 159 -4 214 179 177 47 143 23 162 76 182 106 137 67 142 95
""",hips=[(1,37),(5,70),(9,163),(13,204),(17,248),(21,359),(27,393),(33,416),(35,391),(38,313),(40,218)],
ankle_depth=[(1,.09,.34),(4,0,.24),(7,-.15,.21),(9,-.22,.08),(11,.06,.04),(13,.22,.04),(17,.31,.04),(21,.0,.11),(31,-.07,.06),(37,-.03,.03),(40,-.07,.14)],
hand_depth=[(1,-.1,0),(6,-.09,.16),(11,.11,.33),(16,.15,.31),(20,-.29,-.34),(25,-.11,.14),(29,-.12,.13),(33,.07,.2),(35,-.26,.06),(40,.2,.14)],
elbows=[(1,123,47,169,30),(4,124,43,169,51),(7,180,41,148,56),(9,174,60,129,44),(13,178,48,144,42),(17,183,56,139,49),(21,142,52,178,56),(25,159,57,171,59),(29,160,69,170,55),(33,177,60,159,76),(35,143,52,171,79),(38,139,52,158,49),(40,180,43,140,19)],
feet=[(1,46,47,86,56),(5,55,0,65,0),(9,111,45,188,0),(11,96,-8,183,0),(13,91,-15,188,0),(17,236,42,230,0),(21,382,0,417,0),(33,384,0,431,0),(37,344,0,379,0),(40,190,51,218,32)],
nod=[(1,-.18,12,9),(7,.04,0,4),(11,.22,7,-7),(16,.26,5,0),(19,-.03,-4,0),(25,-.06,4,4),(33,-.18,13,3),(37,-.12,-7,-8),(40,.1,0,0)])
perform(C,0,"""
1 73 215 75 241 39 -39 -69 205 70 227 36 207 99 232 129 214 99 231 125
3 73 218 77 233 35 -45 -81 199 61 217 34 204 98 224 128 215 99 232 120
5 72 217 80 222 31 -56 -84 196 60 211 43 200 103 215 130 208 97 227 117
7 73 219 76 217 35 -69 -82 199 62 226 30 207 102 210 129 211 104 223 127
9 74 229 72 210 33 -63 -75 200 48 211 14 215 100 209 128 226 100 233 125
11 73 231 69 214 32 -52 -73 186 47 198 16 222 98 218 129 234 97 247 124
13 72 233 69 217 31 -66 -80 197 50 198 33 221 98 224 129 243 94 259 125
15 72 234 71 222 34 -84 -83 201 42 213 44 217 99 222 129 245 99 259 127
17 71 229 75 222 39 -132 -94 213 57 211 61 224 103 240 130 248 101 259 126
19 71 230 74 216 37 -186 -207 248 45 220 53 244 98 258 125 220 102 225 133
21 72 230 71 219 34 -241 -294 211 52 248 49 251 88 261 121 231 103 231 132
23 72 228 68 217 30 -316 -397 234 46 263 61 245 72 251 91 229 101 224 132
24 73 227 67 217 29 -364 -421 230 46 264 60 220 61 219 73 225 99 223 132
25 73 226 68 217 32 -388 -427 222 52 263 60 207 62 186 39 228 100 226 132
26 74 226 69 216 34 -396 -428 212 54 266 61 205 63 184 42 228 100 228 132
27 74 226 70 216 35 -401 -423 210 55 268 60 203 66 185 49 229 101 229 133
29 74 223 76 217 38 -401 -429 207 57 267 61 203 76 185 68 231 104 232 134
31 75 214 85 215 42 -397 -433 194 63 252 56 193 87 195 110 219 114 229 137
33 75 211 91 212 48 -403 -438 182 72 233 62 193 113 197 136 215 117 224 136
35 75 210 96 204 53 -447 -451 181 74 189 55 193 119 198 137 211 121 222 138
37 75 211 100 201 61 -511 -476 226 85 185 88 217 125 230 143 198 122 195 142
39 76 208 106 210 74 -547 -534 235 96 191 119 226 128 247 144 208 137 215 147
40 76 204 111 212 86 -559 -584 233 107 194 133 236 126 258 135 203 134 215 147
""",hips=[(1,-49),(7,-53),(14,-66),(17,-106),(20,-203),(23,-311),(25,-398),(30,-406),(35,-438),(40,-550)],
ankle_depth=[(1,.07,.28),(5,-.13,.21),(11,-.11,.19),(15,-.19,.12),(19,.25,-.06),(22,-.17,-.04),(24,-.51,-.02),(26,-.15,-.02),(29,-.03,-.02),(33,.05,-.2),(37,.1,-.11),(40,-.23,.03)],
hand_depth=[(1,.12,-.16),(6,.12,-.22),(11,-.07,-.21),(15,-.02,-.22),(19,.24,.18),(23,-.28,-.07),(26,-.19,-.2),(31,.06,-.15),(35,-.16,-.1),(40,.08,.14)],
feet=[(1,-57,14,-56,24),(7,-58,0,-55,0),(14,-72,0,-72,0),(18,-135,0,-118,0),(21,-287,27,-247,0),(24,-383,14,-335,0),(25,-431,-27,-345,0),(28,-434,-13,-348,0),(31,-408,41,-366,0),(35,-440,0,-442,0),(40,-532,24,-477,9)],
nod=[(1,.32,-45,-11),(4,.14,-16,-4),(7,-.28,5,4),(12,-.24,13,0),(17,.21,8,-3),(21,.19,-14,-5),(27,.25,2,0),(31,-.2,6,0),(36,.19,25,0),(40,.42,51,11)])

# 2. Wider reverse angle, retracing the take-off with a foreground floor roll.
perform(A,1,"""
41 56 154 85 148 45 258 231 141 66 125 47 160 102 166 128 150 102 143 122
42 56 154 78 149 40 226 190 151 61 134 43 159 98 170 125 149 91 144 106
43 56 154 71 150 35 184 146 167 58 145 46 154 93 171 110 145 85 151 103
44 56 153 67 153 31 154 116 162 56 152 44 156 82 171 98 141 80 148 96
45 57 151 65 158 33 127 100 149 52 159 44 165 72 169 89 144 81 143 92
47 57 149 65 164 39 91 82 136 54 162 52 171 60 191 63 150 80 160 88
49 57 149 65 164 42 74 77 133 56 160 54 171 59 191 54 151 83 160 97
50 58 149 66 163 42 62 72 132 58 169 54 170 61 179 59 155 86 161 106
51 58 150 68 163 43 45 70 129 60 175 57 164 67 155 65 157 91 164 114
52 59 151 72 160 45 32 64 131 63 175 64 151 70 130 74 158 94 165 123
54 60 151 80 156 48 35 74 147 76 174 59 139 82 117 92 161 99 164 124
56 60 147 85 155 51 49 76 149 72 170 68 135 95 112 110 162 102 164 124
58 59 146 89 156 54 58 74 140 71 171 66 133 106 119 127 164 105 163 124
60 59 146 95 151 60 44 72 138 72 163 84 133 108 119 127 166 106 162 124
62 59 145 97 151 65 40 71 134 83 168 86 132 108 119 126 166 107 161 124
64 59 146 97 154 65 65 79 137 90 173 83 131 109 119 126 165 107 161 124
66 60 151 95 159 66 98 86 149 83 164 87 143 107 122 123 163 110 161 124
""",nod=[(41,.05,7,0),(43,.18,3,0),(47,-.23,20,-6),(51,-.3,24,1),(55,-.2,17,8),(60,-.16,5,0),(66,.18,7,0)],
feet=[(41,-102,4,-141,18),(43,-157,54,-185,51),(45,-233,39,-241,58),(47,-269,0,-257,66),(49,-281,-18,-286,63),(51,-322,-22,-291,52),(53,-392,6,-291,1),(56,-407,21,-292,0),(59,-353,0,-292,0),(66,-289,44,-290,0)],
ankle_depth=[(41,-.12,.05),(44,-.09,.17),(47,-.17,.2),(49,-.21,.1),(51,-.62,.06),(53,-.52,.14),(56,-.27,.14),(59,-.09,.14),(66,-.11,.19)],
hand_depth=[(41,.06,-.1),(44,-.18,.16),(49,-.17,.24),(54,-.28,0),(59,-.2,.08),(66,-.23,.09)])
perform(C,1,"""
41 86 198 112 227 74 110 99 238 111 224 132 201 135 226 147 187 133 177 142
43 88 198 113 234 93 67 68 225 143 232 137 189 134 173 146 210 132 225 147
45 87 198 113 216 110 24 18 193 141 226 140 183 124 156 131 207 135 201 145
47 86 197 112 208 113 -6 -16 192 142 226 140 183 119 156 126 201 132 183 144
49 85 198 111 197 98 -38 -47 192 135 224 140 190 132 173 144 209 123 219 141
51 83 206 110 191 80 -79 -66 181 107 213 132 183 113 181 136 217 130 232 139
53 82 207 108 192 66 -117 -87 194 87 181 88 211 129 232 138 181 113 180 136
55 81 209 105 196 62 -136 -104 217 87 181 89 224 120 236 137 182 111 180 136
57 81 208 98 202 59 -153 -114 233 93 180 83 226 114 236 137 187 113 181 137
59 81 206 100 203 59 -161 -118 231 92 181 88 226 114 237 137 188 113 182 137
61 81 206 91 204 48 -162 -118 222 78 182 77 226 112 237 136 187 111 183 136
63 81 207 72 204 21 -157 -109 213 48 171 46 224 103 236 135 191 103 184 136
64 82 206 62 201 12 -148 -108 204 37 178 32 224 94 236 126 191 94 185 130
66 83 203 57 200 14 -116 -89 190 30 185 19 209 78 228 91 188 80 188 111
""",nod=[(41,.22,40,14),(43,-.28,57,28),(46,-.61,69,9),(49,-.53,42,-9),(52,-.18,17,0),(57,.32,8,-4),(63,.17,7,0),(66,.34,-5,0)],
hips=[(41,92),(45,18),(49,-37),(52,-110),(57,-149),(63,-151),(66,-107)],
ankle_depth=[(41,-.07,.44),(45,.52,.01),(47,.6,.04),(51,.26,-.17),(53,-.16,.27),(55,-.14,.27),(61,-.17,.21),(66,.18,-.23)],
elbows=[(41,212,108,216,111),(43,211,114,227,110),(46,190,123,222,122),(48,184,126,221,121),(50,180,103,220,119),(52,185,106,212,102),(55,221,96,191,94),(58,232,87,176,80),(62,233,72,175,67),(66,200,35,180,39)],
hand_depth=[(41,-.27,.09),(43,-.18,-.26),(46,-.56,-.56),(49,-.36,-.3),(51,.11,-.26),(53,.23,-.22),(57,.16,.03),(63,.21,.07),(66,.15,-.18)],
grip=[(41,24,29),(43,6,4),(48,2,2),(52,27,34),(57,60,54),(66,44,42)],
feet=[(41,87,24,66,23),(47,-80,15,-10,46),(50,-65,42,-8,20),(53,-112,18,-95,0),(61,-149,0,-105,0),(66,-127,54,-85,35)])

# 3. Close low angle following the performers as A backs into the foreground.
perform(A,2,"""
67 83 133 68 146 23 123 114 186 46 165 56 165 70 194 71 129 107 138 142
69 84 134 71 147 22 125 110 181 48 170 55 166 72 195 77 132 109 139 144
71 85 136 76 148 22 127 119 173 40 163 43 167 83 198 105 135 113 140 147
73 86 140 79 146 21 154 129 178 30 169 44 168 95 188 128 140 117 139 148
75 87 144 81 144 22 160 134 178 34 171 52 164 111 171 145 139 117 139 149
77 89 144 82 151 29 148 135 174 42 168 55 166 116 173 151 145 117 144 152
79 91 143 83 152 31 139 123 198 25 167 56 171 117 184 153 145 119 145 151
81 94 143 85 157 32 135 121 215 14 171 55 176 117 189 154 146 120 147 154
83 94 145 83 161 31 126 114 189 48 149 65 178 116 187 158 148 119 145 153
85 95 146 84 164 32 117 107 167 86 174 51 178 119 185 158 151 119 144 153
87 98 143 88 161 27 119 105 183 61 162 49 182 115 177 160 145 119 126 159
89 99 139 93 153 25 135 120 201 29 140 64 177 127 156 165 138 124 119 162
91 101 135 90 150 19 149 115 205 -5 106 30 161 125 153 167 129 125 114 167
93 104 127 88 161 14 126 118 191 14 110 58 152 128 155 171 120 126 102 166
95 109 120 87 156 11 103 107 174 66 138 72 151 128 159 172 110 127 91 169
97 111 113 90 147 9 124 113 180 59 130 74 143 127 161 177 104 132 88 174
99 115 106 93 149 7 141 111 205 42 104 64 137 131 158 177 95 132 77 175
101 120 103 96 145 6 131 107 190 8 147 79 128 132 148 178 90 134 70 175
103 122 98 98 142 6 111 93 177 21 134 94 127 136 139 179 81 137 66 179
104 124 98 99 134 6 103 85 151 49 127 93 126 139 133 182 81 138 64 178
105 125 100 99 129 5 102 97 144 96 129 77 132 142 138 184 84 141 67 181
106 124 103 97 117 5 134 138 165 97 77 41 132 141 134 182 82 139 68 181
108 122 103 95 90 0 206 221 172 37 29 51 125 143 139 185 80 140 75 179
110 119 101 92 86 -5 283 306 102 35 56 55 99 140 101 183 78 133 57 179
111 118 101 92 88 -2 326 362 61 16 119 33 79 135 63 176 116 142 116 179
""",nod=[(67,.26,16,2),(73,.13,3,0),(78,.25,11,4),(83,.24,11,3),(87,.23,8,6),(91,.28,13,7),(95,.15,11,8),(99,.2,12,11),(103,.19,26,11),(105,.12,27,11),(108,.08,-18,-18),(111,-.14,0,-12)],
hips=[(67,136),(75,164),(82,155),(86,135),(90,134),(96,122),(101,132),(105,134),(108,190),(111,295)],
hand_depth=[(67,.29,.38),(71,.21,.43),(75,.25,.39),(79,.33,.5),(82,.31,.42),(85,.15,.45),(88,.29,.4),(91,.29,.2),(95,.02,.26),(99,.48,.22),(101,.2,.55),(104,.16,.51),(105,-.14,.43),(108,.31,.03),(111,-.38,-.47)],
ankle_depth=[(67,.11,.03),(72,.32,.03),(78,.08,.17),(84,-.23,.12),(91,-.18,.21),(96,-.17,.23),(105,-.18,.27),(111,-.04,.08)],
feet=[(67,94,1,150,1),(71,106,35,153,0),(75,121,13,159,0),(82,135,0,161,0),(96,75,0,162,0),(105,115,0,155,0),(111,257,0,309,0)])
perform(C,2,"""
67 73 194 68 192 25 -36 -46 162 53 185 14 185 57 173 81 195 96 194 128
69 74 194 59 190 20 -36 -49 157 51 181 9 177 49 171 66 194 86 197 107
71 75 193 53 185 20 -33 -48 163 42 173 5 172 50 165 56 199 79 195 96
73 75 193 56 184 22 -22 -53 167 31 169 13 170 51 158 50 194 73 191 87
75 76 192 58 190 23 -18 -46 169 20 178 34 171 62 166 49 183 74 172 99
77 77 192 68 195 32 -14 -43 179 6 218 53 173 76 168 62 181 93 177 125
79 77 193 83 202 40 -13 -42 181 30 239 71 178 93 184 100 191 112 196 141
81 78 201 89 206 51 -18 -35 183 58 252 77 183 114 184 140 206 114 206 143
83 77 210 93 205 55 -42 -39 178 80 242 79 196 112 198 141 211 110 213 143
85 76 219 94 206 55 -53 -56 180 88 192 85 204 116 208 139 213 112 219 141
87 76 220 93 201 49 -89 -68 181 80 194 74 210 117 208 140 220 115 224 141
89 76 221 87 210 46 -160 -117 242 34 203 92 237 112 240 140 214 111 215 139
91 78 221 85 218 41 -205 -221 263 18 197 98 239 112 240 141 214 109 211 140
93 80 222 89 230 41 -262 -318 238 47 229 53 234 110 229 141 217 115 212 143
95 81 222 95 221 45 -330 -399 185 77 275 61 216 117 198 146 244 121 246 143
97 83 222 95 209 46 -369 -410 183 67 241 54 202 119 193 145 242 116 249 144
99 84 220 94 206 45 -395 -411 180 50 214 65 196 119 190 145 244 116 263 143
101 85 218 89 205 44 -414 -419 184 78 191 66 196 117 190 148 250 106 278 128
102 85 217 87 205 44 -422 -422 181 71 191 58 198 117 192 148 247 94 264 99
103 86 219 86 210 42 -431 -423 194 58 206 37 201 116 197 149 187 69 160 51
104 87 219 85 213 40 -436 -424 209 49 201 23 201 118 199 151 184 61 143 43
105 88 219 86 218 43 -442 -431 214 65 199 22 203 119 202 151 183 64 140 57
106 89 219 88 222 45 -459 -433 224 68 196 22 204 120 201 151 184 70 152 67
108 90 213 88 230 46 -488 -458 236 69 189 33 212 120 207 152 185 99 171 116
110 90 209 91 229 58 -523 -499 243 91 192 57 216 125 213 154 196 120 191 150
111 89 210 94 232 61 -530 -518 229 107 196 64 217 125 215 155 199 122 193 151
""",nod=[(67,.18,20,-6),(72,.37,12,-6),(76,.31,14,0),(80,.17,6,0),(85,-.29,20,-5),(89,.28,7,1),(93,.24,-6,2),(97,.15,6,-4),(101,.16,4,-6),(104,.28,-9,-11),(108,.23,12,8),(111,.35,24,14)],
hips=[(67,-58),(73,-29),(78,-11),(83,-18),(87,-65),(89,-140),(93,-249),(97,-359),(100,-393),(103,-435),(108,-491),(111,-527)],
ankle_depth=[(67,-.31,-.02),(71,-.08,.1),(75,.09,.09),(81,-.09,.16),(86,.09,-.09),(91,.12,-.19),(96,-.06,.06),(101,.15,-.11),(102,.16,-.55),(104,.19,-.35),(106,.14,-.37),(111,.03,-.19)],
hand_depth=[(67,-.23,-.31),(73,-.24,-.33),(77,-.25,-.08),(83,-.23,-.14),(87,.05,-.2),(91,.09,.04),(95,-.22,-.09),(99,-.19,-.34),(104,.09,-.3),(109,.27,-.03),(111,.17,.18)],
feet=[(67,-47,41,-32,13),(72,-70,1,-23,50),(75,-78,-28,-21,35),(80,-34,0,-7,5),(88,-129,11,-128,0),(92,-220,0,-177,0),(98,-384,0,-374,0),(102,-419,0,-407,18),(104,-428,0,-437,-21),(107,-452,0,-444,27),(111,-503,0,-486,0)])

# 4. Palm support, circular counter and break into a sprint.
perform(A,3,"""
112 78 128 71 93 66 1 15 90 110 139 62 122 99 125 131 102 80 80 92
113 78 128 70 92 72 0 9 94 128 137 55 124 100 126 132 103 72 74 70
114 78 128 69 89 79 0 18 95 135 136 52 125 100 127 132 106 60 91 40
116 78 129 71 86 88 0 22 95 135 137 46 128 102 130 132 132 46 134 24
118 77 126 73 94 80 0 33 95 135 137 43 127 102 130 132 145 56 160 46
119 77 124 73 97 70 0 38 95 123 136 41 127 100 130 132 147 61 165 52
120 77 122 73 98 57 2 42 94 107 133 38 126 100 128 132 146 64 163 55
122 77 116 78 100 39 3 59 88 92 130 32 119 103 125 132 136 62 145 82
124 77 109 80 91 30 6 70 83 85 123 24 111 105 119 133 122 86 123 110
126 77 102 85 84 33 26 75 80 83 110 30 112 105 116 134 91 104 70 121
128 78 91 93 83 39 50 81 79 65 99 64 110 108 115 135 77 112 53 134
130 79 82 98 90 46 81 93 92 95 102 71 109 115 111 142 73 119 49 137
132 80 78 104 94 57 120 96 105 99 99 83 106 121 108 146 60 123 45 140
134 81 73 108 99 64 126 91 102 103 117 91 103 124 103 148 56 125 40 143
136 82 76 107 109 64 119 90 125 84 76 83 107 118 103 146 52 127 38 142
138 83 89 105 124 64 103 91 137 84 71 79 108 119 100 143 64 120 40 141
140 84 104 104 139 62 91 92 119 113 88 84 119 121 103 144 83 118 55 136
142 84 122 99 151 67 105 90 143 116 119 89 123 125 114 151 147 118 134 146
""",nod=[(112,-.41,30,-42),(116,-.54,12,-73),(119,-.55,14,-49),(122,-.31,13,-19),(126,-.12,3,-11),(131,.12,8,11),(136,.19,23,13),(142,.26,25,15)],
hips=[(112,18),(116,0),(119,4),(123,17),(127,65),(131,112),(134,125),(138,110),(142,100)],
hand_depth=[(112,-.19,-.04),(114,-.07,.09),(118,-.07,.13),(122,-.38,.02),(126,-.29,.07),(132,-.22,.3),(138,-.24,.12),(142,.04,.22)],
ankle_depth=[(112,.07,-.4),(114,.06,-.49),(116,.06,-.22),(119,.06,-.06),(122,.09,.08),(126,.12,.27),(131,-.16,.28),(137,-.13,.08),(142,-.16,.19)],
feet=[(112,9,0,-97,43),(114,8,0,-89,-16),(116,6,0,10,-77),(118,18,0,71,-26),(120,31,0,78,-13),(122,45,0,52,48),(125,72,1,108,37),(129,97,0,134,0),(135,101,0,106,26),(142,91,45,90,13)],
elbows=[(112,105,87,116,58),(116,102,113,113,65),(119,91,99,109,54),(124,74,63,113,45),(130,75,86,92,76),(134,89,105,106,89),(138,115,89,81,71),(142,126,97,107,71)],
grip=[(112,23,53),(114,3,52),(118,0,54),(123,48,63),(142,57,62)])
perform(C,3,"""
112 75 196 70 190 32 -122 -93 178 47 166 35 184 99 182 131 167 50 135 34
114 75 187 67 193 29 -137 -97 175 39 171 30 182 98 181 131 161 54 138 49
116 75 179 65 194 29 -164 -133 184 49 167 53 177 98 166 131 174 71 162 84
118 75 173 70 199 37 -188 -182 221 61 159 52 173 100 165 132 165 102 156 132
120 76 168 76 201 53 -232 -257 207 75 172 58 160 104 153 132 177 104 167 132
122 76 165 80 198 55 -290 -295 156 82 190 86 160 105 151 132 176 105 169 130
124 76 167 84 187 46 -320 -303 166 70 196 93 163 108 151 133 176 108 158 126
126 76 170 86 172 44 -337 -301 182 66 204 73 168 110 149 132 175 111 150 124
128 76 171 89 175 51 -330 -277 149 86 212 57 169 115 149 133 171 114 153 134
130 76 177 92 184 54 -295 -269 155 88 202 67 183 118 161 138 167 117 147 133
132 76 181 94 195 55 -246 -260 166 74 206 75 204 113 191 137 168 119 146 134
134 76 193 96 210 60 -294 -268 201 52 238 82 211 116 192 136 172 121 152 134
136 76 203 94 223 59 -267 -269 222 42 235 75 207 119 193 136 189 117 164 129
138 77 215 91 248 62 -247 -250 254 61 206 79 204 121 188 138 226 111 215 139
140 77 224 92 259 78 -216 -237 273 82 223 90 208 117 187 136 234 119 235 142
142 77 232 98 257 76 -208 -219 256 108 233 89 237 117 201 119 237 120 235 142
""",nod=[(112,.24,12,6),(116,.28,13,2),(120,.26,32,38),(123,-.12,32,27),(126,.26,-8,-11),(131,.14,6,4),(136,.19,-13,10),(139,.37,23,14),(142,.5,36,7)],
hips=[(112,-128),(116,-158),(119,-210),(122,-309),(125,-327),(129,-298),(133,-272),(138,-257),(142,-238)],
hand_depth=[(112,.09,-.16),(116,.12,.11),(119,.05,.23),(122,-.26,-.02),(126,-.21,.19),(131,-.08,.24),(136,-.22,.23),(142,.35,.46)],
ankle_depth=[(112,.03,-.08),(114,.03,-.31),(116,.0,-.38),(119,.03,.24),(122,-.04,.13),(128,-.08,.12),(132,-.26,.21),(137,-.22,.19),(142,-.21,.12)],
feet=[(112,-77,0,-87,-10),(114,-97,0,-85,-12),(116,-148,1,-150,43),(119,-203,0,-247,0),(123,-288,0,-301,0),(127,-282,0,-279,37),(131,-277,25,-259,0),(134,-274,0,-273,20),(137,-255,11,-258,35),(142,-270,52,-245,2)])

# 5. The foreground runner crosses extremely near the lens and leaves frame.
perform(A,4,"""
143 51 113 97 115 56 9 3 103 84 128 66 103 108 101 120 118 112 117 121
145 54 112 99 112 59 16 2 102 84 123 77 106 110 100 129 117 118 115 122
147 59 110 101 108 60 14 6 103 93 129 99 104 113 99 139 118 121 119 128
149 66 110 107 109 59 10 9 87 108 134 94 99 120 98 151 120 122 123 143
151 75 110 116 110 63 12 18 90 84 132 77 98 140 94 164 122 123 120 157
153 85 110 119 113 60 16 23 91 73 128 101 99 147 93 184 120 136 126 173
155 95 107 119 119 52 21 34 86 125 151 104 99 142 92 191 127 149 130 187
156 104 106 116 120 42 32 43 85 112 140 86 103 144 83 201 133 148 127 190
157 111 108 110 124 32 39 50 81 77 142 71 122 123 97 174 129 157 125 206
158 116 113 106 128 28 42 64 93 47 148 54 142 99 131 150 120 154 116 208
""",nod=[(143,-.26,6,0),(148,-.19,0,0),(154,-.12,-9,1),(158,-.23,19,7)],
hand_depth=[(143,.17,-.49),(147,-.27,-.08),(151,-.49,.17),(153,-.44,-.1),(155,.13,-.46),(158,-.47,-.34)],
ankle_depth=[(143,-.18,.22),(149,.01,-.14),(153,.13,-.21),(156,-.16,.24),(158,-.28,.19)],
grip=[(143,37,43),(150,63,51),(158,67,71)])
perform(C,4,"""
143 127 184 137 154 46 -40 -121 118 78 155 104 158 175 148 221 208 174 217 228
145 144 185 142 155 35 -34 -85 126 87 180 106 168 193 144 250 210 188 234 254
147 164 191 143 181 14 -13 -17 132 105 283 35 166 204 158 269 219 199 243 268
149 191 202 153 208 -4 3 12 142 90 315 14 180 211 149 273 230 217 254 277
151 220 235 174 249 -23 19 27 186 80 360 -5 211 235 164 301 261 241 280 311
153 256 283 186 302 -44 33 36 257 33 419 24 255 256 220 330 331 267 350 355
155 274 352 195 356 -48 54 48 339 17 472 71 318 257 297 352 398 270 427 356
156 265 414 193 426 -37 57 57 381 26 510 85 395 254 348 350 439 276 487 352
158 237 534 188 549 -28 66 68 520 38 590 90 519 238 488 312 575 247 612 326
""",nod=[(143,-.27,1,0),(147,-.25,3,-4),(153,-.13,6,1),(158,.03,5,0)],
hand_depth=[(143,-.36,-.51),(146,-.31,-.47),(150,-.33,-.11),(153,-.44,.24),(158,-.23,.27)],
elbows=[(143,138,96,191,110),(146,151,96,235,95),(148,145,86,276,47),(152,195,89,331,32),(158,503,101,584,107)],
grip=[(143,9,14),(146,22,21),(151,43,24),(158,43,37)])

# 6. A freestanding plinth supports a removable tray. The near edge of
# the tray is picked up first; its far edge stays on the plinth until release.
collection=group('Display • pivot and release')
G=Gate(5,159)
W=.90;D=.717;H=.417
base=G.pos(195,115,2.99)
base.z=.589
B=Batch()
B.box(base-Z*.32,(.754,.634,.499),ivory)
B.box(base-Z*.556,(.8,.66,.048),concrete)
B.box(base-Z*.112,(.77,.657,.052),plaster)
for i in [-1,1]:
    B.box(base+X*(i*.377)-Z*.069,(.026,.656,.064),plaster)
    B.box(base+Y*(i*.315)-Z*.069,(.77,.026,.064),plaster)
B.make('Recessed square pedestal')
def tray(name,contents):
    b=Batch()
    b.box((0,0,.022),(W-.087,D-.087,.044),ivory)
    for j in [-1,1]:
        b.box((j*(W/2-.024),0,0),(.048,D,.139),plaster)
        b.box((0,j*(D/2-.024),0),(W-.096,.048,.139),plaster)
    if contents:toys(b,Z*.049,W,D,I,1)
    else:
        for k in range(18):
            b.box((R(-.33,.33),R(-.26,.26),.055),(.026,.042,.019),rng.choice([steel,accent,sky]),rz(R(-74,74)))
    return b.make(name)
def cover(name,parent):
    b=Batch()
    glazing(b,Z*.07,W*.97,D*.96,H,I,glass)
    for i in [-1,1]:
        b.box((0,i*D*.48,.072),(W*.98,.013,.026),chip)
    return b.make(name,parent)
tray1=tray('Rotating tray',True)
cover1=cover('Canopy • return panels and lip',tray1)
touch={}
flight=[(191,150,80,3.0,47,1,0),(192,153,75,3.03,65,3,4),(193,157,68,3.06,87,4,10),
        (194,162,60,3.12,106,7,15),(195,168,53,3.14,127,8,19),(196,175,49,3.16,146,11,22),
        (197,181,45,3.16,170,11,21),(198,188,43,3.17,193,12,18),(199,194,42,3.19,213,13,14),(200,202,43,3.19,234,16,12)]
for t in range(159,201):
    if t<=190:
        angle=spline([(159,0),(186,0),(187,5),(188,11),(189,20),(190,31)],t)[0]
        rot=ry(angle)
        pivot=V((.39,0,-.07))
        loc=base+pivot-rot@pivot
    else:
        u,v,dist,a1,a2,a3=spline(flight,t)
        loc=Gate(5,t).pos(u,v,dist)
        rot=ry(a1)@rx(a2)@rz(a3)
    key(tray1,t,loc,rot)
    if 182<=t<=191:
        touch[t]=[loc+rot@V((-.473,j*.237,-.015)) for j in [-1,1]]
def flutter(start,stop,keys,dim,name):
    ob=piece(name,(dim,dim*.5,.002),paper)
    for t in range(start,stop+1):
        u,v,dep,angle=spline(keys,t)
        g=Gate(5,t);p=g.pos(u,v,dep);p.z=max(.027,p.z)
        key(ob,t,p,ry(angle*.6)@rx(angle))
flutter(159,200,[(159,182,112,3.1,0),(169,164,102,2.87,0),(174,163,84,2.59,125),(180,154,95,2.47,221),(186,146,133,2.42,320),(190,138,159,2.37,367),(200,133,163,2.37,371)],.117,'Loose paper by front pane')
for i in range(5):
    a=R(140,167);v=R(18,42)
    flutter(159,200,[(159,198,113,3,7),(188,148,88,3,0),(191,a,48+i*1.7,2.85,113),(194,a+R(-14,10),v,2.91,234),(197,a+R(-5,37),v+14,2.98,319),(200,a+R(5,50),v+45,3.13,426)],.088,'Paper in flight')
perform(A,5,"""
159 85 71 83 81 31 156 116 104 55 46 56 96 75 103 101 67 112 65 144
161 85 70 66 75 17 135 110 97 53 41 42 95 67 107 94 67 96 59 111
163 85 66 52 72 4 113 100 69 27 102 33 95 45 91 72 63 83 80 103
165 84 63 48 74 4 85 77 55 28 87 46 98 45 118 42 58 80 48 111
166 84 63 48 74 3 83 80 53 24 91 45 99 46 119 39 56 78 36 87
167 83 65 49 70 1 82 85 57 26 81 39 99 45 117 52 53 75 27 85
169 83 69 54 63 0 116 102 84 29 53 33 102 53 99 83 55 83 35 102
171 82 68 63 60 9 139 124 89 13 50 36 100 76 97 110 56 97 48 129
173 82 66 78 58 25 138 116 86 29 58 44 98 98 94 136 56 110 51 150
175 81 66 91 73 47 126 109 91 65 69 61 94 108 92 149 56 118 49 146
177 80 66 99 83 57 133 114 95 91 73 86 97 116 91 149 55 119 48 145
179 79 71 99 99 55 125 102 107 98 86 82 100 117 91 146 55 121 46 145
181 79 75 99 108 55 104 92 115 104 111 86 99 117 91 144 60 116 43 139
183 79 80 98 108 55 94 91 115 103 115 99 100 116 91 142 76 122 62 136
185 79 87 96 108 55 93 90 114 103 114 98 101 114 90 142 92 116 77 138
187 79 91 95 103 51 93 91 113 99 114 97 102 114 90 142 99 115 81 139
189 79 93 89 96 41 90 90 115 85 114 83 101 111 88 142 102 114 86 140
191 80 95 79 92 30 88 85 120 59 124 59 100 108 86 141 100 106 91 139
193 80 96 75 89 27 79 85 107 18 111 22 101 105 86 141 99 104 91 139
195 80 97 76 91 29 57 82 80 15 102 11 100 107 86 141 100 105 93 139
197 81 93 80 98 38 45 81 65 42 109 27 93 110 86 141 104 109 101 140
199 81 89 90 102 45 57 80 82 75 118 68 87 114 79 141 107 111 98 139
200 81 87 94 98 49 51 78 91 79 116 79 83 115 74 143 105 110 96 139
""",touch=touch,nod=[(159,.12,12,4),(164,.13,18,4),(169,.14,14,2),(174,.12,25,-3),(178,.21,13,8),(182,.16,7,9),(187,.11,-2,0),(191,.17,-8,-3),(194,.27,-7,-8),(199,-.21,17,6),(200,-.18,12,8)],
hand_depth=[(159,.12,.34),(164,-.19,.26),(169,-.15,.22),(177,-.1,.22),(181,.08,.31),(191,.05,.44),(195,-.15,.21),(200,-.24,.1)],
ankle_depth=[(159,-.14,.18),(164,-.14,.16),(168,-.12,.18),(174,-.08,.18),(181,-.1,.23),(187,-.19,.18),(193,-.14,.16),(200,-.19,.22)],
feet=[(159,91,13,130,0),(161,96,-5,121,56),(163,95,54,119,49),(165,93,-9,122,64),(167,90,0,184,52),(169,99,28,166,51),(173,110,5,130,21),(178,99,0,118,0),(182,93,0,136,48),(185,83,0,117,0),(193,82,0,96,0),(200,37,0,91,0)],
grip=[(159,49,54),(175,55,56),(180,12,14),(183,66,67),(190,69,70),(192,7,11),(200,56,42)])
perform(C,5,"""
159 65 150 70 190 49 89 92 210 65 219 63 140 92 126 118 138 77 126 66
161 64 167 60 207 58 87 88 210 84 222 76 151 79 131 89 141 70 126 57
163 62 182 56 219 71 90 88 219 93 223 92 162 72 146 57 158 66 137 52
165 61 195 57 224 83 92 88 217 111 228 106 174 68 158 53 177 67 158 50
167 61 205 62 226 96 96 85 216 128 225 120 185 69 169 49 184 65 175 43
169 60 218 75 223 112 96 85 221 139 222 137 198 75 188 50 197 73 180 47
171 60 230 90 224 127 93 85 219 139 226 140 209 84 203 57 211 80 194 57
173 61 247 109 222 130 91 84 215 137 229 138 229 91 224 68 232 93 229 68
175 61 260 123 227 130 86 79 223 135 237 132 249 100 262 88 252 105 267 102
177 61 271 125 246 113 76 57 248 128 269 119 280 107 296 112 277 113 294 125
179 61 282 124 264 109 53 29 267 129 281 122 286 109 304 120 283 113 300 124
181 61 295 122 278 106 22 3 281 130 297 128 294 115 309 122 305 121 317 129
183 61 307 118 289 101 -9 -19 301 132 319 131 297 125 278 117 317 120 323 127
185 61 312 114 296 95 -13 -23 307 131 320 131 299 122 279 116 316 122 329 131
187 61 315 111 304 88 -13 -32 297 129 323 129 299 121 279 116 317 125 316 127
189 61 312 110 304 88 -11 -37 286 128 322 127 300 122 286 116 315 123 318 127
192 61 310 107 301 87 -14 -38 282 126 324 112 300 121 285 118 316 118 332 127
195 62 303 104 290 84 -21 -38 281 125 320 100 293 122 295 121 319 117 332 129
197 62 294 101 275 79 -24 -43 278 116 311 98 290 122 297 121 310 114 327 129
199 63 290 100 272 78 -30 -49 266 105 302 89 286 123 291 123 304 111 322 128
200 63 287 99 270 78 -38 -52 260 94 298 88 284 123 290 123 300 111 317 128
""",arc=[(159,56),(161,88),(163,113),(166,139),(169,170),(171,197),(173,217),(175,251),(177,286),(179,311),(183,342),(187,358),(200,360)],
nod=[(159,.06,15,0),(163,-.03,13,0),(167,.05,15,0),(171,.02,27,0),(175,.08,31,0),(179,-.32,25,0),(183,-.46,21,5),(187,-.35,9,-7),(193,-.36,16,-8),(200,-.25,7,-9)],
hand_depth=[(159,-.19,.12),(164,-.16,.13),(169,-.14,.17),(175,-.18,.08),(181,-.25,-.24),(185,-.35,-.4),(191,-.39,-.12),(197,-.34,0),(200,-.16,.11)],
ankle_depth=[(159,-.17,.14),(164,-.24,.23),(172,-.18,.22),(177,-.22,.13),(181,.19,-.3),(185,.39,-.25),(190,.37,-.25),(200,.29,-.18)],
feet=[(159,92,49,-99,0),(162,45,83,-90,-14),(167,-94,-16,-86,-34),(171,-84,-31,-87,-45),(174,-4,-53,46,-14),(178,81,0,60,9),(182,79,12,73,14),(187,11,13,71,0),(194,-23,26,30,0),(200,-34,45,16,0)],
grip=[(159,10,12),(164,5,4),(173,4,4),(179,36,17),(184,3,5),(195,5,17),(200,12,21)])

# 7. Reverse view of the falling case. The long glazed sides peel away
# separately as the tray crosses over the shielding arms and tips behind B.
collection=group('Impact • rim, panel sections, chips')
tray2=tray('Display tray • reverse',False)
trajectory=[
(201,180,-162,1.34,229,0,0),(203,178,-88,1.46,226,2,0),
(204,177,-49,1.51,219,2,0),(205,174,-24,1.54,218,2,0),
(206,173,-2,1.58,218,1,0),(207,170,9,1.61,218,1,0),
(208,168,23,1.66,217,1,0),(209,166,33,1.72,213,-1,0),
(210,164,40,1.80,200,-4,1),(211,161,36,1.94,182,-6,2),
(212,158,33,2.05,165,-4,3),(213,155,35,2.16,145,1,3),
(214,154,41,2.23,133,5,-5),(215,153,44,2.28,126,8,-13),
(216,153,46,2.34,122,9,-17),(217,155,49,2.40,119,11,-21),
(218,157,53,2.45,115,12,-26),(220,161,63,2.51,113,13,-36),
(222,167,77,2.53,112,14,-50),(224,175,94,2.57,107,6,-62),
(226,181,111,2.62,96,-11,-67),(228,180,119,2.68,90,-25,-59),
(230,178,117,2.72,88,-36,-49),(232,175,112,2.76,92,-40,-39),
(235,172,107,2.80,108,-45,-30),(238,172,104,2.83,118,-49,-21),(240,172,103,2.85,124,-52,-17)]
def tray_pose(t):
    u,v,dist,a,b,c=spline(trajectory,t)
    pos=Gate(6,t).pos(u,v,dist)
    q=ry(b)@rz(c)@rx(a)
    low=min((q@V((x*W/2,y*D/2,z*.069))).z for x in [-1,1] for y in [-1,1] for z in [-1,1])
    pos.z=max(-low,pos.z)
    return pos,q
for t in range(201,241):
    p,q=tray_pose(t)
    key(tray2,t,p,q)
def scatter(ob,pt,release,v,omega,bound=.014,live=0):
    p,q=tray_pose(release)
    start=p+q@pt
    for t in range(201,241):
        if t<release:
            if live:continue
            p,r=tray_pose(t)
            key(ob,t,p+r@pt,r)
            continue
        t0=(t-release)/24
        travel=(v.z+sqrt(max(0,v.z**2+19.62*max(.0,start.z-bound))))/9.81
        sec=min(t0,travel)
        loc=start+v*sec-Z*(4.905*sec**2)
        rot=Q(unit(omega),omega.length*sec)@q
        if t0>travel:
            extra=t0-travel
            loc+=V((v.x,v.y,0))*min(.068,extra*.4)
            loc.z=bound+.042*max(0,sin(min(pi,extra*.5*pi*9)))
            rot=rot.slerp(rz(omega.y*21),clamp(extra*8,0,1))
        if live:
            f=clamp((t-release+1)*.73,.002,1)
            key(ob,t,loc,rot,(f,f,f))
        else:key(ob,t,loc,rot)
    if live:
        key(ob,release-1,start,q,(.00001,)*3)
def shard(size,name,m):
    b=Batch()
    a=R(.26,.95)*size
    b.v=[(-size*.5,-a*.5,0),(.5*size,-a*.12,0),(size*R(-.44,.36),a*.5,0),
         (-size*.5,-a*.5,.004),(.5*size,-a*.12,.004),(size*R(-.44,.36),a*.5,.004)]
    for f in [(0,2,1),(3,4,5),(0,1,4,3),(1,2,5,4),(2,0,3,5)]:b.face(f,m)
    return b.make(name)
for i in [-1,1]:
    for j in [-1,1]:
        # A segmented outline describes the thin clear panels in Workbench.
        for k in [0,1]:
            edge=piece('Return pane edge',(.009,.009,H/2),glass)
            scatter(edge,V((i*W*.48,j*D*.48,.064+H*(.25+.5*k))),212-k+(j+1)//2,
                    V((i*R(.57,1.33),R(-.48,.65),R(-.12,.42))),V((R(-6,6),i*7,-3)))
            lip=piece('Lower frame strip',(W*.24,.008,.01),chip)
            scatter(lip,V((i*(.106+.214*k),j*D*.48,H+.066)),209+k+(j+1)//2,
                    V((i*R(.66,1.69),R(-.34,.42),R(-.41,.25))),V((5,i*7,4)))
        rail=piece('Side strip',(.008,D*.47,.009),glass)
        scatter(rail,V((i*W*.48,j*.176,H+.066)),210+(j+1)//2,
                V((i*R(.45,1.05),R(-.41,.43),.28)),V((R(-6,6),i*5,2)))
for j in range(122):
    i=rng.choice([-1,1])
    x=R(.025,.408)*i
    z=R(.21,.47)
    t=rng.randint(209,216)
    size=R(.068,.217) if j<19 else R(.009,.064)
    ob=shard(size,'Pane fragment',rng.choice([glass,ivory,chip,plaster]))
    scatter(ob,V((x,R(-.25,.31),z)),t,V((i*R(.43,1.95),R(-.25,.96),R(-.87,1.22))),
            V((R(-13,13),R(-12,12),R(-17,17))),.007,1)
# Fine debris settling on the carpet.
for j in range(10):
    b=Batch()
    for k in range(86):
        w=R(.004,.021)
        b.box(V((R(-.49,.52),R(-.23,.28),.002)),(w,w*.68,.004),rng.choice([chip,glass,plaster]),rz(R(-70,70)))
    ob=b.make('Scatter patch')
    p=Gate(6,240).floor(R(101,204),R(109,139),.006)
    for t,f in [(210,.0001),(218+j,.0001),(225+j,.6),(231+j,1)]:
        key(ob,t,p,I,(f,f,f))
perform(C,6,"""
201 112 185 140 144 70 -32 -25 133 113 133 89 150 165 187 167 188 138 182 173
203 112 185 141 146 71 -37 -26 137 116 129 66 150 165 184 167 190 138 185 173
205 112 185 142 149 71 -39 -28 146 119 135 59 151 165 185 167 191 138 186 173
207 112 185 141 151 74 -44 -29 147 119 141 61 151 165 185 167 192 138 186 173
209 112 185 141 150 79 -41 -31 146 105 138 60 151 165 185 167 192 138 186 173
211 112 184 141 149 80 -36 -28 138 85 132 57 151 165 185 167 191 138 186 173
213 111 183 141 147 80 -31 -23 134 49 131 61 152 164 185 167 191 137 186 172
215 110 182 141 146 80 -28 -23 130 45 126 66 152 164 184 167 190 137 185 172
217 110 181 141 144 81 -25 -22 131 51 127 64 152 164 183 167 190 136 184 172
219 109 181 141 141 81 -22 -24 113 73 136 59 151 164 183 168 189 134 184 172
221 108 180 143 140 80 -26 -28 108 111 127 65 151 164 182 168 189 131 184 172
223 107 180 147 139 85 -33 -35 100 137 116 76 151 164 182 168 190 127 183 170
225 106 178 147 136 97 -38 -44 103 154 118 90 150 162 181 165 192 123 183 169
227 104 175 145 132 106 -36 -42 111 155 109 98 150 160 181 163 193 123 183 167
229 103 172 141 128 105 -33 -41 116 155 108 101 148 157 181 160 192 125 183 165
231 101 169 137 126 101 -27 -38 125 153 148 90 148 155 181 158 186 127 178 163
233 100 166 133 126 95 -22 -33 128 151 179 79 147 153 182 156 177 121 172 160
235 98 164 127 130 85 -13 -28 128 146 189 78 147 150 183 153 166 116 171 156
237 96 164 120 138 73 -13 -20 126 137 179 83 148 146 186 149 161 112 168 152
239 94 164 113 147 60 -16 -18 127 116 156 80 149 142 188 143 162 111 167 149
240 93 165 110 151 55 -19 -21 129 108 143 65 151 140 189 140 164 110 168 146
""",nod=[(201,-.18,-18,-27),(205,-.26,23,-24),(211,-.28,39,-27),(216,-.31,34,-27),(220,-.25,31,-21),(224,-.31,37,-31),(229,-.41,33,-39),(233,-.4,21,-37),(237,-.28,8,-24),(240,-.19,4,-15)],
elbows=[(201,145,127,171,87),(204,154,124,172,63),(208,164,120,175,60),(211,139,111,179,59),(214,121,77,178,59),(217,117,80,178,55),(220,120,100,174,60),(224,124,132,165,80),(229,130,139,151,99),(233,134,128,160,92),(236,135,116,178,90),(240,135,101,170,75)],
hand_depth=[(201,-.43,-.55),(205,-.37,-.47),(209,-.48,-.46),(212,-.44,-.49),(217,-.45,-.49),(221,-.33,-.5),(228,-.33,-.5),(232,-.42,-.35),(235,-.38,-.15),(239,-.29,-.46),(240,-.27,-.44)],
ankle_depth=[(201,.45,-.24),(225,.48,-.18),(230,.46,-.21),(240,.38,-.23)],
feet=[(201,-75,0,-47,0),(226,-79,0,-45,0),(240,-86,0,-43,0)],
grip=[(201,47,31),(205,51,18),(210,42,16),(214,0,7),(217,4,12),(224,7,34),(229,2,13),(235,6,14),(240,12,24)])

# ----- Publish -----
TIER_CAPTION_V3 = {'tier': 'L2',
 'caption_v3': {'overview': '真人动作片质感，明亮的积木玩具展厅里，两名男子在方形展柜之间交锋。红黄蓝绿的装饰与蓝紫色地毯相映，顶部的灯光照亮白色展台，玻璃边缘泛着冷白亮光。黑色天花下悬着彩色气球和一串串红旗，画面上下留有黑边。',
                'watermark': None,
                'bgm': None,
                'shots': [{'shot_index': 1,
                           'start_time': 0.0,
                           'end_time': 1.67,
                           'description': '左侧偏中的青年男子身材精瘦，蓬松的棕黄色头发带深色发根，红色短夹克敞着，里面是带蓝色拼片的深灰上衣，深色长裤上有醒目的浅色圆形图案。右侧中年男子黑发稍长，穿黑色皮夹克、浅灰圆领衫和宽松的灰裤，黑鞋。两人之间的空地铺着蓝紫色地毯，散满浅色纸钞。左侧白色展台上有红黄色积木，底座贴有红底的<text>LEGO</text>标志，后方绿植间是一座绿色积木恐龙。'},
                          {'shot_index': 2,
                           'start_time': 1.67,
                           'end_time': 2.75,
                           'description': '左边近处是几根细长的蓝色金属框架，框架后方成排的彩色包装盒层层叠成塔形。中央偏左、靠近白色展柜的是棕黄乱发的青年，红外套布面略有光泽，深色裤腿上布满浅灰花纹。右下方离得更近的男子留黑色碎发，黑皮衣的肩背有明亮褶光，灰色长裤质地柔软。上方一排红色小旗呈弧形，方形吊牌上印着<text>LEGO</text>，右后方是高大的绿色积木恐龙。'},
                          {'shot_index': 3,
                           'start_time': 2.75,
                           'end_time': 4.63,
                           'description': '左前方棕黄头发的青年背部是大片鲜红色，短夹克腰边露出蓝色的内搭，深灰长裤上有银灰色斑纹。右边稍远处的中年男子眉头紧皱，黑发散乱，黑色外套里是浅灰色棉质上衣，灰裤在膝部堆着褶皱。两侧的白色方台配有透明罩，里面陈列着各色小积木。深色顶部下是密集的粉、黄、蓝、绿气球，红色吊牌上可见白色的<text>LEGO</text>字样。'},
                          {'shot_index': 4,
                           'start_time': 4.63,
                           'end_time': 5.92,
                           'description': '左边蓝色支架旁是穿红夹克的棕发青年，深灰上衣有密集的细纹，裤腿上有大块圆形图案和亮闪闪的装饰，手上是黑色手套。右侧黑发男子的皮夹克敞开，衣内是素色浅灰衫，宽大的灰裤配黑色鞋。左后方的盒装商品整齐堆叠，白色展台正面有<text>LEGO</text>标记。右后方玻璃格墙前是绿植与积木恐龙，地毯上散着大把纸钞。'},
                          {'shot_index': 5,
                           'start_time': 5.92,
                           'end_time': 6.58,
                           'description': '前景中央偏右是黑发中年男子，肩膀宽厚，黑色皮夹克带有光亮的折痕，浅灰色圆领衫紧贴胸腹。后方偏左、灰紫色方柱旁的棕发青年神情紧绷，鲜红外套衬着深灰蓝色上衣，深色长裤膝上有浅色大圆纹。右边是堆成塔状的彩色包装盒，背景墙由大块彩色积木和白色灯箱组成，红色方块上有醒目的<text>LEGO</text>字样。'},
                          {'shot_index': 6,
                           'start_time': 6.58,
                           'end_time': 8.33,
                           'description': '左前方的棕发青年穿短款红色夹克、花纹深裤和黑色手套，右边靠近展柜的中年男子是黑发，黑色皮外套内搭浅灰上衣，下穿灰色长裤。两人之间的方形展柜有白色箱座、厚实的白色托盘和透明玻璃罩，里面点缀着蓝色和红色小物件。底座左边有深色提包，周围满是纸钞。上方的彩色气球聚成一大团，弧形红旗和红底<text>LEGO</text>吊牌在深色天花下格外醒目。'},
                          {'shot_index': 7,
                           'start_time': 8.33,
                           'end_time': 10.0,
                           'description': '画面中央偏下的中年男子黑发凌乱，眉眼紧皱，黑色皮夹克下露着浅灰色上衣，灰色长裤膝部有深浅不一的褶子。他身边是带凹槽的白色方形托盘和薄而透亮的玻璃碎片，蓝紫色地毯上散布着细小的亮点。后墙的彩色积木有成排圆形凸点，白色发光竖条上的红色方牌写着<text>LEGO</text>，右边的蓝色金属架下是一排白色展板。'}]},
 'reference_role': '白模参考视频 V1 '
                   '严格用于还原人物肢体动作与关节姿态、手脚接触时机、相对位置、动作时序和镜头运动。人物相貌、服装、道具与环境的真实外观、材质、光照和画面质感以文字描述为准，呈现符合文字描述画风、色彩与材质细节的目标画面。禁止复制白模的灰白色外观、简化几何形状、材质、照明和渲染风格。',
 'audit': {'tier': 'L2',
           'proxy_verified': True,
           'omitted_conflicts': ['远处立柱上的人物海报、零散的小型玩具摆件和商品包装细字省略。',
                                 '玻璃罩以外沿、转角和窄面表示，破裂时以分段边框和代表性碎片表现，未逐块复原裂纹和碎屑。',
                                 '两人互相遮挡时，背侧肢体的纵深、指尖接触位置及飞散纸张的路径为估计值。'],
           'subjects': [{'anchor': '开头中央偏左、白色方台右边的青年，第五段在黑发男子后方、灰紫色方柱旁，第六段在中央展柜左侧。',
                         'appearance': '身材精瘦，棕黄色蓬乱短发，鲜红短夹克，深灰蓝色上衣，深色花纹长裤带浅色圆形图案，黑手套和深色鞋。'},
                        {'anchor': '开头右侧靠近深色提包的中年男子，第五段在前景偏右，第六段在展柜右侧，末段独自在积木墙前。',
                         'appearance': '黑色中短发，眉头紧皱，黑色皮夹克内穿浅灰色圆领棉衫，宽松灰色长裤配黑鞋。'}]}}
s.frame_set(1)
assert s.render.engine=='BLENDER_WORKBENCH' and s.frame_end==240
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'scene.blend'),compress=True)
bpy.ops.render.render(animation=True)
