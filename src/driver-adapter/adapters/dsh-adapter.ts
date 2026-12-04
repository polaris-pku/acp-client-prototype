import { BaseAdapter } from "../base-adapter.js";

/**
 * DeepSeek Harness（DSH）适配器。
 *
 * 官方 `acp` profile 直接提供 ACP v1 stdio 服务（`@deepseek-ai/dsh-acp`），
 * 所以这里只需要声明启动方式，不需要 PTY 或私有协议：
 *
 *   dsh --profile acp
 *
 * 与其它 adapter 的已知差异（都会在 AcpClient/contract-runner 侧处理）：
 * - 只实现 `session/resume`，没有 `session/load`；会话复用按 initialize 自报能力选路。
 * - `session/prompt` 的 `PromptResponse` 不带 usage，计费 token 由上层从 DSH 会话日志采集；
 *   它仍会通过 `usage_update` 上报上下文占用。
 * - 每次调用一个独立进程，冷启动约 1.3 s。
 */
export class DshAdapter extends BaseAdapter {
  constructor() {
    super(
      "dsh",
      "DeepSeek Harness",
      "DeepSeek Harness 官方 ACP profile（dsh --profile acp）",
      "acp",
      "dsh",
      ["--profile", "acp"],
      "none",
      {
        DEEPSEEK_API_KEY: "deepseek-api-key",
      }
    );
  }
}
