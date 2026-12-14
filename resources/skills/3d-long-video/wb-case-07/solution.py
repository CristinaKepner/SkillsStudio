"""CASE_07 | The ravine. Six matched setups, 24 fps, 1-based frame numbers.

Everything is generated here, including the joint profiles, rock faces, foliage,
hands and cameras. Distances are metres. Blocking notes use a 400-wide finder
with its optical centre at (200,86). Points in the notes are lifted to the
specified distances along a moving perspective camera. The figures, sets and
all connecting joints in the resulting project are world-space 3D geometry.
"""
from math import sin, cos, pi, radians as rad, sqrt, atan
from random import Random
from pathlib import Path
import bpy
from mathutils import Vector as V, Quaternion as Q

REPRESENTATION = "G2"

# Matched caption
TIER_CAPTION_V3 = {
  "tier": "L2",
  "caption_v3": {
    "overview": "写实的年代电影画面，山谷里巨石嶙峋，林木间透出明亮的日光。几名身穿深蓝立领制服的男子与一名蓄着浓密络腮胡的壮汉、一名穿浅色长衫的长发男人同处山林。暖褐岩壁、墨绿树影和深蓝衣料色彩浓郁，明暗反差鲜明。",
    "watermark": None,
    "bgm": None,
    "shots": [
      {
        "shot_index": 1,
        "start_time": 0.0,
        "end_time": 0.25,
        "description": "中央偏右的中年男人紧挨着一块浅褐色巨石，黑色长直发垂到肩头，额头高，唇上有两撇细胡子，眉心紧蹙，双眼睁大，嘴微张。他身上是带暗色滚边的灰米色长衫，布面有细密的光泽。左缘近处只见另一个人深蓝色衣襟和棕色皮带的一角。几片黄绿的细长竹叶虚掩在两人前面。"
      },
      {
        "shot_index": 2,
        "start_time": 0.25,
        "end_time": 1.92,
        "description": "花岗岩前偏左的青年男子瘦削，头顶黑发短而蓬松，两鬓剃得很短，戴一副细金属框圆眼镜，眼神惊慌。鼻下、嘴边和下巴沾着大片暗红血迹。深蓝厚布制服有红色细滚边和黄铜圆扣，棕色皮背带斜过胸前。右侧阳光照亮他的脸颊、耳廓和肩头，身后的粉褐色石壁上有深浅不一的斜纹。"
      },
      {
        "shot_index": 3,
        "start_time": 1.92,
        "end_time": 6.13,
        "description": "中央的壮年男人身材厚实，头发剃得极短，肤色黝黑，额头和两颊有凹凸的疤痕，浓黑的络腮胡垂到颈前。他眉头紧锁，眼睛朝向左上方，神情惊惧。棕色旧外套里是深色衣衫，脖子上围着黑底浅条纹的布巾。近处左侧是另一名男子的深蓝色制服和衣袖，背后树干和草木一片斑驳，逆光在短发和胡须边缘勾出金边。"
      },
      {
        "shot_index": 4,
        "start_time": 6.13,
        "end_time": 8.04,
        "description": "偏左的中年男人剃着黑灰寸头，颧骨突出，唇上有整齐的短髭，下巴留着一小撮胡须，目光冷峻。深藏蓝立领制服的领口和袖口镶有红边，袖边露出一截泛白的衬衫布。右侧近处的手枪呈蓝黑色，金属表面有一线冷光。右下角近处只露出络腮胡男人的一点头顶，后方可见青年的蓬松黑发。后方山崖上灰黄的岩石间散布着一簇簇深绿树丛。"
      },
      {
        "shot_index": 5,
        "start_time": 8.04,
        "end_time": 8.83,
        "description": "两名男子在林间对峙。左上方近处是深蓝色制服的衣袖，袖口有窄红边和一颗金属扣，旁边的黑色手枪轮廓分明。中下方的男人头发极短，脸上有疤，络腮胡浓密，双眼圆睁，嘴唇微张。棕褐色外套领间是一团黑灰条纹围巾，右侧可见他摊开的手掌，指尖透着暖红。后方浅色崖壁与深绿树影交错。"
      },
      {
        "shot_index": 6,
        "start_time": 8.83,
        "end_time": 10.0,
        "description": "中间身穿藏蓝制服的中年男人神情严肃，短发贴着头皮，嘴上留着短髭。硬挺的衣料上沾有尘土，立领和门襟镶着红边，两侧胸袋带尖角袋盖，铜色纽扣在日光下发亮。右下方近处是络腮胡男人的后脑和侧脸，下缘中央露出几根手指。后排左侧的男子黑发短而直，右侧青年头发蓬松，嘴边带血。远处的黄褐色山岩上散生着翠绿的树木。"
      }
    ]
  },
  "reference_role": "白模参考视频 V1 严格用于还原人物肢体动作与关节姿态、手脚接触时机、相对位置、动作时序和镜头运动。人物相貌、服装、道具与环境的真实外观、材质、光照和画面质感以文字描述为准，呈现符合文字描述画风、色彩与材质细节的目标画面。禁止复制白模的灰白色外观、简化几何形状、材质、照明和渲染风格。",
  "audit": {
    "tier": "L2",
    "proxy_verified": True,
    "omitted_conflicts": [
      "第3段男人肩后短暂的浮尘未单独表现。",
      "第5段左下缘仅露一角的深色腰间配件未单独表现。"
    ],
    "subjects": [
      {
        "anchor": "开头巨石右侧、竹叶后的男人",
        "appearance": "中年，黑色齐肩长发，细八字胡，灰米色长衫，神情惊愕。"
      },
      {
        "anchor": "开头左缘近处及第2段岩壁前偏左的青年，第4段右下角后方，末段后排右侧",
        "appearance": "黑色蓬松短发，细框圆眼镜，嘴边有血，深蓝制服配棕色皮背带。"
      },
      {
        "anchor": "第3段中央、第4段右下角近处、第5段中下方及末段右下角近处的男人",
        "appearance": "身材粗壮，极短头发，浓密络腮胡，脸有疤痕，穿棕色外套，围深色条纹布巾。"
      },
      {
        "anchor": "第3段左侧近处、第4段偏左、第5段左上方和末段中央的男人",
        "appearance": "中年，黑灰寸头，短髭和下巴短须，深蓝厚布制服配细红滚边和铜扣，白衬衫袖口。"
      },
      {
        "anchor": "末段左下角后排的男子",
        "appearance": "成年男性，短黑发，两侧剪得很短，眉毛浓，肤色偏深，衣着被下边缘遮住。"
      }
    ]
  }
}

OUT = Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.name = '07 | Ravine'
sc.render.engine = 'BLENDER_WORKBENCH'
sc.render.resolution_x, sc.render.resolution_y = 1280, 720
sc.render.resolution_percentage = 100
sc.render.fps = 24
sc.frame_start, sc.frame_end = 1, 240
sc.render.image_settings.media_type = 'VIDEO'
sc.render.ffmpeg.format = 'MPEG4'
sc.render.ffmpeg.codec = 'H264'
sc.render.ffmpeg.constant_rate_factor = 'MEDIUM'
sc.render.ffmpeg.audio_codec = 'NONE'
sc.render.filepath = str(OUT / 'L2.mp4')
sc.render.use_file_extension = True
sh = sc.display.shading
sh.light = 'STUDIO'
sh.studio_light = 'outdoor.sl'
sh.color_type = 'MATERIAL'
sh.show_specular_highlight = False
sh.show_shadows = False
sh.show_cavity = True
sh.use_dof = True
sh.cavity_type = 'BOTH'
sh.cavity_ridge_factor = .35
sh.cavity_valley_factor = 1.05
sh.curvature_ridge_factor = .42
sh.curvature_valley_factor = .58
sc.display.matcap_ssao_distance = .064
sc.display.matcap_ssao_samples = 12
sc.display.render_aa = 'FXAA'
sc.view_settings.view_transform = 'Standard'
sc.view_settings.exposure = .33
sc.world = bpy.data.worlds.new('Skylight')
sc.world.color = (.61, .73, .78)
sc.render.film_transparent = False

# Apply a fixed 2.35 aperture after the Workbench depth-of-field pass.
gate=bpy.data.node_groups.new('Scope | 1280 x 544','CompositorNodeTree')
sc.compositing_node_group=gate
gate.interface.new_socket(name='Image',in_out='OUTPUT',socket_type='NodeSocketColor')
plate=gate.nodes.new('CompositorNodeRLayers')
crop=gate.nodes.new('CompositorNodeCrop')
crop.inputs['X'].default_value=0
crop.inputs['Y'].default_value=88
crop.inputs['Width'].default_value=1280
crop.inputs['Height'].default_value=544
crop.inputs['Alpha Crop'].default_value=True
over=gate.nodes.new('CompositorNodeAlphaOver')
over.inputs['Background'].default_value=(0,0,0,1)
output=gate.nodes.new('NodeGroupOutput')
gate.links.new(plate.outputs['Image'],crop.inputs['Image'])
gate.links.new(crop.outputs['Image'],over.inputs['Foreground'])
gate.links.new(over.outputs['Image'],output.inputs['Image'])
for k,node in enumerate((plate,crop,over,output)):node.location=(k*270,0)

bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
bpy.context.preferences.filepaths.save_version = 0

X,Y,Z = V((1,0,0)), V((0,1,0)), V((0,0,1))
def rx(a): return Q(X,rad(a))
def ry(a): return Q(Y,rad(a))
def rz(a): return Q(Z,rad(a))
def clamp(x,l=0,h=1): return min(h,max(l,x))

def at(t, keys):
    """Local shape-preserving cubic interpolation, including fast reversals."""
    if t<=keys[0][0]: return keys[0][1:]
    if t>=keys[-1][0]: return keys[-1][1:]
    k=0
    while t>keys[k+1][0]: k+=1
    a,b=keys[k:k+2]
    h=b[0]-a[0]
    u=(t-a[0])/h
    def slope(k,i):
        def d(j):
            return (keys[j+1][i]-keys[j][i])/(keys[j+1][0]-keys[j][0])
        if k==0: return d(k)
        if k==len(keys)-1: return d(k-1)
        l,r=d(k-1),d(k)
        return 2*l*r/(l+r) if l*r>0 else 0
    return tuple(a[i]+(b[i]-a[i])*u*u*(3-2*u)+h*u*(1-u)*((1-u)*slope(k,i)-u*slope(k+1,i)) for i in range(1,len(a)))

def mat(name,rgb):
    m=bpy.data.materials.new(name)
    m.diffuse_color=(*rgb,1.0)
    m.roughness=1
    return m

def clay(name,c):
    return (mat(name,c),mat(name+' | plane',[x*.54 for x in c]))
O=clay('Officer | indigo',(.125,.292,.518))
B=clay('Kneeling man | fired earth',(.757,.347,.191))
G=clay('Young man | sea green',(.178,.535,.476))
L=clay('Man by rock | straw',(.821,.66,.365))
W=clay('Witness | mulberry',(.427,.314,.495))
ink=mat('Stage prop | graphite',(.063,.081,.103))
edge=mat('Stage prop | slate',(.116,.147,.170))

stone=[mat('Chalk '+str(i),v) for i,v in enumerate([
    (.573,.559,.534),(.677,.643,.596),(.710,.687,.635),(.565,.520,.456),
    (.508,.496,.475),(.565,.600,.594),(.477,.500,.488),(.732,.708,.66)])]
leaves=[mat('Grove '+str(i),v) for i,v in enumerate([
    (.309,.389,.320),(.406,.481,.385),(.355,.446,.39),(.47,.527,.43),(.533,.578,.451),(.60,.642,.41)])]
bark=mat('Bark',(.326,.318,.298))

def group(name,parent=None):
    g=bpy.data.collections.new(name)
    (parent or sc.collection).children.link(g)
    return g

def obj(name,data=None,parent=None):
    a=bpy.data.objects.new(name,data)
    collection.objects.link(a)
    a.rotation_mode='QUATERNION'
    if parent is not None: a.parent=parent
    if not data: a.empty_display_size=.025
    return a

def mesh(name,v,f,materials,smooth=True,inds=None):
    m=bpy.data.meshes.new(name)
    m.from_pydata(v,[],f)
    for color in materials: m.materials.append(color)
    if smooth: m.polygons.foreach_set('use_smooth',[True]*len(f))
    if inds is not None: m.polygons.foreach_set('material_index',inds)
    m.update()
    return m

def put(o,p=None,q=None,s=None,t=None):
    if p is not None: o.location=p
    if q is not None:
        if t is not None and o.rotation_quaternion.dot(q)<0: q=-q
        o.rotation_quaternion=q
    if s is not None: o.scale=s
    if t is not None:
        if p is not None: o.keyframe_insert('location',frame=t)
        if q is not None: o.keyframe_insert('rotation_quaternion',frame=t)
        if s is not None: o.keyframe_insert('scale',frame=t)
    return o

def block(name,p,d,c,bevel=0,parent=None,q=None):
    v=[(x*d[0]/2,y*d[1]/2,z*d[2]/2) for z in (-1,1) for x,y in [(-1,-1),(1,-1),(1,1),(-1,1)]]
    f=[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
    a=put(obj(name,mesh(name,v,f,[c],False),parent),p,q)
    if bevel:
        e=a.modifiers.new('Soft edge','BEVEL')
        e.width=bevel
        e.segments=4
        e.harden_normals=True
    return a

def rings(profile,n):
    v=[]; f=[]
    for j,(z,xr,yr,offset) in enumerate(profile):
        for i in range(n):
            u=2*pi*i/n
            v.append((xr*cos(u),offset+yr*sin(u),z))
            if j:
                i0=(j-1)*n+i; i1=(j-1)*n+(i+1)%n
                f.append((i0,i1,i1+n,i0+n))
    f.append(tuple(range(n-1,-1,-1)))
    f.append(tuple(range((len(profile)-1)*n,len(v))))
    return v,f

library={}
def skin(role,c,profile,n=32):
    k=(role,c)
    if k not in library:
        v,f=rings(profile,n)
        library[k]=mesh(role,v,f,[c])
    return library[k]

def softprofile(p,steps=4):
    # Smooth splines through sculpted anatomical sections.
    out=[]
    for i in range(len(p)-1):
        a,b,c,d=p[max(i-1,0)],p[i],p[i+1],p[min(i+2,len(p)-1)]
        for j in range(steps):
            u=j/steps
            out.append([b[k]+.5*u*((c[k]-a[k])+u*((2*a[k]-5*b[k]+4*c[k]-d[k])+u*(-a[k]+3*b[k]-3*c[k]+d[k]))) for k in range(4)])
    return out+[p[-1]]

def skull(palette):
    # Intersect one continuous rounded, featureless cranium with a frontal
    # plane. Re-use the boundary vertices for its single flush, flat cue.
    k=('Head',palette)
    if k in library:return library[k]
    sections=[(-.117,.007,.014,-.047),(-.112,.032,.035,-.042),
        (-.094,.054,.060,-.029),(-.065,.069,.077,-.014),(-.026,.077,.090,-.005),
        (.012,.080,.096,.0),(.050,.078,.092,.003),(.078,.069,.080,.005),
        (.100,.050,.061,.006),(.114,.026,.032,.006),(.118,.006,.007,.006)]
    v,faces=rings(softprofile(sections,6),80)
    d=-.086
    verts=[]; f=[]; indices={}; rim=set()
    def index(x):
        key=tuple(round(u,7) for u in x)
        if key not in indices: indices[key]=len(verts); verts.append(key)
        return indices[key]
    for poly in faces:
        ids=[]
        for j,b in enumerate(poly):
            x,y=V(v[poly[j-1]]),V(v[b])
            if (x.y<d)!=(y.y<d):
                s=index(x.lerp(y,(d-x.y)/(y.y-x.y)))
                ids.append(s); rim.add(s)
            if y.y>=d: ids.append(index(y))
        if len(ids)>=3: f.append(ids)
    from math import atan2
    f.append(sorted(rim,key=lambda i:atan2(verts[i][2]+.01,verts[i][0])))
    m=mesh('Head + planar cue',verts,f,palette)
    m.polygons[-1].material_index=1
    m.polygons[-1].use_smooth=False
    library[k]=m
    return m

def ellipsoid(name,c,parent=None,p=None,s=None,q=None):
    profile=[(sin(pi*i/24),max(.002,cos(pi*i/24)),max(.002,cos(pi*i/24)),0) for i in range(-12,13)]
    return put(obj(name,skin('Oval',c,profile),parent),p,q,s)

def link(o,a,b,t=None,r=1):
    v=b-a
    return put(o,a,v.to_track_quat('Z','Y'),(r,r,v.length),t)

def rod(name,c,parent=None,kind='joint'):
    # Radii in metres and longitudinal coordinates in fractions of joint distance.
    prof={
    'neck':[(-.10,.053),(.06,.063),(.43,.057),(.82,.053),(1.08,.047)],
    'upperarm':[(-.207,.008),(-.18,.035),(-.107,.057),(.025,.069),(.22,.070),(.47,.061),(.77,.051),(.98,.044),(1.11,.029),(1.14,.007)],
    'forearm':[(-.14,.007),(-.10,.030),(.01,.046),(.19,.052),(.38,.048),(.70,.038),(.96,.031),(1.06,.025),(1.09,.008)],
    'thigh':[(-.16,.023),(-.06,.074),(.14,.093),(.42,.085),(.72,.069),(1,.056),(1.10,.034),(1.13,.01)],
    'shin':[(-.12,.01),(-.08,.035),(.01,.056),(.28,.066),(.5,.056),(.78,.038),(.99,.033),(1.08,.012)],
    'finger':[(-.26,.12),(-.19,.67),(-.09,.94),(.07,1),(.84,.95),(1,.85),(1.16,.61),(1.21,.13)],
    'joint':[(-.1,.12),(-.07,.64),(0,.93),(.24,1),(.8,.96),(1,.87),(1.09,.13)]}[kind]
    p=softprofile([(a,b,b,0) for a,b in prof],3)
    return obj(name,skin(kind,c,p,20 if kind=='finger' else 32),parent)

class Setup:
    def __init__(self,num,start,end,lens,height,elevation,motion):
        global collection
        self.name=f'{num:02d} | '
        self.group=collection=group(self.name+'Stage')
        self.num=num
        self.start,self.end=start,end
        self.fl=lens*400/36
        self.h=height
        self.e=elevation
        self.motion=motion
        self.center=V(((num-1)*80,0,0))
        cd=bpy.data.cameras.new(self.name+'Perspective')
        self.camera=obj(self.name+'Camera',cd)
        cd.sensor_fit='HORIZONTAL'
        cd.sensor_width=36
        cd.lens=lens
        cd.clip_start=.012
        cd.clip_end=36
        cd.dof.use_dof=True
        cd.dof.focus_distance=[2.39,2.30,2.04,2.54,2.96,3.3][num-1]
        cd.dof.aperture_fstop=[4.5,4.,7.,10.,6.,7.][num-1]
        for t,d in {3:[(47,1.76),(54,1.69),(61,2.03),(70,2.14),(106,2.13),(123,2.02),(136,1.86),(147,1.83)],
                    4:[(148,2.77),(155,2.53),(165,2.47),(178,2.20),(193,2.16)],
                    6:[(213,3.54),(222,3.49),(232,3.16),(240,2.93)]}.get(num,[]):
            cd.dof.focus_distance=d
            cd.dof.keyframe_insert('focus_distance',frame=t)
        marker=sc.timeline_markers.new(self.name+'Cut',frame=start)
        marker.camera=self.camera
        if num==1: sc.camera=self.camera

        for t in range(start,end+1): self.frame(t,True)
        self.frame(start)
    def frame(self,t,bake=False):
        # Measured features on distant cliffs: dx,dy in 1280x720, roll,
        # camera truck, forward travel. Estimate a finite-depth pan.
        self.t=t
        x,y,r,tx,ty=at(t,self.motion)
        far={1:3.8,2:3.2,3:14.,4:19.,5:12.,6:19.}[self.num]
        self.p=self.center+V((tx,ty,self.h))
        self.R=rz(atan(x/(3.2*self.fl)+tx/far)*180/pi)@ry(-r)@rx(self.e+atan(y/(3.2*self.fl))*180/pi)
        if bake: put(self.camera,self.p,self.R@rx(90),t=t)
        return self
    def ray(self,x,y):
        return self.R@V(((x-200)/self.fl,1,(86-y)/self.fl))
    def pt(self,x,y,d):
        return self.p+d*self.ray(x,y)
    def project(self,v):
        a=self.R.inverted()@(v-self.p)
        return (200+self.fl*a.x/a.y,86-self.fl*a.z/a.y,a.y)
    def rot(self,yaw=0,up=0,roll=0):
        return self.R@ry(roll)@rz(yaw)@rx(-up)
    def run(self):
        for t in range(self.start,self.end+1):
            self.frame(t)
            yield t
        self.frame(self.start)

def two_bone(a,b,l1,l2,pole):
    direction=b-a
    d=clamp(direction.length,abs(l1-l2)+.0001,l1+l2-.00001)
    axis=direction.normalized()
    reach=(l1*l1-l2*l2+d*d)/(2*d)
    off=(pole-axis*pole.dot(axis)).normalized()
    return a+direction*(reach/d)+off*sqrt(max(0,l1*l1-reach*reach))

CHEST=softprofile([(-.475,.098,.075,.003),(-.43,.136,.093,.003),(-.365,.139,.098,0),
    (-.297,.139,.10,0),(-.218,.161,.116,-.007),(-.138,.181,.126,-.005),
    (-.077,.188,.122,.002),(-.014,.192,.106,.006),(.024,.185,.09,.006),
    (.048,.146,.075,.004),(.072,.085,.058,.001),(.075,.042,.044,0)])
HIPS=softprofile([(-.126,.065,.053,0),(-.093,.131,.083,0),(-.047,.156,.105,.011),
    (.005,.154,.111,.012),(.067,.148,.107,.009),(.104,.13,.092,0),(.111,.088,.069,0)])

class Figure:
    """A split pelvis and rib cage with four two-link chains, wrists, feet
    and a free neck. Negative local X is the figure's anatomical right."""
    def __init__(self,cam,name,palette,build=1,cranium=(1,1,1),grip=False,palm=False):
        global collection
        self.cam=cam
        self.col=collection=group(cam.name+name,cam.group)
        self.name=name
        self.size=build
        self.color=c=palette[0]
        self.head=obj('Head | '+name,skull(palette))
        self.head.scale=cranium
        self.neck=rod('Neck',c,kind='neck')
        self.chest=obj('Torso',skin('Rib cage',c,CHEST,48))
        self.hips=obj('Pelvis',skin('Pelvis',c,HIPS,40))
        self.parts={}
        for side,label in ((-1,'R'),(1,'L')):
            for kind in ('upperarm','forearm','thigh','shin'):
                self.parts[side,kind]=rod(label+' '+kind,c,kind=kind)
            for kind in ('foot','knee','elbow','ankle','wrist'):
                self.parts[side,kind]=ellipsoid(label+' '+kind,c)
            if side==-1 and grip:
                self.parts[side,'hand']=closed_hand(c)
            elif side==1 and palm:
                self.parts[side,'hand']=open_hand(c)
            else:
                h=obj(label+' hand')
                ellipsoid(label+' palm',c,h,(0,-.012,-.072),(.034,.048,.087))
                ellipsoid(label+' thumb',c,h,(-side*.016,-.05,-.058),(.019,.021,.047),rx(-20))
                self.parts[side,'hand']=h
        collection=cam.group
    def joint(self,s,name,p,r):
        put(self.parts[s,name],p,s=(r,r,r),t=self.cam.t)
    def body(self,head,headrot,shoulders,spine,pelvis=None):
        t=self.cam.t
        k=self.size
        self.s=shoulders
        self.q=spine
        self.t=t
        self.a={i:shoulders+spine@V((i*.174*k,0,-.008)) for i in (-1,1)}
        self.h=pelvis if pelvis is not None else shoulders+spine@V((0,.004,-.508))
        put(self.head,head,headrot,t=t)
        socket=head+headrot@V((0,.022,-.055))
        link(self.neck,shoulders-spine@Z*.011,socket,t,k)
        vert=spine.inverted()@(shoulders-self.h)
        to_spine=Z.rotation_difference(vert.normalized())
        put(self.chest,shoulders,spine@to_spine,(k,k,vert.length/.508),t=t)
        put(self.hips,self.h,spine,(k,k,1),t=t)
    def pose(self,head,torso):
        x,y,d,yaw,up,roll=head
        a,b,behind,turn,tilt,lean=torso
        C=self.cam
        self.body(C.pt(x,y,d),C.rot(yaw,up,roll),C.pt(a,b,d+behind),C.rot(turn,tilt,lean))
    def arm(self,side,wrist=None,elbow=None,handq=None,pole=None,swing=0,spread=0):
        t=self.t; k=self.size
        a=self.a[side]; q=self.q
        if wrist is None:
            drop=q@ry(-side*(6+spread))@rx(swing)
            elbow=a+drop@V((0,0,-.31))
            handq=drop@rx(-15)@ry(side*6)
            wrist=elbow+handq@V((0,0,-.262))
        if elbow is None:
            elbow=two_bone(a,wrist,.31,.262,pole if pole is not None else q@V((side*.6,.35,-1)))
        if handq is None: handq=(elbow-wrist).to_track_quat('Z','Y')
        link(self.parts[side,'upperarm'],a,elbow,t,k)
        link(self.parts[side,'forearm'],elbow,wrist,t,k)
        self.joint(side,'elbow',elbow,.044*k)
        self.joint(side,'wrist',wrist,.030*k)
        put(self.parts[side,'hand'],wrist,handq,t=t)
    def legs(self,walk=0,bend=0):
        for s in (-1,1):
            hip=self.h+self.q@V((s*.092*self.size,0,0))
            front=self.q@(-Y); front.z=0; front.normalize()
            across=V((-front.y,front.x,0))
            phase=walk+s*pi*.5
            run=min(1,abs(walk)*2)
            travel=run*.211*sin(phase)-.355*bend
            lift=run*.089*max(0,cos(phase))
            ankle=hip+front*travel+across*(s*(.022+.039*bend))
            ankle.z=.088+lift
            knee=two_bone(hip,ankle,.444,.43,front+across*s*.16)
            link(self.parts[s,'thigh'],hip,knee,self.t,self.size)
            link(self.parts[s,'shin'],knee,ankle,self.t,self.size)
            self.joint(s,'knee',knee,.054*self.size)
            self.joint(s,'ankle',ankle,.034)
            fq=(-Y).rotation_difference(front)@rz(s*6)@rx(58*bend+lift*113)
            put(self.parts[s,'foot'],ankle+fq@V((0,-.056,-.032)),fq,(.052,.127,.056),self.t)
    def simple(self,head,torso,walk=0,bend=0):
        self.pose(head,torso)
        for s in (-1,1): self.arm(s,swing=sin(walk)*s*14)
        self.legs(walk,bend)

    def reach(self,x,y,yaw,pitch,twist=0,length=.565,pole=(-.1,-.35,-1)):
        """Lift a drawn palm track onto the arm's reach sphere. Palm and
        its inert stage silhouette share a transform throughout the action."""
        C=self.cam
        q=C.R@rz(yaw)@ry(pitch)@rx(twist)
        ray=C.ray(x,y)
        diff=self.a[-1]+q@HOLD-C.p
        base=diff.dot(ray)/ray.length_squared
        dz=sqrt(max(.0001,(length**2-(diff-ray*base).length_squared)/ray.length_squared))
        d=base+(dz if yaw>0 else -dz)
        wrist=C.pt(x,y,d)-q@HOLD
        self.arm(-1,wrist,handq=q,pole=C.R@V(pole))

HOLD=V((.047,0,.002))
def closed_hand(c):
    wrist=obj('R | wrist and held stage prop')
    root=put(obj('R | grasp',parent=wrist),HOLD,s=(.847,.88,.875))
    ellipsoid('Palm',c,root,(-.009,.000,.001),(.039,.038,.045))
    # Contact fingers bent around a solid, nonfunctional theatre prop.
    for j in range(4):
        z=.030-j*.020
        x=.020-j*.002
        chain=[(-.017,-.018,z), (x,-.031,z-.003), (x+.018,-.018,z-.004),(x+.018,.011,z-.006)]
        if j==0: chain=[(-.013,-.019,z),(.019,-.029,z),(.047,-.024,z),(.061,-.013,z-.004)]
        for a,b in zip(chain,chain[1:]):
            link(rod('Curl',c,root,'finger'),V(a),V(b),r=.0117-j*.0003)
    for a,b in [((-.03,.015,-.007),(-.022,.029,.028)),((-.022,.029,.028),(.023,.029,.033))]:
        link(rod('Thumb',c,root,'finger'),V(a),V(b),r=.015)
    silhouette=put(obj('Theatre silhouette',parent=root),(0,0,0))
    block('Prop body',(.065,0,.059),(.183,.039,.044),ink,.007,silhouette)
    block('Prop top plane',(.062,0,.079),(.167,.031,.009),edge,.003,silhouette)
    block('Prop base',(.008,0,.004),(.038,.03,.116),ink,.007,silhouette,ry(12))
    block('Prop heel',(-.021,0,.051),(.034,.034,.027),ink,.006,silhouette)
    block('Prop end relief',(.157,0,.059),(.004,.033,.036),edge,.002,silhouette)
    return wrist

def open_hand(c):
    hand=obj('L | open hand')
    ellipsoid('Palm',c,hand,(0,.0,.049),(.049,.022,.061))
    ellipsoid('Knuckle span',c,hand,(0,0,.077),(.047,.018,.027))
    ellipsoid('Thumb pad',c,hand,(-.024,-.009,.042),(.025,.016,.034),ry(-15))
    for i,(x,z,length,bias,flex) in enumerate([
        (-.034,.087,.086,-.006,0),(-.011,.093,.095,.000,2),
        (.012,.09,.089,.006,6),(.033,.079,.073,.010,13)]):
        p=V((x,0,z))
        for j,r in enumerate((.44,.315,.245)):
            v=rx(flex+j*4)@V((bias*r,0,length*r))
            link(rod('L | digit %d.%d'%(i,j),c,hand,'finger'),p,p+v,r=(.0126-.001*j)*(.91 if i==3 else 1.))
            p+=v
    chain=[(-.027,-.005,.026),(-.057,-.014,.048),(-.077,-.015,.063),(-.086,-.021,.084)]
    for j,(a,b) in enumerate(zip(chain,chain[1:])):
        link(rod('Thumb',c,hand,'finger'),V(a),V(b),r=.016-j*.0013)
    return hand

class Set:
    """Static relief and branching grove, batched by material family."""
    def __init__(self,C,seed):
        self.C=C
        self.rng=Random(seed)
        self.u=self.rng.uniform
        self.pick=self.rng.choice
        self.v=[]; self.f=[]; self.m=[]; self.inds=[]
        self.n=0
        block('Earth',(C.center.x,6,-.12),(26,27,.24),stone[3])
    def add(self,v,polys,c):
        k=len(self.v)
        if c not in self.m:self.m.append(c)
        self.v.extend(v)
        self.f.extend([tuple(k+j for j in face) for face in polys])
        self.inds.extend([self.m.index(c)]*len(polys))
    def flush(self,name,smooth=False):
        if not self.v: return
        obj(name,mesh(name,self.v,self.f,self.m,smooth,self.inds))
        self.v=[]; self.f=[]; self.m=[]; self.inds=[]
    def relief(self,depth,cells,rows,shear,rough,colors):
        u=self.u
        p=[]
        # Broken faces, inclined fissures and shallow terraces.
        for i in range(rows+1):
            for j in range(cells+1):
                x=-505+1200*(j+u(-.24,.24))/cells
                y=-225+650*(i+u(-.24,.24))/rows
                d=depth+rough*(1.31*sin(26*j)+u(-.48,.48)+.4*sin(7*i+11*j))
                p.append(self.C.pt(x-y*shear,y,d))
        for i in range(rows):
            for j in range(cells):
                a=i*(cells+1)+j
                v=[p[a],p[a+cells+1],p[a+cells+2],p[a+1]]
                self.add(v,[(0,1,2),(2,3,0)],self.pick(colors))
    def mass(self,x,y,w,h,d,c,tilt=0,noise=.16,cone=0,n=9):
        # Irregular rounded cliff blocks or clumps of foliage in the scene.
        u=self.u
        unit=d/self.C.fl
        center=self.C.pt(x,y,d)
        v=[]; f=[]
        cross=[(-1,.23),(-.76,.75),(-.32,1),(.24,.94),(.68,.74),(.93,.42),(1,.17)]
        profile=[u(1-noise,1+noise) for j in range(n)]
        for i,(a,b) in enumerate(cross):
            for j in range(n):
                t=2*pi*j/n
                r=profile[j]*b*u(1-noise*.5,1+noise*.5)*(1-cone*(a+.32))
                v.append(center+self.C.R@ry(tilt)@V((w*r*cos(t),min(w,h)*r*sin(t)*.76,h*(a+noise*u(-.36,.36))))*unit)
                if i:
                    m=(i-1)*n+j
                    k=(i-1)*n+(j+1)%n
                    f.extend([(m,k,k+n),(k+n,m+n,m)])
        f.extend([list(reversed(range(n))),list(range(len(v)-n,len(v)))])
        self.add(v,f,c)
    def twig(self,a,b,r1,r2,d,c=bark):
        A,B=[self.C.pt(*p,d) for p in (a,b)]
        q=(B-A).to_track_quat('Z','Y')
        v=[]; f=[]
        for p,r in [(A,r1),(B,r2)]:
            for j in range(7):
                t=2*pi*j/7
                v.append(p+q@V((r*cos(t),r*sin(t),0))*(d/self.C.fl))
        for i in range(7): f.append((i,(i+1)%7,(i+1)%7+7,i+7))
        self.add(v,f,c)
    def blade(self,x,y,x1,y1,w,d,c):
        v=[]
        for i,(s,r) in enumerate([(0,0),(.25,.74),(.48,1),(.71,.65),(1,0)]):
            t=V((x1-x,y1-y)); ac=V((t.y,-t.x)).normalized()
            for side in (-1,0,1):
                uv=V((x,y))+t*s+ac*(w*(side+.45)*r)
                v.append(self.C.pt(*uv,d*(1-.03*s+.0009*w*r*abs(side))))
        faces=[]
        for i in range(4):
            for j in range(2):
                k=i*3+j
                faces.append((k,k+1,k+4,k+3))
        self.add(v,faces,c)
    def grove(self):
        # Reverse-angle forest. The fork at right and pale window in the
        # middle distance are carried across both setups.
        u=self.u
        self.relief(20,25,9,.21,.5,[stone[1],stone[2],stone[3],stone[0]])
        for j in range(34):
            x=u(-345,492)
            self.mass(x,u(50,205),u(23,62),u(44,132),17,self.pick(stone[:5]),u(-15,24))
        self.flush('Gully | terraces')
        for i in range(76):
            x=u(-330,510)
            self.mass(x,u(100,224),u(14,53),u(15,77),14.8,self.pick(leaves[:5]),u(-20,20))
        for i in range(35):
            x=u(-317,502)
            y=u(50,155)
            self.mass(x,y,u(11,40),u(30,72),14.45,self.pick(leaves[:4]),u(-15,15),cone=.54)
        self.flush('Far canopy',True)
        for x,y,lean,w in [(-197,233,20,7),(-155,189,23,4),(-137,192,-13,7),(-120,170,-8,4),
                           (18,184,31,9),(50,153,12,6),(75,151,17,3),
                           (201,164,12,4),(358,203,-8,9),(368,188,19,5),(397,177,-4,6),(445,179,14,10)]:
            prev=(x,y)
            d=u(11,13)
            for j in range(5):
                p=(x+(j+1)*lean*.25+u(-3,3),y-(j+1)*51)
                self.twig(prev,p,w*(1.12-j*.18),w*(.95-j*.18),d)
                if j in (1,2,3):
                    for side in (-1,1):
                        q=(p[0]+side*u(45,119),p[1]-u(28,82))
                        self.twig(p,q,w*.46,.4,d)
                        for k in range(4):
                            self.mass(q[0]+u(-32,32),q[1]+u(-19,17),u(14,41),u(10,22),d-.3,self.pick(leaves[:5]),u(-24,24))
                prev=p
        self.flush('Pines | boughs',True)
        for i in range(57):
            x=u(-328,463)
            self.mass(x,u(151,233),u(13,43),u(18,53),10,self.pick(leaves[:5]))
        self.flush('Brush',True)
    def ravine(self,close):
        u=self.u
        self.relief(24,36,10,.38,.7,[stone[3],stone[4],stone[5],stone[6]])
        def xy(x,y):return ((x-178)*1.44+132,(y-80)*1.44+70) if close else (x,y)
        m=1.44 if close else 1
        for j in range(52):
            x=u(-244,480); y=u(-60,250)
            self.mass(*xy(x,y),m*u(22,59),m*u(45,129),21.7,self.pick(stone[:7]),u(6,34))
        for x,y,w,h,a in [(-187,96,59,176,10),(-132,56,42,145,-9),(-77,99,38,117,-12),
                            (-34,50,34,170,-4),(-6,118,51,91,-6),(155,-13,29,74,12),
                            (183,37,24,55,21),(331,122,17,102,29),(362,90,22,91,33),
                            (390,145,28,125,32)]:
            for j in range(3):
                self.mass(*xy(x+u(-w*.67,w*.67),y+u(-35,35)),m*w*u(.47,1),h*m,19.4-j*.24,
                          self.pick(stone[:4]),a+u(-6,6),.18,0,7)
        self.flush('Granite | broken columns')
        for i in range(160):
            x=u(-240,454)
            y=u(-22,211)
            if -197<x<16 and y<171:continue
            if x>292 and 35<y<148 and u(0,1)<.77: continue
            r=u(3,8)*m
            self.mass(*xy(x,y),r*1.35,r*u(1.3,2.4),18.5,self.pick(leaves[:5]),u(-8,8),.26,.31,8)
            self.mass(*xy(x,y+12),r*2.4,r*2.8,18.79,self.pick(stone[:7]),u(-25,26),.27,.15,7)
        for x,y,w in [(19,113,13),(56,46,10),(77,46,15),(92,37,13),(112,65,13),(144,78,16),
                       (171,65,10),(192,76,12),(205,110,10),(219,118,14),(256,76,10),(303,135,14),(342,180,15)]:
            self.mass(*xy(x,y),w*m,2*w*m,17.0,self.pick(leaves[:3]),-3,.24,.46,10)
            for j in range(6):
                self.mass(*xy(x+u(-w,w),y+u(-.2*w,1.2*w)),.74*w*m,1.14*w*m,16.76,
                          self.pick(leaves[:4]),u(-7,7),.34,.32,9)
        self.flush('Granite | upright shrubs',True)
    def boulder(self):
        # A real rounded shoulder abutment in the foreground, on the same
        # plane as the back of the man in the first setup.
        self.relief(5.1,16,5,.12,.13,stone[:4])
        self.flush('Talus')
        for i in range(49):
            x=self.u(16,504)
            y=self.u(125,250)
            end=(x+self.u(-108,143),self.u(-61,66))
            d=self.u(3.21,4.3)
            self.twig((x,y),end,self.u(.8,2.7),.31,d)
            for j in range(5):
                w=self.u(.15,1.12)
                a=x*(1-w)+w*end[0]; b=y*(1-w)+w*end[1]
                self.blade(a,b,a+self.u(-28,31),b+self.u(-9,31),self.u(1.1,3.6),d,self.pick(leaves))
        self.flush('River bamboo')
        self.mass(66,141,137,226,2.67,stone[1],-12,.057,0,21)
        self.mass(91,88,65,191,2.58,stone[0],-12,.046,0,17)
        self.flush('Boulder | support',True)
        for x,y,a,b,r in [(303,151,321,52,4),(273,160,387,118,5),(154,177,137,71,5),
                          (34,174,103,105,4),(185,63,210,0,4),(349,26,378,-48,6)]:
            self.blade(x,y,a,b,r,1.51,leaves[5])
        self.flush('Near reeds')
    def granite(self):
        self.relief(2.95,14,4,.69,.042,[stone[1],stone[2],stone[0]])
        self.flush('Rock wall')
        for x,y,w,h,a in [(19,17,74,211,28),(98,118,39,179,40),(342,121,88,230,19),(466,56,57,151,10)]:
            self.mass(x,y,w,h,2.82,self.pick(stone[:4]),a,.09,0,13)
        self.flush('Rock lip',True)
        self.twig((36,213),(2,-17),6,3.2,1.71)
        for x,y,a,b,r in [(140,196,112,133,7),(108,220,177,140,5),(61,194,107,153,5)]:
            self.blade(x,y,a,b,r,1.94,leaves[3])
        self.flush('Near stem')

# 1.  Six frames of the reaction at the boulder.
C=Setup(1,1,6,95,.95,9,[(1,0,0,0,0,0),(3,3,-2,0,0,0),(6,1,-5,.1,0,0)])
Set(C,17).boulder()
a=Figure(C,'Reclining man',L,1.01,(1.01,1,1))
b=Figure(C,'Near witness',G)
for t in C.run():
    x,y,yaw,up,roll=at(t,[(1,263,69,1,20,7),(3,262,68,-4,21,6),(4,263,68,1,21,6),
                            (5,265,67,7,20,6),(6,266,67,10,20,6)])
    a.simple((x,y,2.39,yaw,up,roll),(224+(x-263)*.53,135+y-69,.054,62,-8,13))
    b.simple((9,-143,1.61,59,-15,0),(-20,-22,.08,46,-5,4))

# 2.  Pan across the stone wall, tracing the rapid head reversal and lean.
C=Setup(2,7,46,105,1.43,4,[
 (7,0,0,0,0,0),(9,-7,-4,.1,0,0),(12,-16,3,0,0,0),(15,-18,17,0,0,0),
 (18,-29,19,0,0,0),(21,-40,17,0,0,0),(24,-57,1,0,0,0),(27,-78,-4,.1,0,0),
 (30,-92,7,0,0,0),(33,-119,-9,0,0,0),(36,-148,-18,.1,0,0),(39,-167,-8,.3,0,0),
 (42,-168,0,.4,0,0),(45,-164,-14,.4,0,0),(46,-165,-16,.5,0,0)])
Set(C,81).granite()
a=Figure(C,'Young man',G,.945,(1,1,1))
for t in C.run():
    x,y,d,yaw,pitch,roll=at(t,[
    (7,170,62,2.39,-71,4,-3),(9,170,61,2.38,-65,3,-2),
    (10,170,60,2.38,-53,2,-2),(11,170,61,2.37,-38,1,0),(12,170,62,2.37,-19,0,0),
    (13,171,64,2.37,-3,0,0),(14,173,66,2.36,11,0,0),(16,177,68,2.35,26,-1,-1),
    (18,180,68,2.34,30,-1,0),(20,184,68,2.33,31,-2,1),(23,190,62,2.31,33,-4,2),
    (25,194,61,2.30,34,-6,2),(27,201,62,2.28,36,-7,3),(29,208,68,2.27,46,-7,7),
    (31,215,69,2.26,45,-8,9),(33,218,66,2.26,40,-16,14),(34,216,65,2.26,39,-17,15),
    (36,208,59,2.25,40,-7,14),(38,204,62,2.25,42,-4,15),(40,203,65,2.25,43,-5,15),
    (42,203,70,2.25,42,-7,14),(44,204,65,2.25,42,-9,13),(46,205,63,2.25,42,-10,13)])
    sx,sy,syaw,lean=at(t,[
    (7,194,135,-36,-5),(11,189,134,-32,-5),(15,186,140,-31,-3),(19,184,141,-26,-2),
    (23,182,133,-17,2),(27,180,131,-11,6),(30,175,139,-7,10),(33,166,135,-4,13),
    (36,157,129,-2,12),(39,154,132,-2,12),(42,153,136,-1,12),(46,154,131,0,12)])
    a.simple((x,y,d,yaw,pitch,roll),(sx,sy+9,.045,syaw,-4,lean))

# 3.  From chest to face as the larger man drops. The foreground officer
# crosses, eclipses him, then clears him during a lateral camera move.
C=Setup(3,47,147,131,.934,4.0,[
 (47,-10,-4,0,0,0),(53,-9,3,.1,0,0),(57,0,0,0,0,0),(60,10,-27,-.1,0,0),
 (63,42,-57,-.2,0,0),(66,82,-68,-.1,0,0),(69,85,-76,0,0,0),(72,72,-84,0,0,0),
 (75,45,-98,-.1,0,0),(78,29,-100,-.1,0,0),(81,22,-99,0,0,0),(84,16,-106,0,0,0),
 (87,-2,-112,-.1,0,0),(90,-25,-112,-.1,0,0),(93,-35,-108,-.2,0,0),
 (96,-24,-126,-.6,.004,.002),(99,7,-136,-.6,.012,.005),(102,49,-113,0,.029,.01),
 (105,101,-114,.3,.053,.015),(108,145,-102,.6,.076,.023),(111,202,-113,.8,.098,.03),
 (114,219,-128,.6,.109,.045),(117,212,-118,1.1,.114,.068),(120,239,-132,.8,.129,.094),
 (123,264,-150,.5,.148,.126),(126,311,-178,.3,.167,.154),(128,345,-179,.2,.186,.181),
 (130,390,-151,.2,.205,.204),(132,421,-124,.4,.222,.23),(135,459,-128,1,.246,.26),
 (138,485,-170,.4,.261,.279),(140,534,-178,-.1,.28,.29),(142,619,-167,-.7,.316,.301),
 (144,693,-147,-.8,.348,.31),(147,761,-130,-.9,.374,.319)])
Set(C,36).grove()
a=Figure(C,'Kneeling man',B,1.125,(1.085,1.025,1.03))
b=Figure(C,'Officer | pass',O,1.05)
for t in C.run():
    x,y,d,yaw,up,roll=at(t,[
    (47,189,-244,1.75,-7,-10,0),(49,203,-229,1.74,-9,-12,3),
    (51,226,-176,1.72,-12,-14,6),(52,235,-134,1.71,-13,-14,8),
    (53,237,-89,1.70,-14,-14,9),(54,234,-41,1.69,-15,-14,10),
    (55,232,9,1.68,-16,-15,10),(56,226,47,1.69,-15,-16,10),
    (57,216,88,1.73,-14,-16,9),(58,201,117,1.82,-15,-15,7),(59,185,134,1.91,-15,-14,5),
    (60,172,136,1.98,-14,-13,3),(61,166,131,2.04,-14,-12,1),(62,171,124,2.07,-13,-12,0),
    (63,182,118,2.08,-13,-11,0),(65,197,105,2.11,-13,-7,1),(67,203,95,2.14,-14,-4,2),
    (69,205,91,2.15,-16,1,2),(71,206,88,2.15,-16,6,3),(73,205,84,2.15,-17,11,4),
    (75,204,83,2.15,-17,14,5),(78,206,83,2.15,-18,16,6),(81,213,82,2.15,-18,20,8),
    (84,220,82,2.15,-19,22,8),(87,225,87,2.15,-18,21,9),(90,220,89,2.15,-18,19,9),
    (93,218,84,2.15,-18,20,10),(96,216,80,2.15,-18,23,10),(99,215,79,2.15,-18,24,11),
    (102,212,90,2.14,-18,23,11),(105,211,90,2.14,-18,24,11),(108,208,91,2.13,-19,25,11),
    (111,207,88,2.12,-20,25,12),(114,203,81,2.105,-21,24,13),
    (120,197,76,2.056,-22,24,15),(124,195,67,2.024,-23,23,17),(127,197,65,1.99,-24,23,18),
    (129,205,76,1.96,-25,22,19),(131,213,88,1.92,-26,21,20),(133,213,93,1.895,-27,21,20),
    (135,207,87,1.874,-26,23,20),(137,199,75,1.855,-27,24,19),(139,196,69,1.84,-26,24,19),
    (141,198,68,1.836,-28,25,18),(143,207,72,1.835,-30,25,17),
    (145,218,80,1.833,-30,24,16),(147,223,81,1.83,-31,23,16)])
    dx,dy,lean,bend=at(t,[(47,-4,144,0,0),(51,-4,123,3,.12),(55,-7,93,3,.46),
         (58,-6,72,4,.81),(61,-3,64,4,1),(65,-4,95,3,1),(69,-1,113,1,1),
         (79,-1,124,2,1),(92,-12,126,3,1),(113,-32,127,6,1),
         (130,-47,138,9,1),(136,-52,137,9,1),(147,-39,132,7,1)])
    a.pose((x,y,d,yaw,up,roll*.7),(x+dx,y+dy+8*clamp((t-128)/9),.067,-7,0,lean))
    for side in (-1,1):
        spread,swing=at(t,[(47,2,4),(50,17,-6),(54,38,9),(57,44,28),(63,17,17),(70,6,3),(125,5,0),(147,18,-10)])
        a.arm(side,swing=swing,spread=spread)
    a.legs(bend=bend)
    # Delineate the passing elbow and the arc of the loose forearm.
    ex,ey,slant,db=at(t,[
        (47,-293,45,0,1.55),(78,-146,42,7,1.44),(82,-88,38,14,1.40),
        (84,-54,40,24,1.38),(87,-12,48,27,1.36),(90,16,52,29,1.34),
        (92,28,55,28,1.33),(94,31,55,24,1.32),(97,37,50,13,1.31),
        (100,57,43,3,1.30),(103,53,34,-5,1.31),(105,49,36,-6,1.32),
        (107,57,38,-6,1.33),(109,92,39,-3,1.34),(111,128,38,1,1.34),
        (113,168,38,4,1.34),(115,215,35,6,1.34),(117,224,32,7,1.34),
        (119,221,34,9,1.32),(121,234,37,11,1.30),(123,232,41,13,1.29),
        (125,222,43,15,1.28),(127,193,47,17,1.26),(129,135,48,19,1.24),
        (131,78,49,20,1.22),(133,5,49,20,1.20),(135,-109,50,19,1.19),
        (138,-272,45,16,1.16),(147,-471,32,12,1.1)])
    elbow=C.pt(ex,ey,db)
    armq=C.R@ry(-slant)@rx(-8)
    wrist=elbow-armq@Z*.268
    start=elbow+C.R@V((-.018,-.008,.303))
    spine=C.rot(153,2,10)
    shoulder=start-spine@V((-.151,0,-.013))+C.R@V((.039,0,0))
    b.body(shoulder+spine@V((0,-.048,.177)),C.rot(150,-19,2),shoulder,spine)
    b.arm(-1,wrist,elbow,armq)
    b.arm(1,swing=11*sin(.21*t))
    b.legs(walk=(t-85)*.132)

# 4. Reverse across the clearing. The far crest moves much less than the
# lead figure. Use a short arc and a forward move with a constant lens.
C=Setup(4,148,193,123,1.302,6,[
 (148,0,0,0,0,0),(150,-20,1,.1,.01,.002),(153,-33,-3,.2,.03,.016),
 (156,-29,-5,.1,.048,.03),(159,-47,-3,.1,.07,.057),(162,-54,9,.1,.1,.10),
 (165,-44,22,.1,.14,.152),(168,-34,27,.2,.179,.198),(171,-10,28,.1,.222,.251),
 (174,24,26,0,.26,.297),(177,52,25,0,.29,.336),(180,64,26,.1,.31,.36),
 (183,77,37,.1,.326,.379),(186,85,42,.2,.334,.389),(189,83,47,.3,.338,.39),(193,84,54,.3,.342,.39)])
Set(C,355).ravine(True)
a=Figure(C,'Officer | extension',O,1.02,(.99,1,1),grip=True)
b=Figure(C,'Kneeling man | edge',B,1.125,(1.085,1.025,1.03))
c=Figure(C,'Young man | rear',G,.945)
for t in C.run():
    x,y,d,yaw,up,lean=at(t,[
        (148,178,65,2.86,18,-7,3),(150,166,65,2.85,19,-7,3),(153,158,61,2.84,19,-5,2),
        (156,156,58,2.83,21,-4,1),(158,150,57,2.805,23,-3,0),(161,134,58,2.755,25,-3,0),
        (164,125,61,2.706,26,-3,0),(168,114,59,2.626,26,-3,-1),(171,106,57,2.565,28,-3,-1),
        (174,104,55,2.502,28,-3,-1),(177,106,55,2.463,29,-3,0),(181,109,56,2.433,30,-4,1),
        (186,111,59,2.417,30,-5,1),(190,112,61,2.417,30,-6,1),(193,112,63,2.417,30,-6,1)])
    sx,sy,yawbody,tilt=at(t,[
        (148,158,139,43,9),(150,153,136,47,8),(153,145,130,52,5),(157,141,133,56,4),
        (162,117,142,59,4),(166,101,151,61,6),(171,89,156,61,6),(175,84,154,62,6),
        (181,85,154,62,7),(187,86,157,62,7),(193,86,160,62,7)])
    a.pose((x,y+1+5*clamp((t-163)/26),d,yaw+4,up,lean),(sx+6,sy+7,.043,yawbody+9,-6,tilt+2))
    xx,yy,angle,pitch,length=at(t,[
      (148,65,224,-89,42,.48),(149,145,161,-82,10,.495),(150,187,136,-72,-6,.51),
      (151,220,123,-65,-5,.524),(152,244,117,-61,-2,.538),(153,256,121,-59,0,.54),
      (154,262,128,-58,4,.542),(155,266,136,-57,8,.544),(156,267,142,-56,11,.546),
      (157,267,144,-55,12,.548),(159,266,142,-54,12,.551),(161,268,141,-53,11,.554),
      (163,274,145,-52,11,.557),(165,278,154,-51,12,.559),(168,283,162,-50,12,.56),
      (171,289,167,-49,12,.562),(174,298,168,-47,12,.563),(177,307,169,-45,12,.564),
      (181,312,170,-43,12,.565),(185,316,172,-43,12,.565),(190,317,176,-43,12,.565),
      (193,317,177,-43,12,.565)])
    arc=clamp((t-165)/14)
    a.reach(xx-6*arc,yy-1+arc,angle-3-6*arc,pitch,length=.570-.10*(.565-length),pole=(-.12,-.7,-1))
    a.arm(1)
    a.legs()
    bx,by=at(t,[(148,414,220),(150,408,217),(152,415,222),(154,432,231),(156,451,244),(162,487,274),(193,611,290)])
    b.simple((bx,by,1.98,-139,31,8),(bx+2,by+120,.08,-147,-4,2),bend=1)
    cx,cy=at(t,[(148,409,184),(153,398,179),(157,387,179),(161,382,181),(164,384,186),
                 (168,393,188),(172,400,195),(179,418,202),(193,438,209)])
    c.simple((cx,cy,4.98,-16,-10,1),(cx+7,cy+46,.035,-16,0,1))

# 5. Low reverse; the palm on the right is open and the prop passes
# above the cranium with a visible gap. Its exit accelerates at 211-212.
C=Setup(5,194,212,103,.563,9.82,[
 (194,0,0,0,0,0),(198,-19,8,0,0,0),(201,-29,14,-.1,0,0),
 (204,-34,3,-.1,0,0),(207,-32,-1,-.1,0,0),(210,-24,2,-.1,0,0),(212,-19,9,-.1,0,0)])
Set(C,36).grove()
a=Figure(C,'Kneeling man | open hand',B,1.125,(1.085,1.025,1.03),palm=True)
b=Figure(C,'Officer | near side',O,1.025,grip=True)
for t in C.run():
    x,y,up,roll=at(t,[(194,226,95,38,11),(198,220,97,40,10),(201,217,100,40,10),
        (204,216,96,41,10),(207,215,95,42,11),(210,218,96,42,12),(212,220,98,43,12)])
    a.pose((x,y+1,3.027,-20,up,roll*.41),(x-11,y+74,.085,-5,-4,2))
    px,py,turn=at(t,[(194,342,194,-10),(196,340,194,-9),(199,335,197,-7),
             (202,332,200,-5),(206,331,199,-5),(210,332,201,-4),(212,334,204,-4)])
    a.arm(1,C.pt(px+1,py+3,2.69),handq=C.rot(turn,-2,3),pole=C.R@V((.72,0,-1)))
    a.arm(-1,spread=15)
    a.legs(bend=1)
    bx,by=at(t,[(194,-83,-47),(201,-84,-44),(208,-79,-45),(212,-72,-45)])
    b.pose((bx+40,by-83,1.94,114,-23,0),(bx+29,by+16,.0,121,0,-4))
    xx,yy,ang,pitch=at(t,[(194,159,39,53,32),(197,157,41,54,32),(200,156,43,54,32),
          (203,156,40,54,32),(207,157,38,54,32),(209,158,38,54,32),
          (210,159,37,55,31),(211,161,29,55,24),(212,160,9,55,-14)])
    b.reach(xx-3,yy-1,ang+6,pitch-3,twist=-6,length=.567,pole=(0,-.54,-1))
    b.arm(1)
    b.legs()

# 6. Release the foreground, turn through centre and track left past
# the two witnesses. The standing figures in the rear stay on their marks.
C=Setup(6,213,240,109,1.049,10.28,[
 (213,0,0,0,0,0),(216,2,2,.1,0,0),(219,10,2,.1,0,0),(222,17,2,0,0,0),
 (224,39,2,0,0,0),(226,81,2,-.1,0,0),(228,135,4,-.2,0,0),(230,209,7,-.4,0,0),
 (232,296,10,-.6,0,0),(234,378,20,-.8,0,0),(236,454,33,-1,0,0),
 (238,535,54,-1.4,0,0),(240,616,65,-1.8,0,0)])
Set(C,355).ravine(False)
a=Figure(C,'Officer | departure',O,1.02,(.99,1,1),grip=True)
b=Figure(C,'Kneeling man | near',B,1.125,(1.085,1.025,1.03),palm=True)
c=Figure(C,'Young man | rear',G,.945)
w=Figure(C,'Left witness',W)
far1=C.pt(21,155,6.32)
far2=C.pt(339,146,6.93)
far1rot=C.rot(15,-6,0)
far2rot=C.rot(-23,-12,1)
for t in C.run():
    x,y,d,yaw,up,roll=at(t,[
      (213,196,44,3.58,21,-6,3),(216,206,46,3.56,23,-6,2),(219,212,48,3.54,22,-6,1),
      (221,208,46,3.50,18,-7,1),(223,200,44,3.45,10,-9,1),(225,193,44,3.38,0,-12,0),
      (227,188,49,3.31,-12,-15,0),(229,184,54,3.24,-18,-17,-2),(232,177,61,3.17,-24,-18,-4),
      (234,169,66,3.10,-30,-18,-6),(236,164,69,3.04,-32,-18,-7),
      (238,164,68,2.99,-34,-17,-8),(240,167,66,2.92,-35,-17,-8)])
    sx,sy,turn,lean=at(t,[
      (213,174,100,48,6),(216,183,104,44,6),(219,188,107,34,6),(221,187,105,27,5),
      (224,186,104,14,3),(227,192,111,-2,-1),(230,201,117,-11,-5),
      (234,205,122,-20,-8),(237,205,128,-29,-10),(240,206,125,-38,-11)])
    a.pose((x,y+3,d,yaw,up,roll),(sx,sy+9,.061,turn,-3,lean))
    if t<=222:
        fx,fy,ang,pitch=at(t,[
          (213,161,124,-79,-56),(214,132,144,-97,-6),(215,108,172,-110,21),
          (216,87,204,-109,34),(218,69,248,-110,56),(220,79,283,-103,61),(222,98,305,-85,65)])
        a.reach(fx,fy,ang,pitch,length=.543,pole=(-.48,-.32,-1))
    else:
        # Ease into the relaxed upper arm as the wrist leaves the field.
        swing=4+18*sin((t-221)*.186)
        settle=clamp((t-222)/4)
        drop=a.q@ry(6+10*(1-settle))@rx(swing*settle)
        elbow=a.a[-1]-drop@Z*.31
        q=drop@rx(-15)@ry(-6)
        palm=C.rot(16-2*(t-223),-67,3)
        a.arm(-1,elbow-q@Z*.262,elbow,palm)
    a.arm(1,swing=-12*sin((t-221)*.19))
    a.legs(walk=max(0,t-219)*.208)
    bx,by,angle,up,lean=at(t,[(213,387,165,-131,37,17),(217,387,163,-133,36,17),
       (219,386,159,-141,28,13),(221,379,151,-155,12,7),(223,366,156,-177,-11,2),
       (224,369,166,-185,-21,1),(225,378,182,-188,-31,0),(227,399,215,-190,-42,-5),
       (230,437,242,-190,-45,-7),(240,560,258,-190,-45,-7)])
    b.pose((bx-2,by-6+12*clamp((t-221)*.5),2.593,angle,up,lean),(bx+4,by+77,-.08,-140,-5,1))
    handx,handy=at(t,[(213,182,245),(216,184,245),(218,188,250),(220,197,269),
             (224,218,319),(229,277,354),(240,396,365)])
    b.arm(1,C.pt(handx,handy,2.57),handq=C.rot(-157,0,-13),pole=C.R@V((-.6,0,-1)))
    b.arm(-1)
    b.legs(bend=1)
    for bg,h,r in [(w,far1,far1rot),(c,far2,far2rot)]:
        q=r@rx(-6)
        bg.body(h,r,h+q@V((0,.04,-.167)),q)
        bg.arm(-1); bg.arm(1); bg.legs()

# Output
sc.frame_set(1)
assert sc.render.engine=='BLENDER_WORKBENCH'
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'scene.blend'),compress=True)
bpy.ops.render.render(animation=True)
