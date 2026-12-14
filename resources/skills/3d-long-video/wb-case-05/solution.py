"""CASE 05 | 10 seconds on the dealing floor.
Rebuild with Blender 5.2.2 in background / factory startup.
All distances in metres. Performance notes use 1-based film frames.
No plates, external rigs, assets, text files or python packages are loaded.
"""
from pathlib import Path
import math
from math import sin, cos, atan, atan2, radians as rad, degrees, pi, sqrt
from mathutils import Matrix, Vector, Quaternion
import bpy

REPRESENTATION = "G2"

# CAPTION
TIER_CAPTION_V3 = {'tier': 'L2',
 'caption_v3': {'overview': '写实剧情片风格，冷灰和青蓝色的开放式证券办公室里，顶灯与窗外白光交织。浅色方柱间排列着老式电脑和办公桌，西装衬衫的职员密集分布。人群中一名穿灰夹克的深肤色男子，脸上和脖子上沾有零星白点。',
                'watermark': None,
                'bgm': None,
                'shots': [{'shot_index': 1,
                           'start_time': 0,
                           'end_time': 6.46,
                           'description': '正中穿过办公区的是一名三十多岁的深肤色男子。黑色短卷发，唇上和下巴留着短胡须，眉间微蹙，脸颊、额头和颈侧有白色斑点。银灰色薄夹克敞开，面料有细密褶皱和微光，内搭白色罗纹背心。左下方的男子发际线偏高，穿灰褐色西装，右后方短发男子穿深色西服、白衬衫，身前有白色文件。方柱旁是浅色桌面和厚壳电脑。后墙有一排黑边白底圆钟，浅色双扇门上嵌着窄窗，黑底电子牌上有绿色的<text>1/8</text>、<text>274</text>、<text>16</text>、<text>1/4</text>、<text>1/2</text>和<text>115</text>。'},
                          {'shot_index': 2,
                           'start_time': 6.46,
                           'end_time': 9.08,
                           'description': '交易办公室里挤满了忙碌的职员。近处桌边的男子头发短而微卷，穿灰蓝色西装，脸旁是黑色有线听筒，手边有笔和白纸。紧邻他右侧的女子留着齐肩金发，身穿紫红色长袖收腰连衣裙，袖口宽松，身前有浅色小纸条。远处过道右侧是穿米灰色花纹裙的长发女子，旁边的男子穿浅蓝衬衫和深色长裤。另一排桌前的黑发男子留着细胡子，米色衬衫袖子卷至肘下，配灰色花纹领带，身边有粉色单据。右前方男子黑发向后梳，穿黑西装、白衬衫和暗红花纹领带，神色严肃。后排深蓝西装男子手边的黄色单据很醒目。窗光明亮，桌上密布米白厚壳绿屏电脑、文件架、杯子、金属网罩小风扇与折臂台灯。'},
                          {'shot_index': 3,
                           'start_time': 9.08,
                           'end_time': 10,
                           'description': '中央的灰夹克男子仍在人群中。短卷发乌黑，鬓角和下颌有细短胡茬，额头与面颊泛着汗光，眼下微垂，嘴唇略张，脖子上有细长的白色印痕。夹克肩头有深色滚边和缝线。左边靠前的年轻男子头发浅棕偏金，穿浅蓝色衬衫。左后方方柱前的男子是黑色西装、白衬衫，胸前有几张白纸。右侧可见灰色与藏蓝色西装的职员。背景柔和虚化，黑底绿字电子牌和一排圆形挂钟位于浅灰墙面上方。'}]},
 'reference_role': '白模参考视频 V1 '
                   '严格用于还原人物肢体动作与关节姿态、手脚接触时机、相对位置、动作时序和镜头运动。人物相貌、服装、道具与环境的真实外观、材质、光照和画面质感以文字描述为准，呈现符合文字描述画风、色彩与材质细节的目标画面。禁止复制白模的灰白色外观、简化几何形状、材质、照明和渲染风格。',
 'audit': {'tier': 'L2',
           'proxy_verified': True,
           'omitted_conflicts': ['密集人群中远处被遮挡的个别职员未逐人区分，边缘处人流、次要交谈和手势为近似。',
                                 '行情牌内容按可辨数字分段变化，无法辨认的滚动字母和电脑屏幕细字未逐字还原。',
                                 '左侧年轻职员耳旁的铅笔、部分电话线及桌面杂件省略，个别边缘职员仅短暂可见。',
                                 '粉色单据后段被前景遮挡，放置时刻与摊开角度根据前后可见位置估计。'],
           'subjects': [{'anchor': '首尾两段正中央、浅色方柱前', 'appearance': '三十多岁深肤色男子，黑短卷发、短髭和下巴胡须，银灰薄夹克、白背心，脸颈有白点。'},
                        {'anchor': '开头左下角近处，中央男子身后', 'appearance': '深发、发际线较高，灰褐色西装、白衬衫的男子。'},
                        {'anchor': '开头右后方，胸前白色文件上方', 'appearance': '深棕短发男子，深色西装、浅色衬衫、灰领带。'},
                        {'anchor': '首段左侧方柱之后、白色纸张上方', 'appearance': '深色短发男子，深蓝西装配酒红色领带。'},
                        {'anchor': '钟表下方靠左、黑色听筒旁', 'appearance': '浅棕发中年男子，白衬衫、深蓝领带。'},
                        {'anchor': '首段左侧白衬衫男子身前', 'appearance': '深棕色卷发女子，浅色上衣。'},
                        {'anchor': '首段右边缘近处、后在过道右侧', 'appearance': '短棕发男子，灰蓝色西装、白衬衫和红色条纹领带。'},
                        {'anchor': '首段末尾右下方背对过道', 'appearance': '黑色齐颈短发，白色上衣。'},
                        {'anchor': '首段末尾左侧立柱前', 'appearance': '深色短发的年轻男子，深色西装、浅色衬衫和领带。'},
                        {'anchor': '第二段近处桌边黑色听筒旁', 'appearance': '棕色短卷发男子，灰蓝西装、浅色衬衫。'},
                        {'anchor': '第二段近桌职员右侧，过道前端', 'appearance': '金色及肩发女子，紫红收腰长袖裙，袖口有褶。'},
                        {'anchor': '第二段右后方靠桌沿', 'appearance': '深棕长发女子，浅灰褐色花纹连衣裙，深色鞋。'},
                        {'anchor': '第二段窗前过道中央', 'appearance': '浅棕发男子，浅蓝衬衫、深色长裤，背朝近处。'},
                        {'anchor': '第二段右边的绿屏电脑前、粉色纸条旁', 'appearance': '黑发、上唇留细胡子的男子，米色衬衫、灰色花纹领带、深色西裤。'},
                        {'anchor': '第二段右前方，在米色衬衫男子之前', 'appearance': '黑发后梳男子，脸形瘦长，黑色西装、白色衬衫和暗红花纹领带。'},
                        {'anchor': '第二段米色衬衫男子左后侧的桌边', 'appearance': '浅棕短发男子，深西装、白衬衫、斜纹领带。'},
                        {'anchor': '第二段后排醒目的黄色单据旁', 'appearance': '黑发男子，深蓝西装和浅色衬衫。'},
                        {'anchor': '第二段最右侧后排文件旁', 'appearance': '灰白短发的年长男子，灰色西装、条纹领带。'},
                        {'anchor': '第二段窗边各排终端机后方', 'appearance': '多名成年职员，深色外套、白色或淡蓝色衬衫，间有青绿色套装。'},
                        {'anchor': '末段左侧近处', 'appearance': '年轻男子，浅棕偏金的短发，淡蓝色衬衫。'},
                        {'anchor': '末段左后方方柱前、白纸上方', 'appearance': '深短发男子，黑西装、白衬衫、深色领带。'},
                        {'anchor': '末段左侧背朝近处', 'appearance': '短棕发男子，藏青西装、白色衬衫领。'},
                        {'anchor': '末段右下方，灰夹克男子身后', 'appearance': '深肤色短发男子，浅灰褐色西装。'},
                        {'anchor': '末段右侧，挂钟下方', 'appearance': '深棕发男子，深色西装、白衬衫、暗红领带。'},
                        {'anchor': '首段柱子之间、明亮窗前', 'appearance': '浅色衬衫和深色正装的成年职员，有深色和灰白色短发。'},
                        {'anchor': '首段左边缘、行情牌下方方柱旁', 'appearance': '深发男子，暗色外套、红色帽子。'},
                        {'anchor': '第二段左侧各排办公桌之间', 'appearance': '短发男性职员，白色或浅蓝衬衫搭配深色西装和领带。'},
                        {'anchor': '第二段右后侧装饰画旁', 'appearance': '短棕发女子，浅褐色上衣。'},
                        {'anchor': '第二段后方玻璃隔断处', 'appearance': '深灰或黑西服、浅色衬衫的几名成年职员。'},
                        {'anchor': '末段明亮顶灯下、圆钟附近', 'appearance': '浅色衬衫和深色西服的成年职员，发色以深棕和黑色为主。'}]}}

out = Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.name = 'Trading floor | 24 fps'
sc.render.engine = 'BLENDER_WORKBENCH'
sc.render.resolution_x, sc.render.resolution_y = 1024,576
sc.render.resolution_percentage = 100
sc.render.fps = 24
sc.frame_start, sc.frame_end = 1,240
sc.render.image_settings.media_type = 'VIDEO'
sc.render.ffmpeg.format = 'MPEG4'
sc.render.ffmpeg.codec = 'H264'
sc.render.ffmpeg.constant_rate_factor = 'MEDIUM'
sc.render.ffmpeg.audio_codec = 'NONE'
sc.render.filepath = str(out/'L2.mp4')
sc.view_settings.view_transform = 'Standard'
sc.display.render_aa = 'FXAA'
sh = sc.display.shading
sh.light = 'STUDIO'
sh.studio_light = 'paint.sl'
sh.color_type = 'MATERIAL'
sh.show_object_outline = False
sh.show_specular_highlight = False
sh.show_shadows = False
sh.show_cavity = True
sh.cavity_type = 'SCREEN'
sh.curvature_ridge_factor = 0.48
sh.curvature_valley_factor = 1.4
sc.world=bpy.data.worlds.new('Fill')
sc.world.color=(.81,.83,.85)
V=Vector
X,Y,Z=V((1,0,0)), V((0,1,0)), V((0,0,1))
O=V((0,0,0))
I=Matrix.Identity(3)

def rx(a): return Matrix.Rotation(rad(a),3,'X')
def ry(a): return Matrix.Rotation(rad(a),3,'Y')
def rz(a): return Matrix.Rotation(rad(a),3,'Z')
def clamp(v,a,b): return max(a,min(v,b))
def mix(a,b,t): return a+(b-a)*t

def curve(f,keys):
    """Non-overshooting Hermite interpolation. Columns are independent."""
    if f<=keys[0][0]: return keys[0][1:]
    if f>=keys[-1][0]: return keys[-1][1:]
    i=1
    while f>keys[i][0]: i+=1
    a,b,c,d=[keys[j] for j in (max(0,i-2),i-1,i,min(len(keys)-1,i+1))]
    dt=c[0]-b[0]
    t=(f-b[0])/dt
    def slope(m,n):
        return 0 if m*n<=0 else 2*m*n/(m+n)
    def herm(k):
        m=(b[k]-a[k])/max(1,b[0]-a[0])
        n=(c[k]-b[k])/dt
        r=(d[k]-c[k])/max(1,d[0]-c[0])
        return mix(b[k],c[k],t*t*(3-2*t))+dt*t*(1-t)*((1-t)*slope(m,n)-t*slope(n,r))
    return [herm(k) for k in range(1,len(b))]

def group(name):
    global coll
    coll=bpy.data.collections.new(name)
    sc.collection.children.link(coll)

def make(name,mesh):
    ob=bpy.data.objects.new(name,mesh)
    coll.objects.link(ob)
    return ob

def mat(n,hexcode):
    m=bpy.data.materials.new(n)
    m.diffuse_color=(*[(int(hexcode[k:k+2],16)/255)**2.2 for k in (0,2,4)],1)
    m.roughness=1
    return m

ivory=mat('Porcelain','f2f2eb')
paper=mat('Paper','fffff7')
desk=mat('Limestone','dfdcd0')
silver=mat('Brushed aluminium','aebac1')
slate=mat('Steel','72818c')
screen=mat('Recess','35454c')
tube=mat('Phosphor','658e8c')
digit=mat('Display lines','bbe0c7')
lit=mat('Daylight','ffffff')
wall=mat('Plaster','d4dde0')
niche=mat('Alcove','acbfc4')
carpet=mat('Felt','adb3ba')
folder=mat('Folder','bda484')
rose=mat('Order slip','e7b6ae')
yellow=mat('Call slip','f9d070')
bluefile=mat('In tray','75889c')
ink=mat('Bakelite','33404e')
black=mat('Gate','000000')

class Parts:
    """Compound geometry. The set is batched into meshes by workstation."""
    def __init__(self):
        self.v=[]; self.f=[]; self.mi=[]; self.ms=[]; self.sm=[]
    def add(self,v,f,m,p=O,R=I,smooth=False):
        if m not in self.ms: self.ms.append(m)
        idx=self.ms.index(m)
        n=len(self.v)
        self.v.extend([V(p)+R@V(q) for q in v])
        self.f.extend([tuple(n+i for i in face) for face in f])
        self.mi.extend([idx]*len(f))
        self.sm.extend([smooth]*len(f))
    def box(self,p,d,m,R=I):
        x,y,z=[i*.5 for i in d]
        self.add([(-x,-y,-z),(x,-y,-z),(x,y,-z),(-x,y,-z),
                  (-x,-y,z),(x,-y,z),(x,y,z),(-x,y,z)],
                 [(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],m,p,R)
    def rings(self,rows,m,p=O,R=I,n=24,smooth=True):
        # z, radii x/y, centre y
        v=[]; f=[]
        for k,(z,x,y,off) in enumerate(rows):
            for i in range(n):
                a=2*pi*i/n
                v.append((sin(a)*x,off-cos(a)*y,z))
                if k:
                    j=(k-1)*n+i; l=(k-1)*n+(i+1)%n
                    f.append((j,l,l+n,j+n))
        f.extend([tuple(reversed(range(n))), tuple(range(len(v)-n,len(v)))])
        self.add(v,f,m,p,R,smooth)
    def cyl(self,p,r,h,m,R=I,n=24):
        self.rings([(-h*.5,r,r,0),(h*.5,r,r,0)],m,p,R,n,False)
    def rod(self,a,b,r,m,n=10):
        a,b=V(a),V(b); w=b-a
        self.cyl((a+b)/2,r,w.length,m,w.to_track_quat('Z','Y').to_matrix(),n)
    def orb(self,p,d,m,R=I,n=16):
        self.rings([(d[2]*sin(k*pi/16),d[0]*cos(k*pi/16),d[1]*cos(k*pi/16),0)
                    for k in (-7.98,-7,-5,-3,-1,1,3,5,7,7.98)],m,p,R,n)
    def build(self,name):
        me=bpy.data.meshes.new(name)
        me.from_pydata(self.v,[],self.f)
        for m in self.ms: me.materials.append(m)
        me.polygons.foreach_set("material_index",self.mi)
        me.polygons.foreach_set("use_smooth",self.sm)
        me.update()
        return me
    def place(self,name,p=O,R=I):
        ob=make(name,self.build(name))
        ob.location=p; ob.rotation_euler=R.to_euler()
        return ob

# Each setup keeps a fixed focal length. Pitch is specified by horizon
# scanline. A and C use the same floor and the same five-clock wall.
first_pan=[
 (1,-52.94,274),(7,-52.6,280),(13,-51.65,284),(19,-49.86,292),
 (22,-48.79,295),(28,-46.56,283),(31,-45.58,274),(34,-44.32,272),
 (37,-42.43,268),(41,-39.51,258),(46,-35.64,251),(49,-33.98,250),
 (53,-32.16,252),(58,-29.44,259),(62,-25.66,265),(67,-22.61,278),
 (73,-19.42,287),(79,-15.43,290),(83,-12.48,293),(88,-9.19,292),
 (93,-6.03,290),(97,-4.61,290),(103,-2.45,289),
 (110,-.90,291),(116,-.07,294),(120,0,292),(127,-.48,287),
 (132,-1.14,285),(138,-2.25,287),(145,-3.65,293),(155,-5.84,292)]
desk_pan=[
 (156,29.34,173),(158,29.14,175),(161,28.1,180),(166,24.75,187),
 (171,19.6,190),(176,13.28,194),(181,6.52,194),(186,0,191),
 (191,-4.98,197),(196,-8.72,208),(201,-12.87,213),
 (206,-17.02,209),(211,-19.91,206),(214,-20.58,205),
 (216,-20.32,206),(218,-19.41,208)]
return_pan=[(219,-4.1,269),(223,-3.05,276),(227,-1.42,270),
            (231,-.09,264),(235,.96,264),(240,1.84,272)]

class Cam:
    def __init__(self,t):
        if t<156:
            self.a,h=curve(t,first_pan)
            s=(120-t)*.033
            self.p=V((.23*s+.085*s*s,s,1.635))
            self.f=1930
        elif t<=218:
            self.a,h=curve(t,desk_pan)
            self.p=V((60,0,1.40))
            self.f=1450
        else:
            self.a,h=curve(t,return_pan)
            self.p=V((0,-3.10-(t-219)*.032,1.63))
            self.f=2100
        self.T=rz(self.a)
        self.R=self.T@rx(90-degrees(atan((288-h)/self.f)))
    def unproject(self,x,y,depth):
        return self.p+self.R@V(((x-512)*depth/self.f,(288-y)*depth/self.f,-depth))
    def plane(self,x,y,z):
        v=self.unproject(x,y,1)-self.p
        return self.p+v*((z-self.p.z)/v.z)
    def xy(self,x,d,z):
        v=self.p+self.T@V(((x-512)*d/self.f,d,0))
        v.z=z
        return v

group('00 • Camera & scope gate')
cam=make('Dolly • pan • return',bpy.data.cameras.new('Gate 36 mm'))
cam.data.sensor_width=36
cam.data.sensor_fit='HORIZONTAL'
cam.data.clip_start=.025
cam.data.clip_end=30
sc.camera=cam
gate=Parts()
for side in [-1,1]:
    gate.box((0,side*(212+80)*.1/1024,.0),(.16,160*.1/1024,.000001),black)
mask=gate.place('2.415 : 1 | top & bottom matte')
mask.parent=cam
for f in range(1,241):
    c=Cam(f)
    cam.location=c.p
    cam.rotation_euler=c.R.to_euler()
    cam.data.lens=c.f*36/1024
    mask.location.z=-.1*c.f/1024
    for obj,paths in [(cam,['location','rotation_euler']),(cam.data,['lens']),(mask,['location'])]:
        for path in paths: obj.keyframe_insert(data_path=path,frame=f)
for t,label in [(1,'Floor'),(156,'Order desks'),(219,'Return')]: sc.timeline_markers.new(label,frame=t)

# Articulated uncostumed figures. Centre of the skull is the tracking
# landmark. Positive yaw means looking to screen right. The shoulder line
# rotates independently and all limbs are solved in 3-space.
group('01 • Performers')
lead=mat('Visitor | kiln clay','cd885f')
runner=mat('Dispatch | taupe','a88b7a')
blue=mat('Broker | blue slate','537695')
fog=mat('Clerk | porcelain blue','bad2da')
sage=mat('Analyst | sage','80aaa1')
khaki=mat('Order desk | sand','d8ba8a')
mauve=mat('Aisle | mulberry','a06c8c')
ocean=mat('Caller | petrol','44777e')
charcoal=mat('Foreground broker | indigo','465674')
lilac=mat('Messenger | heather','a398b3')
steel=mat('Telephones | steel','758fa6')
peach=mat('Orders | ochre','c79272')
grey=mat('Staff | pewter','949eaa')
celadon=mat('Staff | celadon','a9c0af')
pale=mat('Staff | shell','d4c7b7')

def cranium(m):
    # Superelliptic cross-sections, truncated by a single planar front.
    # One matte clay cut denotes the facing direction. No facial features.
    b=Parts()
    rows=[(-.121,.012,.018,-.047),(-.117,.031,.038,-.044),
          (-.108,.046,.055,-.038),(-.091,.056,.068,-.028),
          (-.068,.066,.078,-.020),(-.045,.075,.088,-.010),
          (-.019,.081,.097,0),(.005,.083,.099,.003),
          (.030,.083,.098,.004),(.051,.081,.093,.005),
          (.069,.076,.086,.006),(.086,.066,.075,.006),
          (.101,.052,.061,.005),(.112,.036,.044,.005),
          (.119,.020,.024,.004),(.122,.004,.005,.004)]
    plane=-.086
    n=56
    v=[];fa=[];edges=[]
    for k,(z,x,y,off) in enumerate(rows):
        cut=math.acos(min(1,(off-plane)/y))
        for i in range(n+1):
            a=cut+(2*pi-2*cut)*i/n
            v.append((x*sin(a),off-y*cos(a),z))
            j=len(v)-1
            if k and i: fa.append((j-n-2,j-n-1,j,j-1))
        if cut>0: edges.append(k)
    b.add(v,fa,m,smooth=True)
    # Surface is coplanar across all rows. Close the transitions at the
    # inset's two tips and the tiny end rings.
    tint=mat('Front plane | '+m.name,'ffffff')
    tint.diffuse_color=tuple(min(1,x*1.32+.103) for x in m.diffuse_color[:3])+(1,)
    for k in range(1,len(rows)):
        a=(k-1)*(n+1); d=k*(n+1)
        if k in edges or k-1 in edges:
            b.add([v[a+n],v[a],v[d],v[d+n]],[(0,1,2,3)],tint if k in edges and k-1 in edges else m)
    b.add(v[:n], [tuple(reversed(range(n)))],m)
    b.add(v[-n-1:-1], [tuple(range(n))],m)
    return b

meshlib={}
def bodypart(m,kind,female=False):
    key=(m,kind,female)
    if key in meshlib: return meshlib[key]
    b=Parts()
    if kind=='head': b=cranium(m)
    elif kind=='chest':
        w=.89 if female else 1
        b.rings([(z,x*w,y,o) for z,x,y,o in [
           (-.006,.127,.097,0),(.034,.141,.104,0),(.093,.139,.098,0),
           (.146,.142,.102,0),(.215,.161,.113,-.004),(.278,.182,.130,-.008),
           (.347,.194,.135,-.008),(.389,.203,.128,-.006),
           (.426,.211,.118,.001),(.45,.198,.102,.002),(.474,.161,.095,.002),(.5,.112,.076,.004),(.527,.068,.059,.003),(.53,.052,.052,0)]],m,n=32)
    elif kind=='pelvis':
        b.rings([(-.12,.08,.066,.015),(-.1,.137,.09,.013),(-.05,.167,.116,.013),
                 (.004,.171,.119,.009),(.06,.157,.109,0),(.108,.137,.098,0)],m)
    elif kind=='neck':
        b.rings([(0,.069,.07,0),(.2,.064,.066,0),(.65,.058,.058,0),(1,.061,.059,0)],m)
    elif kind in ('thigh','calf','upper','lower'):
        # Normalized along the bone. Profile remains circular through flexion.
        rows={'upper':[(-.20,.015),(-.17,.042),(-.10,.062),(.015,.066),(.17,.064),
                      (.38,.058),(.6,.055),(.84,.044),(1.01,.039),(1.1,.022)],
              'lower':[(-.105,.021),(-.06,.037),(.07,.045),(.25,.048),(.56,.039),(.84,.031),(1,.026)],
              'thigh':[(-.12,.06),(.05,.087),(.22,.09),(.4,.084),(.82,.062),(1,.052),(1.08,.034)],
              'calf':[(-.09,.029),(0,.052),(.26,.062),(.47,.054),(.74,.038),(.95,.033),(1.05,.023)]}[kind]
        b.rings([(h,r,r,0) for h,r in rows],m,n=16)
    elif kind=='foot':
        b.rings([(-.083,.049,.112,-.062),(-.072,.056,.13,-.064),
                 (-.04,.058,.131,-.065),(-.022,.052,.105,-.048),(.005,.04,.071,-.017),(.032,.029,.038,0)],m,n=16)
    elif kind=='joint':
        b.orb(O,(1,1,1),m)
    elif kind=='hand':
        b.rings([(-.085,.023,.022,0),(-.042,.04,.026,0),(.009,.041,.025,0),(.068,.031,.019,0),(.081,.019,.012,0)],m,n=16)
    elif kind.startswith('grip'):
        side=int(kind[-2:])
        b.orb((0,0,0),(.034,.024,.047),m)
        for j in range(4):
            z=(1.5-j)*.018
            length=.037-(j==3)*.009
            b.rod((side*.01,-.006,z),(side*length,-.026,z),.0095,m)
            b.rod((side*length,-.026,z),(side*.016,-.050,z),.0088,m)
            b.orb((side*length,-.026,z),(.009,.009,.009),m,n=10)
        b.rod((-side*.017,-.005,.019),(-side*.022,-.037,.032),.012,m)
        b.rod((-side*.022,-.037,.032),(side*.009,-.049,.029),.011,m)
    elif kind=='point':
        b.orb((0,0,0),(.035,.031,.05),m)
        b.rod((0,0,.03),(0,0,.115),.01,m)
        b.orb((0,0,.115),(.01,.01,.01),m,n=10)
        b.rod((.014,-.007,.011),(.04,-.014,.054),.013,m)
    me=b.build(kind+' • '+m.name)
    if kind=='head':
        import bmesh
        bm=bmesh.new(); bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=0.00001)
        bm.to_mesh(me); bm.free()
    meshlib[key]=me
    return me

def ik(a,c,l1,l2,pole):
    d=c-a
    n=d.normalized()
    b=pole-n*pole.dot(n)
    if b.length<.0001: b=n.orthogonal()
    L=clamp(d.length,abs(l1-l2)+.001,l1+l2-.001)
    s=(l1*l1+L*L-l2*l2)/(2*L)
    return a+n*s+b.normalized()*sqrt(max(0,l1*l1-s*s))

class Actor:
    def __init__(self,name,material,female=False,size=1):
        self.name=name; self.m=material; self.female=female; self.size=size
        self.parts={}
    def key(self,name,me,p,R=I,scale=(1,1,1)):
        if name not in self.parts:
            ob=make(self.name+' | '+name,me)
            ob.rotation_mode='QUATERNION'
            self.parts[name]=ob
            if self.f<156 or self.f>=219:
                ret=self.f>=219
                ob.hide_render=ret; ob.keyframe_insert(data_path='hide_render',frame=1)
                ob.hide_render=not ret; ob.keyframe_insert(data_path='hide_render',frame=219)
        ob=self.parts[name]
        ob.location=p
        q=R.to_quaternion()
        if ob.rotation_quaternion.dot(q)<0:q.negate()
        ob.rotation_quaternion=q
        ob.scale=scale
        for path in ('location','rotation_quaternion','scale'):
            ob.keyframe_insert(data_path=path,frame=self.f)
    def part(self,id,typ,p,R=I,s=(1,1,1)):
        self.key(id,bodypart(self.m,typ,self.female),p,R,tuple(self.size*k for k in s))
    def link(self,id,kind,a,b):
        v=b-a
        r=v.to_track_quat('Z','Y').to_matrix()
        self.part(id,kind,a,r,(1,1,v.length/self.size))
    def joint(self,id,p,r):
        self.part(id,'joint',p,I,(r,r,r))
    def pose(self,t,head,yaw,face,nod=0,roll=0,lean=0,side=0,twist=0,neck=None,hip=None):
        self.f=t; self.cam=c=Cam(t); self.H=head
        self.B=B=c.T@rz(yaw)
        self.R=R=B@ry(side)@rx(lean)
        self.D=D=c.T@rz(face)@rx(nod)@ry(roll)
        s=self.size
        S=head+s*(R@V((0,.023,-.212))+D@V((0,.026,-.008))) if neck is None else neck
        self.S=S
        self.P=P=S-R@Z*(.441*s) if hip is None else hip
        if hip is not None:
            self.R=R=(R@Z).rotation_difference(S-P).to_matrix()@R
        self.G=G=B@rz(twist)
        self.part("head • plane",'head',head,D)
        self.link('neck','neck',S+.006*s*(R@Z),head+D@V((0,.017,-.058))*s)
        self.part('ribcage','chest',P,R,(1,1,(S-P).length/(.441*s)))
        self.part('pelvis','pelvis',P,G)
    def legs(self,phase=0,stride=0,seated=0,spread=.025,feet=None):
        s=self.size
        for j in (-1,1):
            tag='L' if j==1 else 'R'
            hip=self.P+self.G@V((j*.09,0,-.039))*s
            step=j*sin(phase)
            ank=hip+self.G@V((j*spread,-stride*step-seated*.36,0))*s
            ank.z=(.084+max(0,-j*cos(phase))*stride*.34)*s
            if feet is not None: ank=feet[j]
            knee=ik(hip,ank,.442*s,.439*s,self.G@V((.16*j,-1,0)))
            self.link(tag+' thigh','thigh',hip,knee)
            self.joint(tag+' knee',knee,.054)
            self.link(tag+' shin','calf',knee,ank)
            self.joint(tag+' ankle',ank,.037)
            self.part(tag+' foot','foot',ank,self.G@rz(j*7)@rx((step*stride)*28))
    def arm(self,j,goal=None,elbow=None,hand='hand',wristR=None,swing=0,pole=None):
        tag='L' if j==1 else 'R'
        s=self.size
        A=self.S+self.R@V((j*(.169 if self.female else .177),0,-.014))*s
        if goal is None:
            elbow=A+self.B@rx(swing)@V((j*.038,0,-.308))*s
            goal=elbow+self.B@rx(swing-16)@V((j*.012,0,-.327))*s
        if elbow is None:
            normal=self.B@V((.32*j,.56,-1)) if pole is None else pole
            elbow=ik(A,goal,.311*s,.331*s,normal)
        W=goal-(goal-elbow).normalized()*.064*s
        self.link(tag+' humerus','upper',A,elbow)
        self.joint(tag+' elbow',elbow,.041)
        self.link(tag+' forearm','lower',elbow,W)
        self.joint(tag+' wrist',W,.027)
        if hand=='grip': hand+= ('+1' if j==1 else '-1')
        if wristR is None: wristR=(goal-elbow).to_track_quat('Z','Y').to_matrix()
        self.part(tag+' hand',hand,goal,wristR)
        return goal
    def prop(self,id,mesh,p,R=I):
        self.key(id,mesh,p,R,(self.size,)*3)

def frames(first,last,step=1):
    return sorted(set(range(first,last+1,step))|{last})

# x centre, crown, height, head yaw / nod / cant, torso yaw, centre
# of shoulder line. The pauses in the look back at 16-24 are intentional.
acting=[
(1,525,131,196,-35,4,0,-4,548),(4,508,145,192,-51,4,1,-7,546),
(7,489,159,191,-75,2,1,-12,536),(10,467,150,190,-99,1,-1,-18,541),
(13,474,141,192,-113,2,-4,-28,550),(16,493,148,190,-124,2,-6,-35,557),
(19,527,167,192,-129,0,-6,-43,593),(22,570,177,190,-131,0,-6,-48,623),
(25,605,167,195,-122,1,-3,-52,649),(28,621,148,199,-102,3,0,-54,665),
(31,613,136,201,-86,4,1,-53,669),(34,607,134,201,-77,4,1,-46,667),
(37,611,133,199,-72,4,2,-37,670),(41,628,109,196,-62,4,2,-28,677),
(44,639,97,199,-51,5,2,-21,682),(47,642,99,200,-39,5,1,-14,678),
(50,640,111,205,-35,5,1,-11,665),(53,636,120,211,-32,5,1,-8,646),
(56,625,113,216,-31,4,2,-9,639),(59,611,103,223,-31,4,2,-14,648),
(62,596,107,228,-31,4,2,-16,650),(65,576,124,232,-29,5,3,-21,641),
(68,549,145,233,-21,5,2,-24,614),(71,526,143,236,-6,4,0,-25,588),
(73,519,132,236,3,3,0,-23,570),(76,521,121,234,12,3,-2,-19,559),
(79,531,138,233,20,3,-2,-13,550),(82,541,154,235,27,3,-3,-6,544),
(85,553,146,238,31,3,-4,0,548),(88,563,128,238,35,3,-4,3,559),
(91,575,120,238,38,3,-3,5,572),(94,581,122,238,40,2,-3,6,588),
(97,572,132,239,41,2,-4,7,580),(100,544,128,240,43,2,-3,7,553),
(103,510,111,244,46,1,-3,6,516),(106,504,103,246,51,2,-2,6,489),
(109,517,115,249,52,3,-2,9,486),(112,543,128,253,46,3,-1,11,499),
(115,570,114,258,36,3,0,12,533),(118,580,86,263,29,3,1,11,552),
(121,568,73,267,26,2,1,10,553),(124,550,84,268,23,2,1,8,543),
(127,535,96,270,20,2,1,6,536),(130,525,86,270,18,2,0,4,531),
(133,518,70,270,17,2,-1,2,522),(136,506,60,272,16,2,-1,2,498),
(138,505,66,273,16,2,-2,3,483),(141,510,88,275,15,2,-1,5,482),
(144,530,101,277,15,2,1,7,494),(147,553,92,278,17,3,2,8,515),
(150,560,80,280,20,3,2,7,527),(153,541,77,282,22,3,1,5,518),
(155,521,83,282,25,4,0,3,500)]
back=[
(219,563,104,306,-27,4,1,-3,577),(221,562,117,309,-26,4,1,-4,569),
(224,555,134,310,-26,4,2,-5,563),(227,545,118,308,-27,4,2,-6,574),
(230,540,95,305,-31,3,1,-6,574),(233,542,84,301,-41,3,1,-7,574),
(235,544,91,301,-54,3,2,-9,574),(238,552,113,300,-68,2,3,-12,590),
(240,565,119,297,-75,2,3,-14,605)]
for performance in (acting,back):
    actor=Actor('Visitor',lead)
    for f in frames(performance[0][0],performance[-1][0]):
        x,top,h,look,nod,roll,twist,chest=curve(f,performance)
        c=Cam(f)
        d=c.f*.243/h
        H=c.unproject(x,top+h*.5,d)
        phase=(f-5)*pi/13
        S=c.unproject(chest,top+h*(1.267+.022*cos(phase)),d+.052)
        actor.pose(f,H,twist,look,nod-4,roll,lean=3,side=2.5*sin(phase),neck=S)
        actor.legs(phase,.231)
        for j in (-1,1):
            actor.arm(j,swing=j*19*sin(phase))

# Period office components, each assembled around its physical support.
def receiver():
    b=Parts()
    b.rod((0,-.015,-.086),(0,.007,.005),.016,ink,16)
    b.rod((0,.007,.005),(0,.019,.094),.016,ink,16)
    for v in [(0,-.022,-.087),(0,.018,.092)]:
        b.orb(v,(.032,.037,.034),ink)
        b.cyl(V(v)+X*.022,.032,.016,screen,ry(90))
        b.cyl(V(v)+X*.03,.024,.006,slate,ry(90))
    return b.build('Telephone • handset')

def slip(dx,dz,m,label):
    b=Parts()
    b.box(O,(dx,.003,dz),m)
    return b.build(label)

handset=receiver()
ticket=slip(.105,.15,rose,'Pink memo')
memo=slip(.119,.15,paper,'Note')
call=slip(.139,.172,yellow,'Yellow ticket')
sheet=slip(.225,.286,paper,'Letter sheet')
stub=slip(.095,.176,ivory,'Dispatch')
pen=Parts()
pen.cyl(O,.005,.155,ink)
pen.cyl((0,0,-.079),.003,.012,slate)
stylus=pen.build('Pen')

def terminal(p,angle=0,k=1):
    b=Parts()
    b.box((0,0,.041),(.436,.42,.082),silver)
    b.box((0,-.212,.045),(.413,.008,.057),slate)
    b.box((.082,-.22,.05),(.158,.01,.009),ink)
    b.cyl((0,0,.097),.123,.032,slate)
    b.box((0,.04,.272),(.356,.333,.294),desk)
    b.box((0,-.10,.258),(.427,.194,.336),ivory)
    b.box((0,-.198,.263),(.395,.01,.31),screen)
    b.box((0,-.205,.277),(.332,.012,.231),ink)
    b.box((0,-.212,.277),(.315,.004,.215),tube)
    for j in range(12):
        for x,w in [(-.104,.047),(-.016,.094),(.093,.07)]:
            b.box((x,-.215,.373-j*.017),(w*(.75+.23*cos(j*19+x*84)),.002,.004),digit)
    for i in range(3): b.cyl((.115+.024*i,-.208,.134),.008,.013,slate,rx(90),12)
    for i in range(9):
        b.box((-.121+i*.03,.209,.357),(.014,.003,.038),silver)
    ob=b.place('CRT | casing, screen and drive',p,rz(angle))
    ob.scale=(k,k,k)

def keyboard(p,a):
    b=Parts()
    b.box((0,0,.016),(.426,.174,.029),silver)
    for r in range(5):
        for i in range(16):
            b.box((-.191+i*.025,-.062+r*.031,.034),(.022,.025,.011),ivory if i<13 else desk)
    b.place('Keyboard',p,rz(a))

def cupboard(p,w,h):
    b=Parts()
    b.box((0,0,h*.5),(w,.48,h),slate)
    for i in range(4):
        z=(i+.5)*h/4
        b.box((0,-.247,z),(w-.02,.022,h/4-.014),silver)
        b.box((0,-.265,z+.04),(.11,.025,.023),screen)
    b.place('Four drawer cabinet',p)

def chair(p,a=0):
    b=Parts()
    b.cyl((0,0,.234),.032,.45,slate)
    b.box((0,0,.437),(.45,.45,.078),slate)
    b.box((0,.212,.604),(.062,.046,.408),screen)
    b.box((0,.224,.79),(.421,.076,.36),slate,rx(-6))
    for j in range(5):
        u=rz(j*72)@V((.242,0,0))
        b.rod((0,0,.094),u+.062*Z,.018,screen)
        b.orb(u+.036*Z,(.032,.032,.032),screen,n=10)
    b.place('Swivel chair',p,rz(a))

def counter(p,w,l,a=0,h=.765):
    b=Parts()
    b.box((0,0,h-.029),(w,l,.058),desk)
    b.box((0,0,h-.062),(w-.017,l-.017,.012),slate)
    for i in [-1,1]:
        b.box((i*(w*.5-.072),0,h*.46),(.065,l-.081,h*.92),silver)
    b.box((0,.05,h*.66),(w-.15,.04,h*.49),niche)
    b.place('Work surface',p,rz(a))
def pile(p,amount=5,a=0):
    b=Parts()
    for i in range(amount):
        b.box((0,0,.007+.014*i),(.244,.318,.013),[paper,ivory,desk,ivory][i%4],rz(sin(i*27)*6))
    b.place('Loose files',p,rz(a))
def tray(p,a):
    b=Parts()
    for j in (-1,1): b.box((j*.143,0,.139),(.015,.348,.278),screen)
    b.box((0,.172,.139),(.296,.012,.278),slate)
    for i in range(4):
        b.box((0,0,i*.091+.006),(.30,.354,.012),slate)
        b.box((0,-.007,i*.091+.024),(.246,.316,.023),[paper,ivory,desk,folder][i],rz(sin(i*99)*4))
    b.place('Open pigeonholes',p,rz(a))
def lamp(p,a):
    b=Parts()
    b.cyl((0,0,.016),.081,.028,slate)
    for j in [-1,1]:
        b.rod((0,j*.012,.019),(-.062,j*.012,.309),.006,ink)
        b.rod((-.062,j*.012,.309),(.223,j*.012,.41),.006,ink)
    b.cyl((-.062,0,.309),.019,.043,slate,rx(90))
    b.rings([(-.045,.086,.086,0),(.026,.052,.052,0),(.046,.028,.028,0)],slate,(.223,0,.41),ry(-22))
    b.cyl((.24,0,.366),.079,.007,paper,ry(-22))
    b.place('Task lamp',p,rz(a))

def phonebase(p,a):
    b=Parts()
    b.box((0,0,.028),(.174,.201,.054),ink)
    b.box((0,0,.061),(.17,.19,.045),screen,rx(12))
    for i in range(3):
        for j in range(4):
            b.box((i*.026-.014,j*.029-.06,.075+j*.006),(.021,.022,.011),silver,rx(12))
    for j in (-1,1):
        b.box((-.061,j*.07,.094+j*.013),(.038,.03,.035),slate,rx(12))
    b.place('Desk phone • cradle',p,rz(a))
def mug(p,m):
    b=Parts()
    b.rings([(0,.041,.041,0),(.105,.042,.042,0),(.106,.036,.036,0),(.014,.035,.035,0)],m)
    b.cyl((0,0,.08),.036,.002,screen)
    for j in range(8):
        u=pi*j/8; v=pi*(j+1)/8
        b.rod((.037+.03*sin(u),0,.055+.029*cos(u)),(.037+.03*sin(v),0,.055+.029*cos(v)),.006,m)
    b.place('Coffee mug',p)

group('02 • Exchange | architecture')
room=Parts()
room.box((1,6,-.07),(32,31,.14),carpet)
room.box((1,6,2.86),(32,31,.1),wall)
for i in range(-6,12):
    for j in range(-1,11):
        room.box((i*1.52,j*1.26,2.79),(.94,.54,.026),lit)
for x,y,w,l in [(-.679,5.20,.847,.51),(4.874,7.29,.56,.5),
                (9.55,10.92,.71,.61),(10.42,6.28,.62,.58),(-4.5,6.82,.65,.63)]:
    room.box((x,y,1.403),(w,l,2.806),niche)
    room.box((x,y,.063),(w+.02,l+.019,.126),slate)
room.box((-1.795,9.77,1.4),(6.28,.14,2.8),wall)
room.box((1.426,10.27,1.4),(.17,1.28,2.8),niche)
room.box((3.23,10.31,1.4),(3.56,.13,2.8),niche)
room.box((3.54,9.825,2.39),(3.42,.43,.815),wall)
room.box((1.927,9.825,.993),(.18,.43,2.0),wall)
room.box((5.18,9.825,.993),(.166,.43,2.0),wall)
for j in range(5):
    p=V((2.55+j*.372,9.553,2.31))
    room.cyl(p,.139,.061,screen,rx(90),40)
    room.cyl(p-.034*Y,.12,.012,ivory,rx(90),40)
    room.rod(p-.043*Y,p-.043*Y+ry(j*65)@Z*.066,.006,ink)
    room.rod(p-.044*Y,p-.044*Y+ry(101)@Z*.095,.004,slate)
for j in range(5):
    room.box((2.33+j*.59,9.93,.72),(.57,.54,1.44),slate)
    room.box((2.33+j*.59,9.92,1.514),(.43,.47,.139),desk if j%2==0 else ivory)
for j in range(2):
    x=-.951+j*.939
    room.box((x,9.65,1.034),(.94,.12,2.067),silver)
    room.box((x,9.572,1.025),(.89,.063,2.007),ivory)
    room.box((x+.041,9.524,1.615),(.139,.034,.408),slate)
    room.box((x+.041,9.502,1.615),(.10,.013,.365),screen)
    room.box((x-.331,9.511,.92),(.114,.058,.026),slate)
room.box((.791,9.65,1.331),(.33,.039,.678),ivory)
room.box((-1.993,9.53,2.419),(3.995,.187,.485),screen)
# Stepped dot-matrix style indicator profiles, no texture or font.
segments=[(-1,1,0),(1,1,0),(-1,-1,0),(1,-1,0),(0,2,1),(0,0,1),(0,-2,1)]
for lo,hi,upper,lower in [
    (1,108,'   4 1/4        1/8  ','     16           274'),
    (109,126,'    4 1/4            ','      16          745'),
    (127,142,'    1/4-1       72 1/','                  1/2'),
    (143,218,'    1/4        1/2+4 ','                 +115'),
    (219,240,'  1/2+4     11-1/2   ','     115       1/4-1 ')]:
    b=Parts()
    for row,pattern in enumerate([upper,lower]):
        for j,ch in enumerate(pattern):
            x=-.082-.178*(len(pattern)-1-j)
            z=2.528-row*.223
            if ch==' ': continue
            if ch in '+-/':
                if ch!='/': b.box((x,9.426,z),(.112,.012,.021),digit)
                if ch!='-': b.box((x,9.426,z),(.021,.012,.158),digit,ry(36 if ch=='/' else 0))
                continue
            for k in ['012346','13','14256','13456','0135','03456','023456','134','0123456','013456'][int(ch)]:
                dx,dz,h=segments[int(k)]
                b.box((x+dx*.045,9.426,z+dz*.041),
                     (.092 if h else .024,.012,.026 if h else .081),digit)
    board=b.place('Quote change '+str(lo))
    for t,hidden in [(1,True),(lo,False),(hi+1,True)]:
        board.hide_render=hidden; board.keyframe_insert(data_path='hide_render',frame=t)
for i in range(13):
    room.box((5.67+.91*i,12.8,1.6),(.874,.08,2.397),lit)
    room.box((5.21+.91*i,12.8,1.39),(.049,.146,2.78),silver)
    room.box((12.14,1.05+i*.975,1.57),(.09,.95,2.48),lit)
    room.box((12.11,.58+i*.975,1.41),(.136,.045,2.82),silver)
room.box((12.1,6,.297),(.33,14,.594),wall)
room.box((-4.6,9.4,1.51),(1.12,.73,3.02),niche)
room.place('Trading floor • lights, columns, double door, five clocks, ticker')
for i in range(3):
    p=V((3.13+i*2.03,7.83-i*1.24,0))
    counter(p,1.88,1.39,-34,.846)
    terminal(p+.846*Z,-39+i*47,.86)
    chair(p+rz(-34)@V((0,-1,0)),151)
    pile(p+V((.315,-.502,.846)),5)
    tray(p+V((.541,.119,.846)),12)
for i in range(4):
    p=V((6.65+i*1.02,10.42-i*1.49,0))
    counter(p,1.75,1.396,-51,.847)
    terminal(p+.847*Z,-12+i*99,.89)
    chair(p+X,90)
    lamp(p+V((.163,.42,.847)),-34)
for x,y in [(1.85,7.32),(-1.42,6.01),(-2.3,7.48),(.23,7.13)]:
    p=V((x,y,0))
    counter(p,1.32,1.36,0,.84)
    terminal(p+.84*Z,-12,.9)
    tray(p+V((.455,.2,.84)),3)
    chair(p+V((0,-1,0)),166)

# End of the row visible between the two piers in the first setup.
p=Cam(37).xy(184,5.62,0)
counter(p,1.81,.94,-15,.953)
terminal(p+.953*Z,-19,1.024)
pile(p+V((-.433,.132,.953)),5,17)
tray(p+V((-.666,-.109,.953)),-60)
phonebase(p+V((.381,-.213,.953)),-20)
b=Parts()
b.box((8.64,12.64,2.521),(6.65,.32,.632),niche)
b.box((11.74,6.57,2.532),(.621,12.42,.644),niche)
for i in range(6):
    b.box((5.477+1.155*i,12.529,1.31),(.223,.49,2.13),wall)
for i in range(5):
    b.box((11.847,2.25+i*2.08,1.25),(.59,.454,2.49),wall)
b.place('Head of windows and perimeter beams')

# A moving hand and its prop share one contact frame.
def on_phone(a,j=1,grip=True):
    R=a.D@rx(-26)@ry(j*12)
    p=a.H+a.D@V((.094*j,-.039,-.063))*a.size
    a.prop('receiver',handset,p,R@rz(180 if j==1 else 0))
    if grip: a.arm(j,p+R@V((j*.03,-.015,-.029))*a.size,hand='grip',wristR=R@rz(-80*j))
    return p

def document(a,both=True):
    p=a.S+a.B@V((-.048,-.282,-.257))*a.size
    R=a.B@rx(-20)@ry(3*sin(a.f*.22))
    a.prop('letter',sheet,p,R)
    for j in [-1,1] if both else [-1]:
        a.arm(j,p+R@V((.10*j,-.011,-.027))*a.size,hand='grip',wristR=R@rz(153))

def extra(name,m,keys,behavior='walk',woman=False,phase=0,step=3,size=1,tilt=0):
    a=Actor(name,m,woman,size)
    for t in frames(keys[0][0],keys[-1][0],step):
        x,y,h,b,d=curve(t,keys)
        c=Cam(t)
        q=phase+t*.287
        moving=behavior in ('walk','carry','stride')
        H=c.unproject(x,y+(4*sin(2*q) if moving else 1.8*sin(q)),c.f*.243*size/h)
        a.pose(t,H,b+(3*sin(q) if moving else 0),d+3*cos(q),
               (19 if behavior=='read' else 3)+3*sin(q),2*cos(q),
               lean=tilt+(6 if moving else 2),twist=9*sin(q))
        a.legs(q,.285 if moving else .021,1 if behavior=='seated' else 0)
        if behavior=='phone':
            on_phone(a)
            a.arm(-1,a.S+a.B@V((-.22,-.33,-.273+.077*cos(q)))*size)
        elif behavior in ('read','carry'):
            document(a)
        elif behavior in ('work','seated'):
            for j in (-1,1):
                a.arm(j,a.S+a.B@V((.19*j+.04*sin(q),-.407,-.318+.032*cos(q)))*size)
        else:
            for j in (-1,1): a.arm(j,swing=j*(23 if moving else 5)*sin(q))
    # Do not let a performer return accidentally as the dolly clears a column.
    start,end=keys[0][0],keys[-1][0]
    lo,hi=(1,155) if start<156 else ((156,218) if start<219 else (219,240))
    for ob in a.parts.values():
        if start>lo:
            ob.hide_render=True; ob.keyframe_insert(data_path='hide_render',frame=lo)
            ob.hide_render=False; ob.keyframe_insert(data_path='hide_render',frame=start)
        if end<hi:
            ob.hide_render=False; ob.keyframe_insert(data_path='hide_render',frame=end)
            ob.hide_render=True; ob.keyframe_insert(data_path='hide_render',frame=end+1)
    return a

group('03 • Traffic | floor')
# The man behind the visitor reaches across the aisle with one slip.
a=Actor('Dispatch across aisle',runner)
for t in frames(1,78,2):
    x,y,h,b,d,tx,ty=curve(t,[
        (1,-29,376,142,130,79,292,551),(7,103,346,141,138,86,436,516),
        (13,211,353,139,144,84,599,494),(18,338,365,134,152,87,734,474),
        (22,454,368,132,158,96,832,453),(26,524,352,128,160,106,889,457),
        (31,596,327,125,164,117,938,432),(36,703,317,122,154,109,993,414),
        (42,851,310,119,141,84,1128,432),(50,957,299,111,155,94,1185,525),
        (55,929,308,106,171,144,1147,563),(64,1012,329,96,179,158,1176,535),
        (78,1380,351,88,173,177,1550,526)])
    c=Cam(t); dep=c.f*.243/h
    H=c.unproject(x,y,dep)
    a.pose(t,H,b,d,7,4,lean=25,side=-5,neck=H+c.T@V((-.055,-.072,-.195)))
    a.legs(t*.23,.12)
    w=c.unproject(tx,ty,dep-.185)
    extension=clamp((t-9)/9,0,1)*clamp((51-t)/9,0,1)
    elbow=ik(a.S+a.R@V((-.177,0,-.014)),w,.31,.33,c.T@V((-.32,.6,-1)))
    elbow=mix(elbow,mix(a.S+a.R@V((-.177,0,-.014)),w,.48)-Z*.029,extension)
    a.arm(-1,w,elbow,hand='grip',wristR=c.T@ry(74)@rx(142))
    R=c.T@ry(75+8*sin(t*.24))@rz(84+7*sin(t*.24))
    a.prop('order sheet',stub,w+R@V((0,0,.077)),R)
    a.arm(1,a.S+c.T@V((-.254,.286,-.15+.04*cos(t*.27))),
          a.S+c.T@V((-.398,.084,-.112+.022*cos(t*.27))))
extra('Reader on right',charcoal,[(1,896,268,122,-25,23),(13,917,278,114,21,40),
     (22,980,285,108,50,72),(41,1340,235,99,68,87)],'read')
# Paper and raised hand around 2 seconds.
a=Actor('Red tie • order sheet',blue)
for t in frames(1,155,3):
    x,y,h=curve(t,[(1,-853,290,158),(39,-117,225,145),(46,72,211,141),
                   (53,230,217,136),(62,441,234,120),(73,714,260,111),
                   (83,940,272,104),(94,1159,278,94),(155,1552,272,79)])
    c=Cam(t)
    a.pose(t,c.unproject(x,y,c.f*.243/h),-4,55+6*sin(.2*t),-3,2)
    a.legs(t*.31,.043)
    p=a.S+a.B@V((-.153,-.31,-.227))
    R=a.B@ry(33+7*sin(t*.17))
    a.prop('papers',sheet,p,R)
    a.arm(-1,p+R@V((-.09,-.02,-.048)),hand='grip',wristR=R@rx(170))
    a.arm(1,a.S+a.B@V((.044,-.212,-.09+.03*cos(t*.3))))
a=Actor('Desk chief • detached phone',fog)
for t in frames(1,155,3):
    x,y,h,face=curve(t,[(1,-866,290,151,0),(52,-180,266,164,0),(58,-3,257,161,-19),
      (62,98,274,155,-22),(68,277,291,149,-4),(73,438,298,142,23),
      (79,569,282,138,50),(85,666,285,127,80),(93,815,287,118,81),
      (104,1015,287,111,84),(114,1111,319,105,86),(127,1051,297,96,12),
      (136,919,327,92,-47),(145,793,331,88,-80),(155,676,313,87,-74)])
    c=Cam(t)
    a.pose(t,c.unproject(x,y,c.f*.243/h),face*.76,face,3,0,lean=4+11*max(0,sin((t-112)*.059)))
    a.legs(t*.25,.115)
    p=a.S+a.B@V((.166,-.30,-.088+.045*cos(t*.19)))
    R=a.B@rx(-8)@ry(12)
    a.prop('handset',handset,p,R)
    a.arm(1,p-.018*Z+.026*(a.B@X),hand='grip',wristR=R@rz(-84))
    a.arm(-1,a.S+a.B@V((-.287,-.408,-.274+.08*sin(t*.12))))
extra('Curly hair • crossing',pale,[(60,-310,335,174,81,82),(67,-48,328,173,85,86),
      (73,204,352,169,83,83),(78,427,369,165,84,84),(84,647,369,158,88,79),
      (94,1011,373,148,87,79),(103,1260,345,136,88,78)],woman=True,step=2)
extra('Clerk by column',ocean,[(102,-182,274,81,10,1),(106,-124,305,79,-8,-13),
      (115,68,305,76,0,0),(125,164,300,72,9,9),(155,128,284,63,17,9)],'still')
extra('Passing to left',charcoal,[(112,1390,296,114,-72,-65),(130,900,327,112,-63,-61),
      (138,652,324,111,-69,-68),(148,343,318,109,-65,-60),(155,134,297,109,-56,-53)],step=2)
extra('Dispatch recipient',celadon,[(123,1280,365,128,172,159),(137,1078,357,119,161,155),
      (147,981,352,117,171,173),(155,891,347,115,179,179)],'carry',True)
extra('Second desk',steel,[(126,1323,347,90,-93,-90),(145,961,334,95,-110,-79),(155,749,326,97,-140,-95)])
extra('Man by clock',ocean,[(122,1519,217,74,0,0),(130,1298,260,83,-17,-9),
      (142,990,271,82,-49,-38),(155,858,261,79,-51,-57)],'phone')
extra('End aisle',pale,[(146,1185,292,111,-66,-56),(155,1039,298,109,-57,-51)])
# The pointing clerk crosses the right foreground, becomes distant and points.
a=Actor('Right foreground • direction',steel)
for t in frames(1,155,2):
    x,y,h,body,look,tx,ty=curve(t,[
      (1,2010,238,268,112,98,2400,480),(53,1316,254,268,122,97,1663,483),
      (59,1106,264,270,122,103,1440,470),(65,1020,282,269,116,95,1356,482),
      (73,1034,301,256,117,96,1372,475),(88,1129,306,223,120,98,1436,493),
      (103,1143,281,182,87,83,1393,496),(113,1111,258,155,59,84,1365,480),
      (122,1044,265,138,28,87,1310,446),(127,978,271,130,24,82,1250,420),
      (133,865,282,122,20,77,1152,367),(139,762,277,117,15,81,1021,363),
      (145,709,279,111,19,86,941,352),(149,679,275,108,17,86,871,346),
      (155,622,270,104,19,77,793,319)])
    c=Cam(t); dep=c.f*.243/h
    a.pose(t,c.unproject(x,y,dep),body,look,-2,-3,lean=1)
    a.legs(t*.24,.17)
    a.arm(-1,swing=13*sin(t*.31))
    w=c.unproject(tx,ty,dep+.046)
    a.arm(1,w,hand='point',wristR=c.T@ry(71+5*sin(t*.23)),pole=c.T@V((.12,.2,-1)))
# Second and third depth layers of the opening.
for i,(x,y,h,b,m,mode) in enumerate([
 (187,419,82,-11,fog,'phone'),(233,268,75,65,pale,'phone'),
 (305,280,69,-58,silver,'work'),(389,261,56,39,grey,'work'),
 (452,281,64,5,steel,'phone'),(623,282,66,181,blue,'walk'),
 (724,277,61,-11,celadon,'phone'),(831,264,78,-170,ocean,'work'),
 (1026,328,104,-55,sage,'phone'),(-339,275,74,34,grey,'read'),
 (-463,280,82,70,steel,'work'),(-142,270,72,-7,khaki,'phone')]):
    extra('Opening • %02d'%i,m,[(1,x,y,h,b,b),(13,x+25,y+7,h*.98,b,b+17),
       (22,x+129,y+12,h*.94,b,b-13),(31,x+237,y,h*.91,b,b+6),
       (50,x+622,y-16,h*.82,b,b-10),(69,x+1080,y+14,h*.77,b,b+10),
       (101,x+1725,y+9,h*.69,b,b)],mode,phase=i*.31,step=5)

group('04 • Return | passing staff')
extra('Pencil clerk',fog,[(219,58,284,180,74,71),(223,257,274,175,75,75),
   (227,438,288,174,77,81),(231,622,275,169,72,77),(235,755,257,165,69,72),
   (240,902,274,160,70,68)],'carry',step=1)
extra('Grey • toward left',runner,[(219,999,389,142,-60,-63),(223,860,355,139,-57,-51),
   (227,756,350,136,-59,-51),(231,645,328,133,-65,-61),(240,463,305,125,-62,-74)],step=1)
extra('Back of navy suit',charcoal,[(219,-328,185,151,157,139),(225,-82,194,147,143,135),
    (231,86,213,140,146,136),(235,159,214,135,165,152),(240,194,200,122,171,172)],step=1)
for i,(x,y,h,b,m,mode) in enumerate([
 (233,325,73,-6,blue,'read'),(52,349,113,-70,runner,'work'),(846,296,118,3,steel,'work'),
 (932,290,140,123,ocean,'walk'),(788,291,69,34,fog,'phone'),(881,264,76,-20,pale,'work'),
 (694,315,77,31,grey,'read'),(487,318,78,25,slate,'walk'),(738,284,86,-4,sage,'phone'),
 (-7,277,83,30,charcoal,'phone'),(-84,280,80,19,grey,'work'),(-211,289,82,15,pale,'work')]):
    extra('Return • %02d'%i,m,[(219,x,y,h,b,b+8),(229,x+116,y-12,h*.96,b,b-5),
       (240,x+212,y+8,h*.9,b,b-14)],mode,phase=i*.72,step=4)

group('05 • Order desks | parallel rows')
def pt(x,y,z=.765):
    return V((60+x,y,z))
b=Parts()
b.box((0,5,-.06),(24,18,.12),carpet)
b.box((0,5,3.04),(24,18,.08),wall)
for j in range(-9,9):
    b.box((j*1.095,10.12,1.868),(1.092,.064,2.19),lit)
    b.box((j*1.095-.545,10.04,1.814),(.057,.124,2.30),wall)
    b.box((j*1.095,9.998,.431),(1.095,.271,.862),ivory)
b.box((0,10,.926),(21,.312,.126),desk)
b.box((-.025,7.60,1.5),(.695,.271,3),wall)
# Framed print on mullion, transoms and two recesses behind the last row.
b.box((-.025,7.436,1.68),(.388,.051,.48),slate)
b.box((-.025,7.405,1.68),(.328,.017,.407),ivory)
b.box((-.025,7.393,1.68),(.184,.014,.226),silver)
for j in range(3): b.box((-.096+j*.061,7.38,1.647),(.042,.015,.119-j*.016),slate)
b.box((3.71,7.58,2.48),(7.47,.29,1.04),niche)
b.box((3.71,7.58,.40),(7.47,.29,.8),wall)
for j in range(4):
    b.box((.35+1.76*j,7.58,1.4),(.097,.263,1.28),silver)
b.box((4.87,9.473,1.514),(5.88,.182,3.028),niche)
b.box((-.621,7.92,.612),(.435,.523,1.224),screen)
for y in [5.5,7.7,9.9]:
    for x in range(-4,5):
        b.box((1.74*x,y,2.98),(1.29,.65,.037),lit)
b.place('Dealing room | window wall & partitions',V((60,0,0)))
cupboard(pt(.953,7.96,0),.793,1.76)
cupboard(pt(1.729,8.06,0),.69,1.17)
# Long left row. The seated writer is at the near end.
counter(pt(-2.349,4.20,0),1.57,5.89)
counter(pt(-4.52,5.34,0),1.28,4.96)
counter(pt(-3.97,8.4,0),4.34,1.35)
counter(pt(-1.285,7.54,0),.73,1.321)
for i,(x,y,ang) in enumerate([(-1.285,2.572,-39),(-1.303,3.687,-85),
        (-3.484,4.41,82),(-3.466,5.626,94),(-4.09,7.439,167),(-1.73,7.11,-85)]):
    chair(pt(x,y,0),ang)
terminal(pt(-1.78,1.737),179,.982)
terminal(pt(-2.361,3.955),75,1.03)
terminal(pt(-2.78,4.819),-65,.99)
terminal(pt(-2.176,5.031),61)
terminal(pt(-2.29,6.302),109)
terminal(pt(-4.361,5.711),41)
terminal(pt(-3.687,8.378),-15)
terminal(pt(-2.446,8.357),13)
tray(pt(-2.399,3.09),69)
tray(pt(-2.649,4.249),-89)
tray(pt(-2.736,5.912),-75)
pile(pt(-2.855,3.12),12,84)
pile(pt(-2.918,3.569),6,85)
pile(pt(-1.775,2.708),1,67)
pile(pt(-1.97,3.318),3,84)
pile(pt(-1.728,5.475),4,100)
pile(pt(-1.805,6.266),7,95)
for x,y,a in [(-2.16,3.559,56),(-2.613,5.201,113),(-2.143,5.992,90),
              (-4.263,6.11,26),(-3.2,8.19,88)]: lamp(pt(x,y),a)
mug(pt(-1.898,2.927),ink)
mug(pt(-1.766,2.955),rose)
mug(pt(-2.828,3.36,.849),ivory)
phonebase(pt(-2.031,2.508),83)
phonebase(pt(-1.905,3.10),82)
phonebase(pt(-1.943,5.351),75)
b=Parts()
b.box((0,0,.079),(.15,.039,.158),screen,rx(-11))
b.box((0,-.023,.079),(.123,.014,.13),silver,rx(-11))
b.box((0,-.041,.079),(.101,.006,.111),slate,rx(-11))
b.place('Desktop frame',pt(-2.105,3.367),rz(41))
# Circular desk fan, concentric cage, hub, motor on a short stalk.
b=Parts()
b.cyl((0,0,.019),.104,.037,slate)
b.rod((0,0,.028),(0,0,.219),.018,ink)
b.cyl((0,.01,.216),.054,.162,screen,rx(90))
for j in range(3):
    dr=ry(120*j)
    b.orb(V((0,-.067,.216))+dr@(Z*.085),(.043,.011,.075),silver,dr@rz(24))
for r in [.066,.112,.163]:
    for k in range(36):
        p=V((0,-.096,.216))
        b.rod(p+ry(k*10)@Z*r,p+ry((k+1)*10)@Z*r,.003,slate,6)
for k in range(16):
    b.rod((0,-.103,.216),V((0,-.097,.216))+ry(22.5*k)@Z*.163,.002,screen,6)
fan=b.place('Desktop fan',pt(-1.561,1.966),rz(82))
fan.scale=(.79,)*3

# Right-hand bank. A return projects out towards the operator's chair.
counter(pt(1.936,3.95,0),1.751,2.28)
counter(pt(.593,3.954,0),1.034,1.24)
counter(pt(3.335,3.188,0),1.183,1.61)
counter(pt(1.392,6.146,0),3.128,1.363)
counter(pt(3.988,6.18,0),1.87,1.41)
for x,y,ang in [(.592,2.958,82),(.43,4.823,2),(2.838,4.233,5),
                  (.343,5.181,127),(1.685,6.886,-4),(3.06,6.851,5)]:
    chair(pt(x,y,0),ang)
terminal(pt(1.425,3.838),-21,1.052)
keyboard(pt(1.286,3.441),-14)
terminal(pt(1.566,4.539),124)
terminal(pt(2.197,4.394),172)
terminal(pt(.46,6.312),-33)
terminal(pt(1.59,6.161),-26)
terminal(pt(3.146,6.151),44)
terminal(pt(4.219,6.361),12)
tray(pt(.976,4.181),-39)
tray(pt(2.382,3.427),41)
tray(pt(3.382,3.345),-13)
pile(pt(.703,3.647),5,21)
pile(pt(1.247,3.102),1,-14)
pile(pt(1.886,3.405),4,58)
pile(pt(2.538,3.628),7,88)
pile(pt(.318,4.079),2,6)
for x,y,a in [(1.034,3.958,-41),(.499,5.715,112),(2.463,4.238,61),
               (3.111,3.245,44),(3.952,6.19,-23)]: lamp(pt(x,y),a)
for x,y,a in [(.934,3.586,-23),(.291,4.434,144),(2.831,3.688,150),(1.772,4.692,182)]:
    phonebase(pt(x,y),a)
for x,y in [(.42,3.907),(.251,3.88),(1.914,4.206),(2.96,3.59)]: mug(pt(x,y),ivory)

group('06 • Transactions | near row')
pile(pt(-2.744,3.596,.849),7,-3)
pile(pt(-2.708,3.172,.938),3,15)
pile(pt(-2.491,3.722),6,13)
pile(pt(.645,3.663,.838),3,-15)
pile(pt(1.996,3.118),7,23)
pile(pt(2.186,3.78),8,9)
b=Parts()
b.box((0,0,.029),(.32,.25,.058),rose)
b.box((0,0,.064),(.303,.238,.024),ivory)
b.box((0,-.127,.047),(.313,.006,.09),bluefile)
b.place('Ring binder',pt(2.663,3.842),rz(15))
# Coiled flex between a handset and its base. Its axis and length
# change as the speaker bends to sit down.
b=Parts()
for i in range(138):
    def helix(i): return (.008*cos(1.25*i),.008*sin(1.25*i),i/138)
    b.rod(helix(i),helix(i+1),.0026,ink,6)
flex=b.build('Flex')
def cable(a,u,p):
    w=p-u
    a.key('coiled cord',flex,u,w.to_track_quat('Z','Y').to_matrix(),(1,1,w.length))

writer=Actor('Left desk • writing',steel)
for t in frames(156,218):
    H=pt(-1.372+.012*sin((t-156)*.31),2.661+.019*cos(t*.27),1.194+.011*sin(t*.46))
    P=pt(-1.197,2.576,.558)
    S=pt(-1.248,2.614,1.009)
    writer.pose(t,H,-42-Cam(t).a,-43-Cam(t).a,16+5*sin(t*.42),5,lean=14,neck=S,hip=P)
    writer.legs(t*.17,.025,1)
    hp=on_phone(writer,1,False)
    writer.arm(1,hp+writer.D@V((.041,-.052,-.039)),pt(-1.211,2.299,.766),hand="grip",wristR=writer.D@rz(-81))
    cable(writer,hp-.082*Z,pt(-2.017,2.502,.841))
    nib=pt(-1.807+.008*sin(1.42*t),2.719+.0026*(t-156),.781)
    R=ry(52)@rx(17)
    w=nib+R@Z*.064
    writer.arm(-1,w,pt(-1.442,2.866,.81),hand='grip',wristR=R@rz(52))
    writer.prop('pen',stylus,nib+R@Z*.083,R)
extra('Left desk • second operator',fog,[(156,658,311,101,-90,-84),
     (169,471,316,103,-82,-86),(181,61,325,104,-72,-85),(192,-351,332,115,-68,-68)],'seated',tilt=18)
# Blonde messenger turns into the aisle. Her left hand retains the paper.
woman=Actor('Aisle messenger',mauve,True,.948)
for t in frames(156,218):
    x,y,dep,yaw,look,bend,tx,ty,angle=curve(t,[
        (156,749,136,2.645,-59,-76,4,674,408,-38),
        (160,735,142,2.657,-63,-84,9,651,414,-28),
        (163,696,154,2.672,-87,-119,15,644,432,2),
        (166,656,165,2.714,-119,-158,19,601,483,43),
        (171,530,153,2.894,-157,-179,14,471,542,58),
        (176,407,171,3.086,-170,-180,5,331,549,63),
        (181,290,171,3.269,-171,-178,3,166,531,51),
        (186,168,169,3.513,-172,-181,4,73,530,80),
        (191,86,190,3.714,-175,-182,5,-25,522,72),
        (196,50,188,3.925,-175,-177,6,-57,530,54),
        (201,9,190,4.183,-181,-192,8,-76,509,62),
        (206,-62,195,4.386,-184,-197,7,-163,500,60),
        (211,-138,178,4.64,-182,-198,6,-240,495,66),
        (218,-219,169,5.016,-183,-192,4,-308,498,60)])
    c=Cam(t); q=(t-166)*.259
    H=c.unproject(x,y,dep)
    woman.pose(t,H,yaw,look,10 if t<166 else 3,3*sin(q),lean=bend,side=3*sin(q))
    woman.legs(q,.258 if t>=165 else .039)
    w=c.unproject(tx,ty,dep-.143 if t<=166 else dep-.026)
    R=c.T@ry(angle)@rx(18+15*sin(q))
    woman.arm(1,w,hand='grip',wristR=c.T@rz(131)@ry(-19))
    woman.prop('white memo',memo,w+R@V((0,.014,.042)),R)
    s=clamp((t-160)/9,0,1)
    other=mix(w+R@V((.028,.092,.048)),woman.S+woman.B@V((-.205,-.179+.112*sin(q),-.575)),s)
    woman.arm(-1,other,pole=c.T@V((.39,.07,-.7)))

# Right bank • operator carries the order to the desk. Screen landmarks
# constrain a real pelvis, shoulder, elbow, palm, handset and pen in depth.
operator=Actor('Right desk • tall caller',khaki)
for t in frames(156,219-1):
    x,y,d,yaw,look,nod,lean,tx,ty,ex,ey,slant=curve(t,[
        (156,1740,112,2.82,42,-4,0,3,1818,413,1630,372,24),
        (170,1161,86,2.94,39,-14,-1,3,1215,382,1060,349,32),
        (176,981,95,3.02,31,-18,1,4,1021,392,925,349,35),
        (181,882,100,3.10,52,41,12,6,932,366,802,346,49),
        (184,810,98,3.105,65,17,7,7,890,375,765,337,55),
        (186,762,100,3.108,67,-8,3,8,834,379,731,344,53),
        (188,728,94,3.13,72,2,7,9,791,375,677,338,49),
        (191,680,108,3.166,76,52,15,10,741,377,631,346,42),
        (194,647,131,3.17,95,83,19,14,703,412,591,389,44),
        (196,629,155,3.16,102,90,22,19,687,439,576,397,48),
        (199,595,178,3.158,108,96,23,24,661,459,554,423,62),
        (201,563,188,3.157,107,96,24,29,634,466,529,431,79),
        (204,543,212,3.166,105,95,22,33,612,470,498,439,85),
        (206,531,232,3.188,104,89,24,36,584,462,471,449,88),
        (209,513,261,3.21,103,88,24,41,565,466,454,465,91),
        (211,510,283,3.204,103,87,23,45,560,478,451,482,90),
        (214,508,305,3.209,103,86,23,47,559,499,469,508,91),
        (216,509,315,3.199,104,85,21,48,565,502,497,516,90),
        (218,531,325,3.21,104,82,19,47,613,502,534,516,90)])
    c=Cam(t)
    H=c.unproject(x,y,d)
    body=c.T@rz(yaw)@rx(lean)
    S=H+body@V((0,.081,-.202))
    P=S-body@Z*.445
    operator.pose(t,H,yaw,look,nod,9 if t<196 else 4,lean=lean,neck=S,hip=P)
    operator.legs(t*.28,.124 if t<196 else .026,seated=clamp((t-195)/19,0,1))
    hp=on_phone(operator)
    cable(operator,hp-.088*Z,pt(.928,3.539,.854))
    w=c.unproject(tx,ty,d-.046)
    e=c.unproject(ex,ey,d-.181)
    w.z=max(w.z,.817); e.z=max(e.z,.811 if t<214 else .742)
    penR=c.T@ry(41 if t<200 else 19)@rx(-18)
    opR=c.T@ry(slant)@rx(-clamp((t-193)*7,12,85))
    # The pink ticket lies flat after release, behind the moving pen.
    ticket_pos=w+c.T@V((.057,.028,.04))
    rest=pt(1.235,3.107,.786)
    restR=rz(-11)@rx(-90)
    r=clamp((t-197)/6,0,1)
    operator.prop('order',ticket,mix(ticket_pos,rest,r),
                  opR.to_quaternion().slerp(restR.to_quaternion(),r).to_matrix())
    operator.arm(-1,w,e,hand='grip',wristR=c.T@ry(19)@rz(171))
    operator.prop('pen',stylus,w+penR@V((.005,0,.034)),penR)

a=Actor('Foreground observer',charcoal)
for t in frames(156,218):
    x,y,d,look,nod,bend,sx=curve(t,[
      (156,2952,222,2.02,-15,18,13,2913),(181,1493,219,1.911,-5,19,17,1374),
      (186,1243,204,1.862,4,22,18,1137),(191,1104,224,1.828,-3,22,20,976),
      (194,1047,248,1.837,1,23,20,934),(196,1012,248,1.841,-7,21,20,912),
      (198,974,242,1.845,-20,13,17,900),(201,916,232,1.872,-33,2,14,848),
      (206,847,224,1.853,-32,0,11,793),(211,786,228,1.827,-31,-1,10,731),
      (214,762,231,1.812,-30,0,9,708),(216,759,234,1.813,-28,1,8,703),
      (218,764,235,1.816,-27,1,8,703)])
    c=Cam(t)
    H=c.unproject(x,y,d)
    a.pose(t,H,22,look,nod,-7,lean=bend,side=8,neck=c.unproject(sx,y+158,d+.145))
    a.legs(t*.215,.047)
    a.arm(-1,a.S+c.T@V((-.076,-.344,-.335+.041*cos(.37*t))),pole=c.T@V((-.52,.21,-1)))
    a.arm(1,swing=-7)

group('07 • Transactions | aisle and rear bank')
# A clerk in the aisle with heels on the same floor as the desks.
a=Actor('Far side • files',lilac,True,.983)
for t in frames(156,218,2):
    x,y,dep,b,d=curve(t,[(156,933,127,6.128,-62,-63),(161,907,129,6.01,-52,-72),
                    (166,837,136,5.991,-41,-50),(171,676,141,5.895,-12,-36),
                    (176,504,149,5.81,-16,-41),(181,316,144,5.687,-58,-66),
                    (186,136,153,5.562,-62,-72),(191,-18,163,5.484,-52,-46),
                    (202,-338,155,5.193,-59,-51),(218,-559,168,5.106,-61,-60)])
    c=Cam(t)
    H=c.unproject(x,y,dep)
    a.pose(t,H,b,d,16,2,lean=10)
    a.legs((t-153)*.227,.146)
    p=a.S+a.B@V((.019,-.333,-.36+.038*cos(t*.39)))
    R=a.B@rx(-72)@rz(6*cos(t*.37))
    a.prop('documents',sheet,p,R)
    for j in (-1,1):
        a.arm(j,p+R@V((j*.101,.005,-.042)),hand='grip',wristR=R@rz(167))

a=Actor('Middle aisle • blue shirt',fog)
for t in frames(156,218):
    x,y,d,yaw,look=curve(t,[(156,1391,97,4.17,156,161),(166,1073,111,4.6,169,170),
      (171,894,115,4.822,169,172),(176,724,112,5.098,170,163),
      (181,533,116,5.27,174,156),(186,348,114,5.471,204,258),
      (191,199,132,5.64,243,267),(196,71,143,5.739,286,291),
      (203,-126,145,5.748,294,297),(218,-456,146,5.687,291,277)])
    c=Cam(t)
    q=(t-169)*.262
    H=c.unproject(x,y+3*cos(q*2),d)
    a.pose(t,H,yaw,look,2,2*sin(q),lean=4,twist=7*sin(q))
    a.legs(q,.337)
    for j in (-1,1):
        if j==1:
            a.arm(j,a.S+a.B@V((.257,-.315,-.323+.073*sin(q))))
        else: a.arm(j,swing=22*sin(q))

# Rear phone caller signalling with a yellow slip. Carrier point and
# paper angle are keyed separately to keep the quick changes of direction.
a=Actor('Rear • signal',ocean)
for t in frames(156,218):
    x,y,wx,wy,k=curve(t,[(156,2569,149,2451,222,-51),(180,1393,143,1273,209,-89),
       (186,1133,151,994,196,-93),(189,1036,154,902,198,-147),
       (191,983,158,866,169,-63),(193,944,162,822,177,-117),
       (196,897,176,768,191,-125),(198,849,177,729,182,-48),
       (201,785,171,672,173,-14),(203,741,168,642,141,11),
       (206,691,165,585,145,23),(208,655,166,557,149,-6),
       (211,619,167,513,141,26),(213,610,169,493,149,-27),
       (215,609,169,491,138,19),(218,631,173,517,154,31)])
    c=Cam(t); dep=5.746
    a.pose(t,c.unproject(x,y,dep),-4,-13,0,-3,lean=3)
    a.legs(t*.26,.031)
    on_phone(a,1)
    w=c.unproject(wx,wy,dep-.26)
    R=c.T@ry(k)@rx(21*sin(.65*t))
    a.arm(-1,w,hand='grip',wristR=R@rz(154),pole=c.T@V((-.29,.21,-.83)))
    a.prop('yellow call slip',call,w+R@V((0,.013,.074)),R)

a=Actor('Return desk • open palm',blue)
for t in frames(156,218,2):
    x,y,wx,wy=curve(t,[(156,1807,205,1693,302),(176,989,215,860,288),(181,800,224,681,291),
       (186,627,217,493,274),(191,506,230,377,287),(196,416,248,304,305),
       (201,327,255,217,333),(206,226,250,117,327),(211,149,249,43,327),
       (215,124,247,16,325),(218,165,249,59,320)])
    c=Cam(t)
    dep=4.508
    a.pose(t,c.unproject(x,y,dep),-7,-24,-6,-1,lean=6)
    a.legs(t*.22,.027,1)
    on_phone(a)
    a.arm(-1,c.unproject(wx,wy,dep-.434),wristR=c.T@ry(-24-8*sin(t*.37))@rx(-16),
          pole=c.T@V((-.51,.39,-1)))
extra('Right • older operator',grey,[(173,1911,284,82,-21,-23),(193,1430,289,81,-29,-19),
      (206,1039,292,84,-25,-29),(211,950,288,85,-13,-22),(218,989,294,86,-21,-22)],'phone',tilt=18)
extra('Right • far CRT',pale,[(169,1517,201,53,-3,-2),(186,949,217,54,-7,-23),
      (196,731,235,57,-6,-23),(206,531,243,60,-8,-22),(214,427,240,61,-5,-18),
      (218,463,240,63,-7,-9)],'seated',tilt=20)
extra('Desk by the print',runner,[(156,1657,194,65,169,160),(176,904,206,66,149,114),
      (186,544,211,66,148,95),(196,289,231,69,161,154),(206,56,227,72,174,176),
      (216,-66,213,75,151,167),(218,-29,210,75,148,165)],'seated',True)
extra('Far desk • phone and reach',sage,[(156,825,142,61,-5,13),(163,792,139,61,-15,-4),
      (171,607,137,60,-16,-21),(181,253,148,61,-18,-24),(187,76,146,76,-25,-26),
      (196,-209,132,81,-26,-26)],'phone',tilt=10)
extra('Far left • balding',grey,[(156,205,196,65,12,-12),(161,172,199,65,9,-14),
      (171,-73,208,67,15,19),(178,-403,209,66,11,13)],'phone',tilt=11)
extra('Near left • grey hair',slate,[(156,11,223,102,22,36),(166,-128,221,109,23,29),(176,-449,229,115,20,35)],'phone',tilt=16)
extra('Far left • pale blue',fog,[(156,322,134,62,19,-15),(161,304,133,63,5,25),
      (171,122,149,65,10,31),(181,-282,158,68,10,37)],'phone',tilt=19)
extra('Far left • teal',ocean,[(156,62,141,61,171,163),(161,74,147,59,155,158),
      (173,-149,146,54,168,163),(182,-570,153,49,164,156)],'walk',True)
for i,(x,y,h,b,m,mode,u) in enumerate([
    (7,106,64,-4,ivory,'phone',0),(161,114,39,-62,blue,'carry',-68),
    (189,119,47,168,runner,'walk',45),(306,92,54,28,grey,'stride',-43),
    (409,123,47,26,charcoal,'phone',0),(488,159,46,9,sage,'work',0),
    (549,109,43,28,blue,'phone',0),(615,153,39,-18,fog,'work',0),
    (838,101,41,-55,grey,'walk',-42),(1002,95,40,-68,runner,'stride',-129)]):
    extra('Window • %02d'%i,m,[(156,x,y,h,b,b+15),(162,x-41+u*.28,y+3,h,b,b+5),
        (171,x-256+u,y+10,h*.99,b,b-7),(181,x-591+u*1.83,y+13,h*.975,b,b+7),
        (191,x-909+u*2.3,y+17,h*.99,b,b+12),(204,x-1332+u*3.6,y+24,h,b,b+16)],mode,phase=i*.46,step=4)
for i,(x,y,h,b,m,mode) in enumerate([
    (525,145,54,29,slate,'walk'),(491,159,45,13,blue,'read'),(832,161,48,102,screen,'walk'),
    (878,176,41,-84,sage,'work'),(927,166,39,23,runner,'phone'),(972,155,45,-34,ocean,'walk'),
    (817,214,59,-65,grey,'phone')]):
    extra('Glass office • %02d'%i,m,[(166,x+1579,y-27,h,b,b-8),(188,x+533,y-15,h,b,b),
          (196,x+297,y-4,h,b,b+9),(206,x+79,y+1,h,b,b+20),
          (214,x,y,h,b,b+15),(218,x+29,y+1,h,b,b+6)],mode,phase=i*.73,step=4)

# FINAL OUTPUT
# Frames 1 and 2 in the supplied cut are a repeated exposure. Preserve
# the hold on the whole performance, including the dolly and all props.
for action in bpy.data.actions:
    for layer in action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for fc in bag.fcurves:
                    keys=fc.keyframe_points
                    if len(keys)>1 and keys[0].co.x==1 and keys[1].co.x<100:
                        keys[0].interpolation='CONSTANT'
                        keys.insert(2,keys[0].co.y,options={'FAST'})
                        fc.update()
sc.frame_set(1)
assert sc.render.engine=='BLENDER_WORKBENCH'
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(out/'scene.blend'),compress=True)
bpy.ops.render.render(animation=True)
