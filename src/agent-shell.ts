import {
  createBashTool,
  createPowerShellTool,
} from "@earendil-works/pi-coding-agent";

export type GitShell = "bash" | "powershell";

const shellTools = { bash: createBashTool, powershell: createPowerShellTool };

async function probeGit(cwd: string, shell: GitShell, signal?: AbortSignal) {
  const result = await shellTools[shell](cwd).execute(
    "git-shell-probe",
    { command: "git rev-parse --is-inside-work-tree", timeout: 5 },
    signal,
  );
  const output = result.content
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("\n")
    .trim();
  if (result.isError) throw new Error(output);
  if (output !== "true") {
    throw new Error(`Git 工作区检查未返回 true（${output || "无输出"}）。`);
  }
}

export async function selectGitShell(
  cwd: string,
  {
    signal,
    platform = process.platform,
    probe = probeGit,
  }: {
    signal?: AbortSignal;
    platform?: NodeJS.Platform;
    probe?: typeof probeGit;
  } = {},
): Promise<GitShell> {
  signal?.throwIfAborted();
  if (platform !== "win32") return "bash";

  const failures: string[] = [];
  for (const shell of ["bash", "powershell"] as const) {
    try {
      await probe(cwd, shell, signal);
    } catch (error) {
      signal?.throwIfAborted();
      const reason = error instanceof Error ? error.message : String(error);
      failures.push(`${shell}：${reason}`);
      continue;
    }
    signal?.throwIfAborted();
    return shell;
  }
  throw new Error(
    ["无法在当前仓库中通过 Bash 或 PowerShell 执行 Git。", ...failures].join(
      "\n",
    ),
  );
}
