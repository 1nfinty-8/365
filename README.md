# 365 Infinity

365 是私人 AI 陪伴应用。产品最终目标为完全原生的 iOS App，优先面向 iPhone，保留 iPad 基本兼容。PWA 的视觉与基础交互作为原生实现的参照。

## 版本与路线

| 阶段 | 状态与入口 |
|---|---|
| PWA 基础交互 | 已结束。[稳定源码与提交记录](https://github.com/1nfinty-8/365/tree/pwa-final-v2.0) · [原生交接及稳定范围](https://github.com/1nfinty-8/365/blob/pwa-final-v2.0/docs/native-ios-handoff.md) |
| PWA 回滚 | [收尾前已通过七项 iPhone 体验验收的基线](https://github.com/1nfinty-8/365/tree/pwa-rollback-301e445)。原有安装的数据恢复和静态版本回滚使用不同流程。 |
| 原生 iOS | 下一阶段从可往返校验的合成数据、首页玻璃和一个已验收交互切片开始。用 SwiftUI、UIKit、Metal 按同一套视觉与操作标准逐项验收。实现范围另行确定。 |

重复导航时的轻微卡顿作为 WebKit 技术债保留。Material Lab 与 Residence 设计继续封存；普通消息编辑已从路线中取消。
