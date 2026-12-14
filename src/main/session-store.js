const fs = require("fs");
const path = require("path");
const { app } = require("electron");

function getAnalysisSessionDirPath() {
  return path.join(app.getPath("userData"), "analysis-sessions");
}

class SessionStore {
  constructor() {
    this.dirPath = getAnalysisSessionDirPath();
    this.latestPath = path.join(this.dirPath, "latest.json");
  }

  save(session) {
    fs.mkdirSync(this.dirPath, {
      recursive: true
    });

    const filePath = path.join(this.dirPath, `${session.sessionId}.json`);
    this.atomicWrite(filePath, session);
    this.atomicWrite(this.latestPath, session);

    return filePath;
  }

  readLatest() {
    if (!fs.existsSync(this.latestPath)) {
      return null;
    }

    return JSON.parse(fs.readFileSync(this.latestPath, "utf8"));
  }

  atomicWrite(filePath, payload) {
    const tempPath = `${filePath}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(payload, null, 2));
    fs.renameSync(tempPath, filePath);
  }
}

module.exports = {
  getAnalysisSessionDirPath,
  SessionStore
};
