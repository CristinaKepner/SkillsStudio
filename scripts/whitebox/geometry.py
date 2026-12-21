"""Fit Blender geometry to centered primitives in a Y-up coordinate system."""

import math

import numpy as np
from mathutils import Matrix, Vector

UP = Matrix.Rotation(-math.pi / 2, 3, 'X')
TO_LOCAL = UP.transposed()


def color(material):
    if material is None:
        return '#cccccc'
    rgb = material.diffuse_color[:3]
    return '#' + ''.join(f'{round(255 * min(1, max(0, c)) ** (1 / 2.2)):02x}' for c in rgb)


def components(mesh):
    # Generated assemblies generally append each part's vertices contiguously.
    # Cut only at boundaries crossed by no edge, avoiding a Python adjacency graph.
    n = len(mesh.vertices)
    edges = np.empty(2 * len(mesh.edges), np.int32)
    mesh.edges.foreach_get('vertices', edges)
    left, right = np.sort(edges.reshape(-1, 2), axis=1).T
    crossing = np.cumsum(np.bincount(left, minlength=n) - np.bincount(right, minlength=n))
    return np.r_[0, np.flatnonzero(crossing == 0) + 1]


def fit_mesh(mesh):
    """Yield (part index, primitive, material slot, center, axes, full lengths)."""
    n = len(mesh.vertices)
    if not n or not mesh.polygons:
        return
    xyz = np.empty(3 * n, np.float32)
    mesh.vertices.foreach_get('co', xyz)
    xyz = xyz.reshape(-1, 3).astype(np.float64)
    cuts = components(mesh) if n > 8 else np.array([0, n])
    sizes = np.diff(cuts)
    groups = np.repeat(np.arange(len(sizes)), sizes)
    offsets = cuts[:-1]
    # A broken shape key may invalidate just one disconnected part.
    invalid = ~np.isfinite(xyz).all(axis=1)
    if invalid.any():
        xyz[invalid] = 0
        sizes[groups[invalid]] = 0
    means = np.add.reduceat(xyz, offsets) / np.maximum(1, sizes[:, None])
    xyz -= means[groups]
    outer = xyz[:, :, None] * xyz[:, None, :]
    _, axes = np.linalg.eigh(np.add.reduceat(outer, offsets))
    # A right-handed orthonormal frame. Stabilize signs between shape keys.
    axes *= np.sign(np.take_along_axis(axes, abs(axes).argmax(1)[:, None, :], 1))
    axes[:, :, 1] = np.cross(axes[:, :, 2], axes[:, :, 0])
    rotated = np.einsum('ij,ijk->ik', xyz, axes[groups])
    lo, hi = np.minimum.reduceat(rotated, offsets), np.maximum.reduceat(rotated, offsets)
    a, b = np.minimum.reduceat(xyz, offsets), np.maximum.reduceat(xyz, offsets)
    # Prefer authored local axes when they fit nearly as well as principal axes.
    local = np.prod(b - a, axis=1) <= np.prod(hi - lo, axis=1) * 1.12 + 1e-20
    axes[local] = np.eye(3)
    lo[local], hi[local] = a[local], b[local]
    mid = (lo + hi) / 2
    dims = hi - lo
    centers = means + np.einsum('ijk,ik->ij', axes, mid)
    coords = np.where(local[groups, None], xyz, rotated)
    norm = abs((coords - mid[groups]) / np.maximum(dims[groups] / 2, 1e-10))
    corners = np.maximum.reduceat((norm > .93).sum(1), offsets)
    mats = np.zeros(len(sizes), dtype=int)
    if len(mesh.materials) > 1:
        for poly in mesh.polygons:
            mats[groups[poly.vertices[0]]] = poly.material_index
    for i, length in enumerate(sizes):
        if length < 3 or max(dims[i]) < 1e-9:
            continue
        d, basis = dims[i], axes[i]
        if length <= 8 or corners[i] == 3:
            kind = 'box'
        elif length <= 128 and length % 2 == 0 and corners[i] >= 2:
            kind = 'cylinder'
            # The cylinder's local +Z becomes +Y. Identify the two end rings.
            ends = (norm[cuts[i]:cuts[i+1]] > .95).mean(0)
            axial = ends.argmax()
            if ends[axial] < .85:
                kind = 'sphere'
            elif axial != 2:
                d = np.roll(d, 2 - axial)
                basis = np.roll(basis, 2 - axial, axis=1)
        else:
            kind = 'sphere'
        yield i, kind, int(mats[i]), Vector(centers[i]), Matrix(basis.tolist()), Vector(d)


def tubes(obj):
    """Use a chain of rods for beveled paths instead of a solid bounding box."""
    from mathutils.geometry import interpolate_bezier
    data = obj.data
    index = 0
    for spline in data.splines:
        if spline.type == 'BEZIER':
            points = list(spline.bezier_points)
            path = [p.co.copy() for p in points[:1]]
            for a, b in zip(points, points[1:] + points[:int(spline.use_cyclic_u)]):
                path.extend(interpolate_bezier(a.co, a.handle_right, b.handle_left, b.co, 4)[1:])
        else:
            path = [p.co.xyz for p in spline.points]
            if spline.use_cyclic_u:
                path += path[:1]
        if len(path) > 13:
            path = [path[round(i*(len(path)-1)/12)] for i in range(13)]
        diameter = 2 * data.bevel_depth
        for a, b in zip(path, path[1:]):
            axis = b - a
            index += 1
            if axis.length:
                yield (index, 'cylinder', spline.material_index, (a+b)*.5,
                       axis.to_track_quat('Z', 'Y').to_matrix(), Vector((diameter, diameter, axis.length)))


class Geometry:
    def __init__(self):
        self.cache = {}

    def sample(self, obj, unit):
        if obj.hide_render or obj.type not in {'MESH', 'CURVE'}:
            return
        data = obj.data
        static = not (data.shape_keys or data.animation_data or obj.modifiers)
        key = obj.original.as_pointer()
        parts = self.cache.get(key) if static else None
        if parts is None:
            if obj.type == 'CURVE':
                parts = list(tubes(obj))
            else:
                parts = list(fit_mesh(data))
            if static:
                self.cache[key] = parts
        world = obj.matrix_world
        linear = UP @ world.to_3x3()
        translation = UP @ world.translation
        materials = data.materials
        for index, kind, slot, point, axes, lengths in parts:
            center = (linear @ point + translation) * unit
            basis = linear @ axes
            x, y, z = (v.length * d * unit for v, d in zip(basis.col, lengths))
            if max(x, y, z) <= 1e-7:
                continue
            if basis.determinant() < 0:
                basis.col[0] = -basis.col[0]
            q = (basis @ TO_LOCAL).to_quaternion().normalized()
            size = (x, z, y)
            if kind == 'box' and z < .02 * min(x, y):
                kind = 'plane'
            material = materials[slot] if slot < len(materials) else None
            yield index, kind, material, center, q, size
