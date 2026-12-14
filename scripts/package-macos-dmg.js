#!/usr/bin/env node

const { spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const rootDir = path.resolve(__dirname, "..");
const packageJson = require(path.join(rootDir, "package.json"));

const appName = packageJson.productName || "InsightHub";
const version = packageJson.version || "0.0.0";
const bundleId = packageJson.build?.appId || "com.insighthub.app";
const pythonFrameworkSource = "/Library/Frameworks/Python.framework/Versions/3.10";
const bundledModelSources = [
  {
    source: path.join(os.homedir(), ".cache", "modelscope", "models", "iic--SenseVoiceSmall"),
    target: path.join("models", "modelscope", "models", "iic--SenseVoiceSmall")
  },
  {
    source: path.join(
      os.homedir(),
      ".cache",
      "modelscope",
      "models",
      "iic--speech_fsmn_vad_zh-cn-16k-common-pytorch"
    ),
    target: path.join(
      "models",
      "modelscope",
      "models",
      "iic--speech_fsmn_vad_zh-cn-16k-common-pytorch"
    )
  },
  {
    source: path.join(
      os.homedir(),
      ".cache",
      "huggingface",
      "hub",
      "models--mlx-community--whisper-medium-mlx"
    ),
    target: path.join(
      "models",
      "huggingface",
      "hub",
      "models--mlx-community--whisper-medium-mlx"
    )
  }
];
const electronApp = path.join(
  rootDir,
  "node_modules",
  "electron",
  "dist",
  "Electron.app"
);
const distDir = path.join(rootDir, "dist");
const macDir = path.join(distDir, "macos");
const appPath = path.join(macDir, `${appName}.app`);
const stagingDir = path.join(macDir, "dmg-root");
const dmgPath = path.join(distDir, `${appName}-${version}-mac.dmg`);

const excludedTopLevel = new Set([
  ".git",
  "dist",
  "node_modules",
  "out",
  "models"
]);

const excludedFiles = new Set([".DS_Store", ".env"]);

function run(command, args) {
  const result = spawnSync(command, args, {
    cwd: rootDir,
    stdio: "inherit"
  });

  if (result.status !== 0) {
    process.exit(result.status || 1);
  }
}

function ensureInsideDist(targetPath) {
  const resolved = path.resolve(targetPath);
  const allowedRoot = path.resolve(distDir);

  if (resolved !== allowedRoot && !resolved.startsWith(`${allowedRoot}${path.sep}`)) {
    throw new Error(`Refusing to remove path outside dist: ${resolved}`);
  }
}

function clean(targetPath) {
  ensureInsideDist(targetPath);
  fs.rmSync(targetPath, {
    force: true,
    recursive: true
  });
}

function copyAppSource(sourceDir, targetDir) {
  fs.mkdirSync(targetDir, {
    recursive: true
  });

  for (const entry of fs.readdirSync(sourceDir, { withFileTypes: true })) {
    if (sourceDir === rootDir && excludedTopLevel.has(entry.name)) {
      continue;
    }

    if (excludedFiles.has(entry.name)) {
      continue;
    }

    const sourcePath = path.join(sourceDir, entry.name);
    const targetPath = path.join(targetDir, entry.name);

    if (entry.isDirectory()) {
      copyAppSource(sourcePath, targetPath);
    } else if (entry.isSymbolicLink()) {
      fs.symlinkSync(fs.readlinkSync(sourcePath), targetPath);
    } else {
      fs.copyFileSync(sourcePath, targetPath);
    }
  }
}

function bundlePythonFramework(resourcesDir) {
  if (!fs.existsSync(pythonFrameworkSource)) {
    console.warn(
      `Skipping bundled Python runtime: ${pythonFrameworkSource} was not found.`
    );
    return;
  }

  const target = path.join(
    resourcesDir,
    "runtime",
    "Python.framework",
    "Versions",
    "3.10"
  );
  const pythonLibrary = path.join(target, "Python");
  const pythonBinary = path.join(target, "bin", "python3.10");

  fs.mkdirSync(path.dirname(target), {
    recursive: true
  });
  run("ditto", [pythonFrameworkSource, target]);

  if (fs.existsSync(pythonBinary)) {
    run("install_name_tool", [
      "-change",
      "/Library/Frameworks/Python.framework/Versions/3.10/Python",
      "@executable_path/../Python",
      pythonBinary
    ]);
  }

  run("chmod", ["-R", "u+w", target]);
  run("xattr", ["-cr", target]);

  if (fs.existsSync(pythonLibrary)) {
    run("codesign", ["--force", "--sign", "-", "--timestamp=none", pythonLibrary]);
  }

  if (fs.existsSync(pythonBinary)) {
    run("codesign", ["--force", "--sign", "-", "--timestamp=none", pythonBinary]);
  }
}

function relinkBundledVenv(resourcesDir, venvName) {
  const binDir = path.join(resourcesDir, "app", venvName, "bin");
  const pyvenvPath = path.join(resourcesDir, "app", venvName, "pyvenv.cfg");

  if (!fs.existsSync(binDir)) {
    return;
  }

  const bundledPython = path.relative(
    binDir,
    path.join(
      resourcesDir,
      "runtime",
      "Python.framework",
      "Versions",
      "3.10",
      "bin",
      "python3.10"
    )
  );

  for (const name of ["python", "python3", "python3.10"]) {
    fs.rmSync(path.join(binDir, name), {
      force: true
    });
  }

  fs.symlinkSync("python3.10", path.join(binDir, "python"));
  fs.symlinkSync("python3.10", path.join(binDir, "python3"));
  fs.symlinkSync(bundledPython, path.join(binDir, "python3.10"));

  if (fs.existsSync(pyvenvPath)) {
    fs.writeFileSync(
      pyvenvPath,
      [
        "home = ../../runtime/Python.framework/Versions/3.10/bin",
        "include-system-site-packages = false",
        "version = 3.10.5",
        ""
      ].join("\n")
    );
  }
}

function bundleModelCaches(sourceAppDir) {
  for (const item of bundledModelSources) {
    if (!fs.existsSync(item.source)) {
      console.warn(`Skipping bundled model cache: ${item.source} was not found.`);
      continue;
    }

    const target = path.join(sourceAppDir, item.target);
    fs.mkdirSync(path.dirname(target), {
      recursive: true
    });
    run("ditto", [item.source, target]);
  }
}

if (!fs.existsSync(electronApp)) {
  throw new Error(
    "Electron runtime not found. Run `npm install` before packaging the app."
  );
}

fs.mkdirSync(distDir, {
  recursive: true
});
clean(macDir);
fs.mkdirSync(macDir, {
  recursive: true
});

run("ditto", [electronApp, appPath]);

const contentsDir = path.join(appPath, "Contents");
const resourcesDir = path.join(contentsDir, "Resources");
const macosDir = path.join(contentsDir, "MacOS");
const sourceAppDir = path.join(resourcesDir, "app");
const defaultAppAsar = path.join(resourcesDir, "default_app.asar");
const electronBinary = path.join(macosDir, "Electron");
const renamedBinary = path.join(macosDir, appName);

if (fs.existsSync(defaultAppAsar)) {
  fs.rmSync(defaultAppAsar);
}

fs.renameSync(electronBinary, renamedBinary);
copyAppSource(rootDir, sourceAppDir);
bundleModelCaches(sourceAppDir);
bundlePythonFramework(resourcesDir);
relinkBundledVenv(resourcesDir, ".venv-sensevoice");
relinkBundledVenv(resourcesDir, ".venv-whisper");

const plistPath = path.join(contentsDir, "Info.plist");
const plistBuddy = "/usr/libexec/PlistBuddy";
const plistValues = {
  CFBundleDisplayName: appName,
  CFBundleExecutable: appName,
  CFBundleIdentifier: bundleId,
  CFBundleName: appName,
  CFBundleShortVersionString: version,
  CFBundleVersion: version
};

run(plistBuddy, ["-c", "Delete :ElectronAsarIntegrity", plistPath]);

for (const [key, value] of Object.entries(plistValues)) {
  run(plistBuddy, ["-c", `Set :${key} ${value}`, plistPath]);
}

fs.mkdirSync(stagingDir, {
  recursive: true
});
run("ditto", [appPath, path.join(stagingDir, `${appName}.app`)]);
run("ln", ["-s", "/Applications", path.join(stagingDir, "Applications")]);
run("hdiutil", [
  "create",
  "-volname",
  appName,
  "-srcfolder",
  stagingDir,
  "-ov",
  "-format",
  "UDZO",
  dmgPath
]);

console.log(`Created ${dmgPath}`);
