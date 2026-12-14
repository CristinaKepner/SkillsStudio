"""Four staged takes • 24 fps • metres.  All of the meshes and all animation
curves are made here.  The scene and the replay have no external dependencies.
A take uses +Y as the optical axis, +X as screen right and +Z as vertical.
"""
from pathlib import Path
import math
from math import radians as rad, sin, cos, sqrt, pi, atan2
from random import Random
import bpy
import bmesh
from mathutils import Vector as V, Euler, Quaternion

REPRESENTATION = "G2"
TIER_CAPTION_V3 = {'tier': 'L2',
 'caption_v3': {'overview': '写实科幻短片，深青黑的金属控制室与狭长通道里，琥珀色灯光和冰蓝色屏光交错。身着黑色兜帽长衣的中年男子、银发老人和有着机械身躯的年轻女子神情严肃。皮肤与织物纹理细腻，金属边缘泛着冷光，暗处散落着柔和的光斑。',
                'watermark': '顶部中央白色小标有<text>DVD</text>和<text>Design Cinema</text>，下方有数行极小的版权字样。底部横排疏朗的白字<text>STANDARD ART '
                             'FILM</text>，正中为橙底白字方印<text>標藝映畫</text>。',
                'bgm': None,
                'shots': [{'shot_index': 1,
                           'start_time': 0,
                           'end_time': 1.46,
                           'description': '中央偏右的中年男子肤色棕褐，眉头紧锁，深色眼睛望向左侧。黑色布兜帽的厚边垂在脸旁，额前一绺银灰发丝，唇上和下巴留着花白的短须。暖光照亮左半边脸，帽边勾着青白色细光。左前方虚化的银发老人只露出部分头颈和深色衣肩。下方白色衬线字幕为<text>I '
                                          "still don't know whether I should hate you</text>和<text>or hate the version of us back</text>。"},
                          {'shot_index': 2,
                           'start_time': 1.46,
                           'end_time': 4.46,
                           'description': '居中的老人银白短发向后梳，两鬓蓬松，面颊瘦削，额纹和眼窝很深，神情冷峻。黑色高领外衣有挺括的宽肩和层叠翻领，银白色宽边斜贯胸前。左前方是背向这边的黑兜帽男子，肩臂有深色金属护片。右前方女子的金棕色头发束在脑后，颈肩的银黑色机械结构映出青光。后方斜梁下有橙黄色灯格和倾斜的发光操作台。下方白字为<text>or '
                                          'hate the version of us back</text>和<text>then that needed you so badly</text>。'},
                          {'shot_index': 3,
                           'start_time': 4.46,
                           'end_time': 6.83,
                           'description': '通道中央是背向这边的黑衣男子，下身穿黑色长裤和厚底皮靴，靴筒贴合小腿，脚踝处有层层褶皱。深色长外衣的下摆宽大，边缘透出一线暖光。青灰色金属地板带有纵向拼缝，斜横过地面的金白色光带与深色投影交错。两旁是厚重的斜撑和棱角分明的门框，右侧有一点红光，远处门洞内泛着橙黄的灯光。'},
                          {'shot_index': 4,
                           'start_time': 6.83,
                           'end_time': 10,
                           'description': '左前方银发老人侧脸的皱纹很深，黑色高领衣肩有一道银边。右侧操作台前的年轻女子皮肤白皙，金棕色卷发高高盘起，耳边垂着碎发，戴小巧的深色耳钉，神情沉静。她的颈部和手臂由黑银色机械构件组成，肩头有圆形接头，胸前光滑的曲面映着亮白的弧光。两人之间的蓝色透明光屏两侧排列细密的信息栏，中央有一团蓝白色光球和星尘般的亮点，后方的斜面操作台泛着青光。下方白字为<text>test '
                                          'start</text>。'}]},
 'reference_role': '白模参考视频 V1 '
                   '严格用于还原人物肢体动作与关节姿态、手脚接触时机、相对位置、动作时序和镜头运动。人物相貌、服装、道具与环境的真实外观、材质、光照和画面质感以文字描述为准，呈现符合文字描述画风、色彩与材质细节的目标画面。禁止复制白模的灰白色外观、简化几何形状、材质、照明和渲染风格。',
 'audit': {'tier': 'L2',
           'proxy_verified': True,
           'omitted_conflicts': ['未单独表现说话时的口型、眼神变化及衣摆随步伐的摆动。', '第三段只见下身及部分手臂，依据相邻段落的服饰和离开方向将其归为黑兜帽男子。', '投影以边框、信息栏、球体及点阵表示，未复现细小界面字形和光晕。'],
           'subjects': [{'anchor': '开头中央偏右，第二段左前方，第三段通道中央', 'appearance': '中年男子，棕褐肤色，额发有银灰色挑缕，短须花白，黑色兜帽长外衣、深色肩甲、黑裤与皮靴。'},
                        {'anchor': '开头左前方的虚影，第二段居中，末段左前方', 'appearance': '瘦削的老年男子，银白头发后梳，面部皱纹深，黑色宽肩高领外衣上有醒目的银白饰边。'},
                        {'anchor': '第二段右前方，末段右侧操作台前', 'appearance': '年轻女子，白皙面庞，金棕卷发盘起，深色耳钉，颈肩、躯干和手臂为光亮的银黑色机械结构。'}]}}

out = Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
scene.name = '01 • Control room and concourse'
scene.render.engine = 'BLENDER_WORKBENCH'
scene.render.resolution_x = 1280
scene.render.resolution_y = 720
scene.render.resolution_percentage = 100
scene.render.fps = 24
scene.render.fps_base = 1.0
scene.frame_start = 1
scene.frame_end = 240
scene.render.image_settings.media_type = 'VIDEO'
scene.render.ffmpeg.format = 'MPEG4'
scene.render.ffmpeg.codec = 'H264'
scene.render.ffmpeg.constant_rate_factor = 'MEDIUM'
scene.render.ffmpeg.audio_codec = 'NONE'
scene.render.filepath = str(out / 'L2.mp4')
scene.view_settings.view_transform = 'Standard'
scene.view_settings.exposure = .68
scene.display.render_aa = 'FXAA'
scene.display.light_direction = (-.87, .25, -.71)
shade = scene.display.shading
shade.light = 'STUDIO'
shade.studio_light = 'studio.sl'
shade.color_type = 'MATERIAL'
shade.show_shadows = True
shade.shadow_intensity = .47
shade.show_specular_highlight = False
shade.show_object_outline = False
shade.show_cavity = True
shade.cavity_type = 'WORLD'
scene.display.matcap_ssao_distance = .066
scene.display.matcap_ssao_samples = 16
shade.cavity_ridge_factor = .42
shade.cavity_valley_factor = 1.23
shade.use_dof = True

def mat(name,rgb):
    m=bpy.data.materials.new(name)
    m.diffuse_color=(*rgb,1.)
    m.roughness=1.
    return m

M=mat('I • slate blue', (.18,.358,.57))
E=mat('II • fired clay', (.75,.367,.194))
W=mat('III • sea glass', (.169,.572,.493))
face={m:mat(m.name+' | planar cut', tuple(.79*x for x in m.diffuse_color[:3]))
      for m in (M,E,W)}
shell=mat('Porcelain',(.675,.704,.725))
pale=mat('Chalk',(.855,.873,.884))
deck=mat('Walking surface',(.61,.672,.695))
trim=mat('Frame',(.36,.428,.477))
edge=mat('Slate trim',(.222,.291,.338))
well=mat('Recess',(.107,.156,.19))
white=mat('Light',(.97,.98,1))
warm=mat('Light • warm',(.977,.803,.548))
cyan=mat('Instrument',(.326,.682,.761))
ice=mat('Projected trace',(.633,.948,1))
darkC=mat('Projection backing',(.117,.345,.438))
red=mat('Telltale',(.87,.175,.076))
rng=Random(31)
zaxis=V((0,0,1))

def rot(x=0,y=0,z=0):
    return Euler((rad(x),rad(y),rad(z)),'XYZ').to_quaternion()

def obj(name,data=None,parent=None,p=None):
    o=bpy.data.objects.new(name,data)
    group.objects.link(o)
    o.parent=parent if parent is not None else base
    o.rotation_mode='QUATERNION'
    o.display.show_shadows=group.name.startswith('03') and data is not None and hasattr(data, 'materials') and len(data.materials)>0 and data.materials[0] == M
    if p is not None: o.location=p
    if data is None:
        o.empty_display_type='PLAIN_AXES'
        o.empty_display_size=.06
    return o

def start_take(name,n,fpx,focus,aperture):
    global group,base
    group=bpy.data.collections.new(name)
    scene.collection.children.link(group)
    base=None
    base=obj(name+' | stage', p=(25*(len(scene.collection.children)-1),0,0))
    c=bpy.data.cameras.new(name)
    c.sensor_fit='HORIZONTAL'
    c.sensor_width=36
    c.lens=36*fpx/1280
    c.clip_start=.027
    c.clip_end=18.
    c.dof.use_dof=True
    c.dof.focus_distance=focus
    c.dof.aperture_fstop=aperture
    camera=obj(name+' | lens',c)
    marker=scene.timeline_markers.new(name,frame=n)
    marker.camera=camera
    if n==1: scene.camera=camera
    return camera

def key(o,n,p=None,q=None,s=None):
    if p is not None:
        o.location=p
        o.keyframe_insert(data_path='location',frame=n)
    if q is not None:
        if q.dot(o.rotation_quaternion)<0: q=-q
        o.rotation_quaternion=q
        o.keyframe_insert(data_path='rotation_quaternion',frame=n)
    if s is not None:
        o.scale=s
        o.keyframe_insert(data_path='scale',frame=n)

def sample(n,keys):
    """Local monotone Hermite interpolation. A zero velocity plateau
    keeps the planted foot precisely fixed even at the end of a stride."""
    if n<=keys[0][0]: return keys[0][1:]
    if n>=keys[-1][0]: return keys[-1][1:]
    i=next(i for i in range(len(keys)-1) if keys[i][0]<=n<=keys[i+1][0])
    a,b=keys[i],keys[i+1]
    h=b[0]-a[0]; t=(n-a[0])/h
    def tangent(j,k):
        if j==0 or j==len(keys)-1: return 0
        l,m,r=keys[j-1:j+2]
        u=(m[k]-l[k])/(m[0]-l[0]); v=(r[k]-m[k])/(r[0]-m[0])
        return 2*u*v/(u+v) if u*v>0 else 0
    return tuple((2*t+1)*(1-t)**2*a[k]+t*t*(3-2*t)*b[k]+
                 h*t*(1-t)*((1-t)*tangent(i,k)-t*tangent(i+1,k))
                 for k in range(1,len(a)))

def geom(name,vs,fs,m,parent=None,smooth=False):
    me=bpy.data.meshes.new(name)
    me.from_pydata(vs,[],fs)
    me.materials.append(m)
    me.update()
    if smooth: me.polygons.foreach_set('use_smooth',[True]*len(fs))
    return obj(name,me,parent)

def bevel(o,w):
    if w:
        b=o.modifiers.new('Edge relief','BEVEL')
        b.width=w; b.segments=3; b.harden_normals=True
        normal=o.modifiers.new('Face normals','WEIGHTED_NORMAL')
        normal.keep_sharp=True
    return o

block_cache={}
def box(p,size,m=deck,w=0,parent=None,q=None,name='Block'):
    k=(tuple(size),m,w)
    if k not in block_cache:
        a,b,c=(r*.5 for r in size)
        vs=[(x,y,z) for z in (-c,c) for y in (-b,b) for x in (-a,a)]
        o=geom(name,vs,[(0,2,3,1),(4,5,7,6),(0,1,5,4),(1,3,7,5),(3,2,6,7),(2,0,4,6)],m,parent)
        block_cache[k]=o.data
    else: o=obj(name,block_cache[k],parent)
    o.location=p
    if q is not None:o.rotation_quaternion=q
    return bevel(o,w)

def beam(a,b,w,d,m,parent=None,r=0):
    a,b=V(a),V(b)
    return box((a+b)/2,(w,d,(b-a).length),m,r,parent,zaxis.rotation_difference((b-a).normalized()),'Strut')

def panel(points,y,depth,m,w=0,parent=None):
    # A solid extrusion of a polygon in the XZ plane, with winding corrected.
    N=len(points)
    if sum(points[i-1][0]*p[1]-points[i-1][1]*p[0] for i,p in enumerate(points))<0:
        points=points[::-1]
    vs=[(x,dy,z) for dy in (y-depth/2,y+depth/2) for x,z in points]
    fs=[tuple(range(N)),tuple(reversed(range(N,2*N)))]
    for i in range(N):
        j=(i+1)%N; fs.append((i,i+N,j+N,j))
    return bevel(geom('Profile',vs,fs,m,parent),w)

def blob(name,profile,m,parent=None,sides=24,steps=3,power=1):
    # Cubically blended sections (height, half-width, half-depth, y-offset).
    prof=[(*p,0.) if len(p)==3 else p for p in profile]
    vs=[]; fs=[]
    def sp(a):return math.copysign(abs(a)**power,a)
    angles=[(sp(cos(i*2*pi/sides)),sp(sin(i*2*pi/sides))) for i in range(sides)]
    for k in range(len(prof)-1):
        a,b,c,d=prof[max(0,k-1)],prof[k],prof[k+1],prof[min(k+2,len(prof)-1)]
        for sub in range(steps):
            t=sub/steps
            z,xr,yr,cy=[x+t*.5*(y-w+t*(2*w-5*x+4*y-u+t*(3*(x-y)+u-w))) for w,x,y,u in zip(a,b,c,d)]
            vs.extend((xr*x,cy+yr*y,z) for x,y in angles)
    z,xr,yr,cy=prof[-1]
    vs.extend((xr*x,cy+yr*y,z) for x,y in angles)
    for i in range(len(vs)-sides):
        j=i+1 if i%sides!=sides-1 else i+1-sides
        fs.append((i,j,j+sides,i+sides))
    fs+=[tuple(reversed(range(sides))),tuple(range(len(vs)-sides,len(vs)))]
    return geom(name,vs,fs,m,parent,True)

def ellipse(name,p,scale,m,parent=None,sides=24):
    prof=[(sin(i*pi/14),cos(i*pi/14),cos(i*pi/14)) for i in range(-6,7)]
    o=blob(name,[(-1,.03,.03)]+prof+[(1,.03,.03)],m,parent,sides,1)
    o.location=p; o.scale=scale
    return o

def head(m,par):
    o=blob('Head • smooth',[
        (-.123,.014,.012,-.051),(-.119,.032,.029,-.046),
        (-.105,.049,.052,-.032),(-.083,.063,.072,-.017),
        (-.052,.072,.086,-.005),(-.017,.079,.096,.001),
        (.032,.081,.100,.004),(.065,.076,.092,.006),
        (.092,.062,.077,.007),(.113,.040,.051,.008),
        (.122,.021,.029,.008),(.125,.005,.007,.008)
    ],m,par,64,4,.93)
    bm=bmesh.new()
    bm.from_mesh(o.data)
    result=bmesh.ops.bisect_plane(bm,geom=list(bm.verts)+list(bm.edges)+list(bm.faces),
             plane_co=(0,-.087,0),plane_no=(0,-1,0),dist=1e-7,clear_outer=True)
    contour=[e for e in result['geom_cut'] if isinstance(e,bmesh.types.BMEdge) and e.is_valid]
    o.data.materials.append(face[m])
    for f in bmesh.ops.holes_fill(bm,edges=contour)['faces']:
        f.smooth=False; f.material_index=1
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bm.to_mesh(o.data); bm.free()
    o.scale={M:(1.055,1.04,1.), E:(1,1,1.02), W:(.968,.94,.945)}[m]
    return o

def link(o,n,start,end,thick=1.):
    a=V(start); v=V(end)-a
    key(o,n,a,zaxis.rotation_difference(v.normalized()),(thick,thick,v.length))

def segment(name,m,prof,par):
    return blob(name,[(z,r,r*k) for z,r,k in prof],m,par,28,3)

UPPER=[(-.182,.012,1),(-.148,.042,1),(-.078,.059,1),(.043,.065,1),
       (.25,.057,1),(.45,.050,1.08),(.59,.049,1.09),(.83,.039,1.09),
       (.96,.037,1),(1.04,.033,1),(1.10,.012,1)]
LOWER=[(-.12,.009,1),(-.075,.032,1),(0,.037,1),(.18,.043,1.06),
       (.34,.041,1.075),(.65,.032,1),(.88,.027,.91),(1,.027,.85),(1.055,.016,1)]
NECK=[(-.17,.075,1),(.13,.064,1),(.45,.054,1.12),(.80,.059,1.08),(1.05,.061,1.08)]
THIGH=[(-.15,.03,1),(-.07,.078,1.10),(.09,.086,1.12),(.35,.078,1.1),
       (.58,.068,1.16),(.78,.056,1.08),(.97,.048,1.08),(1.06,.038,1),(1.103,.013,1)]
CALF=[(-.104,.01,1),(-.05,.04,1),(0,.048,1),(.15,.05,1.12),(.30,.059,1.13),
      (.43,.055,1.10),(.7,.039,1.04),(.9,.037,1.08),(1,.036,1.03),(1.066,.021,1)]
def torso(m,par):
    if m==W:
        profile=[(-.411,.113,.081),(-.348,.111,.081),(-.267,.128,.094),
        (-.204,.143,.104,-.003),(-.161,.155,.127,-.019),(-.122,.158,.134,-.023),
        (-.076,.162,.116,-.009),(-.024,.171,.094),(.01,.175,.077),
        (.034,.145,.066),(.042,.101,.061),(.057,.058,.053)]
    else:
        profile=[(-.448,.141,.101),(-.379,.136,.098),(-.28,.147,.105),
        (-.21,.168,.116),(-.12,.181,.129,-.006),(-.071,.188,.128,-.005),
        (-.031,.196,.118),(.005,.202,.098),(.033,.187,.077),
        (.041,.131,.073),(.056,.086,.067),(.065,.054,.056)]
    return blob('Rib cage • shoulder girdle',profile,m,par,40,3,.89)

def pelvis(m,par):
    return blob('Pelvis',[(-.115,.064,.06),(-.091,.127,.096),
          (-.054,.156,.116,.008),(.016,.159,.118,.006),(.093,.137,.10),
          (.157,.13,.094),(.176,.113,.084)],m,par,32,3,.87)

class Bust:
    # Shoulders, head and neck have independent pivots in stage space.
    def __init__(self,m,name):
        self.m=m
        self.root=obj(name)
        self.sz={M:1.03,E:1.,W:.855}[m]
        self.rib=torso(m,self.root)
        self.skull=head(m,self.root)
        self.neck=segment('Neck',m,NECK,self.root)
        self.arm={s:(segment('Upper arm',m,UPPER,self.root),segment('Forearm',m,LOWER,self.root)) for s in (-1,1)}
        self.half=.192*self.sz
    def pose(self,n,body,br,skull,hr,flex=0):
        self.p=V(body);self.q=rot(*br)
        key(self.rib,n,self.p,self.q)
        hq=rot(*hr)
        h=V(skull)
        key(self.skull,n,h,hq)
        if flex:
            self.skull.scale.z=1+flex
            self.skull.keyframe_insert(data_path='scale',frame=n)
        link(self.neck,n,self.p+self.q@V((0,.014,.016)),h+hq@V((0,.016,-.042)),self.sz)
    def socket(self,s):
        return self.p+self.q@V((s*self.half,0,-.008))
    def bend(self,n,s,elbow,wrist):
        top,low=self.arm[s]
        link(top,n,self.socket(s),elbow,self.sz)
        link(low,n,elbow,wrist,self.sz)
    def rest(self,n,s,spread=.035,flex=.01,reach=.055):
        elbow=self.socket(s)+self.q@V((s*spread,flex,-.309*self.sz))
        self.bend(n,s,elbow,elbow+self.q@V((.011*s,-reach,-.269*self.sz)))

class Hand:
    """Local +Z extends along the fingers. The normal of the palm is -Y."""
    def __init__(self,m,par,sign=1):
        self.sign=sign
        self.root=obj('Wrist',parent=par)
        self.palm=blob('Palm',[
           (-.012,.018,.014),(.0,.028,.021),(.023,.04,.023),(.056,.045,.020),
           (.082,.044,.016),(.093,.037,.013),(.097,.023,.009)
        ],m,self.root,28,3,.78)
        self.fingers=[]
        for i,(x,z,r,h) in enumerate([(-.033,.075,.0091,.059),
              (-.011,.083,.0102,.076),(.011,.086,.0108,.084),(.033,.082,.0105,.077),(.033,.025,.014,.076)]):
            lengths=[.45,.31,.24] if i!=4 else [.51,.27,.22]
            knuckles=[]
            pivot=self.root
            for j,ratio in enumerate(lengths):
                length=h*ratio; R=r*(1-.075*j)
                finger=blob(['Small','Ring','Middle','Index','Thumb'][i]+f' {j+1}',
                       [(-R*.8,R*.34,R*.34),(-R*.4,R*.86,R*.83),(0,R,R),
                        (length*.7,R*.96,R*.94),(length,R*.86,R*.89),
                        (length+R*.46,R*.62,R*.63),(length+R*.7,R*.28,R*.29)],
                        m,pivot,14,2)
                finger.location=(x*sign,-.007 if i==4 else 0,z) if not j else (0,0,last)
                last=length
                pivot=finger
                knuckles.append(finger)
            self.fingers.append(knuckles)
    def pose(self,n,p,q,curl,spread=1.,size=1.):
        key(self.root,n,p,q,(size,)*3)
        for i,parts in enumerate(self.fingers):
            for j,part in enumerate(parts):
                abduction=[-11,-4,1,6,54][i]*self.sign*spread if not j else 0
                a=[32,52,38][j]*curl*(1.16-.085*i)+[3,3,2][j]
                if i==4:
                    a=[21,10,6][j]+curl*[15,12,18][j]
                    if j==1: abduction=-12*self.sign
                key(part,n,q=rot(a,abduction,0))

def wall(y):
    box((0,y+.3,1.68),(8,.22,4),trim)
    box((0,y,1.56),(6,.12,1.36),edge,.036)
    for z in (.86,1.22,1.68,2.20):
        box((0,y-.087,z),(6.2,.105,.064),shell,.008)
    for x in (-2.1,-1.42,-.72,0,.72,1.42,2.1):
        box((x,y-.12,1.71),(.07,.18,2.08),deck,.012)
    for i in range(2):
        z=1.43+i*.55
        for j in range(10):
            x=-1.44+j*.316
            box((x,y-.082,z),(.296,.054,.271),well,.009)
            for k in range(2):
                box((x,y-.117,z+.057*(1-2*k)),(.22,.035,.038 if k else .077),
                    warm if (j+3*k+2*i)%4 else deck,.006)
    for s in [-1,1]:
        for x in (.77,1.55):
            box((s*x,y-.21,1.40),(.106,.073,.43),warm,.021)
    box((0,y/2,-.09),(8,y+.45,.18),deck)

def bank(x,y,z,slope=58,yaw=0,rows=1,cols=2,w=.47,h=.28):
    # Slanted banks of recessed instruments with a raised lip and solid foot.
    hinge=obj('Console | pitch',p=(x,y,z))
    hinge.rotation_quaternion=rot(-slope,0,yaw)
    for i in range(cols):
        for j in range(rows):
            a=w*(i-(cols-1)/2);b=h*(j-(rows-1)/2)
            box((a,.014,b),(w-.005,.055,h-.005),trim,.01,hinge)
            box((a,-.015,b),(w-.033,.016,h-.027),well,.007,hinge)
            box((a,-.024,b),(w-.05,.006,h-.044),ice,.003,hinge)
            box((a-.23*w,-.029,b),(.302*w,.004,.64*h),cyan,0,hinge)
            for r in range(3):
                box((a+.137*w,-.029,b+(1-r)*.217*h),((.37+.05*r)*w,.003,.122*h),shell if r==1 else cyan,0,hinge)
    box((x,y,z-.18),(w*cols-.034,.42,.25),deck,.024,q=rot(z=yaw),name='Control base')
    box((x,y,z-.525),(w*cols-.11,.30,.55),edge,.026,q=rot(z=yaw))
    return hinge

# 01 • near-static reverse over a shoulder. The blue figure faces a few
# degrees off-axis. The foreground shifts a little against the far light.
cam1=start_take('01 • Speech',1,2910,1.042,6.0)
wall(3.88)
for x,z,sz in [(-.063,1.97,.217),(-.297,1.357,.194),(-.62,1.36,.14)]:
    ellipse('Diffuser',(x,3.66,z),(sz,.045,.096),warm)
beam((.47,3.22,.82),(.98,3.22,2.35),.112,.12,trim)
man=Bust(M,'I • centre right')
near=Bust(E,'II • foreground left')
for n in range(1,36):
    dx,dy=sample(n,[(1,0,0),(6,2,2),(14,4,7),(20,8,11),(26,13,15),(33,18,18),(35,18,18)])
    key(cam1,n,(0,0,1.65),rot(90+math.degrees(dy/2910),0,math.degrees(dx/2910)))
    h,v,turn,pitch=sample(n,[(1,0,0,-8,1.4),(4,0,1,-8,1.5),(8,-5,4,-8.8,2),
        (14,-4,11,-9.2,2.4),(17,-2,14,-9.5,2.6),(20,-1,14,-9.4,2.2),
        (25,3,19,-10.1,3.4),(28,10,17,-10.4,2.7),(32,20,20,-9,1.9),(35,22,23,-8,1.6)])
    jaw,=sample(n,[(1,.007),(4,.023),(7,.01),(10,.003),(13,.008),(16,0),
                      (21,0),(24,.009),(28,.027),(31,.015),(35,.004)])
    man.pose(n,(.098,1.143,1.467),(0,-1,-6),
             (.087+(h-dx)/2645,1.115,1.683+(dy-v)/2645-.09*jaw),
             (pitch,-2.1,turn),jaw+1e-6)
    for s in (-1,1): man.rest(n,s)
    left,=sample(n,[(1,0),(13,-15),(20,-12),(28,3),(35,11)])
    near.pose(n,(-.207,.645,1.467),(2,0,159),(-.159+(left-dx)/3860,.768,1.722-.00005*n),(6,1,158+1.1*sin(n*.21)))
    for s in (-1,1): near.rest(n,s)

# 02 • sightline down the middle of the two shoulders towards the elder.
F=2940
cam2=start_take('02 • Intervention',36,F,2.82,5.6)
wall(6.67)
for s in (-1,1):
    for j in range(3):
        x=1.0+j*.146
        panel([(s*x,.45),(s*x,1.60),(s*(x-.95),2.52),(s*(x-.78),2.52),
               (s*(x+.13),1.645),(s*(x+.13),.45)],4.72,.13,deck if j!=1 else trim,.017)
    beam((s*.905,4.62,1.56),(s*.226,4.62,2.22),.024,.036,pale,r=.006)
    box((s*.9,4.83,1.43),(.055,.04,.26),warm,.012)
    box((s*.572,5.31,1.396),(.129,.21,.748),shell,.016)
    box((s*.57,5.235,1.76),(.17,.165,.117),trim,.018)
    box((s*.68,6.15,1.357),(.064,.022,.24),warm,.012)
bank(-.536,3.8,1.127,70,-12,2,3,.39,.195)
bank(.585,4.24,1.152,61,12)
elder=Bust(E,'II • centre')
depart=Bust(M,'I • left')
listener=Bust(W,'III • right')
palm=Hand(E,elder.root)
# The projected elbow and heel of hand determine a ray per joint.
# Intersect each with the sphere of reach from its proximal joint.
def along(origin,x,y,length,eye,cq):
    d=(cq@V(((x-640)/F,(360-y)/F,-1))).normalized()
    rel=origin-eye
    t=rel.dot(d)
    return eye+d*(t-sqrt(max(0,length**2-(rel-t*d).length_squared)))

for n in range(36,108):
    pan,tilt,travel=sample(n,[(36,0,0,0),(42,2,1,0),(52,7,3,.005),(59,7,4,.009),
                 (68,-3,6,.009),(78,-11,6,.01),(84,-11,6,.01),(92,-4,4,.009),
                 (100,3,1,.009),(107,9,-1,.012)])
    eye=V((travel,0,1.54))
    cq=rot(90+math.degrees(tilt/F),0,math.degrees((pan+travel*F/6.6)/F))
    key(cam2,n,eye,cq)
    # Relative drift of the old man's head, and turn of the shoulder
    # girdle bringing his right arm forward.
    hu,hv,bu,turn,yaw=sample(n,[
        (36,731,200,731,-3,-2),(42,733,201,731,-3,-2),
        (51,742,202,739,-2,-3),(58,754,203,744,-1,-4),
        (65,771,203,751,1,-8),(72,784,201,756,3,-12),
        (81,805,202,769,4,-17),(90,821,201,783,2,-18),
        (95,822,200,790,1,-17),(101,820,196,796,-3,-15),(107,820,194,801,-5,-14)])
    dep,=sample(n,[(36,2.961),(57,2.956),(73,3),(92,3.034),(107,3.043)])
    def ray(x,y,d):
        return eye+cq@V(((x-640)*d/F,(360-y)*d/F,-d))
    elder.pose(n,ray(.36*hu+.64*bu,409-3*cos(.087*(n-36)),dep+.043),(1,-1.6,yaw),
               ray(hu,hv,dep),(3.6+.8*sin(.106*n),-1.4+.55*sin(.135*n),turn))
    elder.rest(n,1,.036)
    ex,ey,wx,wy,pitch,lean,twist,grip=sample(n,[
        (36,510,701,526,960,168,0,65,.83),
        (56,525,705,542,958,166,0,63,.83),
        (60,525,699,543,948,162,0,58,.80),
        (63,523,689,540,884,136,0,45,.69),
        (66,517,666,529,791,106,0,28,.52),
        (68,509,648,523,711,87,3,22,.38),
        (70,507,625,531,640,72,5,18,.25),
        (72,507,601,547,596,58,7,13,.15),
        (74,510,579,562,561,47,7,10,.096),
        (76,516,561,572,537,40,6,8,.065),
        (80,521,545,587,513,31,6,6,.042),
        (84,528,540,600,504,23,4,3,.022),
        (89,533,538,604,498,20,2,2,.016),
        (92,534,537,606,495,18,1,1,.018),
        (96,534,535,604,490,16,0,0,.01),
        (101,533,533,604,488,15,1,0,.01),
        (107,531,530,600,485,13,2,-1,.008)])
    elbow=along(elder.socket(-1),ex,ey,.314,eye,cq)
    wrist=along(elbow,wx,wy,.269,eye,cq)
    elder.bend(n,-1,elbow,wrist)
    palm.pose(n,wrist,rot(pitch-5,lean,twist-4),grip,.6+.4*(1-grip),.975)
    # Once the man starts to turn, the shoulder first approaches the hand,
    # then the whole near silhouette clears the left of frame.
    x,z,hx,hz,bodyrot,headrot,depth=sample(n,[
        (36,-.305,1.48,-.217,1.682,138,144,1.40),
        (54,-.304,1.481,-.215,1.682,138,145,1.40),
        (65,-.299,1.48,-.218,1.683,139,146,1.413),
        (71,-.293,1.478,-.225,1.684,142,150,1.425),
        (78,-.289,1.464,-.236,1.677,151,163,1.451),
        (85,-.278,1.456,-.245,1.669,164,182,1.493),
        (89,-.281,1.456,-.255,1.669,171,189,1.52),
        (93,-.31,1.462,-.290,1.672,177,197,1.55),
        (98,-.362,1.474,-.36,1.678,188,204,1.593),
        (103,-.415,1.486,-.44,1.686,198,209,1.634),
        (107,-.457,1.49,-.501,1.69,205,211,1.69)])
    depart.pose(n,(x-.04*min(1,max(0,(n-66)/19)),depth,z-.016),(3,1,bodyrot),
        (min(x+.072,hx+.023+.045*min(1,max(0,(n-62)/32))),depth+.066,hz-.009),(4,1,headrot))
    depart.rest(n,-1,.035,.01+.08*max(0,(n-91)/16))
    depart.rest(n,1)
    listener.pose(n,(.339,1.524,1.433),(0,-2,-132),(.332,1.58,1.665),
                  (1,-3,-88+1.1*cos(n*.07)))
    for s in (-1,1):listener.rest(n,s,.022)

# 03 • travelling ankle-height view, pitching up towards the doorway.
F3=2377.
cam3=start_take('03 • Passage',108,F3,2.05,9.4)
box((0,3.6,-.079),(4.8,11,.12),well)
# Narrow joints between the deck plates. The warm band is flush with the
# treads and skewed slightly across the passage, like the light on the floor.
for x,w in [(0,.452),(-.657,.842),(.657,.842),(-1.5,.825),(1.5,.825)]:
    for a,b in [(-2,1.32),(1.325,4.94),(4.95,10)]:
        box((x,(a+b)/2,-.023),(w,b-a,.046),deck if abs(x)<1 else trim,.003)
for s in (-1,1):
    for y in (.28,1.1,2.61,3.5,4.4):
        box((s*.407,y,.0003),(.026,.016,.001),trim)
    for i in range(5):
        y=.6+i*1.115
        box((s*.941,y,.002),(.149,.80,.004),edge)
        box((s*.941,y,.004),(.037,.62,.004),shell)
    for x1,y1,x2,y2 in [(.33,1.91,.489,2.08),(.489,2.08,.489,3.53),(.489,3.53,.333,3.7),(.333,3.70,0,3.70),(.33,1.91,0,1.91)]:
        beam((s*x1,y1,.0005),(s*x2,y2,.0005),.002,.002,trim)
beam_light=mat('Deck • cross light',(1.97,1.6,1.1))
box((0,1.398,.001),(3.21,.212,.002),warm,0,q=rot(z=-7.1),name='Transverse light')
box((0,1.406,.0022),(3.21,.178,.001),beam_light,0,q=rot(z=-7.1))
# Portal throat, recessed reveals, corners and threshold continuing into
# another corridor. Repeated side braces set the foreground parallax.
for s in (-1,1):
    box((s*1.46,3.9,1.48),(.16,9,3.1),trim)
    for y in (.31,1.95,3.73,5.33):
        for i,(d,m,yoff) in enumerate([(.00,edge,.03),(.025,shell,0),(.095,trim,-.023)]):
            x=.793+d
            panel([(s*x,0),(s*(x+.52),.54),(s*(x+.52),2.52),
                   (s*(x+.74),2.52),(s*(x+.74),0)],y+yoff,.31-.067*i,m,.016)
        box((s*1.123,y-.156,.10),(.25,.085,.20),deck,.012)
        box((s*1.152,y-.201,.10),(.22,.012,.021),well)
    for j in range(3):
        # Outer cheek to inner cut-out
        x=.68+.068*j
        panel([(s*x,0),(s*x,.154),(s*(x+.127),.26),(s*(x+.127),2.06),
               (s*(x-.116),2.27),(s*(x-.116),2.67),(s*1.6,2.67),(s*1.6,0)],
              5.846-.15*j,.25,[well,edge,deck][j],.012)
    beam((s*.789,5.503,.245),(s*.789,5.503,1.48),.053,.115,trim,r=.008)
    box((s*.807,5.437,.47),(.014,.023,.211),white,.003)
    box((s*.918,5.377,.87),(.058,.055,.284),edge,.008)
    ellipse('Access indicator',(s*.917,5.341,.869),(.012,.007,.016),red if s==1 else ice)
    for z in (.21,.68,1.153,1.625):
        beam((s*.922,5.378,z),(s*1.432,5.378,z+.337),.056,.073,trim,r=.009)
        box((s*1.186,5.371,z),(.56,.043,.023),edge,.004)
    box((s*1.173,5.33,1.11),(.044,.084,2.22),pale,.006)
    for k in range(3):
        y=6.43+k*1.84
        box((s*.993,y,1.13),(.30,1.67,2.28),trim,.025)
        box((s*.838,y,1.19),(.033,.75,1.25),warm,.008)
        box((s*.776,y,.346),(.178,1.63,.69),deck,.028)
        beam((s*.626,y-.862,.042),(s*.81,y-.862,.378),.119,.155,shell,r=.021)
    box((s*.768,7.5,.033),(.048,3.514,.066),pale,.006)
    box((s*.60,7.74,.001),(.046,3.73,.002),warm)
box((0,5.776,.006),(1.398,.167,.012),trim,.004)
box((0,5.723,.013),(1.285,.036,.005),shell)
box((0,10.32,1.17),(3.17,.27,2.4),edge)
box((0,10.17,1.085),(1.26,.07,2.17),warm,.013)
box((0,10.1,1.114),(.017,.04,2.228),shell)

walk=Bust(M,'I • walking away')
hips=pelvis(M,walk.root)
legs={}
feet={}
hands={}
for s in [-1,1]:
    legs[s]=(segment('Thigh',M,THIGH,walk.root),segment('Shin',M,CALF,walk.root))
    feet[s]=blob('Foot • heel, arch, ball',[
        (-.084,.038,.105,.054),(-.081,.048,.125,.064),
        (-.072,.055,.134,.067),(-.055,.056,.135,.071),
        (-.039,.053,.127,.069),(-.031,.05,.111,.056),
        (-.018,.046,.078,.031),(.008,.04,.055,.006),
        (.026,.034,.039,0),(.036,.029,.03,0),(.047,.016,.018,0)
    ],M,walk.root,36,3,.76)
    for v in feet[s].data.vertices:
        x,y,z=v.co
        v.co.x*=1-.157*min(1,max(0,(.092-y)/.135))
        v.co.z+=.013*max(0,1-((y-.048)/.066)**2)*max(0,min(1,(-z-.053)/.02))
    hands[s]=Hand(M,walk.root,s)
# Per stride: footfall, release from the previous footprint, and ankle
# trajectory.  Angle is positive for heel strike, negative through toe-off.
footkeys=[(-19,0,0,0),(-17,0,0,0),(-15,.004,-8,0),(-13,.034,-29,0),
          (-11,.098,-54,.021),(-9,.252,-62,.055),(-7,.460,-51,.059),
          (-5,.635,-30,.057),(-3,.85,-5,.028),(-1,.986,10,.012),
          (0,1.,8,0),(2,1.,0,0),(6,1.,0,0)]
def step(n,side):
    # Three alternating swings are fully in view; two are cropped by the cuts.
    if side==1:
        if n<=136: t,old,new,xx=n-129,.0,1.24,.086
        else: t,old,new,xx=n-155,1.24,2.425,.086
    elif n<121: t,old,new,xx=n-111,-.595,.603,-.078
    elif n<=150: t,old,new,xx=n-142,.603,1.86,-.078
    else: t,old,new,xx=n-169,1.86,3.037,-.078
    if new>1.5 and t<0:t*=1.105
    if new==1.24 and t<0: t*=1.068
    prog,theta,clear=sample(t,footkeys)
    # During the roll preserve the contact point on the curved sole.
    yaw=-side*(6+3*sin(prog*pi))
    q=rot(theta,0,yaw)
    minheight=min((q@v.co).z for v in feet[side].data.vertices)
    pivot=.18-sin(rad(theta))*.084-.18*cos(rad(theta))
    if -17<t<-8: prog=max(prog,pivot/(new-old))
    if new==.603:
        prog,theta,clear=sample(n,[(106,.53,-46,.074),(108,.762,-19,.036),
                     (109,.858,-9,.024),(110,.942,1,.016),(111,.984,6,.007),
                     (112,1,5,0),(114,1,0,0)])
    elif new==1.24:
        clear*=.63
    p=V((xx+side*.009*sin(pi*prog),.059+old+(new-old)*prog,clear-minheight+.001))
    key(feet[side],n,p,q)
    return p

def knee_point(hip,ankle,side):
    line=ankle-hip
    pole=V((side*.12,1.,0))
    bent=(pole-pole.project(line)).normalized()
    u=(.452**2-.445**2+line.length_squared)/(2*line.length)
    return hip+line.normalized()*u+bent*sqrt(max(0,.452**2-u*u))

tracking=[ # frame, distance, height, tilt (radians times focal length)
  (108,-1.390,.479,-504),(112,-1.306,.453,-487),(117,-1.181,.431,-447),
  (122,-1.057,.417,-390),(125,-.987,.411,-354),(129,-.90,.404,-314),
  (133,-.806,.407,-276),(137,-.716,.416,-239),(140,-.653,.425,-209),
  (143,-.598,.437,-178),(147,-.524,.457,-131),(151,-.449,.472,-89),
  (156,-.355,.485,-46),(160,-.262,.503,3.5),(164,-.15,.519,55)]
for n in range(108,165):
    y,h,k=sample(n,tracking)
    key(cam3,n,(.003*sin((n-108)*.132),y,h),rot(90+math.degrees(k/F3),0,0))
    focal,=sample(n,[(108,1.65),(128,1.853),(144,2.2),(164,2.63)])
    cam3.data.dof.focus_distance=focal
    cam3.data.dof.keyframe_insert(data_path='focus_distance',frame=n)
    an={s:step(n,s) for s in (-1,1)}
    fwd,phase=sample(n,[(103,-.01,-.52),(111,.37,0),(128,.988,1),
                   (142,1.61,2),(155,2.194,3),(169,2.77,4),(176,3.038,4.5)])
    a=pi*phase
    pq=rot(-1,3.7*sin(a),-5.2*cos(a))
    pp=V((-.021*sin(a),fwd,.922+.039*(sin(a)**2)))
    for s in (-1,1):
        hipoff=pq@V((s*.088,0,0))
        diff=pp+hipoff-an[s]
        pp.z=min(pp.z,an[s].z+sqrt(max(.1,(.894)**2-diff.x**2-diff.y**2))-hipoff.z)
    key(hips,n,pp,pq)
    for s in [-1,1]:
        hip=pp+pq@V((s*.088,0,0))
        knee=knee_point(hip,an[s],s)
        link(legs[s][0],n,hip,knee)
        link(legs[s][1],n,knee,an[s])
    chest=pp+V((.023*sin(a),.018,.524))
    walk.pose(n,chest,(-3,-2.5*sin(a),180+5*cos(a)),
              chest+V((0,.03,.224)),(-3,0,180+2*cos(a)))
    # Walking counter-swing; the fingertips enter from above near frame 147.
    for s in (-1,1):
        upper=walk.socket(-s)
        swing=s*cos(a-.15)
        el=upper+rot(9*swing-3,-s*5.5,0)@V((0,0,-.317))
        wr=el+rot(11+12*swing,-s*1.7,0)@V((0,0,-.274))
        walk.bend(n,-s,el,wr)
        hands[s].pose(n,wr,rot(175-12*swing,-s*5,s*89),.64-.14*swing,.49,.97)


# 04 • parted shoulders and the projection. The console is behind the
# listener; the expanding frame and its orbiting nodes are in the air
# between the two performers, clear of both bodies.
F4=2480.
cam4=start_take('04 • Diagnostic',165,F4,2.32,5.6)
wall(6.97)
for s in (-1,1):
    for i in range(3):
        beam((s*.88,5.025,1.13+i*.16),(s*.187,5.03,2.155+i*.16),
             .104,.146,deck if i!=1 else trim,r=.015)
    box((s*.868,4.84,1.692),(.208,.226,1.56),edge,.024)
    box((s*.866,4.715,1.683),(.096,.035,.471),ice,.012)
    for i in range(6):
        x=s*(.032+.14*i)
        ellipse('Light pod',(x,5.81,1.98-.013*i),(.033,.062,.033),warm)
    for i in range(4):
        x=s*(.58+.19*i)
        beam((x-.17,3.087,2.054),(x+.125,3.108,1.728),.101,.166,trim,r=.012)
        beam((x-.158,2.998,2.057),(x+.085,3.015,1.791),.037,.03,white,r=.006)
    box((s*.725,4.45,1.688),(.573,.062,.051),pale,.009)

bank(-.061,3.17,1.229,47,10,1,3,.354,.248)
bank(.74,4.05,1.175,56,-14,1,2,.407,.352)
# The upright display has a subtly raked base and two side-by-side mounts.
def monitor(p,w,h,yaw,lean,outline=False):
    a=obj('Air terminal' if outline else 'Instrument • monitor',p=p)
    a.rotation_quaternion=rot(-6,lean,yaw)
    if not outline:
        box((0,.008,0),(w+.019,.028,h+.019),edge,.008,a)
        box((0,-.008,0),(w,.009,h),cyan,.003,a)
    for s in [-1,1]:
        box((0,-.013,s*(h/2-.008)),(w-.012,.004,.005),ice,parent=a)
        box((s*(w/2-.008),-.013,0),(.005,.004,h-.012),ice,parent=a)
    for j in range(4):
        u=(j-1.5)*w*.242
        for k in range(3):
            if (j,k)==(2,1):continue
            box((u,-.014,(k-1)*.278*h),(.196*w,.004,.206*h),
                darkC if (j+k)%4 else shell,.002,a)
            for r in range(3):
                sz=rng.uniform(.043,.159)*w
                box((u-.086*w+sz/2,-.017,(k-1)*.278*h+.048*h*(1-r)),(sz,.002,.014*h),ice,parent=a)
    return a

screen=monitor((.055,3.432,1.60),.394,.222,6,3)
beam((-.09,3.412,1.219),(-.086,3.423,1.51),.021,.036,trim,r=.004)
beam((-.074,3.398,1.249),(-.072,3.413,1.51),.007,.009,shell)
screen2=monitor((.953,4.786,1.526),.33,.235,9,2)
sidehill=monitor((-.742,2.6,1.663),.349,.23,-15,8,True)
for n,x in [(165,-.83),(170,-.815),(176,-.77),(184,-.728),(204,-.684),(240,-.704)]:
    key(sidehill,n,(x,2.6,1.663))

# Workbench's opaque clay is used even for the projection: open volumes
# and thin rails instead of a transparent material or a rendered overlay.
hud=obj('Expanding display',p=(.0,2.153,1.494))
hud.rotation_quaternion=rot(-1,1.6,15)
for side in (-1,1):
    box((0,0,side*.122),(.398,.004,.0035),darkC,parent=hud)
    box((0,-.004,side*.122),(.398,.002,.0018),ice,parent=hud)
    box((side*.199,0,0),(.004,.004,.246),cyan,parent=hud)
    box((side*.117,0,0),(.003,.002,.226),darkC,parent=hud)
    for i in (-1,1):
        box((side*.178,-.005,i*.116),(.045,.003,.003),ice,parent=hud)
        box((side*.196,-.005,i*.097),(.003,.003,.042),ice,parent=hud)
    for j in range(3):
        x=side*.157;z=.078-.078*j
        box((x,.003,z),(.074,.002,.074),darkC,parent=hud)
        box((x-.014,-.001,z+.027),(.037,.004,.003),ice,parent=hud)
        for r in range(5):
            w=rng.uniform(.017,.059)
            box((x-.032+w/2,-.0006,z+.015-r*.008),(w,.002,.0017),cyan if r%3 else shell,parent=hud)
for i in range(22):
    box((-.105+i*.01,0,.112),(.005 if i%3 else .007,.003,.0018),darkC,parent=hud)
# Central live indicator. A small core grows first. The spherical cloud
# breaks away from it towards the end of the shot.
centre=obj('Centre of projection',parent=hud,p=(.0,-.016,0))
orb=ellipse('Nucleus',(0,0,0),(.03,.03,.03),ice,centre)
def orbit(parent,r,width,q,m):
    vs=[];fs=[]
    for i in range(96):
        a=i*pi/48
        for j in range(6):
            t=j*pi/3
            vs.append(((r+width*cos(t))*cos(a),width*sin(t),(r+width*cos(t))*sin(a)))
            k=i*6+j;l=i*6+(j+1)%6
            fs.append((k,l,(l+6)%576,(k+6)%576))
    o=geom('Orbital trace',vs,fs,m,parent,True)
    o.rotation_quaternion=q
    return o
orbit(centre,.041,.0015,rot(21,-37,25),cyan)
orbit(centre,.057,.0016,rot(-46,15,34),ice)
orbit(centre,.067,.00135,rot(47,13,-61),darkC)
cloud=obj('Particle field',parent=hud,p=(0,-.016,0))
vs=[];fs=[]
for i in range(190):
    theta=rng.uniform(0,2*pi)
    phi=math.acos(rng.uniform(-1,1))
    r=rng.uniform(.037,.098)
    p=V((r*cos(theta)*sin(phi),r*sin(theta)*sin(phi),r*cos(phi)))
    a=rng.uniform(.0007,.0021); k=len(vs)
    vs.extend([p+V(pt) for pt in [(a,0,0),(0,a,0),(-a,0,0),(0,-a,0),(0,0,a),(0,0,-a)]])
    for j in range(4):
        fs.extend([(k+j,k+(j+1)%4,k+4),(k+(j+1)%4,k+j,k+5)])
geom('Orbiting points',vs,fs,ice,cloud)
for n in range(165,241):
    extent,core,field=sample(n,[(165,0,0,0),(181,0,0,0),(183,.062,0,0),
          (187,.37,.036,0),(189,.495,.27,.045),(193,.86,.58,.21),(197,1,.79,.57),
          (205,1,1,.86),(216,1,.94,1.04),(228,1,.85,1.36),(240,1,.91,2.01)])
    # Park the unlit parts below the deck before activation.
    key(hud,n,(.0,2.153,1.494 if extent>0 else -1.0),s=(max(.0001,extent),1.,1. if extent else .0001))
    key(centre,n,q=rot(n*2,3*(n-185),n*.57),s=(max(.0001,core),)*3)
    key(cloud,n,q=rot(1.23*n,-1.61*n,-1.03*n),s=(max(.0001,field),)*3)
    key(orb,n,s=(.015+.018*core,)*3)

woman=Bust(W,'III • right at the console')
close=Bust(E,'II • foreground left')
for n in range(165,241):
    dx,dy,forward=sample(n,[(165,0,0,0),(174,-7,-3,0),(181,-9,-7,0),
        (189,-10,-14,.004),(196,-11,-16,.01),(203,-11,-16,.016),
        (216,-7,-17,.045),(227,-5,-18,.081),(240,0,-23,.142)])
    eye=V((.003*sin((n-165)*.055),forward,1.52))
    cq=rot(90+math.degrees(dy/F4),0,math.degrees(dx/F4))
    key(cam4,n,eye,cq)
    cam4.data.dof.focus_distance=2.33-forward
    cam4.data.dof.keyframe_insert(data_path='focus_distance',frame=n)
    small_pitch,roll,turn=sample(n,[(165,3,-8,-24),(175,2,-8,-24.8),(187,1,-7,-24.3),
          (197,.7,-6.6,-23.9),(210,1.1,-7,-24.5),(225,.5,-6.7,-24.8),(240,0,-6.6,-24)])
    woman.pose(n,(.324,2.437,1.424),(1,1,-39),
               (.29+.002*sin((n-165)*.138),2.365,1.642+.003*sin((n-165)*.041)),
               (small_pitch,roll,turn))
    woman.bend(n,1,(.49,2.296,1.154),(.508,2.182,.918))
    woman.bend(n,-1,(.206,2.557,1.174),(-.005,2.552,1.029))
    # A shallow bend into the space in front of the display, followed by a
    # slight recovery. Curves are charted relative to fixed screen landmarks.
    x,y,bx,by,yaw,pitch=sample(n,[
       (165,164,123,64,529,87,5),(169,183,126,82,529,88,5.4),
       (176,220,134,120,531,89,6.5),(183,249,138,156,533,90,7.5),
       (190,266,142,184,532,91,9),(196,273,152,197,527,92,10.6),
       (205,280,167,207,534,94,14),(210,283,168,209,537,95,14.5),
       (216,281,164,202,541,94,14.5),(222,279,172,195,547,94,15.6),
       (229,275,171,183,549,95,16),(235,264,171,166,550,95,16.3),
       (240,254,165,153,548,94,15)])
    d=1.322-forward*.67
    def pin(x,y,depth):
        return eye+cq@V(((x-640)*depth/F4,(360-y)*depth/F4,-depth))
    close.pose(n,pin(bx-2,by+10,d-.055),(4,-5,121),pin(x+5,y,d),(pitch,3,yaw-9))
    close.rest(n,-1,.04)
    close.rest(n,1,.04)

# Save and render
scene.frame_set(1)
scene.camera=cam1
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            view=area.spaces.active
            view.region_3d.view_perspective='CAMERA'
            view.overlay.show_overlays=False
            view.shading.type='SOLID'
            view.shading.light='STUDIO'
            view.shading.studio_light='studio.sl'
            view.shading.color_type='MATERIAL'
bpy.ops.wm.save_as_mainfile(filepath=str(out / 'scene.blend'),compress=True)
bpy.ops.render.render(animation=True)
