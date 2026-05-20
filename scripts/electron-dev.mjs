import { spawn } from "node:child_process";

const isWindows = process.platform === "win32";
const npmCommand = isWindows ? "npm.cmd" : "npm";
const electronCommand = isWindows
  ? "node_modules\\.bin\\electron.cmd"
  : "node_modules/.bin/electron";
const port = Number(process.env.ELECTRON_DEV_PORT ?? 5173);
const startUrl = `http://127.0.0.1:${port}/`;

const vite = spawn(
  npmCommand,
  ["run", "dev", "--", "--port", String(port), "--strictPort"],
  {
    stdio: "inherit",
    shell: isWindows,
  },
);

let electron;

function stop() {
  electron?.kill();
  vite.kill();
}

process.on("SIGINT", stop);
process.on("SIGTERM", stop);
process.on("exit", stop);

vite.on("exit", (code) => {
  if (!electron) {
    process.exit(code ?? 1);
  }
});

await waitForServer(startUrl);

electron = spawn(electronCommand, ["."], {
  stdio: "inherit",
  shell: isWindows,
  env: {
    ...process.env,
    ELECTRON_START_URL: startUrl,
  },
});

electron.on("exit", (code) => {
  vite.kill();
  process.exit(code ?? 0);
});

async function waitForServer(url) {
  const deadline = Date.now() + 15000;

  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        return;
      }
    } catch {
      // Vite is still starting.
    }

    await new Promise((resolve) => setTimeout(resolve, 150));
  }

  stop();
  throw new Error(`Timed out waiting for ${url}`);
}
