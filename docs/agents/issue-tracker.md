# Issue tracker: GitHub

需求、规格和任务保存在 shuyuwu/GenshinLyre 的 GitHub Issues，
使用 gh CLI 操作。

## 操作约定

- 创建：gh issue create --title "..." --body-file <文件>
- 读取：gh issue view <编号> --json number,title,body,labels,comments
- 列表：gh issue list，按需使用 --state 和 --label。
- 修改正文：gh issue edit <编号> --body-file <文件>
- 评论：gh issue comment <编号> --body-file <文件>
- 添加或移除标签：gh issue edit <编号> --add-label "..."
  或 --remove-label "..."。
- 关闭：先发表评论说明原因，再执行 gh issue close <编号>。
  对已关闭的问题补充说明时，直接发表评论。

多行正文写入临时文件后通过 --body-file 提交。

每次会话首次创建问题前，用 gh repo view --json nameWithOwner
检查目标应为 shuyuwu/GenshinLyre；目标不符时先向用户确认。

## 父子关系与依赖

优先使用 GitHub 原生子问题和依赖关系。
使用前检查当前 gh 版本支持的命令。

若 CLI 不支持，使用 gh api 调用 GitHub 的子问题或依赖接口；
接口需要的问题数据库 ID 可通过以下命令取得：

gh api repos/shuyuwu/GenshinLyre/issues/<编号> --jq .id

若原生关系不可用：
- 子问题正文首行写 Part of #<父问题编号>，父问题维护任务列表。
- 被阻塞的问题正文写 Blocked by: #<编号>, #<编号>。

所有阻塞问题关闭后，任务才可开始。

## PRs as a request surface

**PRs as a request surface: no.**

## 技能操作语义

“发布到问题跟踪器”表示创建 GitHub Issue。
“获取相关任务”表示读取对应 Issue 及其标签、评论。

## Wayfinding operations

- Map：单个 Issue，标签为 wayfinder:map，
  正文维护 Notes、Decisions-so-far、Fog。
- 子任务：关联到 Map 的子问题，使用 wayfinder:research、
  wayfinder:prototype、wayfinder:grilling 或 wayfinder:task。
- 开始使用这些标签前，检查并创建缺失标签。
- Frontier：按 Map 顺序，选择首个未关闭、无人认领、
  无未关闭阻塞项的子任务。
- Claim：gh issue edit <编号> --add-assignee @me。
- Resolve：评论记录结果，关闭子任务，
  再向 Map 的 Decisions-so-far 添加结论和链接。
