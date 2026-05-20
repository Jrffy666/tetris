import { spawn } from "node:child_process";

const isWindows = process.platform === "win32";
const npmCommand = isWindows ? "npm.cmd" : "npm";
const electronBuilderCommand = isWindows
  ? "node_modules\\.bin\\electron-builder.cmd"
  : "node_modules/.bin/electron-builder";

await run(npmCommand, ["run", "build"]);
await run(electronBuilderCommand, ["--win", "nsis"], {
  CSC_IDENTITY_AUTO_DISCOVERY: "false",
});

function run(command, args, extraEnv = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: "inherit",
      shell: isWindows,
      env: {
        ...process.env,
        ...extraEnv,
      },
    });

    child.on("exit", (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`${command} exited with code ${code ?? 1}`));
      }
    });

    child.on("error", reject);
  });
}
