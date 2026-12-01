// Additions for the compact wire format only. Order is part of that format.
// A noun is used in both action and observation slots, so it must fit both.
const words = s => s.split(' ');
const actors = words('小赵 小钱 小孙 小李 小郑 小王 小吴 小何 小许 小杜 小沈 小冯 小贺 小邓 小罗 小姚');
const nouns = Object.fromEntries(Object.entries({
  翻旧书: '书页 封皮 扉页 漫画 折页 插图 题签 笔记 旧信 纸条 手账 书壳 影集 图册 诗稿 书函',
  水果摊: '西瓜 甜瓜 香瓜 蜜瓜 青梅 杨梅 杨桃 桑葚 柿子 橙子 油桃 柠檬 龙眼 荔枝 荸荠 金橘',
  备菜: '青椒 红薯 山药 大葱 菠菜 青菜 菜心 生菜 莲白 扁豆 豌豆 姜块 萝卜 芋头 芥菜 番茄',
  花架: '百合 三角梅 玫瑰 蜀葵 凤仙 栀子 吊兰 鸢尾',
  收雨具: '红伞 白伞 绿伞 黄伞 灰伞 旧伞 新伞 布伞 油纸伞 长柄伞 短柄伞 格子伞 儿童伞 大雨伞 条纹伞 斗篷',
  沏茶: '茶杯 茶盘 茶碟 茶海 小杯 陶杯 玻璃杯 长嘴壶 水壶 木盘 瓷碗 茶盒 瓷罐 提梁壶 托碟 茶针',
  借还书: '故事集 诗集 文集 文选 笔记集 随笔集 书信集 小说选',
  望远镜: '镜袋 镜头盖 连接线 电池盒 充电线 挂绳 工具盒 调焦轮',
}).map(([name, list]) => [name, words(list)]));
const expanded = new WeakMap();

export function denseLayout(layout, plot) {
  let slots = expanded.get(plot);
  if (!slots) {
    const [action, observation] = plot.frames;
    slots = new Map([[action[0], [...action[0], ...actors]]]);
    const extra = nouns[plot.name];
    if (extra) {
      slots.set(action[2], [...action[2], ...extra]);
      slots.set(observation[1], [...observation[1], ...extra]);
    }
    expanded.set(plot, slots);
  }
  return layout.map(part => slots.get(part) ?? part);
}
