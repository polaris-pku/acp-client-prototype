import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { AgentCapabilities, McpServerConfig } from "../src/core/types.js";
import type {
  AgentConnection,
  ConnectionEvent,
  ConnectionOptions,
  InitializeResult,
  SessionRecord,
  TurnController,
} from "../src/connection/interface.js";
import { AcpClient } from "../src/client/acp-client.js";
import { ADAPTER_REGISTRY } from "../src/driver-adapter/registry.js";
import { AuthLayer } from "../src/auth/auth-layer.js";
import { MemorySessionStore } from "../src/session/memory-session-store.js";
import { ClientMethodRouter } from "../src/client-methods/router.js";

/**
 * 只回答 initialize 与会话方法的连接桩。
 *
 * 记录实际走了哪个方法：`session/load` 与 `session/resume` 是不同的协议方法，
 * 选错会让只实现其中一个的 agent（Claude vs DSH）直接失败。
 */
class SessionStubConnection implements AgentConnection {
  readonly type = "acp" as const;
  readonly isConnected = true;
  readonly calls: string[] = [];

  constructor(readonly capabilities: AgentCapabilities) {}

  async connect(_options: ConnectionOptions): Promise<void> {}
  async disconnect(): Promise<void> {}
  async authenticate(_methodId: string, _authMethod: unknown): Promise<void> {}

  async initialize(_params: {
    protocolVersion: number;
    clientCapabilities: unknown;
    clientInfo?: { name: string; version: string };
  }): Promise<InitializeResult> {
    this.calls.push("initialize");
    return {
      protocolVersion: 1,
      agentCapabilities: this.capabilities,
      authMethods: [],
      agentInfo: { name: "session-stub", version: "0.0.0" },
    };
  }

  async createSession(_cwd: string, _mcp?: McpServerConfig[]): Promise<SessionRecord> {
    this.calls.push("createSession");
    return { sessionId: "created-session" };
  }

  async loadSession(
    sessionId: string,
    _cwd: string,
    _mcp?: McpServerConfig[]
  ): Promise<SessionRecord> {
    this.calls.push("loadSession");
    return { sessionId };
  }

  async resumeSession(
    sessionId: string,
    _cwd: string,
    _mcp?: McpServerConfig[]
  ): Promise<SessionRecord> {
    this.calls.push("resumeSession");
    return { sessionId };
  }

  async closeSession(sessionId: string): Promise<void> {
    this.calls.push(`closeSession:${sessionId}`);
  }

  async sendPrompt(_sessionId: string, _message: string): Promise<TurnController> {
    throw new Error("not used");
  }

  async cancel(_sessionId: string): Promise<void> {}

  setMethodRouter(_router: { route(method: string, params: any): Promise<any> }): void {}

  async *onEvent(_signal?: AbortSignal): AsyncIterable<ConnectionEvent> {
    // 测试不产生任何流事件；空实现会让 AcpClient 的事件转发循环正常结束。
  }
}

function buildClient(capabilities: AgentCapabilities) {
  const adapter = ADAPTER_REGISTRY.getAdapter("mock-driver");
  assert.ok(adapter, "mock-driver adapter 必须存在，测试用它满足 agentId 约束");
  const connection = new SessionStubConnection(capabilities);
  const client = new AcpClient({
    adapter,
    connection,
    authLayer: new AuthLayer(),
    sessionManager: new MemorySessionStore(),
    methodRouter: new ClientMethodRouter(),
  });
  return { client, connection };
}

test("reuseSession uses session/resume for agents that advertise resume but not load", async () => {
  const { client, connection } = buildClient({
    sessionCapabilities: { resume: {}, close: {} },
  });
  await client.initialize();

  const session = await client.reuseSession("dsh-session", "D:\\workspace");

  assert.equal(session.sessionId, "dsh-session");
  assert.ok(connection.calls.includes("resumeSession"), connection.calls.join(","));
  assert.ok(!connection.calls.includes("loadSession"), connection.calls.join(","));
});

test("reuseSession keeps session/load for agents without a resume capability", async () => {
  // 老 agent（以及 Claude）不广告 sessionCapabilities.resume：必须保持历史行为，
  // 否则会静默把能用的 driver 改坏。
  const { client, connection } = buildClient({});
  await client.initialize();

  const session = await client.reuseSession("claude-session", "D:\\workspace");

  assert.equal(session.sessionId, "claude-session");
  assert.ok(connection.calls.includes("loadSession"), connection.calls.join(","));
  assert.ok(!connection.calls.includes("resumeSession"), connection.calls.join(","));
});

test("an explicit loadSession capability wins over resume when both are advertised", async () => {
  const { client, connection } = buildClient({
    loadSession: true,
    sessionCapabilities: { resume: {} },
  });
  await client.initialize();

  await client.reuseSession("both-session", "D:\\workspace");

  assert.ok(connection.calls.includes("loadSession"), connection.calls.join(","));
  assert.ok(!connection.calls.includes("resumeSession"), connection.calls.join(","));
});

test("closeSession is sent only when the agent advertises session/close", async () => {
  const supported = buildClient({ sessionCapabilities: { close: {} } });
  await supported.client.initialize();
  await supported.client.closeSession("closable");
  assert.ok(
    supported.connection.calls.includes("closeSession:closable"),
    supported.connection.calls.join(",")
  );

  const unsupported = buildClient({});
  await unsupported.client.initialize();
  await unsupported.client.closeSession("not-closable");
  assert.ok(
    !unsupported.connection.calls.some((call) => call.startsWith("closeSession:")),
    unsupported.connection.calls.join(",")
  );
});
