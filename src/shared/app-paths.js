const fs = require("fs");
const path = require("path");

function getAppRoot() {
  const packagedRoot =
    process.resourcesPath && path.join(process.resourcesPath, "app");

  if (packagedRoot && fs.existsSync(path.join(packagedRoot, "package.json"))) {
    return packagedRoot;
  }

  return path.resolve(__dirname, "..", "..");
}

function getAppResourcePath(...segments) {
  return path.join(getAppRoot(), ...segments);
}

function getBundledExecutable(...segments) {
  const executablePath = getAppResourcePath(...segments);
  return fs.existsSync(executablePath) ? executablePath : "";
}

function createBundledPathEnv(extraPaths = []) {
  const paths = extraPaths.filter(Boolean);
  const currentPath = process.env.PATH || "";

  return paths.length ? `${paths.join(path.delimiter)}${path.delimiter}${currentPath}` : currentPath;
}

module.exports = {
  createBundledPathEnv,
  getAppResourcePath,
  getAppRoot,
  getBundledExecutable
};
