(function () {
  const S = {
    zh: {
      'nav.scout': 'X 侦察', 'nav.cands': '候选与逆向', 'nav.skills': '蒸馏与我的技能', 'nav.library': '资源库', 'nav.settings': '设置',
      'scout.title': '在 X 上找技法', 'scout.sub': 'Claude 在一个你看得见的浏览器窗口里搜索 X，把值得学的帖子存成候选，App 自动下载视频、拆镜头并逆向成模板卡。它只读不写：点赞、转发、回复、关注一律会先问你。',
      'scout.brief': '想找什么', 'scout.briefPh': '例：Seedance 2.5 的一镜到底运镜技巧；用 AI 做产品广告的转场；毛绒质感的萌宠旅行 vlog……',
      'scout.max': '最多候选', 'scout.login': '打开侦察浏览器（先登录 X）', 'scout.start': '开始侦察', 'scout.stop': '停止',
      'scout.log': '过程', 'scout.found': '本次找到', 'scout.ask': 'Claude 需要你操作', 'scout.answer': '我处理好了，继续', 'scout.answerPh': '可选：补充说明',
      'scout.idle': '空闲', 'scout.running': '侦察中', 'scout.noKey': '还没有设置 API Key，先去「设置」。',
      'cands.title': '候选与逆向', 'cands.add': '添加', 'cands.urlPh': '粘贴 X 帖子 / YouTube / 视频直链', 'cands.file': '导入本地视频', 'cands.note': '想学什么（可选）',
      'cands.empty': '还没有候选。去「X 侦察」找，或在上面粘贴链接。', 'cands.pick': '选择左侧的一个候选。',
      'cand.source': '来源', 'cand.shots': '镜头', 'cand.frames': '关键帧', 'cand.card': '模板卡', 'cand.draft': 'SKILL.md 草稿', 'cand.review': '你的评审',
      'cand.rating': '评分', 'cand.approve': '满意，可用于蒸馏', 'cand.notes': '评审意见（会用于重新逆向和蒸馏）',
      'cand.save': '保存评审', 'cand.revise': '按意见重新逆向', 'cand.rerun': '重新下载并分析', 'cand.reverse': '逆向', 'cand.reveal': '打开文件夹', 'cand.delete': '删除', 'cand.stop': '停止',
      'cand.techniques': '可迁移技法', 'cand.structure': '结构', 'cand.prompts': '提示词模板', 'cand.plan': '复刻步骤', 'cand.tools': '可能的工具', 'cand.unknown': '不确定的地方',
      'cand.version': '版本',
      'status.new': '新建', 'status.downloading': '下载中', 'status.downloaded': '已下载', 'status.analyzing': '分析中', 'status.analyzed': '已分析', 'status.reversing': '逆向中', 'status.reversed': '已逆向', 'status.error': '出错',
      'skills.title': '蒸馏技能', 'skills.sub': '勾选你满意的逆向结果，Claude 把它们合成一个正式的 skill（SKILL.md + 模板 + 来源说明），可以安装到 Claude Code 或导出 zip。',
      'skills.pick': '用于蒸馏的候选', 'skills.noApproved': '还没有标记为满意的候选。在「候选与逆向」里评审后再来。', 'skills.intent': '这个 skill 应该是什么（可选）',
      'skills.update': '更新已有技能', 'skills.new': '新建技能', 'skills.distill': '蒸馏', 'skills.mine': '我的技能', 'skills.none': '还没有蒸馏出的技能。',
      'skills.install': '安装到 Claude Code', 'skills.export': '导出 zip', 'skills.reveal': '打开文件夹', 'skills.delete': '删除', 'skills.installed': '已安装到',
      'lib.title': '资源库', 'lib.sub': '随 App 附带的技能：工艺 7 维、题材工作流、模板引擎和 149 条导演规则。可以直接安装，或复制到「我的技能」再改。',
      'lib.install': '安装', 'lib.fork': '复制到我的技能', 'lib.files': '文件', 'lib.installedBadge': '已安装', 'lib.remote': '共享技能库', 'lib.remoteSub': '从团队或社区发布的在线技能库安装。下载的包只允许包含文本技能文件，并按目录给出的 sha256 校验。', 'lib.feeds': '技能库地址（每行一个 catalog.json）', 'lib.noDigest': '无校验值', 'lib.search': '搜索技能',
      'set.title': '设置', 'set.key': 'Anthropic API Key', 'set.keyPh': 'sk-ant-…（保存在系统钥匙串）', 'set.saveKey': '保存 Key', 'set.test': '测试连接', 'set.base': 'API 地址（可选，留空用官方）', 'set.auth': '认证方式',
      'set.model': '模型', 'set.scoutEffort': '侦察 effort', 'set.analysisEffort': '逆向 / 蒸馏 effort', 'set.language': '输出语言', 'set.maxCands': '每次最多候选', 'set.maxTurns': '每次最多轮数', 'set.maxFrames': '每条视频关键帧数',
      'set.auto': '侦察到的候选自动逆向', 'set.hosts': '侦察浏览器允许的额外网站', 'set.workspace': '工作区', 'set.skillsDir': '技能安装目录', 'set.tools': '本机工具', 'set.save': '保存设置', 'set.pick': '选择…',
      'set.ffmpegMissing': '没找到 ffmpeg：brew install ffmpeg', 'set.ytdlpMissing': '没有 yt-dlp（可选，用于 YouTube / B 站等）：brew install yt-dlp', 'set.keyHint': '也可以在终端运行 ant auth login 登录 Claude Console，或设置 ANTHROPIC_API_KEY。',
      'common.saved': '已保存', 'common.done': '完成', 'common.error': '出错了', 'common.confirmDelete': '确定删除？',
    },
    en: {
      'nav.scout': 'X Scout', 'nav.cands': 'Candidates', 'nav.skills': 'Distill & skills', 'nav.library': 'Library', 'nav.settings': 'Settings',
      'scout.title': 'Find techniques on X', 'scout.sub': 'Claude searches X in a browser window you can watch, saves posts worth learning from, and the app downloads, cuts and reverse-engineers each video into a template card. It is read-only: any like, repost, reply or follow asks you first.',
      'scout.brief': 'What to look for', 'scout.briefPh': 'e.g. one-take camera moves with Seedance 2.5; transitions for AI product ads; plush-style pet travel vlogs…',
      'scout.max': 'Max candidates', 'scout.login': 'Open scout browser (log in to X first)', 'scout.start': 'Start scouting', 'scout.stop': 'Stop',
      'scout.log': 'Activity', 'scout.found': 'Found this run', 'scout.ask': 'Claude needs you', 'scout.answer': 'Done, continue', 'scout.answerPh': 'Optional note',
      'scout.idle': 'Idle', 'scout.running': 'Scouting', 'scout.noKey': 'No API key yet — open Settings first.',
      'cands.title': 'Candidates & reverse engineering', 'cands.add': 'Add', 'cands.urlPh': 'Paste an X post, YouTube link or direct video URL', 'cands.file': 'Import a local video', 'cands.note': 'What to learn (optional)',
      'cands.empty': 'No candidates yet. Run the scout or paste a link above.', 'cands.pick': 'Pick a candidate on the left.',
      'cand.source': 'Source', 'cand.shots': 'Shots', 'cand.frames': 'Keyframes', 'cand.card': 'Template card', 'cand.draft': 'SKILL.md draft', 'cand.review': 'Your review',
      'cand.rating': 'Rating', 'cand.approve': 'Approved for distilling', 'cand.notes': 'Review notes (used when revising and distilling)',
      'cand.save': 'Save review', 'cand.revise': 'Revise with my notes', 'cand.rerun': 'Re-download and analyse', 'cand.reverse': 'Reverse-engineer', 'cand.reveal': 'Show folder', 'cand.delete': 'Delete', 'cand.stop': 'Stop',
      'cand.techniques': 'Transferable techniques', 'cand.structure': 'Structure', 'cand.prompts': 'Prompt templates', 'cand.plan': 'Reproduction plan', 'cand.tools': 'Likely tools', 'cand.unknown': 'Open questions',
      'cand.version': 'Version',
      'status.new': 'new', 'status.downloading': 'downloading', 'status.downloaded': 'downloaded', 'status.analyzing': 'analysing', 'status.analyzed': 'analysed', 'status.reversing': 'reversing', 'status.reversed': 'reversed', 'status.error': 'error',
      'skills.title': 'Distill a skill', 'skills.sub': 'Tick the reverse-engineered results you are happy with; Claude merges them into one finished skill (SKILL.md, templates, sources) that you can install into Claude Code or export as a zip.',
      'skills.pick': 'Candidates to distill', 'skills.noApproved': 'No approved candidates yet. Review some under Candidates first.', 'skills.intent': 'What this skill should be (optional)',
      'skills.update': 'Update existing skill', 'skills.new': 'New skill', 'skills.distill': 'Distill', 'skills.mine': 'My skills', 'skills.none': 'No distilled skills yet.',
      'skills.install': 'Install into Claude Code', 'skills.export': 'Export zip', 'skills.reveal': 'Show folder', 'skills.delete': 'Delete', 'skills.installed': 'Installed to',
      'lib.title': 'Library', 'lib.sub': 'Skills that ship with the app: seven craft dimensions, genre workflows, template engines and a 149-rule director playbook. Install them as they are, or copy one into My skills to change it.',
      'lib.install': 'Install', 'lib.fork': 'Copy to My skills', 'lib.files': 'Files', 'lib.installedBadge': 'installed', 'lib.remote': 'Shared libraries', 'lib.remoteSub': 'Install from a skill library your team or the community publishes. A downloaded package may contain text skill files only, and is checked against the sha256 in the catalog.', 'lib.feeds': 'Library URLs (one catalog.json per line)', 'lib.noDigest': 'no digest', 'lib.search': 'Search skills',
      'set.title': 'Settings', 'set.key': 'Anthropic API key', 'set.keyPh': 'sk-ant-… (stored in the system keychain)', 'set.saveKey': 'Save key', 'set.test': 'Test connection', 'set.base': 'API base URL (optional; blank = Anthropic)', 'set.auth': 'Auth header',
      'set.model': 'Model', 'set.scoutEffort': 'Scout effort', 'set.analysisEffort': 'Reverse / distill effort', 'set.language': 'Output language', 'set.maxCands': 'Max candidates per run', 'set.maxTurns': 'Max turns per run', 'set.maxFrames': 'Keyframes per video',
      'set.auto': 'Reverse-engineer scouted candidates automatically', 'set.hosts': 'Extra sites the scout browser may open', 'set.workspace': 'Workspace', 'set.skillsDir': 'Skills install folder', 'set.tools': 'Local tools', 'set.save': 'Save settings', 'set.pick': 'Choose…',
      'set.ffmpegMissing': 'ffmpeg not found: brew install ffmpeg', 'set.ytdlpMissing': 'yt-dlp not found (optional, for YouTube etc.): brew install yt-dlp', 'set.keyHint': 'You can also run `ant auth login` in a terminal to sign in to the Claude Console, or set ANTHROPIC_API_KEY.',
      'common.saved': 'Saved', 'common.done': 'Done', 'common.error': 'Error', 'common.confirmDelete': 'Delete this?',
    },
  };
  let lang = localStorage.getItem('sslab.lang') || (navigator.language.startsWith('zh') ? 'zh' : 'en');
  window.i18n = {
    t: (k) => (S[lang] && S[lang][k]) || S.en[k] || k,
    get lang() {
      return lang;
    },
    toggle() {
      lang = lang === 'zh' ? 'en' : 'zh';
      localStorage.setItem('sslab.lang', lang);
    },
  };
})();
