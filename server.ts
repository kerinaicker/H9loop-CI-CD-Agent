import express from 'express';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname);
const OUTPUT_DIR = path.resolve(ROOT_DIR, 'output');
const UPLOAD_TMP_DIR = path.resolve(ROOT_DIR, 'work', 'web_uploads');

async function checkPythonPackage(modName: string): Promise<boolean> {
  try {
    await execFileAsync('python3', ['-c', `import ${modName}`], {
      cwd: ROOT_DIR,
      timeout: 5000,
    });
    return true;
  } catch {
    return false;
  }
}

async function getPythonVersion(): Promise<string> {
  try {
    const { stdout } = await execFileAsync('python3', ['--version'], {
      cwd: ROOT_DIR,
      timeout: 5000,
    });
    return stdout.trim();
  } catch {
    return 'Not found';
  }
}

function readJsonIfExists(filePath: string): unknown {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return null;
  }
}

function readTextIfExists(filePath: string): string | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    return fs.readFileSync(filePath, 'utf-8');
  } catch {
    return null;
  }
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '28mb' }));

  app.get('/api/status', async (_req, res) => {
    const pythonVersion = await getPythonVersion();
    const hasGenaiPkg = await checkPythonPackage('google.genai');
    const hasDotenvPkg = await checkPythonPackage('dotenv');
    const lastRun = readJsonIfExists(path.join(OUTPUT_DIR, 'last_run.json'));
    const reportMd = readTextIfExists(path.join(OUTPUT_DIR, 'report.md'));
    const ciExists = fs.existsSync(path.join(ROOT_DIR, '.github', 'workflows', 'ci.yml'));
    const deliverExists = fs.existsSync(path.join(ROOT_DIR, '.github', 'workflows', 'deliver.yml'));

    const outputZips = fs.existsSync(OUTPUT_DIR)
      ? fs.readdirSync(OUTPUT_DIR).filter((f) => f.endsWith('.zip'))
      : [];

    res.json({
      pythonVersion,
      hasGenaiPkg,
      hasDotenvPkg,
      practiceZipExists: fs.existsSync(path.join(ROOT_DIR, 'practice_shopcart.zip')),
      hasGeminiKeyInEnv: Boolean(
        process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
      ),
      ciExists,
      deliverExists,
      lastRun,
      reportMd,
      outputZips,
    });
  });

  app.post('/api/run-agent-tests', async (_req, res) => {
    try {
      const { stdout, stderr } = await execFileAsync(
        'python3',
        ['-m', 'unittest', 'discover', '-s', 'tests', '-v'],
        { cwd: ROOT_DIR, timeout: 30000 }
      );
      res.json({
        exitCode: 0,
        output: [stdout, stderr].filter(Boolean).join('\n').trim(),
      });
    } catch (err: unknown) {
      const e = err as { code?: number; stdout?: string; stderr?: string; message?: string };
      res.json({
        exitCode: typeof e.code === 'number' ? e.code : 1,
        output: [e.stdout, e.stderr, e.message].filter(Boolean).join('\n').trim(),
      });
    }
  });

  app.post('/api/run-check', async (req, res) => {
    const { usePracticeZip, fileName, fileBase64, humanApproval } = req.body ?? {};
    if (humanApproval !== 'yes') {
      res.status(400).json({
        error: 'Human approval rejected. Type exactly "yes" to authorize running code from the ZIP.',
      });
      return;
    }

    let targetZipPath = path.resolve(ROOT_DIR, 'practice_shopcart.zip');
    let tempUploadPath: string | null = null;

    try {
      if (!usePracticeZip) {
        if (typeof fileName !== 'string' || typeof fileBase64 !== 'string' || !fileName.trim()) {
          res.status(400).json({ error: 'Select practice_shopcart.zip or upload a file to check.' });
          return;
        }
        const safeName = path.basename(fileName.trim());
        fs.mkdirSync(UPLOAD_TMP_DIR, { recursive: true });
        const uniqueName = `${crypto.randomUUID().slice(0, 8)}_${safeName}`;
        tempUploadPath = path.resolve(UPLOAD_TMP_DIR, uniqueName);
        if (!tempUploadPath.startsWith(UPLOAD_TMP_DIR + path.sep)) {
          res.status(400).json({ error: 'Invalid upload filename.' });
          return;
        }
        const buf = Buffer.from(fileBase64, 'base64');
        fs.writeFileSync(tempUploadPath, buf);
        targetZipPath = tempUploadPath;
      }

      if (!fs.existsSync(targetZipPath)) {
        res.status(404).json({ error: 'Selected ZIP file not found.' });
        return;
      }

      const child = execFileAsync('python3', ['agent.py', 'check', targetZipPath], {
        cwd: ROOT_DIR,
        timeout: 60000,
      });
      // Feed exact "yes" approval to stdin of python3 subprocess
      child.child.stdin?.write('yes\n');
      child.child.stdin?.end();

      let exitCode = 0;
      let output = '';
      try {
        const { stdout, stderr } = await child;
        output = [stdout, stderr].filter(Boolean).join('\n').trim();
      } catch (err: unknown) {
        const e = err as { code?: number; stdout?: string; stderr?: string; message?: string };
        exitCode = typeof e.code === 'number' ? e.code : 1;
        output = [e.stdout, e.stderr, e.message].filter(Boolean).join('\n').trim();
      }

      const lastRun = readJsonIfExists(path.join(OUTPUT_DIR, 'last_run.json'));
      const reportMd = readTextIfExists(path.join(OUTPUT_DIR, 'report.md'));
      res.json({ exitCode, output, lastRun, reportMd });
    } finally {
      if (tempUploadPath && fs.existsSync(tempUploadPath)) {
        try {
          fs.unlinkSync(tempUploadPath);
        } catch {
          // ignore cleanup failure
        }
      }
    }
  });

  app.get('/api/download/report', (_req, res) => {
    const reportPath = path.resolve(OUTPUT_DIR, 'report.md');
    if (!fs.existsSync(reportPath)) {
      res.status(404).json({ error: 'No report.md generated yet. Run CHECK first.' });
      return;
    }
    res.download(reportPath, 'report.md');
  });

  app.get('/api/download/zip/:name', (req, res) => {
    const requested = path.basename(req.params.name || '');
    if (requested === 'practice_shopcart.zip') {
      const p = path.resolve(ROOT_DIR, 'practice_shopcart.zip');
      if (fs.existsSync(p)) {
        res.download(p, 'practice_shopcart.zip');
        return;
      }
    }
    const candidate = path.resolve(OUTPUT_DIR, requested);
    if (
      candidate.startsWith(OUTPUT_DIR + path.sep) &&
      requested.endsWith('.zip') &&
      fs.existsSync(candidate)
    ) {
      res.download(candidate, requested);
      return;
    }
    res.status(404).json({ error: 'Requested ZIP artifact not found.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`H9loop TriForge dashboard + Python runner listening on http://localhost:${port}`);
  });
}

createApp();
