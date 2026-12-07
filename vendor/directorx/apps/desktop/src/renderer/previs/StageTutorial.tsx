import { advanceTutorial, backTutorial, finishTutorial, setTutorialDemo, skipTutorial, skipTutorialStep,
  TUTORIAL_REQUIREMENTS, TUTORIAL_STEPS, tutorialStepComplete, useStageTutorial,
  type TutorialMilestone, type TutorialScope, type TutorialStep } from "./stage-tutorial";
import "./stage-tutorial.css";

const COPY: Record<TutorialStep, { title: [string, string]; body: [string, string]; hint?: [string, string] }> = {
  director: {
    title: ["先让导演搭建场景", "Let the Director set the scene"],
    body: ["在下方输入框发送准备好的请求，让导演创建练习场次。", "Send the prepared request below and let the Director create a practice scene."],
  },
  navigation: {
    title: ["熟悉视角移动", "Move around the scene"],
    body: ["点击视窗左下角的触控板图标，或点击 3D 画面后轻按 V。使用鼠标时，可以直接按住右键转向。", "Click the trackpad icon in the lower-left corner of the 3D view, or click the 3D view and tap V. With a mouse, hold RMB to look around."],
    hint: ["漫游时轻按空格可向前巡航。松开按键，单指滑动转向，再按空格停下。按 V 返回点选。", "In trackpad navigation, tap Space to cruise forward. Release the keys and steer with one finger. Tap Space to stop or V to return to selection."],
  },
  path: {
    title: ["给角色规划动线", "Plan a character’s route"],
    body: ["选中一个角色，在悬浮工具栏点击「规划动线」。", "Select a character and choose Plan route in its floating toolbar."],
    hint: ["按 V 漫游或按住右键移动视角。再次按 V 返回落点，按 Esc 结束规划。", "Press V for trackpad navigation or hold RMB to move the view. Press V again to resume placing points, then Esc to finish the route."],
  },
  motion: {
    title: ["为角色添加动作", "Add a character motion"],
    body: ["选中角色，打开左侧「动作」，将「行走（Walking）」拖到该角色的时间线轨道。", "Select a character, open Motions on the left, and drag Walking onto that character’s timeline row."],
    hint: ["动作控制身体姿态，规划动线控制角色走向哪里。点击动作片段可调整时长和事件描述。", "The motion animates the body; the route determines where it travels. Click the clip to edit its duration and event description."],
  },
  choreography: {
    title: ["统一编排场内运动", "Coordinate the scene’s motion"],
    body: ["开启顶部「运动编排」，一起查看角色动作、物体动线和机位运动，拖动片段对齐时间，拖动两端调整时长。", "Open Motion choreography at the top to see character actions, object routes and camera moves together. Drag clips to align their timing, or drag either edge to change their duration."],
  },
  camera: {
    title: ["进入机位安排镜头", "Compose a camera shot"],
    body: ["进入「机位模式」并选一台摄像机。在画面中按 V 漫游或按住右键构图。退出漫游后，用滚轮或焦距数字调焦。", "Enter Camera mode and choose a camera. Press V in the view for trackpad navigation or hold RMB to frame your shot. Outside trackpad navigation, use the wheel or focal-length field to adjust the lens."],
    hint: ["漫游或按住右键时，按 F 即可记录关键帧。下一帧的间隔默认 1 秒，可在机位面板调整。", "Press F to record a keyframe during trackpad navigation or while holding RMB. The interval defaults to one second and can be changed in the camera panel."],
  },
  preview: {
    title: ["看看实际拍摄的画面", "Review the filmed result"],
    body: ["打开「成片预演」，查看按镜头拍摄的画面。在预演的导出面板设置开始、结束秒数并导出白模视频；完成后，画布会自动获得视频参考卡。", "Open Program to review the actual camera shots. In the preview’s export panel, set start and end seconds and export the whitebox video. A video reference card will appear on the canvas when it finishes."],
    hint: ["本步只需打开预演；导出可以稍后再试。", "Opening the preview completes this step. You can try exporting later."],
  },
  complete: {
    title: ["开始自己的创作", "Make it your own"],
    body: ["全部功能已解锁，练习场次会保留。你可以继续调整；以后从画布添加新的导演台，会从空白场景开始。", "All tools are unlocked and your practice scene is retained. Keep editing, or add a new director stage from the canvas to start with an empty scene."],
  },
};
const MILESTONE_COPY: Record<TutorialMilestone, [string, string]> = {
  "demo-created": ["导演成功创建练习场景", "The Director creates the practice scene"],
  "navigation-look": ["漫游时单指轻滑，或按住鼠标右键转向", "Look with one finger during trackpad navigation, or hold RMB and move the mouse"],
  "navigation-move": ["漫游或按住右键时用 WASD 移动，Q 下降、E 上升", "Move with WASD during navigation or while holding RMB. Q descends and E rises"],
  "navigation-pan": ["漫游时双指滑动，或按住鼠标中键拖动平移", "Pan with two fingers during trackpad navigation, or drag with MMB"],
  "path-point": ["单击地面，放置一个定位点", "Click the ground to place a route point"],
  "path-stroke": ["按住左键画曲线路线，松开落点", "Hold LMB to draw a curved route; release to place it"],
  "path-time": ["滚动滚轮，调整下个点的到达时间", "Scroll to change the next point’s arrival time"],
  "motion-drop": ["将「行走（Walking）」拖到角色时间线上", "Drag Walking onto the character’s timeline"],
  "choreography-open": ["打开「运动编排」", "Open Motion choreography"],
  "camera-enter": ["进入「机位模式」", "Enter Camera mode"],
  "camera-key": ["添加一个机位关键帧", "Add a camera keyframe"],
  "preview-open": ["打开「成片预演」", "Open Program preview"],
};

export function StageTutorial({ scope, language, onCreateDemo }: {
  scope: TutorialScope; language: string; onCreateDemo?: () => void | Promise<void>;
}) {
  const state = useStageTutorial(scope);
  if (!state.isActive) return null;
  const zh = language.startsWith("zh"), text = (pair: [string, string]) => pair[zh ? 0 : 1];
  const copy = COPY[state.step], step = TUTORIAL_STEPS.indexOf(state.step), complete = state.step === "complete";
  const createDemo = async () => {
    try { await onCreateDemo?.(); }
    catch (error) { setTutorialDemo("error", error instanceof Error ? error.message : String(error), scope); }
  };
  return <aside className="stage-tutorial" data-testid="stage-tutorial" data-step={state.step}
    aria-label={zh ? "导演台入门" : "Stage tutorial"}>
    <header><span>{zh ? `导演台入门 · ${step + 1} / ${TUTORIAL_STEPS.length}` : `Stage tutorial · ${step + 1} / ${TUTORIAL_STEPS.length}`}</span>
      {!complete && <button type="button" data-testid="stage-tutorial-skip" onClick={skipTutorial}>{zh ? "跳过教程" : "Skip tutorial"}</button>}</header>
    <h2>{text(copy.title)}</h2>
    <p>{text(copy.body)}</p>
    {!!TUTORIAL_REQUIREMENTS[state.step].length && <ul aria-label={zh ? "本步操作" : "Step checklist"}>
      {TUTORIAL_REQUIREMENTS[state.step].map(milestone => {
        const done = state.milestones.includes(milestone);
        return <li key={milestone} data-milestone={milestone} data-complete={done}
          aria-label={`${done ? (zh ? "已完成：" : "Completed: ") : ""}${text(MILESTONE_COPY[milestone])}`}>
          <span aria-hidden="true">{done ? "✓" : "○"}</span><span>{text(MILESTONE_COPY[milestone])}</span>
        </li>;
      })}
    </ul>}
    {copy.hint && <p className="stage-tutorial-hint">{text(copy.hint)}</p>}
    {state.step === "director" && <>
      {onCreateDemo && state.demo.status !== "ready" && <button className="stage-tutorial-primary" type="button"
        data-testid="stage-tutorial-create-demo" disabled={state.demo.status === "creating"} onClick={() => void createDemo()}>
        {state.demo.status === "creating" ? (zh ? "导演正在搭建…" : "Creating the scene…")
          : state.demo.status === "error" ? (zh ? "重新创建练习场景" : "Retry creating the scene") : (zh ? "让导演创建练习场景" : "Ask the Director to create a scene")}
      </button>}
      {state.demo.status === "error" && <p role="alert">{state.demo.error || (zh ? "未能创建场景，请重试。" : "The scene could not be created. Please retry.")}</p>}
    </>}
    <footer>
      <button type="button" data-testid="stage-tutorial-back" disabled={step === 0} onClick={backTutorial}>{zh ? "上一步" : "Back"}</button>
      {complete ? <button className="stage-tutorial-primary" type="button" data-testid="stage-tutorial-finish" onClick={finishTutorial}>{zh ? "开始创作" : "Start creating"}</button>
        : <button className="stage-tutorial-primary" type="button" data-testid="stage-tutorial-next" disabled={!tutorialStepComplete(state)} onClick={advanceTutorial}>{zh ? "下一步" : "Next"}</button>}
    </footer>
    {state.step !== "director" && !complete && <button className="stage-tutorial-step-skip" type="button"
      data-testid="stage-tutorial-step-skip" onClick={skipTutorialStep}>{zh ? "跳过此步" : "Skip this step"}</button>}
  </aside>;
}
