"""Pass in the bamboo grove | 24 fps. Run from a new file in Blender 5.2.2.
The seven views share one set. Distances in metres. +Z is up, +Y into the valley.
"""
from pathlib import Path
from math import pi, sin, cos, sqrt, radians as rad
import random
import bpy
from mathutils import Vector as V, Matrix, Euler

REPRESENTATION = "G2"
TIER_CAPTION_V3 = {'tier': 'L2',
 'caption_v3': {'overview': '古风奇幻动画，夜色下的竹林深处有一张圆石桌，银白长发的青衣琴师与身披深色肩甲的黑发青年隔桌相对。画面以墨蓝和青灰为主，冷光沿发丝、衣褶和金属饰物勾出细亮的边缘，人物皮肤细腻，林间幽暗。',
                'watermark': '左上角有两枚白色方形标志，右边三行小字为<text>COPYRIGHT © 2026</text>、<text>MISHU AIGC ALL RIGHT '
                             'RESERVED</text>、<text>米叔AIGC作品</text>。',
                'bgm': None,
                'shots': [{'shot_index': 1,
                           'start_time': 0.0,
                           'end_time': 0.25,
                           'description': '画面中央偏右的黑发青年面向左下方，肤色冷白，脸颊瘦削，眉梢细长，眼周有暗红色阴影，薄唇紧闭。乌黑长发高束，发顶的暗金镂花冠上横贯一根两端上翘的长簪。颈侧是翻卷的深色高领，肩头有古铜色浮雕，身后密布青黑色竹竿。下方白字为<text>我后天凡躯能近其身已是极限</text>。'},
                          {'shot_index': 2,
                           'start_time': 0.25,
                           'end_time': 0.88,
                           'description': '左侧是银白长发青年的上身，灰青色宽袖边缘透出白色衬里，衣襟上有银线绣成的花纹。膝上的长琴从左下斜向右上，浅黄木纹面板两端接有深褐色漆木，细亮的琴弦下有一排错落的小琴码，右端伸出圆头弦轴。弦上的两只手肤色苍白，手指细长，指节清晰。底部白字为<text>我后天凡躯能近其身已是极限</text>。'},
                          {'shot_index': 3,
                           'start_time': 0.88,
                           'end_time': 1.58,
                           'description': '中央是黑发青年的额头和眉眼，左右两边各有几缕细黑的鬓发。浅灰褐色的瞳仁上方压着浓黑的睫毛，眼尾向外挑起，眉间微蹙，目光冷峻。右侧额角和鼻梁泛着蓝白色的细光，左侧眼窝深陷在阴影里。下方有白色字幕<text>我后天凡躯能近其身已是极限</text>。'},
                          {'shot_index': 4,
                           'start_time': 1.58,
                           'end_time': 3.08,
                           'description': '正中央的青年一头银白长发，两绺直发垂至胸前。发顶是银色花叶形冠饰和横簪，额前一片长方形的米白薄纸遮住眉眼，纸角有银灰色凸花。下颌尖窄，唇色淡粉。灰青色长袍有素白滚边和层叠交领，双肩饰有银色团花。身后是幽蓝的竹林。下方两句白字分别为<text>我后天凡躯能近其身已是极限</text>和<text>那若你死了呢</text>。'},
                          {'shot_index': 5,
                           'start_time': 3.08,
                           'end_time': 4.54,
                           'description': '右侧的黑发青年神情凝重，长发分垂在浅灰白交领两边，发冠上的深金色长簪横在上方。深褐近黑的外衣领口粗厚，肩头叠着边缘不齐的深色甲片和卷曲的铜色纹饰。左侧林间散着模糊的蓝白光斑，竹竿间露出暗灰的地面。底部白字有<text>那若你死了呢</text>和<text>若我死</text>。'},
                          {'shot_index': 6,
                           'start_time': 4.54,
                           'end_time': 8.58,
                           'description': '两名青年隔着石桌相对。左侧坐着的银发青年身穿灰青色宽袍，额前有白色长纸，膝间横着一张棕黄相间的木琴。右侧站着的黑发青年头戴暗金冠，肩甲乌黑，灰白长袖外覆深色披风。中央圆石桌有粗糙厚实的深灰桌沿和圆柱形石座，桌上摆着一只深铜色双耳盖壶、几只小盏和盛着颗粒状食物的浅碗。两侧竹林间露出层叠的山峰与深蓝云层。下方白色字幕为<text>若我死</text>、<text>我便来</text>、<text>不是为你报仇</text>、<text>是为这团火续一根柴</text>。'},
                          {'shot_index': 7,
                           'start_time': 8.58,
                           'end_time': 10.0,
                           'description': '银发青年的侧脸占据左侧和中央，脸朝右下方，鬓边细发泛着冷蓝色光泽，耳后是浅青色衣领。额前米白薄纸表面有细密的纤维纹理，下缘略向右倾斜，左下角的银色花叶纹凸起。纸下露出挺直的鼻尖、淡红的嘴唇和清瘦的下巴，右侧背景是朦胧的蓝灰竹影。底部白字为<text>是为这团火续一根柴</text>。'}]},
 'reference_role': '白模参考视频 V1 '
                   '严格用于还原人物肢体动作与关节姿态、手脚接触时机、相对位置、动作时序和镜头运动。人物相貌、服装、道具与环境的真实外观、材质、光照和画面质感以文字描述为准，呈现符合文字描述画风、色彩与材质细节的目标画面。禁止复制白模的灰白色外观、简化几何形状、材质、照明和渲染风格。',
 'audit': {'tier': 'L2',
           'proxy_verified': True,
           'omitted_conflicts': ['未单独表现眼睑、眼神变化和说话口型。',
                                 '发丝、衣摆及额前纸片的独立摆动未重建，额前矩形仅随头部改变方向。',
                                 '林间的流雾和零星亮点未作独立动态表现，飘叶只保留主要位置和方向。',
                                 '琴弦细微振动未单独表现，第二段右下方石桌边缘可见范围偏大。'],
           'subjects': [{'anchor': '开头中央偏右、双人同框时石桌右侧站立者',
                         'appearance': '青年男子，冷白肤色，狭长眉眼，神色冷峻，乌黑长发高束，暗金冠和长簪，浅灰白交领，深色肩甲与披风。'},
                        {'anchor': '琴弦上方的双手所属者，正面居中，双人同框时坐在石桌左侧',
                         'appearance': '青年男子，面色白皙，银白直发，银色花叶簪冠，额前米白薄纸有银色花纹，灰青宽袍有交叠的素白领边和银色刺绣，膝上为木质长琴。'}]}}

OUT = Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'BLENDER_WORKBENCH'
sc.render.resolution_x, sc.render.resolution_y = 1280, 720
sc.render.resolution_percentage = 100
sc.render.fps = 24
sc.render.fps_base = 1
sc.render.threads_mode = 'FIXED'
sc.render.threads = 3
sc.frame_start, sc.frame_end = 1,240
sc.render.image_settings.media_type = 'VIDEO'
sc.render.ffmpeg.format = 'MPEG4'
sc.render.ffmpeg.codec = 'H264'
sc.render.ffmpeg.constant_rate_factor = 'MEDIUM'
sc.render.ffmpeg.audio_codec = 'NONE'
sc.render.filepath = str(OUT / 'L2.mp4')
sc.view_settings.view_transform = 'Standard'
sc.view_settings.exposure=.36
sc.world = bpy.data.worlds.new("Porcelain sky")
sc.world.color = (.47,.54,.595)
shade = sc.display.shading
shade.light='STUDIO'
shade.studio_light='outdoor.sl'
shade.color_type='MATERIAL'
shade.show_specular_highlight=False
shade.show_shadows=False
shade.use_dof=True
shade.show_object_outline=False
shade.show_cavity=True
shade.cavity_type='BOTH'
shade.curvature_ridge_factor=.14
shade.curvature_valley_factor=.29
shade.cavity_ridge_factor=.12
shade.cavity_valley_factor=1.04
sc.display.matcap_ssao_distance=.078
sc.display.matcap_ssao_samples=10
sc.display.render_aa='5'
bpy.context.preferences.filepaths.save_version=0

def group(name):
    global coll
    coll=bpy.data.collections.new(name)
    sc.collection.children.link(coll)
def obj(name, data=None, parent=None, pos=(0,0,0)):
    q=bpy.data.objects.new(name,data)
    coll.objects.link(q)
    q.parent=parent
    q.location=pos
    if data is None:
        q.empty_display_type='PLAIN_AXES'
        q.empty_display_size=.038
    return q

def mat(name,r,g,b):
    m=bpy.data.materials.new(name)
    m.diffuse_color=(r,g,b,1)
    m.roughness=1
    return m
jade=mat("Mist jade • seated",.245,.557,.588)
chalk=mat("Ivory • forward",.95,.914,.773)
ochre=mat("Burnt sienna • standing",.70,.354,.228)
umber=mat("Warm slate • forward",.38,.15,.085)
stone=mat("Limestone",.59,.585,.565)
rock=mat("Granite",.433,.455,.466)
floor=mat("Pale earth",.653,.670,.67)
wood=mat("Boxwood",.757,.57,.343)
sides=mat("Maple",.534,.339,.192)
dark=mat("Walnut",.249,.153,.111)
buff=mat("Vessels • alabaster",.887,.822,.68)
slip=mat("Vessels • slate",.237,.28,.32)
tea=mat("Fill",.273,.18,.128)
inset=mat("Recesses",.093,.077,.07)
pale=mat("Strings",.977,.945,.875)
reed=mat("Bamboo • near",.348,.438,.412)
reed2=mat("Bamboo • middle",.477,.557,.537)
reed3=mat("Bamboo • far",.587,.655,.649)
pines=mat("Leaves • sage",.363,.484,.411)
sage=mat("Falling leaves",.509,.591,.346)
cliff=mat("Mountains",.488,.561,.606)
far=mat("Distance",.606,.669,.705)
cloud=mat("Clouds",.794,.827,.854)
tau=2*pi
def mesh(name,verts,faces,m,p=None,loc=(0,0,0),smooth=True,bev=0):
    data=bpy.data.meshes.new(name)
    data.from_pydata(verts,[],faces)
    data.update()
    if m: data.materials.append(m)
    if smooth: data.polygons.foreach_set('use_smooth',[True]*len(data.polygons))
    q=obj(name,data,p,loc)
    if bev:
        mod=q.modifiers.new('Edge radii','BEVEL')
        mod.width=bev
        mod.segments=3
        mod.harden_normals=True
    return q

def grid(n,l,caps=True):
    f=[]
    for i in range(l-1):
        for j in range(n):
            a=i*n+j; b=i*n+(j+1)%n
            f.append((a,b,b+n,a+n))
    if caps:
        f += [tuple(range(n-1,-1,-1)), tuple(range(n*(l-1),n*l))]
    return f

def loft(name,pr,m,p=None,loc=(0,0,0),n=32,smooth=True,bev=0):
    """Rows are height, horizontal half-axes, optional offsets."""
    vs=[]
    for row in pr:
        z,w,h,x,y=(*row,0,0)[:5]
        vs.extend((x+w*cos(j*tau/n),y+h*sin(j*tau/n),z) for j in range(n))
    return mesh(name,vs,grid(n,len(pr)),m,p,loc,smooth,bev)

def turn(name,loc,profile,m,p=None,n=44):
    return loft(name,[(z,r,r) for r,z in profile],m,p,loc,n)
def box(name,loc,size,m,p=None,bev=0):
    a,b,c=[i*.5 for i in size]
    return mesh(name,[(x,y,z) for z in (-c,c) for x,y in [(-a,-b),(a,-b),(a,b),(-a,b)]],
                grid(4,2),m,p,loc,False,bev)
def oval(name,loc,size,m,p=None,n=24):
    a,b,c=size
    pr=[]
    for i in range(1, n//2+2):
        t=pi*i/(n//2+2)
        pr.append((-c*cos(t),a*sin(t),b*sin(t)))
    return loft(name,pr,m,p,loc,n)
def path(name,pts,r,m,p=None,roundness=2):
    data=bpy.data.curves.new(name,'CURVE')
    data.dimensions='3D'
    data.bevel_depth=r
    data.bevel_resolution=roundness
    data.use_fill_caps=True
    spline=data.splines.new('POLY')
    spline.points.add(len(pts)-1)
    for a,b in zip(spline.points,pts): a.co=(*b,1)
    data.materials.append(m)
    return obj(name,data,p)
def key(q,t,*fields):
    for field in fields: q.keyframe_insert(data_path=field,frame=t)
def pose(q,t,pos,angles):
    q.location=pos
    q.rotation_euler=tuple(rad(a) for a in angles)
    key(q,t,'location','rotation_euler')

# Anatomical frame. Input coordinates (lateral, anterior, up).
def B(u,v,z): return V((u,-v,z))
def rotation(a): return Matrix.Rotation(rad(a),3,'Z')
PS=V((-1.106,.102,0))
PG=V((.837,.04,0))
YS,YG=61,-74
def seated(u,v,z): return PS + rotation(YS) @ B(u,v,z)
def guest(u,v,z): return PG + rotation(YG) @ B(u,v,z)
def inst(u,v,z): return B(u+.014,v+.037,z)
def qworld(u,v,z): return PS + rotation(YS) @ inst(u,v,z)

# Camera parameters from registration of the foreheads, bridges, table rim and tree lines.
# Target is measured in the 1280 x 720 camera gate; focal distance specified in pixels.
group('01 • Seven matched cameras')
def view(start,name,ref,azimuth,down,focal,pxm,target,stop,drift=(0,0,1)):
    data=bpy.data.cameras.new(name)
    cam=obj(name,data)
    data.sensor_fit='HORIZONTAL'
    data.sensor_width=36
    data.clip_start=.017
    data.clip_end=140
    yaw=rad(azimuth); tilt=rad(down)
    U=V((cos(yaw),sin(yaw),0))
    F=V((-sin(yaw)*cos(tilt),cos(yaw)*cos(tilt),-sin(tilt)))
    H=U.cross(F)
    cam.rotation_euler=F.to_track_quat('-Z','Y').to_euler()
    x,y=target
    cam.location=V(ref)-(F*focal+U*(x-640)+H*(360-y))/pxm
    data.lens=focal*36/1280
    data.dof.use_dof = True
    data.dof.focus_distance=focal/pxm-(.066 if start not in (7,110) else 0.)
    data.dof.aperture_fstop={1:6,7:8,22:20,39:5.6,75:5,110:4.2,207:12}[start]
    if drift!=(0,0,1):
        key(cam,start,'location')
        key(data,start,'lens')
        cam.location+=(-drift[0]*U+drift[1]*H)/pxm
        data.lens*=drift[2]
        key(cam,stop,'location')
        key(data,stop,'lens')
    sc.timeline_markers.new(name,frame=start).camera=cam
    if start==1: sc.camera=cam
    return cam

SV=seated(0,.074,1.305)
GV=guest(0,.067,1.516)
view(1,'01 • Guest',GV,-55,4.5,2970,1740,(699,268),6)
view(7,'02 • Bridge and hands',qworld(0,.352,.79),YS-53,11.7,3160,1480,(733,480),21)
view(22,'03 • Stillness',GV,-81,8,4200,6650,(634,317),38)
view(39,'04 • Musician',SV,62,1.6,2680,1440,(619,213),74,(-1,.5,1.004))
view(75,'05 • Reply',GV,-59,4,2900,1570,(769,224),109,(0,1,1.005))
view(110,'06 • The stone table',(0,0,1.04),0,2.18,2360,450,(640,360),206)
view(207,'07 • Parting words',SV,23,7,3570,3810,(576,146),240,(-1,0,1.003))

# Smooth plain skull, narrowed jaw, a single planar orientation facet.
# The front is part of the head surface, not a separate worn accessory.
def head(p,m,tag,seated_actor):
    holder=obj('Head • pitch roll yaw',None,p)
    rings=[(-.116,.006,.062,-.053),(-.114,.018,.073,-.044),
           (-.107,.032,.081,-.025),(-.097,.047,.085,-.004),
           (-.082,.058,.087,.030),(-.063,.066,.089,.060),
           (-.044,.072,.090,.079),(-.032,.075,.090,.086),
           (-.020,.077,.089,.091),(0,.078,.089,.095),(.024,.079,.088,.094),
           (.047,.078,.085,.089),(.061,.075,.081,.084),(.073,.070,.078,.077),
           (.084,.064,.071,.070),(.095,.056,.060,.060),(.105,.045,.047,.049),
           (.113,.030,.033,.035),(.118,.014,.016,.017),(.119,.003,.005,.005)]
    low,high=(7,13) if seated_actor else (8,12)
    vs=[]; n=96
    for i,(z,w,f,b) in enumerate(rings):
        # Tangential blends behind the planar front and around the temples
        inlay=min(1.,max(0.,(i-low+3)/3),max(0.,(high-i+3)/3))
        halfwidth=(.041 if seated_actor else .028)*inlay
        depth=(.088-.088*z)
        f = depth*inlay+f*(1-inlay)
        for j in range(n):
            a=tau*j/n
            x=sin(a)*w
            y=(b-f)*.5 - cos(a)*(b+f)*.5
            if cos(a)>0 and i>=3:
                k=max(0.,(abs(x)-halfwidth)/(w-halfwidth))
                y=-f+(b+f)*.5*(1-sqrt(max(0.,1-k*k)))
            vs.append((x,y,z))
    q=mesh('Head • smooth blank',vs,grid(n,len(rings)),m,holder)
    smooth=q.modifiers.new('Continuous cranial surface','SUBSURF')
    smooth.levels=smooth.render_levels=2
    bpy.context.view_layer.objects.active=q
    bpy.ops.object.modifier_apply(modifier=smooth.name)
    # A single four-sided flat mark; no other markings or surface features.
    w=.041 if seated_actor else .028
    z0,z1=rings[low][0],rings[high][0]
    mesh('Front • direction plane',[(x,-.08842+.088*z,z) for x,z in
        [(-w,z0),(w,z0),(w,z1),(-w,z1)]],[(0,1,2,3)],tag,holder,smooth=False)
    return holder

def part(name,p,m,kind):
    # Longitudinal contours from socket to end of each segment.
    profiles={
        'upper': [(-.125,.030),(-.077,.050),(0,.061),(.105,.062),(.25,.055),(.49,.052),(.66,.048),(.83,.041),(.95,.037),(1.045,.030),(1.097,.012)],
        'fore': [(-.105,.014),(-.063,.032),(.008,.04),(.16,.046),(.3,.044),(.51,.039),(.78,.031),(.94,.026),(1.025,.023),(1.068,.011)],
        'thigh':[(-.15,.051),(-.075,.082),(.056,.101),(.24,.102),(.46,.092),(.69,.079),(.9,.065),(1.025,.060),(1.107,.036)],
        'shin':[(-.115,.025),(-.045,.054),(.077,.062),(.237,.066),(.38,.063),(.571,.052),(.77,.038),(.919,.033),(1.02,.034),(1.064,.023)],
        'neck':[(-.19,.063),(0,.064),(.28,.054),(.61,.049),(.94,.05),(1.09,.041)]}
    ratio={'upper':.95,'fore':.872,'thigh':.91,'shin':.903,'neck':.93}[kind]
    q=loft(name,[(z,w,w*ratio) for z,w in profiles[kind]],m,p)
    q.rotation_mode='QUATERNION'
    return q

def fit(q,a,b,t=None,axis='Y'):
    d=V(b)-V(a)
    q.location=a
    rot=d.to_track_quat('Z',axis)
    if q.rotation_quaternion.dot(rot)<0: rot.negate()
    q.rotation_quaternion=rot
    q.scale.z=d.length
    if t is not None: key(q,t,'location','rotation_quaternion','scale')

def body(p,m,sit):
    pelvis=.594 if sit else .856
    shoulder=1.064 if sit else 1.284
    oval('Pelvis',B(0,0,pelvis),(.15,.106,.108),m,p,40)
    pr=[(-.025,.108,.086,0,.003),(.042,.142,.096,0,.005),(.114,.125,.086,0,0),
        (.181,.121,.082,0,0),(.25,.142,.090,0,-.003),(.32,.163,.099,0,-.006),
        (.386,.178,.105,0,-.01),(.43,.184,.103,0,-.006),(.462,.182,.095,0,0),
        (.5,.155,.08,0,.005),(.53,.085,.067,0,.002),(.55,.055,.054,0,-.001)]
    torso=loft('Torso • rib cage and waist',[(z*(shoulder-pelvis)/.46,w,h,x,y) for z,w,h,x,y in pr],m,p,(0,0,pelvis),48)
    for t,delta,lean in [(1,0,0),(19,.002,.32),(39,.001,0),(54,.003,.2),(75,.001,.24),
                         (91,.003,.08),(109,.001,.23),(132,.003,.02),(160,.000,.04),(184,.003,.17),(206,.001,.12),(224,.002,.33),(240,0,.18)]:
        torso.scale.z=1+delta
        torso.rotation_euler.x=rad(lean)
        key(torso,t,'scale','rotation_euler')
    for s in (-1,1):
        side='R' if s==-1 else 'L'
        hip=B(s*.083,.003,pelvis)
        if sit:
            knee=B(-.13 if s<0 else .107,.439,.619)
            ankle=B(s*.123,.521,.092)
        else:
            knee=B(s*.107,.048 if s>0 else -.029,.472)
            ankle=B(s*.127,-.037 if s>0 else -.096,.085)
        fit(part(side+' • thigh',p,m,'thigh'),hip,knee)
        oval(side+' • knee',knee,(.060,.063,.061),m,p)
        fit(part(side+' • lower leg',p,m,'shin'),knee,ankle)
        oval(side+' • ankle',ankle,(.037,.038,.042),m,p)
        foot=loft(side+' • foot',
          [(0,.042,.097,0,-.065),(.008,.052,.125,0,-.073),(.03,.053,.129,0,-.074),(.05,.051,.119,0,-.064),
           (.066,.045,.082,0,-.032),(.094,.036,.047,0,-.005),(.12,.029,.034)],m,p,(ankle.x,ankle.y,0))
        foot.rotation_euler.z=rad(7*s)
        oval(side+' • shoulder',B(s*.176,0,shoulder),(.064,.066,.061),m,p,32)
    neck=part('Neck',p,m,'neck')
    hd=head(p,m,chalk if sit else umber,sit)
    return neck,hd

group('02 • Musician')
S=obj('Musician | seated',pos=PS)
S.rotation_euler.z=rad(YS)
NS,HS=body(S,jade,True)
group('03 • Visitor')
G=obj('Visitor | standing',pos=PG)
G.rotation_euler.z=rad(YG)
NG,HG=body(G,ochre,False)

# Offsets in mm, rotations in degrees. Restrained movement, long holds.
def perform(sit,keys):
    neck,hd=(NS,HS) if sit else (NG,HG)
    for t,u,v,z,pitch,roll,yaw in keys:
        pos=B(.001*u,(.074 if sit else .067)+.001*v,(1.305 if sit else 1.516)+.001*z)
        pose(hd,t,pos,(pitch,roll+(7.8 if sit and t>=207 else 0),yaw))
        fit(neck,B(0,.0,1.094 if sit else 1.31),pos+B(0,-.02,-.037),t,'X')

perform(False,[
 (1,0,0,0,10,-2,-7),(4,0,0,0,10.02,-2,-7),(6,.2,0,.36,9.7,-2,-7),
 (21,0,0,0,8,0,-7),(22,0,0,0,8,0,-7),(27,0,0,-.18,8.22,0,-7),
 (33,-.04,.2,-.22,8.45,.04,-6.96),(38,.03,.3,-.25,8.58,.06,-7),
 (74,0,0,0,10,-.8,-7.5),(75,0,0,0,10,-.8,-7.5),(83,.3,-.2,0,10.1,-.83,-7.5),
 (87,0,0,.8,9.5,-.82,-7.47),(93,.24,-.3,1.96,8,-.64,-7.65),
 (98,.21,.2,1.4,8.14,-.69,-8.2),(104,-.6,.55,1.5,8.46,-.9,-8.7),(109,-.73,.8,1.65,8.54,-.94,-8.64),
 (110,0,0,0,9.3,0,-8),(121,.9,-4,-.5,9.5,-.38,-8.14),(133,1,-6.1,.3,9.58,-.58,-8.4),
 (145,.8,-5.6,1.2,9.1,-.37,-8.1),(166,0,-.2,.45,9.25,0,-8),(181,0,.2,0,9.58,.2,-8.12),
 (199,.6,-2.2,.36,9.5,.05,-8.36),(206,.86,-2,.5,9.3,0,-8.42),(240,.4,1.6,0,9.1,.15,-8)])
perform(True,[
 (1,0,0,0,7,0,6),(21,.3,1,0,7.8,0,6),(38,.45,0,0,.5,-.9,3.4),
 (39,0,0,0,.36,-1.08,3.8),(43,-.18,.4,.24,.17,-1.27,4.27),(48,-.93,.8,.53,-.1,-1.38,6.08),
 (54,-1.7,1,-.57,.69,-1.45,6.7),(61,-2.03,1.13,-1.14,1.21,-1.38,6.9),
 (68,-2.7,.93,-.86,1.47,-1.31,6.86),(74,-2.84,.98,-.68,1.5,-1.27,7.1),
 (109,0,0,0,3,-1,8),(110,0,0,0,3,-1,8),(117,-.66,-1,.5,2.83,-1,8.36),
 (123,-1,-3,1,1.13,-1.46,8.45),(133,-1.6,-3.7,0,1.37,-1.45,8.4),(148,-1.6,-3.9,.45,1.45,-1.23,8.58),
 (161,-2,-4,0,1.44,-1,8.3),(171,-3.1,-6.8,1.2,.28,-.78,8.92),(177,-3.6,-7.9,.47,.41,-.73,9.06),
 (185,-4,-7.5,.16,.15,-.38,8.97),(196,-3.6,-6.3,.9,.86,-.25,8.9),(206,-2.6,-5,-.15,2,-.68,8.33),
 (207,0,0,0,14,3,3),(211,.43,1,-.72,14.49,2.8,3.75),(216,.21,1.37,-1.34,14.6,2.53,4.5),
 (222,-.71,1.25,-1.46,14.39,2.34,5.16),(226,-1.45,.8,-1.14,14,2.48,5.71),
 (234,-3.16,.26,-.82,13.7,2.78,5.3),(240,-4.5,-.6,-.54,13.47,2.96,5)])

group('04 • Five string instrument')
Q=obj('Zither • across lap',None,S,inst(0,.352,0))
def board(name,rows,bottom,top,m,bevel):
    # Successive stations along the sound box. Stepped shoulders, eased long edges.
    verts=[]
    for x,w in rows:
        d=min(.008,w*.23)
        verts.extend((x,y,z) for y,z in [
          (-w+d,bottom),(w-d,bottom),(w,bottom+d),(w,top-d),
          (w-d,top),(-w+d,top),(-w,top-d),(-w,bottom+d)])
    return mesh(name,verts,grid(8,len(rows)),m,Q,smooth=False,bev=bevel)
board('Resonator • lower rim',[(-.451,.083),(-.291,.095),(.067,.091),(.092,.088),(.20,.068),(.268,.043)],.691,.707,dark,.0024)
board('Resonator • side',[(-.45,.085),(-.207,.098),(.073,.094),(.201,.072),(.277,.042)],.697,.741,sides,.0026)
board('Soundboard',[(-.292,.098),(-.24,.099),(-.004,.097),(.09,.095)],.703,.753,wood,.0028)
# Shallow feet support the instrument on both thighs.
for side in [-.135,.085]:
    box('Underside • foot',(side,.049,.6907),(.074,.024,.021),dark,Q,.0038)
board('Tail',[(-.464,.087),(-.447,.09),(-.311,.099),(-.296,.099)],.689,.754,dark,.003)
board('Shoulder',[(.088,.095),(.152,.085),(.174,.077),(.19,.077),(.2,.064),(.223,.057),(.234,.052),(.269,.047),(.292,.04)],.704,.756,dark,.0028)
board('Neck',[(.226,.052),(.26,.046),(.37,.029),(.425,.026),(.47,.032)],.724,.764,sides,.002)
board('Fingerboard',[(.183,.051),(.223,.046),(.444,.03),(.467,.034)],.755,.776,dark,.0025)
board('Peghead',[(.408,.025),(.44,.035),(.462,.044),(.489,.035)],.746,.801,dark,.004)
for sign in (-1,1):
    path('Inset fillet', [(-.288,sign*.098,.747),(.003,sign*.096,.747),(.085,sign*.094,.747)],.0011,buff,Q)
    path('Sound slot • recessed',[(.066,sign*.061,.7535),(.012,sign*.063,.7535),(-.037,sign*.062,.7535)],.004,dark,Q)
    for x in (-.038,.065):
        oval('Opening',(x,sign*.062,.753),(.008,.008,.0018),inset,Q)
for j in range(5):
    x=.305+j*.038
    s=1 if j%2 else -1
    pgr=turn('Tuning peg', (x,0,.758+.005*j),
         [(.007,0),(.007,.054),(.009,.062),(.014,.079),(.016,.081),(.015,.089),(.009,.095),(.003,.097)],dark,Q,24)
    pgr.rotation_euler.x=-s*pi/2
    oval('Peg button',(x,.088*s,.758+.005*j),(.012,.008,.013),sides,Q)
turn('Tail button',(-.382,0,.752),[(.037,0),(.037,.005),(.029,.009),(.03,.022),(.026,.026),(.005,.027)],sides,Q)
turn('Button centre',(-.382,0,.779),[(.006,0),(.005,.001)],dark,Q)
def arcbeam(name,x,half,z1,z2,curve):
    vs=[]
    for j in range(25):
        y=half*(2*j/24-1)
        z=z2-curve*(y/half)**2
        vs.extend([(x-.008,y,z1),(x-.008,y,z),(x+.008,y,z),(x+.008,y,z1)])
    mesh(name,vs,grid(4,25),dark,Q,smooth=False,bev=.0015)
arcbeam('Nut • arched',-.294,.1,.75,.79,.022)
arcbeam('End bearing',.433,.034,.774,.794,.008)
def saddle(i,x,y,z):
    # Concave bridge feet, thin waist and a small cap for the string.
    a=[(-.018,0),(-.018,.003),(-.014,.004),(-.008,.009),(-.005,.016),(-.003,z-.002),
       (.003,z-.002),(.005,.016),(.008,.009),(.014,.004),(.018,.003),(.018,0),(.008,0),(.004,.002),(-.004,.002),(-.008,0)]
    n=len(a)
    vs=[(x+v,y+k,.753+h) for k in (-.004,.004) for v,h in a]
    mesh('Bridge %d • feet'%i,vs,grid(n,2),sides,Q,smooth=False,bev=.0007)
    box('Bridge • cap',(x,y,.753+z-.0015),(.008,.010,.003),dark,Q,.001)
def line_v(j,x):
    return .352+(j-2)*(.0195-.009*(x+.294)/.727)
def line_z(j,x):
    return .790-.000837*(j-2)**2+(.004+.000074*(j-2)**2)*(x+.294)/.727
for j in range(5):
    x=.092-.0345*j
    z=line_z(j,x)
    y=.352-line_v(j,x)
    saddle(j,x,y,z-.753)
    y0=.352-line_v(j,-.294); y1=.352-line_v(j,.433)
    path('String %d'%(j+1),[(-.323,y0,.754),(-.303,y0,line_z(j,-.294)),(-.294,y0,line_z(j,-.294)),
        (x,y,z),(.433,y1,line_z(j,.433)),(.456,y1,.794)],.00083-j*.000065,pale,Q)
    oval('Anchor',(-.317,y0,.763),(.005,.004,.007),dark,Q)

# Arm and phalanx controls. The palms articulate independently of their forearms.
def palm(p,s,m):
    base=obj(('R' if s<0 else 'L')+' • carpus',None,p)
    rows=[(-.019,.022,.017),(.001,.03,.021),(.028,.037,.023),(.055,.042,.019),(.078,.042,.016),(.088,.036,.014),(.096,.021,.009)]
    shell=loft('Palm',rows,m,base,n=36)
    shell.rotation_euler.x=pi/2
    oval('Thenar',(-s*.024,-.037,-.01),(.02,.033,.015),m,base)
    return base

def finger(p,m,name,root,lens,r):
    joints=[]
    for i,length in enumerate(lens):
        k=r*(1-.108*i)
        holder=obj(name+' / joint '+str(i+1),None,p,root)
        oval(name+' / knuckle', (0,0,0),(k,k,k*.998),m,holder,20)
        rows=[(0,k,k*.984),(.23*length,k*1.01,k),(.71*length,k*.93,k*.9),
              (.97*length,k*.865,k*.885),(length,k*.835,k*.884)]
        if i==len(lens)-1:
            rows.extend([(length+k*.38,k*.734,k*.778),(length+k*.68,k*.52,k*.54),(length+k*.86,k*.19,k*.21)])
        seg=loft(name+' / phalanx',rows,m,holder,n=20)
        seg.rotation_euler.x=pi/2
        p=holder
        root=(0,-length,0)
        joints.append(holder)
    return joints

digit_names=['Index','Middle','Ring','Little']
lengths=[(.042,.026,.019),(.045,.03,.022),(.044,.027,.02),(.033,.022,.017)]
roots=[(.030,.085),(.010,.09),(-.011,.087),(-.030,.078)]
def fullhand(p,s,m):
    root=palm(p,s,m)
    digits=[finger(root,m,digit_names[j],B(-s*x,y,-.0015),lengths[j],.01035-.00036*j) for j,(x,y) in enumerate(roots)]
    thumb=finger(root,m,'Thumb',B(-s*.03,.031,-.01),(.032,.027,.023),.0127)
    return root,digits,thumb
def axes(handvars,angles,t=None):
    for q,(a,b,c) in zip(handvars,angles):
        q.rotation_euler=(rad(a),rad(b),rad(c))
        if t is not None: key(q,t,'rotation_euler')

# Motion samples in the instrument system. Clearances over the five courses
# control the distal positions. Solve the finger curl, preserving bone lengths.
def play(s,track):
    hand,digits,thumb=fullhand(S,s,jade)
    shoulder=B(.176*s,0,1.064)
    upper=part('Upper arm',S,jade,'upper')
    elbow=oval('Elbow',(0,0,0),(.042,.041,.043),jade,S)
    lower=part('Forearm',S,jade,'fore')
    socket=oval('Wrist',(0,0,0),(.028,.026,.023),jade,S)
    for t,x,y,z,yaw,gaps,openness in track:
        # Keep the middle pad just tangent to the active string. Its lateral
        # slide is independent of the small vertical travel of the wrist.
        course=3 if s<0 else 4
        radius=.00999*(1-.216)*.86
        # Account for the angle-dependent support radius of the rounded pad.
        allowance=.00061
        if s>0:
            allowance-=.00025 if t<11 else (.00043 if t<75 else .00062)
        elif t>=75:
            allowance-=.00065
        elif t<=11:
            allowance-=.00057
        elif t>=14:
            allowance+=.0001
        contact_x=x
        for _ in range(3):
            reach_z=z-.0015-line_z(course,contact_x)-radius-allowance
            lo,hi=-14.,65.
            for _ in range(19):
                k=(lo+hi)*.5
                if sum(l*sin(rad(k+d)) for l,d in zip(lengths[1],(0,26,43))) < reach_z: lo=k
                else: hi=k
            r=sum(l*cos(rad(hi+d)) for l,d in zip(lengths[1],(0,26,43)))
            ex=rotation(yaw) @ (B(-s*.010,.09,0) + rotation(-s*openness) @ B(0,r,0))
            contact_x=x+ex.x
            y=line_v(course,contact_x)+ex.y
        wrist=inst(x,y,z)
        pose(hand,t,wrist,(0,0,yaw))
        socket.location=wrist; key(socket,t,'location')
        anchor=B(s*.311,.063,.901 if s<0 else .878)
        # Two-link bend with a lateral elbow pole.
        axis=(wrist-shoulder).normalized()
        length=(wrist-shoulder).length
        along=(.297**2-.25**2+length**2)/(2*length)
        pole=anchor-shoulder
        pole=(pole-axis*axis.dot(pole)).normalized()
        elbow.location=shoulder+axis*along+pole*sqrt(max(0,.297**2-along**2))
        key(elbow,t,'location')
        fit(upper,shoulder,elbow.location,t,'X')
        fit(lower,elbow.location,wrist,t,'X')
        for j,lens in enumerate(lengths):
            spread=-s*(7,1,-4,-11)[j]*openness
            # Distribute the bend over the MCP, PIP and DIP joints.
            a1,a2=([20,14] if j==0 else [26,17])
            goal=(line_z(course,contact_x)+radius+allowance if j==1 else .796)+.001*gaps[j]
            def reach(angle):
                return sum(l*sin(rad(angle+k)) for k,l in zip((0,a1,a1+a2),lens))
            lo,hi=-14.,65.
            for _ in range(20):
                k=(lo+hi)*.5
                if reach(k)<z-.0015-goal: lo=k
                else: hi=k
            axes(digits[j],[(hi,0,spread),(a1,0,0),(a2,0,0)],t)
        axes(thumb,[(9 if s==1 else 14,0,-s*46*openness),(12,0,s*22),(7,0,s*14)],t)

group('05 • Musician | wrist and finger animation')
play(-1,[
 (1,-.245,.20,.859,9,[22,0,1,16],1),
 (7,-.245,.20,.859,9,[22,0,1,16],1),
 (9,-.247,.20,.856,8.7,[20,1,0,15],1),
 (11,-.249,.199,.85,8,[17,1,0,13],.94),
 (13,-.248,.199,.849,8.1,[16,0,1,13],.93),
 (15,-.254,.197,.841,8,[8,0,0,9],.96),
 (17,-.257,.196,.84,8.5,[7,0,0,7],1),
 (19,-.261,.194,.839,9.8,[5,0,0,6],1.05),
 (21,-.265,.193,.837,10.7,[4,0,0,5],1.08),
 (33,-.264,.192,.837,10,[3,0,0,4],1.05),
 (74,-.264,.192,.837,10,[3,0,0,4],1.05),
 (110,-.247,.211,.823,13,[1,0,1,2],.95),
 (150,-.2468,.211,.823,13.2,[1,0,1,2],.94),
 (189,-.2478,.21,.8234,13,[1,0,0,2],.95),
 (206,-.2473,.21,.823,13,[1,0,0,2],.95)])
play(1,[
 (1,.238,.217,.828,-21,[4,0,1,6],1),
 (7,.238,.217,.828,-21,[4,0,1,6],1),
 (9,.241,.217,.828,-20.5,[4,0,2,6],1),
 (11,.245,.218,.826,-18.2,[5,0,2,7],1.01),
 (13,.245,.218,.826,-18,[5,0,2,7],1.01),
 (15,.241,.219,.82,-17.9,[4,0,0,4],.97),
 (18,.238,.217,.818,-17.5,[4,0,1,5],.97),
 (21,.231,.215,.818,-18.6,[3,0,1,5],1),
 (39,.231,.215,.818,-18.6,[3,0,1,5],1),
 (75,.232,.215,.818,-18.6,[3,0,1,5],1),
 (110,.218,.227,.822,-17.4,[3,0,2,1],.97),
 (153,.218,.227,.822,-17.5,[3,0,2,1],.97),
 (179,.217,.227,.822,-17.7,[3,0,2,1],.96),
 (206,.217,.227,.822,-17.8,[3,0,2,1],.97)])
group('06 • Visitor | hands at rest')
for s in (-1,1):
    shoulder=B(.176*s,0,1.284)
    elbow=B(.215*s,.048 if s>0 else .035,1.064)
    wrist=B(.207*s,.14 if s>0 else .097,.853)
    fit(part('Upper arm',G,ochre,'upper'),shoulder,elbow,axis='X')
    oval('Elbow',elbow,(.04,.038,.041),ochre,G)
    fit(part('Forearm',G,ochre,'fore'),elbow,wrist,axis='X')
    oval('Wrist',wrist,(.026,.028,.028),ochre,G)
    hand,digits,thumb=fullhand(G,s,ochre)
    for t,a in [(1,0),(75,.6),(92,1.45),(110,0),(133,-1.4),(165,.26),(198,-.56),(240,0)]:
        # Local -Y points down; palm turns inwards.
        hand.location=wrist
        hand.rotation_euler=(Euler((rad(85+a),0,rad(1)),'XYZ').to_matrix() @ Matrix.Rotation(rad(83*s),3,'Y')).to_euler()
        key(hand,t,'rotation_euler')
    for j,d in enumerate(digits):
        axes(d,[(4+j*2,0,(j-1)*1.6*s),(13+j*2,0,0),(9,0,0)])
    axes(thumb,[(14,0,-s*29),(8,0,s*22),(11,0,s*9)])

group('07 • Stone platform and serving ware')
rng=random.Random(13009)
rr=rng.uniform
def limestone(name,loc,profile,m,n=76,distort=.009,flat=True):
    vs=[]
    heights=[rr(-1,1) for _ in range(n)]
    for i,(r,z) in enumerate(profile):
        for j in range(n):
            a=tau*j/n
            pec=distort*(.6*heights[j]+.64*sin(6*a+.3)+.6*cos(9*a)+rr(-.5,.5))
            v=0 if i in (0,len(profile)-1) else rr(-.7,.7)*distort
            vs.append(((r+pec)*cos(a),(r+pec)*sin(a),z+v))
    return mesh(name,vs,grid(n,len(profile)),m,None,loc,not flat,.002)
limestone('Stone • stool',PS,[(.226,0),(.231,.028),(.205,.066),(.18,.11),(.161,.394),(.216,.433),(.221,.484),(.196,.497)],rock,42,.008)
limestone('Stone • pedestal',(0,0,0),[(.34,0),(.351,.03),(.32,.065),(.306,.139),(.308,.437),(.30,.524),(.287,.548),(.314,.581)],rock,54,.009)
top=.731
limestone('Stone • thick round slab',(0,0,0),[(.53,.565),(.568,.582),(.588,.617),(.595,.66),(.59,.695),(.576,.72),(.551,top)],stone,96,.012)
# Teapot body with hollow neck, matching seated lid, two open loops
teapot=obj('Lidded pot',None,None,(.072,.182,top))
turn('Pot • foot',(0,0,0),[(.044,0),(.061,.002),(.063,.007),(.056,.012)],slip,teapot)
turn('Pot • open neck',(0,0,0),[(.044,.006),(.062,.01),(.08,.021),(.092,.04),(.096,.062),
  (.094,.077),(.085,.092),(.071,.1),(.049,.105),(.049,.116),(.044,.117),(.043,.105),(.044,.099),(.065,.096),(.085,.08),(.088,.058),(.076,.034),(.045,.017)],slip,teapot)
turn('Pot • shoulder bead',(0,0,.085),[(.088,0),(.093,.001),(.092,.004),(.086,.006)],buff,teapot)
turn('Pot • removable lid',(0,0,.111),[(.041,0),(.043,.003),(.051,.005),(.052,.009),(.046,.012),(.023,.014),(.012,.017),(.007,.022)],buff,teapot)
oval('Pot • finial',(0,0,.14),(.013,.013,.012),slip,teapot)
for s in (-1,1):
    path('Pot • loop',[(s*(.094+.027*cos(tau*j/36)),.0,.071+.026*sin(tau*j/36)+.01*cos(tau*j/36)) for j in range(37)],.0078,slip,teapot,3)
    oval('Handle • lower lug',(s*.086,0,.046),(.012,.012,.013),slip,teapot)
def bowl(name,x,y,r,h,m,food=False,lid=False):
    ware=obj(name,None,None,(x,y,top))
    turn('Foot ring',(0,0,0),[(r*.46,0),(r*.49,.003),(r*.45,.009)],m,ware)
    turn('Bowl • rim and well',(0,0,0),[(r*.42,.006),(r*.607,h*.2),(r*.80,h*.39),(r*.96,h*.72),
        (r,h-.004),(r+.001,h-.001),(r-.001,h+.001),(r-.003,h),(r-.004,h-.003),(r*.90,h*.74),
        (r*.73,h*.425),(r*.545,h*.28),(.002,h*.25)],m,ware)
    path('Rim',[(r*cos(tau*i/48),r*sin(tau*i/48),h) for i in range(49)],.0014,buff,ware)
    if food:
        oval('Bowl • filling',(0,0,h-.008),(r*.916,r*.916,.014),tea,ware)
        for _ in range(34):
            phi=rr(0,tau); d=rr(0,.82)*r
            q=oval('Grain',(cos(phi)*d,sin(phi)*d,h+.006-.01*(d/r)**2),(.009,.005,.004),
                   rng.choice((wood,sides,buff)),ware,10)
            q.rotation_euler=(rr(-.41,.41),rr(-.4,.4),phi)
    elif lid:
        turn('Cup • lid',(0,0,h),[(r*.89,0),(r*.945,.002),(r*.794,.006),(.011,.008),(.009,.01)],slip,ware)
        oval('Cup • knob',(0,0,h+.014),(.01,.01,.007),buff,ware)
    else:
        turn('Tea',(0,0,h-.012),[(r*.851,0),(r*.888,.003)],tea,ware)

bowl('Cup • far left',-.314,.134,.046,.048,slip)
bowl('Dish • rear',-.079,.164,.068,.047,buff,True)
bowl('Dish • near',-.198,-.205,.065,.047,buff,True)
bowl('Covered cup',.222,-.176,.045,.053,slip,lid=True)
for i,(x,y) in enumerate([(0,-.116),(.024,-.164),(.047,-.11),(.011,-.096),(.063,-.087)]):
    oval('Pieces',(x,y,top+.004),(.013,.008,.004),tea if i%2 else slip,n=12)
oval('Rest',(.487,-.035,top+.009),(.028,.02,.012),slip)
path('Rest • notch',[(.472,-.035,top+.01),(.49,-.035,top+.014),(.503,-.035,top+.032)],.006,slip)

group('08 • Gorge')
# Crags stack in depth behind the gap in the bamboo. The ground falls away beyond the ledge.
box('Terrace',(0,-1,-.124),(22,9,.245),floor,bev=.065)
def crag(name,x,y,z,w,h,m,n=12):
    vs=[]
    offsets=[rr(.86,1.09) for i in range(n)]
    for r,dh,cx in [(1,0,0),(.925,.21,-.011),(.794,.52,-.025),(.55,.738,-.03),(.451,.812,-.117),(.339,.94,-.203),(.148,.997,-.27)]:
        for i in range(n):
            a=i*tau/n
            radius=offsets[i]*r*rr(.78,1.22)
            vs.append((w*(cx+radius*cos(a)),.81*w*radius*sin(a),(dh+rr(-.038,.037))*h))
    faces=[]
    for face in grid(n,7):
        if len(face)==4:
            a,b,c,d=face
            faces.extend([(a,b,c),(a,c,d)])
        else: faces.append(face)
    return mesh(name,vs,faces,m,None,(x,y,z),True)
for j in range(28):
    x=rng.choice([-1,1])*rr(1.72,4.5)
    y=rr(-1.46,3.4)
    w=rr(.105,.41)
    crag('Rocks',x,y,-.042,w,rr(.31,1.13)*w,rock if j%3 else stone,8)
for j in range(29):
    x=rr(-6.7,6.7); y=rr(4.1,9)
    crag('Low ledges',x,y,-2.3,rr(.49,1.61),rr(2.12,2.82),rock if j%3 else stone)
for x,y,w,z in [(-1.2,10.4,.64,1.13),(-.37,11,.63,.93),(.6,11.6,.37,.55),(1.37,12,.68,1.19),
                 (1.33,9.7,.37,.83),(-1.66,8.3,.91,.94),(-2.55,10.6,.53,1.57),(2.76,11.8,.94,1.10)]:
    crag('Pinnacle',x,y,-1.48,w,1.48+z,cliff)
for j in range(-9,10):
    crag('Distant pass',j*.86,rr(16,22),-3,rr(1.15,1.84),rr(3.37,3.98),far)
for j in range(21):
    x=rr(-6,6); y=rr(15,17); z=rr(1.85,4.14)
    width=rr(.45,1.84)
    depth=rr(.21,.54)
    height=rr(.06,.16)
    # Shallow cloud banks above the valley. The contours share a single skin.
    weather=random.Random(42+j)
    count=35
    vs=[]
    for k in range(count):
        u=2*k/(count-1)-1
        a=(1.004-u*u)**.58
        bulge=1+.26*sin(10*u+j)+.23*sin(21*u+2*j)
        rise=.37*sin(4*u+.2*j)+.2*sin(8*u+j)
        for l in range(10):
            phi=tau*l/10
            vs.append((u*width*1.12,depth*a*cos(phi),height*(rise+1.6*a*bulge*sin(phi))))
    q=mesh('High cloud',vs,grid(10,count),cloud,None,(x, y, z-.32))
    q.rotation_euler.y=weather.uniform(-.067,.09)
# Foreground scatter, excluding the seat and level floor underfoot.
for i in range(65):
    x,y=rr(-3.4,3.4),rr(.65,2.55)
    r=rr(.023,.134)
    oval('River stone',(x,y,.005),(r,r*.79,r*rr(.21,.56)),stone if i%3 else rock,n=10)
group('09 • Bamboo grove')
def leafgeo(a,b,width,twist):
    base=V(a); tip=V(b)
    axis=(tip-base).normalized()
    across=axis.cross(V((sin(twist),cos(twist),.2))).normalized()
    verts=[base]
    for t,r in [(.26,.70),(.50,1),(.79,.56)]:
        mid=base.lerp(tip,t)+V((0,0,sin(pi*t)*width*1.53))
        verts.extend((mid-across*r*width,mid+V((0,0,.23*width)),mid+across*r*width))
    verts.append(tip)
    return verts,[(0,1,2),(0,2,3),(1,4,5,2),(2,5,6,3),(4,7,8,5),(5,8,9,6),(7,10,8),(8,10,9)]
def tuft(pt,size,pigment):
    verts=[];faces=[]
    phi=rr(-pi,pi)
    for j in range(rng.randint(6,11)):
        angle=phi+rr(-2.3,2.3)
        length=rr(.122,.278)*size
        a=V((0,0,0))
        tip=V((cos(angle)*length,sin(angle)*length,rr(-.25,.03)*size))
        vs,fs=leafgeo(a,tip,rr(.012,.024)*size,angle+rr(-.53,.53))
        k=len(verts);verts.extend(vs); faces.extend(tuple(i+k for i in f) for f in fs)
    mesh('Leaves',verts,faces,pigment,None,pt,False)
def bamboo(x,y,r,slope,slant,tone,height,branches):
    step=rr(.324,.5)
    start=-rr(.1,.48)
    verts=[]
    n=10
    r*=.62
    tilt=lambda z: V((x+slope*z+.046*sin(z*.96),y+slant*z,z))
    for j in range(int(height/step)+1):
        z0=j*step+start
        for f,b in [(0,1.078),(.03,1.115),(.054,1.0),(.967,1.0)]:
            z=z0+step*f
            wid=r*(1-.039*z)*b
            mid=tilt(z)
            for k in range(n):
                a=k*tau/n
                verts.append(mid+V((wid*cos(a),wid*sin(a),0)))
    mesh('Segmented culm',verts,grid(n,len(verts)//n),tone)
    for j in range(branches):
        z=round(rr(1.51,3.96)/step)*step+start
        base=tilt(z)
        v=V((rr(-.55,.55),rr(-.47,.47),rr(.13,.465)))
        tip=base+v
        a=base+v*.44+V((0,0,.079))
        path('Branch',[base,a,tip],.0065,tone,roundness=1)
        tuft(tip,rr(.7,1.33),pines if j%3 else reed2)
        if j%2:
            bud=a+V((rr(-.23,.23),rr(-.22,.22),rr(.05,.21)))
            path('Twig',[a,bud],.0034,tone,roundness=1)
            tuft(bud,rr(.56,.85),tone)
for s in (-1,1):
    for k in range(4):
        for j in range(16):
            y=rr(-2.8,6.89)
            x=s*(max(1.7,1.21+.14*y)+k*.79+rr(-.06,.57))
            bamboo(x,y,rr(.036,.087),rr(-.119,.119),rr(-.09,.09),[reed,reed2,reed2,reed3][k],6.2,3 if k<2 else 1)
    for j in range(16):
        y=rr(2.7,6.1)
        x=s*((5.24+y)*rr(.124,.297))
        bamboo(x,y,rr(.04,.084),rr(-.107,.107),rr(-.113,.106),reed2 if j%2 else reed3,5.43,2)
    for x,y,r,sl in [(1.511,.65,.082,.05),(1.48,1.85,.062,-.085),(1.72,2.19,.05,-.098),(1.278,2.49,.044,-.063),(1.39,3.53,.064,.059)]:
        bamboo(s*x,y,r,sl*s,rr(-.04,.04),reed,4.63,2)
    for j in range(23):
        bamboo(s*rr(4.22,6.21),rr(-3.9,5.48),rr(.035,.083),rr(-.19,.19),rr(-.14,.14),reed3,6.2,1)
    for j in range(14):
        bamboo(s*rr(2.3,5.4),rr(6.4,8.5),rr(.04,.09),rr(-.14,.14),rr(-.13,.14),reed3,6.1,0)
# A few loose leaves passing in the wind, below the canopy and behind the actors.
group('10 • Leaves in the clearing')
def wander(a,b,points,length):
    vs,fs=leafgeo((0,0,0),(length,.004,-.007),length*.112,.36)
    leaf=mesh('Bamboo leaf',vs,fs,sage,smooth=False)
    for i,(x,y,z) in enumerate(points):
        t=a+(b-a)*i/(len(points)-1)
        pose(leaf,t,(x,y,z),(35*i-31,15*sin(i*1.4),i*46))
    leaf.hide_render=True
    key(leaf,a-1,'hide_render')
    leaf.hide_render=False
    key(leaf,a,'hide_render')
    key(leaf,b,'hide_render')
    leaf.hide_render=True
    key(leaf,b+1,'hide_render')
wander(63,80,[(-2.23,-.3,1.71),(-2.022,-.062,1.55),(-1.94,.078,1.424),(-1.81,.134,1.269)],.068)
wander(81,103,[(.98,1.14,1.7),(.9,1.05,1.586),(.935,.908,1.407),(.851,.814,1.285),(.806,.753,1.113)],.068)
wander(110,151,[(-1.34,.43,1.97),(-1.075,.88,1.524),(-.853,1.17,1.228),(-.53,1.185,1.093),(-.225,1.49,.646),(.064,1.42,.387)],.109)
wander(151,201,[(1.811,.65,2.15),(1.45,.73,1.691),(1.149,.86,1.263),(.834,.97,.9),(.644,1.02,.772),(.448,1.05,.449)],.115)
wander(173,206,[(-2.25,.29,2.09),(-1.55,.72,1.593),(-1.06,.74,1.312),(-.78,1.022,1.22),(-.53,1.11,.809)],.118)

# Workbench on the CPU: cull static pieces outside each gate. The small extension
# leaves room for the measured sub-percent lens drift and the filter footprint.
def cull_environment():
    sc.frame_set(1)
    frames=sorted((m.frame,m.camera) for m in sc.timeline_markers)
    for group in sc.collection.children:
        if group.name[:2] not in ('07','08','09'): continue
        for thing in list(group.objects):
            if thing.type not in ('MESH','CURVE'): continue
            bbox=[thing.matrix_world @ V(pt) for pt in thing.bound_box]
            vis=[]
            for f,c in frames:
                mat=c.matrix_world.inverted()
                p=[mat @ v for v in bbox]
                w=18.8/c.data.lens
                h=.57*w
                miss=all(v.z>0 for v in p) or any(
                    all(sign*v[axis]+v.z*radius>0 for v in p)
                    for sign in (-1,1) for axis,radius in ((0,w),(1,h)))
                vis.append((f,miss))
            if all(hidden for f,hidden in vis):
                thing.hide_render=True
            elif any(hidden for f,hidden in vis):
                last=None
                for f,hidden in vis:
                    if last!=hidden:
                        thing.hide_render=hidden
                        key(thing,f,'hide_render')
                        last=hidden
    sc.frame_set(1)
cull_environment()

# Final output
sc.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / 'scene.blend'))
bpy.ops.render.render(animation=True)
