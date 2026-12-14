"""CASE 06  |  Living room and kitchen
Five perspective setups. Units within a setup are the projection of millimetres
at the action plane. Each setup's parent converts these into Blender metres.
Motion is baked at 24 Hz, including the camera's two-axis re-framing.
"""
from pathlib import Path
from math import sin, cos, pi, atan, radians as rad
import random
import bpy
from mathutils import Vector as V, Matrix, Quaternion as Q

REPRESENTATION = "G2"
TIER_CAPTION_V3 = {
  "tier": "L2",
  "caption_v3": {
    "overview": "暖色调的真人室内情景喜剧，客厅与开放式厨房相连，散射的暖光从上方照亮人物，皮革和金属表面有柔亮反光。两名深发年轻男子和一位金发年轻女子在公寓里交谈。木色家具、深蓝靠垫与浅绿色墙砖构成主要色块。",
    "watermark": "右下角有半透明的 CBS 眼形台标。",
    "bgm": None,
    "shots": [
      {
        "shot_index": 1,
        "start_time": 0.0,
        "end_time": 0.875,
        "description": "公寓客厅里有两名年轻男子。左侧棕红皮沙发靠右端的男子身材瘦长，深棕色短发，灰褐色印花棉T恤下露出酒红色条纹长袖，下身是棕灰格子长裤，胸前是银亮的铝箔餐盒和黑叉子。右侧米褐色单人椅上的男子留深色短发，戴黑框眼镜，深棕夹克里有橄榄绿连帽衫，裤子呈红棕色。圆形玻璃茶几上散放着杂志和餐盒。近处有木椅、折臂台灯和印有<text>XPS</text>的银黑色电脑。后墙沿线有书架、白板和三脚架望远镜。"
      },
      {
        "shot_index": 2,
        "start_time": 0.875,
        "end_time": 1.75,
        "description": "木质岛台前偏左是一位背向画面、略朝右侧的年轻女子，肤色偏暖，金色直发垂过肩头，发根较深。浅蓝绿色短袖上衣后背布满紫灰色细花纹，低腰蓝色牛仔裤带浅褐色腰牌。她手边有一张薄软的白纸巾。台面上有蓝紫色矩形餐垫、木制提篮和金属底座的白色卷纸，近处是两张红色圆凳。左后方有银色冰箱和炉灶，木柜下的黄绿色灯光映在浅绿色方砖上，右上方挂着深色锅具。"
      },
      {
        "shot_index": 3,
        "start_time": 1.75,
        "end_time": 4.75,
        "description": "米褐色扶手椅中央的年轻男子留着蓬松的深棕短发，戴黑色方框眼镜，眉头微皱，神情有些急切。棕色夹克的缝线很明显，领口露出绿色帽衫和暗红色圆领衫。右侧靠背前是带浅色圆扣的藏蓝抱枕。左边缘可见另一名男子的手、黑色餐叉和银色铝箔餐盒的一角。后方是浅色门框和木台阶。底部白字带黑边，中文在上、英文在下，内容为<text>我该说些什么吗？ 我感觉我该说些什么\nShould I say something? I feel like I should say something.</text>。"
      },
      {
        "shot_index": 4,
        "start_time": 4.75,
        "end_time": 6.958333333333333,
        "description": "左侧皮沙发上的瘦高男子短发微卷，灰褐色T恤有彩色图案，胸前是银色餐盒和黑叉子。右侧近处是黑框眼镜男子的侧脸、棕色夹克和绿色衣帽。靠背上是深紫蓝色织物。底部中英文白字有<text>我该说些什么吗？ 我感觉我该说些什么\nShould I say something? I feel like I should say something.</text>、<text>你？ 算了 你只会越帮越忙\nYou? no,you'll only make it worse.</text>、<text>你们想知道最悲哀的是什么吗\nYou want to know the most pathetic part?</text>。"
      },
      {
        "shot_index": 5,
        "start_time": 6.958333333333333,
        "end_time": 10.0,
        "description": "岛台前中央的年轻女子有金色斜刘海和及肩直发，戴细圆环耳饰，眼眶微红，神情委屈。浅蓝绿色短袖上衣的V形领口有扭结，紫色花藤沿画面左侧衣身延伸。她身侧有一张揉皱的白纸巾。后方木质台面上是白色卷纸和蓝紫餐垫，左后方有弧形水龙头和吊锅，右边有白板和银灰色微波炉。下方双语字幕为<text>你们想知道最悲哀的是什么吗\nYou want to know the most pathetic part?</text>、<text>即使我已经恨透了他的谎言 他的不忠\nEven though I hate his lying,cheating guts...</text>。"
      }
    ]
  },
  "reference_role": "白模参考视频 V1 严格用于还原人物肢体动作与关节姿态、手脚接触时机、相对位置、动作时序和镜头运动。人物相貌、服装、道具与环境的真实外观、材质、光照和画面质感以文字描述为准，呈现符合文字描述画风、色彩与材质细节的目标画面。禁止复制白模的灰白色外观、简化几何形状、材质、照明和渲染风格。",
  "audit": {
    "tier": "L2",
    "proxy_verified": True,
    "omitted_conflicts": [
      "厨房后排的咖啡机、细小调料瓶和客厅桌上的零碎杂物未逐件复原。",
      "铝箔盒内的食物、纸巾褶皱和前景桌面摆件只保留大致轮廓，白板上模糊的算式未逐字复原。"
    ],
    "subjects": [
      {
        "anchor": "开场画面偏左、棕红色长沙发靠右扶手处，胸前有银色餐盒的男子",
        "appearance": "肤色偏白，身材瘦高，深棕色微卷短发，灰褐印花棉T恤叠穿酒红条纹长袖，灰棕格纹长裤。"
      },
      {
        "anchor": "开场画面右侧、藏蓝抱枕前的米褐色单人椅上的男子",
        "appearance": "深色短发向后梳，黑色方框眼镜，棕色夹克、绿色连帽衫、暗红色内搭和红棕长裤。"
      },
      {
        "anchor": "厨房木质岛台前偏左、金属卷纸架左边的女子",
        "appearance": "金色中长直发、斜刘海和细环形耳饰，浅蓝绿色扭结短袖上衣带紫色花纹，低腰蓝色牛仔裤。"
      }
    ]
  }
}

out = Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.name = 'Apartment | 24 fps'
r = sc.render
r.engine = 'BLENDER_WORKBENCH'
r.resolution_x, r.resolution_y, r.resolution_percentage = 1024, 576, 100
r.fps = 24
r.fps_base = 1.0
sc.frame_start, sc.frame_end = 1, 240
r.threads_mode = 'FIXED'
r.threads = 3
r.image_settings.media_type = 'VIDEO'
r.ffmpeg.format, r.ffmpeg.codec = 'MPEG4', 'H264'
r.ffmpeg.constant_rate_factor = 'MEDIUM'
r.ffmpeg.audio_codec = 'NONE'
r.filepath = str(out / 'L2.mp4')
r.use_file_extension = True
sc.display.render_aa = 'FXAA'
sh = sc.display.shading
sh.light = 'STUDIO'
sh.studio_light = 'paint.sl'
sh.color_type = 'MATERIAL'
sh.show_specular_highlight = False
sh.show_cavity = True
sh.cavity_type = 'BOTH'
sh.curvature_ridge_factor = .45
sh.curvature_valley_factor = .75
sh.cavity_ridge_factor = .42
sh.cavity_valley_factor = .8
sc.display.matcap_ssao_distance = .085
sc.display.matcap_ssao_samples = 48
sh.show_shadows = False
sc.view_settings.view_transform = 'Standard'
sc.world = bpy.data.worlds.new("Warm light")
sc.world.color = (.65, .68, .70)
sc.render.film_transparent = False
sc.tool_settings.use_keyframe_insert_auto = False
bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'

X, Y, Z = V((1,0,0)), V((0,1,0)), V((0,0,1))
I = Q()
def rx(a): return Q(X, rad(a))
def ry(a): return Q(Y, rad(a))
def rz(a): return Q(Z, rad(a))
def basis(x,y,z): return Matrix((x,y,z)).transposed().to_quaternion()
def axis(v,guide=X):
    z=v.normalized()
    if abs(z.dot(guide.normalized())) > .996: guide=Y
    y=z.cross(guide).normalized()
    return basis(y.cross(z),y,z)
def K(f, keys):
    """Cubic interpolation, hold the first and last samples outside the track."""
    if f<=keys[0][0]: return keys[0][1:]
    if f>=keys[-1][0]: return keys[-1][1:]
    i=next(i for i,k in enumerate(keys) if k[0]>f)-1
    a,b,c,d=keys[max(i-1,0)],keys[i],keys[i+1],keys[min(i+2,len(keys)-1)]
    h=c[0]-b[0]
    t=(f-b[0])/h
    m=t*t*(3-2*t)
    return tuple(b[j]*(1-m)+c[j]*m+t*(1-t)*h*((1-t)*(c[j]-a[j])/(c[0]-a[0])-t*(d[j]-b[j])/(d[0]-b[0])) for j in range(1,len(b)))

def material(name, rgb):
    m=bpy.data.materials.new(name)
    m.diffuse_color=tuple((i/255)**2.2 for i in bytes.fromhex(rgb))+(1,)
    m.roughness=1
    return m
chalk=material("Chalk","f7f6ed")
cream=material("Linen","e2dcd0")
wall=material("Plaster","d8d6d1")
ash=material("Ash","c4b7a3")
oak=material("Maple","baa48c")
wood=material("Teak","998576")
leather=material("Leather","aa9188")
edge=material("Seams","8e786e")
linen=material("Upholstery","cdbdb1")
navy=material("Indigo","73839b")
soft=material("Slate blue","a0adbd")
alum=material("Aluminium","c6cfd1")
steel=material("Steel","859398")
graph=material("Graphite","505c68")
dark=material("Ink","3d4751")
tile=material("Tile","b1c6bf")
clay=material("Brick","b67d69")
amber=material("Resident A | honey","e3ac63")
blue=material("Resident B | dusk","7595d1")
jade=material("Guest | sea green","54bcae")
facets={amber:material("A | front","ffda93"),blue:material("B | front","b6d5fe"),jade:material("C | front","a1e3cf")}
rng=random.Random(155)
objects={}
cache={}
frame=None
def new(name, data=None, parent=None):
    obj=bpy.data.objects.new(name,data)
    collection.objects.link(obj)
    obj.parent=parent
    obj.rotation_mode='QUATERNION'
    return obj

def setup(idx, title, start, end, focal, scale, down, moves):
    global S,root,collection,F,cam,cp,base,camera_shift,frame,objects,cut
    frame=None
    objects={}
    cut=(start,end)
    S,F=scale,focal
    collection=bpy.data.collections.new('%02d  %s'%(idx,title))
    sc.collection.children.link(collection)
    root=new('Stage %02d'%idx)
    root.location=(idx*32,0,0)
    root.scale=(.001/S,)*3
    camera_data=bpy.data.cameras.new(title)
    camera_data.sensor_fit='HORIZONTAL'
    camera_data.sensor_width=36
    camera_data.lens=36*F/1024
    camera_data.clip_start=.025
    camera_data.clip_end=25
    cam=new('Camera %02d | '%idx+title,camera_data,root)
    cp=rx(-down) @ V((0,-F,0))
    base=rx(90-down)
    cam.location=cp
    camera_shift=moves
    marker=sc.timeline_markers.new('%02d %s'%(idx,title),frame=start)
    marker.camera=cam
    if idx==1: sc.camera=cam
    camera(start,False)
def camera(f,animate=True):
    global frame,view
    dx,dy=K(f,camera_shift)
    view=base @ Q(Y,atan(dx/F)) @ Q(X,atan(dy/F))
    if animate:
        frame=f
        cam.rotation_quaternion=view
        cam.keyframe_insert('rotation_quaternion',frame=f)
def P(x,y,d=0):
    # Cast through a point in the current gate onto a plane of known set depth.
    v=view@V((x-512,288-y,-F))
    return cp+v*((d-cp.y)/v.y)
def at(x,y,d=0):
    return cp+(base@V((x-512,288-y,-F)))*((d-cp.y)/(base@V((x-512,288-y,-F))).y)
def ground(x,y,z):
    v=base@V((x-512,288-y,-F))
    return cp+v*((z-cp.z)/v.z)
def depth(d): return (d-cp.y)/(-cp.y)
def pose(o,p,q=I,size=(1,1,1)):
    o.location=p
    o.rotation_quaternion=q
    o.scale=size
    if frame is not None:
        for path in ('location','rotation_quaternion','scale'):
            o.keyframe_insert(data_path=path, frame=frame)
    return o

def geometry(name,verts,faces,smooth=True):
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    mesh.update()
    if smooth:
        for poly in mesh.polygons: poly.use_smooth=True
    return mesh
def rings(name,rows,cap=True):
    n=len(rows[0])
    m=(len(rows)-1)*n
    faces=[(k+i,k+(i+1)%n,k+n+(i+1)%n,k+n+i) for k in range(0,m,n) for i in range(n)]
    if cap: faces += [tuple(reversed(range(n))), tuple(range(m,m+n))]
    mesh=geometry(name,[tuple(p) for row in rows for p in row],faces)
    if cap:
        for i in (-1,-2): mesh.polygons[i].use_smooth=False
    return mesh
def circle(n): return [(cos(i*2*pi/n),sin(i*2*pi/n)) for i in range(n)]
def profile(name,shape,n=24):
    return rings(name,[[(a*x,b*y+(o[0] if o else 0),z) for x,y in circle(n)] for z,a,b,*o in shape])
def unit(name,mat,kind,builder,bevel=0):
    if frame is not None and name in objects:
        return objects[name]
    key=kind,mat
    if key not in cache:
        me=builder()
        me.materials.append(mat)
        cache[key]=me
    obj=new(name,cache[key],root)
    if bevel:
        mod=obj.modifiers.new("Rounded edge",'BEVEL')
        mod.width=bevel
        mod.segments=4 if bevel>=4 else 2
        mod.harden_normals=True
        mod=obj.modifiers.new("Broad planes",'WEIGHTED_NORMAL')
        mod.keep_sharp=True
    if frame is not None: objects[name]=obj
    return obj
def box(name,p,size,m,b=0,q=I):
    def mk():
        a,h,c=(v/2 for v in size)
        return geometry("Solid",[(x,y,z) for z in (-c,c) for x,y in [(-a,-h),(a,-h),(a,h),(-a,h)]],
            [(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],False)
    o=unit(name,m,('box',tuple(size)),mk,min(b,min(size)*.49))
    return pose(o,p,q)
def ell(name,p,radii,m,q=I):
    def mk():
        return profile('Ellipsoid',[(sin(i*pi/20),cos(i*pi/20),cos(i*pi/20)) for i in range(-10,11)])
    return pose(unit(name,m,'sphere',mk),p,q,radii)
def tube(name,a,b,radius,m,r2=None,n=24):
    if r2 is None: r2=radius
    k=r2/radius
    v=b-a
    def mk(): return profile('Rod',[(0,1,1),(1,k,k)],n)
    return pose(unit(name,m,('rod',round(k,4),n),mk),a,axis(v),(radius,radius,v.length))
def disk(name,p,radius,height,m,q=I):
    d=q@Z*height/2
    return tube(name,p-d,p+d,radius,m,n=56)
def path(name,points,radius,m,loop=False):
    cu=bpy.data.curves.new(name,'CURVE')
    cu.dimensions='3D'
    cu.bevel_depth=radius
    cu.bevel_resolution=2
    cu.use_fill_caps=True
    sp=cu.splines.new('POLY')
    sp.points.add(len(points)-1)
    sp.points.foreach_set('co',[a for pt in points for a in (*pt,1)])
    sp.use_cyclic_u=loop
    cu.materials.append(m)
    return new(name,cu,root)
def block(name,x,y,w,h,d,t,m,b=0,q=I):
    k=depth(d)
    return box(name,at(x,y,d),(w*k,t*k,h*k),m,b*k,q)
def polybox(name,corners,thickness,m):
    n=len(corners)
    verts=[tuple(v-Z*h) for h in (thickness,0) for v in corners]
    faces=[tuple(reversed(range(n))),tuple(range(n,2*n))]+[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)]
    mesh=geometry(name,verts,faces,False)
    mesh.materials.append(m)
    return new(name,mesh,root)
def panel(name,xy,z,t,m):
    pts=[ground(x,y,z) for x,y in xy]
    polybox(name,pts,t,m)
    return pts

# Segmented anatomy. Local +Z runs from the proximal to distal joint.
# The end of the skull is closed with a single planar ellipse.
def skull(tag,h,q,s,m):
    def mk():
        rows=[]
        for i in range(26):
            t=-1.055+ i*(pi/2+1.055)/25
            ring=[]
            for u,v in circle(40):
                z=v*cos(t)
                taper=1-.155*max(0,z)-.05*z
                ring.append((u*cos(t)*taper,sin(t),-z-.035*sin(t)))
            # Viewed from the forehead, the first loop faces outward.
            rows.append(ring)
        me=rings('Cranium',rows)
        return me
    ob=unit(tag+'.head',m,'head',mk)
    if len(ob.data.materials)==1:
        ob.data.materials.append(facets[m])
        ob.data.polygons[-2].material_index=1
    pose(ob,h,q,(84*s,111*s,119*s))

seg_shapes={
 'upper_arm': [(-.09,.12),(-.06,.69),(.01,1.05),(.13,1.1),(.30,.98),(.50,.93),(.72,.83),(.94,.70),(1.05,.51),(1.085,.1)],
 'forearm': [(-.07,.10),(-.03,.69),(.06,.99),(.21,1),(.37,.96),(.75,.69),(.97,.572),(1.04,.38),(1.062,.15)],
 'thigh': [(-.11,.1),(-.05,.75),(.04,1),(.25,1.02),(.58,.86),(.88,.65),(1.01,.61),(1.09,.29),(1.10,.1)],
 'calf': [(-.08,.12),(-.05,.64),(.06,.83),(.26,1),(.43,.92),(.72,.6),(.96,.46),(1.045,.33),(1.06,.07)],
 'finger': [(-.22,.1),(-.15,.77),(.06,1),(.82,.93),(1.05,.83),(1.18,.45),(1.19,.1)],
 'neck': [(-.25,.5),(0,1.17),(.58,.84),(1,.91),(1.2,.4)]
}
def seg(name,part,a,b,w,m,flat=1):
    def mk(): return profile(part,[(z,r,r) for z,r in seg_shapes[part]],12 if part=='finger' else 28)
    v=b-a
    pose(unit(name,m,part,mk),a,axis(v),(w,w*flat,v.length))

def body(tag,m,s,hip,right,left,h,angles,twist=0):
    # Signed yaw relative to the lens, chin-down angle, lateral flexion.
    yaw,bow,side=angles
    q=rz(yaw) @ rx(bow) @ ry(side)
    shoulder=(right+left)*.5
    spine=shoulder-hip
    trunk=axis(spine,left-right)
    fem=m==jade
    taper=.89 if fem else 1
    base=hip+spine*.27
    mid=hip+spine*.38
    bq=rz(twist)
    pelvis=[(-.93,.28,.54),(-.77,.73,.83),(-.39,.96,.99),(0,1,1),(.43,.94,.95),(.84,.79,.87),(1,.70,.75)]
    ob=unit(tag+'.pelvis',m,'pelvis',lambda:profile('Hip',pelvis,32))
    pose(ob,hip,bq,(158*s,115*s,110*s))
    ob=unit(tag+'.waist',m,'lumbar',lambda:profile('Abdomen',[(-.08,.72,.8),(.09,.96,.95),(.46,.94,.93),(.85,1,1),(1.16,.91,.91)]))
    pose(ob,hip+spine*.08,trunk,(130*taper*s,99*taper*s,spine.length*.38))
    chest=[(-.12,.46,.53),(-.07,.70,.72),(.03,.82,.85),(.26,.925,.937),(.58,1,1),(.84,1,.94),(.975,.93,.80),(1.10,.715,.64),(1.18,.37,.45),(1.20,.25,.3)]
    ob=unit(tag+'.rib_cage',m,'thorax',lambda:profile('Thorax',chest,40))
    pose(ob,mid,trunk,((left-right).length*.478,117*taper*s,(shoulder-mid).length))
    seg(tag+'.neck','neck',shoulder+spine.normalized()*s*16,h-(q@Z)*61*s,s*58*taper,m)
    skull(tag,h,q,s*(.95 if fem else 1),m)
    for label,p in zip(('R','L'),(right,left)):
        ell(tag+'.'+label+'.socket',p,(54*taper*s,57*taper*s,51*taper*s),m,trunk)
    return q

def arm(tag,shoulder,elbow,wrist,m,s):
    w=s*(.85 if m==jade else 1)
    seg(tag+'.upper_arm','upper_arm',shoulder,elbow,w*51,m,1.06)
    ell(tag+'.elbow',elbow,(37*w,)*3,m)
    seg(tag+'.forearm','forearm',elbow,wrist,44*w,m)
    ell(tag+'.wrist',wrist,(26*w,)*3,m)
def leg(tag,hip,knee,ankle,yaw,m,s,toe=0):
    seg(tag+'.thigh','thigh',hip,knee,84*s,m)
    ell(tag+'.knee',knee,(52*s,)*3,m)
    seg(tag+'.calf','calf',knee,ankle,58*s,m)
    ell(tag+'.ankle',ankle,(28*s,)*3,m)
    footq=rz(yaw)@rx(toe)
    ell(tag+'.foot',ankle+footq@V((0,-69,-27))*s,(53*s,126*s,43*s),m,footq)
def hand(tag,p,forward,normal,lateral,curl,m,s,spread=.10,detail=True):
    # Palm plane, individual metacarpal spread and three phalanges per finger.
    s*=.94 if m==jade else 1.
    t=V(forward).normalized()
    e=V(normal).cross(t).normalized()
    n=t.cross(e)
    q=basis(e,n,t)
    ell(tag+'.palm',p,(42*s,23*s,53*s),m,q)
    a=e*lateral
    if detail:
        for i in range(4):
            u=p+(t*(36-4*abs(i-1.2))+a*(28-18.5*i))*s
            drift=spread*(1.4-i)
            k=(1,.98,1.03,1.12)[i]*curl
            for j,(l,ang) in enumerate([(32,42),(23,112),(18,164)]):
                angle=rad(ang*k+5)
                v=u+(t*cos(angle)+n*sin(angle)+a*drift).normalized()*l*s*(1,.99,.93,.79)[i]
                seg(tag+'.digit%d.%d'%(i,j),'finger',u,v,(9.45-.5*j-.28*i)*s,m)
                u=v
    else:
        ell(tag+'.knuckles',p+(57*t+16*n)*s,(36*s,16*s,32*s),m,q)
    a0=p+(a*28-t*24+n*6)*s
    a1=p+(a*(53-15*curl)+t*7+n*(13+16*curl))*s
    a2=a1+(t*(30-7*curl)+a*(11-36*curl)+n*(5+9*curl))*s
    seg(tag+'.thumb.1','finger',a0,a1,14*s,m)
    seg(tag+'.thumb.2','finger',a1,a2,11*s,m)
    return p-t*(43*s)
def reach(tag,shoulder,elbow,p,forward,normal,side,curl,m,s,spread=.10,detail=True):
    w=hand(tag,p,forward,normal,side,curl,m,s,spread,detail)
    arm(tag,shoulder,elbow,w,m,s)
def standing(tag,hip,yaw,m,s,shift=0):
    q=rz(yaw)
    for side,label in [(-1,'R'),(1,'L')]:
        a=hip+q@X*side*86*s
        k=a+q@V((side*16,-25,-425))*s
        b=k+q@V((side*30-shift,32,-403))*s
        leg(tag+'.'+label,a,k,b,yaw+side*9,m,s)
def seated(tag,hip,yaw,m,s):
    q=rz(yaw)
    for side,label in [(-1,'R'),(1,'L')]:
        a=hip+q@X*side*92*s
        k=a+q@V((side*28,-417,17))*s
        b=k+q@V((side*10,-48,-411))*s
        leg(tag+'.'+label,a,k,b,yaw+side*8,m,s)

# Props are anchored to the palms. The dish has an open lip, four fluted walls
# and a recessed bed. Fork coordinates refer to the tip of its centre tines.
def rectangle(a,b,r):
    return [(i*(a-r)+r*cos((j+k/6)*pi/2),l*(b-r)+r*sin((j+k/6)*pi/2)) for j,(i,l) in enumerate([(1,1),(-1,1),(-1,-1),(1,-1)]) for k in range(7)]
def tray(tag,p,s,q):
    def mk():
        rows=[[(x,y,z) for x,y in rectangle(a,b,10)] for z,a,b in
                [(-42,70,55),(-39,75,57),(-3,83,64),(-2,87,68),(1,87,68),(2,80,62),(-36,72,54)]]
        return rings('Pressed aluminium',rows)
    pose(unit(tag+'.foil',alum,'tray',mk),p,q,(s,)*3)
    def T(x,y,z): return p+q@V((x,y,z))*s
    box(tag+'.food',T(0,0,-20),(142*s,106*s,22*s),cream,9*s,q)
    for i in range(5):
        ell(tag+'.serving'+str(i),T(-53+i*25,16*sin(i*3.8),-11),(18*s,25*s,9*s),ash if i%2 else cream,q)
    for i in range(15):
        x=8.8*(i-7)
        tube(tag+'.rib'+str(i),T(x,-56,-38),T(1.1*x,-65,-4),s*1.25,alum,n=8)
def fork(tag,handle,tip,s):
    d=(tip-handle).normalized()
    w=Y.cross(d).normalized()
    t=tip-34*s*d
    tube(tag+'.stem',handle,t,4.5*s,graph,3.2*s)
    ell(tag+'.neck',t,(13.5*s,4*s,8*s),graph,axis(d,w))
    for i in range(4):
        z=w*(i-1.5)*7*s
        tube(tag+'.tine'+str(i),t+z,tip+z,2.25*s,graph,1.05*s,n=10)
def tissue(tag,p,q,s,crumple,stretch=1):
    # Triangular pleats narrow toward the grip. The second fold closes up
    # as the paper leaves the table and again when pressed to the cheek.
    def make(fold):
        pts=[]
        for j in range(9):
            v=j/8
            for i in range(11):
                u=(i-5)/5
                width=14+v*(62-fold*26)
                x=u*width+8*sin(6*v)
                y=(5+12*v+4*fold)*sin(11*u+v)+v*v*24*fold+7*cos(v*8)
                z=v*(161-fold*50-21*abs(u))+11*sin(5*u+v*2)*v-8+v*v*fold*11*cos(9*u+v)
                pts.append((x,y,z))
        return pts
    def mk():
        faces=[(j*11+i,j*11+i+1,j*11+i+12,j*11+i+11) for i in range(10) for j in range(8)]
        return geometry("Folded paper",make(0),faces,False)
    o=unit(tag+'.tissue',chalk,('paper',tag),mk)
    if not o.data.shape_keys:
        o.shape_key_add(name="Unfolded")
        sk=o.shape_key_add(name="Gathered")
        for v,xyz in zip(sk.data,make(1)): v.co=xyz
        mod=o.modifiers.new("Paper thickness",'SOLIDIFY')
        mod.thickness=1.8
    sk=o.data.shape_keys.key_blocks["Gathered"]
    sk.value=max(0,min(1,crumple))
    sk.keyframe_insert('value',frame=frame)
    pose(o,p,q,(s,s,s*stretch))
    ell(tag+'.pinch',p,(21*s,16*s,15*s),chalk,q)

# Reusable apartment fittings
def pillow(tag,p,w,h,t,m,q,buttons=False):
    def mk():
        rows=[]
        for a in [-.998,-.97,-.9,-.73,-.47,-.23,-.1,0,.1,.23,.47,.73,.9,.97,.998]:
            k=(1-abs(a)**3.6)**.24
            rows.append([(x*k,y*k,a) for x,y in rectangle(1,1,.24)])
        return rings('Padded cushion',rows)
    pose(unit(tag,m,'cushion',mk),p,q@rx(90),(w/2,h/2,t/2))
    path(tag+'.welt',[p+q@V((x*w/2,0,y*h/2)) for x,y in rectangle(1,1,.24)],h*.009,edge if m!=navy else soft,True)
    if buttons:
        for x,y in buttons:
            disk(tag+'.button',p+q@V((x*w,-.501*t,y*h)),min(w,h)*.031,t*.055,chalk,q@rx(90))
def shelf(x1,x2,y0,spacing,bands,d):
    k=depth(d)
    block('Shelf back',(x1+x2)/2,y0+spacing*bands/2,x2-x1,spacing*bands,d+50*k,15,wood,2)
    for x in (x1,x2):
        block('Side frame',x,y0+spacing*bands/2,8,spacing*bands+6,d,90,oak,1)
    for i in range(bands+1):
        y=y0+i*spacing
        block('Shelf',(x1+x2)/2,y,x2-x1,spacing*.09,d,92,ash,1)
        if not i: continue
        x=x1+6
        while x<x2-12:
            if rng.random()<.23 and x2-x>spacing*.8:
                w=spacing*rng.uniform(.63,.82)
                h=.07*spacing
                for j in range(rng.randint(3,7)):
                    block('Stack',x+w/2,y-(.09*spacing+j*h),w+rng.uniform(-3,3),h*.99,d-32*k,18,rng.choice([steel,ash,cream,navy,edge,graph]),.6)
                x+=w+2
            else:
                w=spacing*rng.uniform(.055,.18)
                h=spacing*rng.uniform(.53,.9)
                block('Book',x+w/2,y-spacing*.045-h/2,w-.3,h,d-27*k,23,rng.choice([steel,wall,ash,navy,edge,graph,oak]),.65)
                x+=w+.35
def roll(tag,p,l,r,m):
    # p is the foremost centre of the scroll
    tube(tag+'.top',p,p+Y*l,r,m,n=52)
    box(tag+'.base',p+V((0,l/2,-r*1.75)),(2*r,l,3.5*r),m,r*.28)
    disk(tag+'.end',p-Y*.9,r*.93,2,m,rx(90))
    path(tag+'.welt',[p-Y*2+V((x*r*.92,0,y*r*.92)) for x,y in circle(64)],r*.022,edge,True)
def board(x,y,w,h,d,tilt):
    q=ry(tilt)@rx(-6)
    p=at(x,y,d)
    k=depth(d)
    box('Whiteboard',p,(w*k,8*k,h*k),chalk,3,q)
    for a in (-1,1):
        box('Board frame',p+q@X*(a*w*k/2),(5*k,11*k,h*k),steel,1,q)
        box('Board frame',p+q@Z*(a*h*k/2),(w*k,11*k,5*k),steel,1,q)
        # The board has broad rows of raised magnetic strips, no text textures.
    for a in range(6):
        for i in range(3+a%2):
            u=-w*.42+i*w*.2+rng.random()*w*.05
            v=h*(.38-a*.14)
            box('Board marking',p+q@V((u,-5,v))*k,(k*w*rng.uniform(.065,.168),k,k*h*.016),soft if a>=3 else ash,.3,q)

def kitchen(last=False):
    d=1790 if last else 1400
    k=depth(d)
    block('Kitchen wall',510,290,1850,1220,d+340,140,wall)
    sink=163 if last else 811
    baseline=376 if last else 347
    bw=51 if last else 31
    top=163 if last else 137
    # Backsplash follows the long wall, including a narrow return beside the oven.
    block('Ceramic',sink,top+114,1360,265,d+140,50,tile)
    for i in range(-27,27):
        block('Vertical grout',sink+bw*i,top+113,1,259,d+75,4,cream)
    for j in range(10):
        block('Horizontal grout',sink,top+bw*j,1410,1,d+75,4,cream)
    block('Base units',sink-125,baseline+195,1850,365,d,384,oak,6)
    block('Worktop',sink-125,baseline+4,1850,14,d-195*k,87,ash,3)
    for i in range(-7,8):
        x=sink+(210 if last else 140)*i
        block('Drawer',x,baseline+52,(207 if last else 137),68,d-197*k,21,ash,4)
        block('Cabinet',x,baseline+202,(207 if last else 137),213,d-197*k,20,ash,4)
        block('Drawer pull',x,baseline+45,54,6,d-219*k,9,steel,3)
    tap=at(sink,baseline-8,d-160*k)
    u=(1.38 if last else 1)*k
    path('Gooseneck',[tap+V((17*u,0,0)),tap+V((17*u,0,74*u))]+[tap+V((cos(j*pi/20)*17*u,-j*.72*u,(74+sin(j*pi/20)*29)*u)) for j in range(21)]+[tap+V((-17*u,-18*u,65*u))],3.65*u,steel)
    for i in (-1,1):
        tube('Sink valve',tap+X*i*37*u,tap+X*i*37*u+Z*15*u,8*u,steel)
    block('Sink front',sink,baseline,155,10,d-236*k,16,steel,3)
    block('Tea towel',sink+(-1 if not last else 1)*35,baseline+28,74 if last else 42,75 if last else 51,d-273*k,19,navy,6,ry(-7))
    rack=sink+(211 if last else 161)
    block('Rack post',rack,baseline-87,5,165,d-34*k,6,steel,1)
    for j in range(3):
        block('Rack hook',rack,baseline-166+j*57,59,4,d-34*k,8,steel,1)
    for i in range(5):
        x=sink+(-1 if last else 1)*(142+i%2*39)
        if last: x=sink+192+i%2*38
        p=at(x,baseline-152+i//2*57,d-45*k)
        disk('Cup',p,15*u,26*u,clay if i%2==0 else graph,rx(22))
        path('Handle',[p+V(((14+8*a)*u,0,b*8*u)) for a,b in circle(18)],2*u,steel,True)
    for i in range(3):
        p=at(sink-(97+i*37),baseline-10,d-120*k)
        tube('Canister',p,p+Z*(58-6*i)*u,12*u,steel if i!=1 else tile)
        tube('Lid',p+Z*(58-6*i)*u,p+Z*(62-6*i)*u,13*u,graph)
    for i,(x,y,rr) in enumerate([(62,58,65),(165,37,61),(289,57,49),(206,32,43)] if last else [(761,39,43),(789,86,52),(857,72,47),(916,90,36),(812,71,36)]):
        p=at(x,y,d-i*32)
        q=ry((i-2)*9)@rx(81+i*8)
        r0=rr*depth(p.y)
        disk('Hanging pan',p,r0,r0*.48,steel if i!=3 else alum,q)
        disk('Pan well',p+q@Z*r0*.244,r0*.88,3,graph,q)
        disk('Pan base',p+q@Z*r0*.279,r0*.70,4,steel,q)
        tube('Handle',p+q@Y*r0*.95,p+q@Y*r0*3,r0*.10,steel)
    if last:
        board(964,107,568,680,d-100,1)
        for x in (634,700):
            p=at(x,144,d-310)
            disk('Dry dispenser',p,47,120,oak)
            disk('Dispenser lid',p+Z*63,50,10,steel)
            tube('Spout',p-Z*60,p-Z*101,44,steel,14)
    else:
        # Fridge, handles and freezer split
        block('Refrigerator',28,307,271,545,940,175,steel,8)
        for y,h in [(165,194),(432,330)]:
            block('Door',42,y,239,h,788,34,alum,6)
            path('Pull',[at(96,y-h*.36,735),at(112,y-h*.31,695),at(118,y+h*.33,695),at(105,y+h*.39,735)],6,graph)
        for i in range(3):
            block('Note',113+i*13,140+i*7,15,61,750,2,chalk,0,ry(i*5-6))
        board(-79,311,241,598,355,2)
        for x in (202,278,395,703):
            block('Upper cupboard',x,17,113,246,1060,212,oak,4)
            block('Door inset',x,3,92,213,895,5,ash,3)
            ell('Knob',at(x+(44 if x==278 else -43),110,879),(7,)*3,steel)
        block('Open shelving',560,64,190,226,1132,130,wood)
        for j in range(3):
            block('Shelf',560,31+j*71,188,7,958,160,ash,1)
            for i in range(4):
                p=at(496+40*i,27+j*71,943)
                if j==1:
                    for h in range(5):
                        disk('Plate',p+Z*h*7,31,5,cream if h%2 else clay)
                else: tube('Bowl',p,p+Z*45,19,steel if j==0 else ash,24)
        block('Range hood',333,244,211,49,1110,92,graph,6)
        block('Stove',295,453,192,285,996,106,steel,4)
        block('Oven',297,459,154,146,894,17,graph,8)
        block('Oven pull',297,363,169,9,870,22,alum,4)
        for x in (225,257,289,321,353):
            disk('Dial',at(x,338,875),13,18,graph,rx(90))
        block('Burner',299,309,197,12,934,166,graph)
        disk('Frypan',at(274,293,940),74,17,clay)
    mw=688 if last else 1072
    for x,y,w,h,m,dp in [(mw,baseline-53,174,106,alum,d-501),(mw-18,baseline-53,120,90,graph,d-577),(mw-16,baseline-52,100,81,steel,d-589),(mw+62,baseline-87,33,10,graph,d-595)]:
        block('Microwave',x,y,w,h,dp,90 if m==alum else 14,m,3)
    for i in range(12):
        block("Keypad",mw+51+i%3*10,baseline-62+i//3*10,6,6,d-595,7,graph,1)
    # Island: four surveyed corners of the top, offset underside and apron.
    if last:
        corners=[(95,468),(1192,512),(1335,439),(310,416)]
        mats=[[(258,464),(513,471),(579,447),(332,442)],[(665,475),(928,490),(1004,470),(742,458)]]
        tx,ty,sz=662,451,1.26
        z=at(914,500,415).z
    else:
        corners=[(243,397),(716,476),(1147,433),(603,361)]
        mats=[[(329,402),(479,425),(596,414),(454,393)],[(530,436),(657,467),(810,455),(675,428)]]
        tx,ty,sz=681,417,1
        z=at(715,476,-42).z
    pts=panel('Island slab',corners,z,19*sz,wood)
    for i,p in enumerate(pts):
        box('Tubular leg',p-Z*334,(22,22,616),steel,3)
        tube('Apron',p-Z*37,pts[(i+1)%4]-Z*37,14,steel,n=8)
    for mat in mats: panel('Placemat',mat,z+2,2,soft)
    p=ground(tx,ty,z)
    a=sz*depth(p.y)
    disk('Towel stand',p+Z*3*a,46*a,6*a,steel)
    disk('Roll',p+Z*75*a,22*a,138*a,chalk)
    disk('Spindle',p+Z*154*a,5*a,36*a,steel)
    ell('Knob',p+Z*175*a,(8*a,)*3,alum)
    tube('Paper guide',p+X*29*a,p+X*29*a+Z*57*a,2.3*a,steel)
    c=ground(574 if last else 616,ty-5,z)
    box("Caddy",c+Z*26*a,(92*a,60*a,51*a),oak,3)
    for i in (-1,1):
        tube('Handle post',c+X*i*40*a,c+X*i*40*a+Z*105*a,5*a,wood)
    tube('Handle',c+Z*105*a-X*40*a,c+Z*105*a+X*40*a,5*a,wood)
    for i in range(5):
        rod=c+X*(i*14-31)*a+Z*42*a
        tube('Utensil',rod,rod+V((5*i-15,3,41))*a,2*a,steel)
        ell('Spoon',rod+V((5*i-15,3,41))*a,(6*a,4*a,11*a),alum)
    if not last:
        for x,y in [(223,526),(446,581)]:
            p=at(x,y,-132)
            ell('Stool seat',p,(78,80,25),clay)
            for i in (-1,1): tube('Stool leg',p+X*46*i,p+X*77*i-Z*370,8,wood)
    box('Floor',V((0,550,-650)),(4800,4500,30),ash)
    return z

def wiping():
    setup(2,'Island | three quarter back',22,42,2150,.568,3.25,
        [(22,0,0),(24,1,2),(29,2,3),(32,5,6),(34,7,6),(38,15,8),(42,18,8)])
    counter_z=kitchen()
    for f in range(22,43):
        camera(f)
        hx,hy,yaw,bow,x,sy,wx,wy,ang=K(f,[
            (22,482,131,126,36,421,235,549,346,0),
            (24,475,135,125,36,417,238,549,308,-5),
            (26,463,142,124,36,407,242,553,288,-31),
            (28,457,145,121,37,401,245,552,268,-37),
            (30,450,147,118,37,394,247,523,248,-12),
            (32,446,149,116,38,391,248,490,227,12),
            (34,445,149,115,39,390,249,487,229,11),
            (37,442,149,116,40,389,249,482,228,10),
            (39,440,150,119,39,389,250,483,235,18),
            (42,437,149,128,38,393,250,494,264,38)])
        hip=P(K(f,[(22,389),(31,377),(42,384)])[0],486,0)
        shc=P(x,sy,19)
        delta=rz(yaw+10)@X*82
        rs,ls=shc-delta,shc+delta
        body('C',jade,S,hip,rs,ls,P(hx,hy+6,50),(yaw,bow,-6),145)
        standing('C',hip,145,jade,S,(389-hip.x)*.09)
        ex,ey,d,ax,ay,az,fold=K(f,[
            (22,466,379,105,584,281,220,.03),
            (24,470,383,78,529,305,205,.10),
            (26,475,382,57,506,320,177,.19),
            (28,477,374,66,514,291,161,.30),
            (30,477,371,105,495,266,165,.51),
            (32,477,374,122,481,236,173,.79),
            (37,469,372,121,472,235,176,.9),
            (42,468,385,87,468,259,179,.78)])
        rp=P(wx-12*fold,wy-16*fold,d-47*fold)
        lp=P(ax-9*fold,ay-15*fold,az-35*fold)
        d1=K(f,[(22,.72),(26,.62),(32,.18),(42,.46)])[0]
        reach('C.R',rs,P(ex,ey+5,-72),rp,(d1,.38,.8),(0,1,-.5),-1,.86,jade,S)
        reach('C.L',ls,P(432+(x-405),326,210),lp,(.86,-.16,.39),(0,-1,-.14),1,.28+.53*fold,jade,S)
        clasp=rp+V((2,4,10))
        # Loose corner just grazes the island, then the free end gathers.
        release=K(f,[(22,1),(23,.80),(25,.35),(26,0)])[0]
        end=ground(589,426,counter_z+4)
        loose=end-clasp
        paper_q=(ry(174-ang)@rz(-16)).slerp(axis(loose,-X),release)
        tissue('C.fold',clasp,paper_q,S,fold,1+(loose.length/(159*S)-1)*release**1.65)

def kitchen_front():
    setup(5,'Island | front',168,240,2860,.80,2.95,
          [(168,0,0),(173,16,2),(180,29,5),(184,31,7),(190,24,5),
           (196,15,2),(203,8,-1),(210,6,-3),(215,4,-4),(222,1,-4),(240,-6,-4)])
    kitchen(True)
    for f in range(168,241):
        camera(f)
        hx,hy,yaw,tilt,bank,cx,cy,px=K(f,[
            (168,503,119,-2,1,2,500,252,488),(171,502,123,-10,0,3,498,258,487),
            (174,501,126,-21,2,4,498,265,486),(177,504,128,-27,4,5,502,266,498),
            (180,516,132,-31,6,4,520,267,518),(184,544,137,-32,9,3,547,276,550),
            (188,560,146,-36,11,1,566,289,564),(191,562,149,-31,5,0,571,293,564),
            (195,558,148,-29,6,-1,568,294,566),(198,553,144,-28,8,-1,564,293,565),
            (202,552,143,-26,9,-3,562,291,565),(206,551,142,-22,8,-2,562,290,562),
            (211,550,142,-21,7,0,561,290,560),(216,553,141,-18,7,-1,560,289,556),
            (220,551,141,-18,6,1,560,289,554),(224,548,142,-20,7,1,559,289,553),
            (228,549,140,-17,4,0,559,288,552),(232,550,141,-20,4,0,559,288,552),
            (236,551,143,-22,5,-1,559,289,552),(240,550,141,-20,7,0,559,290,552)])
        h=P(hx,hy,-27)
        shc=P(cx,cy,0)
        direction=K(f,[(168,0),(178,-7),(190,-13),(202,-11),(224,-9),(240,-12)])[0]
        delta=rz(direction)@ry(-2)@X*118
        rs,ls=shc-delta,shc+delta
        hip=P(px,cy+316,20)
        body('C',jade,S,hip,rs,ls,h,(yaw,tilt,bank),direction)
        standing('C',hip,direction,jade,S,(px-525)*.6)
        erx,ery,elx,ely,ax,ay,bx,by,swivel,turn=K(f,[
            (168,302,412,615,429,138,446,663,617,28,.90),
            (170,306,416,622,431,155,461,679,618,31,.87),
            (172,325,424,638,439,204,527,694,616,26,.67),
            (174,359,454,647,443,267,599,707,619,16,.44),
            (177,401,457,655,442,385,663,733,623,3,.09),
            (181,405,458,674,451,345,659,719,641,8,.16),
            (185,410,464,693,463,334,643,697,652,19,.23),
            (190,457,478,677,473,427,685,656,689,4,.06),
            (194,463,480,672,474,443,690,644,693,1,.025),
            (202,449,481,673,470,392,685,663,692,6,.065),
            (217,445,481,671,469,382,683,666,692,4,.07),
            (223,443,477,672,472,380,681,680,690,6,.09),
            (226,440,474,678,468,358,648,709,649,8,.23),
            (228,439,467,682,464,318,592,751,595,18,.57),
            (230,432,458,686,461,282,535,781,535,27,.9),
            (232,431,453,687,457,264,501,793,498,26,1),
            (233,430,453,685,455,265,499,800,496,28,1),
            (235,430,455,686,458,257,515,818,514,27,.96),
            (238,431,458,692,463,246,541,840,536,20,.88),
            (240,430,457,690,462,257,515,829,513,27,.98)])
        rh=P(ax,ay,-98-47*turn)
        lh=P(bx,by,-147-33*turn)
        reach('C.R',rs,P(erx,ery,-25),rh,(-turn,-.29,.025-(1-turn)*1.24),(0,-1,.53),-1,.94,jade,S)
        reach('C.L',ls,P(elx,ely,-69),lh,(turn*.86,-.53,-.16-(1-turn)),(0,-1,.56),1,.13+.29*(1-turn),jade,S,.125)
        tissue('C.loose',rh+V((-12,-24,-4)),ry(swivel+4)@rz(-14)@rx(16),S,.65-.15*turn)

def chair_close():
    block('Back wall',356,106,1950,1024,1820,76,wall)
    block('Hall',102,186,676,561,1620,45,ash)
    block('Door',131,109,287,588,1510,69,cream,9)
    block('Glass panel',146,33,195,505,1425,12,soft,3)
    for x in (82,214):
        block('Muntin',x,25,8,534,1401,15,cream)
    block('Rail',143,226,215,11,1401,14,cream)
    for x in (-137,275,439,672,756):
        block('Door frame',x,115,65,832,1350,166,ash,5)
    for i in range(4):
        block('Step',231,427+61*i,1430,61,1480-i*108,134,wood if i%2==0 else ash,4)
    block('Opening',-178,126,165,785,832,80,graph)
    block('Post',-291,182,299,1048,770,122,wood)
    block('Recess',874,50,128,850,832,35,graph)
    board(1128,169,484,757,650,-2)
    p=at(545,445,526)
    pillow('Wingback',p,874,479,204,linen,rx(-11))
    block('Chair',564,807,764,297,340,572,linen,62)
    block('Seat pad',559,717,590,143,220,490,linen,62)
    roll('Right scroll',at(258,587,-166),684,78,linen)
    roll('Left scroll',at(990,594,-129),651,88,linen)
    pillow('Pillow',at(707,491,278),404,376,114,navy,ry(6)@rx(-17),[(0,.127),(0,-.115)])
    box('Floor',V((0,800,-773)),(3010,3264,50),ash)
def chair_reaction():
    setup(3,'Armchair | turn and lean',43,114,3080,.978,6.0,
        [(43,0,0),(47,1,0),(51,4,0),(54,7,0),(57,16,0),(60,33,0),(62,50,-1),
         (65,88,-2),(68,130,-9),(71,161,-15),(74,181,-26),(77,196,-30),
         (81,207,-34),(86,207,-39),(97,205,-38),(104,204,-41),(114,204,-45)])
    chair_close()
    for f in range(43,115):
        camera(f)
        hx,hy,yaw,nod,bank=K(f,[
            (43,581,169,71,5,-1),(46,579,167,71,4,0),(47,577,166,68,5,0),
            (49,570,165,50,9,2),(50,564,164,29,11,3),(51,557,163,4,11,4),
            (52,551,163,-19,10,4),(54,529,163,-37,8,4),(57,489,166,-44,7,3),
            (59,464,176,-46,6,3),(61,439,188,-47,7,0),(64,413,207,-48,9,-3),
            (66,409,216,-48,10,-3),(68,414,222,-48,11,-3),(71,440,220,-49,11,-3),
            (75,470,215,-51,10,-4),(80,490,208,-50,9,-3),(84,492,205,-50,8,-2),
            (87,492,204,-51,7,-2),(90,490,207,-51,9,-3),(94,489,213,-50,10,-4),
            (98,488,214,-50,10,-4),(102,485,211,-51,10,-4),(106,482,205,-51,9,-3),
            (110,482,203,-52,7,-3),(114,482,204,-52,8,-3)])
        prog,rcx,rcy,lcx,lcy,rex,rey,lex,ley=K(f,[
            (43,0,415,337,708,321,424,546,709,530),
            (48,0,416,334,707,322,425,546,711,532),
            (51,.017,405,315,704,322,389,507,713,525),
            (54,.11,380,306,681,322,338,468,696,525),
            (57,.28,354,299,658,328,306,454,661,521),
            (60,.52,325,301,613,331,296,445,628,519),
            (63,.72,323,310,592,338,311,449,619,528),
            (66,.90,330,324,575,351,332,461,629,541),
            (69,1,358,321,607,354,359,467,675,533),
            (73,1,403,303,648,344,403,451,719,517),
            (80,1,441,287,691,328,442,430,754,508),
            (86,1,441,284,693,324,442,425,757,502),
            (95,1,438,292,690,326,439,428,755,504),
            (104,1,431,281,685,316,435,420,750,497),
            (114,1,430,280,685,315,434,416,752,491)])
        hip=at(559+68*prog,776-14*prog,216)
        rs=P(rcx,rcy,86+148*prog)
        ls=P(lcx,lcy,81-133*prog)
        h=P(hx,hy,-20-88*prog)
        body('B',blue,S,hip,rs,ls,h,(yaw,nod,bank),-15*prog)
        seated('B',hip,-4,blue,S)
        rx0,ry0,lx0,ly0,rc,lc=K(f,[
            (43,524,676,603,694,.82,.86),(48,521,674,600,693,.82,.86),
            (50,504,639,579,654,.83,.87),(52,470,568,540,594,.82,.88),
            (54,424,523,495,558,.81,.84),(56,386,497,461,538,.8,.84),
            (59,341,474,411,526,.82,.82),(61,335,456,399,510,.57,.74),
            (63,341,462,414,498,.38,.65),(65,356,480,428,520,.27,.50),
            (68,380,487,464,511,.14,.53),(71,414,478,486,496,.12,.64),
            (74,438,464,510,484,.11,.65),(80,456,450,532,470,.14,.65),
            (82,453,446,531,467,.25,.65),(85,450,430,533,470,.64,.71),
            (88,453,441,545,469,.21,.52),(91,445,438,537,466,.5,.43),
            (94,434,444,536,474,.38,.35),(98,432,444,536,474,.42,.38),
            (102,431,444,525,472,.46,.67),(106,431,439,513,458,.48,.84),
            (110,431,436,511,457,.5,.82),(114,431,435,510,456,.48,.81)])
        er=P(rex,rey+6*prog,-83+120*prog)
        el=P(lex+14*prog,ley,-75-48*prog)
        pr=P(rx0,ry0+9*prog,-283+91*prog)
        pl=P(lx0,ly0+5,-347+25*prog)
        reach('B.R',rs,er,pr,(.61,-1,.04-.16*prog),(0,-.42,.94),-1,rc,blue,S,.067)
        reach('B.L',ls,el,pl,(-.9,.22,.16+(.64-lc)*.53),(0,.95,.08),1,lc,blue,S,.07)
        # The other diner's hand, fork and tray re-enter on the extreme left.
        ax,ay=K(f,[(43,-123,512),(62,-141,475),(66,-84,471),(68,-44,466),(72,11,444),(75,4,434),
                    (79,0,447),(87,0,449),(100,-5,445),(114,-8,441)])
        t=at(-260,559,-393)
        tray('A.edge',t,.94,ry(-3))
        a=P(ax-20,ay+10,-391)
        reach('A.edge',at(-495,303,-72),at(-390,595,-173),a,(.61,.11,.65),(0,.95,-.1),-1,.94,amber,.93)
        fork('A.edge',a+V((30,20,49)),t+V((57,-8,-14)),.9)

def dish_grip(tag,shoulder,elbow,tp,q,s):
    def v(x,y,z): return tp+q@V((x,y,z))*s
    wrist=v(131,-19,-39)
    arm(tag,shoulder,elbow,wrist,amber,s)
    ell(tag+'.palm',v(97,-23,-36),(38*s,43*s,26*s),amber,q@ry(-12))
    seg(tag+'.thumb.1','finger',v(105,-29,-22),v(104,-38,5),15*s,amber)
    seg(tag+'.thumb.2','finger',v(104,-38,5),v(80,-42,10),12*s,amber)
    for i in range(4):
        a=v(86,-55+i*19,-38)
        b=v(66,-58+i*19,-51)
        c=v(42,-63+i*19,-51)
        e=v(24,-66+i*19,-48+max(0,1-i)*14)
        for j,(aa,bb) in enumerate([(a,b),(b,c),(c,e)]):
            seg(tag+'.f%d.%d'%(i,j),'finger',aa,bb,(10-j*.6)*s,amber)
def reverse():
    setup(4,'Sofa | reverse',115,167,2675,.888,4.7,
        [(115,0,0),(118,0,-1),(126,0,0),(135,0,0),(142,-2,0),(147,-2,0),(153,-6,0),(167,-6,0)])
    block('Wall',454,210,1659,1100,1480,54,wall)
    shelf(-95,408,-189,160,4,1050)
    block('Door surround',778,214,631,1140,975,84,wood)
    block('Door',777,210,519,1140,888,32,oak,5)
    block('Inset',777,94,460,468,853,9,ash,4)
    block('Handle',567,-15,33,143,830,16,wood,8)
    block('Couch back',251,379,919,423,526,199,leather,51,rx(-8))
    block('Seat',181,631,933,176,249,686,leather,48)
    roll('Armrest',at(685,543,-195),730,89,leather)
    pillow('Throw',at(377,355,384),638,456,94,navy,ry(-2)@rx(-12))
    pillow('Bolster',at(453,344,250),405,318,90,ash,ry(-3))
    roll('Armchair edge',at(876,643,-585),426,74,linen)
    ell('Chair finial',at(110,553,-816),(40,36,48),wood)
    block('Foreground chair',-43,586,319,116,-756,40,wood,12)
    box('Floor',V((0,800,-710)),(3510,3264,50),ash)
    for f in range(115,168):
        camera(f)
        hx,hy,yaw,pitch,lean,kr,kl=K(f,[
            (115,428,152,18,10,-3,242,511),(118,427,150,19,8,-3,251,509),
            (122,430,146,21,5,-4,265,500),(125,424,145,20,6,-4,272,498),
            (128,422,146,12,9,-2,277,496),(130,424,141,10,9,0,275,497),
            (132,425,138,4,17,0,268,498),(135,425,139,0,24,0,269,499),
            (137,426,141,1,23,0,277,501),(140,426,138,12,11,0,280,503),
            (143,427,137,14,6,1,284,506),(148,424,139,16,7,0,287,504),
            (152,421,139,15,6,0,287,507),(156,422,142,16,8,0,283,508),
            (160,422,145,18,12,-2,279,505),(162,423,149,14,14,-2,278,504),
            (164,427,156,6,22,0,276,507),(167,431,163,0,32,1,275,506)])
        hip=at(421,618,265)
        a=K(f,[(115,0),(134,-7),(151,-4),(160,-1),(167,5)])[0]
        rs=P(326+a,248+a,86)
        ls=P(556,228+a,138)
        h=P(hx,hy,-25)
        body('A',amber,S,hip,rs,ls,h,(yaw,pitch,lean),4)
        for side,kx,label in [(-1,kr,'R'),(1,kl,'L')]:
            knee=P(kx,503+side*.5,-110)
            leg('A.'+label,hip+X*83*side,knee,P(kx-side*35,897,-193),side*7,amber,S)
        tx,ty,handx,handy,tipx,tipy=K(f,[
            (115,456,359,372,309,462,362),(119,456,359,374,312,462,367),
            (125,455,360,368,309,461,363),(130,453,357,367,311,455,369),
            (134,450,357,366,314,453,364),(139,450,357,364,313,449,365),
            (144,448,356,366,314,450,366),(148,446,356,358,312,444,360),
            (152,444,357,356,315,436,365),(155,444,357,359,316,434,363),
            (158,445,357,357,316,437,364),(160,444,358,363,318,441,364),
            (163,443,356,368,317,442,362),(167,443,357,380,325,443,369)])
        tp=P(tx,ty,-213)
        tq=ry(-3.5)@rx(2)
        tray('A.dish',tp,S,tq)
        dish_grip('A.L',ls,P(715+a,373,42),tp,tq,S)
        rp=P(handx,handy,-258)
        reach('A.R',rs,P(250+a,429,-57),rp,(.75,-.36,.54),(.61,.32,-.82),-1,.91,amber,S,.024)
        tip=P(tipx,tipy,-209)
        fork('A.fork',P(handx+7,handy-49,-261),tip,S)
        # Foreground man begins straightening only near the end of the reverse.
        bx,by,bow,bturn,step=K(f,[
            (115,811,196,11,-117,0),(120,810,191,10,-117,0),(127,811,187,10,-116,0),
            (137,808,183,9,-117,0),(145,805,181,9,-118,0),(153,806,177,9,-119,0),
            (159,810,175,9,-116,1),(162,821,167,8,-113,8),
            (164,834,160,8,-110,24),(167,865,149,5,-98,56)])
        bh=at(1190,701,-458)
        bl=P(851+step,337-step*.55,-493)
        br=P(991+step,299-step*.46,-272)
        body('B',blue,.803,bh,br,bl,P(bx,by,-324),(bturn,bow,-4),-145)
        seated('B',bh,-116,blue,S)
        reach('B.L',bl,P(843+step,514-step*.25,-552),P(817+step*.4,464,-355),(-.5,.62,.4),(.3,.4,.77),1,.77,blue,.803)
        reach('B.R',br,P(945+step,489,-256),P(839+step*.4,462,-315),(-.6,-.6,.22),(0,0,1),1,.46,blue,S)

def living_room():
    # Opening view from behind the work table
    z0=at(410,409,15).z
    box('Parquet',V((0,0,z0-14)),(3100,2390,26),ash)
    box('Rug',V((-113,-138,z0+2)),(711,513,5),wood,2,rz(11))
    for w in (0,18,23):
        path('Rug border',[V((-113,-138,z0+5))+rz(11)@V((x,y,0)) for x,y in rectangle(338-w,244-w,6)],1.7,cream if w else clay,True)
    block('Back wall',486,90,1310,790,742,60,wall)
    block('Door',284,91,158,392,571,29,oak,4)
    block('Latch',239,105,8,33,537,5,edge,1)
    block('Poster',292,29,63,97,525,4,cream)
    block('Print',292,20,59,77,520,3,steel)
    shelf(-27,225,1,47,5,428)
    shelf(480,599,-2,48,4,506)
    shelf(603,741,-14,50,4,514)
    block('Recess',898,57,181,419,559,171,graph)
    block('Window',895,19,145,138,455,11,soft)
    block('Frame',852,94,15,245,420,33,steel,1)
    block('Mullion',915,29,6,151,415,22,steel)
    block('Raised floor',893,345,504,56,241,298,oak,5)
    block('Step nosing',866,324,456,6,60,20,cream,1)
    for x in (807,1008):
        block("Column",x,52,55,405,425,117,cream,2)
        block('Skirt',x,252,64,23,415,137,ash,2)
    # Telescope, tripod and molecular spiral
    for i in (-1,0,1): tube('Tripod',at(919,47,360),at(918+i*50,210+i*15,355+i*41),2.6,steel,4)
    tube('Scope',at(894,10,345),at(944,42,379),8,steel,5)
    tube('Objective',at(889,6,342),at(898,12,347),10,graph)
    for i in range(36):
        x=430+15*sin(i*.67)
        p=at(x,5*i,286+20*cos(i*.67))
        ell('Molecule',p,(5,)*3,clay if i%2 else steel)
        if i: tube('Linkage',last,p,1.4,graph)
        last=p
    board(677,121,95,191,309,9)
    for i in (-1,1):
        tube("Easel",at(688,68,325),at(660+i*62,272,259),4,steel)
    ell('Globe',at(573,24,348),(16,)*3,tile)
    box('End table',at(564,236,84),(148,96,9),wood,3)
    box('Lower shelf',at(564,273,84),(148,96,9),oak,2)
    for i in (-1,1):tube('Post',at(555+61*i,237,30),at(555+61*i,358,30),4,wood)
    disk('Dial',at(545,225,43),19,12,steel)
    box('Telephone',at(550,213,43),(49,15,9),graph,4)
    # Couch with separate seat pads and rolled arms
    block('Sofa base',270,331,458,77,86,198,leather,14,rz(10))
    for i in range(3):
        d=120+i*31
        pillow('Seat back',at(108+i*144,234-i*7,d),171,169,59,leather,rz(9)@rx(-13))
        box('Seat cushion',at(146+i*139,306-i*15,-22+i*35),(144,157,37),leather,14,rz(10))
    roll('Sofa arm L',at(50,289,-87),194,36,leather)
    roll('Sofa arm R',at(506,249,15),177,25,leather)
    pillow('Throw',at(360,208,83),129,136,36,navy,ry(-3)@rx(-10))
    pillow('Back pillow',at(99,240,37),131,87,43,navy,ry(-8)@rx(-12),[(-.26,0),(0,0),(.26,0)])
    pillow('Stripe pillow',at(404,228,75),112,94,37,ash,ry(-4))
    # Armchair, rotated away from the sofa
    block('Armchair seat',726,331,280,96,39,205,linen,17,rz(-36))
    pillow('Armchair back',at(790,222,102),248,125,68,linen,rz(-43)@ry(4)@rx(-12))
    pillow('Pillow',at(757,244,0),104,101,45,navy,rz(-35)@ry(16),[(0,0)])
    for i,(x1,y1,x2,y2,d1,d2) in enumerate([(579,251,698,211,46,166),(668,290,901,262,-104,40)]):
        a,b=at(x1,y1,d1),at(x2,y2,d2)
        tube('Scroll',a,b,21,linen)
        ell('Cap',a,(16,20,21),linen)
        box('Armchair side',(a+b)*.5-Z*57,((b-a).length,38,115),linen,11,rz(31))
    # Elliptical projection of a circular tabletop, journals, spare trays
    p=at(414,340,-247)
    disk('Pedestal base',V((p.x,p.y,z0+9)),51,6,steel)
    tube('Stem',V((p.x,p.y,z0+8)),p,7,graph)
    disk('Rim',p,130,6,graph)
    disk('Glass top',p+Z*4,129,2,steel)
    for i,(x,y,w,h,az) in enumerate([(352,351,67,54,13),(419,349,67,48,-5),(449,340,57,55,-22),(420,315,41,38,-5),(365,314,57,40,2),(307,318,32,27,8)]):
        a=ground(x,y,p.z+7+i*.43)
        box('Journal',a,(w,h,1.7),cream,.4,rz(az))
        box('Cover',a+Z*1.1,(w,h,.5),[navy,edge,clay,wall,alum,wall][i],0,rz(az))
        box('Inset',a+Z*1.48,(w*.73,h*.5,.25),ash,0,rz(az))
    for i,x in enumerate([418,507]):
        tray('Takeaway'+str(i),ground(x,301+11*i,p.z+16),.216,rz(26-i*49))
    # Foreground chair with open back, turned legs and wooden seat
    chair=panel('Wooden seat',[(500,399),(575,441),(721,410),(647,375)],at(579,439,-431).z,8,wood)
    for p in chair:
        tube('Chair leg',p,V((p.x,p.y,z0)),5.5,wood)
    a,b=at(598,278,-438),at(744,259,-396)
    tube('Upright',a-Z*112,a,5,wood)
    tube('Upright',b-Z*112,b,5,wood)
    box('Back rail',(a+b)/2-Z*22,((b-a).length,7,44),wood,3,rz(24))
    for p in (a,b): ell('Finial',p,(6,)*3,wood)
    tube('Chair arm',at(503,316,-424),at(579,344,-482),4,wood)
    tube('Riser',at(503,316,-424),at(503,404,-424),5,wood)
    # Desk, display, task light and pen cup
    zd=at(495,462,-565).z
    panel('Desk',[(245,691),(1378,752),(1140,494),(493,461)],zd,15,alum)
    block('Monitor',874,464,292,186,-724,14,graph,5,ry(4))
    block('Screen inset',872,462,250,154,-739,2,steel,3,ry(4))
    block('Workstation',89,544,283,238,-611,103,graph,6,rz(-13))
    block('Manual',48,409,135,17,-699,43,ash,3,rz(28))
    block('Manual pages',47,408,132,10,-704,42,cream,2,rz(28))
    p=at(648,551,-682)
    disk('Pen cup',p+Z*14,12,29,graph)
    for i in range(9):
        tube('Pencil',p,p+V((rng.uniform(-13,13),rng.uniform(-11,11),rng.uniform(38,54))),1.3,rng.choice([steel,cream,clay]))
    for i in range(2):
        v=[at(x+i*19,y,-630) for x,y in [(544,504),(575,427),(542,375),(596,329)]]
        path('Spring arm',v,1.6,steel)
        for p in v: ell('Pivot',p,(2.5,)*3,graph)
    disk('Lamp base',at(571,515,-634),18,4,steel)
    tube('Shade',at(623,317,-630),at(601,324,-623),7,alum,16)
    for x,y,w in [(477,539,17),(490,535,15),(456,555,11)]:
        ell('Desk ornament',at(x,y,-686),(w,13,12),ash)

def opening():
    setup(1,'Living room | wide',1,21,1190,.255,11.5,[(1,0,0),(21,0,0)])
    living_room()
    for f in range(1,22):
        camera(f)
        hx,hy,pitch,tx,ty,px,py,fx,fy,kx,ky,ankley=K(f,[
            (1,438,131,39,441,206,421,191,441,214,402,252,358),
            (4,437,131,39,441,206,418,191,439,211,402,252,358),
            (7,435,132,37,443,203,415,191,437,208,402,252,358),
            (10,434,132,35,440,198,414,186,433,200,403,252,358),
            (12,433,132,34,439,192,413,182,431,191,402,252,357),
            (14,432,133,32,439,188,414,178,428,182,401,251,354),
            (16,433,134,31,439,184,415,174,428,174,401,249,349),
            (18,433,135,29,438,181,416,169,429,163,401,244,336),
            (20,432,136,27,436,178,416,166,430,159,404,232,318),
            (21,432,136,27,436,177,415,165,430,158,406,224,305)])
        hip=at(415,251,66)
        rs,ls=at(391,155,38),at(469,152,47)
        body('A',amber,S,hip,rs,ls,P(hx,hy,-11),(3,pitch,-3),8)
        lift=(358-ankley)/53
        leg('A.R',hip-X*24,P(kx,ky,-57),P(417+9*lift,ankley,-78-lift*44),17,amber,S,18*lift)
        leg('A.L',hip+X*24,P(458-16*lift,250+lift,-46),P(460-12*lift,352,-60),-4,amber,S)
        p=P(tx,ty,-73)
        q=ry(-5)@rx(3)
        tray('A.dish',p,S,q)
        dish_grip('A.L',ls,P(483,206,6),p,q,S)
        a=P(px,py,-74)
        reach('A.R',rs,P(368,207,-3),a,(.87,-.33,.4),(.31,.42,-.83),-1,.87,amber,S)
        fork('A.fork',a+V((0,0,11)),P(fx,fy,-63+lift*25),S)
        # Second occupant looks over his left shoulder toward the island.
        x,y,turn,pitch,dx=K(f,[(1,648,131,43,-3,0),(6,648,131,42,-4,0),
                          (10,648,130,44,-3,.7),(15,649,130,45,-2,1),(21,649,130,46,-2,2)])
        hip=at(665,282,-19)
        rs,ls=at(626,173,-16),at(689,174,-70)
        body('B',blue,S,hip,rs,ls,P(x,y,-77),(turn,pitch,4),-53)
        seated('B',hip,-53,blue,S)
        reach('B.R',rs,P(609,243,-48),P(587,280-dx,-154),(-.45,-1,-.35),(.8,-.25,.26),1,.72,blue,S)
        reach('B.L',ls,P(684,254,-112),P(598,279-dx,-190),(-1,-.3,-.26),(-.24,.4,.9),1,.75,blue,S)

# RUN SETUPS
opening()
wiping()
chair_reaction()
reverse()
kitchen_front()

# Evaluate both sides of each edit before saving the scene and rendering.
for f,idx in ((1,1),(21,1),(22,2),(42,2),(43,3),(114,3),(115,4),(167,4),(168,5),(240,5)):
    sc.frame_set(f)
    assert sc.camera.name.startswith('Camera %02d'%idx), (f,sc.camera.name)
sc.frame_set(1)
assert sc.render.engine == 'BLENDER_WORKBENCH'
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(out/'scene.blend'),compress=True)
bpy.ops.render.render(animation=True)
