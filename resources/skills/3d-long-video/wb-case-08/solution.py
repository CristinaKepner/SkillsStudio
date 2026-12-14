"""CASE_08 | G2, two physical sets. Metres. +Z up. Table surfaces at z=0.
The timebase is one-based, including every hand/prop contact key.
Run in Blender 5.2.2 from factory startup, without external assets.
"""
from pathlib import Path
import math
from math import sin, cos, radians as rad, pi, sqrt
import random
import json
import bpy
from mathutils import Vector as V, Matrix, Euler, Quaternion

REPRESENTATION = "G2"
# CAPTION_START
TIER_CAPTION_V3 = {'tier': 'L2',
 'caption_v3': {'overview': '写实年代剧情片，监狱阅览室和公共食堂都透着冷灰蓝色，木桌和肤色带着暗暖的棕调。高窗的白光勾出发丝、肩线与金属器皿的亮边，面部多在阴影里。穿褪色蓝布衬衫的男子中，留长鬓角的青年格外显眼。',
                'watermark': None,
                'bgm': None,
                'shots': [{'shot_index': 1,
                           'start_time': 0.0,
                           'end_time': 3.29,
                           'description': '阅览室左前方的青年皮肤白皙，浓密的黑褐色短发向后梳，额前微翘，两鬓长至颊边，嘴唇微张，神情专注。浅蓝灰色粗布衬衫的袖口卷在上臂，领口露出白色圆领汗衫。棕色木桌下沿可见一支细铅笔，右边是米白书本和长方形灯罩的弯颈台灯。后排有深色靠背椅，右侧桌边和窗下书架旁是穿蓝衫的男子。成排书脊上方的窗户一片亮白。底部白字黑边字幕为<text>He '
                                          'started walking him through his ABCs.</text>'},
                          {'shot_index': 2,
                           'start_time': 3.29,
                           'end_time': 10.0,
                           'description': '食堂长桌尽头是肤色深、头发灰白的年长男子，蓝衬衫配深色背带，胸牌露出<text>302</text>。左排从里到外是戴黑框眼镜的秃顶男子、浅棕短发的长脸男子、发际线后退的灰发男子和白汗衫外罩蓝衫的长鬓角青年。右排依次是深棕短发、黑发后梳、金棕色偏分短发的三名男子，最前面是浅蓝长袖衬衫、棕发梳得整齐的白肤男子，眉头微蹙，胸牌可辨<text>37</text>。桌上有银灰色分格餐盘、带柄铁杯、汤匙、面包和一本摊开的厚书。格窗下人群衣色灰蓝。底部白字为<text>Tommy '
                                          'took to it pretty well, too.</text>和<text>The boy found brains he '
                                          'never knew he had.</text>'}]},
 'reference_role': '白模参考视频 V1 '
                   '严格用于还原人物肢体动作与关节姿态、手脚接触时机、相对位置、动作时序和镜头运动。人物相貌、服装、道具与环境的真实外观、材质、光照和画面质感以文字描述为准，呈现符合文字描述画风、色彩与材质细节的目标画面。禁止复制白模的灰白色外观、简化几何形状、材质、照明和渲染风格。',
 'audit': {'tier': 'L2',
           'proxy_verified': True,
           'omitted_conflicts': ['食堂远排和窗口人群被多层遮挡，个别人影及其细微动作按群体近似表现，无法逐人对应。',
                                 '餐盘内的碎食和勺边少量垂落的食物仅保留主要体积，未逐粒表现。'],
           'subjects': [{'anchor': '阅览室左前方，食堂长桌近端左侧、书本旁的同一青年', 'appearance': '白肤，黑褐浓发，长鬓角，蓝灰卷袖衬衫内穿白汗衫，神情专注。'},
                        {'anchor': '阅览室靠后偏左、窗下书架前', 'appearance': '深色短发的成年男子，蓝灰衬衫、深色长裤。'},
                        {'anchor': '阅览室后排桌椅与书架之间的过道', 'appearance': '短发成年男子，蓝布衬衣、深色长裤。'},
                        {'anchor': '阅览室右后方靠背椅上', 'appearance': '后脑头发稀疏的男子，灰蓝上衣，背朝前方。'},
                        {'anchor': '食堂长桌尽头中央、格窗下方', 'appearance': '年长黑人男子，灰白短卷发，蓝布衬衣、深色宽背带、浅底号码布。'},
                        {'anchor': '食堂长桌左排最内侧、面包旁', 'appearance': '额头光秃、两侧有深发的中老年男子，黑框眼镜，浅蓝布衬衫。'},
                        {'anchor': '食堂左排从里数第二位、铁杯旁', 'appearance': '白肤长脸，浅棕短发，中年，灰蓝色长袖衬衣。'},
                        {'anchor': '食堂左排、长鬓角青年后方', 'appearance': '中年男子，发际线高，两鬓斑白，深灰蓝布衬衫。'},
                        {'anchor': '食堂长桌右排最内侧、年长男子旁', 'appearance': '白肤男子，偏分深棕短发，蓝灰布衬衫外有深色衣袖。'},
                        {'anchor': '食堂右排从里数第二位', 'appearance': '中年男子，黑发梳向脑后，额角较高，深蓝灰上衣。'},
                        {'anchor': '食堂右排、近端男子身后', 'appearance': '浅肤色成年男子，金棕色偏分短发，深蓝外套和蓝衬衣。'},
                        {'anchor': '食堂右前方、摊开的书对面', 'appearance': '白肤成年男子，棕发整齐后梳，浅蓝长袖粗布衬衣，胸前有浅色号码布。'},
                        {'anchor': '食堂中央年长男子身后、横向通道的托盘旁', 'appearance': '浅蓝卷袖衬衫、深色长裤的成年男子，头部部分被遮。'},
                        {'anchor': '食堂远处横向通道、左侧格窗前', 'appearance': '深肤色短发成年男子，淡蓝衬衫、深色裤子。'},
                        {'anchor': '食堂右侧边缘、近端男子后方的通道', 'appearance': '浅肤色成年男子，蓝灰上衣和深裤。'},
                        {'anchor': '食堂后排餐桌两侧和高窗下方', 'appearance': '多名成年男子，深浅不一的短发与蓝灰色工装，窗口个别人身前有浅色围裙。'}]}}
# CAPTION_END

OUT = Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
R = S.render
R.engine = "BLENDER_WORKBENCH"
R.resolution_x, R.resolution_y, R.resolution_percentage = 1280, 720, 100
R.fps, R.fps_base = 24, 1
R.threads_mode, R.threads = "FIXED", 3
S.frame_start, S.frame_end = 1, 240
R.image_settings.media_type = "VIDEO"
R.ffmpeg.format = "MPEG4"
R.ffmpeg.codec = "H264"
R.ffmpeg.constant_rate_factor = "MEDIUM"
R.ffmpeg.audio_codec = "NONE"
R.filepath = str(OUT / "L2.mp4")
S.display.render_aa = '5'
sh = S.display.shading
sh.light, sh.studio_light, sh.color_type = 'STUDIO', 'studio.sl', 'MATERIAL'
sh.show_specular_highlight = False
sh.show_object_outline = False
sh.show_shadows = False
sh.show_cavity = True
sh.cavity_type = 'BOTH'
sh.curvature_ridge_factor, sh.curvature_valley_factor = .55, .7
sh.cavity_ridge_factor, sh.cavity_valley_factor = .4, 1.1
S.display.matcap_ssao_distance = .085
S.display.matcap_ssao_samples = 8
S.view_settings.view_transform = "Standard"
S.view_settings.exposure = .58
S.world = bpy.data.worlds.new("Diffuse")
S.world.color = (.81,.84,.87)
rng = random.Random(803)

def mat(name, color):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color,1)
    m.roughness = 1.0
    return m

plaster=mat("Plaster",(.64,.65,.64))
inset=mat("Moulding",(.455,.489,.50))
glass=mat("Daylight",(1.,1.,1.))
floor=mat("Floor",(.44,.46,.48))
rail=mat("Rails",(.246,.292,.32))
wood=mat("Oak",(.55,.46,.375))
desk=mat("Reading table",(.67,.57,.465))
bench=mat("Seat",(.279,.348,.369))
paper=mat("Leaves",(.955,.915,.809))
edge=mat("Page edge",(.83,.77,.64))
cover=mat("Book binding",(.31,.205,.14))
lamp=mat("Lamp",(.43,.42,.38))
metal=mat("Pewter",(.50,.56,.59))
tin=mat("Tin rim",(.718,.764,.764))
steel=mat("Utensils",(.342,.393,.414))
meal=mat("Meal",(.78,.468,.179))
roll=mat("Bread",(.88,.701,.416))
food=mat("Side dish",(.664,.691,.423))
surface=mat("Mess table",(.615,.579,.524))
tom=mat("Tommy • sienna",(.75,.394,.251))
andy=mat("Andy • blue",(.225,.462,.695))
red=mat("Red • jade",(.176,.457,.406))
bald=mat("Bread • ochre",(.699,.548,.284))
tall=mat("Cup • lilac",(.442,.377,.568))
grey=mat("Near left • grey sage",(.389,.531,.446))
short=mat("Far right • slate",(.323,.443,.517))
comb=mat("Dark hair • peach",(.647,.418,.36))
blond=mat("Near right • mustard",(.652,.527,.326))
extra=[mat("Background %02d"%n,c) for n,c in enumerate([
    (.393,.489,.555),(.472,.499,.535),(.54,.52,.469),(.367,.482,.471),(.525,.492,.496)])]
spines=[mat("Stacks %02d"%n,c) for n,c in enumerate([
    (.715,.67,.574),(.419,.466,.48),(.528,.503,.429),(.59,.596,.578),(.41,.442,.389)])]

WORLD=None
def group(name, parent=None, pos=(0,0,0)):
    o=bpy.data.objects.new(name,None)
    o.empty_display_size=.04
    S.collection.objects.link(o)
    o.parent=parent if parent is not None else WORLD
    o.location=pos
    return o

def mesh(name, verts, faces, m, parent=None, smooth=False):
    geo=bpy.data.meshes.new(name)
    geo.from_pydata(verts, [], faces)
    geo.materials.append(m)
    if smooth:
        geo.polygons.foreach_set('use_smooth',[True]*len(faces))
    geo.update()
    o=bpy.data.objects.new(name,geo)
    S.collection.objects.link(o)
    o.parent=parent if parent is not None else WORLD
    return o

# Section loft. Ordered CCW rings, permitting tapered and hollow sections.
def loft(name,rings,m,p=None,smooth=True,caps=True):
    n=len(rings[0])
    last=n*(len(rings)-1)
    faces=[(j+i,j+(i+1)%n,j+n+(i+1)%n,j+n+i) for j in range(0,last,n) for i in range(n)]
    if caps:
        faces+= [tuple(reversed(range(n))),tuple(range(last,last+n))]
    return mesh(name,[v for ring in rings for v in ring],faces,m,p,smooth)

def section(z,a,b,dy=0,n=24):
    return [(a*sin(i*2*pi/n),dy-b*cos(i*2*pi/n),z) for i in range(n)]

def turned(name,profile,m,p=None,N=24,smooth=True):
    return loft(name,[section(*row,n=N) for row in profile],m,p,smooth)

def box(name,pos,size,m,p=None,b=0,yaw=0):
    a,c,d=(s/2 for s in size)
    o=loft(name, [[(-a,-c,z),(a,-c,z),(a,c,z),(-a,c,z)] for z in [-d,d]],m,p,False)
    o.location=pos
    o.rotation_euler.z=rad(yaw)
    if b:
        mod=o.modifiers.new("Soft edge",'BEVEL')
        mod.width=b
        mod.segments=3
        mod.harden_normals=True
    return o

spheres={}
def oval(name,pos,r,m,p=None,n=16):
    key=m,n
    if key not in spheres:
        shape=[]
        for i in range(1,n):
            ang=pi*i/n-pi/2
            shape.append((sin(ang),cos(ang),cos(ang)))
        o=turned(name,shape,m,p,n*2)
        spheres[key]=o.data
    else:
        o=bpy.data.objects.new(name,spheres[key])
        S.collection.objects.link(o)
        o.parent=p if p is not None else WORLD
    o.location=pos
    o.scale=r if isinstance(r,(tuple,V,list)) else (r,r,r)
    return o

def zrot(deg):
    return Quaternion((0,0,1),rad(deg))

def frame(o,t,loc=None,q=None,scale=None):
    if loc is not None:
        o.location=loc
        if t:o.keyframe_insert("location",frame=t)
    if q is not None:
        o.rotation_mode='QUATERNION'
        if o.get('rotated') and q.dot(o.rotation_quaternion)<0:q=-q
        o.rotation_quaternion=q
        if t:
            o.keyframe_insert("rotation_quaternion",frame=t)
            o['rotated']=True
    if scale is not None:
        o.scale=scale
        if t:o.keyframe_insert("scale",frame=t)

def align(o,a,b,t=None,radius=1):
    v=V(b)-V(a)
    frame(o,t,a,V((0,0,1)).rotation_difference(v.normalized()),(radius,radius,v.length))

def rod(name,a,b,r,m,p=None,n=12):
    o=turned(name,[(0,r,r),(1,r,r)],m,p,n)
    align(o,a,b)
    return o

def tube(name,points,r,m,p=None,n=10):
    pts=list(map(V,points))
    rings=[]
    normal=V((0,1,0))
    for i,pt in enumerate(pts):
        axis=(pts[min(i+1,len(pts)-1)]-pts[max(0,i-1)]).normalized()
        if abs(normal.dot(axis))>.98:normal=axis.orthogonal()
        side=axis.cross(normal).normalized()
        normal=side.cross(axis).normalized()
        rings.append([pt+r*(normal*cos(2*pi*j/n)+side*sin(2*pi*j/n)) for j in range(n)])
    return loft(name,rings,m,p)

def interp(t,knots):
    if t<=knots[0][0]:return tuple(knots[0][1:])
    if t>=knots[-1][0]:return tuple(knots[-1][1:])
    i=next(j for j in range(len(knots)-1) if knots[j+1][0]>=t)
    a,b=knots[i:i+2]
    l,r=knots[max(i-1,0)],knots[min(i+2,len(knots)-1)]
    d=b[0]-a[0]
    u=(t-a[0])/d
    out=[]
    for j in range(1,len(a)):
        # Hermite slopes, clamped at extrema for planted contacts
        def slope(l,a,b):
            if (b[j]-a[j])*(a[j]-l[j])<=0:return 0
            return (b[j]-l[j])/(b[0]-l[0])
        m0=slope(l,a,b) if i else (b[j]-a[j])/d
        m1=slope(a,b,r) if r!=b else (b[j]-a[j])/d
        out.append(a[j]+u*u*(3-2*u)*(b[j]-a[j])+d*u*(1-u)*((1-u)*m0-u*m1))
    return tuple(out)

X,Y,Z=V((1,0,0)),V((0,1,0)),V((0,0,1))

def makehead(name,m,p,n):
    shape=[(-.122,.014,.022,-.052),(-.119,.034,.045,-.040),(-.106,.051,.064,-.025),
        (-.087,.061,.077,-.015),(-.058,.070,.087,-.008),(-.020,.077,.099,-.001),
        (.019,.079,.106,.005),(.046,.077,.102,.009),(.074,.069,.090,.012),
        (.094,.056,.074,.014),(.11,.039,.053,.014),(.119,.022,.030,.013),(.123,.006,.008,.012)]
    rings=[[(x,max(-.084,y),w) for x,y,w in section(*row,n=n)] for row in shape]
    skull=loft(name+' | head',rings,m,p)
    # One planar cue, flush with the front plane. No facial features.
    key=m.name+' | anterior'
    face=bpy.data.materials.get(key) or mat(key,[.56*c for c in m.diffuse_color[:3]])
    mesh(name+' | front',[(.029*cos(i*pi/18),-.0845,.051*sin(i*pi/18)-.011)
                         for i in range(36)],[tuple(range(36))],face,skull)
    return skull

def segment(name,m,p,kind,fac=1,N=20):
    profiles={
        'upper_arm':[(-.16,.017),(-.117,.044),(-.04,.06),(.13,.064),(.33,.056),
                     (.55,.052),(.77,.043),(.96,.037),(1.06,.032),(1.115,.01)],
        'forearm':[(-.115,.013),(-.08,.032),(.04,.041),(.24,.046),(.47,.041),
                   (.72,.031),(.96,.026),(1.05,.023),(1.095,.008)],
        'thigh':[(-.12,.032),(-.03,.078),(.18,.085),(.40,.079),(.80,.059),(1,.053),(1.1,.021)],
        'shin':[(-.09,.029),(-.025,.052),(.17,.058),(.32,.060),(.68,.042),(.94,.032),(1.06,.02)],
        'neck':[(-.21,.042),(.08,.066),(.61,.058),(1,.052),(1.1,.044)]}
    return turned(name+' | '+kind, [(z,r*fac,r*fac) for z,r in profiles[kind]],m,p,N)

# An articulated figure is keyed with a spine, an independent cervical joint,
# 2 upper/lower chains per side and wrist/ankle endpoints. Root space is metric.
class Actor:
    def __init__(self,name,m,yaw,hip,bulk=1,far=False):
        self.name,self.m,self.hip,self.yaw,self.bulk=name,m,V(hip),yaw,bulk
        p=self.p=group(name)
        self.f=zrot(yaw)@-Y
        self.rt=zrot(yaw)@-X
        n=12 if far else 28
        self.head=makehead(name,m,p,n if far else 48)
        self.neck=segment(name,m,p,'neck',bulk,n)
        self.pelvis=oval(name+' | pelvis',hip,(.168*bulk,.127*bulk,.129),m,p,8 if far else 16)
        self.pelvis.rotation_euler.z=rad(yaw)
        self.body=turned(name+' | torso',[(z,a*bulk,b*bulk,c) for z,a,b,c in [
            (-.09,.119,.094,.00),(.1,.142,.115,.0),(.23,.144,.113,.0),(.42,.16,.121,-.006),
            (.66,.18,.129,-.005),(.84,.197,.118,0),(.94,.2,.107,.0),
            (1.04,.173,.085,.0),(1.105,.105,.064,.0),(1.14,.059,.05,.0)]],m,p,n)
        self.arms=[]
        self.legs=[]
        for side in ['L','R']:
            self.arms.append([segment(name+side,m,p,k,bulk,n) for k in ['upper_arm','forearm']])
            self.legs.append([segment(name+side,m,p,k,bulk,n) for k in ['thigh','shin']]+[
                  oval(name+side+' | foot',(0,0,0),(.055,.135,.052),m,p,8 if far else 16)])
        self.sh={}
        self.grips={}
        self.far=far
    def pose(self,t,shoulders,head,yaw,pitch,roll=0,turn=0,hs=1):
        shoulders,head=V(shoulders),V(head)
        axis=(shoulders-self.hip).normalized()
        width=(zrot(turn)@self.rt)
        perp=axis.cross(width).normalized()
        mid=perp.cross(axis)
        q=Matrix((mid,perp,axis)).transposed().to_quaternion()
        frame(self.body,t,self.hip,q,(1,1,(shoulders-self.hip).length))
        for i in (0,1):
            self.sh[i]=shoulders+(2*i-1)*width*.178*self.bulk
        hq=Euler((rad(pitch),rad(roll),rad(yaw)),'XYZ').to_quaternion()
        frame(self.head,t,head,hq,(hs,hs,hs) if self.head.get("sized") is None else None)
        self.head['sized']=True
        align(self.neck,shoulders+.019*axis,head+hq@V((0,.023,-.061)),t)
        self.h,self.hq=head,hq
        self.bite=head+hq@V((0,-.091,-.067))*hs
    def arm(self,t,i,elbow,wrist):
        align(self.arms[i][0],self.sh[i],elbow,t)
        align(self.arms[i][1],elbow,wrist,t)
    def legs_pose(self,t,i,knee,ankle,pitch=0,shift=0):
        a,b,foot=self.legs[i]
        align(a,self.hip+(2*i-1)*.093*self.rt,knee,t)
        align(b,knee,ankle,t)
        q=zrot(self.yaw+shift)@Quaternion(X,rad(pitch))
        frame(foot,t,V(ankle)+q@V((0,-.057,-.022)),q)
    def sit(self):
        for i,sg in enumerate((-1,1)):
            hip=self.hip
            knee=hip+.403*self.f+.119*sg*self.rt-.035*Z
            ankle=knee-.085*self.f+.019*self.rt*sg
            ankle.z=-.687
            self.legs_pose(None,i,knee,ankle,0,sg*7)
        return self
    def grip(self,t,i,elbow,center,direction=None,twist=0,s=1):
        # Local grip extends down -Y from wrist to metacarpals.
        if i not in self.grips:
            h=self.grips[i]=group(self.name+' | grasp '+str(i),self.p)
            oval('Palm',(0,.012,0),(.037,.045,.038),self.m,h,9)
            if not self.far:
                for j in range(4):
                    z=(1.5-j)*.019
                    oval('Curled fingers',((1-2*i)*.007,-.023+.003*j,z),(.034-.001*j,.022,.011),self.m,h,7)
                oval('Thumb',((1-2*i)*.027,-.009,.024),(.017,.033,.018),self.m,h,8)
        center=V(center)
        d=(center-V(elbow)).normalized() if direction is None else V(direction).normalized()
        q=(-Y).rotation_difference(d)@Quaternion(Y,rad(twist))
        self.arm(t,i,elbow,center-.055*s*d)
        frame(self.grips[i],t,center,q,(s,s,s) if s!=1 else None)
    def neutral(self,t,i):
        sg=2*i-1
        ell=self.sh[i]+.021*self.rt*sg-.292*Z+.043*self.f
        self.grip(t,i,ell,ell+.162*self.f-.255*Z)


def table(pos,w,d,material,p=None):
    x,y=pos
    box("Solid tabletop",(x,y,-.026),(w,d,.052),material,p,.008)
    for s in (-1,1):
        box("Apron",(x+s*(w/2-.055),y,-.083),(.039,d-.09,.078),wood,p)
        for ss in (-1,1):
            box("Leg",(x+s*(w/2-.055),y+ss*(d/2-.055),-.412),(.06,.06,.695),rail,p)

def chair(x,y,yaw,p=None):
    base=group("Reading chair",p,(x,y,0))
    base.rotation_euler.z=rad(yaw)
    box("Seat pan",(0,0,-.309),(.419,.396,.048),bench,base,.019)
    o=box("Backrest",(0,.206,.015),(.45,.047,.275),bench,base,.019)
    o.rotation_euler.x=rad(-7)
    for sg in [-1,1]:
        rod("Front leg",(sg*.175,-.168,-.75),(sg*.175,-.157,-.325),.016,rail,base)
        rod("Back leg",(sg*.178,.159,-.75),(sg*.178,.195,.065),.016,rail,base)

def mug(p,angle=0,r=.04):
    pivot=group("Tin cup",p)
    prof=[(0,.86),(.002,.94),(.006,.966),(.067,1),(.069,1.05),(.072,1.05),
           (.073,1),(.072,.945),(.067,.944),(.009,.914),(.006,.83),(.006,.02)]
    inner=turned("Open cup",[(z,r*a,r*a) for z,a in prof],metal,pivot,36)
    inner.data.materials.append(tin)
    for j in range(4*36,7*36):
        inner.data.polygons[j].material_index=1
    tube("Loop handle",[(r-.002+.031*sin(j*pi/16),0,.038+.026*cos(j*pi/16)) for j in range(17)],.004,tin,pivot)
    pivot.rotation_euler.z=rad(angle)
    return pivot

def walker(name,m,first,last,y,x0,x1,tray=False,scale=1):
    yaw=90 if x1>x0 else -90
    man=Actor(name,m,yaw,(0,0,.164),far=True)
    if tray:
        load=group("Tray in passage",man.p)
        box("Tray",(0,0,0),(.31,.391,.024),metal,load,.01)
        box("Tray rim",(0,0,-.009),(.283,.362,.018),steel,load,.008)
        mug(load,90).location=(.045,.033,.013)
        oval("Food",(-.044,-.031,.025),(.06,.06,.024),meal,load,10)
    man.p.scale=(scale,scale,scale)
    step=.564*scale
    for t in range(first,last+1):
        dx=(x1-x0)*(t-first)/(last-first)
        phase=abs(dx)/step
        frame(man.p,t,(x0+dx,y,-.75*(1-scale)))
        bob=.014*cos(phase*2*pi)
        sway=.023*sin(phase*pi)
        man.hip=V((0,sway,.159+bob))
        frame(man.pelvis,t,man.hip)
        man.pose(t,man.hip+.437*Z+.036*man.f,man.hip+.671*Z+.095*man.f,
                 yaw+3*sin(phase*pi),9+3*cos(phase*pi),0,6*sin(phase*pi))
        for i,sg in enumerate([-1,1]):
            v=(phase+i)%2
            if v<1:
                f=.5-v
                h=0
            else:
                u=v-1
                f=-.5+u*u*(3-2*u)
                h=sin(pi*u)
            ankle=man.f*(f*step)+sg*.098*man.rt+Z*(-.687+.103*h)
            hip=man.hip+sg*.098*man.rt
            axis=ankle-hip
            knee=(hip+ankle)*.5+max(.0006,.446**2-.25*axis.length_squared)**.5*(
                man.f-axis.normalized()*man.f.dot(axis.normalized())).normalized()
            man.legs_pose(t,i,knee,ankle,20*h)
            if tray:
                mid=V((0,sway,.405+bob))+man.f*.372
                frame(load,t,mid)
                man.grip(t,i,man.sh[i]-.252*Z+.054*man.f,mid+sg*.19*man.rt-Z*.017)
            else:
                el=man.sh[i]-.296*Z+man.f*(-f*.213-.035)
                man.grip(t,i,el,el-.295*Z+man.f*(.057-f*.216))

# Single optical rig, separate sets. The 79 -> 80 step is a hard cut.
camdata=bpy.data.cameras.new("Gate 36 mm")
cam=bpy.data.objects.new("Camera",camdata)
S.collection.objects.link(cam)
S.camera=cam
camdata.sensor_fit='HORIZONTAL'
camdata.sensor_width=36
camdata.clip_start=.022
camdata.clip_end=65
def optic(t,pos,az,horizon,fl):
    # A level gate with vertical offset preserves the measured upright jambs.
    frame(cam,t,pos,zrot(az)@Quaternion(X,pi/2))
    camdata.lens=36*fl/1280
    camdata.shift_y=(horizon-360)/1280
    camdata.keyframe_insert("lens",frame=t)
    camdata.keyframe_insert("shift_y",frame=t)

S.timeline_markers.new("01 | Reading desk", frame=1)
S.timeline_markers.new("02 | Mess hall", frame=80)
WORLD=group("01 • Library")
box('Floor',(0,4,-.79),(12,13,.08),floor)
box('Back wall',(0,7.91,1.18),(12,.14,4.0),plaster)
for x in [-3.244,.654,4.55]:
    box("Reveal",(x,7.775,1.51),(1.34,.153,2.27),inset)
    box("Sunlight",(x,7.686,1.51),(1.079,.026,2.099),glass)
    box("Stone sill",(x,7.613,.484),(1.389,.30,.082),wood)
for x in [-1.43,2.09]:
    box("Frame",(x,7.792,.979),(.57,.051,.403),wood)
    box("Insert",(x,7.757,.979),(.504,.03,.344),inset)
    box("Print",(x,7.73,.979),(.391,.02,.266),paper)
box("Shelf backing",(0,7.55,-.191),(8,.025,1.00),rail)
for x in [-3.45,-2.09,-.73,.63,1.99]:
    for z in [-.7,-.372,-.041,.277]:
        box("Stack",(x,7.356,z),(1.354,.393,.045),wood)
    box("End board",(x-.679,7.37,-.22),(.037,.36,1.02),wood)
    for z in [-.35,-.018,.299]:
        a=x-.658
        while a<x+.61:
            w=rng.uniform(.057,.115)
            h=rng.uniform(.19,.284)
            b=box("Volume",(a+w*.5,7.32+rng.uniform(-.024,.03),z+h*.5),(w-.004,.216,h),rng.choice(spines))
            if rng.random()<.15:b.rotation_euler.y=rad(rng.uniform(-6,6))
            a+=w
table((-.042,4.71),2.95,1.04,desk)
for x in (-1.62,-.947,-.313,.221,.924,1.65):
    chair(x,3.894,180)
    chair(x+.089,5.414,0)
table((.036,1.425),.640,1.518,desk)
chair(-.563,1.065,90)
chair(.401,1.465,-63)
# Articulated lamp: stepped shoe, socket, parallel swept arms, hood with diffuser.
def reading_light():
    lp=group("Reading lamp",pos=(.205,1.534,0))
    box("Plinth",(-.026,0,.009),(.145,.105,.018),lamp,lp,.008)
    box("Base moulding",(.007,0,.018),(.077,.095,.026),lamp,lp,.009)
    box("Switch",(-.047,-.012,.021),(.01,.019,.009),steel,lp,.003)
    box("Swivel",(.001,0,.039),(.023,.021,.032),steel,lp,.004).rotation_euler.y=rad(-16)
    for dy in (-.004,.004):
        pts=[]
        for j in range(24):
            a=j*pi/46
            pts.append((-.148*(1-cos(a)),dy+.007*sin(a),.046+.157*sin(a)))
        tube("Gooseneck",pts,.0029,steel,lp,12)
    hood=group("Lamp shade",lp,(-.147,.035,.20))
    hood.rotation_euler.z=rad(9)
    section2=[(-.036,-.020),(-.033,.006),(-.022,.018),(.017,.018),(.032,.006),(.035,-.020)]
    shaft=loft("Folded housing",[[(x,y,z) for x,z in section2] for y in [-.197,.197]],lamp,hood,False)
    be=shaft.modifiers.new('Fold radius','BEVEL')
    be.width=.004
    be.segments=3
    box("Diffuser",(0,0,-.021),(.059,.383,.003),paper,hood,.001)
    tube("Cord",[(.041,.023,.008),(.066,.025,.003),(.125,.014,.003),(.153,0,.003),(.161,-.024,-.025),
                 (.165,-.036,-.14),(.162,-.039,-.55)],.0022,steel,lp)
    tube("Cable return",[(-.065,.015,.002),(-.10,.04,.002),(-.126,.032,.002),(-.141,.01,.002)],.002,steel,lp)
reading_light()
book=group("Library volume",pos=(-.024,1.534,0))
book.rotation_euler.z=rad(-6)
for z in [.002,.021]:box("Cover",(0,0,z),(.188,.138,.0035),cover,book,.0015)
box("Page block",(0,0,.011),(.185,.133,.018),paper,book,.001)
box("Spine",(.092,0,.012),(.006,.138,.022),cover,book,.002)
# The pencil projects through the lower edge, its far tip rests on the writing area.
pencil=group("Pencil")
rod("Barrel",(0,0,.009),(0,0,.136),.0033,wood,pencil,8)
rod("Ferrule",(0,0,.129),(0,0,.139),.00352,steel,pencil,12)
rod("Eraser",(0,0,.139),(0,0,.145),.0034,cover,pencil,12)
turned("Point",[(0,.00036,.00036),(.011,.0033,.0033)],edge,pencil,8)
box("Paper",(-.027,.964,.003),(.222,.264,.005),paper,b=.001)
student=Actor("T | Study",tom,84,(-.535,1.043,-.172)).sit()
for t in range(1,80):
    track,vh=interp(t,[(1,0,208),(6,.176,207),(12,.349,205),(19,.515,203),
        (26,.679,202),(33,.792,198),(42,.891,192),(51,.933,186),(60,.957,181),(70,.983,179),(79,1,177)])
    optic(t,(.1473*track,.0044*track,.3327),12.531*track,vh,2132)
    yaw,pitch,bob,lean=interp(t,[(1,67,11,0,0),(12,68,10,.001,-.001),(23,69,8.4,.003,-.002),
        (29,69.5,7,.004,0),(39,70,6,.006,-.003),(54,71,5,.005,-.006),
        (66,70,5.5,.004,-.004),(74,69,5,.003,-.003),(79,69,5.4,.003,-.001)])
    student.pose(t,(-.311+lean,1.033,.204+bob*.6),(-.162+lean,1.047,.303+bob),yaw,pitch,-3,turn=18,hs=.99)
    student.grip(t,0,(-.122,1.213,.049),(-.172+lean,1.136,.241+bob),(-.35,-.35,.87))
    a,d=interp(t,[(1,-.049,.001),(13,-.069,.001),(29,-.106,.002),(48,-.136,.001),(69,-.164,0),(79,-.17,0)])
    tip=V((.011+d,.941,.006))
    pq=Euler((.179,a,0)).to_quaternion()
    frame(pencil,t,tip,pq)
    student.grip(t,1,(-.218,.643,.049),tip+pq@V((-.024,0,.063)),(.92,.39,-.01),twist=15)
reader=Actor("Reader",extra[2],180,(.924,4.012,-.17),far=True).sit()
for t in (1,20,41,79):
    reader.pose(t,(.914,4.13,.157),(.907,4.24,.179),181,39+1.5*sin(.12*t))
    for i in (0,1):
        sg=1-2*i
        reader.grip(t,i,(.926+.176*sg,4.30,.035),(.92+.075*sg,4.55,.072))
shelver=Actor("Browsing",extra[0],156,(-.449,6.62,.157),far=True)
for i,sg in enumerate([-1,1]):
    shelver.legs_pose(None,i,(-.462-.12*sg,6.68,-.265),(-.45-.157*sg,6.58,-.687))
for t in range(1,80,2):
    a=interp(t,[(1,0),(12,.05),(24,.26),(41,.83),(54,1),(73,.98),(79,.97)])[0]
    shelver.pose(t,(-.472-.021*a,6.855+.125*a,.543-.145*a),(-.562-.018*a,6.982+.185*a,.697-.212*a),145+24*a,30+34*a)
    for i,sg in enumerate([1,-1]):
        shelver.grip(t,i,(-.468+sg*.273,6.949,.301-.111*a),(-.528+sg*.207,7.147,.134-.095*a))
walker("Library aisle",extra[3],1,56,6.137,-.469,1.794,scale=.9)

# 02. The dolly travels along the centre of the table. The horizon lifts
# slightly towards the end. Distance samples fit the cup diameters and jambs.
WORLD=None
WORLD=group("02 • Mess hall",pos=(30,0,0))
TRAVEL=[(80,-.141,224),(95,.087,226),(108,.303,225),(128,.533,225),
        (144,.748,226),(153,.922,224),(168,1.131,226),(183,1.339,234),
        (204,1.505,235),(219,1.618,235),(240,1.715,240)]
for t in range(80,241):
    D,vh=interp(t,TRAVEL)
    optic(t,(30,-D,.296),0,vh,2388)


# Recessed window bays and the service counter.
box("Hall floor",(0,4,-.79),(15,16,.08),floor)
box("Hall wall",(0,9.65,1.37),(12,.3,4.3),inset)
for x in [-.962,.826]:
    box("Deep frame",(x,9.47,.91),(.87,.201,1.61),rail)
    for sg in [-1,1]:
        box("Light",(x+.183*sg,9.34,.96),(.309,.029,1.56),glass)
        for dx in [-.085,.006,.082]:
            box("Glazing bar",(x+.183*sg+dx,9.301,.96),(.014,.04,1.559),rail)
    for h,w in [(.586,.017),(.985,.075),(1.523,.019)]:
        box("Transom",(x,9.27,h),(.824,.068,w),rail)
    box("Sill",(x,9.27,.172),(.972,.34,.097),plaster)
for x in [-2.07,-.082,1.943]:
    box("Column",(x,9.237,.808),(.082,.29,2.831),inset)
for x in [-2.4,.0,2.39]:
    box("Pass",(x,7.914,.062),(2.17,.45,.157),rail)
    box("Countertop",(x,7.914,.155),(2.18,.547,.046),metal)
    for k in range(-3,4):
        box("Pan",(x+k*.28,7.92,.206),(.235,.33,.062),steel)

def refectory(x,y,length):
    table((x,y),.808,length,surface)
    for sg in [-1,1]:
        box("Long bench",(x+.586*sg,y,-.309),(.284,length,.06),bench,b=.012)
        for sg2 in [-1,1]:
            box("Bench support",(x+.587*sg,y+sg2*(length/2-.124),-.539),(.193,.057,.418),rail)
refectory(0,1.118,3.23)
refectory(0,5.255,2.02)
box("End seat",(0,2.906,-.31),(.445,.302,.06),bench,b=.01)
for sg in [-1,1]:
    box("End support",(.15*sg,2.91,-.541),(.04,.222,.42),rail)
    refectory(1.74*sg,2.6,6.35)

def tray(x,y,rotation=0,far=False):
    p=group("Divided tray",pos=(x,y,0))
    p.rotation_euler.z=rad(rotation)
    box("Tray underside",(0,0,.004),(.26,.346,.008),steel,p,.003)
    if far:
        box("Plate",(0,0,.016),(.277,.356,.019),tin,p)
        return
    def rect(z,w,d,h):
        return [(ix*(w-h)+h*cos((q+j/4)*pi*.5),iy*(d-h)+h*sin((q+j/4)*pi*.5),z)
                for q,(ix,iy) in enumerate([(1,1),(-1,1),(-1,-1),(1,-1)]) for j in range(5)]
    def bin(cx,cy,w,d):
        prof=[rect(z,w*.5*fac,d*.5*fac,h) for z,fac,h in [
            (.004,.877,.009),(.021,.993,.015),(.024,1,.015),(.025,.99,.015),
            (.025,.93,.013),(.023,.89,.013),(.009,.764,.012),(.008,.711,.013)]]
        o=loft("Pressed compartment",prof,metal,p)
        o.location=(cx,cy,0)
        o.data.materials.append(tin)
        for f in o.data.polygons:
            if 40<=f.index<100:f.material_index=1
    bin(-.065,0,.151,.365)
    for j in [-1,0,1]:
        bin(.075,j*.122,.132,.121)
    for i in range(19):
        pos=(-.065+rng.uniform(-.034,.034),-.044+rng.uniform(-.065,.035),rng.uniform(.013,.025))
        oval("Serving",pos,(rng.uniform(.015,.032),.021,rng.uniform(.01,.02)),meal,p,6)
    for i in range(7):
        pos=(.071+rng.uniform(-.027,.026),rng.uniform(-.025,.025),.023)
        oval("Vegetables",pos,(.018,.016,.012),food,p,6)
    for i in range(4):
        oval("Slices",(.073,-.15+i*.018,.019),(.037,.011,.009),meal,p,6)
    box("Bread",(-.068,.088,.03),(.106,.067,.034),roll,p,.014)
    return p

for y in [.066,.779,1.466,2.092]:
    tray(-.206,y,-2)
    tray(.206,y,182)
tray(.004,2.538,-91)
for x,y,a in [(.028,.294,0),(-.102,.446,179),(.031,1.02,3),(.033,1.64,0),
              (.042,1.844,177),(.057,2.25,140),(-.274,2.319,200),(-.0,1.93,8)]:
    mug(WORLD,a,r=.038).location=(x,y,.001)

# Far tables: silhouettes on both sides of the central sight line.
for j,(x,y,look,lean) in enumerate([
    (-.536,4.392,77,.16),(-.529,5.11,55,.22),(-.532,5.82,96,.155),
    (.53,4.225,-79,.166),(.54,4.935,-86,.206),(.535,5.595,-64,.27),
    (1.21,4.36,122,.127),(-1.196,4.54,-91,.108),(-1.222,5.614,-55,.16),
    (1.22,5.824,82,.16)]):
    s=1 if look>0 else -1
    a=Actor("Diner %02d"%j,extra[j%5],90*s,(x,y,-.167),far=True).sit()
    tray(x+.328*s,y,(s-1)*90,True)
    for t in list(range(80,240,5))+[240]:
        v=sin(t*.093+j*4.17)
        a.pose(t,(x+s*.089,y,.224),(x+s*lean+.016*v,y,.324+.025*v+.016*(j%2)),look+8*v,14+13*v)
        for i in [0,1]:
            sig=(1-2*i)*s
            el=V((x+.163*s,y+sig*.178,.047))
            lift=(.5+.5*sin(t*.084+j*13.7))**4 if i==1 else 0
            if j==4 and i==1:lift=.90-.058*v
            grip=V((x+s*.375,y+sig*.084,.065)).lerp(a.bite,lift)
            a.grip(t,i,el,grip)
for j,(x,y,az) in enumerate([(-.31,7.54,-8),(.288,7.5,-35),(.765,7.64,1),
                              (-.888,7.365,149),(-.676,7.429,115),(1.102,7.433,189),
                              (2.322,7.42,-81),(-2.203,7.46,54)]):
    a=Actor("Serving line %02d"%j,extra[(j+3)%5],az,(x,y,.157),far=True)
    for i in [0,1]:
        kn=a.hip+.104*(2*i-1)*a.rt-.424*Z+.052*a.f
        a.legs_pose(None,i,kn,kn-.419*Z-.041*a.f)
    for t in list(range(80,240,6))+[240]:
        v=sin(.079*t+j*3.1)
        a.pose(t,(x+.031*v,y,.574+.014*v),(x+.057*v,y,.761+.037*v),az+15*v,12+6*v)
        for i in [0,1]:a.neutral(t,i)

walker("Passing tray A",extra[0],80,133,3.574,.286,-1.457,True)
walker("Queue A",extra[1],80,240,6.527,-.88,1.33,scale=.974)
walker("Queue B",extra[3],80,240,6.967,-.16,.284,scale=.974)
walker("Crossing",extra[0],168,240,3.845,-1.653,1.012,scale=.91)
walker("Passing tray B",extra[4],187,240,3.361,2.501,.796,True,scale=.966)

# Eating utensils are rigid from the grip to the bowl. A second endpoint rule
# below keeps the bowl on the tilted head during each bite.
class Spoon:
    def __init__(self,actor,i):
        self.a,self.i=actor,i
        self.p=group(actor.name+" | spoon",actor.p)
        turned("Spoon bowl",[(-.009,.005,.004),(-.007,.015,.01),(-.002,.024,.016),
               (0,.026,.017),(.0015,.025,.016),(-.0005,.022,.014),(-.005,.014,.008),(-.007,.006,.004)],tin,self.p,24)
        tube("Spoon shaft",[(.016,0,-.001),(.037,0,.004),(.078,0,.004),(.124,0,.006),(.152,0,.007)],.0038,steel,self.p,10)
        oval("End",(.14,0,.007),(.016,.006,.0036),steel,self.p,7)
        self.food=oval("Bite",(0,0,.005),(.021,.014,.01),meal,self.p,8)
    def at(self,t,tip,dirn,elbow,amount=0):
        vec=V(dirn).normalized()
        up=(vec.cross(Z)).cross(vec).normalized()
        q=Matrix([vec,up.cross(vec),up]).transposed().to_quaternion()
        frame(self.p,t,tip,q)
        frame(self.food,t,scale=(.021*amount,.015*amount,.012*amount))
        self.a.grip(t,self.i,elbow,V(tip)+q@V((.105,0,.004)),s=.97)

def sidepose(a,t,k,shoulder,ang=0,hs=1):
    # Head coordinates bound to measured seated poses in world metres.
    x,y,z,yaw,pitch,roll=interp(t,k)
    if a.m==andy:
        lift=interp(t,[(80,0),(164,0),(191,.008),(222,.018),(240,.021)])[0]
        z+=lift
        pitch-=lift*325
        yaw-=lift*422
    elif a.m==tom:
        z+=.006
        pitch-=2
    elif a.m==red:hs=.948
    initial=k[0]
    base=V(shoulder)
    base.x+=.48*(x-initial[1])
    base.y+=.51*(y-initial[2])
    base.z+=.51*(z-initial[3])
    a.pose(t,base,(x,y,z),yaw,pitch,roll,turn=ang,hs=hs)
def food_amount(t,events):
    return max(0.0,interp(t,events)[0])

# At the head of the table, a spoonful already halfway up at the cut.
a=Actor("Red",red,0,(0,2.938,-.173),1.058).sit()
sp=Spoon(a,0)
red_keys=[(80,-.02,2.673,.270,4,40,-2),(87,.002,2.666,.266,7,34,-2),
   (94,.014,2.666,.263,9,32,2),(111,-.007,2.683,.267,1,43,-1),(120,-.055,2.707,.299,-3,30,-5),
   (133,-.098,2.716,.311,-5,29,-13),(146,-.115,2.714,.307,8,32,-16),
   (154,-.110,2.715,.302,18,26,-15),(171,-.113,2.72,.301,7,37,-16),
   (188,-.124,2.71,.29,5,39,-14),(211,-.128,2.707,.291,4,35,-18),
   (224,-.118,2.707,.288,5,37,-17),(240,-.114,2.716,.293,2,39,-14)]
for t in range(80,241):
    sidepose(a,t,red_keys,(0,2.787,.187))
    a.grip(t,1,(-.246,2.584,.042),(-.032,2.497,.049))
    x,y,z,contact,slant=interp(t,[(80,-.005,2.501,.136,.04,.21),(85,.0,2.558,.154,.98,.09),
        (90,.008,2.57,.161,1,.01),(97,.015,2.564,.16,1,-.01),(103,.006,2.563,.159,.71,.04),
        (111,-.02,2.537,.121,0,.18),(123,-.048,2.501,.057,0,.38),(131,-.023,2.533,.028,0,.717),
        (141,.009,2.557,.033,0,.943),(150,.047,2.531,.028,0,.82),(159,.014,2.495,.023,0,.718),
        (168,-.053,2.502,.032,0,.297),(179,-.029,2.501,.068,0,.105),(186,-.032,2.52,.081,0,.236),
        (202,-.032,2.517,.038,0,.453),(207,-.012,2.55,.025,0,.297),(219,-.026,2.551,.118,0,.114),
        (224,-.037,2.525,.134,0,.127),(232,-.029,2.514,.061,0,.423),(240,-.028,2.514,.024,0,.702)])
    sp.at(t,V((x,y,z)).lerp(a.bite,contact),(1,-.105,slant),(.219,2.552,.044),
          food_amount(t,[(80,1),(86,.94),(89,0),(159,0),(173,.75),(207,.68),(222,1),(233,0)]))

# Far left. The slice moves with the far hand, opposite hand resting over the tray.
a=Actor("Bread",bald,90,(-.607,2.112,-.161),1.151).sit()
bread=group("Bread slice",a.p)
box("Bread",(0,0,.0),(.035,.047,.083),roll,bread,.011)
sp=Spoon(a,1)
for t in range(80,241):
    sidepose(a,t,[(80,-.409,2.159,.357,60,8,2),(94,-.407,2.161,.346,78,11,2),
        (104,-.404,2.155,.338,74,17,0),(119,-.406,2.15,.364,80,4,0),
        (128,-.399,2.16,.368,79,4,1),(151,-.389,2.14,.356,74,3,0),(174,-.383,2.131,.351,69,10,0),
        (188,-.415,2.128,.345,54,9,-4),(215,-.421,2.13,.327,57,16,2),(240,-.395,2.155,.352,65,9,1)],
        (-.483,2.112,.224),-8,hs=1.035)
    x,z,contact,pitch=interp(t,[(80,-.046,.075,0,39),(87,-.064,.089,0,25),(97,-.113,.133,0,-3),
        (110,-.141,.136,0,-16),(116,-.212,.214,.08,-19),(122,-.272,.265,.97,-37),
        (129,-.268,.26,1,-43),(143,-.262,.242,.8,-53),(157,-.248,.227,.44,-42),
        (166,-.214,.218,.18,-34),(176,-.109,.134,0,-6),(181,-.055,.094,0,38),
        (198,-.07,.085,0,52),(212,-.066,.078,0,43),(240,-.092,.058,0,50)])
    loc=V((x,2.275,z)).lerp(a.bite+V((.034,.01,-.017)),contact)
    q=Quaternion(Y,rad(pitch))
    frame(bread,t,loc,q,(1,1,1-.221*min(1,max(0,(t-127)/9))))
    a.grip(t,0,(-.265,2.315,.052),loc+(q@V((-.024,.004,-.028))))
    sp.at(t,(-.064+.011*cos(t*.3),1.989,.122+.009*sin(.172*t)),(-.143,.79,-.74),(-.368,1.902,.049))

# Far right, profile. The spoon clears the face just after the cut.
a=Actor("Right four",short,-90,(.594,2.158,-.167)).sit()
sp=Spoon(a,1)
for t in range(80,241):
    sidepose(a,t,[(80,.317,2.196,.311,-67,18,-3),(95,.327,2.2,.306,-62,14,0),
        (109,.319,2.193,.293,-53,18,2),(130,.328,2.175,.304,-63,30,-4),
        (158,.304,2.19,.271,-48,34,0),(185,.275,2.189,.269,-45,32,3),
        (218,.292,2.189,.284,-54,20,0),(240,.279,2.18,.288,-53,27,2)],
        (.438,2.172,.186),8)
    x,z,c,pit=interp(t,[(80,.223,.208,1,.21),(86,.226,.185,.58,.27),(98,.161,.164,0,.437),
            (119,.118,.038,0,.79),(142,.119,.029,0,.69),(158,.119,.035,0,.83),
            (184,.15,.039,0,.72),(202,.131,.026,0,.73),(221,.143,.043,0,.67),(240,.13,.034,0,.65)])
    sp.at(t,V((x,2.163,z)).lerp(a.bite,c),(-.985+pit*1.62,.513,pit),(.284,2.371,.044),.0)
    a.grip(t,0,(.356,1.952,.047),(.122,1.92,.048))


# Left third seat. One hand initially stays near the centre cup. The other
# lifts the handled cup around f97 and again as the foreground pair are revealed.
a=Actor("Cup",tall,90,(-.602,1.422,-.163),1.03).sit()
cup=mug(WORLD,180,.04)
for t in range(80,241):
    sidepose(a,t,[(80,-.39,1.362,.399,58,9,0),(95,-.361,1.38,.395,41,5,1),
        (108,-.376,1.377,.392,47,6,0),(118,-.376,1.382,.395,65,12,2),
        (135,-.333,1.379,.383,56,15,2),(145,-.304,1.366,.381,43,15,0),
        (170,-.283,1.373,.377,37,14,-2),(191,-.302,1.365,.38,36,12,2),
        (214,-.279,1.346,.371,39,11,1),(240,-.281,1.36,.362,48,10,-2)],
        (-.449,1.409,.226),-13,hs=1.02)
    a.grip(t,0,(-.321,1.639,.046),(-.018,1.661,.051))
    x,y,z,tilt=interp(t,[(80,-.063,1.204,.002,0),(93,-.061,1.204,.004,0),
         (99,-.053,1.215,.071,1.5),(105,-.036,1.243,.116,1),
         (116,-.034,1.26,.087,2),(132,-.034,1.261,.071,0),(151,-.002,1.276,.059,0),
         (166,-.043,1.31,.073,0),(184,-.048,1.316,.074,1.3),(194,-.054,1.318,.07,0),
         (205,-.086,1.315,.13,2),(214,-.116,1.291,.21,0),(224,-.134,1.296,.214,2),
         (240,-.123,1.301,.196,-1)])
    q=Quaternion(Y,rad(tilt))@zrot(180)
    frame(cup,t,(x,y,z),q)
    a.grip(t,1,(-.354,1.215,.048+.18*z),V((x,y,z))+q@V((.066,0,.039)),(.89,.22,.16))

# Opposite, another diner rakes a spoon across his plate.
a=Actor("Right three",comb,-90,(.598,1.491,-.179)).sit()
sp=Spoon(a,1)
for t in range(80,241):
    sidepose(a,t,[(80,.322,1.578,.298,-53,31,-3),(92,.34,1.586,.307,-49,29,-1),
       (116,.349,1.573,.3,-62,28,1),(142,.353,1.583,.28,-39,29,0),
       (181,.333,1.589,.294,-58,24,-2),(207,.285,1.58,.316,-55,12,1),
       (240,.287,1.579,.308,-55,16,0)],(.447,1.531,.169),11)
    x,y,z,ang=interp(t,[(80,.126,1.39,.028,-.171),(93,.117,1.346,.033,-.355),
       (103,.099,1.404,.044,.191),(113,.126,1.39,.031,.469),(129,.133,1.39,.059,.19),
       (163,.125,1.37,.032,.248),(196,.144,1.392,.039,.45),(221,.134,1.351,.029,.4),(240,.107,1.38,.037,.234)])
    sp.at(t,(x,y,z),(ang,.89,.356+.1*sin(t*.23)),(.37,1.66,.041))
    a.grip(t,0,(.383,1.311,.041),(.114,1.241,.051))

# Second pair. Frame left: initial bite at the edge and downward return.
a=Actor("Left two",grey,90,(-.607,.839,-.166),1.047).sit()
sp=Spoon(a,1)
for t in range(80,241):
    sidepose(a,t,[(80,-.342,.925,.300,58,21,0),(99,-.342,.934,.292,54,23,0),
       (110,-.344,.927,.301,40,15,0),(125,-.348,.94,.287,43,18,2),
       (136,-.353,.93,.270,40,23,-2),(146,-.346,.924,.27,42,23,-2),
       (164,-.388,.931,.297,52,14,-1),(185,-.381,.928,.29,48,21,0),
       (211,-.335,.938,.281,52,28,0),(240,-.342,.93,.287,57,21,-2)],(-.44,.87,.178),-6)
    x,y,z,c=interp(t,[(80,-.167,.756,.038,0),(91,-.2,.789,.113,.44),
        (96,-.24,.804,.184,1),(101,-.22,.807,.166,.87),(111,-.173,.722,.071,0),
        (118,-.135,.699,.032,0),(137,-.114,.702,.038,0),(158,-.103,.694,.04,0),
        (179,-.115,.709,.031,0),(191,-.128,.715,.038,0),(212,-.095,.729,.043,0),(240,-.093,.716,.03,0)])
    sp.at(t,V((x,y,z)).lerp(a.bite,c),(-.776+.76*c,-.318-.43*c,.323-.189*c),
          (-.375,.603,.046+.054*c),food_amount(t,[(80,.8),(95,.8),(98,0),(240,0)]))
    a.grip(t,0,(-.351,1.019,.045),(-.118,.985,.052))

# Second pair right: spoon raised at the cut, two distinct contacts.
a=Actor("Right two",blond,-90,(.608,.779,-.174),1.023).sit()
sp=Spoon(a,0)
for t in range(80,241):
    sidepose(a,t,[(80,.314,.837,.337,-58,19,0),(96,.319,.838,.317,-56,21,0),
        (105,.287,.826,.282,-58,29,0),(115,.248,.836,.281,-53,39,1),
        (126,.225,.847,.279,-55,43,3),(136,.228,.852,.279,-57,35,5),
        (145,.258,.848,.286,-52,32,3),(156,.284,.837,.307,-54,18,1),
        (166,.277,.835,.31,-59,20,-4),(176,.268,.843,.317,-65,15,-4),
        (189,.284,.862,.339,-59,13,-1),(200,.276,.855,.333,-55,10,0),
        (221,.282,.841,.341,-55,11,1),(240,.288,.842,.337,-47,10,0)],(.414,.81,.193),9)
    x,y,z,c,p=interp(t,[(80,.196,.643,.224,.13,-.02),(95,.201,.687,.207,.275,-.09),
        (104,.175,.704,.172,.943,.04),(108,.179,.737,.154,1,.124),
        (115,.164,.712,.13,.81,.262),(125,.171,.562,.131,.05,.461),
        (137,.167,.567,.134,.03,.61),(149,.163,.603,.139,.1,.589),
        (155,.173,.704,.174,.61,.175),(161,.17,.701,.19,1,.102),
        (166,.17,.71,.2,.91,.043),(176,.176,.67,.162,.1,.016),
        (183,.181,.562,.133,0,.461),(201,.15,.563,.129,0,.45),
        (215,.166,.56,.129,0,.418),(240,.176,.579,.119,0,.452)])
    rollover=interp(t,[(80,0),(166,0),(177,.17),(186,1),(240,1)])[0]
    sp.at(t,V((x-.039*rollover,y+.062*rollover,z-.025*rollover)).lerp(a.bite,c),
          (-.82+.414*rollover,-.226-.23*c-.546*rollover,p+.18*rollover),(.345,.761,.042),
          food_amount(t,[(80,.86),(108,.85),(119,.61),(151,.64),(162,.5),(165,0),(240,0)]))
    a.grip(t,1,(.384,.965,.041),(.14,.935,.045))


# The open textbook. Extruded sections give a rolled binding and two
# distinctly different stacks of paper with a narrow hollow under the curl.
textbook=group("Reading lesson | open book")
def leafstrip(name,points,length,material):
    rings=[[(x,y,z) for y,z in points] for x in [-length/2,length/2]]
    return loft(name,rings,material,textbook,False,caps=True)
leafstrip("Cover", [(-.145,0),(.119,0),(.119,.003),(-.145,.003)],.206,cover)
leafstrip("Large block",[(-.141,.003),(-.004,.003),(.002,.022),(-.012,.026),(-.141,.025)],.204,edge)
leafstrip("Small block",[(.005,.003),(.116,.003),(.116,.008),(.055,.012),(.015,.023),(.004,.027)],.204,edge)
for j in range(3):
    dz=.00165*j
    leafstrip("Curled leaves",[(.001,.018+dz),(.006,.024+dz),(.017,.028+dz),(.026,.028+dz),
        (.038,.022+dz),(.056,.014+dz),(.091,.008+dz),(.116,.007+dz),(.116,.008+dz),(.091,.009+dz),
        (.056,.016+dz),(.038,.024+dz),(.026,.03+dz),(.017,.03+dz),(.006,.026+dz),(.001,.020+dz)],.204,paper)
leafstrip("Top leaf",[(-.142,.025),(-.019,.025),(-.007,.023),(.002,.021),(.002,.022),
                       (-.007,.024),(-.019,.026),(-.142,.026)],.204,paper)

class PageHand:
    """One articulated hand. Index and middle fingertips plant on the page."""
    def __init__(self,a,side):
        self.a=a
        self.i=side
        self.palm=oval("Palm",(0,0,0),(.054,.041,.021),a.m,a.p,13)
        self.joints=[]
        for j in range(5):
            r=[.011,.0097,.0098,.009,.0085][j]
            self.joints.append([turned("Phalanx",[(-.15,r*.42,r*.4),(-.09,r*.84,r*.86),
                (.06,r,r),(.91,.942*r,.96*r),(1.085,.78*r,.79*r),(1.18,.29*r,.33*r)],a.m,a.p,12) for _ in range(3)])
    def plant(self,t,palm,elbow,yaw,curl,plane):
        p=V(palm)
        q=zrot(yaw)
        self.a.arm(t,self.i,elbow,p-q@X*.036)
        frame(self.palm,t,p,q)
        for j,chain in enumerate(self.joints):
            if j==0:
                mirror=2*self.i-1
                a=p+q@V((.004,mirror*.025,-.007))
                b=p+q@V((.028,mirror*.048,-.017))
                c=p+q@V((.047,mirror*(.054-.019*curl),-.024))
                d=p+q@V((.069-.011*curl,mirror*(.048-.028*curl),-.028))
            else:
                offset=(2.49-j)*.018*(1 if self.i==1 else -1)
                a=p+q@V((.031-.002*j,offset,.001))
                b=p+q@V((.067-.016*curl-.003*j,offset*1.07,-.003-.015*curl-.001*j))
                c=p+q@V((.089-.037*curl-.004*j,offset*1.108,-.011-.025*curl-.001*j))
                d=p+q@V((.107-.051*curl-.006*j,offset*1.124,-.025-.009*curl-.001*j))
            d.z=max(d.z,plane+.0075)
            c.z=max(c.z,plane+.013)
            b.z=max(b.z,plane+.016)
            for link,v,w in zip(chain,[a,b,c],[b,c,d]):align(link,v,w,t)

student=Actor("T | Lesson",tom,90,(-.613,-.058,-.179),1.05).sit()
tutor=Actor("A | Lesson",andy,-90,(.602,.075,-.155),1.021).sit()
sp=Spoon(tutor,1)
cup=mug(WORLD,156,.0375)
lhand=PageHand(student,1)
rhand=PageHand(tutor,0)
for t in range(80,241):
    sidepose(student,t,[(80,-.281,-.077,.327,44,39,-6),(148,-.281,-.077,.318,43,38,-5),
       (159,-.268,-.081,.315,40,36,-7),(170,-.255,-.08,.311,37,37,-9),
       (183,-.248,-.08,.309,38,39,-9),(191,-.242,-.078,.311,41,39,-6),
       (202,-.234,-.073,.308,44,37,-4),(211,-.23,-.066,.31,41,34,-3),
       (214,-.23,-.062,.315,45,33,-2),(217,-.249,-.059,.329,68,20,1),
       (220,-.258,-.046,.346,90,6,3),(223,-.253,-.04,.343,88,3,4),
       (225,-.246,-.042,.337,89,6,4),(227,-.24,-.048,.327,80,17,3),
       (230,-.246,-.052,.313,58,26,1),(234,-.261,-.06,.311,51,28,1),
       (240,-.278,-.064,.322,49,28,-2)],(-.404,-.036,.173),11,1.059)
    sidepose(tutor,t,[(80,.31,.18,.36,-59,17,2),(136,.306,.18,.361,-61,17,3),
        (144,.287,.175,.349,-61,19,3),(151,.261,.162,.345,-63,26,1),
        (156,.267,.17,.349,-63,23,1),(166,.279,.186,.354,-64,22,0),
        (177,.283,.188,.353,-61,21,-1),(187,.279,.192,.356,-60,22,1),
        (195,.281,.19,.362,-59,21,1),(208,.283,.185,.365,-63,17,2),
        (218,.285,.187,.361,-63,15,2),(224,.286,.179,.361,-61,14,2),
        (235,.289,.172,.355,-62,15,3),(240,.29,.172,.354,-62,17,4)],
        (.461,.104,.237),9,1.009)
    # A cup held clear of the left tray, fingers around the handle.
    x,y,b=interp(t,[(80,-.217,.118,.045),(165,-.219,.115,.044),(182,-.226,.11,.046),
         (207,-.221,.118,.047),(219,-.222,.12,.054),(231,-.214,.117,.068),(240,-.22,.121,.059)])
    frame(cup,t,(x,y,b))
    student.grip(t,0,(-.393,.187,.045),(x-.063,y+.027,b+.04),(.78,-.31,.07),-8)
    # Right-hand spoon is withdrawn then hangs just above the food.
    x,y,z,amt,c,vx,vy,vz=interp(t,[
        (80,.131,.105,.035,0,0,-.26,1,.215),(129,.13,.148,.038,.85,0,-.35,1,.33),
        (135,.194,.151,.089,.94,0,-.859,.4,.35),(143,.234,.164,.167,1,.12,-.94,.273,.33),
        (148,.235,.151,.222,.99,.54,-.898,.368,.222),(152,.186,.132,.224,.69,1,-.937,.422,.078),
        (155,.163,.128,.212,.0,.88,-.94,.33,.108),(160,.147,.144,.146,0,.06,-.65,.73,.184),
        (167,.138,.15,.073,0,0,-.254,.89,.211),(177,.124,.144,.056,0,0,-.105,.983,.039),
        (190,.104,.119,.061,0,0,.16,1,-.042),(207,.096,.104,.059,0,0,.149,1,-.071),
        (226,.093,.11,.059,0,0,.163,.97,-.038),(240,.093,.112,.062,0,0,.172,1,-.068)])
    sp.at(t,V((x,y,z)).lerp(tutor.bite,c),(vx,vy,vz),(.345,.276,.046+.23*max(0,z-.063)),amt)
    # Both hands and both page blocks are driven by the same moving spine.
    x,y,angle=interp(t,[(80,-.141,-.166,-17),(188,-.141,-.166,-17),
         (207,-.126,-.165,-18),(217,-.13,-.164,-18),(224,-.122,-.161,-20),
         (227,-.101,-.161,-27),(231,-.069,-.16,-41),(236,-.058,-.159,-49),
         (240,-.055,-.158,-52)])
    q=zrot(angle)
    frame(textbook,t,(x,y,.001),q)
    reach=interp(t,[(80,-.027),(191,-.027),(205,-.012),(217,-.005),(225,-.01),(235,.014),(240,.011)])[0]
    finger=V((x,y,0))+q@V((reach,-.06,.059))
    lhand.plant(t,finger-V((.088,-.002,-.001)),(-.399,-.285,.042),3+.14*angle,.16,.027)
    x,y,z,curl,yaw,limit=interp(t,[(80,.089,-.177,.045,.85,177,.002),
        (210,.089,-.177,.045,.85,177,.002),(229,.084,-.175,.044,.86,178,.002),
        (231,.082,-.173,.049,.8,179,.005),(233,.076,-.162,.067,.65,178,.018),
        (235,.06,-.158,.078,.224,175,.026),(237,.046,-.16,.072,.121,189,.024),
        (239,.044,-.163,.06,.09,196,.021),(240,.048,-.169,.056,.08,197,.022)])
    rhand.plant(t,(x,y,z),(.406,-.181,.041),yaw,curl,limit)

# Rack focus from the far diner to the open book and the near pair.
sh.use_dof=True
camdata.dof.use_dof=True
for t in range(1,241):
    if t<=79:
        focus=1.049+.037*interp(t,[(1,0),(26,.68),(42,.89),(79,1)])[0]
        stop=10
    else:
        focus=interp(t,TRAVEL)[0]+interp(t,[(80,2.517),(111,2.411),(132,1.946),
              (152,1.62),(163,1.239),(175,.784),(190,.246),(204,.032),(240,.033)])[0]
        stop=interp(t,[(80,9),(130,12),(160,13),(192,11),(240,10)])[0]
    camdata.dof.focus_distance=focus
    camdata.dof.aperture_fstop=stop
    camdata.dof.keyframe_insert('focus_distance',frame=t)
    camdata.dof.keyframe_insert('aperture_fstop',frame=t)
S.frame_set(1)


# EXPORT
assert R.engine == "BLENDER_WORKBENCH"
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"scene.blend"), compress=True)
(OUT/"caption_v3.json").write_text(json.dumps(TIER_CAPTION_V3,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
bpy.ops.render.render(animation=True)
# Some Blender builds append a frame range when encoding a movie.
for generated in OUT.glob("L2*0001-0240*.mp4"):
    generated.replace(OUT/"L2.mp4")

