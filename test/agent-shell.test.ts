import assert from "node:assert/strict";
import { test } from "node:test";
import { type GitShell, selectGitShell } from "../src/agent-shell.js";

for (const platform of ["linux", "darwin"] as const) {
  test(`${platform} selects Bash without probing`, async () => {
    assert.equal(
      await selectGitShell("repo", {
        platform,
        probe: async () => assert.fail("unexpected shell probe"),
      }),
      "bash",
    );
  });
}

test("Windows prefers Bash when Git works in the repository", async () => {
  const probes: GitShell[] = [];
  const shell = await selectGitShell("repo", {
    platform: "win32",
    probe: async (cwd, candidate) => {
      assert.equal(cwd, "repo");
      probes.push(candidate);
    },
  });
  assert.equal(shell, "bash");
  assert.deepEqual(probes, ["bash"]);
});

for (const reason of [
  "No bash shell found",
  "Failed to start bash",
  "Command exited with code 127",
  "Command timed out after 5 seconds",
]) {
  test(`Windows falls back to PowerShell after ${reason}`, async () => {
    const probes: GitShell[] = [];
    const shell = await selectGitShell("repo", {
      platform: "win32",
      probe: async (_cwd, candidate) => {
        probes.push(candidate);
        if (candidate === "bash") throw new Error(reason);
      },
    });
    assert.equal(shell, "powershell");
    assert.deepEqual(probes, ["bash", "powershell"]);
  });
}

test("Windows reports both failures when neither shell can run Git", async () => {
  const probes: GitShell[] = [];
  const failures = {
    bash: "No bash shell found",
    powershell: "No PowerShell executable found",
  };
  await assert.rejects(
    selectGitShell("repo", {
      platform: "win32",
      probe: async (_cwd, candidate) => {
        probes.push(candidate);
        throw new Error(failures[candidate]);
      },
    }),
    {
      message:
        /bash：No bash shell found\npowershell：No PowerShell executable found/,
    },
  );
  assert.deepEqual(probes, ["bash", "powershell"]);
});

test("cancelling a shell probe aborts the selection", async () => {
  const controller = new AbortController();
  const probes: GitShell[] = [];
  await assert.rejects(
    selectGitShell("repo", {
      platform: "win32",
      signal: controller.signal,
      probe: async (_cwd, candidate, signal) => {
        assert.equal(signal, controller.signal);
        probes.push(candidate);
        controller.abort();
        signal?.throwIfAborted();
      },
    }),
    { name: "AbortError" },
  );
  assert.deepEqual(probes, ["bash"]);
});
