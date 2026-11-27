/* OS 引导全过程：ROM(BIOS) → MBR → PBR → 启动管理器 → 内核。
   纯步骤状态机：SVG 结构固定，Player 推进时只切换 g[data-s] 的 act/done 状态。 */
import { shell, Player, esc } from './ui.mjs';

const META = {
  course: '操作系统',
  title: 'OS 引导全过程',
  desc: '通电读 ROM、POST 自检建中断向量表、读 MBR、找活动分区、PBR → 启动管理器 → 内核：六步接力，下方内存条随步骤逐段装入。'
};

const STEPS = [
  { t: '① 通电 · CPU 激活', d: '加电后 CPU 被复位，CS:IP 直接指向 ROM 里 BIOS 的入口，开始取指执行；BIOS 代码随后被读入 RAM，之后的工作都在 RAM 里跑。', k: '考点：BIOS 存在 ROM（非易失），但程序是在 RAM 中执行的。' },
  { t: '② 硬件自检（POST）', d: 'BIOS 依次检查内存、显卡、键盘、硬盘等设备是否正常，然后在内存最低端 0x000～0x3FF 建立 1KB 的中断向量表 IVT（256 个中断向量 × 4 字节）。', k: '考点：中断向量表开机的第二步就建好，位于内存最开头 1KB。' },
  { t: '③ 加载第一个硬盘', d: 'BIOS 按启动顺序读第一块硬盘的 0 磁道 0 柱面 1 扇区——512 字节的 MBR，放到内存 0x7C00；校验结尾魔数 55AA 后，把控制权交给 MBR。', k: '考点：MBR 固定 512B = 引导代码 446B + 分区表 64B + 魔数 55AA。' },
  { t: '④ MBR 主引导程序', d: 'MBR 逐项扫描 64 字节分区表，找到带活动标志（0x80）的分区，把它的第一个扇区——分区引导记录 PBR——读进内存并交出控制权。', k: '考点：分区表在 MBR 里，是 MBR 负责找活动分区。' },
  { t: '⑤ PBR 分区引导程序', d: 'PBR 懂得本分区的文件系统格式，按它找到并加载分区里的启动管理器（Windows 的 bootmgr、Linux 的 GRUB）。', k: '考点：PBR 是活动分区的第一个扇区，不要和 MBR 混淆。' },
  { t: '⑥ OS 引导程序 · 启动完成', d: '启动管理器加载 OS 内核并把控制权交给它：内核初始化、装驱动、挂载根文件系统，最后出现登录界面——操作系统启动完成。', k: '记忆链：ROM(BIOS) → MBR → PBR → 启动管理器 → 内核，一层层接力。' }
];

const SVG = `<svg class="ds" viewBox="0 0 720 240" role="img" aria-label="OS 引导流程分步动画">
<defs>
<marker id="ds-os-m" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M1 1 L7 4 L1 7 Z" fill="var(--muted)"/></marker>
<marker id="ds-os-b" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M1 1 L7 4 L1 7 Z" fill="var(--green)"/></marker>
</defs>
<g data-s="1"><rect class="ds-caps" x="40" y="20" width="312" height="24" rx="12"/><text class="ds-ts mid" x="196" y="37">ROM 引导程序（BIOS）</text></g>
<g data-s="4"><rect class="ds-caps" x="369" y="20" width="92" height="24" rx="12"/><text class="ds-ts mid" x="415" y="37">MBR 主引导</text></g>
<g data-s="5"><rect class="ds-caps" x="478" y="20" width="92" height="24" rx="12"/><text class="ds-ts mid" x="524" y="37">PBR 分区引导</text></g>
<g data-s="6"><rect class="ds-caps" x="588" y="20" width="92" height="24" rx="12"/><text class="ds-ts mid" x="634" y="37">OS 引导程序</text></g>
<g data-s="1"><rect class="ds-node" x="40" y="60" width="92" height="64" rx="8"/><text class="ds-th mid" x="86" y="88">通电启动</text><text class="ds-ts mid" x="86" y="109">CPU 读 ROM</text></g>
<g data-s="2"><rect class="ds-node" x="150" y="60" width="92" height="64" rx="8"/><text class="ds-th mid" x="196" y="88">硬件自检</text><text class="ds-ts mid" x="196" y="109">建中断向量表</text></g>
<g data-s="3"><rect class="ds-node" x="260" y="60" width="92" height="64" rx="8"/><text class="ds-th mid" x="306" y="88">加载第一硬盘</text><text class="ds-ts mid" x="306" y="109">读出 MBR</text></g>
<g data-s="4"><rect class="ds-node" x="369" y="60" width="92" height="64" rx="8"/><text class="ds-th mid" x="415" y="88">扫描分区表</text><text class="ds-ts mid" x="415" y="109">找活动分区</text></g>
<g data-s="5"><rect class="ds-node" x="478" y="60" width="92" height="64" rx="8"/><text class="ds-th mid" x="524" y="88">运行 PBR</text><text class="ds-ts mid" x="524" y="109">装启动管理器</text></g>
<g data-s="6"><rect class="ds-node" x="588" y="60" width="92" height="64" rx="8"/><text class="ds-th mid" x="634" y="88">启动管理器</text><text class="ds-ts mid" x="634" y="109">装入 OS 内核</text></g>
<g data-s="2"><path class="ds-arr" d="M132 92 H150" marker-end="url(#ds-os-m)"/></g>
<g data-s="3"><path class="ds-arr" d="M242 92 H260" marker-end="url(#ds-os-m)"/></g>
<g data-s="4"><path class="ds-arr" d="M352 92 H369" marker-end="url(#ds-os-m)"/></g>
<g data-s="5"><path class="ds-arr" d="M461 92 H478" marker-end="url(#ds-os-m)"/></g>
<g data-s="6"><path class="ds-arr" d="M570 92 H588" marker-end="url(#ds-os-m)"/></g>
<text class="ds-ts" x="40" y="164">内存 RAM（低地址 → 高地址）</text>
<g class="fade" data-s="2"><rect class="ds-node" x="40" y="174" width="120" height="34" rx="6"/><text class="ds-ts mid" x="100" y="196">中断向量表</text></g>
<g class="fade" data-s="1"><rect class="ds-node" x="160" y="174" width="80" height="34" rx="6"/><text class="ds-ts mid" x="200" y="196">BIOS 代码</text></g>
<g class="fade" data-s="3"><rect class="ds-node" x="240" y="174" width="110" height="34" rx="6"/><text class="ds-ts mid" x="295" y="196">MBR·0x7C00</text></g>
<g class="fade" data-s="4"><rect class="ds-node" x="350" y="174" width="80" height="34" rx="6"/><text class="ds-ts mid" x="390" y="196">PBR</text></g>
<g class="fade" data-s="5"><rect class="ds-node" x="430" y="174" width="110" height="34" rx="6"/><text class="ds-ts mid" x="485" y="196">启动管理器</text></g>
<g class="fade" data-s="6"><rect class="ds-node" x="540" y="174" width="140" height="34" rx="6"/><text class="ds-ts mid" x="610" y="196">OS 内核</text></g>
<text class="ds-ts" x="40" y="230">中断向量表固定在内存最低端 0x000～0x3FF；MBR 装入 0x7C00（位置仅示意）</text>
</svg>`;

export function mount(host, ctx) {
  const o = shell(host, META, ctx.params);
  o.stage.innerHTML = SVG;
  const svg = o.stage.querySelector('svg');
  const player = new Player(o.bar, o.explain, {
    onShow: (s, i) => {
      svg.querySelectorAll('g[data-s]').forEach(g => {
        const n = +g.dataset.s;
        g.classList.toggle('act', n === i + 1);
        g.classList.toggle('done', n < i + 1);
      });
      o.meta.innerHTML = `<span class="ds-key">★ ${esc(s.k)}</span>`;
    }
  });
  player.load(STEPS.map(s => ({ msg: s.d, k: s.k })));
  o.getParams = () => '';
  return { dispose() { player.stop(); } };
}
