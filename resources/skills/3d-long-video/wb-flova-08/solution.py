"""The covered gallery — FLOVA_08, 24 fps. All geometry and motion are local."""
import bpy
from pathlib import Path
from mathutils import Vector as V, Quaternion as Q, Matrix
from math import sin,cos,pi,radians,sqrt,atan2,acos
import json

REPRESENTATION = "G2"
TIER_CAPTION_V3 = {
  "tier": "L2",
  "caption_v3": {
    "overview": "古装短剧的竖幅画面，人物五官细腻，肤色透亮，两名年轻女子身处夜色中的中式廊下。朱红与浅杏粉的衣料在暖光里泛着柔和的光泽，背景木柱、窗格和青灰色石阶略显朦胧，金色饰物与灯火格外醒目。",
    "watermark": None,
    "bgm": None,
    "shots": [
      {
        "shot_index": 1,
        "start_time": 0,
        "end_time": 1.38,
        "description": "左侧偏中的年轻女子面容白皙，眉心微蹙，眼神惊疑。乌黑长发半束高髻，发间是嵌红宝石的金色凤凰冠饰，耳边垂着细长的金链和红珠。深红宽袖外袍绣有金色凤羽，内衬浅金色交领，胸前一枚圆形红坠。右侧前景是另一名女子的黑发、粉色发带和浅杏色衣肩。暗处的烛火呈一簇暖黄光点。下方白字为<text>成什么啊</text>。"
      },
      {
        "shot_index": 2,
        "start_time": 1.38,
        "end_time": 2.79,
        "description": "中央偏右的年轻女子圆眼含笑，脸颊泛粉，乌发在头顶和耳后绾成蓬松的双髻，饰有淡粉花朵和细丝带。浅杏色长衫配桃粉色绣花宽襟，领口露出白色和浅灰蓝色的叠边。她胸前偏右有一件带金属小环的棕色长方形佩物，系着细绳。左前方可见红衣女子的发髻和金绣衣肩，后方石阶笼在冷蓝光里。底部字幕为<text>您和太傅呀</text>。"
      },
      {
        "shot_index": 3,
        "start_time": 2.79,
        "end_time": 5.75,
        "description": "两名女子在廊下交谈。右侧靠前的杏衣女子面带笑意，鬓边有几缕细发，发髻边缘和肩头泛着一圈金白色亮光，桃粉衣襟上隐约可见小朵花纹，棕色佩物在右下方。左侧稍后的红衣女子眉梢紧蹙，唇色鲜红，金冠下的红珠耳坠和深红衣襟旁的长发清晰可见。后方是深褐色木框和透出暖光的窗格。下方字幕有<text>奴婢刚刚在外头</text>和<text>听见链子响了</text>。"
      },
      {
        "shot_index": 4,
        "start_time": 5.75,
        "end_time": 8.5,
        "description": "两人之间有一串沉甸甸的金色长链。左上方的链团下垂着数股链条，长圆形金属环交错相扣，边缘闪着亮光。中间偏左的红衣女子神色严肃，发间金饰、耳坠和腰带正中的镂花扣都嵌有彩色宝石，绛红丝缎袖面绣着金色长尾凤纹。右前方是杏衣女子的侧脸和浅色衣肩。后方悬着暖黄灯笼，深色廊柱外透着青白光，发丝带有明亮的金色轮廓。下方字幕为<text>锁起来</text>。"
      },
      {
        "shot_index": 5,
        "start_time": 8.5,
        "end_time": 10,
        "description": "中央偏右的杏衣女子胸前是一团金色链环，几股长链垂在桃粉色绣花交领之间，旁边露出棕色佩物和灰绿色细绳。她额前乌发中分，双髻两旁缀着小花和粉色缎带，眼睛睁圆，嘴唇微张，神情错愕。左前方红衣女子的黑发和绣金肩背遮住画面一角，背景是虚化的青灰色栏杆，暖色光沿发梢和衣袖勾出亮边。下方白字为<text>啊？</text>。"
      }
    ]
  },
  "reference_role": "白模参考视频 V1 严格用于还原人物肢体动作与关节姿态、手脚接触时机、相对位置、动作时序和镜头运动。人物相貌、服装、道具与环境的真实外观、材质、光照和画面质感以文字描述为准，呈现符合文字描述画风、色彩与材质细节的目标画面。禁止复制白模的灰白色外观、简化几何形状、材质、照明和渲染风格。",
  "audit": {
    "tier": "L2",
    "proxy_verified": True,
    "omitted_conflicts": [],
    "subjects": [
      {
        "anchor": "开头左侧偏中、烛架前的女子，双人并列时在左侧，末段在左前方",
        "appearance": "年轻女子，白皙鹅蛋脸，黑发高髻配金凤红宝石冠饰和红珠长耳坠，深红金绣凤纹宽袖袍、浅金内衫和镶宝腰带。"
      },
      {
        "anchor": "开头右侧前景的女子，在石阶前和末段位于中央偏右，两人并列时在右侧靠前处",
        "appearance": "年轻女子，圆眼粉颊，黑发双髻配浅粉花饰和丝带，浅杏长袖衣、桃粉绣花襟及灰蓝白色叠领，胸前有带细绳的棕色长方形佩物。"
      }
    ]
  }
}


OUT=Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.name="Gallery | The chain"
scene.render.engine='BLENDER_WORKBENCH'
scene.render.resolution_x=720
scene.render.resolution_y=1280
scene.render.resolution_percentage=100
scene.render.fps=24
scene.frame_start=1
scene.frame_end=240
scene.render.image_settings.media_type='VIDEO'
scene.render.ffmpeg.format='MPEG4'
scene.render.ffmpeg.codec='H264'
scene.render.ffmpeg.constant_rate_factor='MEDIUM'
scene.render.ffmpeg.audio_codec='NONE'
scene.render.filepath=str(OUT/'L2.mp4')
scene.render.use_file_extension=True
scene.render.film_transparent=False
scene.world=bpy.data.worlds.new("Porcelain")
scene.world.color=(.64,.69,.73)
scene.view_settings.view_transform='Standard'
disp=scene.display
disp.render_aa='5'
sh=disp.shading
sh.light='STUDIO'
sh.studio_light='paint.sl'
scene.view_settings.exposure=-.23
scene.view_settings.gamma=1.04
sh.color_type='MATERIAL'
sh.show_specular_highlight=False
sh.show_object_outline=False
sh.show_cavity=True
sh.cavity_type='BOTH'
sh.curvature_ridge_factor=.42
sh.curvature_valley_factor=.80
sh.cavity_ridge_factor=.32
sh.cavity_valley_factor=1.12
disp.matcap_ssao_distance=.062
disp.matcap_ssao_samples=8
sh.show_shadows=False
bpy.context.preferences.filepaths.save_version=0

def collection(name):
    c=bpy.data.collections.new(name)
    scene.collection.children.link(c)
    return c
actors=[collection('01   •   Vermeil'),collection('02   •   Celadon')]
jewels=collection('03   •   Heavy chain')
case=collection('04   •   Pendant box')
sets=[collection('Set %d   •   '%(i+1)+k) for i,k in enumerate(['Candle court','Balustrade','Casement','Lantern','Veranda'])]
cameras=collection('Cinematography')
def material(name,col):
    m=bpy.data.materials.new(name)
    m.diffuse_color=(*col,1)
    m.roughness=1
    return m
A=material('Rose clay',(.655,.218,.192))
B=material('Celadon clay',(.147,.465,.477))
faces=[material('A | front',(1.0,.64,.54)),material('B | front',(.521,.92,.902))]
gold=material('Honey ochre',(.85,.515,.12))
bronze=material('Clay bronze',(.49,.30,.178))
brass=material('Warm trim',(.786,.593,.315))
cord=material('Case sling',(.32,.345,.291))
wall=material('Moonlit stone',(.485,.555,.62))
dark=material('Depth',(.265,.33,.39))
wood=material('Pearl wood',(.52,.45,.407))
edge=material('Oak edge',(.384,.328,.295))
stone=material('Plinth',(.68,.706,.72))
ivory=material('Paper',(.907,.843,.72))
inlay=material('Moulding',(.725,.643,.555))
lamp=material('Lamp', (1,.84,.528))
wick=material('Light', (1,.952,.764))
X,Y,Z=V((1,0,0)),V((0,1,0)),V((0,0,1))
I=Q()
def rot(yaw=0,pitch=0,roll=0):
    return Q(Z,radians(yaw))@Q(X,radians(pitch))@Q(Y,radians(roll))
def basis(x,y,z):
    return Matrix((x,y,z)).transposed().to_quaternion()
def orient(z,across=X):
    z=z.normalized()
    y=z.cross(across)
    if y.length<.0001:y=z.cross(Y)
    y.normalize()
    return basis(y.cross(z),y,z)
def mesh(name,vertices,polys,mat,smooth=True):
    m=bpy.data.meshes.new(name)
    m.from_pydata(vertices,[],polys)
    m.materials.append(mat)
    if smooth:m.polygons.foreach_set('use_smooth',[True]*len(m.polygons))
    m.update()
    return m
def skin(rings,wrap=False):
    faces=[]
    u,v=len(rings),len(rings[0])
    for j in range(u if wrap else u-1):
        for i in range(v):
            ni=(i+1)%v
            nj=(j+1)%u
            faces.append((j*v+i,j*v+ni,nj*v+ni,nj*v+i))
    if not wrap:
        faces+=[tuple(reversed(range(v))),tuple(range((u-1)*v,u*v))]
    return [v for ring in rings for v in ring],faces
shapes={}
def profile(tag,mat,levels,n=32):
    key=tag,mat
    if key not in shapes:
        rings=[]
        for z,rx,ry,off in levels:
            rings.append([(rx*cos(i*2*pi/n),off+ry*sin(i*2*pi/n),z) for i in range(n)])
        shapes[key]=mesh(tag,*skin(rings),mat)
    return shapes[key]
def globe(mat,n=20):
    return profile('Ellipsoid'+str(n),mat,[(sin(t),cos(t),cos(t),0) for t in [pi*(i/(n//2)-.5) for i in range(0,n//2+1)]],n)
def faceform(mat,plate):
    # A smooth changing cross-section with the front sliced on a single plane.
    rings=[]
    levels=[(-.116,.004,.005,-.043),(-.113,.021,.020,-.041),(-.105,.034,.038,-.035),
            (-.094,.044,.055,-.028),(-.082,.053,.069,-.019),(-.068,.062,.080,-.012),
            (-.049,.071,.088,-.007),(-.025,.079,.096,-.002),(.001,.083,.100,.001),
            (.024,.0845,.101,.003),(.048,.082,.098,.004),(.067,.076,.092,.004),
            (.084,.067,.081,.004),(.098,.054,.065,.004),(.109,.038,.047,.004),
            (.115,.024,.029,.004),(.118,.012,.014,.004),(.119,.001,.001,.004)]
    import bmesh
    # Interpolate between rings before clipping, then cap with one true
    # planar polygon. This also keeps the mark smooth at grazing angles.
    for j in range(len(levels)-1):
        p,a,b,c=[V(levels[min(max(0,j+k),len(levels)-1)]) for k in (-1,0,1,2)]
        for k in range(4):
            t=k/4.
            z,rx,ry,off=.5*(a*2+(b-p)*t+(2*p-5*a+4*b-c)*t*t+(3*(a-b)+c-p)*t**3)
            rings.append([(rx*cos(i*pi/48),off+ry*sin(i*pi/48),z) for i in range(96)])
    m=mesh('Cranium',*skin(rings),mat)
    m.materials.append(plate)
    bm=bmesh.new()
    bm.from_mesh(m)
    cut=bmesh.ops.bisect_plane(bm, geom=list(bm.verts)+list(bm.edges)+list(bm.faces),
        plane_co=(0,-.083,0),plane_no=(0,-1,0),dist=.000001,clear_outer=True)
    border=[e for e in cut['geom_cut'] if isinstance(e,bmesh.types.BMEdge) and e.is_boundary]
    for f in bmesh.ops.holes_fill(bm,edges=border,sides=0)['faces']:
        f.material_index=1
        f.smooth=False
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bm.to_mesh(m)
    bm.free()
    return m
heads=[faceform(A,faces[0]),faceform(B,faces[1])]
# Closed swept profiles for metal links and eyelets
def sweep(tag,mat,path,normal,thick,seg=10):
    rings=[]
    for i,v in enumerate(path):
        t=(path[(i+1)%len(path)]-path[i-1]).normalized()
        yy=t.cross(normal)
        rings.append([v+thick*(normal*cos(j*2*pi/seg)+yy*sin(j*2*pi/seg)) for j in range(seg)])
    return mesh(tag,*skin(rings,True),mat)
def link(tag,mat,h=.026,w=.011,r=.00235):
    pts=[]
    for end in [1,-1]:
        for k in range(9):
            t=pi*k/8+(0 if end==1 else pi)
            pts.append(.5*w*cos(t)*X+.5*(w*sin(t)+end*(h-w))*Z)
    return sweep(tag,mat,pts,Y,r)
chainlink=link('Oblong link',gold)
eye=link('Eyelet',brass,.017,.017,.002)
def cube(mat):
    if ('cube',mat) not in shapes:
        x,y,z=X,Y,Z
        corners=[-x-y,x-y,x+y,-x+y]
        shapes['cube',mat]=mesh('Block',*skin([[v+j*z for v in corners] for j in (-1,1)]),mat,False)
    return shapes['cube',mat]
def place(c,name,m,pos=(0,0,0),q=I,scale=(1,1,1),bevel=0):
    obj=bpy.data.objects.new(name,m)
    c.objects.link(obj)
    obj.location=pos
    obj.rotation_mode='QUATERNION'
    obj.rotation_quaternion=q
    obj.scale=scale
    if bevel:
        be=obj.modifiers.new('Soft edge','BEVEL')
        be.width=bevel
        be.segments=3
        be.harden_normals=True
    return obj

# Bake the analytic constraints to independent Blender channels. The saved
# project never needs a handler, a source file, or a Python runtime to play.
mov={}
def pose(name,m,pos,q=I,scale=(1,1,1),col=None):
    if name not in mov:
        ob=place(col or actor,name,m,pos,q,scale)
        mov[name]=(ob,[])
    ob,buf=mov[name]
    if buf and q.dot(Q(buf[-1][4:8]))<0:q=-q
    buf.append((fr,*pos,*q,*scale))
    return ob
def bake(ob,records,fields):
    obj=ob.animation_data_create()
    act=bpy.data.actions.new(ob.name+' | motion')
    slot=act.slots.new(id_type=ob.id_type,name=ob.name)
    strip=act.layers.new('Motion').strips.new(type='KEYFRAME')
    bag=strip.channelbag(slot,ensure=True)
    obj.action=act
    obj.action_slot=slot
    j=1
    for path,n in fields:
        for idx in range(n):
            if any(r[j]!=records[0][j] for r in records):
                fc=bag.fcurves.new(data_path=path,index=idx)
                fc.keyframe_points.add(len(records))
                fc.keyframe_points.foreach_set('co',[v for r in records for v in (r[0],r[j])])
                for k in fc.keyframe_points:k.interpolation='LINEAR'
                fc.update()
            j+=1

def clamp(x):return min(1,max(0,x))
def ease(a,b,t):
    k=clamp((t-a)/(b-a))
    return k*k*(3-2*k)
def track(*pts):
    # Monotone cubic interpolation avoids bouncing through a contact.
    if fr<=pts[0][0]:return pts[0][1:]
    if fr>=pts[-1][0]:return pts[-1][1:]
    j=next(i for i,p in enumerate(pts) if p[0]>fr)
    a,b=pts[j-1],pts[j]
    bef,aft=pts[max(0,j-2)],pts[min(j+1,len(pts)-1)]
    dt=b[0]-a[0]
    t=(fr-a[0])/dt
    def slope(a,b):return 2*a*b/(a+b) if a*b>0 else 0.
    def calc(i):
        u=(a[i]-bef[i])/max(1,a[0]-bef[0])
        v=(b[i]-a[i])/dt
        w=(aft[i]-b[i])/max(1,aft[0]-b[0])
        return a[i]+(b[i]-a[i])*t*t*(3-2*t)+dt*t*(1-t)*((1-t)*slope(u,v)-t*slope(v,w))
    return tuple(calc(i) for i in range(1,len(a)))
def mix(a,b,k):return a*(1-k)+b*k

# Parallel gallery bays keep off-camera scenery independent at a cut.
def bay(s):return V((s*10,0,0))
def box(pos,size,mat,be=.025,q=I):
    return place(stage,'Joinery',cube(mat),origin+V(pos),q,V(size)/2,be)
def column(x,y,z,r,h,mat,n=32):
    return place(stage,'Column',profile('Column'+str(n),mat,[(-.5,1,1,0),(.5,1,1,0)],n),
        origin+V((x,y,z)),I,(r,r,h))
def pillar(x,y,r=.11):
    column(x,y,1.55,r,3.1,wood)
    for z,sz,h,m in ((.09,1.5,.18,stone),(.205,1.24,.05,inlay),(.24,1.12,.025,edge),
                       (2.47,1.08,.09,edge),(2.56,1.28,.09,inlay),(2.67,1.55,.13,wood)):
        column(x,y,z,sz*r,h,m)
def window(x,y,w,bottom,h):
    z=bottom+h*.5
    box((x,y,z),(w,.08,h),ivory,0)
    for side in (-1,1):
        box((x+side*w/2,y-.084,z),(.09,.135,h+.12),wood)
        box((x+side*(w/2-.076),y-.067,z),(.037,.059,h),inlay)
        box((x,y-.081,z+side*h/2),(w+.16,.115,.085),wood)
    for n in (-2,-1,0,1,2):
        xx=x+n*w/6
        box((xx,y-.066,z),(.025,.047,h),wood)
        for sign in (-1,1):
            zz=z+sign*(h/2-.26)
            box((xx,y-.091,zz),(.119,.022,.021),wood)
            for k in (-1,1):box((xx+k*.052,y-.091,zz+sign*.13),(.017,.022,.26),wood)
    for zz in [bottom+.14,bottom+h-.14,z+.08]:box((x,y-.067,zz),(w,.051,.035),wood)
def lantern(x,y,z,s=1):
    column(x,y,z+.42*s,.009,.68*s,edge)
    pts=[(-.192,.096),(-.173,.119),(-.131,.136),(.131,.136),(.173,.119),(.192,.096)]
    place(stage,'Lantern | silk',profile('Paper lantern',lamp,[(h,r,r,0) for h,r in pts],20),
          origin+V((x,y,z)),I,(s,s,s))
    for k in (-1,1):
        column(x,y,z+k*.185*s,.11*s,.034*s,edge,12)
        column(x,y,z+k*.162*s,.13*s,.009*s,brass,16)
    for i in range(8):
        a=i*pi/4
        column(x+cos(a)*.136*s,y+sin(a)*.136*s,z,.0028*s,.285*s,inlay,8)
    column(x,y,z-.27*s,.005*s,.15*s,brass)
    column(x,y,z-.377*s,.014*s,.065*s,wood)
def railing(x,y,z,w,q=I):
    p=V((x,y,z))
    for zz,th in [(.0,.1),(.42,.042),(.52,.078)]:
        box(p+Z*zz,(w,.088,th),stone,.05,q)
    for n in range(-4,5):
        b=p+q@(X*(n*w/8))
        if n%4==0:
            box(b+Z*.34,(.104,.104,.68),wall)
            box(b+Z*.685,(.136,.136,.049),stone,.08)
            place(stage,'Finial',globe(stone),origin+b+Z*.743,I,(.057,.057,.061))
        else:
            box(b+Z*.22,(.032,.035,.41),wall,.08,q)
for s,stage in enumerate(sets):
    origin=bay(s)
    box((0,2,-.065),(8,10,.13),stone)
    box((0,4,1.7),(8,.16,3.4),wall if s>1 else dark)
    box((0,1.95,2.67),(6,.35,.32),wood)
    for xx in (-1.85,1.85):pillar(xx,1.95)
    if s==0:
        pillar(.13,2.76,.116)
        pillar(-1.0,2,.1)
        railing(0,2.35,.25,3.5)
        lantern(-.37,.81,1.379,.36)
        # Seven staggered sockets on a floor candelabrum
        x,y=.023,1.24
        column(x,y,.835,.024,1.67,edge)
        for n,(dx,z) in enumerate([(0,1.515),(-.12,1.421),(.12,1.423),(-.18,1.294),(.18,1.293),(-.099,1.22),(.099,1.22)]):
            z+=.125
            p=V((x+dx,y,z))
            column(p.x,y,z-.041,.026,.097,ivory)
            column(p.x,y,z-.097,.051,.014,brass)
            if dx:
                box((x+dx*.5,y,z-.138),(abs(dx),.02,.019),edge)
                column(p.x,y,z-.114,.012,.065,edge)
            place(stage,'Flame',profile('Flame',wick,[(-.01,.006,.006,0),(.017,.023,.023,0),(.048,.015,.015,0),(.077,.001,.001,0)],16),origin+p)
        box((0,3.8,1.18),(6,.25,.072),wall)
    elif s==1:
        for n in range(14):
            box((0,1.26+n*.195,n*.094-.058),(2.8,.213,.114),wall)
            box((0,1.16+n*.195,n*.094-.004),(2.8,.026,.018),stone)
        for k in (-1,1):
            q=rot(90,25.75)
            railing(k*.39,2.34,.77,2.7,q)
            pillar(k*.88,2.5)
        lantern(.762,2.48,1.52,.43)
    elif s==2:
        box((0,1.64,1.47),(6,.15,3.12),wood)
        window(.936,1.52,1.54,.43,1.365)
        window(-1.349,1.52,1.33,.48,1.88)
        for xx,m,w in [(-.325,edge,.08),(-.17,wood,.195),(-.02,inlay,.11),(.098,edge,.05),(.137,wood,.033)]:
            box((xx,1.43,1.4),(w,.26,2.8),m)
        box((-.2,1.4,.64),(1.27,.24,.094),inlay)
    elif s==3:
        pillar(.349,.88,.128)
        pillar(-.964,1.01,.119)
        box((0,.9,2.027),(2.55,.29,.133),edge)
        box((0,.9,1.939),(2.55,.315,.043),inlay)
        lantern(.167,1.62,1.795,.89)
        window(-.38,3.29,1.92,.78,1.54)
        railing(.172,2.18,.534,2.3)
        for n in range(4):box((0,1.55+n*.24,.13*n),(2.7,.266,.146),stone)
    elif s==4:
        railing(.26,2.31,.724,2.915)
        box((0,1.98,1.81),(4,.22,.078),wood)
        for xx in (-.275,.734):pillar(xx,1.99,.093)
        box((0,2.2,1.475),(3.7,.132,.086),stone)
        for n in range(3):box((0,3.7,1.28+n*.43),(4,.26,.025),dark)
# Camera projection in a 270 x 480 layout space. The focal lengths are
# vertical-sensor equivalents. P is a ray/scene-depth intersection in metres.
camdata=bpy.data.cameras.new('Vertical gate • 36 mm')
camdata.sensor_fit='VERTICAL'
camdata.sensor_height=36
camdata.clip_start=.025
camdata.clip_end=8.0
camkeys=[]
def camera(s,f,mag,angle,cx,cz):
    global focal,cent,view,origin
    origin=bay(s)
    focal=f
    view=Q(X,radians(angle))
    cent=origin+V((cx,0,cz))-view@Y*(f/mag)
    cam=pose('Portrait camera',camdata,cent,view@Q(X,pi/2),col=cameras)
    scene.camera=cam
    if not camkeys:camdata.lens=f*36/480
    camkeys.append((fr,f*36/480))
def P(x,z,d):
    ray=view@V(((x-135)/focal,1,(240-z)/focal))
    return cent+ray*((d-cent.y)/ray.y)

# The two figures. Every limb has its own pivot and interpolated taper.
def segment(name,a,b,radius,style='bone',ratio=.96,across=X):
    forms={
      'upper': [(-.115,.14),(-.092,.59),(-.05,.91),(.02,1.05),(.14,1.08),(.26,1.01),(.38,.91),(.56,.877),(.72,.82),(.89,.72),(.98,.715),(1.06,.42),(1.085,.09)],
      'lower': [(-.092,.10),(-.06,.53),(.01,.835),(.117,.979),(.235,1),(.39,.93),(.56,.81),(.72,.693),(.89,.615),(1,.601),(1.04,.414),(1.055,.08)],
      'neck': [(-.19,1.38),(.1,1.16),(.4,.97),(.62,1.0),(1,1.2)],
      'thigh': [(-.09,.63),(-.01,1.01),(.13,1.056),(.38,.913),(.59,.815),(.86,.644),(.99,.62),(1.08,.22)],
      'shin': [(-.09,.16),(0,.81),(.13,.979),(.27,1.053),(.46,.91),(.67,.68),(.89,.5),(1,.51),(1.035,.16)],
      'bone': [(-.18,.22),(-.12,.70),(.018,.96),(.28,1),(.7,.96),(.97,.86),(1.12,.65),(1.18,.15)]}
    geo=profile(style,clay,[(v,w,w,0) for v,w in forms[style]],14 if style=='bone' else 28)
    pose(tag+name,geo,a,orient(b-a,across),(radius,radius*ratio,(b-a).length))
def joint(name,p,r,ratio=1,q=I):
    pose(tag+name,globe(clay),p,q,(r,r*ratio,r))
def body(who,head,shoulder,turn,torso):
    global tag,actor,clay,chest,axes,F,R,U
    tag=('A.','B.')[who]
    actor=actors[who]
    clay=(A,B)[who]
    chest,axes=shoulder,rot(*torso)
    R,F,U=axes@X,axes@(-Y),axes@Z
    pose(tag+'Head • planar front',heads[who],head,rot(*turn))
    segment('Neck',chest+U*.013,head-rot(*turn)@V((0,-.001,.037)),.042,'neck',1.025,R)
    pose(tag+'Ribcage',profile('Ribcage',clay,[
        (-.302,.076,.059,.006),(-.290,.094,.069,.004),(-.265,.106,.074,.003),(-.227,.109,.079,0),
        (-.188,.117,.089,-.003),(-.139,.134,.101,-.004),(-.102,.139,.103,0),(-.071,.143,.097,.002),
        (-.035,.154,.088,.003),(-.007,.161,.076,.003),(.014,.155,.066,.002),(.029,.137,.056,.003),
        (.038,.11,.049,.003),(.050,.077,.043,.001),(.067,.044,.037,0),(.077,.031,.028,0)],40),chest,axes)
    p=chest-.257*U
    pelvis=rot(torso[0]*.85,torso[1]*.42,torso[2]*.35)
    pose(tag+'Pelvis',profile('Pelvis',clay,[
        (-.262,.058,.062,.004),(-.23,.116,.091,.01),(-.187,.148,.104,.016),(-.13,.141,.098,.009),
        (-.086,.121,.088,.004),(-.051,.109,.078,.003),(-.026,.104,.072,.004),(.001,.099,.068,.003),(.037,.078,.052,.002)],36),p,pelvis)
    for side in (-1,1):
        label='R.' if side==-1 else 'L.'
        hip=p+pelvis@V((.076*side,0,-.185))
        ankle=hip+pelvis@V((side*.021,side*.033,0))
        ankle.z=.073
        knee=(hip+ankle)*.5+pelvis@V((side*.012,-.042,0))
        segment(label+'Thigh',hip,knee,.071,'thigh',1.12,R)
        joint(label+'Knee',knee,.044)
        segment(label+'Shin',knee,ankle,.049,'shin',1.18,R)
        joint(label+'Ankle',ankle,.03)
        footq=rot(torso[0]*.85+side*8)
        pose(tag+label+'Foot',globe(clay),ankle+footq@V((0,-.061,-.038)),footq,(.046,.117,.036))
def socket(side):
    return chest+side*R*.15
def grip_axes(side,direction,outer):
    d=direction.normalized()
    across=outer.cross(d).normalized()
    o=d.cross(across).normalized()
    u=across*(-side)
    return d,o,u,basis(across,o,d)
def holding(side,center,direction,outer,offset=.04):
    d,o,u,b=grip_axes(side,direction,outer)
    return center-d*.082+o*offset
def hand(side,wrist,direction,outer,curl,spread=.0,rest=False):
    # The thumb opposes a set of three-joint fingers. Curl angles are
    # measured from the palm, so a reaching hand can close around the coil.
    d,o,u,b=grip_axes(side,direction,outer)
    lab=('R.' if side==-1 else 'L.')
    pose(tag+lab+'Palm',profile('Palm',clay,[
        (-.014,.014,.012,0),(-.004,.023,.017,0),(.016,.027,.0174,0),(.043,.033,.018,0),
        (.064,.035,.015,0),(.075,.032,.011,0),(.081,.02,.006,0)],22),wrist,b)
    for i in range(4):
        a=wrist+d*[.071,.074,.071,.064][i]+u*((1.5-i)*.0167)+o*.001
        length=[.077,.083,.077,.065][i]
        radius=[.0091,.0093,.0087,.0078][i]
        axis=(d+u*((1.5-i)*(.043+spread))).normalized()
        flex=curl[i] if isinstance(curl,tuple) else curl
        for j,(theta,portion) in enumerate(zip((6+32*flex,10+76*flex,15+119*flex),(.45,.305,.245))):
            ang=radians(theta)
            k=a+length*portion*(axis*cos(ang)-o*sin(ang))
            name=lab+'Finger%d.%d'%(i+1,j+1)
            segment(name,a,k,radius*(1-.079*j),ratio=1)
            joint(name+' knuckle',a,radius*(1-.075*j))
            if j==2:joint(name+' pad',k,radius*.70)
            a=k
    a=wrist+d*.018+u*.017-o*.005
    flex=(curl[0] if isinstance(curl,tuple) else curl)
    if rest:
        thumb=(wrist+d*.037+u*.032+o*.003,wrist+d*.047+u*.048+o*.006,wrist+d*.066+u*.058+o*.005)
    else:
        thumb=(wrist+d*.039+u*.037-o*.023,
                          wrist+d*.061+u*.041-o*(.039+.011*flex),
                          wrist+d*.086+u*(.041-.020*flex)-o*(.049+.013*flex))
    for j,k in enumerate(thumb):
        segment(lab+'Thumb%d'%j,a,k,.013-j*.0017,ratio=1)
        joint(lab+'Thumb ball%d'%j,a,.013-j*.0017)
        a=k
    joint(lab+'Thumb tip',a,.0087)
def arm(side,wrist,direction,outer,curl=.32,pole=None,spread=0,rest=False):
    s=socket(side)
    if pole is None:pole=R*(side*.36)-U+.12*F
    v=wrist-s
    length=max(.001,v.length)
    v.normalize()
    bend=(pole-v*v.dot(pole)).normalized()
    a,b=.274,.244
    k=min(a-.0005,(length**2+a*a-b*b)/(2*length))
    lift=sqrt(max(0,a*a-k*k))
    if length>a+b-.006:
        lift=.039
        k=length*a/(a+b)
    el=s+v*k+bend*lift
    lab=('R.' if side==-1 else 'L.')
    segment(lab+'Humerus',s,el,.049,'upper',1.018,R)
    joint(lab+'Shoulder',s,.047)
    joint(lab+'Elbow',el,.0347)
    segment(lab+'Forearm',el,wrist,.041,'lower',.953,R)
    joint(lab+'Wrist',wrist,.022)
    hand(side,wrist,direction,outer,curl,spread,rest)
def relaxed(s):
    arm(s,socket(s)+R*s*.038+F*.09-U*.498,-U+.15*F,R*s-F*.125,(.28,.39,.44,.49),R*s*.31-F)
def folded(s):
    w=chest+F*(.156 if s<0 else .129)-U*(.151 if s<0 else .205)-R*s*.048
    arm(s,w,-s*R-U*.045-F*.145,F-U*.21,.4,R*(s*.67)-U,rest=True)
def pendant():
    # A small rigid box suspended beneath the nearer collarbone.
    q=axes@rot(-10,-5,-6)
    b=chest+R*.075+F*.11-U*.129
    def part(name,geo,offset,scale=(1,1,1),angle=I):
        pose('Box | '+name,geo,b+q@V(offset),q@angle,scale,col=case)
    part('Body',cube(bronze),(0,0,0),(.029,.016,.045))
    part('Lid',cube(brass),(0,0,.044),(.030,.017,.004))
    part('Trim',cube(brass),(0,0,-.042),(.03,.017,.002))
    for i in (-1,1):
        part('Edge'+str(i),cube(brass),(.025*i,-.016,0),(.00125,.001,.037))
        part('Bar'+str(i),cube(brass),(0,-.016,.036*i),(.025,.001,.001))
    part('Loop',eye,(0,0,.054))
    part('Medallion',globe(brass),(0,-.016,0),(.014,.004,.014))
    part('Centre',globe(bronze),(0,-.02,0),(.008,.003,.008))
    pts=[b+q@V((0,0,.061)),chest+R*.092+F*.091-U*.044,
         chest+R*.106+F*.065+U*.018,chest+R*.113+F*.004+U*.041,chest+R*.105-F*.058+U*.026,
         chest+R*.081-F*.077-U*.041]
    for i,(x,y) in enumerate(zip(pts,pts[1:])):
        pose('Box | sling.%d'%i,profile('Sling',cord,[(-.5,1,1,0),(.5,1,1,0)],12),(x+y)*.5,orient(y-x,R),(.005,.003,(y-x).length+.002),col=case)
        pose('Box | bend.%d'%i,globe(cord,12),x,axes,(.005,.003,.004),col=case)

def chain(center,tilt,swing,fan,twist):
    # A coil of three turns, and three weighted lengths. Alternate links
    # differ by a quarter turn. Integrate from the grip at fixed pitch,
    # varying only the angle, so the free ends lag the hand without stretch.
    qa=rot(twist,tilt,6)
    for n in range(27):
        a=(n%9)*2*pi/9+.58*(n//9)
        radius=.029+.002*sin(n*1.7)
        t=V((-sin(a),cos(a),.043*cos(a*3)))
        p=V((radius*cos(a),radius*sin(a),.015*(n//9-1)+.005*sin(2*a+n//9)))
        q=qa@orient(t,Z)@Q(Z,radians(32+90*n+10*sin(a)))
        pose('Coil.%02d'%n,chainlink,center+qa@p,q,col=jewels)
    if 139<=fr<=162:
        elbow=V(mov['A.R.Elbow'][1][-1][1:4])
        wrist=V(mov['A.R.Wrist'][1][-1][1:4])
        forearm=elbow-wrist
    for j in range(3):
        p=center+qa@V(((j-1)*.016,[.001,.012,-.014][j],-.008))
        if fr>=205:p+=V((-.003,-.012,.0))
        pts=[p]
        for i in range(31):
            f=i/30
            theta=radians(swing[0]+(swing[1]-swing[0])*ease(.02,.58,f)+(swing[2]-swing[1])*ease(.4,1,f))
            theta+=radians((j-1)*fan*(1.12*max(0,1-f*5)-.18))
            theta+=.013*sin(j*2.14+f*8+fr*.19)
            z=V((sin(theta),(.018*cos(j*2.1+f*3)+.035 if fr<205 else -.16*max(0,1-f*3)),-cos(theta))).normalized()
            p=p+z*.02115
            pts.append(p)
        # Project penetrations out of the tapered forearm, relaxing
        # neighbouring link distances after each pass. The held end stays fixed.
        if 139<=fr<=162:
            for it in range(14):
                for i in range(1,len(pts)):
                    u=clamp((pts[i]-wrist).dot(forearm)/forearm.length_squared)
                    a=wrist+forearm*u
                    sep=pts[i]-a
                    radius=.03+.021*min(1,u*1.45)
                    if sep.length<radius:
                        push=V((.45,1,0)).normalized()
                        off=sep.dot(push)
                        pts[i]=a+sep+push*(sqrt(radius*radius-sep.length_squared+off*off)-off)
                for i in range(len(pts)-1,0,-1):
                    e=pts[i]-pts[i-1]
                    e-=e.normalized()*.02115
                    pts[i]-=e*(1 if i==1 else .5)
                    if i>1:pts[i-1]+=e*.5
        for i,(p,nxt) in enumerate(zip(pts,pts[1:])):
            z=(nxt-p).normalized()
            q=orient(z)@Q(Z,radians(i*90+j*34+13+twist*.62+24*sin(i*.36+fr*.093)))
            pose('Fall.%d.%02d'%(j,i),chainlink,(p+nxt)*.5,q,col=jewels)

def first():
    # Slight down angle. The seven lights drift right, settle, then ease back.
    dx,dz,mg=track((1,0,0,629),(2,0,0,629),(5,17,2,639),(7,25,4,646),
                   (10,40,9,656),(14,47,13,667),(18,45,15,676),(24,42,23,680),(27,38,25,676),(33,31,24,669))
    camera(0,1380+(mg-629)*.8,mg,-11.5,-dx/408,1.387+dz/443)
    hx,hy,sx,sy,yaw,dip,lean=track(
        (1,43,127,58,218,29,11,-5),(2,43,127,58,218,29,11,-5),
        (4,55,121,69,215,29,9,-4),(6,74,118,85,218,27,8,-4),(7,74,118,85,218,27,8,-4),
        (9,91,119,101,222,25,7,-3),(11,110,118,118,225,23,5,-3),(12,110,118,118,225,23,5,-3),
        (14,120,115,128,226,20,3,-4),(16,126,113,135,228,19,1,-4),
        (18,128,114,138,231,18,.4,-4),(21,131,120,139,238,18,2,-3),
        (24,133,126,140,243,17,3,-3),(26,133,129,139,245,16,5,-4),
        (30,119,127,127,241,19,5,-5),(31,119,127,127,241,19,5,-5),
        (33,115,125,123,237,22,4,-5))
    h=P(hx,hy-5,-.047)
    p=P(sx,sy+9,0)
    body(0,h,p,(yaw,dip,lean),(10,7,lean*.5))
    relaxed(-1)
    wx,wy,dep=track((1,226,365,-.397),(6,228,371,-.346),(12,258,393,-.353),
                    (20,278,406,-.344),(24,267,398,-.341),(28,236,399,-.339),(33,223,394,-.341))
    arm(1,P(wx+2-ease(23,32,fr)*12,wy+2-ease(23,32,fr)*9,dep-.024),V((.51,-.83,.04)),V((.1,.4,.9)),(.44,.55,.66,.72),V((.7,.12,-1)))
    bx,by,tx,ty=track((1,288,181,322,409),(3,292,184,323,412),(6,316,189,347,423),
                      (11,344,193,367,439),(17,362,193,384,450),(23,352,193,376,441),
                      (27,329,195,356,432),(30,305,192,334,421),(33,299,190,328,415))
    body(1,P(bx,by+19,-.615),P(tx+38,ty-10,-.674),(-154,1,7),(-149,5,2))
    folded(-1);folded(1);pendant()
def second():
    # The reverse angle tightens and slows as the younger woman tilts her head.
    mg,dx,dz=track((34,684,0,0),(39,715,4,-2),(44,751,13,-6),(48,777,16,-8),
                   (54,806,19,-15),(60,817,20,-18),(67,825,20,-21))
    camera(1,1255+ .38*(mg-684),mg,-10,-dx/580,1.421+dz/663+.021*(mg-684)/140)
    hx,hy,sx,sy,yaw,pitch,roll=track(
        (34,155,171,145,282,-15,-3,10),(36,154,174,145,284,-16,-2,10.5),
        (39,154,177,146,291,-17,1,11.5),(42,159,178,153,294,-17,2,10),
        (45,162,180,158,297,-18,2,9),(48,164,181,161,299,-19,1,9),
        (50,165,180,164,299,-20,1.8,8),(54,169,177,168,298,-19,1,8),
        (58,170,174,169,298,-18,0,7),(61,170,173,169,298,-17,-.8,7),
        (65,169,172,169,299,-18,-.5,7),(67,167,171,168,298,-20,-1,7))
    body(1,P(hx,hy,-.043),P(sx-6,sy+12,0),(yaw,pitch,roll),(-5,4,2))
    folded(-1);folded(1);pendant()
    bx,by,tx=track((34,-12,177,-73),(39,-29,175,-86),(42,-33,173,-89),
                   (51,-25,163,-86),(55,-24,158,-85),(62,-27,158,-90),(67,-32,157,-94))
    body(0,P(bx,by,-.512),P(tx,382,-.565),(145,9,-3),(147,5,-4))
    relaxed(1);relaxed(-1)
def third():
    # Profile pair. A short move right across the casement follows the
    # inward lean. At the end the nearer speaker turns back to her listener.
    mag,dx,dy=track((68,746,0,0),(75,765,8,6),(82,787,16,8),(87,805,13,6),
                    (89,812,7,5),(92,822,-13,6),(97,833,-34,10),(102,840,-42,12),
                    (112,847,-49,12),(119,851,-55,9),(127,864,-66,2),(138,867,-78,-1))
    camera(2,1525+(mag-746)*.58,mag,-4,-dx/475,1.429+dy/573)
    hx,hy,sx,sy,yaw,dip=track(
        (68,29,131,31,243,51,5),(72,34,134,36,246,52,5),(76,43,138,45,250,55,6),
        (81,53,141,52,253,57,7),(85,58,144,55,256,59,7),(88,57,145,50,259,61,6),
        (90,46,145,41,261,62,6),(94,31,146,26,263,61,6),(98,22,148,15,266,61,6),
        (102,18,149,13,268,61,6),(109,18,150,12,270,61,6),(113,17,150,9,270,63,6),
        (117,15,146,6,268,65,5),(121,7,142,-2,266,65,5),(127,-7,139,-16,265,65,4),
        (133,-19,135,-26,262,66,4),(138,-26,134,-31,261,66,4))
    body(0,P(hx-2,hy-12,-.04),P(sx-4,sy+16,0),(yaw,dip,-2),(21,4,1))
    relaxed(-1)
    wx,wy=track((68,169,404),(71,164,401),(75,164,399),(82,173,403),(88,166,411),
                (92,149,413),(97,131,421),(103,124,422),(112,116,427),(117,122,425),
                (122,114,425),(128,106,424),(138,94,425))
    arm(1,P(wx+3,wy+2,-.164),V((-.16,-.92,.29)),V((.98,-.17,.29)),(1.15,1.2,1.26,1.3),V((-.06,.16,-1)))
    hx,hy,sx,sy,yaw,pitch,bank=track(
        (68,225,169,275,292,-85,4,-9),(71,221,170,274,297,-84,4,-10),
        (74,216,174,273,301,-82,3,-10),(77,220,178,273,305,-76,2,-9),
        (81,230,178,277,307,-66,-1,-7),(85,236,175,280,311,-58,-4,-6),
        (88,234,171,284,312,-55,-6,-5),(90,227,171,277,314,-53,-6,-4),
        (94,208,171,257,315,-53,-5,-5),(98,194,174,244,317,-52,-4,-6),
        (102,188,176,237,317,-50,-3,-7),(106,186,177,236,318,-49,-3,-7),
        (110,187,179,236,319,-49,-3,-7),(114,193,181,238,319,-55,-3,-6),
        (118,197,181,239,318,-60,-2,-5),(121,198,177,239,317,-64,-2,-5),
        (126,196,172,239,315,-67,-3,-5),(132,190,169,234,311,-68,-4,-5),
        (138,184,168,228,309,-68,-4,-5))
    body(1,P(hx+3,hy-5,-.207),P(sx-19,sy+14,-.147),(yaw,pitch,bank),(-65,13,-5))
    folded(-1);folded(1);pendant()

def fourth():
    # The right hand carries the links. The far arm reaches over the
    # recipient. Release is completely masked by her near shoulder.
    mg,f,cx,cz=track((139,557,835,0,1.364),(145,560,835,0,1.364),(151,579,838,.001,1.366),
        (157,608,844,.003,1.368),(164,622,848,.006,1.365),(172,630,850,.009,1.365),
        (179,643,869,.013,1.367),(189,677,916,.016,1.385),(195,698,936,.012,1.393),(204,709,947,.001,1.399))
    camera(3,f,mg,-1.8,cx,cz)
    hx,hy,sx,sy,yaw,pitch,bank,twist=track(
        (139,85,109,91,211,-10,-9,-4,7),(141,84,109,91,211,-8,-9,-4,7),
        (143,86,110,93,211,12,-5,-2,10),(144,86,110,93,211,12,-5,-2,10),
        (145,89,110,95,213,22,-3,-1,14),(147,97,111,98,215,32,-1,0,20),
        (149,101,111,96,217,35,-1,1,26),(151,107,111,93,220,36,1,2,31),
        (154,112,111,99,222,36,2,3,33),(157,117,110,106,223,35,4,4,34),
        (159,120,107,110,222,33,6,4,33),(163,120,104,110,221,31,8,4,32),
        (166,118,104,108,220,29,9,3,30),(169,116,105,105,220,28,10,2,28),
        (172,115,106,103,221,27,10,1,24),(175,110,106,100,222,26,10,0,20),
        (178,105,105,94,224,26,6,-1,17),(181,99,103,88,226,26,1,-1,15),
        (185,90,105,79,229,27,-1,-1,15),(189,85,108,75,232,28,0,-2,15),
        (192,84,110,75,234,28,1,-2,16),(197,87,113,78,237,27,3,-2,17),(204,96,115,89,241,27,3,-2,17))
    body(0,P(hx,hy-3,-.05),P(sx,sy+6,0),(yaw,pitch,bank),(twist,4,bank*.32))
    lx,ly,ld=track((139,194,386,-.055),(141,196,369,-.07),(145,226,295,-.097),
        (147,246,237,-.115),(150,258,244,-.129),(155,269,275,-.148),(163,292,285,-.142),
        (166,288,290,-.133),(171,258,317,-.12),(175,239,393,-.084),
        (181,214,488,-.038),(189,203,551,-.042),(204,220,569,-.045))
    k=ease(139,146,fr)*(1-ease(166,180,fr))
    lw=P(lx,ly,ld)
    rest=socket(1)+R*.027+F*.078-U*.506
    weight=ease(137,145,fr)*(1-ease(173,183,fr))
    arm(1,mix(rest,lw,weight),mix(-Z,V((.87,-.23,.32)),k),V((1,.12,-k)),.44,
        mix(R*.3-F,V((.62,.11,-1)),weight))
    x,y,dep,az,flex=track(
        (139,51,43,-.425,17,.42),(141,46,42,-.428,18,.48),(142,41,34,-.436,18,.56),
        (143,37,32,-.438,17,.67),(144,37,32,-.438,17,.67),(145,38,44,-.447,15,.86),
        (146,73,106,-.434,24,.94),(147,101,131,-.423,29,1.05),(148,101,131,-.423,29,1.05),
        (149,145,164,-.389,36,1.05),(150,192,194,-.346,45,1.05),
        (151,223,211,-.321,47,1.04),(152,223,211,-.321,47,1.04),(153,245,218,-.318,49,1.04),
        (154,262,223,-.318,52,1.02),(156,268,226,-.322,56,1.02),
        (159,286,239,-.349,60,1.01),(163,296,253,-.365,62,.88),(165,293,260,-.371,64,.62),
        (167,282,264,-.372,65,.32),(172,267,284,-.375,68,.31),
        (177,261,286,-.377,71,.38),(185,269,293,-.378,83,.37),
        (191,274,303,-.377,82,.33),(204,288,318,-.373,80,.31))
    center=P(x+17*ease(153,164,fr),y,dep)
    direction=V((sin(radians(az)),.41-.52*ease(139,150,fr),cos(radians(az))))
    outer=V((-.23,-1,.18))
    w=holding(-1,center,direction,outer,.055)-Z*(.048-.019*ease(142,149,fr))
    if fr>=165:
        xx,yy,dd,az=track((165,242,283,-.405,64),(166,225,289,-.418,65),(167,211,292,-.415,63),
                          (168,211,292,-.415,63),(169,192,296,-.4,63),(170,152,317,-.355,60),
                          (171,139,338,-.319,60),(172,139,338,-.319,60),(173,117,364,-.28,70),
                          (174,91,409,-.247,88),(175,72,449,-.211,107),(176,72,449,-.211,107),
                          (177,53,485,-.193,126),(179,29,518,-.169,145),(185,2,556,-.14,170),
                          (191,-7,568,-.142,171),(204,1,587,-.148,171))
        w=mix(w,P(xx+15*(1-ease(165,168,fr))-17*ease(166,171,fr)*(1-ease(174,178,fr)),yy,dd),ease(164,166,fr))
        direction=V((sin(radians(az)),.18-.31*ease(171,181,fr),cos(radians(az))))
        outer=mix(outer,V((-1,-.3,-.04)),ease(174,187,fr))
    flex+=.36*ease(164,170,fr)
    curls=(flex*.92,flex,flex*1.07,flex*.92)
    w=mix(w,socket(-1)-R*.035+F*.09-U*.505,ease(177,187,fr))
    arm(-1,w,direction,outer,curls,mix(V((-.79+ease(145,152,fr)*1.22,-.27,-1)),V((-.91,.76,-.54)),ease(164,175,fr)),.038*(1-ease(141,146,fr)))
    sw1,sw2,sw3,fan,tilt=track((139,10,1,0,9,7),(141,8,2,1,9,4),(143,7,2,2,9,9),(144,7,2,2,9,9),
        (145,-5,4,1,6,13),(146,-10,4,2,4,15),(147,-29,2,1,3,15),(148,-29,2,1,3,15),
        (149,-27,-12,-3,2,15),(150,-25,-28,-15,1,10),(151,-10,-19,-21,2,7),(152,-10,-19,-21,2,7),
        (153,-5,-14,-16,3,4),(155,4,-6,-11,4,-5),(158,9,4,-3,3,-14),(162,2,5,6,3,-15),
        (168,-4,-4,-1,3,-13),(174,-.3,1,3,3,-11),(184,0,0,-2,2,-9),(204,0,0,1,2,-8))
    chain(center,tilt,(sw1,sw2,sw3),fan,15+ease(144,155,fr)*38)
    bhx,bhy,bsx,bsy,rotB,nod=track((139,334,137,322,265,-104,3),(148,334,137,322,265,-106,4),
        (152,336,139,325,262,-108,8),(155,348,147,331,262,-113,16),(160,373,155,352,275,-119,28),
        (165,393,155,367,290,-124,32),(171,387,153,358,291,-126,35),
        (180,378,157,352,295,-127,35),(191,393,163,366,304,-128,35),(204,404,171,379,315,-128,35))
    body(1,P(bhx-10,bhy-13*ease(149,159,fr),-.454),P(bsx+12+19*ease(152,166,fr),bsy+14*ease(150,160,fr),-.484),(rotB,nod,1),(-129,6,1))
    pendant()
    for side in (-1,1):
        approach=ease(149 if side==-1 else 151,157 if side==-1 else 159,fr)
        co=chest+F*.151-U*.168+R*side*.038
        d0=-side*R*.71+U*.67
        d1=-side*R*(.62 if side<0 else .42)+U*.89
        o1=F*(1 if side<0 else .27)+side*R*.76
        w1=holding(side,center,d1,o1,.05)
        arm(side,mix(co,w1,approach),mix(d0,d1,approach),o1,.31+.61*ease(152,161,fr),R*side*.49-U)
def fifth():
    # Reverse: retain the initial overlap, then uncover the grasp as the
    # listener recoils. The eye line comes up during frames 213–219.
    mg,dx,dz=track((205,692,0,0),(211,696,-1,0),(216,714,3,-2),(221,733,9,-5),
                   (225,747,12,-3),(231,755,10,1),(240,761,11,3))
    camera(4,1298+(mg-692)*.7,mg,-6.5,-dx/571,1.361+dz/602)
    hx,hy,sx,sy,yaw,nod,bank=track(
        (205,163,137,166,254,-13,40,-4),(210,160,138,163,256,-13,41,-4),
        (212,159,138,162,256,-14,41,-4),(213,158,137,162,255,-15,35,-5),
        (214,157,134,162,254,-18,24,-6),(215,157,132,161,254,-20,19,-6),
        (216,157,132,161,254,-20,19,-6),(217,158,131,162,253,-20,12,-5),
        (218,161,129,164,253,-20,4,-4),(219,165,127,166,253,-19,1,-4),
        (222,168,125,169,253,-18,0,-4),(225,169,125,170,254,-18,-.5,-3),
        (229,167,125,167,256,-19,-1,-3),(234,163,126,163,259,-20,-1,-4),
        (240,164,128,164,261,-20,-1,-4))
    body(1,P(hx,hy-3,-.047-.04*nod/40),P(sx,sy+6,0),(yaw,nod,bank),(-9,5,3))
    pendant()
    px,py,d=track((205,113,292,-.194),(210,108,294,-.191),(212,109,292,-.191),
                  (213,115,286,-.188),(214,126,276,-.174),(215,130,272,-.17),
                  (216,130,272,-.17),(218,136,261,-.161),(220,139,257,-.158),
                  (223,144,256,-.158),(226,146,258,-.16),(232,141,264,-.16),(240,139,270,-.16))
    c=P(px,py,d)
    chain(c,-10,(0,-2,3),3,6)
    for side in (-1,1):
        dr=V((.86,.07,.53)) if side<0 else V((-.29,-.09,1.))
        o=V((-.24,-1,.15)) if side<0 else V((.98,-.24,.1))
        amount=ease(209,217,fr)
        w=holding(side,c,dr,o,.047 if side<0 else .035)
        if side>0:w+=V((-.01,.017,-.023))
        if side<0:w+=V((.002,-.009,-.018))
        arm(side,w,dr,o,(.86,.95,1,1.04) if side>0 else (.65+.15*amount,.8,.85,.88),V((side*.48,.05,-1)))
    ax,ay,tx,ty,turn=track((205,-5,92,-37,345,148),(207,4,94,-27,346,147),
        (211,9,99,-19,350,146),(214,6,96,-30,349,147),(216,1,94,-44,353,149),
        (219,-12,92,-66,351,151),(222,-17,92,-78,352,151),(226,-23,94,-86,358,151),
        (232,-29,96,-92,362,152),(240,-25,99,-90,367,151))
    body(0,P(ax,ay,-.592),P(tx+4,ty-18,-.649),(turn,9,-6),(146,5,-2))
    relaxed(-1);relaxed(1)

for i,(name,cut) in enumerate(zip(('Question','Answer','Aside','Handover','Recognition'),(1,34,68,139,205))):
    scene.timeline_markers.new('%02d   %s'%(i+1,name),frame=cut)
for fr in range(1,241):
    if fr<=33:first()
    elif fr<=67:second()
    elif fr<=138:third()
    elif fr<=204:fourth()
    else:fifth()
for obj,records in mov.values():
    bake(obj,records,[('location',3),('rotation_quaternion',4),('scale',3)])
    if records[0][0]>1:
        for ff,hidden in [(1,True),(records[0][0]-1,True),(records[0][0],False)]:
            obj.hide_render=hidden
            obj.hide_viewport=hidden
            obj.keyframe_insert('hide_render',frame=ff)
            obj.keyframe_insert('hide_viewport',frame=ff)
bake(camdata,camkeys,[('lens',1)])
scene.frame_set(1)
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        space=area.spaces.active
        space.region_3d.view_perspective='CAMERA'
        space.overlay.show_overlays=False
        space.shading.type='SOLID'
        space.shading.color_type='MATERIAL'
        space.shading.light='STUDIO'
        space.shading.studio_light='paint.sl'
        space.shading.show_specular_highlight=False
(OUT/'caption_v3.json').write_text(json.dumps(TIER_CAPTION_V3,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'scene.blend'))
bpy.ops.render.render(animation=True)
