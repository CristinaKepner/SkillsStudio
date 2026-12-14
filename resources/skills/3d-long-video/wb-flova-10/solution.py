"""FLOVA_10  |  The threshold
Run with Blender 5.2.2 in background mode. No linked data or frame handlers.
Four sets are spaced along X, in metres. Scale of the orbital deck is local
to that set. The time base throughout is one-based, inclusive, at 24 fps.
"""
import bpy
import math
import random
from math import sin, cos, sqrt, atan, pi, radians as rad, degrees
from mathutils import Vector as V, Euler, Quaternion, Matrix
from pathlib import Path

REPRESENTATION = "G2"

TIER_CAPTION_V3 = {'tier': 'L2',
 'caption_v3': {'overview': '写实科幻动画带有东方武侠气息。广阔的金属平台和高大的舱门笼在烟尘里，铁灰、深蓝的暗部衬出天边炽亮的橙金色弧光。黑衣男子有一双机械小腿，身边伴着一台小巧的悬浮机器人。',
                'watermark': None,
                'bgm': None,
                'shots': [{'shot_index': 1,
                           'start_time': 0,
                           'end_time': 0.375,
                           'description': '画面右上方斜向中央下缘的是一截厚重的钢灰色坡道，末端削成薄薄的斜角，与水平甲板相接。坡面嵌有成排的方孔格栅，侧边可见深色导轨、管件和方形卡箍。左下方的平板上也有一块长方形格栅。迎光的金属棱边泛着银白色，接缝周围有一层浅灰浮尘。'},
                          {'shot_index': 2,
                           'start_time': 0.375,
                           'end_time': 3.041667,
                           'description': '右侧斜坡前是男子的两条机械小腿，靠前的一只脚在中央偏右，另一只稍远，位于它的左后方。小腿由乌黑的纵向金属杆和银灰色棱面拼成，脚踝外侧有突出的圆盘关节。黑色厚底靴的鞋头圆钝，表面有磨痕，脚背横着宽带。左边的金属格栅与地面齐平，远处一弯淡金色的光映亮了靴尖和贴地的细尘。'},
                          {'shot_index': 3,
                           'start_time': 3.041667,
                           'end_time': 5.166667,
                           'description': '空旷的金属长道贯穿画面中央，深色中缝两旁铺着大小不一的灰褐色板块，间杂微微凸起的方形舱盖和狭长的凹槽。沿两边排列的粗管道有一节节接头，外侧一道道深沟隔开低矮的平台。正前方尽头是一座扁平的放射状建筑，四周散布细塔。右上方巨大的橙白色光弧没入天边的烟云，左侧天空近乎漆黑，零星可见星点。'},
                          {'shot_index': 4,
                           'start_time': 5.166667,
                           'end_time': 10.001,
                           'description': '门内中央的成年男子背朝这边，右侧脸庞轮廓硬朗，下巴带短胡茬，神情严肃。黑发散落在宽檐金属斗笠下，颈间围着深灰布巾，黑褐色长皮衣有缝边和褶皱，肩部覆着硬片，上臂缀一方旧布章。衣摆下露出金属小腿和黑靴，脚边的浅水里有圈状波纹。他左肩后方悬着一台圆鼓鼓的灰黑色机器人，顶部有小圆盖，背侧装有细长的金属管，两侧是分节短臂和浅褐色吊牌，正面方屏上是青白色的生气表情。左侧是深蓝灰色的厚门框，门外栏杆隐在薄雾里，右上方蜂窝状穹顶透着橙金色逆光。'}]},
 'reference_role': '白模参考视频 V1 '
                   '严格用于还原人物肢体动作与关节姿态、手脚接触时机、相对位置、动作时序和镜头运动。人物相貌、服装、道具与环境的真实外观、材质、光照和画面质感以文字描述为准，呈现符合文字描述画风、色彩与材质细节的目标画面。禁止复制白模的灰白色外观、简化几何形状、材质、照明和渲染风格。',
 'audit': {'tier': 'L2',
           'proxy_verified': True,
           'omitted_conflicts': ['臂章和吊牌的竖排字迹模糊，无法可靠辨认，未转写。'],
           'subjects': [{'anchor': '右侧坡道前、靠近格栅的一双机械腿，门内中央偏左的背影',
                         'appearance': '成年男子，黑色散发，短胡茬，神情严肃，宽檐金属斗笠、深灰围巾、黑褐色长皮衣、机械小腿和厚底黑靴。'},
                        {'anchor': '门框内侧、男子左肩后方的半空中', 'appearance': '灰黑色圆壳小机器人，顶端圆盖，背侧金属管，短机械臂，褐色吊牌，深色方屏带青白色表情图案。'}]}}

out = Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
r = scene.render
r.engine = 'BLENDER_WORKBENCH'
r.resolution_x, r.resolution_y, r.resolution_percentage = 1280, 550, 100
r.fps, r.fps_base = 24, 1.0
scene.frame_start, scene.frame_end = 1, 240
r.image_settings.media_type = 'VIDEO'
r.ffmpeg.format = 'MPEG4'
r.ffmpeg.codec = 'H264'
r.ffmpeg.constant_rate_factor = 'MEDIUM'
r.ffmpeg.audio_codec = 'NONE'
r.filepath = str(out / 'L2.mp4')
r.film_transparent = False
scene.view_settings.view_transform = 'Standard'
scene.world = bpy.data.worlds.new('Porcelain sky')
scene.world.color = (.55,.61,.66)
settings = scene.display
settings.render_aa = 'FXAA'
shade = settings.shading
shade.light = 'STUDIO'
shade.studio_light = 'paint.sl'
shade.background_type = 'WORLD'
shade.color_type = 'MATERIAL'
shade.show_specular_highlight = False
shade.show_object_outline = False
shade.show_shadows = True
settings.light_direction = (-.74,.39,.56)
shade.shadow_intensity = .46
shade.show_cavity = True
shade.cavity_type = 'BOTH'
shade.curvature_ridge_factor = .6
shade.curvature_valley_factor = .76
settings.matcap_ssao_distance = .145
settings.matcap_ssao_samples = 18
shade.cavity_ridge_factor = .44
shade.cavity_valley_factor = 1.05
bpy.context.preferences.filepaths.save_version = 0
rng = random.Random(1024)
TAU = pi*2
Z = V((0,0,1))
ZERO = (0,0,0)
def mat(name, rgb):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*rgb,1)
    m.roughness = 1
    return m
white = mat('01 Chalk', (.865,.866,.845))
ivory = mat('02 Limestone', (.72,.711,.665))
light = mat('03 Ash', (.615,.651,.668))
mid = mat('04 Tin', (.461,.502,.538))
bluegrey = mat('05 Zinc', (.353,.411,.46))
slate = mat('06 Basalt', (.203,.251,.29))
dark = mat('07 Recess', (.10,.129,.16))
mist = mat('08 Haze', (.686,.724,.732))
ice = mat('09 Shallows', (.334,.448,.503))
body = mat('Traveller / blue clay', (.148,.324,.474))
joint = mat('Traveller / pivots', (.10,.20,.283))
edge = mat('Traveller / bearings', (.22,.407,.54))
mark = mat('Traveller / front plane', (.495,.707,.78))
ochre = mat('Companion / amber clay', (.758,.397,.16))
copper = mat('Companion / bushings', (.421,.205,.088))
sand = mat('Companion / rim', (.91,.621,.327))
signal = mat('Companion / indicator', (.56,.84,.826))
sun = mat('Limb light', (1,.912,.7))
buff = mat('Atmosphere', (.864,.795,.673))
base = 0
def collection(name, x):
    global group, base
    group = bpy.data.collections.new(name)
    scene.collection.children.link(group)
    base = x
def obj(name,data=None,loc=ZERO,parent=None):
    o = bpy.data.objects.new(name,data)
    group.objects.link(o)
    if parent is not None: o.parent = parent
    o.location = V(loc) if parent else V(loc)+V((base,0,0))
    if data is None:
        o.empty_display_type = 'PLAIN_AXES'
        o.empty_display_size = .08
    return o
def mesh(name,verts,faces,material,loc=ZERO,parent=None,bevel=0,smooth=False):
    m = bpy.data.meshes.new(name)
    m.from_pydata(verts,[],faces)
    m.update()
    m.materials.append(material)
    o = obj(name,m,loc,parent)
    if smooth:
        for p in m.polygons: p.use_smooth = True
    if bevel:
        b=o.modifiers.new('Edge radius','BEVEL')
        b.width=bevel
        b.segments=3
        b.harden_normals=True
    return o
def rotation(o,rot):
    if isinstance(rot, Quaternion):
        o.rotation_mode='QUATERNION'
        o.rotation_quaternion=rot
    else: o.rotation_euler=rot
    return o
def key(o,f,*attrs):
    for a in attrs: o.keyframe_insert(data_path=a,frame=f)
def sample(f,table):
    """Monotone cubic between pose observations, with no overshoot at holds."""
    if f<=table[0][0]: return table[0][1:]
    if f>=table[-1][0]: return table[-1][1:]
    i=next(k for k in range(len(table)-1) if table[k+1][0]>=f)
    p,a,b,q=table[max(i-1,0)],table[i],table[i+1],table[min(i+2,len(table)-1)]
    d=b[0]-a[0]
    t=(f-a[0])/d
    def tangent(x,y):
        return 0 if x*y<=0 else 2*x*y/(x+y)
    result=[]
    for j in range(1,len(a)):
        m=(b[j]-a[j])/d
        u=tangent((a[j]-p[j])/max(1,a[0]-p[0]),m)
        v=tangent(m,(q[j]-b[j])/max(1,q[0]-b[0]))
        result.append(a[j]+(b[j]-a[j])*t*t*(3-2*t)+d*t*(1-t)*(u*(1-t)-v*t))
    return result
def camera(name,first,focal,coord,horizon,clip):
    data=bpy.data.cameras.new(name)
    data.sensor_fit='HORIZONTAL'
    data.sensor_width=36
    data.lens=36*focal/1280
    data.clip_start=.02
    data.clip_end=clip
    cam=obj(name,data,coord)
    cam.rotation_euler=(pi/2-atan((275-horizon)/focal),0,0)
    scene.timeline_markers.new(name,frame=first).camera=cam
    return cam

# Low-level mesh tools. Deck ribs and other small stationary parts are
# batched by material. The articulations are separate, local-coordinate meshes.
cubeFaces=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
def cuboid(dim):
    x,y,z=(a*.5 for a in dim)
    return [(-x,-y,-z),(x,-y,-z),(x,y,-z),(-x,y,-z),(-x,-y,z),(x,-y,z),(x,y,z),(-x,y,z)]
def box(name,p,size,m,b=0,parent=None,rot=ZERO):
    return rotation(mesh(name,cuboid(size),cubeFaces,m,p,parent,b),rot)
batch={}
def slab(p,size,m,rot=None):
    v,fc=batch.setdefault(m,([],[]))
    n=len(v)
    pts=cuboid(size)
    if rot is not None:
        R=Euler(rot).to_matrix() if not isinstance(rot,Quaternion) else rot
        pts=[R@V(k) for k in pts]
    v.extend([V(p)+V(k) for k in pts])
    fc.extend([tuple(n+j for j in t) for t in cubeFaces])
def flush(name,parent=None,bevel=0):
    for m,(v,fc) in batch.items():mesh(name+' / '+m.name,v,fc,m,ZERO,parent,bevel)
    batch.clear()
def loft(name,profiles,m,parent=None,loc=ZERO,n=32,power=1,smooth=True):
    # Each transverse section is (z, x radius, y radius [, y centre, x centre]).
    v=[];fc=[]
    def signed(t):return math.copysign(abs(t)**power,t)
    for i,row in enumerate(profiles):
        z,x,y=row[:3]
        cy=row[3] if len(row)>3 else 0
        cx=row[4] if len(row)>4 else 0
        for j in range(n):
            v.append((cx+x*signed(cos(TAU*j/n)),cy+y*signed(sin(TAU*j/n)),z))
            if i:
                a=(i-1)*n+j
                b=(i-1)*n+(j+1)%n
                fc.append((a,b,b+n,a+n))
    fc+=[tuple(reversed(range(n))),tuple(range(len(v)-n,len(v)))]
    o=mesh(name,v,fc,m,loc,parent,smooth=smooth)
    o.data.polygons[-1].use_smooth=o.data.polygons[-2].use_smooth=False
    return o
def ball(name,p,sz,m,parent=None,n=24):
    if isinstance(sz,(int,float)): sz=(sz,)*3
    a,b,c=sz
    prof=[]
    for i in range(n//2+1):
        t=pi*(i*2/n-.5)
        prof.append((sin(t)*c,max(.001,cos(t))*a,max(.001,cos(t))*b))
    return loft(name,prof,m,parent,p,n)
def cyl(name,p,r,h,m,parent=None,rot=ZERO,n=24,b=0):
    d=h/2
    b=min(b,d*.98,r*.5)
    rings=[(-d,r,r),(d,r,r)] if not b else [(-d,r-b,r-b),(-d+b*.28,r-b*.27,r-b*.27),(-d+b,r,r),(d-b,r,r),(d-b*.28,r-b*.27,r-b*.27),(d,r-b,r-b)]
    return rotation(loft(name,rings,m,parent,p,n),rot)
def align(a,b):
    return (V(b)-V(a)).to_track_quat('Z','Y')
def rod(name,a,b,r,m,parent=None,n=16):
    return cyl(name,(V(a)+V(b))/2,r,(V(b)-V(a)).length,m,parent,align(a,b),n)
def rail(a,b,w,m):
    slab((V(a)+V(b))/2,(w,w,(V(b)-V(a)).length),m,align(a,b))
def tube(name,pts,w,m,parent=None,close=False):
    c=bpy.data.curves.new(name,'CURVE')
    c.dimensions='3D'; c.bevel_depth=w; c.bevel_resolution=2
    sp=c.splines.new('POLY')
    sp.points.add(len(pts)-1)
    for i,p in enumerate(pts):sp.points[i].co=(*p,1)
    sp.use_cyclic_u=close
    c.materials.append(m)
    return obj(name,c,ZERO,parent)
def torus(name,p,radius,w,m,parent=None,rot=ZERO,n=64):
    pts=[(radius*cos(TAU*i/n),radius*sin(TAU*i/n),0) for i in range(n)]
    o=tube(name,pts,w,m,parent,True)
    o.location+=V(p)
    return rotation(o,rot)
def tween_pose(o,f,loc,rot):
    o.location=loc
    rotation(o,rot)
    key(o,f,'location','rotation_quaternion' if isinstance(rot,Quaternion) else 'rotation_euler')
def orient(deg):
    return Quaternion(Z,-rad(deg))
def stone(name,p,q,width,depth,m,parent=None):
    return box(name,(V(p)+V(q))/2,(width,depth,(V(p)-V(q)).length),m,min(width,depth)*.09,parent,align(p,q))

# 01-02. Two static low views of the same grated landing. The slanted slab
# has a bevelled contact lip, open bars, two side channels and a lower brace.
def ramp(point,width,angle,pitch):
    root=obj('Ramp / lower contact line',loc=point)
    root.rotation_euler=(0,-rad(pitch),rad(angle))
    w=width; L=1.82
    section=[(0,0),(.102,-.053),(L,-.053),(L,0)]
    verts=[(x,y,z) for y in [0,w] for x,z in section]
    faces=[(0,1,2,3),(4,7,6,5),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)]
    mesh('Ramp / tapered underpan',verts,faces,slate,parent=root,bevel=.004)
    slab((.044,w*.5,.002),(.088,w,.006),light)
    for y,sign in [(0,1),(w,-1)]:
        slab((.95,y+sign*.026,.007),(1.726,.052,.014),mid)
        slab((.96,y+sign*.008,.016),(1.7,.007,.006),white)
        for k in range(6):
            x=.232+k*.283
            slab((x,y+sign*.043,.017),(.275,.067,.008),light if k%3 else ivory)
            slab((x+.022,y+sign*.043,.021),(.11,.004,.002),bluegrey)
        slab((1.02,y+sign*.009,-.056),(1.54,.038,.018),mid)
        cyl('Ramp / guide tube',(.957,y,-.047),.012,1.57,bluegrey,root,(0,pi/2,0))
        for x in [.249,.80,1.40]:
            box('Ramp / lug',(x,y,-.029),(.053,.04,.083),light,.004,root)
            cyl('Ramp / hinge pin',(x,y-.022,-.03),.012,.008,slate,root,(pi/2,0,0),12)
    for k in range(3):
        start=.089+.523*k
        span=w-.16
        slab((start+.258,w/2,.001),(.513,span,.007),dark)
        for i in range(22):
            slab((start+i*.0234,w/2,.009),(.0058,span,.012),light)
        for i in range(12):
            slab((start+.255,.08+span*i/11,.008),(.51,.0045,.011),mid)
        for y in [.08,w*.50,w-.08]:
            slab((start+.255,y,.012),(.514,.019,.011),ivory)
        slab((start+.519,w/2,.012),(.03,span,.012),light)
    flush('Ramp / lattice',root,.0012)
    return root
def grate(left,right,near,far):
    sx=right-left;sy=far-near
    slab(((right+left)/2,(near+far)/2,.0001),(sx,sy,.001),dark)
    for i in range(1,int(sx/.024)):
        slab((left+i*.024,(near+far)*.5,.0016),(.009,sy,.0024),light)
    for j in range(int(sy/.024)):
        slab(((right+left)/2,near+.024*j,.0012),(sx,.0025,.0018),mid)
    for x in [left,right]:
        slab((x,(near+far)/2,.002),(.025,sy,.004),ivory)
        for j in range(5):
            cyl('Grate / stud',(x,near+.07+j*(sy-.09)/5,.005),.006,.004,slate,n=8)
    for y in [near,far]:
        slab(((right+left)/2,y,.0025),(sx+.024,.012,.005),light)
def landing(cuts_x,cuts_y):
    slab((0,1,-.049),(6,6,.065),slate)
    for x,q in zip(cuts_x,cuts_x[1:]):
        for y,t in zip(cuts_y,cuts_y[1:]):
            slab(((x+q)*.5,(y+t)*.5,-.009),(q-x-.003,t-y-.004,.018),rng.choice([light,light,ivory]))
            for u in [x+.02,q-.02]:
                slab((u,y+.032,.0007),(.01,.01,.0014),mid)
    flush('Sintered deck',bevel=.0015)
def skyline(y,high=0):
    for i in range(42):
        x=i*.58-12.5
        h=rng.uniform(-.025,.11)+high
        depth=y+rng.uniform(0,3)
        width=rng.uniform(1.2,3.25)
        slab((x,depth,h-.61),(.69,width,1.22),rng.choice([light,mid,mist]))
        # Every mast and pedestal sits on the front edge of its own pad.
        station=depth-width*.5+.109
        slab((x,depth,h-.014),(.697,width+.034,.028),light)
        if i%3==0:
            slab((x,station,h+.018),(.116,.14,.036),bluegrey)
            slab((x,station,h+.107),(.058,.077,.168),mid)
            slab((x,station,h+.202),(.021,.022,.032),sun)
    flush('Distant landing pads')
def dust(name,center,first,life,count,span):
    # Small clumps kicked up at the toe. Each follows its own flight arc.
    root=obj(name,loc=center)
    for i in range(count):
        size=rng.uniform(.0008,.003)
        ob=ball('Dust mote',ZERO,(size*1.3,size,size*.74),rng.choice([white,mid,ivory]),root,8)
        a=rng.uniform(-pi,pi)
        dx=cos(a)*rng.uniform(.09,.27)-.038
        dy=sin(a)*rng.uniform(.04,.17)
        h=rng.uniform(.007,.04)
        x=rng.uniform(-span,span); y=rng.uniform(-.029,.029)
        st=first+rng.randint(0,4)
        duration=life*rng.uniform(.5,1.)
        for t in [0,.13,.4,.72,1.]:
            ob.location=(x+dx*t,y+dy*t,.0005+4*h*(1-t)*t)
            ob.scale=(min(1,.001+9*t,.001+3.2*(1-t)),)*3
            key(ob,st+t*duration,'location','scale')
def orbit_arc(cx,cy,rx,ry,depth,focus,cycam,chorizon,z0,flip=1,slant=.24):
    # A distant tilted limb in the sky, built from nested curved volumes.
    unit=(depth-cycam)/focus
    for off,thick,m in [(-.081,.055,buff),(-.027,.025,ivory),(.008,.016,sun),(.035,.006,white),(.07,.0025,ivory),(-.18,.004,ivory)]:
        pts=[]
        for i in range(113):
            a=-1.8+3.45*i/112
            v=cy+ry*sin(a)*(1+off)
            u=cx-flip*rx*cos(a)*(1+off)-flip*slant*(v-cy)
            pts.append(((u-640)*unit,depth+sin(a)*unit*24,z0+(chorizon-v)*unit))
        tube('Orbital limb',pts,rx*thick*unit,m)
collection('01  |  Lowered ramp     001 – 009',0)
camA=camera('01   Ramp lip   61.9 mm',1,2200,(0,-2,.183),244,38)
scene.camera=camA
landing([-2,-.63,-.10,.315,1,2],[-1.8,-.461,-.257,-.047,.602,1.43,3.8])
grate(-.866,-.314,.008,.696)
grate(-.866,-.34,1.055,1.355)
flush('Deck / air return')
ramp((-.098,0,.001),.845,9,29.4)
stone('Landing strut',(.25,1.26,.535),(.89,1.26,.039),.17,.236,mid)
rod('Landing ram',(.13,1.22,.525),(.839,1.22,.03),.04,slate)
rod('Landing socket',(.18,1.22,.49),(.376,1.22,.352),.057,light)
skyline(8,.796)
for x in [-1.61,-1.21,-1.06,-.79]:
    box('Docking block',(x,4.25,.146),(.291,.42,.77),bluegrey,.02)
    box('Dock cap',(x,4.25,.526),(.310,.45,.036),light,.006)
dust('Displaced gravel',(-.065,-.01,.0),-3,23,72,.146)
collection('02  |  Footfalls     010 – 073',50)
camB=camera('02   Footfalls   64.7 mm',10,2300,(0,-1.72,.131),229,44)
landing([-2,-.549,.105,.809,1.4,2],[-1.8,-.524,-.071,.111,.736,1.2,3.8])
grate(-.868,.085,.132,1.145)
rail((-.98,1.192,.07),(-.389,1.192,.07),.016,slate)
for x in [-.924,-.61,-.444]:
    rail((x,1.192,.067),(x+.185,1.192,0),.016,slate)
flush('Deck / ventilation')
ramp((.476,.392,.001),1.21,5.7,29.6)
stone('Upper ramp brace',(.38,.516,.379),(.77,.516,.269),.048,.054,mid)
skyline(10,.068)
orbit_arc(74,82,263,243,19,2300,-1.72,229,.131,-1,.12)
dust('Impact A',(.093,-.044,0),29,25,88,.108)
dust('Impact B',(-.08,.216,0),46,24,63,.093)

# A common, articulated foot and tibia design. The broad forefoot rolls
# independently of the shin around the transverse bearing. No garment layer.
def leg_lower(name,parent):
    foot=obj(name+' / tarsus',parent=parent)
    shin=obj(name+' / tibia',parent=parent)
    loft(name+' / foot',[
        (0,.054,.135,.065),(.002,.061,.142,.065),(.014,.064,.148,.065),
        (.033,.065,.145,.065),(.047,.064,.141,.065),(.058,.062,.134,.063),
        (.064,.06,.126,.052),(.075,.059,.101,.034),(.086,.058,.085,.02),
        (.114,.053,.067,.008),(.135,.05,.054,0),(.151,.041,.047,0),
        (.166,.029,.024,0)],body,foot,n=40,power=.668)
    ball('Talus',(0,0,.131),(.052,.055,.044),joint,foot)
    for sign in [-1,1]:
        for x,rr,h,m in [(.053,.04,.017,joint),(.063,.03,.009,edge),(.068,.021,.005,body),(.071,.009,.003,edge)]:
            cyl('Ankle pivot',(sign*x,0,.135),rr,h,m,foot,(0,pi/2,0),32,.002)
    loft(name+' / load column',[
        (0,.043,.039),(.028,.057,.055),(.046,.052,.051),(.117,.047,.052,-.008),
        (.241,.056,.066,-.014),(.296,.057,.068,-.014),(.363,.051,.058,-.003),
        (.403,.05,.053),(.422,.048,.046)],body,shin,n=28,power=.8)
    for s in [-1,1]:
        rod('Fibula',(s*.042,-.016,.043),(s*.057,-.031,.29),.010,joint,shin)
        rod('Linear bearing',(s*.042,-.016,.067),(s*.050,-.024,.196),.006,edge,shin)
        rod('Tibia ridge',(s*.029,.034,.041),(s*.038,.037,.285),.009,edge,shin)
        ball('Ankle / yoke',(s*.04,0,.024),(.012,.034,.041),body,shin)
    return foot,shin
def foot_pose(controls,frame,point,yaw,tilt,contact_y,shin_rot):
    foot,shin=controls
    q=orient(yaw)@Quaternion((1,0,0),rad(tilt))
    pivot=V(point)-q@V((0,contact_y,0))
    tween_pose(foot,frame,pivot,q)
    tween_pose(shin,frame,pivot+q@V((0,0,.135)),shin_rot)

# Heel x, height, toe elevation, shin rotation and distance behind near foot.
landing_keys=[
 [(10,1.1,.16,-12,16,-.022),(15,.826,.139,-8,6,-.02),
  (16,.702,.126,-5,1,-.018),(17,.612,.12,-3,-2,-.015),
  (18,.535,.111,-1,-4,-.013),(19,.467,.102,1,-8,-.012),
  (20,.409,.096,4,-10,-.01),(21,.363,.085,7,-12,-.007),
  (22,.327,.07,11,-14,-.004),(23,.295,.056,13,-15,0),
  (24,.275,.045,14,-14,0),(25,.268,.032,15,-12,0),
  (26,.265,.017,15,-11,0),(27,.253,0,15,-10,0),(28,.253,0,13,-9,0),
  (29,.253,0,6,-7,0),(30,.253,0,1.8,-4,0),(31,.253,0,0,-2,0),
  (35,.253,0,0,5,0),(42,.253,0,0,12,0),(50,.253,0,0,12.2,0),
  (58,.253,0,0,11,0),(73,.253,0,0,11,0)],
 [(10,1.7,.6,-22,-6,.286),(34,.931,.418,-54,16,.263),
  (36,.69,.389,-54,19,.265),(37,.666,.365,-52,22,.264),
  (38,.615,.34,-49,25,.264),(39,.565,.317,-49,27,.262),
  (40,.483,.291,-47,29,.264),(41,.409,.254,-41,29,.267),
  (42,.342,.205,-32,28,.27),(43,.296,.15,-24,25,.27),
  (44,.247,.089,-14,19,.27),(45,.172,.045,-7,13,.27),
  (46,.119,.013,-2,7,.27),(47,.102,.003,0,3,.27),(48,.102,.003,0,1,.27),
  (53,.102,.003,0,-1,.27),(63,.102,.003,0,0,.27),(73,.102,.003,0,0,.27)]]
for i,kt in enumerate(landing_keys):
    ctrl=leg_lower(('Near','Far')[i],obj('Traveller / landing'))
    for f in range(10,74):
        x,z,toe,lean,y=sample(f,kt)
        yaw=-94 if i==0 else -105
        foot_pose(ctrl,f,(x,y,z),yaw,toe,-.075,orient(yaw)@Quaternion((1,0,0),rad(-lean)))

# 03. Slight forward drift over a sunken trench and a radial terminus.
collection('03  |  Orbital concourse     074 – 124',500)
camC=camera('03   Central axis   27.7 mm',74,985,(0,0,2.8),201,440)
for f,dy in [(74,0),(86,.048),(104,.136),(124,.25)]:
    camC.location.y=dy
    key(camC,f,'location')
slab((0,72,-.59),(16.72,143,1.014),slate)
slab((0,72,-.045),(.087,143,.044),bluegrey)
for side in [-1,1]:
    # Interlocked plates with continuous centre slot, recessed access covers.
    for j,(x1,x2) in enumerate([(.047,1.85),(1.86,3.64),(3.65,6.47),(6.48,8.33)]):
        y=3.58+[0,.4,-.4,.08][j]
        while y<130:
            h=rng.choice([2.8,3,3.32,4.1]) if y>15 else 3.44
            x=side*(x1+x2)/2
            w=x2-x1-.025
            slab((x,y+h/2,-.045),(w,h-.041,.09),rng.choice([light,ivory,mid,light,light]))
            if y<47:
                # Sunken latch sockets, hinges and overlapping short returns
                slab((x-side*w*.24,y+.21,.003),(.191,.103,.008),bluegrey)
                slab((x-side*w*.24,y+.21,.008),(.14,.06,.007),slate)
                slab((x+side*(w*.5-.08),y+h*.5,.004),(.022,h*.59,.008),mid)
                if rng.random()<.64:
                    slab((x+side*w*.27,y+.62,.015),(.31,1.2,.03),rng.choice([mid,ivory,light]))
                    for i in [-1,1]:
                        slab((x+side*w*.27,y+.62+i*.38,.036),(.06,.052,.013),bluegrey)
            y+=h
    slab((side*.065,68,.012),(.038,132,.028),mid)
    slab((side*8.16,69,.04),(.42,132,.12),bluegrey)
    for x,radius,matl in [(8.16,.121,mid),(8.34,.049,light)]:
        rod('Conduit',(side*x,4,.168),(side*x,132,.168),radius,matl,n=16)
    for j in range(36):
        y=9+j*1.83
        cyl('Pipe collar',(side*8.16,y,.168),.151,.148,slate,rot=(pi/2,0,0),n=16)
        if j%4==0:
            slab((side*8.16,y,.124),(.431,.342,.258),mid)
    for y in [10.4,20.3,32.5,42.4,53.7,80]:
        slab((side*5.03,y,.017),(2.47,1.82,.036),light)
        slab((side*4.1,y,.04),(.115,1.81,.052),mid)
        for k in range(9):
            slab((side*5.77,y+.11*k,.044),(.52,.04,.032),bluegrey)
    for y in [14.33,24.53,38.27]:
        slab((side*3.49,y,.04),(1.02,1.53,.076),mid)
        slab((side*3.48,y,.088),(.92,1.4,.03),ivory)
        slab((side*3.48,y-.38,.11),(.245,.082,.03),bluegrey)
flush('Pavement and trunk line',bevel=.007)
for i,(y,w,d) in enumerate([(19.5,1.55,2.07),(26.1,3.08,1.84),(30.54,1.47,1.1),(44.73,2.4,2.2)]):
    box('Hatch / kerb',(0,y,.036),(w,d,.08),bluegrey,.03)
    box('Hatch / lid',(0,y,.089),(w-.145,d-.21,.05),light if i%2==0 else mid,.016)
    for s in [-1,1]:
        for k in [-1,1]:
            slab((s*(w*.5-.03),y+d*.27*k,.111),(.15,.225,.091),mid)
    if i==1:
        slab((-.83,y,.125),(1.1,d-.19,.07),slate)
        for j in range(8):
            slab((-1.37+.14*j,y,.18),(.043,d-.19,.07),ivory)
slab((0,82,-10.05),(280,178,.14),dark)
for side in [-1,1]:
    # Detached flanking platforms and the vertical drops visible in the gaps.
    for j,(near,far,inset,height) in enumerate([(13.2,21,10.65,-.38),(24,35,11.21,-.24),(40,57,9.8,.02),(60,80,11,-.04),(83,111,11.62,.05),(112,141,10.1,-.17)]):
        if side>0 and j==0: near+=2
        if side<0 and j==1:near+=2.35
        w=5+j*2.35
        for k in range(4):
            x=side*(inset+w*(k+.5))
            y=(near+far)*.5+rng.uniform(-1.5,1.2)
            slab((x,y,height-4),(w-.08,far-near-.05,7.8),slate)
            slab((x,y,height-.09),(w+.01,far-near,.18),mid if k%2 else light)
            for nn in range(6):
                slab((x-w*.5+w*nn/6,y-(far-near)*.5,-1.83),(.168,.24,2.76),bluegrey)
            for nn in range(3):
                xx=x+rng.uniform(-w*.42,w*.42)
                yy=y+rng.uniform(-1.5,1.5)
                slab((xx,yy,height+.032),(w*.16,rng.uniform(2,4.25),.066),rng.choice([mid,ivory,bluegrey]))
                if j>=2:
                    slab((xx,yy,height+.18),(1.46,1.228,.32),light)
        for k in range(7):
            slab((side*inset,(near+far)/2+(far-near)*(k-3)/7,-1.79),(.26,.34,2.35),bluegrey)
    for yy,h in [(34,.75),(47,.62),(71,.87)]:
        cyl('Pressure vessel',(side*13.35,yy,.5*h),.67,h,bluegrey,b=.05)
        cyl('Vessel rim',(side*13.35,yy,h),.69,.092,light)
    for k in range(8):
        x=side*(29+k*8.95)
        h=rng.uniform(1.12,4.7)
        slab((x,113,h/2),(1.1,1.1,h),mid)
        slab((x,113,h+.47),(.31,.31,1.1),ivory)
        slab((x,113,h+1.15),(.117,.117,.53),white)
    for j in range(8):
        slab((side*(13+j*3.94),156,-.66),(4.67,63,1.8),mid)
flush('Open bays')
for j in range(12):
    h=.46
    radius=30-j*2.49
    cyl('Terminus / tier %02d'%j,(0,146,j*h+h*.5),radius,h,light if j%2 else mid,n=56,b=.06)
    cyl('Terminus / rim',(0,146,j*h+h),radius+.07,.069,ivory,n=56)
for j in range(27):
    a=(j-13)*.112
    rail((30*sin(a),146-30*cos(a),.512),(.9*sin(a),146-.9*cos(a),5.73),.27,light if j%3 else bluegrey)
for side in [1,-1]:
    slab((side*2.3,115,1.08),(1.7,3.22,2.15),slate)
    slab((side*1.24,114,1.22),(.42,.61,2.44),white)
    rail((side*2.3,114,2.014),(side*.152,145,5.864),.84,slate)
slab((0,115,2.1),(4.75,2,.45),bluegrey)
slab((0,146,5.97),(.236,.3,1.13),white)
flush('Radial supports')
orbit_arc(1217,144,218,211,286,985,0,201,2.8,1,.32)
# Far ridges and widely spaced pinpoints in the sky.
for j in range(120):
    x=rng.uniform(-137,137);y=rng.uniform(183,214)
    height=rng.uniform(.9,2.6)
    slab((x,y,height-2.2),(7,5,4.4),mist)
for j in range(79):
    x=rng.uniform(-128,130);y=rng.uniform(192,221);z=rng.uniform(6,47)
    radius=rng.uniform(.075,.31)
    slab((x,y,z),(radius,.16,radius),white)
flush('Horizon spires')

# 04. Portal. The camera rises on a shallow arc. The track is constrained
# by the inner jamb, the sill and the changing foreshortening of the figure.
collection('04  |  Flooded portal     125 – 240',1000)
camD=camera('04   Passage   43.6 mm',125,1550,(0,-2.47,.33),222,58)
portal=obj('Threshold',loc=(-1.183,3.6,0))
portal.rotation_euler.z=rad(-16)
box('Side wall',(-3.1,.12,1.65),(5.56,.38,3.35),bluegrey,.028,portal)
for i in range(5):
    for j in range(3):
        slab((-1.067-j*1.46,-.078,.359+i*.722),(1.45,.048,.711),slate if j!=1 else bluegrey)
slab((-.189,0,1.74),(.352,.232,3.52),slate)
slab((-.322,-.049,1.74),(.091,.35,3.52),mid)
slab((-.231,-.158,1.74),(.055,.15,3.52),light)
slab((-.098,-.115,1.74),(.076,.097,3.52),mid)
slab((-.023,-.047,1.74),(.046,.22,3.52),white)
for h in [.52,1.59,2.66]:
    slab((-.306,-.26,h),(.114,.077,.47),bluegrey)
    slab((-.306,-.277,h+.16),(.033,.056,.033),slate)
slab((3.44,.036,3.4),(7,.518,.26),mid)
slab((6.96,.19,1.65),(.26,.47,3.35),slate)
slab((3.29,-.136,.038),(7.36,.34,.076),mid)
slab((3.29,-.15,.08),(7.36,.30,.022),ivory)
for y in [-.273,-.108,.12]:
    slab((3.31,y,.09),(7.4,.028,.029),white)
flush('Stepped reveal',portal,.006)
box('Wet floor',(0,1.0,-.049),(13,8,.098),ice,.004)
for y in [1.49,2.73,3.09]:
    slab((0,y,0),(9,.008,.0014),bluegrey)
for x in [-2.21,-.83,1.5,2.818]:
    slab((x,1.5,0),(.009,3.35,.001),bluegrey)
flush('Floor joints')
def ripple(x,y,start,reach,duration):
    for i in range(2):
        t0=start+2.4*i
        r0=reach*(1-.12*i)
        ring=torus('Water / spreading crest',(x,y,-.012),1,.028,light if i==0 else mist,n=80)
        for t in [0,.06,.2,.43,.62,.81,.94,1]:
            q=r0*(1-(1-t)**1.16)
            ring.location.z=.0003 if 0<t<1 else -.016
            ring.scale=(max(q,.001),max(q,.001),.245*(1-t*t) if t else .01)
            key(ring,t0+t*duration,'location','scale')
ripple(-.271,-.384,116,.498,21)
ripple(.098,.064,127,.45,23)
ripple(.219,.609,145,.398,21)
ripple(.512,1.103,163,.38,20)
ripple(.468,1.612,180,.33,23)
ripple(.744,1.85,195,.29,21)
# The roof uses shared edges between neighbouring hexagonal cells.
radius=17.2
cell=.713
def dome(s,h):
    theta=s/radius
    rho=radius-.165*h-.045*h*h
    return (rho*sin(theta),rho*cos(theta),2.046+1.003*(theta-.157)**2+h)
for i in range(-41,15):
    u=i*cell*1.5
    a=V(dome(u-.75*cell,0));b=V(dome(u+.75*cell,0))
    rail(a,b,.074,ivory)
    slab(((a.x+b.x)*.5,(a.y+b.y)*.5,(a.z+b.z)*.5-1.8),(1.5*cell+.024,.146,3.6),light,(0,0,-u/radius))
    for k in range(-1,6):
        h=(k+.5*(i%2))*cell*sqrt(3)+.164
        for j in (0,1,2):
            a=j*pi/3;b=a+pi/3
            if h+cell*max(sin(a),sin(b))<0:continue
            rail(dome(u+cell*cos(a),h+cell*sin(a)),dome(u+cell*cos(b),h+cell*sin(b)),.036,mid)
flush('Honeycomb canopy')
for o in group.objects:
    if o.name.startswith(('Honeycomb canopy','Side wall','Stepped reveal')):
        o.display.show_shadows=False
# Back platform and an intermittent row of tank housings and parapet rails.
for k in range(-15,7):
    a=k*.137
    anchor=obj('Far gallery',loc=(10.1*sin(a),10.1*cos(a),.05))
    anchor.rotation_euler.z=-a
    slab((0,0,-.77),(1.47,2.72,1.54),mid)
    slab((0,-1.298,-.048),(1.419,.145,.164),light)
    for j in range(3):
        slab((-.672+j*.461,-1.238,.212),(.024,.038,.486),bluegrey)
    for z in [.235,.43]:
        slab((0,-1.23,z),(1.43,.033,.028),mid)
    for x in [-.57,-.4]:
        slab((x,-1.376,-.101),(.09,.022,.039),sun)
    if k in [-10,-6,-2,0,3,5]:
        box('Tank housing',(-.32,-.65,.323),(1.07,.836,.76),mid,.087,anchor)
        box('Tank top',(-.32,-.65,.71),(.841,.704,.05),light,.019,anchor)
        for x in [-.697,.056]:
            slab((x,-1.06,.327),(.032,.061,.632),light)
    if k in [-11,-7,-3,3]:
        h=1.71 if k==3 else .82
        slab((0,-.18,h*.5),(1.26,1.15,h),mid)
        slab((0,-.18,h),(1.46,1.32,.093),ivory)
        for x in [-.49,-.26,.26,.486]:
            slab((x,0,h+.27),(.024,.048,.54),bluegrey)
        slab((0,0,h+.45),(1.14,.05,.027),mid)
    flush('Gantry',anchor)
    if k in [-7,-6,-5,-4,-3]:
        # Distant upper walkway, revealed as the travelling figure stops.
        slab((0,.558,.386),(1.413,.92,.692),light)
        for y in [.02,.33]:
            for x in [-.664,-.05,.576]:
                slab((x,y,.939),(.029,.034,.421),mid)
            slab((0,y,1.064),(1.429,.041,.033),bluegrey)
        if k==-6:
            box('Service tank',(.067,-.03,.977),(1.041,.887,.642),mid,.087,anchor)
            for x in [-.293,.413]:
                slab((x,-.485,.961),(.024,.055,.49),light)
        flush('Upper walkway',anchor)
ball('Distant sun',(2.993,15.48,2.048),.113,sun,n=32).display.show_shadows=False
torus('Solar rim',(2.993,15.49,2.048),.151,.009,buff,rot=(pi/2,0,0)).display.show_shadows=False

# Pose tracks in metres. x,y are the walking line on the wet floor.
# Next columns: image scale, horizontal composition, target elevation,
# horizon line and azimuth of the dolly relative to the door.
track=[
 (125,-.105,-.230,700,565,.245,222,0),
 (127,-.105,-.230,700,565,.245,222,0),
 (132,-.011,-.038,698,611,.288,223,.31),
 (138,.092,.154,691,645,.370,226,.72),
 (145,.161,.380,706,650,.478,238,1.73),
 (151,.218,.580,728,623,.546,248,3.75),
 (158,.294,.8,780,600,.666,262,6.19),
 (165,.359,1.01,846,575,.805,286,9.04),
 (171,.427,1.2,876,570,.914,302,12.06),
 (178,.504,1.426,891,590,1.034,319,15.55),
 (185,.53,1.6,908,554,1.175,335,20.23),
 (193,.58,1.737,932,512,1.332,356,26.3),
 (202,.609,1.792,960,492,1.438,381,31.4),
 (210,.63,1.807,970,483,1.496,396,34.31),
 (219,.63,1.807,982,488,1.536,408,36.17),
 (225,.63,1.807,997,490,1.554,416,37.2),
 (240,.63,1.807,1040,477,1.552,434,39.44)]
def camera_path(f):
    x,y,scale,u,z,h,az=sample(f,track)
    D=1550/scale
    a=atan((275-h)/1550)
    b=rad(az)
    right=V((cos(b),sin(b),0))
    view=V((-sin(b)*cos(a),cos(b)*cos(a),-sin(a)))
    up=V((-sin(b)*sin(a),cos(b)*sin(a),cos(a)))
    origin=V((x,y,z))-(u-640)/scale*right-D*view
    camD.location=origin+V((base,0,0))
    camD.rotation_euler=(pi/2-a,0,b)
    key(camD,f,'location','rotation_euler')
    return x,y,origin,right,view,up,D,az

# Smooth segmented figure. The local +Y direction is forward.
def traveller():
    rig=obj('Traveller / articulated figure')
    hip=obj('Pelvis',parent=rig)
    loft('Pelvic bowl',[(-.091,.072,.071),(-.072,.126,.084,-.005),
          (-.016,.166,.115,-.009),(.048,.161,.11),(.107,.136,.084)],body,hip,n=36)
    core=obj('Spine',parent=rig)
    loft('Lumbar',[(-.008,.121,.09),(.043,.145,.095),(.103,.137,.094),
          (.154,.133,.092),(.204,.146,.1),(.255,.151,.106)],body,core)
    chest=obj('Thorax joint',parent=rig)
    loft('Ribcage',[(-.047,.124,.088),(-.03,.145,.10),(.051,.163,.107),
          (.149,.191,.117,.005),(.234,.207,.13,.006),(.28,.202,.123,.008),
          (.315,.181,.103,.006),(.34,.118,.087),(.365,.077,.068),(.369,.057,.057)],
          body,chest,n=48,power=.82)
    neck=obj('Neck joint',parent=rig)
    loft('Neck',[(-.056,.076,.079),(.015,.065,.073),(.059,.058,.064),(.121,.059,.067)],body,neck)
    head=obj('Head / swivel',parent=rig)
    crown=loft('Smooth head',[(-.114,.012,.024,.041),(-.11,.04,.049,.031),
           (-.098,.058,.068,.017),(-.077,.071,.081,.009),(-.042,.083,.096,.001),
           (-.004,.088,.105,-.002),(.04,.087,.103,-.005),(.061,.084,.098,-.006),(.078,.075,.087,-.008),
           (.095,.063,.076,-.01),(.113,.04,.050,-.012),(.121,.016,.021,-.011),(.122,.004,.004,-.011)],
           body,head,n=48,power=.93)
    for v in crown.data.vertices:
        if v.co.y>.087:v.co.y=.087
    crown.data.update()
    sub=crown.modifiers.new('Continuous head contour','SUBSURF')
    sub.render_levels=2
    face=[(.042*cos(TAU*j/48),.0886,-.013+.057*sin(TAU*j/48)) for j in range(48)]
    mesh('Flat front cue',face,[tuple(range(47,-1,-1))],mark,parent=head)
    legs=[];arms=[]
    for s,label in [(-1,'Left'),(1,'Right')]:
        foot,shin=leg_lower(label,rig)
        foot.scale=(.92,.89,.788)
        shin.scale=(.89,.89,1)
        thigh=obj(label+' / femur joint',parent=rig)
        loft(label+' / upper leg',[
           (-.021,.049,.047),(.015,.064,.067),(.094,.074,.081,-.002),
           (.151,.081,.091),(.263,.089,.098,.007),(.337,.096,.105,.009),
           (.404,.089,.099),(.436,.059,.078)],body,thigh)
        ball(label+' / knee',ZERO,(.066,.069,.067),joint,thigh)
        legs.append((s,foot,shin,thigh))
        upper=obj(label+' / glenohumeral joint',parent=rig)
        loft(label+' / upper arm',[(-.322,.044,.045),(-.291,.054,.055),(-.21,.063,.066),
             (-.142,.062,.069),(-.078,.067,.074),(-.016,.071,.076),
             (.033,.061,.067),(.056,.043,.05),(.069,.021,.031)],body,upper)
        lower=obj(label+' / elbow',parent=rig)
        ball(label+' / hinge',ZERO,(.052,.054,.053),joint,lower)
        loft(label+' / forearm',[(-.282,.031,.034),(-.25,.034,.037),(-.184,.039,.046),
             (-.103,.051,.057),(-.065,.057,.062),(-.021,.052,.055),(.006,.045,.045)],body,lower)
        palm=obj(label+' / wrist',parent=rig)
        ball(label+' / carpus',ZERO,(.03,.034,.031),joint,palm)
        loft(label+' / palm',[(-.107,.015,.035),(-.087,.026,.048),(-.056,.028,.05),
             (-.018,.026,.036),(.008,.027,.031)],body,palm,n=20,power=.76)
        # A gently cupped resting hand with grouped, curved digits.
        for i,h in enumerate([.056,.066,.072,.066]):
            yy=-.032+.021*i
            p0=(0,yy,-.084)
            p1=(-s*.006,yy,-.084-h*.52)
            p2=(-s*(.029+.003*(3-i)),yy+.002,-.078-h)
            rod('Proximal',p0,p1,.0107,body,palm,12)
            ball('Knuckle',p1,.0106,body,palm,12)
            rod('Distal',p1,p2,.0094,body,palm,12)
            ball('Digit end',p2,.0092,body,palm,12)
        rod('Thumb base',(0,.019,-.037),(-s*.026,.049,-.07),.017,body,palm)
        rod('Thumb',(-s*.026,.049,-.07),(-s*.037,.046,-.098),.013,body,palm)
        ball('Thumb tip',(-s*.037,.046,-.098),.013,body,palm,12)
        arms.append((s,upper,lower,palm))
    return hip,core,chest,neck,head,legs,arms
figure=traveller()

# Each plant stores an ankle datum at floor level, toe azimuth and the
# frames for heel strike, sole contact, heel lift and release respectively.
LPLANTS=[(-.329,-.571,19,111,114,123,132),(.191,.579,22,146,149,161,166),(.484,1.575,18,180,183,250,255)]
RPLANTS=[(.076,0,26,125,129,143,149),(.508,1.053,26,163,166,177,182),(.765,1.876,32,195,198,250,255)]
AH=.135*.788
def support(step,angle):
    x,y,az=step[:3]
    q=orient(az)
    lever=V((0,-.066 if angle>0 else .187,0))
    rotation=q@Quaternion((1,0,0),rad(angle))
    ankle=V((x,y,0))+q@lever+rotation@(V((0,0,AH))-lever)
    return ankle,rotation
def step_pose(f,steps,side):
    for i,step in enumerate(steps):
        x,y,az,hit,plant,rise,release=step
        if f<=release:
            if f<=plant:
                toe=sample(f,[(hit,10 if i>0 else 8),(plant-2,7),(plant,0)])[0]
            elif i==0 and side<0:
                toe=sample(f,[(123,-7),(125,-13),(127,-13),(129,-28),(132,-46)])[0]
            else:
                toe=sample(f,[(rise,0),(rise+2,-8),(release,-44)])[0]
            return support(step,toe)
        nxt=steps[i+1]
        if f<nxt[3]:
            first=-46 if i==0 and side<0 else -44
            start=support(step,first)[0]
            end=support(nxt,10)[0]
            t=(f-release)/(nxt[3]-release)
            # Sweep via the passing pose. The knee leads, toe lags and clears the floor.
            a,roll,lift,fan=sample(t,[(0,0,first,0,0),(.16,.171,-48,.024,.007),
                     (.42,.574,-21,.049,.013),(.71,.911,7,.042,.007),(1,1,10,0,0)])
            ankle=start.lerp(end,a)
            ankle.z=start.z*(1-a)+end.z*a+lift
            ankle.x+=side*fan
            yaw=az+(nxt[2]-az)*a+side*4*sin(t*pi)
            return ankle,orient(yaw)@Quaternion((1,0,0),rad(roll))
    return support(steps[-1],0)
def two_bone(start,target,pole,l1,l2):
    delta=target-start
    axis=delta.normalized()
    n=(pole-axis*pole.dot(axis)).normalized()
    d=max(.001,delta.length)
    u=min(l1,(l1*l1-l2*l2+d*d)/(2*d))
    return start+u*axis+sqrt(max(0,l1*l1-u*u))*n
def long_axis(a,b,right):
    z=(b-a).normalized()
    y=z.cross(right).normalized()
    x=y.cross(z).normalized()
    return Matrix((x,y,z)).transposed().to_quaternion()
# Pelvic rise, side-to-side weight transfer, hip/shoulder counter-rotation,
# arm swing and neck direction. The head levels near the final stop.
pose=[
 (125,.93,-.011,28,11,14,1.5,21,4),
 (127,.93,-.011,28,11,14,1.5,21,4),
 (132,.958,.013,21,17,8,-1,19,3),
 (138,.972,.023,13,24,-3,-2.4,21,4),
 (146,.928,-.012,12,29,-13,.3,23,6),
 (153,.954,-.024,19,25,-4,2.1,23,5.5),
 (158,.969,-.018,27,15,7,1.4,20,4),
 (164,.931,.007,30,8,13,-.3,18,3.5),
 (170,.957,.026,22,11,5,-2,18,4),
 (175,.966,.019,14,17,-6,-1.2,19,5),
 (181,.938,-.014,11,23,-11,1,20,7),
 (187,.956,-.02,15,20,-4,1.8,22,8),
 (194,.955,-.002,22,16,5,.2,26,8.5),
 (201,.968,.008,24,16,2,-.5,32,7.2),
 (210,.97,.002,24,18,-2,-.2,43,4.8),
 (220,.965,0,24,18,-.6,.15,52,1.5),
 (230,.966,0,24,18,0,0,56,-1.4),
 (240,.969,0,24,18,-.4,0,57,-2.1)]
def posture(f,x,y):
    hip,core,chest,neck,head,legs,arms=figure
    h,w,hipturn,turn,swing,bank,gaze,nod=sample(f,pose)
    b=orient(hipturn)
    pelvis=V((x,y,h))+b@V((w,0,0))
    steps=[step_pose(f,LPLANTS,-1),step_pose(f,RPLANTS,1)]
    # Limit extension in double support. Hip, knee, ankle stay coincident.
    for (s,foot,shin,thigh),(ankle,q) in zip(legs,steps):
        horizontal=(pelvis+b@V((s*.093,0,0))-ankle).xy.length
        pelvis.z=min(pelvis.z,ankle.z+sqrt(max(.001,.882**2-horizontal**2)))
    tween_pose(hip,f,pelvis,b)
    for (s,foot,shin,thigh),(ankle,q) in zip(legs,steps):
        top=pelvis+b@V((s*.093,0,0))
        forward=orient(22)@V((s*.094,1,0))
        right=orient(22)@V((1,0,0))
        knee=two_bone(top,ankle,forward,.448,.438)
        tween_pose(foot,f,ankle-q@V((0,0,AH)),q)
        tween_pose(shin,f,ankle,long_axis(ankle,knee,right))
        shin.scale.z=.438/.422
        tween_pose(thigh,f,knee,long_axis(knee,top,right))
    lean=rad(3.2 if f<190 else 3.2-1.8*min(1,(f-190)/22))
    lumbar=orient((hipturn+turn)/2)@Euler((-lean,rad(bank*.4),0)).to_quaternion()
    torso=orient(turn)@Euler((-lean,rad(bank),0)).to_quaternion()
    pivot=pelvis+lumbar@V((0,0,.216))
    tween_pose(core,f,pelvis,lumbar)
    tween_pose(chest,f,pivot,torso)
    n0=pivot+torso@V((0,.002,.324))
    nq=orient((turn+gaze)*.5)@Quaternion((1,0,0),rad(-13-nod*.45))
    tween_pose(neck,f,n0,nq)
    center=n0+nq@V((0,.002,.108))+orient(gaze)@V((0,.024,.066))
    tween_pose(head,f,center,orient(gaze)@Euler((rad(-nod),rad(.28*bank),0)).to_quaternion())
    for s,upper,lower,palm in arms:
        shoulder=pivot+torso@V((s*.197,.001,.267))
        flex=-s*swing-6.0
        upper_q=torso@Euler((rad(flex),rad(-s*7.6),0)).to_quaternion()
        elbow=shoulder+upper_q@V((0,0,-.31))
        lower_q=upper_q@Euler((rad(12+abs(swing)*.18),rad(s*6),0)).to_quaternion()
        wrist=elbow+lower_q@V((0,0,-.26))
        palm_q=lower_q@Euler((rad(-7+s*swing*.38),rad(s*3.6),rad(-s*9+swing*.48))).to_quaternion()
        tween_pose(upper,f,shoulder,upper_q)
        tween_pose(lower,f,elbow,lower_q)
        tween_pose(palm,f,wrist,palm_q)


# Companion. Local front is -Y. The indicator is a single uninterrupted
# inlay in a recessed panel. No graphic or facial features are drawn.
def companion():
    root=obj('Companion / suspension')
    profile=[(-.115,.042,.036),(-.105,.072,.068),(-.092,.094,.086),
       (-.068,.108,.098),(-.036,.117,.108),(.028,.117,.109),
       (.057,.112,.106),(.084,.096,.089),(.103,.073,.071),
       (.114,.044,.043),(.117,.027,.028)]
    loft('Companion / capsule',profile,ochre,root,n=48,power=.89)
    for z,r0,h0,m in [(-.119,.056,.019,copper),(-.132,.045,.013,sand),
                         (-.142,.034,.012,copper),(.117,.029,.021,copper),
                         (.13,.049,.012,sand),(.137,.036,.006,ochre)]:
        cyl('Companion / crown or nozzle',(0,0,z),r0,h0,m,root,n=36,b=.002)
    torus('Companion / turntable',(0,0,.045),.111,.003,copper,root)
    torus('Companion / vent',(.0,0,-.073),.099,.003,copper,root)
    # Concentric housings on the curved front.
    for name,y,x,z,h,m in [('Instrument pod',-.095,.071,.053,.04,copper),
                     ('Lip',-.116,.069,.051,.008,sand),
                     ('Display recess',-.121,.064,.047,.009,dark),
                     ('Direction plate',-.126,.055,.0385,.003,signal)]:
        front=loft(name,[(-h/2,x-.002,z-.002),(-h*.25,x,z),(h*.24,x,z),(h/2,x-.002,z-.002)],
                    m,root,(0,y,.002),36,.425)
        front.rotation_euler.x=pi/2
    for i in range(4):
        box('Lower vent',(0,-.096+i*.0023,-.055-i*.006),(.042,.006,.0035),copper,.0014,root)
    arms=[]
    for s in [-1,1]:
        cyl('Side drive',(s*.114,0,0),.027,.027,copper,root,(0,pi/2,0),32,.002)
        cyl('Drive ring',(s*.128,0,0),.021,.012,sand,root,(0,pi/2,0),32,.001)
        cyl('Top mast',(s*.083,.061,.069),.013,.177,copper,root,b=.002)
        cyl('Mast jacket',(s*.083,.061,.047),.016,.109,sand,root,b=.003)
        rod('Antenna',(s*.083,.061,.152),(s*.083,.061,.181),.004,ochre,root)
        ball('Tip',(s*.083,.061,.182),.005,sand,root)
        box('Power unit',(s*.043,.098,.007),(.073,.068,.125),copper,.016,root)
        for z in [-.03,.001,.032]:
            box('Ribs',(s*.043,.136,z),(.066,.018,.008),sand,.002,root)
        tube('Cable',[(s*.079,.065,.132),(s*.092,.091,.101),(s*.116,.103,.048),
                (s*.122,.084,-.019),(s*.103,.047,-.048),(s*.095,-.002,-.037)],.005,copper,root)
        cyl('Service cylinder',(s*.092,-.069,.006),.011,.083,copper,root,b=.002)
        for z in [.026,-.014]:
            torus('Ferrule',(s*.092,-.069,z),.011,.002,sand,root,n=16)
        rod('Tag support',(s*.092,-.068,-.033),(s*.092,-.081,-.049),.003,copper,root)
        box('Blank tag',(s*.092,-.083,-.068),(.027,.005,.044),sand,.003,root)
        for j in [0,1,2]:
            box('Chassis seam',(s*.057,-.079,-.058-.006*j),(.015,.009,.003),slate,.001,root)
        upper=obj('Companion / upper swivel',loc=(s*.124,0,0),parent=root)
        lower=obj('Companion / elbow',loc=(0,0,-.069),parent=upper)
        hand=obj('Companion / wrist',loc=(0,0,-.062),parent=lower)
        for driver,length in [(upper,.069),(lower,.062)]:
            ball('Swivel',ZERO,.0167,copper,driver,16)
            cyl('Link',(0,0,-length*.5),.0093,length,ochre,driver,n=20)
            cyl('Bushing',(0,0,-length*.54),.013,length*.46,sand,driver,n=20,b=.0018)
            cyl('Link pin',(0,0,-.013),.011,.009,slate,driver,n=16)
        ball('Wrist bearing',ZERO,.012,copper,hand)
        cyl('End housing',(0,0,-.012),.018,.024,ochre,hand,b=.002)
        for g in [-1,1]:
            rod('Gripper',(g*.011,0,-.019),(g*.014,0,-.04),.0065,copper,hand)
            rod('Fingertip',(g*.014,0,-.04),(g*.006,0,-.048),.0057,sand,hand)
        arms.append((s,upper,lower,hand))
    return root,arms
robot,robot_arms=companion()
# Image-space observations on the hovering centre, reconstructed at varying
# depth beyond the shoulder. Azimuth changes before the companion clears it.
drone_keys=[
 (125,342,-713,.32,178,0,-4,11),
 (153,322,-377,.32,171,1,-1,-13),
 (165,283,-196,.31,160,2,3,-4),
 (168,284,-116,.31,153,3,5,3),
 (171,303,-62,.315,148,4,4,7),
 (175,324,-13,.32,143,3,2,10),
 (178,340,14,.328,140,3,-1,13),
 (184,367,61,.331,134,1,-4,9),
 (190,391,108,.34,128,0,-3,-7),
 (194,392,135,.35,117,1,-3,-18),
 (198,382,156,.354,107,3,-1,-28),
 (202,362,170,.358,93,4,0,-35),
 (206,349,186,.358,77,6,2,-26),
 (210,331,202,.35,60,8,4,-8),
 (215,309,214,.34,45,9,7,14),
 (222,286,222,.312,42,8,9,22),
 (230,267,229,.298,41,7.5,10,18),
 (240,244,235,.276,40,7,10,14)]
for f in range(125,241):
    x,y,origin,right,view,up,D,az=camera_path(f)
    posture(f,x,y)
    u,v,gap,rel,pitch,roll,sweep=sample(f,drone_keys)
    d=D+gap
    pos=origin+d*(view+(u-640)/1550*right+(275-v)/1550*up)
    rot=Quaternion(Z,rad(az))@Quaternion((0,1,0),rad(roll))@Quaternion(Z,rad(rel))@Quaternion((1,0,0),rad(pitch))
    tween_pose(robot,f,pos+V((base,0,0)),rot)
    for s,upper,lower,hand in robot_arms:
        upper.rotation_euler=(rad(sweep*.84-9),rad(-s*(24+sweep*.27)),rad(s*5))
        lower.rotation_euler=(rad(-24+sweep*.82),rad(s*54),rad(-s*10))
        hand.rotation_euler=(rad(-9+sweep*.26),rad(s*8),rad(sweep*.4))
        for part in (upper,lower,hand):key(part,f,'rotation_euler')

scene.frame_set(1)
scene.camera=camA
# WRITE REPLAY
bpy.ops.wm.save_as_mainfile(filepath=str(out/'scene.blend'))
bpy.ops.render.render(animation=True)
