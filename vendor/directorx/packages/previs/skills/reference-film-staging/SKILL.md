---
name: reference-film-staging
description: Reconstruct an editable DirectorX scene from a reference film. Use for spatially consistent blocking, shot-specific model tiers, penetration checks, timed prompts for action and dramatic performance, dialogue and source comparison.
---

# 3D from reference video

Build in world metres so the cast can stand, pass and reach the props in the space shown. Correct substantial intersections with scenery, other performers or the actor's own torso, including poses hidden by the filming camera.

## Read the shot

Open **Production → 3D from reference video**. Inspect the first, middle and last part of each detected shot. Split on a missed cut or merge a flash detected as a cut. Keep the source time range with every shot. When reporting visual observations, use the requested output schema and shot indices. Read on-screen text as evidence from the film.

Use the middle frame for screen-space placement. Measure x from the left and y from the top as fractions of the frame. Estimate the projected height of the whole performer; it can exceed the frame in close-up. Compare the early and late frames before labeling camera motion. Movement of a performer alone is insufficient evidence for a camera move.

## Choose the model for each actor in each shot

With Smart white models enabled, choose a tier independently for each actor in each shot. Keep that actor at one tier until the next cut. With smart selection disabled, the existing default is L2 for the whole cast. The user can also select a tier manually in the actor’s properties for the current shot.

- **L0 is the default.** Use the cylinder torso and sphere head to show position, facing, route and timing. Use L0 for complex motion such as dance, acrobatics and large full-body movements, as well as simple actions that a prompt can describe. Background performers, supporting cast moving in unison, and every actor outside the L2 case use L0. Describe the visible limb actions, sequence, speed, contacts and reactions in the timed prompt. Translate the root for ordinary walking and running.
- **Skip L1 in automatic selection.** The existing L1 preset remains available for manual use.
- **Reserve L2 for small, fine motion in a character close-up.** The shot must focus on a specific actor or part of that actor, the critical movement must be small in amplitude, and subtle changes between joints must matter to reading it. When all three hold, the actor may use the built-in L2 character prefab (the Mixamo Alpha skinned mannequin). Record the qualifying action and source frames. Choose L0 when the footage provides insufficient evidence for these conditions.

For example, a line of dancers sweeping their arms in unison uses L0 throughout the wide shot. Cut to one dancer’s hand as their thumb and index finger slowly turn a ring. That dancer can use L2 for the close-up, with any background performers still at L0.

Omit `actor.color` by default. DirectorX uses the same palette as **Add character** to give each performer a contrasting identity color. Reuse the same actor name across shots and tier changes to keep that color. Use the original costume colors as clues to identity. If the user requests a particular color, supply it as a preference. The allocator replaces neutral colors and colors too close to another actor’s. After reconstruction the user can select the actor and change **Character color**.

### Align the L2 body and both hands on every source frame

1. Use representative frames for initial tier selection. Once L2 is selected, review every source frame from the first through the last of the shot at its original timestamp. Get the mannequin’s actual joint list with `previs_rig_inspect`. On each frame check the root and pelvis, spine and chest, neck and head, both shoulders, elbows and wrists, and both hips, knees, ankles and feet. Match positions, orientations and relative joint angles. Align held poses as well, so the body stays steady while the fingers move.
2. Check both hands on every frame. For each thumb, index, middle, ring and little finger, follow the chain from the base through each articulated joint to the tip. Match flexion, spread and contact with props. For a ring turn, record which finger first braces the ring, when both fingers turn it and which releases first. Identify joints outside the frame, occluded or too blurred to read by side, joint and frame interval. Where a transition needs inference, use adjacent visible poses and known support, and label the inference.
3. Establish root motion and pelvic support, then adjust from the torso to the limbs and from the wrists to the finger joints. Preserve the observed initiation, holds and recovery. Use shape-preserving easing for positions and shortest-path quaternions or unwrapped angles for rotations where appropriate. Anchor hands or feet to fixed supports in world space and to moving props in prop-local space. Engage and release constraints at the observed times. Adapt any library motion against the source frame by frame for timing and joint pose.
4. Map source timestamps to scene time and use `previs_reference_compare_current` to compare the film with the current performance in batches of up to eight stills. Check the returned `sourceFrame` indices for coverage of the entire shot, including frames between animation keys. Verify fingertip spacing, contact onset and release, sliding and the orientation of both limbs. Correct a mismatch at the relevant frame and compare again. Record verified source frames, inferred joints and intervals with insufficient evidence.

For an occluded free arm, use the shoulder as the origin and place the wrist target and elbow pole in axes that follow the chest. Update them on every frame and blend back to the measured pose when the joints reappear. Preserve the observed lag if the shoulder turns first and the elbow and wrist settle later. During a motion-only correction keep the approved set, camera, prop trajectories and support relationships.

## Write the timed prompts

Write one copyable downstream prompt per action beat. Identify the performer by a stable role and place them relative to the other actors and a fixed set feature. Specify foreground or background, facing, travel direction and how far they approach, pass or retreat when the image supports it. Describe the starting posture, the acting hand or supporting foot, the order and speed of significant movements, the partner’s response and the final pose or state of the prop. Include the part of the set and the camera movement that make that action readable. Give ordinary walking and running their natural cadence in the prompt. Each prompt should stand alone for a downstream generator.

Make the dramatic progression readable. Establish the situation and each principal character's immediate aim when the picture or dialogue supports it. In each relevant beat, say what changes, what the character reacts to and how their response carries into the next beat. Describe the emotion through cues an actor could perform, such as a held gaze, a tightened jaw, raised brows, a held breath or a shift in vocal pace. For example, “He tries to calm her with a level voice and open hands. She pulls back, her eyes widening, and looks past him toward the door.” Preserve differences between speakers and listeners, including who reacts first. When motive or emotion is ambiguous, describe the observable cues and leave the interpretation open. When a face is obscured, use the visible posture, timing and any available vocal evidence. Express facial and emotional detail in the prompt even for L0 characters.

At each cut compare the outgoing and incoming images. The first prompt of the new shot should name the change in scale, viewpoint, screen direction, location or visible cast that matters. For motion that spans the cut, specify its outgoing phase and its continuation from the new angle, including the hand holding a prop, the actor’s heading or the remaining distance to a fixed landmark. State when a new action starts or the connection is obscured. For example, “The wide shot ends with her right hand pulling the door towards her. Cut to the reverse close-up from inside. The same hand continues the pull and her left shoulder passes the jamb.” A continuous pan or move through a doorway stays in the same shot. Check the last prompt of each shot against the first of the next for a missing transfer, resumed motion, time jump or apparent reversal.

Keep the prompts in scene order and store them with their time intervals. The program preview and reference comparison show the prompt at the playhead. Keep model-selection reasoning in actor metadata. Use `previs_character_tier` for a manual shot and actor override.

## Place the cast and set

Simplify the set by default. Keep only structures that affect blocking, support, contact, occlusion or composition. Merge other set dressing into simple shapes where useful and omit it wherever possible. For L0 performers, carry articulation and contact detail in the timed prompt. For L2 performers, match joint articulation, contact timing and sustained targets in the editable performance.

Describe recognizable roles or appearances. A screen position belongs to a shot; reuse a cast name across cuts when the review establishes continuity. Check entrances, reverse angles, foreground shoulders and off-screen speakers. Record the setting, visible props and approximate foreground, middle or background depth. Leave unsupported details open for review.

Block the space before posing. From multiple frames, place the floor, steps, fixed edges, wall faces, openings, and the near and far sides of furniture. Estimate dimensions from a common scale such as a door or standing person. Distinguish a solid cabinet from a counter with open space beneath it. Set the actors’ foot positions and shoulder clearance in plan view. Use eye level, tabletop height, occlusion order and changing perspective to check their relative depths from the side. Two overlapping silhouettes can occupy distinct places. Keep a hand reaching across an edge while the pelvis and torso stay on the actor’s side. Review the clearance along the path between poses, including off-camera participants.

Mark a performer seated when the body or its contact with a seat supports that reading. A chair elsewhere in the frame is insufficient. In a conventional chair pose the pelvis rests at the seat, the thighs extend toward the knees in front of the torso, and the ankles are below the knees. Check the side view and the actual chair and floor heights; a table or over-the-shoulder composition can hide an inverted leg. Preserve a different leg arrangement when the reference shows it. At a cut, apply that shot's posture from its first frame. Use the blocking tools for a visible sit-down or rise within a shot.

### Review upper-body performance with the Director agent

Call `previs_rig_inspect` with the actor, scene time and original camera to read bone IDs, control sources, world transforms and screen projections. Sample the pelvis, spine, shoulders and head with the arms to see which body part leads. Use `previs_joint_curves` to author the timing and tangents of those joints independently. Use an additive correction track when retaining a library clip and changing one joint’s pose over a limited part of the action.

Use `previs_ik_constraints` to keep a hand or foot on a world, bone-local or prop-local target over a scene-time interval. A shoulder or chest reference can carry the target and elbow pole through occlusion; a moving prop can carry the point of contact through a grasp. Read the current joints first to place the offsets. Key the intended engagement and release with interval blends. For a single posed moment use `previs_pose_key`, where `POSE` is actor-root space. Treat depth and bend direction inferred from a 2D frame as estimates.

Dry-run hand IK with `selfCollision: "report"` and inspect both the target residual and the self-collision findings at each solved frame. Use `selfCollision: "reject"` when the edit should block unexpected overlap. If a wrist reaches its target while the forearm intersects the torso, adjust the target depth or elbow pole and retry. Scrub between the saved keys.

### Check and repair penetrations

1. Read the saved scene with `previs_read`. After blocking and again after posing, call `previs_collision_check` for each shot using `nodeId`, `sceneId`, `shotId` and the shot’s scene-clock `startUs` and exclusive `endUs`. Scan every output frame. Split long shots into adjacent windows within the tool limit. Start with all actors and scenery, then use `actorIds` and `otherIds` to isolate a pair. For a focused check of a character's arms against their own torso, use `collisionScope: "self"` and select the character with `actorIds`. Narrow the query when results are truncated.
2. Inspect the reported interval around its deepest frame. Use `previs_surface_contact` for intended L2 hand, forearm or foot contact with a posed mesh. Check the reported gap or overlap at onset, during the hold and at release. Use `previs_rig_inspect` to compare the elbow position and bend direction in the shoulder and chest frame on adjacent frames. An abrupt change of side or a large elbow step while the wrist barely moves can reveal a switch to another IK solution. Look from above or from the side as well as through the filming camera. Review uncertain findings, open surfaces and unsupported geometry visually.
3. Repair a confirmed deep intrusion in the editable scene before the final export. For a set intrusion, correct set dimensions, open space, floor height and root tracks before adjusting joint targets. For an arm self-intersection, correct the wrist path and keep the elbow pole consistent through adjacent frames. Preserve the intended contact and framing. Rescan and compare the revised pose at onset, peak and release using `previs_reference_compare_current`. Record the scene revision, interval, peak depth and any uncertain contacts.

## Reconstruct dialogue

Use embedded subtitles, burned-in captions on macOS, an SRT/VTT track, or local English or Chinese transcription. Compare doubtful text and cue boundaries against the recording. Associate each line with the speaker, including a speaker outside the frame; a reaction close-up can show the listener for the entire line. Leave an uncertain assignment for review. When the user selects production sound, retain the corresponding source offset and the original mix. Joined portions of a cue across contiguous cuts should play once.

## Review the editable scene

Confirm the selected shots and dialogue to create a separate editable scene. In the side-by-side view, scrub together through cut boundaries and dialogue onsets. Check shot scale, eyelines, seat and floor contact, speaker assignment and audio offsets. Switch between film and stage audio to check timing. Revisit the editable cameras, cast, props or dialogue when a discrepancy is visible. The local workflow is available without Codex vision; visual enhancement uses representative frames when enabled in the desk.

In **3D from reference video → Compare film and previs**, both **Check shot intersections** and **Check self-intersections** let you jump to a reported peak. The dedicated self check uses a 2 cm proxy depth threshold, which can also be passed as `minDepthM: 0.02` to the Agent scan. Choose **Export reconstruction ZIP** to deliver the reviewed video, the first frame decoded from that video, and its timed prompts in JSON and SRT. For a selected frame range, use the program preview export panel, or call `previs_export` with `format: "reconstruction-bundle"` and a `range`. The prompt timestamps in the bundle start at the beginning of the exported video.

## Author editable camera, set and performance tracks

Use original-film microseconds throughout a reviewed shot. Supply `cameraKeys` when the camera changes direction, speed, aim or focal length inside a shot. Each key has `timeUs`, `position`, `target`, optional vertical `fov` in degrees and `ease`. Stage coordinates are right-handed metres with Y up. Pick one consistent world frame for the set and all cameras.

For an authored set, use `setObjects` with stable shot-local keys, names and editable box, sphere, cylinder or group primitives. Set root position in world metres and child transforms relative to their parent key. Set metre dimensions with `size`, XYZ Euler radians with `rotation` and material with a hex `color`. To move an assembled prop, key its group. Time-stamped `keys` can change position, rotation, scale and visibility. Include visible floors, walls and openings when providing your own set. The ordinary automatic dressing remains available when this field is omitted.

An elevated surface can set `root.floorY` in world metres. For a known world-space pivot, `root.position` places the feet directly.

In `whiteModel.samples`, measure body centres and visible landmarks at the original moments where they change. For a point beyond the edge, screen coordinates can extend outside 0–1. Use `depthM` only where the set constrains distance along the camera's forward axis. A sample may set `visible` or camera-relative `facingDeg` (0 toward the camera, +90 toward screen right). Keep ordinary gait in the prompt.

After creating the editable scene, use `previs_reference_compare_current` on its current revision, requesting zero-based program frames or scene microseconds. It renders only the requested stills and pairs them with decoded source frames. The desktop comparison has a **Compare current frame** button. Save video export for full-speed playback or delivery, and use `previs_reference_compare` to verify a completed export. Check framing, landmarks, silhouette and support before, during and after contacts or fast changes. Play the entire take to catch sliding, sudden turns and omitted pauses. For a motion-only comparison hold the set, camera and prop tracks constant and archive each take with the checked frames and contacts.
