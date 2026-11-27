import { execFile } from "node:child_process";
import { copyFile, mkdir } from "node:fs/promises";
import { delimiter, dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import { getPowerShellConfig } from "@earendil-works/pi-coding-agent";

const exec = promisify(execFile);

/** Expose Git and the SDK's shell locator without exposing Git or WSL Bash. */
export async function windowsShellPaths(
  directory: string,
  powerShell: boolean,
) {
  const { stdout } = await exec("git", ["--exec-path"]);
  const gitBin = resolve(stdout.trim(), "..", "..", "..", "cmd");
  const system32 = join(process.env.SystemRoot ?? "C:\\Windows", "System32");
  const tools = join(directory, "shell-tools");
  await mkdir(tools);
  await copyFile(join(system32, "where.exe"), join(tools, "where.exe"));
  const paths = [gitBin, tools];
  if (powerShell) paths.unshift(dirname(getPowerShellConfig().shell));
  const pathKey =
    Object.keys(process.env).find((name) => name.toLowerCase() === "path") ??
    "PATH";
  return {
    [pathKey]: paths.join(delimiter),
    ProgramFiles: directory,
    "ProgramFiles(x86)": directory,
  };
}
