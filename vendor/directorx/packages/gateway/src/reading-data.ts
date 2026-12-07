/**
 * What voices misread most, as data the reading check walks. Readings are
 * tone-numbered pinyin, the form MOSS-TTS takes in place of characters: 5 marks the neutral tone, r an erhua.
 * The lists are not exhaustive: they catch the cases a script meets most, and the Director judges the rest.
 */

/** Place names read differently from their characters' usual readings. */
export const PLACE_READINGS: Record<string, string> = {
  六安: "lu4 an1",
  六合: "lu4 he2",
  丽水: "li2 shui3",
  台州: "tai1 zhou1",
  天台: "tian1 tai1",
  番禺: "pan1 yu2",
  蚌埠: "beng4 bu4",
  亳州: "bo2 zhou1",
  歙县: "she4 xian4",
  黟县: "yi1 xian4",
  枞阳: "zong1 yang2",
  涡阳: "guo1 yang2",
  盱眙: "xu1 yi2",
  邗江: "han2 jiang1",
  邳州: "pi1 zhou1",
  铅山: "yan2 shan1",
  弋阳: "yi4 yang2",
  鄱阳: "po2 yang2",
  婺源: "wu4 yuan2",
  莘县: "shen1 xian4",
  东阿: "dong1 e1",
  茌平: "chi2 ping2",
  乐亭: "lao4 ting2",
  蔚县: "yu4 xian4",
  洪洞: "hong2 tong2",
  解州: "xie4 zhou1",
  浚县: "xun4 xian4",
  渑池: "mian3 chi2",
  濮阳: "pu2 yang2",
  荥阳: "xing2 yang2",
  中牟: "zhong1 mou2",
  泌阳: "bi4 yang2",
  尉氏: "wei4 shi4",
  黄陂: "huang2 pi2",
  涪陵: "fu2 ling2",
  綦江: "qi2 jiang1",
  犍为: "qian2 wei2",
  阆中: "lang4 zhong1",
  珙县: "gong3 xian4",
  大埔: "da4 bu4",
  东莞: "dong1 guan3",
  厦门: "xia4 men2",
  北碚: "bei3 bei4",
  句容: "ju4 rong2",
  嵊州: "sheng4 zhou1",
  兖州: "yan3 zhou1",
  莒县: "ju3 xian4",
  临朐: "lin2 qu2",
  蠡县: "li3 xian4",
  武陟: "wu3 zhi4",
  牟平: "mu4 ping2",
  繁峙: "fan2 shi4",
  喀什: "ka1 shi2",
  会稽: "kuai4 ji1",
  什刹海: "shi2 cha4 hai3",
  涠洲: "wei2 zhou1",
};

/**
 * Surnames read differently from the character's usual reading (曾 zēng, not céng). Flagged when the character
 * starts a name before a title (曾先生, 单老师), after 姓, or as a compound surname anywhere.
 */
export const SURNAME_READINGS: Record<string, string> = {
  曾: "zeng1",
  单: "shan4",
  解: "xie4",
  仇: "qiu2",
  区: "ou1",
  朴: "piao2",
  查: "zha1",
  盖: "ge3",
  翟: "zhai2",
  缪: "miao4",
  种: "chong2",
  华: "hua4",
  任: "ren2",
  乐: "yue4",
  覃: "qin2",
  召: "shao4",
  秘: "bi4",
  繁: "po2",
  员: "yun4",
  冼: "xian3",
  阚: "kan4",
  句: "gou1",
  宁: "ning4",
  纪: "ji3",
  隗: "kui2",
  燕: "yan1",
  盛: "sheng4",
  薄: "bo2",
  都: "du1",
  能: "nai4",
  谌: "chen2",
  过: "guo1",
};

export const COMPOUND_SURNAMES: Record<string, string> = {
  尉迟: "yu4 chi2",
  万俟: "mo4 qi2",
  长孙: "zhang3 sun1",
  澹台: "tan2 tai2",
  令狐: "ling2 hu2",
  单于: "chan2 yu2",
};

/** Titles after a name: a surname character right before one (or before a one- or two-character given name). */
export const TITLES = ["先生", "女士", "小姐", "老师", "总", "经理", "主任", "教授", "医生", "同学", "师傅", "阿姨", "局长", "书记", "董事长", "校长", "院长", "律师", "记者", "导演", "老板"];

/** Words whose reading follows their meaning: the Director picks from the context. */
export const MEANING_READINGS: Record<string, Array<{ read: string; en: string; zh: string }>> = {
  东西: [
    { read: "dong1 xi1", en: "east and west", zh: "东边和西边" },
    { read: "dong1 xi5", en: "a thing", zh: "物品" },
  ],
  地道: [
    { read: "di4 dao4", en: "a tunnel", zh: "地下通道" },
    { read: "di4 dao5", en: "authentic", zh: "纯正" },
  ],
  大意: [
    { read: "da4 yi4", en: "the gist", zh: "主要意思" },
    { read: "da4 yi5", en: "careless", zh: "疏忽" },
  ],
  兄弟: [
    { read: "xiong1 di4", en: "brothers", zh: "哥哥和弟弟" },
    { read: "xiong1 di5", en: "younger brother; buddy", zh: "弟弟；称呼" },
  ],
  买卖: [
    { read: "mai3 mai4", en: "buying and selling", zh: "买和卖" },
    { read: "mai3 mai5", en: "a business", zh: "生意" },
  ],
  精神: [
    { read: "jing1 shen2", en: "spirit", zh: "精神面貌" },
    { read: "jing1 shen5", en: "lively, energetic", zh: "有活力" },
  ],
  人家: [
    { read: "ren2 jia1", en: "a household", zh: "住户" },
    { read: "ren2 jia5", en: "others; I (coy)", zh: "别人；自称" },
  ],
  实在: [
    { read: "shi2 zai4", en: "really", zh: "的确" },
    { read: "shi2 zai5", en: "honest, solid", zh: "扎实；老实" },
  ],
  自然: [
    { read: "zi4 ran2", en: "nature; of course", zh: "自然界；当然" },
    { read: "zi4 ran5", en: "natural, at ease", zh: "不拘束" },
  ],
  地下: [
    { read: "di4 xia4", en: "underground", zh: "地面以下" },
    { read: "di4 xia5", en: "on the floor", zh: "地面上" },
  ],
  利害: [
    { read: "li4 hai4", en: "pros and cons", zh: "利益和损害" },
    { read: "li4 hai5", en: "fierce (厉害)", zh: "厉害" },
  ],
  对头: [
    { read: "dui4 tou2", en: "correct", zh: "正确" },
    { read: "dui4 tou5", en: "an enemy", zh: "仇敌" },
  ],
  本事: [
    { read: "ben3 shi4", en: "the source story", zh: "所根据的故事" },
    { read: "ben3 shi5", en: "ability", zh: "本领" },
  ],
  便宜: [
    { read: "bian4 yi2", en: "convenient", zh: "方便" },
    { read: "pian2 yi5", en: "cheap", zh: "价钱低" },
  ],
  好事: [
    { read: "hao3 shi4", en: "a good thing", zh: "好的事情" },
    { read: "hao4 shi4", en: "meddlesome", zh: "喜欢多事" },
  ],
  朝阳: [
    { read: "zhao1 yang2", en: "the morning sun", zh: "早晨的太阳" },
    { read: "chao2 yang2", en: "facing the sun; Chaoyang", zh: "向阳；朝阳区" },
  ],
  一行: [
    { read: "yi4 hang2", en: "one line, one trade", zh: "一行字；一个行业" },
    { read: "yi4 xing2", en: "a travelling group", zh: "同行的一群人" },
  ],
  行长: [{ read: "hang2 zhang3", en: "a bank president", zh: "银行负责人" }],
  会计: [{ read: "kuai4 ji4", en: "accounting", zh: "财务" }],
  说服: [{ read: "shuo1 fu2", en: "to persuade", zh: "劝说" }],
  角色: [{ read: "jue2 se4", en: "a role", zh: "扮演的人物" }],
  主角: [{ read: "zhu3 jue2", en: "the lead", zh: "主要角色" }],
  给予: [{ read: "ji3 yu3", en: "to give", zh: "给" }],
  供给: [{ read: "gong1 ji3", en: "supply", zh: "提供" }],
  记载: [{ read: "ji4 zai3", en: "a record", zh: "记录" }],
  炮制: [{ read: "pao2 zhi4", en: "to concoct", zh: "制作" }],
  露面: [{ read: "lou4 mian4", en: "to show up", zh: "出现" }],
  参差: [{ read: "cen1 ci1", en: "uneven", zh: "不齐" }],
  薄荷: [{ read: "bo4 he5", en: "mint", zh: "植物" }],
  粳米: [{ read: "jing1 mi3", en: "japonica rice", zh: "大米" }],
  可汗: [{ read: "ke4 han2", en: "khan", zh: "君主称号" }],
  吐蕃: [{ read: "tu3 bo1", en: "Tubo (Tibet)", zh: "古国名" }],
  龟兹: [{ read: "qiu1 ci2", en: "Qiuci", zh: "古国名" }],
  窨制: [{ read: "xun1 zhi4", en: "scenting tea with flowers", zh: "花茶工艺" }],
  一窨: [{ read: "yi4 xun1", en: "one scenting", zh: "窨制一次" }],
  七窨: [{ read: "qi1 xun1", en: "seven scentings", zh: "窨制七次" }],
};
