const fs = require("fs");
const path = require("path");

const ELECTRON_CACHE_DIR_NAMES = [
  "Cache",
  "Code Cache",
  "DawnCache",
  "GPUCache",
  "GrShaderCache",
  "ShaderCache"
];

function isDirectory(filePath) {
  try {
    return fs.statSync(filePath).isDirectory();
  } catch {
    return false;
  }
}

function sumPathBytes(filePath) {
  let stats = null;

  try {
    stats = fs.lstatSync(filePath);
  } catch {
    return 0;
  }

  if (!stats.isDirectory()) {
    return stats.size;
  }

  let total = 0;
  let entries = [];

  try {
    entries = fs.readdirSync(filePath);
  } catch {
    return total;
  }

  for (const entry of entries) {
    total += sumPathBytes(path.join(filePath, entry));
  }

  return total;
}

function getElectronCachePaths(userDataPath) {
  const paths = [];

  if (!userDataPath) {
    return paths;
  }

  for (const dirName of ELECTRON_CACHE_DIR_NAMES) {
    paths.push(path.join(userDataPath, dirName));
  }

  const partitionsPath = path.join(userDataPath, "Partitions");

  if (!isDirectory(partitionsPath)) {
    return paths;
  }

  let partitions = [];

  try {
    partitions = fs.readdirSync(partitionsPath);
  } catch {
    return paths;
  }

  for (const partition of partitions) {
    const partitionPath = path.join(partitionsPath, partition);

    if (!isDirectory(partitionPath)) {
      continue;
    }

    for (const dirName of ELECTRON_CACHE_DIR_NAMES) {
      paths.push(path.join(partitionPath, dirName));
    }
  }

  return paths;
}

function getUniqueSessions(browserSessions) {
  return Array.from(
    new Set(
      (browserSessions || []).filter((session) => {
        return session && typeof session === "object";
      })
    )
  );
}

async function clearSessionCaches(browserSessions) {
  const warnings = [];

  for (const session of getUniqueSessions(browserSessions)) {
    try {
      if (typeof session.clearCache === "function") {
        await session.clearCache();
      }
    } catch (error) {
      warnings.push(error.message || "HTTP cache cleanup failed.");
    }

    try {
      if (typeof session.clearCodeCaches === "function") {
        await session.clearCodeCaches({
          urls: []
        });
      }
    } catch (error) {
      warnings.push(error.message || "Code cache cleanup failed.");
    }
  }

  return warnings;
}

function clearCacheDirectories(userDataPath) {
  const warnings = [];

  for (const cachePath of getElectronCachePaths(userDataPath)) {
    try {
      fs.rmSync(cachePath, {
        recursive: true,
        force: true
      });
    } catch (error) {
      warnings.push(`${cachePath}: ${error.message || error}`);
    }
  }

  return warnings;
}

function clearAnalysisSessionFiles(analysisSessionDirPath, keepSessionId) {
  const warnings = [];

  if (!isDirectory(analysisSessionDirPath)) {
    return warnings;
  }

  const keepNames = new Set(["latest.json"]);

  if (keepSessionId) {
    keepNames.add(`${keepSessionId}.json`);
  }

  let entries = [];

  try {
    entries = fs.readdirSync(analysisSessionDirPath);
  } catch (error) {
    return [error.message || "Analysis session cache scan failed."];
  }

  for (const entry of entries) {
    if (keepNames.has(entry)) {
      continue;
    }

    const entryPath = path.join(analysisSessionDirPath, entry);

    try {
      fs.rmSync(entryPath, {
        recursive: true,
        force: true
      });
    } catch (error) {
      warnings.push(`${entry}: ${error.message || error}`);
    }
  }

  return warnings;
}

async function getCacheInfo({
  userDataPath,
  analysisSessionDirPath
}) {
  const browserCacheBytes = getElectronCachePaths(userDataPath).reduce(
    (total, cachePath) => total + sumPathBytes(cachePath),
    0
  );
  const analysisSessionBytes = sumPathBytes(analysisSessionDirPath);

  return {
    totalBytes: browserCacheBytes + analysisSessionBytes,
    browserCacheBytes,
    analysisSessionBytes
  };
}

async function clearAppCache({
  browserSessions,
  userDataPath,
  analysisSessionDirPath,
  keepSessionId
}) {
  const before = await getCacheInfo({
    userDataPath,
    analysisSessionDirPath
  });
  const warnings = [
    ...(await clearSessionCaches(browserSessions)),
    ...clearCacheDirectories(userDataPath),
    ...clearAnalysisSessionFiles(analysisSessionDirPath, keepSessionId)
  ];
  const after = await getCacheInfo({
    userDataPath,
    analysisSessionDirPath
  });

  return {
    before,
    after,
    clearedBytes: Math.max(0, before.totalBytes - after.totalBytes),
    warnings
  };
}

module.exports = {
  clearAnalysisSessionFiles,
  clearAppCache,
  getCacheInfo,
  getElectronCachePaths,
  sumPathBytes
};
