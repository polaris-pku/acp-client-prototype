import { strict as assert } from "node:assert";
import { test } from "node:test";
import { ADAPTER_REGISTRY } from "../src/driver-adapter/registry.js";
import { clearPinnedLaunch } from "../src/driver-adapter/local-launch.js";
import type { DshAdapter } from "../src/driver-adapter/adapters/dsh-adapter.js";

/**
 * DSH 适配器的启动声明。
 *
 * 锁这几条是因为它们同时是跨仓契约的一部分：newide-scaffold 的 driver 档案用
 * `agent: dsh` 选择这个 adapter，档案里的能力位与这里声明的行为必须一致。
 */
test("dsh adapter is registered with the official ACP profile launch", () => {
  const adapter = ADAPTER_REGISTRY.getAdapter("dsh") as DshAdapter | undefined;
  assert.ok(adapter, "registry 里应有 dsh adapter");
  assert.equal(adapter.connectionType, "acp");
  assert.equal(adapter.resolveAuthStrategy(), "none");
  assert.deepEqual(adapter.resolveLaunch().launch, {
    command: "dsh",
    args: ["--profile", "acp"],
  });
  assert.equal(adapter.resolveLaunch().provenance, "path");
});

test("dsh adapter honours the DSH_CLI_COMMAND / DSH_CLI_ARGS overrides", () => {
  const previousCommand = process.env.DSH_CLI_COMMAND;
  const previousArgs = process.env.DSH_CLI_ARGS;
  try {
    clearPinnedLaunch("dsh");
    process.env.DSH_CLI_COMMAND = "D:\\tools\\dsh.cmd";
    process.env.DSH_CLI_ARGS = "--profile acp";

    const adapter = ADAPTER_REGISTRY.getAdapter("dsh")!;
    const { launch, provenance } = adapter.resolveLaunch();

    assert.deepEqual(launch, { command: "D:\\tools\\dsh.cmd", args: ["--profile", "acp"] });
    assert.equal(provenance, "env-override");
  } finally {
    if (previousCommand === undefined) delete process.env.DSH_CLI_COMMAND;
    else process.env.DSH_CLI_COMMAND = previousCommand;
    if (previousArgs === undefined) delete process.env.DSH_CLI_ARGS;
    else process.env.DSH_CLI_ARGS = previousArgs;
    clearPinnedLaunch("dsh");
  }
});
