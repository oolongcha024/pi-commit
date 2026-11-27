import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { windowsShellPaths } from "./fixtures/windows-shell.js";

const exec = promisify(execFile);
const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const tsx = import.meta.resolve("tsx");

test("help works outside Git; empty index exits before config or model initialization", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "pi-commit-cli-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const options = {
    cwd: directory,
    env: {
      ...process.env,
      PI_CODING_AGENT_DIR: join(directory, "unused-agent"),
      XDG_CONFIG_HOME: join(directory, "unused-config"),
    },
  };
  const help = await exec(
    process.execPath,
    ["--import", tsx, cli, "--help"],
    options,
  );
  assert.match(help.stdout, /Usage: pi-commit/);
  assert.match(help.stdout, /--no-sign/);
  await assert.rejects(
    exec(process.execPath, ["--import", tsx, cli], options),
    /不在 Git/,
  );
  await exec("git", ["init", "-q", directory]);
  const empty = await exec(
    process.execPath,
    ["--import", tsx, cli, "--model", "missing/model", "--no-sign"],
    options,
  );
  assert.match(empty.stdout, /没有 staged 变更/);
  const files = await readdir(directory);
  assert.deepEqual(files, [".git"]);
});

test("Windows exits before requesting a model when both shells fail", {
  skip: process.platform !== "win32",
}, async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "pi-commit-cli-shell-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const agentDir = join(directory, "agent");
  await mkdir(agentDir);
  await exec("git", ["init", "-q", directory]);
  await writeFile(join(directory, "example.txt"), "example\n");
  await exec("git", ["-C", directory, "add", "example.txt"]);

  let requests = 0;
  const server = createServer((_request, response) => {
    requests++;
    response.writeHead(400).end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const address = server.address();
  assert.ok(address && typeof address === "object");
  await writeFile(
    join(agentDir, "models.json"),
    JSON.stringify({
      providers: {
        "test-provider": {
          api: "openai-completions",
          apiKey: "local-test-key",
          baseUrl: `http://127.0.0.1:${address.port}/v1`,
          models: [{ id: "test-model", contextWindow: 32768, maxTokens: 1024 }],
        },
      },
    }),
  );

  // Use the regular CLI path with pipes so this test also works in Windows CI.
  const tty = `data:text/javascript,${encodeURIComponent("process.stdin.isTTY = process.stdout.isTTY = true;")}`;
  await assert.rejects(
    exec(
      process.execPath,
      [
        "--import",
        tsx,
        "--import",
        tty,
        cli,
        "--model",
        "test-provider/test-model",
      ],
      {
        cwd: fileURLToPath(new URL("..", import.meta.url)),
        env: {
          ...process.env,
          ...(await windowsShellPaths(directory, false)),
          GIT_DIR: join(directory, ".git"),
          GIT_WORK_TREE: directory,
          PI_CODING_AGENT_DIR: agentDir,
          XDG_CONFIG_HOME: join(directory, "unused-config"),
          TERM: "dumb",
        },
        timeout: 15000,
      },
    ),
    (error: Error & { code?: number; stderr?: string }) => {
      assert.equal(error.code, 1);
      assert.match(error.stderr ?? "", /bash：No bash shell found/);
      assert.match(
        error.stderr ?? "",
        /powershell：No PowerShell executable found/,
      );
      return true;
    },
  );
  assert.equal(requests, 0);
});
