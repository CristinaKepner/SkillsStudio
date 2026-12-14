"""FLOVA_03 | the doorstep and the old street.
Run in Blender 5.2.2. No external art, input files, add-ons, or drivers.
All keys and dissolves use source frame numbers, 1-based, at 24 fps.
"""
from pathlib import Path
import bpy
from math import sin, cos, atan, atan2, sqrt, pi, radians as rad, floor, exp
from mathutils import Vector as V, Matrix, Quaternion, Euler
from random import Random

REPRESENTATION = "G2"
TIER_CAPTION_V3 = {
  "tier": "L2",
  "caption_v3": {
    "overview": "写实的岭南小镇生活片段，金黄的斜阳照着老铺门口的一老一少和一只彩绘醒狮头。褐色的木器、斑驳的粉墙和深色瓦顶带着岁月痕迹，街巷尽头的山峦笼在暖橙色薄雾里。",
    "watermark": None,
    "bgm": None,
    "shots": [
      {
        "shot_index": 1,
        "start_time": 0,
        "end_time": 4.5,
        "description": "开头隐约可见砖墙间的门洞和巷子。店门前左侧的老妇人灰白头发梳成低髻，眼角皱纹细密，笑容慈祥，深褐碎花长袖衫外系米黄布围裙，身前有半杯清水，透明杯沿泛着亮光。她右侧的男孩肤色略深，黑发短而密，眉头微蹙，米白短袖翻领衬衫沾着灰渍，袖口有细黑边。男孩右前方露出一截红绿描金的狮头，边缘蓬着奶白绒毛。身后玻璃柜旁的折腿木桌上有一只白瓷碗，右边是小木凳，店内货架隐在暗处。下方白字为<text>你这么喜欢舞狮</text>、<text>You like lion dance so much</text>和<text>天天抱着这个狮头转</text>、<text>Hold this lion head every day</text>。"
      },
      {
        "shot_index": 2,
        "start_time": 4.5,
        "end_time": 10,
        "description": "窄街两边是连排的旧房，灰褐瓦片一垄垄铺满坡顶。左侧粉白墙面被阳光染成蜜黄色，窗外有铁栏小阳台，右侧檐下阴影深重。山脊后透着淡金色天光。路中央是青绿色小货车，前窗宽而暗。路口有断续白线和斑马线，右侧沿街排列着白色和深色轿车，左侧斜停一辆灰车。左边墙根的两人一穿红衣、一穿深色衣服，右侧路旁也有深色衣着的行人。末尾隐约可见老式电视机的圆角屏幕和侧边旋钮。下方白字为<text>你知道醒狮文化是怎么来的吗</text>、<text>Do you know how lion culture originated?</text>和<text>我知道呀</text>、<text>I know.</text>。"
      }
    ]
  },
  "reference_role": "白模参考视频 V1 严格用于还原人物肢体动作与关节姿态、手脚接触时机、相对位置、动作时序和镜头运动。人物相貌、服装、道具与环境的真实外观、材质、光照和画面质感以文字描述为准，呈现符合文字描述画风、色彩与材质细节的目标画面。禁止复制白模的灰白色外观、简化几何形状、材质、照明和渲染风格。",
  "audit": {
    "tier": "L2",
    "proxy_verified": True,
    "omitted_conflicts": [
      "街道远处的微小人影和车影按可辨位置成组近似，无法逐一确认人数、身份及步态。",
      "店铺深处的零散货品、路边细小杂物及片尾电视屏幕内的模糊内容未逐件复现。",
      "片中无硬切，按两处主体场景的叠化中点分段。四组双语字幕按原画面转录，未烧录进回放。"
    ],
    "subjects": [
      {
        "anchor": "店前左侧，男孩左边",
        "appearance": "老年女性，灰白发低髻，面有细纹，深褐碎花长袖衫配浅米黄围裙。"
      },
      {
        "anchor": "店前中央，狮头左后方",
        "appearance": "黑短发男孩，肤色偏深，眉头略皱，米白翻领衬衫有灰渍、深色袖边和圆形胸标。"
      },
      {
        "anchor": "男孩右前方下缘",
        "appearance": "醒狮头顶部有红绿金彩绘、黑白卷纹和蓬松的浅色绒边。"
      },
      {
        "anchor": "老街中央，山脚下的道路上",
        "appearance": "青绿色平头小货车，车厢方正，挡风玻璃深色。"
      },
      {
        "anchor": "左侧近处白墙下，两人中靠墙的一位",
        "appearance": "红色上衣，深色长裤，头发呈深色。"
      },
      {
        "anchor": "左侧近处白墙下，靠灰车的一位",
        "appearance": "比旁边红衣者略高，上衣、长裤均为深色。"
      },
      {
        "anchor": "右侧近处，停放的车与墙面之间",
        "appearance": "独自一人的深色身影，上身近黑，长裤偏蓝黑。"
      },
      {
        "anchor": "右侧中段路口，圆形路牌后方",
        "appearance": "几名行人以暗色衣着为主，靠墙一侧有浅色及鲜红色块。"
      },
      {
        "anchor": "货车左右及更远的街道两边",
        "appearance": "分散的小人影，衣着有深灰、褐色和浅米色，面部不清晰。"
      }
    ]
  }
}
base = Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
master = bpy.context.scene
master.name = '00 | The drumbeat • edit'
bpy.context.preferences.filepaths.save_version = 0
bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
rng = Random(125)
I = Matrix.Identity(3)
X,Y,Z=V((1,0,0)),V((0,1,0)),V((0,0,1))
def rx(a): return Matrix.Rotation(a,3,'X')
def ry(a): return Matrix.Rotation(a,3,'Y')
def rz(a): return Matrix.Rotation(a,3,'Z')
def sat(x):return min(1.,max(0.,x))
def smooth(x):
    u=sat(x)
    return u*u*(3-2*u)
def sample(t, keys):
    """Cubic Hermite interpolation of position and pose measurements."""
    if t<=keys[0][0]:return keys[0][1:]
    if t>=keys[-1][0]:return keys[-1][1:]
    for j in range(1,len(keys)):
        if t<=keys[j][0]:break
    a,b,c,d=keys[max(j-2,0)],keys[j-1],keys[j],keys[min(j+1,len(keys)-1)]
    dur=c[0]-b[0]
    u=(t-b[0])/dur
    return tuple(B+(C-B)*smooth(u)+u*(1-u)*dur*((1-u)*(C-A)/(c[0]-a[0])-u*(D-B)/(d[0]-b[0])) for A,B,C,D in zip(a[1:],b[1:],c[1:],d[1:]))
def key(o,attr,t):o.keyframe_insert(data_path=attr,frame=t)
def config(s,a,b,sky):
    s.render.engine='BLENDER_WORKBENCH'
    s.render.resolution_x=1280
    s.render.resolution_y=548
    s.render.resolution_percentage=100
    s.render.fps=24
    s.frame_start=a
    s.frame_end=b
    s.view_settings.view_transform='Standard'
    s.world=bpy.data.worlds.new(s.name+' | horizon')
    s.world.color=sky
    s.display.render_aa='5'
    v=s.display.shading
    v.light='STUDIO'
    v.studio_light='paint.sl'
    v.color_type='MATERIAL'
    v.show_shadows=False
    v.shadow_intensity=.27
    s.display.light_direction=(-.66,.378,-.73)
    v.show_specular_highlight=False
    v.show_cavity=True
    v.cavity_type='BOTH'
    v.cavity_ridge_factor=.6
    v.cavity_valley_factor=1.2
    v.curvature_ridge_factor=.55
    v.curvature_valley_factor=.78
    v.show_object_outline=False
    s.display.matcap_ssao_distance=.14
    s.display.matcap_ssao_samples=8
    s.display.matcap_ssao_attenuation=1.5
    v.background_type='WORLD'
def setup(name,a,b,sky=(.87,.9,.96)):
    global sc
    sc=bpy.data.scenes.new(name)
    config(sc,a,b,sky)
    return sc
def obj(name,data=None,par=None):
    o=bpy.data.objects.new(name,data)
    sc.collection.objects.link(o)
    if par is not None:o.parent=par
    return o
def cam(name,F,pos,pitch=0.0):
    c=obj(name,bpy.data.cameras.new(name))
    c.data.sensor_fit='HORIZONTAL'
    c.data.sensor_width=36
    c.data.lens=36*F/1280
    c.data.clip_start=.024
    c.data.clip_end=1800
    c.location=pos
    c.rotation_euler=(pi/2-pitch,0,0)
    sc.camera=c
    return c
def clay(name,hexcolor):
    m=bpy.data.materials.new(name)
    m.diffuse_color=tuple((int(hexcolor[k:k+2],16)/255.)**2.2 for k in [0,2,4])+(1.,)
    m.roughness=1
    return m
ivory=clay('Ivory','EBE7DA')
porc=clay('Chalk','F9F8F1')
stone=clay('Putty','CFCCC3')
sand=clay('Paving','DAD3C5')
linen=clay('Sand','D1C0A6')
wood=clay('Beech','BC9D7C')
darkwood=clay('Walnut','947962')
earth=clay('Bisque','BE937D')
silver=clay('Pewter','A5AFB3')
gray=clay('Smoke','848F98')
slate=clay('Slate','606F7A')
hole=clay('Recess','454F59')
deep=clay('Deep shade','343C47')
glaze=clay('Water glass','ACD8E4')
glaze2=clay('Foot & lip','E0F2F1')
red=clay('Elder • persimmon','E39A75')
mark1=clay('Elder • front plane','F7C09D')
blue=clay('Child • jade','61A9BC')
mark2=clay('Child • front plane','A5D5DC')
ochre=clay('Lion • ochre','D5AD67')
rust=clay('Lion • red clay','B86950')
jade=clay('Lion • green bands','7FA598')

# Batched disconnected solids keep the hundreds of small background parts economical.
class Mesh:
    def __init__(self):
        self.v=[];self.f=[];self.idx=[];self.mats=[];self.sf=[]
    def put(self,verts,faces,m,sm=False):
        k=len(self.v)
        self.v.extend(verts)
        self.f.extend(tuple(k+i for i in face) for face in faces)
        if m not in self.mats:self.mats.append(m)
        self.idx.extend([self.mats.index(m)]*len(faces))
        self.sf.extend([sm]*len(faces))
    def box(self,p,size,m,r=I):
        x,y,z=(v*.5 for v in size);p=V(p)
        self.put([p+r@V((i*x,j*y,k*z)) for k in (-1,1) for i,j in ((-1,-1),(1,-1),(1,1),(-1,1))],
                 [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],m)
    def beam(self,a,b,w,h,m):
        a,b=V(a),V(b)
        self.box((a+b)/2,(w,h,(b-a).length),m,(b-a).to_track_quat('Z','Y').to_matrix())
    def rings(self,rows,m,sm=True,caps=True):
        n=len(rows[0]);h=len(rows)
        faces=[(j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i) for j in range(h-1) for i in range(n)]
        if caps:faces+=[tuple(reversed(range(n))),tuple(range((h-1)*n,h*n))]
        self.put([a for row in rows for a in row],faces,m,sm)
        if caps:self.sf[-2:]=[False,False]
    def lathe(self,p,profile,m,n=20,r=I,sm=True,caps=True):
        p=V(p)
        circle=[(cos(2*pi*i/n),sin(2*pi*i/n)) for i in range(n)]
        self.rings([[p+r@V((a*row[1],b*row[-1],row[0])) for a,b in circle] for row in profile],m,sm,caps)
    def tube(self,a,b,r,m,n=12):
        a,b=V(a),V(b)
        self.lathe(a,[(0,r),((b-a).length,r)],m,n,Z.rotation_difference(b-a).to_matrix())
    def ball(self,p,size,m,n=16,r=I):
        a,b,c=size
        polar=[-1.561+3.122*j/(n//2) for j in range(n//2+1)]
        self.lathe(p,[(c*sin(t),a*cos(t),b*cos(t)) for t in polar],m,n,r)
    def torus(self,p,R,d,m,n=26,k=8,r=I):
        self.lathe(p,[(d*sin(2*pi*i/k),R+d*cos(2*pi*i/k)) for i in range(k+1)],m,n,r,True,False)
    def make(self,name,par=None,bevel=0):
        mesh=bpy.data.meshes.new(name)
        mesh.from_pydata(self.v,[],self.f)
        for m in self.mats:mesh.materials.append(m)
        mesh.polygons.foreach_set('material_index',self.idx)
        mesh.polygons.foreach_set('use_smooth',self.sf)
        mesh.update()
        o=obj(name,mesh,par)
        if bevel:
            b=o.modifiers.new('Soft edges','BEVEL')
            b.width=bevel;b.segments=2;b.harden_normals=True
            o.modifiers.new('Normals','WEIGHTED_NORMAL')
        return o

def pose(o,t,pos,rot=None,scale=None):
    o.location=pos
    key(o,'location',t)
    if rot is not None:
        q=rot.to_quaternion() if isinstance(rot,Matrix) else rot
        o.rotation_mode='QUATERNION'
        if q.dot(o.rotation_quaternion)<0:q.negate()
        o.rotation_quaternion=q;key(o,'rotation_quaternion',t)
    if scale is not None:o.scale=scale;key(o,'scale',t)
def join(o,t,a,b,rad1,rad2=None):
    a=V(a);b=V(b)
    pose(o,t,a,Z.rotation_difference(b-a),(rad1,rad1 if rad2 is None else rad2,(b-a).length))

def headmesh(m,cue,dims,n=36):
    # A truncated ellipsoid, with one continuous inset planar facet for orientation.
    a,b,c=dims
    mesh=Mesh()
    rings=[]
    for j in range(n//2+1):
        t=.014+(2.57-.014)*j/(n//2)
        rings.append([V((a*sin(t)*cos(w),b*cos(t),-c*sin(t)*sin(w))) for w in [2*pi*i/n for i in range(n)]])
    mesh.rings(rings[::-1],m)
    mesh.idx[-2]=1
    mesh.mats.append(cue)
    return mesh
def profile(name,m,section,n=22):
    a=Mesh()
    a.lathe((0,0,0),section,m,n)
    return a.make(name)
def oval(name,m,r,n=18):
    a=Mesh();a.ball((0,0,0),r,m,n)
    return a.make(name)
def arm(name,m):
    return (profile(name+'.humerus',m,[(0,.78),(.12,1),(.34,.98),(.78,.77),(.96,.69),(1,.67)]),
            profile(name+'.radius',m,[(0,.8),(.13,.99),(.28,1),(.68,.79),(.91,.66),(1,.63)]),
            oval(name+'.shoulder',m,(1,1,1)),oval(name+'.elbow',m,(1,1,1)),oval(name+'.wrist',m,(1,1,1)))
def hinge(parts,t,S,E,W,r):
    u,f,p,q,w=parts
    join(u,t,S,E,r)
    join(f,t,E,W,r*.81)
    for ob,h,k in [(p,S,1.01),(q,E,.73),(w,W,.525)]:pose(ob,t,h,None,[r*k]*3)
def elbow(a,b,pole,u=.277,v=.241):
    D=b-a;L=max(.001,D.length);D.normalize()
    d=min(L*.99,(L*L+u*u-v*v)/(2*L))
    axis=pole-D*pole.dot(D);axis.normalize()
    return a+D*d+axis*sqrt(max(.00025,u*u-d*d))
def body(name,m):
    chest=profile(name+' | chest',m,[(0,.76,.80),(.13,.79,.88),(.48,.94,1),(.7,1,1),(.87,1,.94),(.96,.88,.82),(1.05,.62,.64),(1.09,.29,.33)],32)
    waist=profile(name+' | abdomen',m,[(-.05,.77,.8),(.1,.97,.96),(.48,1,1),(.93,.91,.92),(1,.8,.8)])
    hip=oval(name+' | pelvis',m,(1.,1.,1.),26)
    neck=profile(name+' | neck',m,[(-.1,1.2),(.24,1),(.6,.95),(1,1)])
    return chest,waist,hip,neck
def core(parts,t,h,s,n,yaw,scale):
    top,mid,hip,neck=parts
    side=rz(yaw)@X
    spine=(s-h).normalized()
    front=side.cross(spine).normalized()
    side=spine.cross(front)
    rot=Matrix([side,-front,spine]).transposed()
    l=(s-h).length
    pose(top,t,h.lerp(s,.295),rot,(.155*scale,.111*scale,.747*l))
    pose(mid,t,h.lerp(s,.016),rot,(.13*scale,.097*scale,.365*l))
    pose(hip,t,h,rz(yaw*.53),(.154*scale,.108*scale,.114*scale))
    join(neck,t,s,n,.056*scale)
    return side
def legs(name,m):
    return [(profile(name+suffix+' Thigh',m,[(0,.95),(.18,1),(.78,.8),(1,.65)]),
             profile(name+suffix+' Shin',m,[(0,.82),(.24,1),(.78,.59),(1,.55)]),
             oval(name+suffix+' Knee',m,(1,1,1)),oval(name+suffix+' Ankle',m,(1,1,1)),
             oval(name+suffix+' Foot',m,(1,1,1))) for suffix in [' R',' L']]
def flex_leg(parts,t,h,k,a,foot,scale):
    u,l,j,b,d=parts
    join(u,t,h,k,.086*scale,.095*scale)
    join(l,t,k,a,.061*scale)
    pose(j,t,k,None,[.061*scale]*3);pose(b,t,a,None,[.039*scale]*3)
    pose(d,t,foot,rz(.11),(.051*scale,.113*scale,.041*scale))

# 01. Outside the shop. The camera lowers its gaze during the descent.
shop=setup('01 | Doorstep',1,151)
F=1920
theta=atan(310/F)
shopcam=cam('Doorstep | 54 mm',F,(0,0,1.4),theta)
tilt=[(1,60),(9,53),(15,47),(21,38),(30,25),(39,12),(49,4),(55,0),(65,-9),(74,-16),(86,-24),(96,-28),(115,-30),(151,-32)]
def back(u,v,y):
    # Pixel on a ray in the central calibrated (frame 55) camera at a stated depth.
    r=(v-274)/F
    d=y/(cos(theta)-r*sin(theta))
    return V(((u-640)*d/F,y,1.4-d*(sin(theta)+r*cos(theta))))
def world(t,u,v,y):return back(u,v-sample(t,tilt)[0],y)
def grip():
    a=Mesh()
    # Double walled tumbler with a heavy foot, and recessed liquid surface.
    a.lathe((0,0,0),[(-.051,.027),(-.049,.029),(-.043,.029),(.042,.0335),(.05,.034),(.051,.033),(.051,.031),(.047,.0308),(-.041,.026),(-.042,.024)],glaze,40)
    a.torus((0,0,.050),.0328,.0018,glaze2,40)
    a.torus((0,0,-.047),.028,.002,glaze2,40)
    a.lathe((0,0,0),[(.016,.026),(.017,.030)],slate,40)
    a.torus((0,0,.017),.0325,.0011,glaze2,40)
    a.lathe((0,0,0),[(-.049,.0288),(-.043,.0297)],glaze2,40)
    return a.make('Tumbler | rolled rim, bowl, water and foot')
cup=grip()
def digit_mesh(mesh,pts,r,m):
    for j,(a,b) in enumerate(zip(pts,pts[1:])):
        mesh.tube(a,b,r*(1-j*.06),m,12)
        mesh.ball(a,(r*(1-j*.06),)*3,m,12)
    mesh.ball(pts[-1],(r*.84,)*3,m,12)
a=Mesh()
a.ball((-.067,.001,0),(.049,.024,.039),red,22,rz(-.42))
a.ball((-.053,.008,.01),(.027,.03,.028),red,18)
for i in range(4):
    z=.025-.0167*i
    pts=[(-.057,-.014,z+.005),(-.035,-.022,z+.002)]
    for ang in (215,247,272,294-abs(i-1)*9):
        pts.append(((.0408-i*.00054)*cos(rad(ang)),(.0408-i*.00054)*sin(rad(ang)),z-.00015*(ang-216)))
    digit_mesh(a,pts,.0092-.00044*i,red)
digit_mesh(a,[(-.071,.013,.013),(-.050,.031,.024),(-.023,.040,.029),(.006,.042,.025)],.012,red)
cuphand=a.make('Elder | right palm and wrapped fingers',cup)
boy=body('Child',blue)
woman=body('Elder',red)
bh=headmesh(blue,mark2,(.093,.102,.115),44).make('Child | head')
wh=headmesh(red,mark1,(.093,.105,.122),44).make('Elder | head')
barms=[arm('Child '+c,blue) for c in ('R','L')]
warms=[arm('Elder '+c,red) for c in ('R','L')]
blegs=legs('Child',blue);wlegs=legs('Elder',red)
bhands=[oval('Child | resting palm '+c,blue,(.033,.021,.063)) for c in ('R','L')]
pad=oval('Elder | left palm',red,(.052,.04,.019),24)
fingers=[]
for j in range(5):
    fingers.append([profile('Elder | digit %d.%d'%(j,i),red,[(-.23,.15),(-.18,.70),(-.1,.94),(.05,1),(.87,.95),(1,.78),(1.22,.15)],12) for i in range(3)])
def touch(t,skull):
    # Fingertips travel along successive tangents of the crown. The wrist arcs out
    # past the temple before pronation and flexion over the near knee.
    ang,dy=sample(t,[(1,-.42,-.025),(11,-.48,-.024),(20,-.43,-.020),(26,-.43,-.017),(32,-.50,-.009),(35,-.65,.004),(37,-.87,.011),(39,-1.19,.013),(41,-1.42,.010)])
    center=skull+V(((.114+.0033*smooth((t-36)/3))*sin(ang),dy,.1316*cos(ang)))
    az=-.15
    rot=rz(az)@ry(ang)
    wrist=center-rot@V((.045,0,.004))
    bend=1.
    if t>41:
        # The thumb clears the side of the head on 42–43.
        wuv=[(42,496,351,2.96,-.60,-.94,1.),(43,513,355,2.92,-1.0,-.64,.75),
             (45,505,365,2.872,-1.34,-.35,.62),(47,486,379,2.84,-1.47,.02,.78),
             (49,472,402,2.824,-1.68,.23,.63),(52,467,447,2.82,-1.98,.53,.38),
             (55,459,487,2.825,-1.92,.8,.26),(58,458,507,2.826,-1.81,.94,.29),
             (65,456,505,2.827,-1.83,.96,.32),(80,455,492,2.816,-1.82,.94,.36),
             (94,454,488,2.82,-1.80,.91,.33),(111,454,490,2.82,-1.84,.93,.35),(151,452,488,2.82,-1.84,.93,.35)]
        u,v,y,az,ang,bend=sample(t,wuv)
        mix=smooth((t-41)/2.)
        wrist=wrist.lerp(world(t,u,v,y),mix)
        rot=rot.to_quaternion().slerp((rz(az)@ry(ang)).to_quaternion(),mix).to_matrix()
        center=wrist+rot@V((.045,0,.004))
    pose(pad,t,center,rot)
    for j,bones in enumerate(fingers):
        thumb=j==4
        p=center+rot@V((.002 if thumb else .037,-.028 if thumb else (j-1.5)*.0185,.0))
        if thumb:
            links=[(.035,-1.05,.34),(.030,-.76,.83),(.024,-.42,1.02)]
        else:
            length=[.98,1.,.94,.81][j]
            links=[(.033*length,.05*(j-1.4),.53),(.026*length,.053*(j-1.4),.86),(.020*length,.062*(j-1.4),1.11)]
        for i,(l,spread,flex) in enumerate(links):
            q=p+rot@rz(spread)@ry(flex*bend+.07*(1-bend)*i)@V((l,0,0))
            join(bones[i],t,p,q,(.011 if thumb else .0094-.00037*j)*(1-.078*i));p=q
    return wrist
# x,y image centres, depth, head yaw, downward nod, head roll
elder_head=[
 (1,454,108,2.875,52,33,-6),(7,450,127,2.888,53,31,-5),(13,446,148,2.896,54,28,-5),
 (18,438,164,2.903,54,27,-4),(23,427,181,2.935,52,26,-3),(28,414,192,2.957,51,23,-3),
 (33,395,203,2.977,55,17,-2),(37,377,207,2.998,59,11,-1),(41,361,212,3.02,63,8,0),
 (47,343,219,3.038,65,9,2),(52,331,227,3.049,66,10,2),(56,328,228,3.049,68,9,1),
 (62,330,222,3.046,68,6,0),(67,332,218,3.045,67,7,0),(73,331,218,3.043,63,11,1),
 (80,329,212,3.035,62,10,3),(86,328,211,3.034,63,9,1),(93,330,205,3.044,67,6,0),
 (98,332,204,3.048,66,5,0),(108,333,199,3.05,63,7,-1),(120,331,198,3.046,62,9,0),
 (136,330,199,3.038,65,7,0),(151,330,199,3.038,65,7,0)]
elder_spine=[
 (1,384,198,3.07,343,481,3.30,27),(10,381,219,3.078,337,508,3.30,26),
 (18,375,251,3.099,330,535,3.298,27),(25,369,274,3.114,328,557,3.29,28),
 (33,361,303,3.125,323,575,3.27,28),(40,346,320,3.148,317,585,3.254,27),
 (47,333,336,3.16,315,590,3.25,24),(53,325,344,3.156,313,594,3.243,23),
 (57,323,344,3.155,313,593,3.242,22),(68,323,334,3.15,313,583,3.242,21),
 (81,324,327,3.15,313,572,3.24,20),(95,326,318,3.15,313,566,3.24,21),
 (108,327,312,3.155,313,564,3.24,22),(130,326,313,3.156,313,563,3.24,22),(151,326,312,3.156,313,562,3.24,22)]
water_path=[
 (1,388,355,2.595,3),(8,390,375,2.602,2),(14,394,389,2.613,2),(20,399,411,2.627,3),
 (25,406,429,2.633,4),(29,405,443,2.638,4),(35,403,455,2.646,2),(40,393,457,2.653,2),
 (46,383,460,2.663,2),(51,381,470,2.668,3),(55,377,473,2.673,3),(60,376,480,2.676,4),
 (66,368,478,2.683,3),(74,367,477,2.687,2),(80,371,475,2.689,3),(87,372,472,2.684,2),
 (93,374,471,2.682,3),(99,377,465,2.68,1),(108,380,457,2.677,2),(117,374,453,2.679,3),
 (128,371,458,2.682,2),(151,369,457,2.682,2)]
child_head=[
 (1,635,375,-18,-3,1),(10,636,365,-19,-4,1),(16,635,356,-20,-4,0),
 (21,636,350,-21,2,2),(25,636,345,-22,3,1),(33,638,333,-25,1,1),
 (41,639,322,-34,-2,2),(48,640,317,-36,-2,2),(57,639,311,-35,-1,2),
 (64,639,304,-37,-2,1),(70,639,298,-37,-3,1),(75,638,293,-41,-4,0),
 (80,635,290,-47,-5,0),(88,632,287,-53,-6,-1),(96,630,283,-58,-8,-2),
 (105,628,282,-61,-8,-2),(115,628,281,-62,-9,-3),(125,629,281,-61,-8,-2),(151,628,279,-60,-9,-2)]
for t in range(1,152):
    delta=sample(t,tilt)[0]
    shopcam.rotation_euler.x=pi/2-theta+atan(delta/F)
    key(shopcam,'rotation_euler',t)
    u,v,ya,no,ro=sample(t,child_head)
    b=world(t,u,v,2.987-.006*sin(.072*t));br=rz(rad(ya))@rx(rad(no))@ry(rad(ro))
    pose(bh,t,b,br)
    ph=V((-.019,3.11,.302))
    ps=back(630-3*smooth((t-60)/27),406+1.8*sin(t*.064),3.063)
    side=core(boy,t,ph,ps,b-br@Z*.047,rad(-6-6*smooth((t-57)/35)),.784)
    for i,k in enumerate((-1,1)):
        A=ps+side*(.121*k)
        B=back(628+k*101,555+1.8*sin(.07*t),3.008)
        C=back(621+k*81,630,2.835)
        hinge(barms[i],t,A,B,C,.0415)
        pose(bhands[i],t,C+V((-.014*k,-.044,-.018)),rx(-1.24)@ry(.16*k))
        flex_leg(blegs[i],t,ph+V((.066*k,0,0)),V((-.014+.10*k,2.817,.291)),V((-.01+.105*k,2.70,.059)),V((-.01+.105*k,2.648,.034)),.78)
    u,v,d,ya,no,ro=sample(t,elder_head)
    H=world(t,u,v,d);rot=rz(rad(ya))@rx(rad(no))@ry(rad(ro))
    pose(wh,t,H,rot)
    u,v,d,hu,hv,hd,yaw=sample(t,elder_spine)
    S=world(t,u,v,d);P=world(t,hu,hv,hd)
    side=core(woman,t,P,S,H-rot@Z*.06,rad(yaw),1.04)
    for i,k in enumerate((-1,1)):
        K=V((-.405+.113*k,2.858+.029*k,.44-.015*smooth((54-t)/46)))
        A=V((-.39+.125*k,2.80+.042*k,.079))
        flex_leg(wlegs[i],t,P+V((.087*k,.02*k,.007)),K,A,A+V((.026,-.061,-.037)),1.026)
    u,v,d,p=sample(t,water_path)
    G=world(t,u,v,d)
    orient=ry(rad(p))@rz(.026*sin(t*.074))
    pose(cup,t,G,orient)
    wr=G+orient@V((-.106,.024,-.012))
    sr=S-side*.167
    er=elbow(sr,wr,V((-.75-.52*(1-smooth(t/44)),.12,-1)),.277,.24)
    hinge(warms[0],t,sr,er,wr,.060)
    wl=touch(t,b)
    sl=S+side*.167
    ease=smooth((t-40)/17)
    el=elbow(sl,wl,V((.23+.22*ease,.93-.73*ease,-.54-.46*ease)),.272,.24)
    # Route the elbow outside the child's shoulder during release.
    a,b0,c=sample(t,[(1,-.157,3.192,.937),(14,-.156,3.176,.89),(25,-.167,3.155,.80),(35,-.183,3.15,.773),(39,-.195,3.185,.764),(41,-.204,3.206,.76),(43,-.236,3.142,.765),(45,-.245,3.086,.739),(48,-.25,3.05,.667),(51,-.268,3.04,.612)])
    w=1-smooth((t-47)/6)
    el=el.lerp(V((a,b0,c)),w)
    hinge(warms[1],t,sl,el,wl,.059)

# 02. Shop opening, actual shelf recesses, stock, folding trestle and the lion head.
a=Mesh()
a.box((0,5,-.092),(20,18,.18),stone)
a.box((-.69,7.64,.106),(12,7.1,.212),sand,rz(.198))
a.box((-.69,7.62,.212),(12,7.08,.016),wood,rz(.198))
for i in range(13):
    a.box(((i-6)*.664,4.586+.133*(i-6),.222),(.675,1.27,.014),sand,rz(.198))
a.box((0,9,1.52),(12,.15,3.2),gray)
a.box((-2.68,5.09,1.5),(2.75,.65,3.1),stone)
a.box((-1.398,4.74,1.38),(.16,.08,2.48),linen)
a.box((-1.014,5.125,1.55),(.613,.082,2.7),slate)
for x in [-.7,-.868,-1.273]:a.box((x,4.972,1.498),(.065,.275,2.59),wood)
for x in [-.734,-.894]:a.box((x,4.821,1.498),(.017,.036,2.59),ivory)
a.box((-1.197,4.74,.789),(.298,.046,1.112),darkwood,rx(.145))
a.box((-1.204,4.702,.793),(.25,.022,1.069),linen,rx(.145))
a.box((-1.173,4.86,.243),(.267,.34,.028),wood)
a.box((.06,3.63,.104),(1.9,.516,.208),linen)
a.box((-.525,3.275,.118),(.43,.368,.236),wood)
a.box((-.018,3.177,.106),(.35,.27,.212),wood)
a.make('Doorsill | raised forecourt and seats',bevel=.004)

def jar(a,x,y,z,h,r,mat,lid,n=12):
    a.lathe((x,y,z),[(0,r*.90),(.02*h,r),(.72*h,r),(.78*h,r*.94),(.83*h,r*.53),(.93*h,r*.48)],mat,n)
    a.lathe((x,y,z),[(.93*h,r*.53),(h,r*.53)],lid,n)
shelf=Mesh()
for j in range(2):
    x=-.16+j*.10;y=5.296+j*.073;w=.81+.14*j
    h=1.096 if j==0 else .77
    if j==0:
        shelf.box((x,y+.32,.691),(w,.041,.776),gray)
        shelf.box((x-w/2,y+.15,.697),(.03,.334,.8),wood)
        shelf.box((x+w/2,y+.15,.697),(.03,.334,.8),wood)
    else:
        shelf.box((x+w/2,y+.17,.528),(.031,.334,.47),wood)
        shelf.box((x,y+.314,.544),(w,.04,.46),gray)
    shelf.box((x,y+.147,h-.015),(w+.012,.373,.03),ivory)
    shelf.box((x,y+.137,.298),(w,.345,.047),linen)
    for k in [-1,1]:shelf.box((x+k*w*.49,y,(h+.214)*.5),(.029,.045,h-.214),ivory)
    if j==0:shelf.box((x,y,.549),(w,.012,.01),silver)
# Display contents behind the light frame
for row in range(3):
    z=.33+row*.237
    shelf.box((-.148,5.431,z-.012),(.782,.26,.018),stone)
    for i in range(7):
        x=-.481+i*.106
        if i>=4:
            jar(shelf,x,5.392,z,.179+.025*(i%2),.036,glaze,slate)
        else:
            for h in range(rng.randint(1,3)):
                shelf.box((x,5.421,z+.026+h*.053),(.102,.166,.052),rng.choice([wood,linen,silver,earth]),rz(rng.uniform(-.08,.08)))
for i in range(3):
    shelf.box((-.032+i*.092,5.252,.99),(.087,.012,.137),porc)
    shelf.box((-.032+i*.092,5.244,1.003),(.074,.009,.083),[jade,rust,glaze][i])
    shelf.box((-.032+i*.092,5.238,1.003),(.045,.004,.055),ivory)
    shelf.box((-.032+i*.092,5.238,.944),(.06,.004,.008),slate)
shelf.make('Shop | stepped display case',bevel=.002)
a=Mesh()
for i in range(3):
    a.lathe((-.57+i*.112,5.34,1.096),[(0,.047),(.131,.05),(.135,.048)],(stone,wood,ivory)[i])
    a.tube((-.57+i*.112,5.34,1.231),(-.57+i*.112,5.34,1.246),.053,slate)
a.lathe((-.206,5.346,1.096),[(0,.075),(.158,.097),(.162,.091),(.022,.074)],wood)
a.box((.02,5.367,1.128),(.19,.163,.064),earth)
for i in range(27):
    p=V((-.207,5.348,1.142))
    q=p+V((rng.uniform(-.115,.115),rng.uniform(-.081,.081),rng.uniform(.163,.233)))
    a.tube(p,q,.0035,darkwood,6);a.ball(q,(.013,.013,.016),rng.choice([rust,ivory,ochre,earth]),8)
for i in range(10):
    x=rng.uniform(-.046,.096)
    a.box((x,5.321+i*.012,1.168),(.033,.021,.139),rng.choice([stone,wood,ivory,gray]),ry(rng.uniform(-.4,.4)))
a.make('Counter | holders and sweets')
# Stock bays, dark interiors kept readable
a=Mesh()
for j in range(2):
    c=V((.734+j*1.06,6.949-j*.52,.22));R=rz(-.45)
    def L(x,y,z):return c+R@V((x,y,z))
    a.box(L(0,.139,.895),(1.16,.074,1.79),slate,R)
    for k in [-1,1]:a.box(L(.573*k,0,.897),(.03,.34,1.8),darkwood,R)
    for k in range(6):
        h=.035+k*.285
        a.box(L(0,0,h),(1.157,.346,.035),darkwood,R)
        a.box(L(0,-.17,h+.019),(1.157,.026,.043),wood,R)
        for i in range(13):
            x,y,z=L(-.519+i*.086,-.059,h+.019)
            if k in [0,1,2]:
                jar(a,x,y,z,.214+.028*(i%2),.039,rng.choice([silver,gray,slate,darkwood]),rng.choice([rust,wood,slate]),8)
            else:
                a.box((x,y,z+.107),(.071,.128,.207),rng.choice([gray,wood,earth,darkwood,slate]),R@rx(-.23))
a.box((1.946,5.715,.983),(.52,.59,1.526),silver)
a.box((1.941,5.41,1.057),(.487,.035,1.29),slate)
for k in range(5):
    a.box((1.943,5.37,.438+k*.228),(.502,.149,.014),ivory)
    for i in range(6):jar(a,1.745+i*.08,5.37,.45+k*.228,.191,.035,stone,gray)
a.make('Shop | three bays of sundries')
# Cross leg table
a=Mesh()
R=rz(.412)
T=V((.047,4.724,.229))
def table(x,y,z):return T+R@V((x,y,z))
a.box(table(0,0,.58),(.645,.571,.024),wood,R)
a.box(table(0,0,.553),(.58,.516,.031),darkwood,R)
for k in (-1,1):
    for i in (-1,1):a.beam(table(i*.245,k*.188+i*.016,0),table(-i*.215,k*.188+i*.016,.551),.029,.032,wood)
    a.box(table(0,k*.19,.099),(.388,.035,.046),wood,R)
    a.tube(table(0,k*.155,.291),table(0,k*.225,.291),.017,slate)
a.box(table(.114,-.031,.61),(.254,.148,.036),ivory,R)
a.box(table(.134,-.035,.635),(.175,.124,.019),porc,R@rz(.16))
a.make('Shop | trestle table',bevel=.003)
a=Mesh()
a.lathe(table(-.104,-.078,.593),[(0,.054),(.009,.058),(.015,.055),(.022,.073),(.035,.09),(.071,.105),(.087,.107),(.089,.101),(.074,.099),(.045,.084),(.027,.057),(.025,.012)],porc,36)
a.make('Shop | bowl')
a=Mesh();R=rz(.47);T=V((.837,4.815,.229))
for k in (-1,1):
    for j in (-1,1):a.box(table(k*.12,j*.076,.103),(.031,.034,.206),darkwood,R)
    a.box(table(0,k*.076,.179),(.238,.023,.038),wood,R)
    a.box(table(k*.12,0,.067),(.025,.149,.026),darkwood,R)
a.box(table(0,0,.074),(.234,.022,.023),wood,R)
for k in range(-1,2):a.box(table(0,k*.072,.212),(.308,.071,.019),wood if k else linen,R)
a.make('Shop | low slatted stool',bevel=.0035)
a=Mesh()
for i in range(30):
    p=V((rng.uniform(.44,.77),3.9,.012))
    a.ball(p,(.025,.018,.01),stone,8)
    a.ball(p+V((0,0,.077)),(.011,.008,.09),rng.choice([jade,linen,wood]),8,ry(rng.uniform(-.94,.94)))
a.make('Gutter | tufts')
# The cropped lion head is a separate, supported hollow festival prop.
a=Mesh()
a.lathe((0,0,0),[(.022,.19,.165),(.056,.207,.182),(.18,.209,.179),(.261,.17,.146),(.315,.101,.094),(.323,.058,.056),(.302,.063,.06),(.28,.103,.095),(.25,.154,.126),(.178,.194,.161),(.038,.179,.145),(.022,.19,.165)],ochre,44,caps=False)
a.lathe((0,0,.304),[(0,.085),(.016,.072),(.038,.054),(.063,.044),(.084,.032),(.108,.01)],jade,36)
for h,r,m in [(.313,.077,rust),(.326,.065,ivory),(.341,.055,ochre),(.356,.046,ivory),(.365,.04,rust)]:
    a.torus((0,0,h),r,.0058,m,32)
a.ball((0,-.004,.384),(.037,.037,.04),ivory,32)
a.torus((0,-.028,.387),.022,.006,slate,30,r=rx(1.3))
a.ball((0,-.039,.381),(.012,.006,.011),deep)
a.torus((0,-.029,.398),.017,.0058,deep,32,r=rx(.88))
for k in [-1,1]:
    a.ball((k*.157,.008,.276),(.064,.046,.074),rust,22,ry(k*.53))
    a.ball((k*.144,-.019,.275),(.049,.034,.059),ochre,20,ry(k*.53))
    for j in range(12):
        u=j*.198-.5
        p=(k*(.143+.047*sin(u)),-.099+.009*sin(u),.276+.067*cos(u))
        a.ball(p,(.038,.035,.035),ivory if j%2 else porc,16)
    a.torus((k*.101,-.148,.227),.055,.014,ivory,28,r=rx(1.32))
    a.ball((k*.101,-.145,.221),(.051,.045,.052),gray)
    for j in range(6):
        u=j*pi/6
        a.ball((k*.083*sin(u),-.083*cos(u),.303),(.013,.013,.01),rust,10)
a.ball((0,-.118,.267),(.046,.018,.045),porc)
a.torus((0,-.131,.267),.031,.005,wood,28,r=rx(.97))
a.make('Lion head | curled crown, ears, arched trim').location=(.231,2.522,.31)
a=Mesh()
a.box((.235,2.522,.16),(.395,.32,.32),wood)
a.make('Lion head | wooden support',bevel=.008)

# 03. Old street. Camera speed measured from roof corners and the two traffic signs.
town=setup('02 | High street',67,240,(.90,.924,.956))
town.display.matcap_ssao_distance=.54
town.display.shading.cavity_valley_factor=.87
town.display.shading.curvature_ridge_factor=.37
roadcam=cam('Old street | retreat',910,(0,0,8.60),atan(120/910))
roadcam.data.shift_x=4/1280
travel=[(67,-24.1),(85,-20.7),(105,-15.9),(125,-10.9),(145,-5.62),(165,0),(185,5.8),(205,11.7),(225,17.9),(240,22.4)]
for t in range(67,241):
    s=sample(t,travel)[0]
    roadcam.location=(-.033*s,-s,8.60)
    key(roadcam,'location',t)
ash=clay('Pitched roof • ash','939599')
tile=clay('Pitched roof • clay','A69F99')
pearl=clay('Pitched roof • grey','B8B9B9')
asphalt=clay('Roadway','ABAAAB')
curb=clay('Kerb','D0CCC4')
dusk=clay('Blue distance','CCD5E0')
mist=clay('High mist','E1E5E8')
mist2=clay('Foothills','BABFC4')
farroof=clay('Distant rooftops','BEC3C8')
tree1=clay('Sage','9DAE9E')
tree2=clay('Olive','8D9B86')
tree3=clay('Laurel','B3BEAC')
def ridge(a,y,controls,m,noise):
    zs=[]
    for u in range(-300,1611,6):
        v=sample(u,controls)[0]+noise*(rng.random()-.5)
        zs.append(((u-636)*y/910,y+0*rng.uniform(-4,4),8.6+(154-v)*y/930))
    for p,q in zip(zs,zs[1:]):
        a.put([p,(p[0],y,-10),(q[0],y,-10),q],[(0,1,2,3)],m)
a=Mesh()
ridge(a,1150,[(-300,105),(90,74),(200,86),(295,81),(422,103),(600,78),(714,67),(825,72),(895,62),(1015,83),(1170,90),(1320,107),(1580,48)],mist,1.8)
ridge(a,850,[(-300,90),(149,84),(288,116),(414,91),(492,77),(547,65),(597,74),(655,66),(709,46),(751,51),(789,64),(817,56),(862,69),(941,93),(999,80),(1076,104),(1195,130),(1304,117),(1545,89)],dusk,2.9)
ridge(a,452,[(-300,89),(145,95),(430,114),(640,154),(899,132),(1113,134),(1302,114),(1620,68)],mist2,5)
a.make('Horizon | three folded ridges')
def tree(a,x,y,z,size,slim=1):
    a.tube((x,y,z),(x,y,z+.66*size),size*.042,darkwood,8)
    if slim<.5:
        a.ball((x,y,z+.61*size),(.10*size,.09*size,.515*size),tree2,12)
        return
    for i in range(8):
        a.ball((x+size*rng.uniform(-.241,.241),y+size*rng.uniform(-.19,.19),z+size*rng.uniform(.56,.86)),
               (size*rng.uniform(.175,.298),size*.26,size*rng.uniform(.169,.31)),rng.choice([tree1,tree2,tree3]),8)
a=Mesh();a.box((0,45,-.12),(420,200,.23),asphalt)
def paving(side,points):
    for (x,y),(xx,yy) in zip(points,points[1:]):
        far=side*14
        p=[(x,y,.114),(xx,yy,.114),(far,yy,.114),(far,y,.114)]
        a.put(p+[(x,y,0),(xx,yy,0)],[((0,1,2,3) if side<0 else (3,2,1,0)),(0,1,5,4) if side>0 else (4,5,1,0)],curb)
        a.beam((x,y,.08),(xx,yy,.08),.113,.138,stone)
paving(-1,[(-4.57,-31),(-4.57,12),(-4.42,17),(-3.9,21.1),(-3.56,24.6),(-2.55,29.4),(-1.98,32),(-1.98,41),(-2.9,54),(-2.9,100)])
paving(1,[(4.21,-28),(4.26,1),(4.69,7),(5.14,13),(5.11,17),(5.51,18.2),(5.96,18.83),(7.3,19),(10.4,19.1)])
paving(1,[(10.4,24.63),(7.12,24.64),(6.13,24.94),(5.52,25.6),(4.9,26.81),(4.53,30.4),(4.45,40),(4.35,62),(4.11,100)])
for t in range(-8,40):
    y=t*2.22
    x=.32+.65*smooth((y-13)*.062)
    a.box((x,y,0),(.067,1.12,.008),ivory)
    if t%3!=0 and y<14:
        for k in (-1,1):a.box((x+1.965*k,y,0),(.046,1.43,.008),sand)
for i in range(9):a.box((-2.92+i*.817,18.3,.004),(.416,1.22,.012),porc,rz(-.018))
for y in [9.56,22.91,31.48]:
    for i in range(7):a.box((-.58+(i-2)*1.042,y,.003),(.681,.074,.01),ivory)
    a.box((-1.13,y,.018),(.644,.64,.032),gray)
    for k in (-1,1):a.box((.69+k*2.388,y-1.122,.005),(.055,1.436,.015),ivory)
for x,y in [(-.434,24.82),(2.274,24.128)]:
    a.box((x,y,.002),(.097,1.248,.009),ivory)
    a.box((x+.305,y-.57,.002),(.634,.101,.009),ivory)
    for j in [-1,1]:a.beam((x+.665,y-.57,.006),(x+.42,y-.57+.262*j,.006),.1,.016,ivory)
a.make('Street | intersection and marked lanes')
def eaves(a,middle,y0,y1,w,h,rise,m,detail):
    # Ridge along Y. Gable end, roof skins, fascia and alternating courses.
    length=y1-y0
    cy=(y0+y1)/2
    a.put([(middle+i*w/2,y,h+dz) for y in (y0,y1) for i,dz in [(-1,0),(1,0),(0,rise)]],
          [(0,1,2),(5,4,3),(0,2,5,3),(1,4,5,2)],m)
    a.tube((middle,y0-.235,h+rise+.085),(middle,y1+.235,h+rise+.085),.108,slate if detail else farroof,10)
    for sign in (-1,1):
        ang=atan(2*rise/w)
        R=ry(sign*ang)
        L=(w/2+.252)/cos(ang)
        p=V((middle,cy,h+rise))
        roofm=(ash if sign<0 else tile) if detail>0 else farroof
        a.box(p+R@V((sign*L/2,0,-.041)),(L,length+.304,.136),roofm,R)
        if detail:
            a.box(p+R@V((sign*(L-.055),0,-.108)),(.16,length+.366,.196),slate,R)
            for yy in (-1,1):
                a.box(p+R@V((sign*L/2,yy*(length*.5+.165),-.008)),(L,.144,.162),gray,R)
        if detail>=2:
            # Half round tile caps, running down the pitch, with lapped horizontal edges.
            count=int((length+.26)/.236)
            for j in range(count):
                yy=-(length+.26)*.5+(j+.5)*(length+.26)/count
                off=.004*rng.uniform(-1,1)
                A=p+R@V((0,yy,.029+off));B=p+R@V((sign*(L+.016),yy,.029+off))
                a.tube(A,B,.057,rng.choice([roofm,roofm,ash,pearl,tile]),7)
            for j in range(int(L/.296)):
                a.box(p+R@V((sign*(j+.85)*.296,0,.04)),(.046,length+.274,.037),rng.choice([gray,ash,silver]),R)
        elif detail==1:
            j=0
            while j<L-.27:
                j+=.374
                a.box(p+R@V((sign*j,0,.042)),(.061,length+.24,.05),ash,R)
def house(name,x,y0,y1,w,h,rise,m,detail=1,balcony=False,chimney=False):
    a=Mesh()
    side=-1 if x<0 else 1;d=y1-y0;cx=x+side*w*.5;cy=(y0+y1)/2
    a.box((cx+side*.074,cy,h*.5),(w-.149,d,h),m)
    eaves(a,cx,y0,y1,w,h,rise,m,detail)
    a.box((cx,y0-.017,.36),(w,.07,.58),stone)
    if chimney:
        px=cx-side*1.046;py=y0+d*.37
        a.box((px,py,h+rise+.084),(.635,.56,1.247),ivory)
        a.box((px,py,h+rise+.725),(.672,.606,.095),slate)
        for shift in [-.144,.119]:
            a.tube((px,py+shift,h+rise+.74),(px,py+shift,h+rise+.884),.096,gray)
    # Recessed bays on the street side. Each opening has a sill and a pair of reveals.
    n=max(2,round(d/2.76))
    span=d/n
    levels=2 if h>=4.68 else 1
    for j in range(n):
        y=y0+(j+.5)*span
        for lvl in range(levels):
            low=.12 if not lvl else h*.50
            high=h*.5 if not lvl and levels==2 else h
            door=(not lvl and j%3==1) or (lvl and balcony and (j==n-1 or x>0))
            w1=min(span*.68,(1.44 if door else 1.086))
            bot=low+(.092 if door else .511)
            top=min(high-(.396 if door else .552),bot+(2.36 if door else 1.508))
            def face(depth,u,z,wx,wy,wz,mat):a.box((x+side*depth,u,z),(wx,wy,wz),mat)
            for k in (-1,1):face(.073,y+k*(span+w1)/4,(low+high)/2,.156,(span-w1)/2,high-low,m)
            face(.073,y,(high+top)/2,.156,w1,high-top,m)
            face(.073,y,(bot+low)/2,.156,w1,bot-low,m)
            face(.12,y,(top+bot)/2,.047,w1,top-bot,slate if door else hole)
            for k in [-1,1]:face(.045,y+k*w1*.488,(top+bot)/2,.146,.054,top-bot,darkwood)
            face(.059,y,(top+bot)/2,.063,.048,top-bot,wood)
            face(-.014,y,bot,.228,w1+.117,.062,stone)
            if not door:face(.04,y,bot+(top-bot)*.54,.15,w1,.038,wood)
            if lvl and balcony and (j==n-1 or (x>0 and j==0)):
                face(-.303,y,bot-.102,.757,span-.05,.168,stone)
                face(-.637,y,bot+.778,.052,span-.069,.054,slate)
                face(-.637,y,bot+.61,.04,span-.063,.036,slate)
                for k in range(11):
                    face(-.636,y+(k-5)*(span-.095)/10,bot+.366,.033,.034,.808,slate)
                for k in [-1,1]:
                    face(-.325,y+k*(span-.068)/2,bot+.774,.665,.052,.06,slate)
                if x<0:
                    a.box((x-.42*side,y,top+.013),(.88,span*.694,.102),ochre,ry(-side*.29))
                    for j2 in range(3):a.box((x-side*.614,y+.28*j2,bot+.522),(.176,.309,.625),[rust,earth,wood][j2])
    a.box((x+side*.098,cy,.108),(.219,d,.21),stone)
    for yi in (y0+.116,y1-.16):
        a.tube((x-side*.078,yi,.105),(x-side*.078,yi,h-.398),.047,slate,8)
        a.tube((x-side*.078,yi,h-.398),(x-side*.24,yi,h-.18),.048,slate,8)
    # Secondary taller structures have a masonry window in the gable as well.
    if h>5.1 and not balcony:
        a.box((cx,y0-.024,h-1.026),(1.265,.081,1.347),slate)
        a.box((cx,y0-.072,h-1.026),(.097,.074,1.347),wood)
        a.box((cx,y0-.07,h-1.693),(1.533,.31,.144),stone)
    if levels==2:
        a.box((x-side*.022,cy,h*.5),(.16,d,.106),m)
    if detail==2 and not balcony:
        y=y0+d*.33
        a.beam((x,y,2.664),(x-side*.495,y,2.757),.034,.037,slate)
        a.lathe((x-side*.432,y,2.42),[(0,.051),(.232,.116),(.273,.114)],stone,6,sm=False)
        a.lathe((x-side*.432,y,2.688),[(0,.158),(.082,.043)],slate,6,sm=False)
    a.make('Street | '+name)
house('Left • tiled foreground',-5.79,-13.3,-2.12,8.42,4.09,1.60,ivory,2)
house('Left • balcony',-5.66,-1.85,11.56,7.73,6.54,1.595,porc,2,True,True)
house('Left • corner workshop',-5.546,11.56,17.117,8.33,5.36,1.183,ivory,2)
house('Left • workshop annex',-5.193,17.117,25.56,8.33,3.75,1.907,ivory,2)
house('Left • lintels',-3.89,25.66,33.54,7.95,3.86,1.833,stone,2)
house('Left • old eaves',-3.548,33.54,41.82,8.483,4.52,1.774,sand,2)
house('Left • tile house',-3.761,41.9,54.68,7.815,5.52,1.387,stone)
house('Right • lower roof',5.49,-18.25,-6.5,8.37,3.46,1.61,stone,2)
house('Right • roof',5.657,-6.35,4.48,8.044,3.83,1.527,linen,2)
house('Right • stepped gable',6.05,4.51,13.615,8.606,5.49,1.488,stone,2,False,True)
house('Right • balcony',6.48,13.742,20.28,7.92,6.065,1.536,porc,2,True)
house('Right • corner',7.39,24.57,30.58,7.93,4.847,1.373,stone,2)
house('Right • passage',6.85,30.621,37.52,8.227,3.521,1.411,linen,2)
house('Right • gable',6.275,37.62,49.1,8.5,5.984,1.341,stone,1,True)
house('Right • shop',5.443,49.37,60.57,7.726,6.67,1.448,sand,1)
# Low relief background buildings and trees
a=Mesh()
def distant(x,y,w,d,h,m,h0=0):
    a.box((x,y,h0+h*.5),(w,d,h),m)
    if rng.random()>.3:eaves(a,x,y-d/2,y+d/2,w,h+h0,.094*w+.41,m,0)
    else:a.box((x,y,h+h0+.129),(w+.27,d+.25,.258),silver)
    for k in range(int(w/2.64)):
        xx=x-w/2+1.55+k*2.46
        a.box((xx,y-d/2-.022,h+h0-1.454),(1.018,.069,1.404),gray if y<78 else silver)
        a.box((xx,y-d/2-.055,h+h0-.666),(1.247,.162,.1),stone)
for i in range(9):
    for side in [-1,1]:
        x=side*(8.45+.443*rng.random())
        y=61.46+i*9.118
        distant(x,y,7.89,9.05,rng.uniform(4.8,8.3),rng.choice([ivory,stone,sand]))
        if i%2==0 or i>3:tree(a,side*3.728,y,.12,5.28)
for side in [-1,1]:
    for i in range(5):
        for j in range(11):
            x=side*(20.73+i*9.31+rng.uniform(-.49,.49))
            y=12.45+j*10.206+rng.uniform(-.79,.79)
            if side<0 and i==1 and j==5:continue
            distant(x,y,9,9.92,rng.uniform(4.1,8.17),rng.choice([ivory,stone,linen]),max(0,i*.54+(-side)*.426))
            if j%2 and i%2:tree(a,x+4.21,y-4.84,4.8,5.82)
distant(-33.23,67,9.2,13.53,13.6,stone)
distant(-12.63,73.154,14.56,10.88,9.47,sand)
distant(-41.97,82.96,22.5,9.507,16.33,ivory)
distant(.13,133.42,17.6,9.73,6.92,stone)
for i in range(4):tree(a,-18.803+i*2.15,40.22+i*3.648,0,rng.uniform(5.204,7.639))
for i in range(5):tree(a,28.873+i*1.717,28.693+.396*i,0,9.38+rng.random()*.904,.166)
a.make('Town | second rows of roofs & trees')
a=Mesh()
a.tube((5.729,19.357,.101),(5.729,19.357,2.617),.048,gray)
a.tube((5.729,19.33,2.423),(5.729,19.246,2.423),.329,ochre,24)
a.box((5.729,19.191,2.423),(.541,.035,.115),rust)
a.box((5.729,19.275,1.28),(.401,.081,.426),rust)
a.box((5.729,19.229,1.28),(.296,.055,.292),porc)
for x,y in [(4.5,-5.46),(6.71,26.424),(-3.042,32.163)]:
    a.tube((x,y,.09),(x,y,5.047),.055,slate)
    ext=1.619 if y<0 else .446
    a.tube((x,y,4.902),(x-ext,y,5.088),.042,gray)
    a.ball((x-ext,y,5.079),(.302,.128,.079),ivory)
for j in range(4):
    a.tube((6.74,26.427,4.862-j*.124),(6.26,16.51,4.72-j*.138),.011,slate,6)
    a.tube((6.26,16.51,4.72-j*.138),(5.87,11.39,4.884-j*.111),.011,slate,6)
a.make('Street | traffic signs, cables and standard lamps')

# Vehicles. Local -Y is forward. The lorry path and the dolly have different easing.
mint=clay('Lorry • celadon','69B2AA')
green=clay('Lorry • edge','4F8D8B')
wine=clay('Tail lights','A95548')
wheelmat=clay('Tyre','394451')
glass=clay('Auto glass','536C7D')
navy=clay('Steel blue','62778A')
def wheel(a,x,y,r):
    k=1 if x>0 else -1
    a.tube((x-.115,y,r),(x+.115,y,r),r,wheelmat,18)
    a.tube((x+k*.116,y,r),(x+k*.133,y,r),r*.581,silver,14)
    a.tube((x+k*.136,y,r),(x+k*.145,y,r),r*.288,slate,12)
a=Mesh()
a.box((0,2.12,.452),(1.668,4.118,.336),hole)
a.box((0,.921,.888),(1.954,1.766,.716),mint)
a.box((0,.962,1.665),(1.891,1.619,.86),glass)
a.box((0,.979,2.112),(1.942,1.692,.154),mint)
a.box((0,1.0,2.198),(1.801,1.58,.112),jade)
a.box((0,.144,1.918),(1.786,.063,.046),silver)
a.box((0,3.085,1.52),(1.967,2.301,1.51),mint)
a.box((0,3.082,2.287),(2.004,2.341,.102),glaze)
a.box((0,3.117,.844),(1.98,2.357,.164),green)
a.box((0,.035,.466),(1.984,.142,.204),green)
a.box((0,.004,.863),(1.128,.073,.279),slate)
for dz in [-.06,.058]:a.box((0,-.038,.861+dz),(1.066,.022,.037),gray)
a.box((0,-.044,.62),(.403,.05,.151),ivory)
for k in [-1,1]:
    a.box((k*.764,.012,.819),(.31,.117,.234),porc)
    a.box((k*.891,.014,1.046),(.105,.068,.097),ochre)
    a.box((k*.942,.193,1.632),(.102,.136,.907),mint,rx(-.049))
    a.box((k*.918,1.529,1.626),(.096,.489,.906),mint)
    for j in range(7):a.box((k*.992,2.006+j*.354,1.614),(.061,.044,1.249),green)
    a.box((k*1.033,.36,1.272),(.205,.043,.054),hole)
    a.box((k*1.128,.312,1.398),(.142,.128,.233),slate)
lorry=a.make('Celadon truck | cab and cargo van',bevel=.039)
a=Mesh()
for k in [-1,1]:
    for y in [.722,3.522]:wheel(a,k*.827,y,.362)
a.make('Truck | two axles',lorry)
lorry.scale=(.932,.92,.90)
truck_path=[(67,2.19,70.68,-3.3),(85,1.86,64.48,-3.7),(104,1.33,57.18,-4.804),(125,.824,50.09,-2.418),
            (141,.69,44.76,.527),(157,.803,39.798,2.708),(165,.936,37.56,2.952),(185,1.053,32.092,1.637),
            (205,1.133,26.407,-.286),(217,1.034,22.862,-1.592),(225,.956,20.334,-1.785),(240,.782,15.842,-1.746)]
for t in range(67,241):
    x,y,angle=sample(t,truck_path)
    y-=.61
    pose(lorry,t,(x,y,0),rz(rad(angle)))
def car(name,bodymat,x,y,yaw,scal=1):
    a=Mesh()
    def course(w,l,z,offset):
        return [(i*w,j*l+offset,z) for i,j in ((-.78,-1),(.78,-1),(1,-.896),(1,.867),(.795,1),(-.795,1),(-1,.867),(-1,-.896))]
    a.rings([course(.77,1.988,.255,.02),course(.871,2.04,.579,0),course(.851,1.982,.863,0),course(.799,1.852,.948,.051)],bodymat,False)
    a.rings([course(.781,1.416,.926,.227),course(.664,.86,1.434,.29)],glass,False)
    a.rings([course(.682,.883,1.42,.294),course(.612,.842,1.498,.272)],bodymat,False)
    a.box((0,-1.998,.57),(.936,.12,.218),slate)
    a.box((0,2.021,.537),(.513,.074,.174),porc)
    for k in [-1,1]:
        a.box((k*.594,1.981,.776),(.361,.13,.201),wine)
        a.box((k*.632,-1.982,.732),(.343,.129,.199),ivory)
        a.box((k*.905,-.674,1.031),(.207,.146,.125),bodymat)
        for i in [-1,1]:a.beam((k*.737,.202+1.33*i,.906),(k*.618,.305+.789*i,1.432),.084,.086,bodymat)
        a.beam((k*.788,.23,.91),(k*.655,.308,1.446),.095,.1,bodymat)
        for v in [-1.276,1.289]:wheel(a,.764*k,v,.314)
    o=a.make('Street | '+name,bevel=.024);o.location=(x,y,.0);o.rotation_euler.z=rad(yaw);o.scale=(scal,)*3
    return o
car('First parked hatchback',porc,3.71,14.76,174,.962)
car('Second parked car',navy,3.3,10.07,174)
car('Third parked car',slate,2.91,5.48,175,.943)
car('Blue estate',green,2.542,.478,175,1.078)
car('Near station wagon',silver,2.396,-4.332,178)
car('Left angled sedan',gray,-3.018,8.307,-9,.962)
car('Far car',silver,3.464,56.313,176,.914)
car('Far left car',porc,-1.87,79.423,0,.823)
farcar=car('Car in distance',slate,.814,101.422,179,.952)
for t,y in [(67,94.6),(240,107.7)]:
    farcar.location.y=y;key(farcar,'location',t)

# Sidewalk figures, with planted stance intervals and independent hip, knee,
# ankle, shoulder, elbow, wrist and head transforms even at street scale.
berry=clay('Pedestrian • berry','B95E52')
ocean=clay('Pedestrian • indigo','485A72')
smoke=clay('Pedestrian • pewter','697C88')
sage=clay('Pedestrian • thyme','82988B')
honey=clay('Pedestrian • gold','BF9868')
def passerby(tag,m,x,y,frame,heading,speed,scale,ground,phase=0):
    root=obj(tag)
    scale*=.875
    def part(label,profile_data=None):
        a=Mesh()
        if profile_data is None:
            a= headmesh(m,stone,(.101,.114,.136),12)
        else:a.lathe((0,0,0),profile_data,m,9)
        return a.make(tag+' | '+label,root)
    head=part('head')
    trunk=part('spine',[(-.06,.146,.117),(.029,.168,.129),(.24,.143,.124),(.463,.202,.139),(.548,.203,.129),(.592,.093,.088),(.715,.067,.069)])
    pel=part('pelvis',[(-.123,.084),(-.041,.17,.119),(.078,.151,.112)])
    def limb(label):
        return part(label,[(-.123,.24),(-.069,.864),(.035,1),(.478,.957),(.96,.697),(1.073,.509),(1.109,.159)])
    legs2=[tuple(limb(c+v) for v in [' thigh',' shin',' foot',' upper arm',' forearm',' hand']) for c in ['R','L']]
    root.scale=(scale,)*3
    root.rotation_euler.z=rad(heading)
    direction=rz(rad(heading))@(-Y)
    times=list(range(67,241,4 if speed else 9))+[240]
    for t in times:
        duration=(t-frame)/24
        root.location=V((x,y,ground))+direction*(speed*duration)
        key(root,'location',t)
        cyc=duration*(1.02 if speed>.65 else .83)+phase
        f0=cyc*2*pi
        amt=sat(speed/1.05)
        hip=V((.018*sin(f0),0,.91+.022*amt*cos(2*f0)))
        pose(pel,t,hip,rz(.07*sin(f0)*amt))
        pose(trunk,t,hip,rz(-.092*sin(f0)*amt)@rx(.061*amt))
        pose(head,t,hip+V((0,-.036,.796)),rz(.165*sin(.51*f0))@rx(.083*cos(.576*f0)))
        for j,k in enumerate((-1,1)):
            u=(cyc+j*.5)%1
            period=(1.02 if speed>.65 else .83)
            arc=sat((u-.5)*2)
            stride=speed/(period*scale)*(.25-u+smooth(arc))
            ankle=V((k*.109,-stride,.087+.129*amt*sin(pi*arc)))
            foot=ankle+V((0,-.151,-.018-.035*sin(2*arc*pi)*amt))
            upper=hip+V((k*.092,0,0))
            knee=elbow(upper,ankle,-Y,.422,.414)
            shoulder=hip+V((k*.194,-.018,.513))
            swing=cos(2*pi*u)*amt
            armel=shoulder+V((k*.041,.111*swing,-.293+.026*swing*swing))
            wrist=armel+V((k*.022,.09*swing-.078,-.218+.022*(swing-1)**2))
            hand=wrist+V((k*.01,.021*swing-.034,-.109))
            for o,A,B,r in zip(legs2[j],[upper,knee,ankle,shoulder,armel,wrist],[knee,ankle,foot,armel,wrist,hand],[.097,.071,.068,.068,.056,.046]):
                join(o,t,A,B,r)
# x,y, calibration frame, heading, walking speed, scale, height of paving
for j,(m,*data) in enumerate([
    (berry,-5.176,11.49,217,181,.29,.938,.114),
    (ocean,-4.641,11.45,217,182,.29,1.021,.114),
    (ocean,4.987,5.76,217,177,1.142,1.,.114),
    (slate,-1.723,35.68,165,1,1.038,.924,0),
    (smoke,-1.256,35.47,165,1,.969,.891,0),
    (navy,4.162,28.63,165,1,.761,1.02,0),
    (slate,4.651,28.117,165,4,.745,.893,.114),
    (ocean,5.104,25.97,165,-3,0,.911,0),
    (berry,5.622,25.615,165,74,0,.82,.114),
    (stone,6.134,25.71,165,88,0,.902,.114),
    (earth,3.134,38.245,165,1,.685,.894,0),
    (linen,3.694,38.754,165,2,.681,.852,0),
    (slate,2.188,51.00,165,0,.706,.9,0),
    (rust,1.763,55.66,165,0,.671,.931,0),
    (navy,-1.49,48.28,165,0,.634,.893,0),
    (honey,-2.081,59.44,165,0,.543,.879,0),
    (sage,4.06,48.67,165,0,.728,.909,0),
    (ocean,3.42,71.2,165,0,.688,.923,0),
    (slate,2.783,70.81,165,0,.688,.883,0),
    (earth,-.768,87.1,165,180,.598,.978,0)]):
    passerby('Pedestrian %02d'%(j+1),m,*data,phase=(j*.328)%1.)

# 04. Smalls at the ends of the edit. The very first image is already
# halfway through the fade out of a brick gateway. The last image only
# partly exposes the cabinet of a CRT. These are additional 3D sets.
gate=setup('03 | Passage remnant',1,15)
entry=cam('Passage | inside doorway',873,(0,0,1.261))
for t in (1,15):
    entry.location.y=.008*(t-1)
    key(entry,'location',t)
a=Mesh()
a.box((0,5,-.067),(22,28,.134),stone)
a.box((-2.313,3.119,1.523),(3.69,.31,3.046),slate)
a.box((2.625,3.119,1.523),(3.949,.31,3.046),slate)
a.box((.08,3.119,2.624),(1.144,.307,1.566),hole)
for i in range(23):
    for j in range(10):
        for side in [-1,1]:
            x=-.535 if side<0 else .742
            a.box((x,2.854-(j+.5*(i%2))*.246,.061+i*.118),(.147,.237,.111),rng.choice([darkwood,wood,slate] if side<0 else [slate,hole,gray]))
a.box((.077,2.201,2.03),(1.31,1.61,.308),hole)
for side in [-1,1]:
    a.box((side*4.33,19,.056),(2.78,22,.118),sand)
    for j in range(7):
        distant(side*7.8,12+j*5.08,6.354,4.87,4.05 if j%2==0 else 5.195,stone)
        if j%2==0:tree(a,side*3.67,13.4+j*5.,0,3.88)
a.make('Brick passage and far end of lane')
car('Lane | far sedan',ivory,-2.15,24.87,0,.8)
car('Lane | second vehicle',slate,-2.157,29.871,0,.8)

tv=setup('04 | CRT remnant',223,240)
crt=cam('CRT | cabinet',780,(0,0,.612))
for t in [223,240]:
    crt.location.y=(t-223)*.0012;key(crt,'location',t)
a=Mesh()
a.box((0,1.573,.55),(1.232,.601,.965),wood)
a.box((0,1.279,.544),(1.198,.089,.938),slate)
a.box((-.067,1.236,.6),(.924,.086,.83),hole)
a.box((-.067,1.207,.612),(.718,.173,.561),linen)
a.box((.49,1.22,.544),(.161,.061,.807),stone)
a.box((0,2,.423),(4,.077,2.66),gray)
a.box((0,1.346,.065),(3,.73,.086),darkwood)
a.make('Television | cabinet, bezel and glass',bevel=.044)
a=Mesh()
for z in [.873,.713]:
    a.tube((.483,1.181,z),(.483,1.137,z),.064,darkwood,24)
    a.tube((.483,1.137,z),(.483,1.113,z),.051,slate,24)
    a.box((.483,1.11,z),(.013,.014,.085),silver,ry(.571))
for i in range(17):a.box((.482,1.187,.248+.018*i),(.131,.026,.008),hole)
a.make('Television | speaker slots and channel dials')

# Real scene strips only. Alpha is linear in edit space. The camera still
# retreats at frame 218, where a sudden exposure step precedes the last fade.
config(master,1,240,(.86,.88,.92))
# Keep the two main sets available in the 3D editor with a camera binding
# at the midpoint. The final dissolve is rendered from the scene strips below.
for s in (shop,town):
    group=bpy.data.collections.new(s.name)
    master.collection.children.link(group)
    for ob in list(s.objects):
        group.objects.link(ob)
    if s==town:
        # A collection instance is not needed: both scene and camera share this offset.
        origin=bpy.data.objects.new('Street | set origin',None)
        s.collection.objects.link(origin)
        group.objects.link(origin)
        origin.location=(2200,0,0)
        for ob in list(group.objects):
            if ob!=origin and ob.parent is None:ob.parent=origin
master.camera=shopcam
seq=master.sequence_editor_create().strips
def layer(s,channel,ramp=None):
    strip=seq.new_scene(s.name,s,channel,s.frame_start)
    strip.scene_input='CAMERA'
    if ramp:
        strip.blend_type='ALPHA_OVER'
        for f,w in ramp:
            strip.blend_alpha=w
            key(strip,'blend_alpha',f)
    return strip
layer(shop,1)
layer(gate,2,[(1,.526),(15,0.)])
street_layer=layer(town,3,[(67,.0118),(151,1.)])
for f,v in ((67,1.),(217,1.),(218,.87),(240,.87)):
    street_layer.color_multiply=v
    key(street_layer,'color_multiply',f)
layer(tv,4,[(223,.018),(240,.311)])
for f,title in [(1,'Entry → doorstep'),(15,'Doorstep'),(42,'Hand leaves hair'),(57,'At rest'),(67,'Street dissolve starts'),(109,'Equal mix'),(151,'Street only'),(218,'Light change'),(223,'CRT emerges'),(240,'End')]:
    marker=master.timeline_markers.new(title,frame=f)
    if f==1:marker.camera=shopcam
    if f==109:marker.camera=roadcam
bpy.context.window.scene=master
master.render.use_sequencer=True
master.frame_set(1)
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        area.spaces.active.region_3d.view_perspective='CAMERA'
        area.spaces.active.region_3d.view_camera_zoom=12
        area.spaces.active.overlay.show_overlays=False
        area.spaces.active.clip_end=3500
        area.spaces.active.shading.color_type='MATERIAL'

# EXPORT
scene=master
scene.render.image_settings.media_type='VIDEO'
scene.render.ffmpeg.format='MPEG4'
scene.render.ffmpeg.codec='H264'
scene.render.ffmpeg.constant_rate_factor='MEDIUM'
scene.render.ffmpeg.audio_codec='NONE'
scene.render.filepath=str(base/'L2.mp4')
bpy.ops.wm.save_as_mainfile(filepath=str(base/'scene.blend'))
bpy.ops.render.render(animation=True)
