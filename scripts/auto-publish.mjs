import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const excludedDirectories = new Set([".git", ".vscode", "node_modules", "dist", "build", "coverage"]);
const publishableExtensions = new Set([".html", ".htm", ".css", ".js", ".mjs", ".ts", ".tsx", ".json", ".md", ".svg", ".jpg", ".mp4"]);
const secretPatterns = [
  /-----BEGIN(?: [A-Z0-9]+)* PRIVATE KEY-----/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})\b/,
  /\b(?:api[_-]?key|client[_-]?secret|password|access[_-]?token)\s*[:=]\s*(["'`])(?!(?:CHANGE_ME|YOUR_|PLACEHOLDER))[^"'`\r\n]{8,}\1/i,
];
const coauthor = "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>";
const debounceMs = 5_000;
const pollMs = 2_000;
const retryMs = 15_000;
const dryRun = process.env.AUTO_PUBLISH_DRY_RUN === "1";

let lastFingerprint = "";
let stableSince = Date.now();
let nextPushAttempt = 0;
let lastError = "";
let busy = false;

function git(args) {
  try {
    return execFileSync("git", args, {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  } catch (error) {
    const detail = error.stderr?.toString().trim() || error.message;
    throw new Error(detail);
  }
}

function reportError(error) {
  const message = error instanceof Error ? error.message : String(error);
  if (message !== lastError) {
    console.error(`[auto-publish] ${message}`);
    lastError = message;
  }
}

function isPublishable(file) {
  const segments = file.split("/");
  return (
    !segments.some((segment) => excludedDirectories.has(segment)) &&
    !segments.some((segment) => segment.startsWith(".")) &&
    publishableExtensions.has(path.extname(file).toLowerCase())
  );
}

function getChangedFiles() {
  return git(["status", "--porcelain=v1", "-z", "--untracked-files=all"])
    .split("\0")
    .filter(Boolean)
    .map((entry) => ({ status: entry.slice(0, 2), file: entry.slice(3) }))
    .filter(({ file }) => isPublishable(file));
}

function fingerprint(changes) {
  return changes
    .map(({ status, file }) => {
      const contents = existsSync(path.join(repoRoot, file))
        ? readFileSync(path.join(repoRoot, file))
        : Buffer.from("deleted");
      const hash = createHash("sha256").update(contents).digest("hex");
      return `${status}:${file}:${hash}`;
    })
    .sort()
    .join("\n");
}

function checkForSecrets(files) {
  for (const file of files) {
    const fullPath = path.join(repoRoot, file);
    if (!existsSync(fullPath)) continue;
    const contents = readFileSync(fullPath, "utf8");
    const pattern = secretPatterns.find((candidate) => candidate.test(contents));
    if (pattern) {
      throw new Error(`Possible secret detected in ${file}; automatic publishing is paused.`);
    }
  }
}

function hasPendingPush(now) {
  if (dryRun) return false;
  const ahead = Number(git(["rev-list", "--count", "@{upstream}..HEAD"]));
  if (!ahead) return false;
  if (now < nextPushAttempt) return true;

  try {
    git(["push", "origin", "main"]);
    console.log("[auto-publish] Pushed pending commit to origin/main.");
    nextPushAttempt = 0;
    lastError = "";
  } catch (error) {
    nextPushAttempt = now + retryMs;
    reportError(error);
  }

  return true;
}

function publishChanges(changes) {
  const branch = git(["branch", "--show-current"]);
  if (branch !== "main") {
    throw new Error(`Automatic publishing is enabled only on main; current branch is ${branch || "(detached)"}.`);
  }

  const stagedFiles = git(["diff", "--cached", "--name-only", "-z"])
    .split("\0")
    .filter(Boolean);
  if (stagedFiles.some((file) => !isPublishable(file))) {
    throw new Error("Unrelated staged changes found; automatic publishing is paused until they are unstaged.");
  }

  const files = [...new Set(changes.map(({ file }) => file))];
  checkForSecrets(files);
  if (dryRun) {
    console.log(`[auto-publish] Dry run: would commit and push ${files.length} saved file(s).`);
    return;
  }

  git(["add", "--", ...files]);

  if (!git(["diff", "--cached", "--name-only", "-z"])) return;
  git(["diff", "--cached", "--check"]);
  git(["commit", "-m", "Auto-publish saved website changes", "-m", coauthor]);
  git(["push", "origin", "main"]);
  console.log(`[auto-publish] Committed and pushed ${files.length} saved file(s).`);
  lastError = "";
}

function tick() {
  if (busy) return;
  busy = true;

  try {
    if (hasPendingPush(Date.now())) return;

    const changes = getChangedFiles();
    if (changes.length === 0) {
      lastFingerprint = "";
      stableSince = Date.now();
      lastError = "";
      return;
    }

    const currentFingerprint = fingerprint(changes);
    if (currentFingerprint !== lastFingerprint) {
      lastFingerprint = currentFingerprint;
      stableSince = Date.now();
      return;
    }

    if (Date.now() - stableSince < debounceMs) return;
    publishChanges(changes);
    lastFingerprint = "";
    stableSince = Date.now();
  } catch (error) {
    reportError(error);
    lastFingerprint = "";
    stableSince = Date.now();
  } finally {
    busy = false;
  }
}

console.log("[auto-publish] Watching website source files; saves are checked, committed and pushed after a short pause.");
console.log("[auto-publish] Ready.");
setInterval(tick, pollMs);
