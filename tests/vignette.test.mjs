import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { makePlan, compilePlan, goals } from '../mobile/story.mjs'

const cases = [
  ['记录生活','把落日留在窗边', /窗框/, /窗台/, /暮色/],
  ['记录生活','月光落在窗边', /夜色/, /月光/, /手影/],
  ['保存记忆','翻到那张旧照片', /旧照/, /指尖/, /整张照片/],
  ['表达感受','下班路上，雨把街灯晕开', /街灯/, /雨丝/, /倒影/],
  ['分享经历','第一次在山里醒来', /醒来/, /晨光/, /山/],
  ['娱乐大众','小狗的兜风日记', /耳朵/, /侧脸/, /窗外/],
  ['记录生活','周日的咖啡', /杯/, /波纹/, /端起/],
  ['分享经历','手作小物', /材料/, /成形/, /作品/],
  ['保存记忆','全家一起包饺子', /饺子皮/, /捏合/, /一行/],
  ['分享经历','旅行日记', /第一步/, /路标/, /抵达/],
  ['分享经历','周末旅行露营', /扎营/, /帐篷/, /看出去/],
  ['娱乐大众','我家宠物', /小脸/, /转过头/, /望向/],
  ['表达感受','雨夜', /街灯/, /雨丝/, /倒影/],
  ['表达感受','海边看日落', /夕阳/, /剪影/, /余晖/],
]

for (const [goal,note,...subjects] of cases) {
  test('three ordered shot prompts for ' + note, () => {
    const {steps} = makePlan(null,{goal,note})
    assert.equal(steps.length,3)
    steps.forEach(({title,tip},i) => {
      assert.match(title,subjects[i])
      assert.match(title,/^\p{Script=Han}{5,8}$/u)
      assert.match(tip,/^[^。！？]{1,45}。$/u)
    })
  })
}

test('specific advice preserves movement requests, shot choices and compiled tracks', () => {
  const program = JSON.parse(readFileSync(new URL('../mobile/example.json',import.meta.url)))
  const note = '先轻推，别左移，最后拉远'
  for (const goal of goals) {
    const base = makePlan(program,{goal,note})
    const styled = makePlan(program,{goal,note:'月光落在窗边，'+note})
    const controls = plan => plan.steps.map(({shotId,move,strength}) => ({shotId,move,strength}))
    assert.deepEqual(controls(styled),controls(base))
    assert.deepEqual(compilePlan(program,styled).scenes,compilePlan(program,base).scenes)
    assert.match(styled.steps[0].title,/窗框/)
  }
})

test('unknown subjects keep goal-specific shots and outdoor sunsets need no window', () => {
  for (const goal of goals) {
    const titles = note => makePlan(null,{goal,note}).steps.map(s => s.title)
    assert.deepEqual(titles('风筝'),titles(''))
  }
  assert.doesNotMatch(JSON.stringify(makePlan(null,{note:'海边看日落'}).steps),/窗/)
})
