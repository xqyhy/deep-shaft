<div align="center">

<img src="docs/shots/title.png" alt="深井 · DEEP SHAFT 标题界面" width="100%">

<br/>

# 深井 · DEEP SHAFT

**可破坏像素地形 · 七元素与十九条反应 · 武器模组编程**

Noita × 元气骑士 风格的 2D 肉鸽

<br/>

![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178c6?style=flat-square&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-18-61dafb?style=flat-square&logo=react&logoColor=black)
![Canvas2D](https://img.shields.io/badge/Canvas-2D-f7931e?style=flat-square)
![零依赖](https://img.shields.io/badge/美术-零图片资源-22c55e?style=flat-square)
![零依赖](https://img.shields.io/badge/音效-零音频文件-22c55e?style=flat-square)
![License](https://img.shields.io/badge/License-MIT-22c55e?style=flat-square)

</div>

---

## 你要做的只有一件事：往下挖

> 井不是矿，是一台**记录机**。
> 前六次下潜的人各留了一份记录。你是第七次 —— 不是第七个人，是第七**次**。

挖下去，读他们留下的档案，看看这台机器究竟在记什么。

<img src="docs/shots/floor-3.png" alt="第 3 层 熔岩地心" width="100%">

---

## 六层矿井，每层一套环境语言

| 层 | 名称 | 环境特征 |
|:--:|---|---|
| **Ⅰ** | 渗水油矿 | 油火连爆 · 水体导电 |
| **Ⅱ** | 腐蚀毒沼 | 低重力遗迹 · 强酸融地 |
| **Ⅲ** | 熔岩地心 | 火山余烬 · 浇冷熔岩核心 |
| **Ⅳ** | 水晶穹顶 | 全域导电 · 矿晶喷发 |
| **Ⅴ** | 机械废都 | 酸融合金 · 哨兵护盾 |
| **Ⅵ** | 深渊核心 | 七元素同场 · 深渊之眼 |

六层各自有一套完整的美术色表（岩层色阶 / 风化壳 / 矿脉 / 砌体 / 背墙 / 灯光），
全部定义在 `BIOME_VISUALS`。同一栋建筑在不同层，读起来是不同年代的。

<img src="docs/shots/biomes.png" alt="六层美术色表" width="100%">

<img src="docs/shots/floor-6.png" alt="第 6 层 深渊核心" width="100%">

---

## 七元素 · 十九条反应

<p align="center">
  <code>火</code> &nbsp;·&nbsp; <code>水</code> &nbsp;·&nbsp; <code>油</code> &nbsp;·&nbsp; <code>酸</code> &nbsp;·&nbsp; <code>电</code> &nbsp;·&nbsp; <code>冰</code> &nbsp;·&nbsp; <code>汽</code>
</p>

命中时若目标身上已有状态、且与本次元素凑成一对，触发**元素反应**：
清掉前置状态（防止滚雪球），播放独立的名字与颜色。
**对敌人和玩家同时生效** —— 你也会被冻成冰棍，或者烤成蛋挞。

<img src="docs/shots/element-reactions.png" alt="十九条元素反应总表（按倍率排序）" width="100%">

十五个双元素组合 + 两个三元素组合。最高 <code>2.80×</code>（冷热冲击：冰+火+电），
最低 <code>0.40×</code>（分层：油+水）—— 低倍率不代表弱，它们换来的是**控制**：
清掉你身上的燃烧、留下油布场、把水改成蒸汽。

<img src="docs/shots/reaction.png" alt="冰缓与烫伤状态" width="100%">

---

## 八把武器 · 二十七个模组

<img src="docs/shots/weapons.png" alt="八把武器像素图" width="100%">

<img src="docs/shots/weapons-slots.png" alt="武器槽位与蓝耗" width="100%">

每把枪有 **2–5 个槽位**，装模组改变弹道。模组分四族：

<img src="docs/shots/mods.png" alt="二十七个模组按族分类" width="100%">

| 族 | 数量 | 作用 |
|:--:|:--:|---|
| **元素弹头** | 12 | 把子弹变成一块材料（火焰 / 水 / 油 / 酸 / 电 / 霜 / 毒 / 冰 / 冰锥 / 蒸汽 / 引火 / 浸水） |
| **弹道改造** | 9 | 改数量、散射、口径、穿透、蓄能；含命中触发（递归最多 3 层）与反应催化 |
| **双元素复合** | 3 | 一发同时带两种元素：蒸汽双弹 / 卤水双弹 / 双极弹 |
| **地标遗物** | 3 | 每个大地标只出一次，全局唯一 |

> 破旧手枪是 0 蓝耗保底副武器，不破坏地形；拆迁火箭筒会真把脚下的地挖穿。

---

## 九种敌人 · 按层深成长

<img src="docs/shots/enemies.png" alt="敌人像素图（两帧并排）" width="100%">

<img src="docs/shots/enemy-roster.png" alt="敌人血量、首次出现层与成长率" width="100%">

血量按 `base × min(cap, 1 + A × (depth − 1))` 逐层递增，A 与 cap 每个兵种不同 ——
浅层怪和深层怪不是同一套数值换个皮。两个 BOSS 的 A = 0，**不吃层深缩放**。

---

## 故事线：第七号井

<img src="docs/shots/descender.png" alt="下行者" width="100%">

每层 3 份档案，落在指定建筑里；**收满一层 3 份 → 血瓶上限 +1**。
按 `C` 打开档案柜按人查看，未解锁显示 `▓▓▓`。

地标里站着一个**下行者** —— 一个背对你的人。他能读出你读了几份档案：

| 你读了几份 | 他的态度 |
|:--:|---|
| `0–1` | 陌生人。**30 HP** 换一件模组 |
| `2` | 他认出你。多给一个免费问题（每层一次） |
| `3` | 「第七句」。降价到 **20 HP**，还能花 **40 HP** 让他**标出通往井梯的航线** |

<img src="docs/shots/reveal.png" alt="下行者标出的航线" width="100%">

---

## 安全房：四选一

清空本层后井梯解锁，站到井口按 `E`：

| 选项 | 效果 |
|---|---|
| 🎲 模组 A / 模组 B | 随机抽两个模组，各占一个选项 |
| 🔫 武器 | 优先给本局还没拿过的武器，可指定替换哪个槽 |
| 💎 蓝量强化水晶 | 蓝量上限 **+20**（封顶 200），立即回满 |

<img src="docs/shots/saferoom.png" alt="安全房选项" width="100%">

> 水晶是给模组流准备的：装到第 3–4 个模组后一次齐射就空蓝，光换武器解决不了。

---

## 目标与连杀

<table>
<tr><td width="50%" valign="top">

**四条目标** · 达成即发奖励且只发一次

- [ ] 下潜到第 6 层
- [ ] 集齐 18 份档案
- [ ] 触发 5 次元素反应
- [ ] 完成 3 次地标清剿

</td><td width="50%" valign="top">

**连杀**

- 4 秒内再杀 → 连杀 +1
- 每 5 连杀回 **1 个血瓶**
- 断连减半不清零 —— 不逼你一直绷着

</td></tr>
</table>

---

## 操作

| 键 | 作用 |
|---|---|
| `A` / `D` | 左右移动 |
| `W` / `空格` | 跳跃 · 空中长按喷气悬停 |
| `鼠标左键` | 朝准星射击 |
| `1` / `2` / `Q` | 切换主副武器 |
| `E` | 交互（开箱 / 读档案 / 推闸门 / 进传送门 / 与下行者交易 / 下潜） |
| `B` | 改装台：把模组装进武器槽位 |
| `C` | 档案柜 |
| `F` / `H` | 使用血瓶（+35 HP） |
| `Esc` | 关闭当前弹窗 |

---

## 跑起来

解压后只需 **Node.js 18+**，一条命令：

```bash
node serve.mjs          # → http://localhost:8080/
node serve.mjs 9000     # 自定义端口
```

浏览器会自动打开。**无需 `npm install`，无需联网。**

> ⚠️ 不能直接双击 `index.html` —— `file://` 协议下 ES Module 会被 CORS 拦截，导致白屏。

---

## 技术实现

| 模块 | 说明 |
|---|---|
| **地形** | 1024×640 格（4096×2560 px），4 px/格。元胞自动机塑洞 + BSP 分区 + 程序化建筑装配。任何非基岩格子都可被弹丸、爆炸、腐蚀挖掉 |
| **渲染** | 1.5× 镜头世界空间 + 原生 HiDPI 屏幕空间双层。离屏地形缓冲，仅在脏标记时同步视口内格子。2px 精雕地形：倒角岩壁、顶面风化壳、Bayer 分层、裂纹矿脉 |
| **背景** | 3 层视差巨构（远景巨构 / 中景脚手架与缆线 / 近景浮尘） |
| **光照** | 2D 动态 Multiply 光照贴图：环境暗度 + 灯具 + 头灯方向光 + 火焰与战斗辉光，逐帧叠合 |
| **元素模拟** | 分块激活的元胞自动机，30 tick/s。玩家附近活跃，远处休眠 |
| **建筑** | 模块库 + 剪影腐蚀 + 落地回填 + 装饰层。装饰与碰撞层分离，地形打穿后装饰自动让位 |
| **美术** | 敌人 / 武器 / 装饰全部字符矩阵像素画，零图片资源 |
| **音效** | WebAudio 现场合成，零音频文件。音色由可计算的刺耳度检查兜底（频谱重心 ≤1100 Hz、高频能量 ≤18%） |

> 像素噪声用值噪声 + smoothstep —— 正弦叠加会出现肉眼可见的规则条纹。

---

## 许可

MIT License · Copyright (c) 2026 xqyhy —— 详见 [LICENSE](./LICENSE)。

---

<div align="center">

**深井 · DEEP SHAFT**

*保持探索，持续创造。*

</div>
