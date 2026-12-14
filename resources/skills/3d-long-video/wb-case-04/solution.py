"""CASE_04 | An afternoon by the round planter.
Procedural, self contained. Units in metres. Timeline and camera marks are 1-based.
Image-space controls are authored on an 800 x 450 gate. A depth or a support
height resolves each into a 3D target, with the changing camera pose factored out.
"""
from pathlib import Path
import bpy
from mathutils import Vector as V, Quaternion as Q, Matrix
from math import cos, sin, tan, sqrt, atan, atan2, pi, radians, copysign, floor
from random import Random

REPRESENTATION = "G2"
TIER_CAPTION_V3 = {
    "tier": "L2",
    "caption_v3": {
        "overview": "写实电影画面，冬日街角的阳光偏暖，阴影泛着冷灰色。圆形砖砌花坛旁是一位身材敦实的中年男子和一只黄白相间的秋田犬，对面是一位戴针织帽的摄影者。街边店铺和行人略显朦胧，上下有窄黑边。",
        "watermark": None,
        "bgm": None,
        "shots": [
            {
                "shot_index": 1,
                "start_time": 0,
                "end_time": 6.13,
                "description": "右前方花坛边的中年男子脸庞圆润，肤色白皙，神情和善，深蓝棒球帽下露出深色短发。他穿藏蓝色厚夹克和深色长裤，高领内侧有一道浅色滚边。紧挨他左后方的秋田犬有浅棕色的背毛、奶白的胸口和前腿，三角耳朵边缘镶着一圈金光，眼睛和鼻头乌黑。弧形砖沿泛着浅红色，里面是低矮的墨绿灌木和零星积雪。后方街面上有穿灰黑大衣的行人，左侧还有一位穿酒红长外套、配黑色提包的女子。下方黄字黑边字幕为<text>– Oh yeah, alright. – I appreciated it.</text>和<text>That's very kind of you.</text>。"
            },
            {
                "shot_index": 2,
                "start_time": 6.13,
                "end_time": 8.04,
                "description": "中央偏左的摄影者是位肤色白皙的中年男子，橄榄褐色罗纹针织帽下露出微卷的深色头发，嘴角带笑。棕色厚外套里是浅蓝衬衫和深色围巾，手套是带细褶的棕色皮革。脸前的黑色相机顶部有凸起的取景器，粗圆镜筒带有几圈细密纹路，前端玻璃映出微光。身后是浅赭色屋檐和红褐色砖楼，光秃的树枝交错在亮灰的天空下。下方黄色字幕为<text>Okay, nice and easy.</text>。"
            },
            {
                "shot_index": 3,
                "start_time": 8.04,
                "end_time": 10,
                "description": "右前方仍是戴深蓝棒球帽的圆脸男子，厚实的深色夹克肩头有细碎的亮光。他左侧的秋田犬毛量丰厚，额头浅黄，双颊和口鼻周围雪白，立耳内侧呈粉棕色。两者身后是一圈覆着薄雪的灌木，街对面有深色玻璃橱窗和橙红色消防栓。花坛后方靠左有穿深色外套、挎黑包的行人，稍远处可见酒红色外套。底部黄字黑边字幕有<text>Okay, nice and easy.</text>、<text>– Oh yeah! – Yeah... yeah.</text>和<text>Look there, big smile.</text>。"
            }
        ]
    },
    "reference_role": "白模参考视频 V1 严格用于还原人物肢体动作与关节姿态、手脚接触时机、相对位置、动作时序和镜头运动。人物相貌、服装、道具与环境的真实外观、材质、光照和画面质感以文字描述为准，呈现符合文字描述画风、色彩与材质细节的目标画面。禁止复制白模的灰白色外观、简化几何形状、材质、照明和渲染风格。",
    "audit": {
        "tier": "L2",
        "proxy_verified": True,
        "omitted_conflicts": [
            "远处行人的细小转身、交叠处的脚步和提包摆幅为近似，未逐一还原店铺玻璃里的模糊人影。",
            "厚外套遮住的手按腰侧位置估计，未表现衣袋形变。",
            "相机背带及远处店铺橱窗中的细小图样未单独表现。"
        ],
        "subjects": [
            {
                "anchor": "第一、三段右前方的砖沿上",
                "appearance": "肤色白皙、身材敦实的圆脸中年男子，深色短发，深蓝棒球帽、藏蓝厚夹克、深色长裤。"
            },
            {
                "anchor": "第一、三段男子左后侧的花坛内",
                "appearance": "秋田犬，棕黄背毛、白胸白腿、三角立耳，黑眼黑鼻。"
            },
            {
                "anchor": "第二段中央偏左、黑色相机后方",
                "appearance": "浅肤色中年男子，深色卷发、橄榄褐色针织帽、棕外套、浅蓝衬衫、棕皮手套。"
            },
            {
                "anchor": "第一段左后方路灯右边",
                "appearance": "灰色长大衣、深色长裤，配深色提包的行人。"
            },
            {
                "anchor": "第一段犬耳后方的街面中部",
                "appearance": "深色短外套、灰色长裤的行人。"
            },
            {
                "anchor": "第一段右上方商铺前的两人",
                "appearance": "左边一人着黑色长外套，配黑手袋，右边一人着灰褐色外套和浅色长裤。"
            },
            {
                "anchor": "第一段花坛后近处街面的右侧",
                "appearance": "灰褐色长外套、深色鞋的行人。"
            },
            {
                "anchor": "第一段左后侧路沿旁",
                "appearance": "黑色大衣、黑色公文包的行人。"
            },
            {
                "anchor": "第一段左侧街面及第三段花坛后远处",
                "appearance": "酒红色长外套、黑色提包的女子。"
            },
            {
                "anchor": "第三段左后方靠近犬耳的位置",
                "appearance": "浅色头发，深蓝黑色外套，配深色大包的行人。"
            },
            {
                "anchor": "第三段最左侧近处的路面上",
                "appearance": "黑色长大衣的行人，背部轮廓宽阔。"
            },
            {
                "anchor": "后方远处店铺和消防栓一带",
                "appearance": "若干穿深灰、棕灰外衣和长裤的行人。"
            },
            {
                "anchor": "第二段右下方的背景",
                "appearance": "深色头发、灰暗外衣的行人，仅部分头肩可见。"
            }
        ]
    }
}
OUT = Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
s = bpy.context.scene
s.name = "Station Square | G2"
s.render.engine = 'BLENDER_WORKBENCH'
s.render.resolution_x = 1280
s.render.resolution_y = 720
s.render.resolution_percentage = 100
s.render.fps = 24
s.render.fps_base = 1
s.frame_start, s.frame_end = 1, 240
s.render.threads_mode = 'FIXED'
s.render.threads = 3
s.view_settings.view_transform = 'Standard'
s.world = bpy.data.worlds.new("High winter sky")
s.world.color = (.88,.895,.90)
sh = s.display.shading
sh.light = 'STUDIO'
sh.studio_light = 'outdoor.sl'
sh.color_type = 'MATERIAL'
sh.show_specular_highlight = False
sh.show_shadows = False
sh.show_cavity = True
sh.cavity_type = 'BOTH'
sh.cavity_ridge_factor = .36
sh.cavity_valley_factor = 1.25
sh.curvature_ridge_factor = .4
sh.curvature_valley_factor = .75
s.display.matcap_ssao_distance = .11
s.display.matcap_ssao_samples = 8
s.display.render_aa = '5'
s.render.film_transparent = False
bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
bpy.context.preferences.filepaths.save_version = 0
rng = Random(201)
rand = rng.uniform
X,Y,Z = V((1,0,0)),V((0,1,0)),V((0,0,1))
O = V((0,0,0))
def orient(yaw=0,down=0,bank=0):
    return Q(Z,radians(yaw)) @ Q(X,radians(down)) @ Q(Y,radians(bank))
def section(name):
    global group
    group=bpy.data.collections.new(name)
    s.collection.children.link(group)
def mat(name,col):
    m=bpy.data.materials.new(name)
    m.diffuse_color=(*col,1)
    m.roughness=1
    return m
def put(name,data,pos=O,rot=None,parent=None):
    o=bpy.data.objects.new(name,data)
    group.objects.link(o)
    if parent is not None: o.parent=parent
    o.location=pos
    o.rotation_mode='QUATERNION'
    if rot is not None: o.rotation_quaternion=rot
    return o
def mesh(name,v,faces,m,smooth=True):
    d=bpy.data.meshes.new(name)
    d.from_pydata(v,[],faces)
    d.materials.append(m)
    if smooth: d.polygons.foreach_set('use_smooth',[True]*len(faces))
    d.update()
    return d
def soften(o,amount,steps=3):
    if amount:
        mod=o.modifiers.new('Radiused edges','BEVEL')
        mod.width=amount
        mod.segments=steps
        mod.harden_normals=True
    return o
def box(name,p,d,m,edge=0,rot=None,parent=None):
    x,y,z=[a/2 for a in d]
    v=[(i*x,j*y,k*z) for k in (-1,1) for i,j in ((-1,-1),(1,-1),(1,1),(-1,1))]
    fs=[(0,3,2,1),(4,5,6,7)]+[(i,(i+1)%4,(i+1)%4+4,i+4) for i in range(4)]
    return soften(put(name,mesh(name,v,fs,m,False),p,rot,parent),edge)
def power(x,a):
    return copysign(abs(x)**a,x)
def loft(name,rows,m,n=28,powr=1,parent=None,pos=O,rot=None,smooth=True):
    # Each section: altitude, two radii, optional transverse and sagittal shift
    verts=[]; fs=[]
    for k,row in enumerate(rows):
        z,u,v,x,y=(*row,0,0)[:5]
        for j in range(n):
            t=j*2*pi/n
            verts.append((x+u*power(cos(t),powr),y+v*power(sin(t),powr),z))
            if k:
                i=j+n*k; l=n*k+(j+1)%n
                fs.append((i-n,l-n,l,i))
    fs += [tuple(reversed(range(n))), tuple(range(len(verts)-n,len(verts)))]
    d=mesh(name,verts,fs,m,smooth)
    d.polygons[-1].use_smooth=d.polygons[-2].use_smooth=False
    return put(name,d,pos,rot,parent)
balls={}
def egg(name,p,r,m,rot=None,parent=None,n=24):
    if (m,n) in balls:
        o=put(name,balls[m,n],p,rot,parent)
    else:
        a=[-pi/2+.001+(pi-.002)*i/(n//2) for i in range(n//2+1)]
        o=loft(name,[(sin(t),cos(t),cos(t)) for t in a],m,n,parent=parent,pos=p,rot=rot)
        balls[m,n]=o.data
    o.scale=r
    return o
def lathe(name,p,rs,m,rot=None,parent=None,n=32):
    return loft(name,[(z,r,r) for z,r in rs],m,n,parent=parent,pos=p,rot=rot)
def keys(o,t,pos=None,rot=None,scale=None):
    if pos is not None:
        o.location=pos
        o.keyframe_insert('location',frame=t)
    if rot is not None:
        if o.rotation_quaternion.dot(rot)<0: rot=-rot
        o.rotation_quaternion=rot
        o.keyframe_insert('rotation_quaternion',frame=t)
    if scale is not None:
        o.scale=scale
        o.keyframe_insert('scale',frame=t)
def basis(axis,side=X):
    z=axis.normalized()
    y=z.cross(side).normalized()
    if y.length<.5: y=z.cross(Y).normalized()
    return Matrix((y.cross(z),y,z)).transposed().to_quaternion()
def lerp(a,b,h): return a+(b-a)*h
def arc(rows,t):
    # Slope-limited Hermite segments prevent overshooting a held pose
    if t<=rows[0][0]: return rows[0][1:]
    if t>=rows[-1][0]: return rows[-1][1:]
    j=next(k for k in range(1,len(rows)) if t<=rows[k][0])
    a,b=rows[j-1:j+1]; left=rows[max(j-2,0)]; right=rows[min(j+1,len(rows)-1)]
    dt=b[0]-a[0]; h=(t-a[0])/dt
    def slope(x,y,i): return (y[i]-x[i])/max(.00001,y[0]-x[0])
    def joint(u,v): return 0 if u*v<=0 else 2*u*v/(u+v)
    out=[]
    for i in range(1,len(a)):
        g=slope(a,b,i)
        l=joint(slope(left,a,i),g);r=joint(g,slope(b,right,i))
        out.append(lerp(a[i],b[i],h*h*(3-2*h))+dt*h*(1-h)*((1-h)*l-h*r))
    return out
def Aframes():
    return [*range(1,148),*range(194,241)]

# Planter 51.75 mm / 1.4 m. Registration from fixed details on masonry,
# light standard and windows. Hold, small pan right with a slight tilt, settle.
PAN=[(1,0,0),(33,0,0),(41,-1.7,.1),(49,-3,.3),(53,-3.8,.1),
     (57,-5.7,-.1),(61,-8,-.3),(65,-11.3,-1.2),(69,-17.7,-1.7),
     (73,-25.1,-2.5),(77,-28.6,-2.8),(81,-30.2,-2.9),(85,-33,-3),
     (93,-34.7,-3.7),(105,-37,-4),(113,-37,-4.3),(124,-37,-4.5),
     (137,-39.3,-4.4),(147,-39.5,-4.4),(194,-42,1.1),(216,-42,1.6),(240,-42.6,2.1)]
# Reverse 60.75 mm, looking up from below the photographer. Only slight settling.
REV=[(148,0,0),(158,-.65,.1),(165,-1.3,.7),(169,-1.3,1.4),(177,-1.2,1.5),
     (181,-.1,2.4),(185,.6,4.3),(189,.5,5.1),(193,1.5,6.9)]
def camera_pose(t,B):
    p,f,h,track=(V((50,0,1.27)),1350,530,REV) if B else (V((0,0,1.4)),1150,9,PAN)
    dx,dy=arc(track,t)
    r=Q(Z,atan(dx/f)) @ Q(X,pi/2+atan((h-225)/f)+atan(dy/f))
    return p,r,f
def pin(t,u,v,y,B=False,z=None):
    p,r,f=camera_pose(t,B)
    ray=r @ V((u-400,225-v,-f))
    return p+ray*((y-p.y)/ray.y if z is None else (z-p.z)/ray.z)
def ground(u,v,h=0): return pin(1,u,v,None,z=h)
def mark(t,c,name): s.timeline_markers.new(name,frame=t).camera=c
section("00 | Cameras")
black=mat("Gate | black",(0,0,0))
cams=[]
for B in (False,True):
    name='B | Photographer' if B else 'A | Round planter'
    c=put(name,bpy.data.cameras.new(name))
    c.data.sensor_width=36
    c.data.sensor_fit='HORIZONTAL'
    c.data.lens=camera_pose(1,B)[2]*36/800
    c.data.clip_start=.025
    c.data.clip_end=120
    for t in range(148,194) if B else Aframes():
        p,r,f=camera_pose(t,B)
        keys(c,t,p,r)
    # Match the thin 18/20px letterbox of the source print.
    for side,d in [(-1,212.6),(1,213.75)]:
        box("Aperture", (0,side*(d+25)*.10/f,-.1),(.1,50*.10/f,.000001),black,parent=c)
    cams.append(c)
mark(1,cams[0],"01 | Square");mark(148,cams[1],"02 | Photographer");mark(194,cams[0],"03 | Square")
s.camera=cams[0]

blue=mat('Seated man | mineral blue',(.25,.455,.60))
blueFace=mat('Frontal plane | frost blue',(.54,.761,.865))
ochre=mat('Photographer | sienna',(.68,.37,.23))
ochreFace=mat('Frontal plane | pale sienna',(.86,.56,.36))
buff=mat('Akita | honey clay',(.89,.665,.36))
inner=mat('Akita | ear inset',(.61,.40,.205))
snout=mat('Akita | muzzle end',(.21,.159,.10))
# Limb sections, expressed as fractional station, transverse and AP radius
shapes={
'arm':[(-.198,.025,.024),(-.145,.062,.062),(-.04,.084,.085),(.11,.089,.091),(.32,.081,.080),(.58,.072,.073),(.85,.063,.061),(1,.056,.055),(1.104,.041,.04),(1.15,.012,.013)],
'fore':[(-.142,.018,.018),(-.08,.047,.049),(.03,.057,.057),(.21,.066,.065),(.38,.064,.062),(.68,.049,.048),(.93,.041,.038),(1.04,.038,.034),(1.09,.019,.019)],
'thigh':[(-.19,.034,.044),(-.11,.088,.094),(.02,.106,.123),(.21,.113,.125),(.48,.107,.115),(.78,.084,.087),(1,.073,.074),(1.12,.048,.048),(1.17,.024,.023)],
'calf':[(-.144,.036,.034),(-.06,.064,.068),(.05,.068,.068),(.27,.076,.081),(.42,.072,.073),(.68,.052,.053),(.88,.041,.042),(1.05,.039,.038),(1.08,.017,.02)],
'neck':[(-.04,.07,.066),(.3,.079,.073),(.78,.072,.066),(1,.068,.059)],
'body':[(-.05,.12,.116),(.06,.155,.134),(.27,.166,.137,0,-.015),(.47,.178,.138,0,-.019),(.66,.202,.142,0,-.015),(.81,.217,.134,0,-.01),(.94,.222,.115),(1.02,.196,.098),(1.09,.13,.083),(1.12,.082,.071)],
'finger':[(-.34,.42,.42),(-.23,.81,.81),(0,1,1),(.68,.94,.94),(1,.86,.86),(1.23,.61,.61),(1.29,.2,.2)],
}
class Link:
    def __init__(self,name,kind,m,w=1,d=1,n=22,parent=None,profile=None):
        rows=[]
        for z,a,b,*ofs in (profile or shapes[kind]):
            rows.append((z,a*w,b*d,*ofs))
        self.o=loft(name,rows,m,n,.87 if kind=='body' else 1,parent)
    def pose(self,t,a,b,side=X):
        keys(self.o,t,a,basis(b-a,side),(1,1,(b-a).length))
def head(name,m,front,k=1,n=36):
    # Smooth cranial and jaw contours; a single planar cut indicates orientation.
    rows=[(-.134,.018,.016,-.054),(-.128,.044,.044,-.044),(-.111,.063,.068,-.026),
          (-.091,.073,.080,-.016),(-.065,.082,.093,-.006),(-.029,.091,.101,0),
          (.011,.093,.105,.002),(.047,.09,.102,.004),(.078,.081,.095,.007),
          (.102,.067,.081,.01),(.12,.046,.059,.012),(.13,.023,.029,.013),(.133,.006,.008,.013)]
    o=loft(name+'.Head',[(z,a,b,0,dy) for z,a,b,dy in rows],m,n,.86)
    o.scale=(k,k,k)
    pad=[(-.084,.012),(-.08,.023),(-.072,.031),(-.05,.042),(-.023,.047),
         (.013,.048),(.042,.044),(.056,.036),(.064,.022),(.065,.012)]
    verts=[(x,-.069,z) for z,x in pad]+[(-x,-.069,z) for z,x in reversed(pad)]
    # Flat, rounded orientation inset, no anatomical features
    wall=[(x,-.104,z) for x,y,z in verts]
    N=len(verts)
    faces=[tuple(range(N,2*N)),tuple(reversed(range(N)))]+[(i,(i+1)%N,(i+1)%N+N,i+N) for i in range(N)]
    soften(put(name+'.Front',mesh('Plane',verts+wall,faces,front,False),parent=o),.0035,2)
    return o
class Person:
    def __init__(self,name,m,front,b=1,h=1,small=False):
        self.name=name
        self.head=head(name,m,front,h,16 if small else 40)
        n=12 if small else 32
        def part(kind,k=1,d=1): return Link(name+'.'+kind,kind,m,k,d,n)
        self.neck=part('neck',b,b)
        self.body=part('body',b,b*1.07)
        self.hip=egg(name+'.Pelvis',O,(.179*b,.145*b,.136),m,n=n)
        self.legs=[];self.arms=[]
        self.balls=[(egg(name+'.Shoulder',O,(.081*b,.081*b,.084*b),m,n=n),
                     egg(name+'.Knee',O,(.080*b,.085*b,.088*b),m,n=n),
                     egg(name+'.Wrist',O,(.032*b,.032*b,.032*b),m,n=n)) for _ in range(2)]
        for lr in ('R','L'):
            self.arms.append((part('arm',b,b),part('fore',b,b)))
            foot=loft(name+'.'+lr+'.Foot',[(-.081,.042,.11,0,-.065),(-.068,.056,.135,0,-.068),
                       (-.037,.055,.13,0,-.066),(-.018,.05,.108,0,-.046),(.006,.046,.065,0,-.01),(.026,.036,.042)],m,n,.8)
            self.legs.append((part('thigh',b,b),part('calf',b,b),foot))
    def pose(self,t,hip,pel_yaw,sc,yaw,hp,hr,width):
        side=orient(yaw)@X; pelvis=orient(pel_yaw)
        keys(self.head,t,hp,hr)
        keys(self.hip,t,hip,pelvis)
        self.body.pose(t,hip,sc,side)
        self.neck.pose(t,sc,hp+hr@V((0,.028,-.035)),side)
        self.shoulders=[sc+side*(i*width) for i in (-1,1)]
        self.hips=[hip+(pelvis@X)*(.096*i) for i in (-1,1)]
    def leg(self,t,i,knee,ankle,rot):
        a,b,c=self.legs[i]
        a.pose(t,self.hips[i],knee,rot@X);b.pose(t,knee,ankle,rot@X)
        keys(c,t,ankle,rot)
        keys(self.balls[i][1],t,knee,rot)
    def arm(self,t,i,elbow,wrist):
        a,b=self.arms[i]
        # Two-bone reach. Use the authored elbow for the bend plane and
        # add a preferred bend direction when that landmark is foreshortened.
        if self.name in ('Seated man','Photographer'):
            base=self.shoulders[i];axis=wrist-base; length=axis.length
            u=axis.normalized()
            upper,lower=.303,.275
            h=(upper**2-lower**2+length**2)/(2*length)
            r=sqrt(max(.0003,upper**2-h*h))
            pole=elbow-base
            if self.name=='Seated man':
                if i==1:
                    pole+=V((.104,.132,-.018))
                else:
                    pole+=V((-.068,.009,-.032)).lerp(V((.055,.045,-.035)),arc([(198,0),(207,1)],t)[0])
            else:
                pole+=V((.049*(2*i-1),-.018,-.03))
            bend=(pole-u*pole.dot(u)).normalized()
            ik=base+h*u+r*bend
            elbow=ik.lerp(elbow,.11 if self.name=='Seated man' else .18)
        keys(self.balls[i][0],t,self.shoulders[i])
        keys(self.balls[i][2],t,wrist)
        a.pose(t,self.shoulders[i],elbow)
        b.pose(t,elbow,wrist)

# A compact articulated hand. The local longitudinal direction is +Z,
# fingers curl toward +Y. Use a separate thumb to preserve the grip silhouette.
class Hand:
    def __init__(self,name,m,sign=1):
        self.root=loft(name+'.Palm',[(-.019,.026,.021),(.002,.038,.028),(.036,.049,.031),
                       (.077,.048,.026),(.094,.041,.02),(.099,.03,.016)],m,22,.83)
        for j in range(4):
            x=(j-1.5)*.0225
            a=V((x,0,.083))
            for k,ang in enumerate((19,63,100)):
                d=orient(0,-ang,sign*3)@Z
                b=a+d*([.036,.026,.019][k]*(1-.04*abs(j-1.4)))
                egg(name+'.Digit',(a+b)/2,(.012,.012,(b-a).length/2+.007),m,basis(b-a),self.root,14)
                a=b
        base=V((.029*sign,.005,.019))
        tip=V((.07*sign,.029,.081))
        egg(name+'.Thumb',(base+tip)/2,(.019,.018,.049),m,basis(tip-base),self.root,16)
    def pose(self,t,wrist,dir,side):
        keys(self.root,t,wrist,basis(dir,side))

section('01 | Man on the brick edge')
man=Person('Seated man',blue,blueFace,1.12,1.055)
nearHand=Hand('Seated man.L',blue,-1)
farHand=Hand('Seated man.R',blue,-1)
# [frame, head centroid x/y and depth, yaw, nod, bank]
seated_head=[
(1,472,119,2.28,-26,-5,-12),(8,472,119,2.28,-26,-6,-12),
(12,478,117,2.29,-24,-4,-10),(17,509,115,2.31,-9,15,-6),
(21,546,114,2.32,4,25,-3),(24,561,118,2.31,7,29,2),
(28,562,135,2.23,1,36,6),(33,542,174,2.12,-12,48,9),
(36,523,186,2.08,-19,51,8),(40,510,171,2.1,-29,45,6),
(45,531,147,2.15,-41,34,7),(49,558,123,2.24,-43,24,8),
(53,585,106,2.31,-40,16,8),(58,626,100,2.36,-33,10,11),
(63,666,101,2.40,-25,7,12),(66,676,103,2.41,-24,8,13),
(69,667,106,2.4,-24,9,13),(73,643,113,2.37,-24,13,13),
(79,602,126,2.32,-19,22,9),(84,589,129,2.31,-16,25,6),
(88,593,126,2.32,-15,22,5),(94,605,114,2.36,-13,7,8),
(98,607,112,2.37,-14,6,8),(103,596,115,2.36,-18,11,7),
(111,591,119,2.35,-22,20,7),(120,587,124,2.33,-23,28,6),
(128,582,124,2.33,-25,28,7),(132,582,122,2.34,-30,24,7),
(136,586,118,2.35,-39,16,6),(140,586,115,2.35,-47,10,5),
(147,585,115,2.35,-48,9,4),
(194,583,113,2.37,-30,1,7),(196,577,113,2.38,-43,0,6),
(200,564,113,2.39,-69,3,3),(202,561,111,2.38,-72,5,2),
(205,520,122,2.35,-67,17,-3),(208,471,145,2.29,-59,28,-8),
(212,428,155,2.20,-48,35,-9),(215,422,152,2.19,-42,37,-10),
(218,434,146,2.20,-47,33,-10),(222,484,125,2.26,-60,19,-6),
(225,511,111,2.30,-66,12,-4),(229,549,98,2.36,-71,5,0),
(232,563,93,2.39,-71,4,2),(235,561,94,2.40,-70,3,2),
(240,531,96,2.42,-65,1,-3)]
# shoulders and pelvis, with a short lateral weight shift against the cap course
body_path=[
(1,514,192,2.39,-31,.307,2.43,-42),(12,514,191,2.39,-31,.307,2.43,-42),
(17,547,190,2.4,-19,.312,2.44,-40),(24,576,191,2.40,-13,.325,2.45,-38),
(30,580,209,2.32,-16,.333,2.46,-36),(36,568,228,2.27,-18,.34,2.47,-37),
(42,570,218,2.29,-23,.355,2.46,-38),(49,593,191,2.39,-29,.369,2.46,-40),
(57,639,173,2.44,-35,.374,2.47,-42),(65,675,176,2.49,-36,.385,2.47,-43),
(70,662,180,2.48,-36,.385,2.46,-43),(79,612,193,2.46,-35,.37,2.45,-45),
(88,603,193,2.45,-35,.37,2.45,-45),(98,609,189,2.47,-36,.37,2.45,-45),
(125,602,193,2.46,-36,.37,2.45,-45),(147,604,191,2.46,-37,.37,2.45,-45),
(194,600,194,2.46,-34,.37,2.45,-45),(199,594,189,2.47,-33,.362,2.45,-45),
(203,581,185,2.47,-34,.36,2.45,-46),(208,539,196,2.4,-36,.34,2.46,-48),
(213,518,209,2.34,-39,.303,2.48,-48),(216,517,205,2.34,-40,.297,2.48,-49),
(223,547,190,2.42,-44,.306,2.49,-49),(228,570,177,2.47,-56,.312,2.51,-50),
(233,571,169,2.54,-67,.309,2.54,-53),(240,554,171,2.57,-61,.302,2.54,-53)]
# Screen-space distal controls of both arms. The right hand at first rests
# between the knees and finally travels behind the near contour of the dog.
right_path=[
(1,407,307,2.36,411,404,2.09,0),(12,407,306,2.36,411,404,2.09,0),
(17,413,312,2.34,409,396,2.08,0),(23,426,311,2.31,440,397,2.06,0),
(30,424,317,2.30,448,425,2.07,0),(36,427,330,2.31,451,457,2.15,0),
(42,432,330,2.33,453,466,2.17,0),(46,441,322,2.34,451,448,2.16,0),
(51,462,296,2.37,450,388,2.15,0),(55,487,283,2.38,457,352,2.14,0),
(59,498,286,2.39,467,359,2.15,0),(65,514,280,2.41,478,354,2.15,0),
(71,502,287,2.4,470,356,2.15,0),(80,468,305,2.41,443,382,2.16,0),
(86,462,306,2.42,441,388,2.16,0),(96,464,304,2.42,442,382,2.16,0),
(124,461,302,2.42,440,383,2.16,0),(147,459,302,2.42,437,383,2.16,0),
(194,451,292,2.41,428,359,2.15,-12),(196,455,285,2.41,416,328,2.15,-28),
(199,456,280,2.45,397,313,2.23,-45),(202,456,288,2.47,399,324,2.35,-48),
(206,439,294,2.49,395,355,2.47,-30),(212,405,294,2.5,385,376,2.52,-9),
(217,410,297,2.5,389,376,2.55,-8),(223,439,287,2.59,400,350,2.58,-16),
(226,452,272,2.70,418,316,2.66,-23),(228,467,253,2.75,430,273,2.83,-52),
(230,497,228,2.88,469,203,3.04,-125),(232,520,201,2.94,490,146,3.14,-157),
(234,525,172,2.98,489,108,3.21,-109),(235,518,158,3.01,475,106,3.26,-88),
(237,496,145,3.04,439,116,3.33,-63),(240,474,145,3.04,416,148,3.306,-51)]
left_path=[
(1,628,306,2.19,572,399,2.145),(11,629,306,2.19,572,399,2.145),
(17,690,271,2.22,597,362,2.18),(20,701,278,2.24,641,399,2.21),
(25,707,302,2.27,664,455,2.28),(31,698,340,2.24,671,480,2.29),
(36,689,353,2.22,661,486,2.27),(42,687,346,2.22,650,476,2.26),
(48,700,318,2.26,646,459,2.26),(52,724,300,2.27,656,407,2.20),
(56,739,285,2.28,657,339,2.14),(59,741,280,2.27,628,342,2.11),
(62,735,280,2.24,598,351,2.07),(66,711,294,2.21,569,366,2.05),
(72,689,310,2.20,550,377,2.05),(83,642,328,2.19,508,387,2.08),
(96,643,325,2.2,508,385,2.08),(146,640,327,2.2,506,385,2.08),
(194,650,330,2.20,525,392,2.08),(196,712,311,2.25,590,377,2.12),
(199,722,302,2.25,636,429,2.17),(202,702,317,2.25,634,462,2.17),
(207,633,341,2.14,579,473,2.03),(211,558,350,2.04,490,475,1.94),
(216,533,349,2.00,472,472,1.93),(221,568,353,2.03,508,475,1.95),
(224,611,340,2.08,538,443,2.02),(228,634,302,2.16,534,373,2.075),
(231,639,273,2.21,562,334,2.11),(233,631,263,2.20,554,316,2.10),
(236,616,262,2.19,519,310,2.10),(240,601,268,2.18,518,318,2.11)]
knee_path=[(1,379,401,2.23),(17,379,401,2.23),(24,383,391,2.23),
(35,379,394,2.23),(42,401,393,2.25),(50,406,392,2.24),
(60,402,388,2.25),(69,397,377,2.27),(81,375,399,2.24),
(147,372,398,2.24),(194,368,401,2.24),(202,376,379,2.27),
(208,374,388,2.28),(215,347,374,2.29),(219,348,389,2.28),
(225,353,381,2.28),(232,352,371,2.3),(240,351,382,2.29)]
for t in Aframes():
    u,v,d,ya,nod,roll=arc(seated_head,t)
    su,sv,sd,twist,x,y,turn=arc(body_path,t)
    hip=V((x,y,.566))
    man.pose(t,hip,turn,pin(t,su,sv,sd),twist,pin(t,u,v,d),orient(ya,nod,roll),.218)
    k=pin(t,*arc(knee_path,t))
    man.leg(t,0,k,V((-.042,2.168,.081)),orient(-43))
    kn=man.hips[1]+V((-.208,-.364,-.048))
    man.leg(t,1,kn,V((.098,1.89,.081)),orient(-30))
    eu,ev,ed,wu,wv,wd,ang=arc(right_path,t)
    wr=pin(t,wu,wv,wd);el=pin(t,eu,ev,ed)
    el+=V((.066,-.008,0))*arc([(21,0),(34,1),(43,1),(50,0)],t)[0]
    wr.y-=arc([(194,0),(199,.026),(201,.033),(207,0)],t)[0]
    man.arm(t,0,el,wr)
    a=radians(ang)
    reach=arc([(219,0),(228,1)],t)[0]
    farHand.pose(t,wr,V((.21+sin(a),lerp(-.49,.62,reach),-cos(a))),(-X).lerp(V((-.9,-.23,.45)),reach))
    eu,ev,ed,wu,wv,wd=arc(left_path,t)
    pocket=arc([(1,1),(12,1),(17,.46),(22,0),(51,0),(56,.4),(62,.85),
                 (67,1),(194,1),(197,0),(224,0),(229,1),(240,1)],t)[0]
    wu+=arc([(1,23),(23,15),(65,40),(80,49),(194,49),(211,10),(240,41)],t)[0]*pocket
    wv-=arc([(1,29),(15,29),(65,25),(87,22),(194,22),(225,7),(240,3)],t)[0]*pocket
    wd+=arc([(1,-.083),(16,-.079),(22,0),(67,.022),(194,.022),(204,0),(240,.033)],t)[0]*pocket
    wr=pin(t,wu,wv,wd);el=pin(t,eu,ev,ed)
    man.arm(t,1,el,wr)
    nearHand.pose(t,wr,(wr-el).normalized().lerp(V((-.8,.17,-.48)),.65*pocket)+V((-.05,-.21+.28*pocket,-.14)),Y)

# Sitting Akita. The whole sternum, ruff and paired ears follow the dip,
# while the metacarpals and the load-bearing paws stay on the raised bed.
section('02 | Akita')
canine=orient(-23)
chest=V((.182,3.31,.817))
egg('Akita.Haunch',(.343,3.61,.619),(.179,.206,.194),buff,canine,n=36)
egg('Akita.Trunk',(.27,3.48,.746),(.162,.30,.193),buff,orient(-24,-19),n=40)
egg('Akita.Breast',chest,(.164,.173,.20),buff,orient(-17,-13),n=40)
for i in (-1,1):
    st=V((.163+i*.064,3.245-i*.014,.765))
    heel=V((.147+i*.069,3.181-i*.015,.482))
    fore=loft('Akita.Foreleg',[(0,.03,.029),(.041,.03,.031),(.113,.036,.037),
             (.2,.041,.044),(.262,.056,.063),(.322,.062,.065),(.37,.042,.043)],buff,
             pos=heel,rot=basis(st-heel))
    egg('Akita.Paw',heel+V((-.011,-.024,-.017)),(.039,.064,.035),buff,orient(-12))
    egg('Akita.Hindleg',(.288+i*.125,3.52-i*.04,.602),(.080,.148,.158),buff,orient(-21,17))
    egg('Akita.Hindpaw',(.257+i*.112,3.38-i*.04,.483),(.056,.116,.053),buff,canine)
egg('Akita.Tail',(.55,3.52,.51),(.088,.254,.079),buff,orient(18))
egg('Akita.Tail tip',(.56,3.334,.50),(.068,.116,.069),buff,orient(-40))
ruff=Link('Akita.Ruff','neck',buff,n=40,profile=[
    (-.28,.11,.133),(-.16,.137,.157),(.07,.159,.164),(.29,.157,.155),
    (.55,.145,.146),(.76,.131,.132),(.889,.105,.098),(.948,.080,.072)])
skull=loft('Akita.Skull',[(-.121,.047,.063,0,.005),(-.112,.083,.085),(-.087,.109,.105),
    (-.063,.124,.114),(-.022,.132,.119),(.012,.128,.112),(.045,.119,.105,0,.004),
    (.073,.101,.089,0,.008),(.093,.077,.066,0,.01),(.105,.046,.04,0,.013),
    (.11,.013,.014,0,.014)],buff,44,.93)
loft('Akita.Muzzle',[(.065,.088,.076,0,-.029),(.10,.078,.063,0,-.037),
    (.134,.06,.049,0,-.048),(.159,.051,.04,0,-.047),(.181,.042,.034,0,-.044),
    (.192,.032,.023,0,-.043),(.195,.024,.017,0,-.042)],buff,32,.9,skull,rot=orient(0,90))
loft('Akita.Muzzle end',[(-.059,.013,.011),(-.052,.02,.017),(-.035,.025,.017),(-.02,.021,.014),
    (-.017,.014,.007)],snout,20,.78,skull,(0,-.19,0))
ears=[]
for i in (-1,1):
    e=loft('Akita.Ear',[(0,.058,.047),(.032,.056,.04),(.067,.046,.03,0,-.009),
           (.09,.034,.023,0,-.017),(.122,.013,.013,0,-.03),(.127,.005,.006,0,-.031)],buff,24,
           parent=skull,pos=(.077*i,-.004,.035))
    loft('Akita.Inner ear',[(.04,.028,.011),(.052,.036,.014),(.074,.029,.013),
        (.096,.016,.009),(.112,.005,.006)],inner,18,parent=e,pos=(0,-.037,0))
    ears.append(e)
dog_path=[
# skull x, y, depth; heading, nose dip, bank, ear splay
(1,440,102,3.093,-30,1,1,14),(12,440,102,3.093,-30,1,1,14),
(17,442,104,3.095,-32,3,1,13),(24,441,106,3.092,-34,4,0,13),
(30,440,110,3.08,-35,5,0,14),(35,438,115,3.062,-32,7,1,17),
(38,435,123,3.045,-22,12,3,21),(41,428,131,3.028,-9,17,1,25),
(46,426,138,3.02,-4,20,0,28),(52,422,141,3.01,-4,21,0,30),
(58,414,145,3.00,-2,25,0,35),(65,409,151,2.985,-2,29,-1,40),
(71,400,156,2.973,-2,32,-3,44),(80,388,165,2.954,5,36,-1,49),
(87,389,171,2.947,7,39,-2,51),(91,387,170,2.95,6,37,-4,51),
(96,380,157,2.974,-5,29,-6,42),(102,377,145,3.007,-22,21,-7,35),
(107,373,135,3.045,-36,14,-6,29),(112,373,126,3.079,-46,9,-5,19),
(118,375,118,3.118,-57,4,-4,14),(125,376,114,3.134,-65,0,-2,14),
(131,376,111,3.138,-66,-1,-2,14),(134,377,110,3.14,-60,0,0,12),
(137,381,106,3.135,-47,-1,3,10),(142,389,101,3.12,-30,0,4,8),
(147,394,99,3.115,-22,-2,4,8),
(194,404,105,3.117,-17,-1,3,10),(201,405,106,3.119,-16,0,2,10),
(207,405,108,3.115,-14,1,1,10),(215,402,111,3.112,-14,2,3,11),
(224,399,109,3.114,-11,4,3,12),(233,397,111,3.108,-9,6,3,13),
(240,395,115,3.09,-8,7,4,14)]
for t in Aframes():
    u,v,d,yaw,nod,roll,fold=arc(dog_path,t)
    p=pin(t,u,v,d);r=orient(yaw,nod,roll)
    keys(skull,t,p,r)
    ruff.pose(t,chest,p+r@V((0,.034,0)))
    for i,e in zip((-1,1),ears):
        keys(e,t,rot=orient(i*(4+fold*.67),-fold*.18,fold*i))

section('03 | Reverse angle and camera')
coal=mat('Camera | graphite',(.093,.128,.146))
steel=mat('Camera | grey alloy',(.23,.267,.293))
glass=mat('Camera | optical front',(.059,.103,.127))
detail=mat('Camera | dark recesses',(.039,.046,.048))
photog=Person('Photographer',ochre,ochreFace,.98,1.01)
rig=put("SLR",None)
box("SLR.Body",(-.011,0,.001),(.151,.064,.097),coal,.011,parent=rig)
box("SLR.Back",(-.011,.033,-.006),(.147,.011,.082),steel,.005,parent=rig)
box("SLR.Grip",(-.067,-.028,.001),(.039,.056,.092),coal,.016,parent=rig)
box("SLR.Grip pad",(-.067,-.044,.004),(.035,.034,.073),detail,.012,parent=rig)
loft("SLR.Prism",[(.038,.038,.034),(.053,.035,.035),(.067,.022,.032),
     (.070,.019,.03)],coal,32,.28,rig)
box("SLR.Eyecup",(0,.039,.055),(.041,.017,.032),detail,.005,parent=rig)
box("SLR.Hot shoe",(0,.006,.072),(.023,.028,.004),steel,.001,parent=rig)
for i in (-1,1):
    lathe('SLR.Mode dial',(.049*i,.008,.049),[(0,.013),(.008,.013),(.01,.011)],detail,parent=rig)
    lathe('SLR.Mode dial rim',(.049*i,.008,.054),[(0,.0134),(.0015,.0134)],steel,parent=rig)
    box("SLR.Lug",(.076*i-.01,.008,.026),(.012,.013,.018),steel,.003,parent=rig)
lathe('SLR.Release',(-.067,-.033,.044),[(0,.009),(.008,.009),(.009,.006)],steel,parent=rig)
lensR=orient(0,90)
lathe('SLR.Flange',O,[(.031,.044),(.037,.045),(.043,.042),(.05,.042)],steel,lensR,rig,48)
lathe('SLR.Lens tube',O,[(.042,.041),(.07,.041),(.072,.038),(.102,.037),(.108,.038),
      (.126,.038),(.128,.036),(.128,.032),(.126,.031),(.118,.031)],coal,lensR,rig,56)
for j in range(12):
    z0=.048+j*.0048
    radius=.042 if j<5 else .0385
    lathe("SLR.Rib",O,[(z0,radius-.002),(z0+.0005,radius),(z0+.003,radius),(z0+.004,radius-.002)],
          steel if j==6 else detail,lensR,rig,48)
lathe("SLR.Filter ring",O,[(.108,.0395),(.113,.0395)],steel,lensR,rig,56)
lathe("SLR.Recess",O,[(.112,.037),(.121,.032),(.121,.027),(.119,.026)],detail,lensR,rig,56)
lathe("SLR.Front element",O,[(.117,.027),(.12,.026),(.122,.019),(.123,.003)],glass,lensR,rig,56)
# The support hand stays attached below the barrel. Each curled digit is
# made of linked phalanges and a smooth pad in the close-up.
def digit(name,m,points,parent,r=.0115):
    for i,(a,b) in enumerate(zip(points,points[1:])):
        a,b=V(a),V(b)
        radius=r*(1-.07*i)
        egg(name,(a+b)*.5,(radius,radius,(a-b).length/2+radius*.66),m,basis(b-a),parent,20)
    for p in points[1:-1]: egg(name+'.Joint',p,(r*.94,)*3,m,parent=parent,n=16)
cup=put("Left hand.Lens support",None,(0,-.062,-.049),parent=rig)
egg('Left hand.Palm',(.018,.002,-.015),(.057,.047,.028),ochre,orient(15,-10,-22),cup,n=36)
egg('Left hand.Thenar',(.042,.017,.007),(.025,.036,.039),ochre,orient(8,15,-9),cup,n=28)
digit('Left hand.Thumb',ochre,[(.052,.02,.011),(.057,.005,.033),(.057,-.014,.048),(.051,-.024,.052)],cup,.0145)
for j in range(4):
    y=-.034+j*.0215;dy=abs(1.4-j)
    digit('Left hand.Finger',ochre,[(.006,y,-.019),(-.028+dy*.004,y-.004,-.003),
        (-.042+dy*.003,y-.005,.017),(-.043+dy*.003,y-.004,.045-.008*dy)],cup,.0119)
# The shutter hand takes the camera pose first. It then opens, gestures
# toward the sitter, and comes back to the top of the grip.
rh=put('Right hand.Shutter',None)
egg('Right hand.Palm',O,(.034,.045,.057),ochre,orient(-16,0,6),rh,n=32)
egg('Right hand.Thumb base',(-.003,.022,.018),(.029,.031,.045),ochre,orient(0,-15,12),rh,n=26)
rf=[]
for j in range(5):
    r=.014 if j==4 else .0126
    rf.append(([Link('Right hand.Phalanx','finger',ochre,r*(1-k*.056),r*(1-k*.056),18,rh) for k in range(3)],
               [egg('Right hand.Knuckle',O,(r*.962,)*3,ochre,parent=rh,n=18) for k in range(2)]))
def curl_right(t,openamt):
    for j,(bones,joints) in enumerate(rf):
        z=.037-j*.025
        reach=[.080,.085,.078,.066,.069][j]
        grip=[(.004,-.027,z),(.021,-.054,z),(.047,-.059,z),(.063,-.045,z)]
        spread=[(.005,-.02,z),(.035,-.022,z),(.035+reach*.41,-.025,z*1.03),
                (.035+reach*.78,-.019,z*1.11)]
        if j==0:
            grip=[(.005,-.028,.035),(.022,-.05,.056),(.046,-.047,.06),(.057,-.034,.052)]
        if j==4:
            grip=[(0,.023,.005),(.011,.044,.017),(.035,.05,.024),(.057,.05,.019)]
            spread=[(-.01,.014,.009),(-.016,.008,.047),(-.017,.002,.074),(-.017,-.002,.093)]
        points=[V(a).lerp(V(b),openamt) for a,b in zip(grip,spread)]
        for k,bone in enumerate(bones): bone.pose(t,points[k],points[k+1],Z)
        for k,joint in enumerate(joints):keys(joint,t,points[k+1])
# Lens front, orientation and roll. Yaw increases during the gesture.
camera_path=[(148,433,302,1.267,19,24,-4),(157,433,302,1.267,19,24,-4),
(164,431,301,1.267,19,24,-4),(167,431,301,1.267,19,24,-4),
(169,430,310,1.255,19,24,-4),(171,428,325,1.246,20,24,-5),
(174,428,348,1.241,21,26,-6),(176,429,363,1.236,22,28,-9),
(179,443,373,1.226,25,30,-11),(181,473,373,1.219,36,32,-12),
(184,536,372,1.236,50,29,-12),(186,563,369,1.25,55,28,-12),
(188,580,378,1.261,59,28,-14),(190,588,387,1.263,60,29,-16),
(193,570,400,1.246,54,31,-17)]
portrait=[
(148,341,191,1.524,11,26,1),(160,339,191,1.524,11,26,1),
(165,338,191,1.523,11,26,1),(168,338,185,1.524,11,24,1),
(171,337,178,1.529,12,18,1),(174,336,170,1.535,13,11,2),
(177,339,167,1.543,13,10,3),(181,346,158,1.542,15,8,8),
(184,351,156,1.536,17,7,9),(187,351,161,1.54,19,10,8),
(190,362,161,1.549,18,11,7),(193,369,167,1.56,19,12,5)]
gesture=[(178,317,329,1.20,0,0,0),(180,311,333,1.19,-6,-19,.3),
(182,286,347,1.175,-15,-20,.76),(184,280,337,1.156,-25,-20,.94),
(185,291,330,1.132,-25,-24,1),(187,340,309,1.108,-16,-21,1),
(189,366,300,1.094,-8,-24,1),(190,370,307,1.1,-8,-21,.95),
(192,391,357,1.122,3,-8,.70),(193,395,368,1.138,4,-2,.46)]
for t in range(148,194):
    def B(u,v,d): return pin(t,u,v,d,True)
    u,v,d,ya,nd,rl=arc(portrait,t)
    hp=B(u,v-14,d)
    nd+=arc([(148,10),(168,10),(174,1),(193,0)],t)[0]
    dx=arc([(148,0),(168,-6),(180,-8),(193,27)],t)[0]
    sc=B(304+dx,339,1.635)
    pel=sc+V((-.03,.072,-.509))
    photog.pose(t,pel,12,sc,10,hp,orient(ya,nd,rl),.19)
    for j,x in enumerate((-.051,.051)):
        ankle=V((photog.hips[j].x+x,1.72,.081))
        photog.leg(t,j,photog.hips[j]+V((x/2,-.06,-.44)),ankle,orient(10))
    u,v,d,ya,nd,rl=arc(camera_path,t)
    q=orient(ya,nd-5,rl); anchor=B(u,v,d)-q@V((0,-.128,0))
    keys(rig,t,anchor,q)
    cupR=orient(0,lerp(-7,1,min(1,max(0,(t-168)/10))),arc([(148,17),(166,16),(176,0),(193,-3)],t)[0])
    keys(cup,t,rot=cupR)
    support=anchor+q@(cup.location+cupR@V((.036,.018,-.029)))
    photog.arm(t,1,B(533+dx,593,1.538),support)
    grip=anchor+q@V((-.114,-.009,0))
    gu,gv,gd,gy,gr,ext=arc(gesture,t)
    release=arc([(178,0),(182,1),(191,1),(193,.80)],t)[0]
    pos=grip.lerp(B(gu-8,gv+7,gd),release)
    rot=q.slerp(orient(gy,0,gr),release)
    keys(rh,t,pos,rot)
    curl_right(t,ext)
    wrist=pos+rot@V((-.032,.014,-.023))
    photog.arm(t,0,B(104+dx,519,1.451),wrist)

section('04 | Planting and masonry')
salt=mat("Planter | chalk",(.842,.834,.777))
mortar=mat("Planter | mortar",(.483,.412,.354))
bricks=[mat('Fired clay %d'%i,c) for i,c in enumerate(((.74,.619,.50),(.68,.56,.45),(.75,.63,.53),(.70,.595,.51)))]
soil=mat("Frosted soil",(.68,.689,.635))
stem=mat("Twig",(.34,.33,.275))
sage=[mat('Winter sage %d'%i,c) for i,c in enumerate(((.34,.424,.35),(.24,.338,.293),(.416,.511,.438),(.496,.57,.49)))]
olive=[mat('Winter olive %d'%i,c) for i,c in enumerate(((.504,.536,.36),(.431,.49,.32),(.575,.618,.44)))]
C=V((.84,4.45,0))
lathe("Planter | bond",C,[(0,2.132),(.367,2.132),(.37,2.161),(.417,2.161)],mortar,n=160)
lathe("Bed | ground",C,[(.417,1.931),(.429,1.931)],soil,n=144)
# Split the cap into individual radial voussoirs, and the wall into offset courses.
def course(n,r1,r2,z,h,stagger,bevel):
    start=(pi*2/n)*(stagger+.04)
    for j in range(n):
        a=start+2*pi*j/n
        if not 2.67 < a <5.30: continue
        da=pi/n-.0008
        v=[(C.x+r*cos(a+k),C.y+r*sin(a+k),z+delta)
           for delta in [0,h] for k,r in [(-da,r1),(-da,r2),(da,r2),(da,r1)]]
        fs=[(0,3,2,1),(4,5,6,7)]+[(i,(i+1)%4,(i+1)%4+4,i+4) for i in range(4)]
        d=mesh('Radial brick',v,fs,rng.choice(bricks),False)
        soften(put('Round wall | individual brick',d),bevel,2)
for ii in range(5):
    course(60,2.11,2.149,.003+ii*.073,.069,(ii%2)/2,.003)
course(192,1.912,2.177,.365,.065,.15,.0038)
class Batch:
    def __init__(self): self.parts={}
    def tube(self,a,b,r1,r2,m,n=7,squash=1):
        v,f=self.parts.setdefault(m,([],[]))
        start=len(v);r=basis(b-a,Z)
        for p,size in ((a,r1),(b,r2)):
            for j in range(n):
                ang=j*2*pi/n
                v.append(p+r@V((size*cos(ang),size*sin(ang)*squash,0)))
        for j in range(n):
            i=start+j;l=start+(j+1)%n
            f.append((i,l,l+n,i+n))
        f+=[tuple(reversed(range(start,start+n))),tuple(range(start+n,start+n*2))]
    def leaf(self,a,b,w,m):
        v,f=self.parts.setdefault(m,([],[]))
        d=(b-a).normalized(); x=d.cross(Z).normalized()*w
        i=len(v);mid=a.lerp(b,.56)
        v.extend([a,mid-x,mid+Z*w*.63,mid+x,b])
        f.extend([(i,i+2,i+1),(i,i+3,i+2),(i+1,i+2,i+4),(i+2,i+3,i+4)])
    def build(self,name):
        for m,(v,f) in self.parts.items():
            put(name,mesh(name,v,f,m))
winter=Batch()
def shrub(x,y,z,r,h,palette):
    p=V((x,y,z))
    egg('Shrub | cushion',p+Z*h*.28,(r*.92,r*.89,h*.54),palette[0],n=12)
    for j in range(22):
        a=rand(0,pi*2)
        c=rand(.12,.98)
        axis=V((cos(a),sin(a),0))
        start=p+axis*r*c*.32
        end=p+axis*r*c+Z*(h*(1.15-c*.52)*rand(.77,1.15))
        winter.tube(start,end,.009,.004,stem,5)
        egg('Shrub | lobe',end.lerp(start,.18),(r*.29,r*.28,h*.225),rng.choice(palette),
            orient(0,rand(-23,23),rand(-30,30)),n=10)
        for k in range(9):
            tip=rand(0,2*pi)
            a0=end.lerp(start,rand(0,.41))
            a1=a0+V((cos(tip)*.063,sin(tip)*.063,rand(.051,.111)))+axis*.034
            winter.leaf(a0,a1,.019,rng.choice(palette))
for x,y,r,h in [(-.597,3.49,.244,.167),(-.377,3.347,.247,.186),(-.18,3.255,.172,.134),
                (-.823,3.94,.24,.179),(-.75,4.37,.324,.208),(.928,3.07,.317,.186),
                (1.238,3.13,.341,.217),(1.45,3.58,.412,.258),(1.338,4.023,.378,.191),
                (1.02,4.992,.41,.173),(.54,5.326,.46,.187),(-.072,5.37,.52,.181)]:
    shrub(x,y,.428,r,h,sage)
for x,y,r,h in [(-.625,4.159,.294,.355),(-.406,4.123,.304,.387),(-.166,4.155,.269,.362),
                (-.808,4.385,.212,.307),(.082,4.543,.266,.305)]:
    shrub(x,y,.428,r,h,olive)
for j in range(22):
    a=rand(2.73,5.321);rad=rand(.82,1.807)
    p=C+V((cos(a)*rad,sin(a)*rad,.43))
    egg('Frost | island',p,(rand(.14,.24),rand(.11,.21),rand(.002,.004)),salt,n=12)
winter.build('Winter foliage')

section('05 | Street, curb and shopfronts')
street=mat("Square | paving",(.635,.65,.659))
stone=mat("Square | limestone",(.805,.793,.752))
stripe=mat("Square | traffic paint",(.91,.893,.836))
cast=mat("Lamppost | cast iron",(.178,.23,.258))
window=mat('Window recess',(.294,.364,.392))
pane=mat('Window reflection',(.449,.514,.539))
trim=mat('Masonry | coping',(.548,.565,.559))
claywall=mat('Masonry | brick',(.661,.54,.48))
hydrant=mat('Hydrant',(.725,.405,.247))
box("Plaza",(0,25,-.056),(52,52,.1),street)
def slab(name,pts,z0,z1,m):
    v=[(x,y,z) for z in (z0,z1) for x,y in pts]
    n=len(pts);f=[tuple(reversed(range(n))),tuple(range(n,n*2))]
    for i in range(n):
        l=(i+1)%n;f.append((i,l,l+n,i+n))
    return put(name,mesh(name,v,f,m,False))
def line(name,a,b,w,d,m):
    length=(b-a).length
    box(name,(a+b)/2,(length,w,d),m,rot=Q(Z,atan2(b.y-a.y,b.x-a.x)))
def lamp(x,y):
    p=V((x,y,.115))
    lathe("Lamp | stepped base",p,[(0,.191),(.076,.191),(.093,.163),(.142,.153),(.169,.127),
        (.2,.127),(.207,.142),(.241,.142),(.246,.108),(.33,.089),(.39,.074),(.58,.058),(.60,.064),
        (.64,.064),(.65,.05),(3.72,.041),(3.73,.092),(3.83,.11)],cast)
    lathe("Lamp | lantern",p,[(3.83,.11),(4.17,.177),(4.2,.114)],salt,n=8)
    lathe("Lamp | crown",p,[(4.2,.19),(4.34,.05),(4.41,.019)],cast,n=8)
p0,p1=ground(-30,174,.114),ground(235,133,.114)
island=[(-11,p0.y-2),(p0.x,p0.y),(p1.x,p1.y),(-1.511,14.1),(-1.5,15),(-11,16)]
soften(slab("Curb | island",island,0,.114,stone),.061)
lamp(-2.873,13.18)
line("Parking bay",ground(-30,253),ground(363,171),.085,.01,stripe)
line("Stop marking",ground(-30,178),ground(305,141),.115,.01,stripe)
line("Stop marking",ground(456,121),ground(872,119),.094,.01,stripe)
for i in range(5):
    line("Zebra",V((-1.59+i*.64,16.85,0)),V((-2.77+i*.64,17.235,0)),.22,.006,stripe)
for j in range(8):
    p=V((rand(-5,-3.9),rand(12.1,13.2),.367))
    egg("Shrub | curb",p,(.351,.325,rand(.252,.436)),sage[j%4],n=12)
# Rounded corner on the opposite side of the roadway.
farwalk=[(-2.5,27.5),(-2.4,26.7),(-1.8,25.94),(-.9,25.56),(17,25.56),(17,36),(-2.5,36)]
soften(slab("Sidewalk",farwalk,-.01,.119,stone),.05)
box('Shop corner',(9.32,32.1,2.49),(18.66,6.92,4.8),stone)
box('Plinth',(9.32,28.56,.3),(18.7,.19,.379),trim)
for x in [.24,1.29,4.05,5.462,9.2,10.22]:
    box("Window | mullion",(x,28.427,1.96),(.087,.196,3.64),cast,.009)
for x,w in [(.727,.81),(2.81,1.46),(4.77,1.23),(7.347,3.48),(9.73,.87)]:
    low=.99 if x==2.81 else (.168 if x==4.77 else .48)
    box('Glazing',(x,28.52,1.85+low/2),(w,.197,3.65-low),window,.012)
    box('Head and sill',(x,28.37,low),(w+.064,.21,.09),cast,.011)
    box('Glass panel',(x,28.409,1.87+low/2),(w-.13,.03,3.35-low),pane if x<4.1 else cast)
    if w>2:
        for k in (-1,0,1):
            box("Pane",(x+1.111*k,28.344,1.9),(.958,.045,2.7),window)
            box('Panel inset',(x+1.111*k,28.281,1.327),(.624,.036,.98),trim)
for u,v in [(453,65),(397,62),(374,58)]: lamp(*ground(u,v,.115).xy)
p=ground(490,66,.121)
lathe("Hydrant | body",p,[(0,.141),(.096,.147),(.118,.108),(.476,.108),(.5,.139),
      (.552,.14),(.565,.113),(.634,.09),(.695,.041),(.735,.03)],hydrant)
for i in (-1,1):
    lathe("Hydrant | branch",p+Z*.38,[(0,.08),(.14,.08),(.142,.092),(.174,.092)],hydrant,orient(0,0,90*i))
lathe("Sign pole",ground(325,56,.01),[(0,.023),(2.45,.023)],trim)
box("Far sidewalk",(-10,42,.11),(21,8,.22),stone)
box("Rear shops",(-9,49,4),(27,8,8),trim)
for i in range(18):
    box('Far windows',(-19+i*1.15,44.909,2.13),(.91,.12,3.6),pane)
for u in (33,113,172,231):
    p=ground(u,39,.214)
    lathe("Tree | far trunk",p,[(0,.201),(.701,.168),(5,.123)],stem,n=10)
for i in (-2,-1,0):
    box("Street bench",(-9+i*2,37.5,.72),(1.75,.61,.095),trim,.021)
    for k in (-1,1): box('Bench base',(-9+i*2+.66*k,37.5,.47),(.071,.52,.487),cast)

# Backdrop in the reverse field. Two separate eaves, window openings and
# low relief masonry frame the low, irregular forks of the bare trees.
section('06 | Reverse | facades')
timber=mat('Tree | grey bark',(.271,.271,.251))
eave=mat('Roof | flashed eaves',(.341,.377,.396))
def back(u,v,y): return pin(148,u,v,y,True)
def masonry(name,a,b,c,d,m,w=.03):
    # Face with a vertical thickness, along an oblique street frontage
    vv=[a,b,c,d]+[p+V((0,w,0)) for p in (a,b,c,d)]
    return put(name,mesh(name,vv,[(0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)],m,False))
backA=back(70,162,22.6);backB=back(920,114,19.8)
def rim(name,a,b,h,shift,m,depth=.23):
    a=a-Y*depth+Z*shift;b=b-Y*depth+Z*shift
    masonry(name,a-Z*h,b-Z*h,b,a,m,depth+.03)
masonry('Far building',backA-Z*8,backB-Z*8,backB,backA,claywall,.84)
rim('Parapet',backA,backB,.135,.035,trim,.18)
rim('String course',backA,backB,.098,-.89,bricks[3],.09)
for i in range(7):
    p=backA.lerp(backB,.035+.14*i)
    for k in range(2):
        c=p-Z*(2.31+2.66*k)
        box('Tall window | surround',c-Y*.042,(1.014,.168,1.88),eave,.014)
        box('Tall window | shadow',c-Y*.134,(.912,.049,1.781),window)
        for j in [-1,1]:
            for h in [-1,1]:
                box('Tall window | lights',c+V((.218*j,-.17,.406*h)),(.39,.04,.776),pane)
        for j in [-1,1]:
            box('Tall window | lintel',c-Z*.94*j-Y*.107,(1.145,.28,.106),trim)
a=back(-120,116,8.1);b=back(310,302,12.1)
masonry("Corner house",a-Z*5,b-Z*5,b,a,bricks[0],.93)
rim('Fascia',a,b,.139,.031,eave)
rim('Gutter',a,b,.058,.058,cast,.294)
rim('Dormer',a,b,.37,.391,trim,.077)
rim('Lead flashing',a,b,.069,.422,cast,.123)
for j in (.249,.689):
    c=a.lerp(b,j)-Z*.416
    rim("Recess",c-X*.397,c+X*.397,1.431,0,cast,.092)
    rim("Lintel",c-X*.472,c+X*.472,.162,.152,salt,.137)
    rim("Window",c-X*.324,c+X*.324,1.194,-.072,pane,.148)
rim('Canopy',back(-30,346,7.47),back(334,295,9.075),.384,.016,claywall,.306)
twigs=Batch()
def branch(a,b,r,depth):
    d=b-a
    mid=a.lerp(b,.51)+V((rand(-.08,.08),rand(-.1,.1),rand(-.04,.04)))*d.length
    twigs.tube(a,mid,r,r*.88,timber,8)
    twigs.tube(mid,b,r*.89,r*.68,timber,8)
    if depth:
        for side in (-1,1):
            nextd=(orient(rand(-12,12),rand(-22,22),side*rand(9,32))@d+Z*.141)*rand(.54,.81)
            branch(b,b+nextd,r*rand(.49,.724),depth-1)
        if depth>1:
            branch(mid,mid+(orient(0,rand(-17,17),rand(-54,54))@d)*.62,r*.359,depth-2)
for z,lst in [(10.4,[(654,557),(628,365),(647,259),(714,186),(771,77)]),
              (13.1,[(553,526),(522,343),(542,222),(534,122),(500,46)]),
              (15.3,[(410,570),(395,390),(343,282),(269,198),(209,104)]),
              (11.4,[(630,590),(702,477),(758,397),(827,297)])]:
    pts=[back(u,v,z+rand(-.25,.25)) for u,v in lst]
    for j,(a,b) in enumerate(zip(pts,pts[1:])):
        twigs.tube(a,b,.149*.73**j,.149*.73**(j+1),timber,10)
        if j>0:
            for side in (-1,1):
                branch(b,b+V((side*rand(.221,.837),rand(-.432,.392),rand(.464,1.067))),
                        .076*.68**j,4)
twigs.build('Branching crowns')
# The extreme left edge in A occasionally catches the photographer's
# bent arm. Only local segments in the gate are visible here.
section('07 | Near occlusion')
edge1=Link("Photographer.Right elbow",'arm',ochre,1.05,1.05)
edge2=Link("Photographer.Right forearm",'fore',ochre,1.04,1.04)
edge_path=[(1,29,281),(9,22,292),(17,20,292),(27,49,260),(31,49,240),
    (40,12,226),(48,-15,239),(58,-7,237),(66,26,209),(71,10,202),
    (77,-8,189),(147,-80,192),(194,-52,232),(216,-8,235),(221,17,224),
    (228,20,203),(240,18,205)]
for t in Aframes():
    x,y=arc(edge_path,t)
    el=pin(t,x-61,y,1.109)
    edge1.pose(t,pin(t,x-269,y+143,.968),el)
    edge2.pose(t,el,pin(t,x-143,y-174,1.322))

section('08 | Foot traffic')
peds=[mat('Pedestrian | %02d'%i,c) for i,c in enumerate([
    (.346,.382,.421),(.236,.276,.32),(.274,.322,.293),(.422,.367,.316),
    (.364,.372,.324),(.285,.311,.367),(.555,.261,.236),(.303,.355,.394),
    (.216,.237,.284),(.484,.427,.387),(.398,.43,.412),(.335,.335,.372)])]
stoneface=mat('Pedestrians | frontal plane',(.528,.542,.512))
hide=mat('Carry bags | slate',(.196,.211,.235))
def passer(name,ci,path,phase,cycle=24,bag=-1,fast=False,scale=1,sidebag=False,B=False):
    # Path landmarks are ground intercepts. Footprints are sampled on the
    # route at the mid-stance times of each leg, held for the support phase,
    # and joined by a lifted swing arc. Upper bodies twist against the stride.
    m=peds[ci]
    first=len(group.objects)
    actor=Person(name,m,stoneface,.96,1,True)
    palms=[egg(name+'.Hand',O,(.044,.035,.082),m,n=12) for i in range(2)]
    if bag>=0:
        handle=put(name+'.Bag pivot',None)
        height=.23 if not sidebag else .25
        width=.384 if not sidebag else .391
        box(name+'.Bag',(0,0,-height/2-.107),(.135,width,height),hide,.035,parent=handle)
        for jh in (-1,1):
            box(name+'.Handle',(0,jh*.061,-.062),(.023,.02,.166),hide,.006,orient(0,-jh*35),handle)
        box(name+'.Seam',(0,0,-.143),(.143,width+.004,.015),cast,.004,parent=handle)
    # Perspective compression at the far crossing.
    k=1 if B else [.86,.86,.785,.787,.91,.86,.877,.853,.92,.87,.86][ci]
    parts=list(group.objects)[first:]
    walkRoot=put(name+'.Walk',None)
    for o in parts:
        if o.parent is None: o.parent=walkRoot
    walkRoot.scale=(k,k,k)
    def root(t):
        if B:
            u,v,d=arc(path,t)
            return back(u,v,d)-Z*(scale*1.714)
        u,v=arc(path,t)
        g=pin(max(1,t),u,v,None,z=0)
        if g.x < -1.56 and g.y>p0.y+(g.x-p0.x)*(p1.y-p0.y)/(p1.x-p0.x)-.08:
            g.z=.115
        if g.y>25.49 and g.x>-2.5:g.z=.12
        return g
    def direction(t):
        v=root(t+3)-root(t-3)
        v.z=0
        if v.length<.0001:
            t=max(path[0][0]+1,min(path[-1][0]-1,t))
            v=root(t+3)-root(t-3);v.z=0
        return v.normalized()
    def footprint(t,j):
        fwd=direction(t)
        return root(t)+Z*.081+(Z.cross(fwd))*(.089*(2*j-1))
    fstart,fend=path[0][0],path[-1][0]
    frames=[*range(fstart,fend,2),fend]
    for t in frames:
        p=root(t); fwd=direction(t);side=Z.cross(fwd)
        keys(walkRoot,t,p*(1-k))
        yaw=atan2(fwd.x,-fwd.y)*180/pi
        angle=2*pi*((t-phase)/cycle)
        lean=.101 if fast else .037
        sway=cos(angle)
        hip=p+Z*(scale*.936+(.043 if fast else .023)*cos(2*angle))+.025*side*sway
        sc=hip+Z*(scale*.492)+fwd*lean
        headp=sc+fwd*(lean+.024)+Z*.184
        actor.pose(t,hip,yaw+5*sin(angle),sc,yaw-9*sin(angle),headp,
                   orient(yaw-5*sin(angle)+4,11 if fast else 4),.195)
        for j in range(2):
            i=2*j-1
            h=((t-phase)/cycle+j*.5+.25)%1
            plant=t+(0.25-h)*cycle
            left=footprint(plant,j)
            right=footprint(plant+cycle,j)
            f=max(0,h*2-1)
            ankle=left.lerp(right,f*f*(3-2*f))+Z*((.211 if fast else .096)*sin(pi*f))
            A=actor.hips[j]
            u=(ankle-A).normalized()
            pole=(fwd-u*fwd.dot(u)).normalized()
            knee=A.lerp(ankle,.5)+pole*sqrt(max(.0004,(.454*scale)**2-((ankle-A).length/2)**2))
            actor.leg(t,j,knee,ankle,orient(yaw+i*5,29*sin(2*pi*f)))
            a=actor.shoulders[j]
            reach=sin(angle)*i*(.19 if fast else .115)
            e=a+fwd*(reach-.04)+side*(.046*i)-Z*(.273 if fast else .304)
            w=e+fwd*(reach+.232 if fast else reach+.083)-Z*(.042 if fast else .257)
            if j==bag:
                e=a+.046*i*side-fwd*.056-Z*.306
                w=e+fwd*(.097+reach*.43)-.252*Z
                if sidebag: w=e+fwd*.219+Z*.069
                keys(handle,t,w+side*(i*.054)-Z*.054,orient(yaw,reach*64,3*i))
            actor.arm(t,j,e,w)
            keys(palms[j],t,w+(w-e).normalized()*.049,basis(w-e))
passer('01 | From lamppost',0,[(1,222,161),(35,303,149),(69,367,133),(88,409,129),
        (120,507,116),(147,574,106),(194,700,95),(240,817,88)],5,23,1)
passer('02 | Crossing',1,[(1,370,127),(16,386,125),(36,387,126),(52,392,123),
        (72,403,121),(106,454,115),(147,567,101),(194,691,94),(240,788,89)],8,27,scale=1.035)
passer('03 | Pair with handbag',2,[(1,590,95),(37,501,106),(70,397,115),(98,282,121),
        (122,213,124),(147,146,131),(194,9,141),(211,-57,143)],11,23,0,scale=.937)
passer('04 | Companion',3,[(1,626,94),(37,541,104),(70,447,111),(98,328,118),
        (122,258,123),(147,198,129),(194,68,142),(225,-61,144)],6,24,1,scale=.939,sidebag=True)
passer('05 | Brisk diagonal',4,[(1,885,168),(15,684,181),(30,518,193),(44,340,201),
        (58,164,211),(69,26,220),(78,-109,227)],0,18,fast=True)
passer('06 | Briefcase',5,[(1,-95,167),(36,-23,154),(57,39,149),(79,85,135),
        (113,202,123),(147,316,117),(194,466,96),(240,615,86)],17,26,1)
passer('07 | Red and handbag',6,[(1,-634,420),(62,-83,283),(75,-6,266),(88,69,235),
        (105,165,205),(127,254,169),(147,330,152),(194,461,129),(240,562,115)],8,26,0,scale=.954,sidebag=True)
passer('08 | Dark blue bag',7,[(1,-1330,391),(147,-103,221),(194,319,163),(210,433,149),
        (224,539,137),(240,658,128)],17,21,1,scale=.943,sidebag=True)
passer('09 | Left foreground',8,[(1,-1474,459),(194,-177,304),(205,-86,284),(214,7,258),
        (227,92,232),(240,198,214)],8,24)
passer('10 | Beside hydrant',9,[(1,336,61),(47,376,60),(91,415,58),(147,491,60),(194,572,69),(240,675,80)],18,23,scale=.947)
passer('11 | Far crossing',10,[(1,928,104),(147,671,97),(194,455,81),(240,295,68)],9,24,scale=1.02)
passer('12 | Reverse passer',11,[(148,3000,405,3.2),(179,878,408,3.2),
       (181,692,403,3.2),(184,535,393,3.2),(189,205,392,3.2),(193,-70,400,3.2)],9,19,B=True)

s.frame_set(1)
s.camera=cams[0]
s.render.image_settings.media_type = 'VIDEO'
s.render.ffmpeg.format = 'MPEG4'
s.render.ffmpeg.codec = 'H264'
s.render.ffmpeg.constant_rate_factor = 'MEDIUM'
s.render.ffmpeg.audio_codec = 'NONE'
s.render.filepath = str(Path(__file__).resolve().parent / 'L2.mp4')
s.render.use_file_extension = True
# FINAL RENDER
assert s.render.engine=='BLENDER_WORKBENCH'
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / 'scene.blend'))
bpy.ops.render.render(animation=True)
